// Gerçek Socket.IO sunucusuna bozuk / aşırı mesaj gönderir: sunucu ayakta kalmalı
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { MSG } from '@comic-strike/shared/protocol.js';
import { RoomManager, typedName, Bucket } from '../src/RoomManager.js';
import { StatsStore } from '../src/StatsStore.js';
import { quiet } from './helpers.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Koşul sağlanana kadar bekle (en çok 3 sn): sabit beklemeler yüklü makinede yetmiyordu */
const until = async (ok) => {
  for (let i = 0; i < 300 && !ok(); i++) await wait(10);
};

async function setup(t) {
  const { log, error } = console;
  console.log = console.error = () => {};
  const http = createServer();
  const io = new Server(http);
  const stats = new StatsStore({ log: quiet });
  const rooms = new RoomManager(io, stats);
  await new Promise((r) => http.listen(0, r));
  const url = `http://localhost:${http.address().port}`;
  const socks = [];
  t.after(async () => {
    for (const s of socks) s.close();
    await wait(50);
    await io.close();
    console.log = log;
    console.error = error;
  });
  const client = async () => {
    const s = connect(url, { transports: ['websocket'], forceNew: true });
    socks.push(s);
    s.on(MSG.SPING, (cb) => cb?.());
    await new Promise((r) => s.on('connect', r));
    s.ask = (e, d) => s.timeout(2000).emitWithAck(e, d);
    return s;
  };
  return { rooms, stats, client };
}

test('bozuk mesajlar sunucuyu düşürmez', async (t) => {
  const { rooms, client } = await setup(t);
  const s = await client();
  assert.ok((await s.ask(MSG.CREATE_ROOM, { name: 'Ali', look: { g: 'f', c: 'kötü', s: 99 } })).ok);
  const junk = [undefined, null, 0, -1, 1e308, '', 'x'.repeat(500), [], {}, [[[]]], { p: [1, 2] }, { d: [null, 'a', {}] }, { d: [0, 0, 0] }, { toString: 1, valueOf: 1 }, { code: { toString: 1 } }, { t: {} }, { l: 1, p: [1e308, 1e308, 1e308], y: 1e308, pi: 1e308 }, { __proto__: null, g: 5 }, { score: { valueOf: 1 } }];
  for (const event of Object.values(MSG)) {
    if ([MSG.LEAVE_ROOM].includes(event)) continue;
    for (const j of junk) s.emit(event, j);
    await wait(4);
  }
  await wait(200);
  assert.equal(s.connected, true);
  const s2 = await client();
  const list = await s2.ask(MSG.LIST_ROOMS, null);
  assert.ok(Array.isArray(list));
  assert.ok(rooms.count >= 1);
});

test('görünüm oda bilgisinde ve maç ortasında yayılır; zar, isim, sıralama', async (t) => {
  const { rooms, client } = await setup(t);
  const a = await client();
  const b = await client();
  const { code } = await a.ask(MSG.CREATE_ROOM, { name: 'Ali', look: { g: 'f', c: '#ff8800', h: null, s: 3, w: 'lav' } });
  let state = null;
  b.on(MSG.ROOM_STATE, (rs) => (state = rs));
  assert.ok((await b.ask(MSG.JOIN_ROOM, { code: ` ${code.toLowerCase()} `, name: 'Berk' })).ok);
  await until(() => state?.players.length === 2);
  assert.deepEqual(state.players.find((p) => p.name === 'Ali').look, { g: 'f', c: '#ff8800', h: null, s: 3, w: 'lav' });
  assert.equal((await b.ask(MSG.SET_NAME, { name: 'Cem' })).name, 'Cem');
  assert.equal((await b.ask(MSG.SET_NAME, { name: ' <> ' })).ok, false);
  const chat = [];
  b.on(MSG.CHAT_MSG, (m) => chat.push(m));
  a.emit(MSG.ROLL);
  await until(() => chat.length);
  assert.ok(chat[0].roll >= 1 && chat[0].roll <= 100);
  b.emit(MSG.SET_READY, true);
  await until(() => state.players.find((p) => p.name === 'Cem')?.ready);
  let info = null;
  const looks = [];
  b.on(MSG.MATCH_START, (i) => (info = i));
  b.on(MSG.LOOK, (l) => looks.push(l));
  a.emit(MSG.START_MATCH);
  await until(() => info);
  assert.equal(info.roster.find((p) => p.name === 'Ali').look.g, 'f');
  a.emit(MSG.SET_LOOK, { g: 'm', c: null, h: '#112233', s: 0, char: 'roxy' });
  await until(() => looks.length);
  assert.deepEqual(looks, [{ id: a.id, look: { g: 'm', c: null, h: '#112233', s: 0, w: null }, char: 'roxy' }]);
  assert.equal((await b.ask(MSG.SET_NAME, { name: 'Dede' })).ok, false); // maçta isim değişmez
  // Hız sınırı: 60 değişiklikten en fazla birkaçı yayılır
  for (let i = 0; i < 60; i++) a.emit(MSG.SET_LOOK, { s: i % 6 });
  await wait(100);
  assert.ok(looks.length < 14, `yayılan ${looks.length}`);
  const board = await b.ask(MSG.LEADERBOARD, { sort: 'kills', limit: 5, nick: 'Ali' });
  assert.equal(board.ok, true);
  assert.ok(Array.isArray(board.rows) && 'total' in board && 'me' in board);
  // Herkes çıkınca oda kapanır
  a.close();
  b.close();
  await wait(120);
  assert.equal(rooms.count, 0);
});

test('şifre deneme yanılma sınırlanır; isim temizliği', async (t) => {
  const { client } = await setup(t);
  const a = await client();
  const b = await client();
  const { code } = await a.ask(MSG.CREATE_ROOM, { name: 'Ali', locked: true, password: 'gizli' });
  const errs = new Set();
  for (let i = 0; i < 9; i++) {
    errs.add((await b.ask(MSG.JOIN_ROOM, { code, password: `x${i}` })).error);
    await wait(120);
  }
  assert.ok(errs.has('Çok hızlı deniyorsun, biraz bekle.'));
  assert.equal(typedName('  <b>Ali\u202e\u200b  Veli</b> '), 'bAli Veli/b');
  assert.equal(typedName({}), '');
  const k = new Bucket(1, 2);
  assert.deepEqual([k.take(k.t), k.take(k.t), k.take(k.t), k.take(k.t + 1100)], [true, true, false, true]);
});

test('otomatik verilen isim (Player123) sıralamaya yazılmaz, sonradan /isim ile de', async (t) => {
  const { rooms, client } = await setup(t);
  const s = await client();
  assert.ok((await s.ask(MSG.CREATE_ROOM, { name: 'Player123' })).ok);
  const p = [...[...rooms.rooms.values()][0].players.values()][0];
  assert.equal(p.statName, null);
  await s.ask(MSG.SET_NAME, { name: 'Veli' });
  assert.equal(p.statName, 'Veli');
  await s.ask(MSG.SET_NAME, { name: 'Player456' });
  assert.equal(p.statName, null);
});
