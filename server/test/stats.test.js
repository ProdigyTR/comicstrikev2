import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StatsStore, nickKey } from '../src/StatsStore.js';
import { makeRoom, quiet } from './helpers.js';
import { XP, levelOf, xpForLevel, rankOf, RANKS } from '@comic-strike/shared/ranks.js';

const tmpFile = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-stats-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'sub', 'stats.json');
};

test('nick anahtarı: büyük/küçük harf ve Türkçe I/ı/İ/i farkı yok', () => {
  assert.equal(new Set(['ILGIN', 'ılgın', 'İlgin', ' ilgin ', 'IlGıN'].map(nickKey)).size, 1);
  assert.equal(nickKey('ŞÜKRÜ'), nickKey('şükrü'));
  assert.notEqual(nickKey('Ali'), nickKey('Veli'));
  assert.equal(nickKey(null), '');
  assert.equal(nickKey({}), '');
});

test('yazılan dosya geri okunur, geçici dosya kalmaz', (t) => {
  const file = tmpFile(t);
  const a = new StatsStore({ file, log: quiet, delay: 1e6 });
  a.add('Kaptan', { kills: 2, xp: 200, longestKill: 31.5, weapon: 'rifle' });
  a.add('KAPTAN', { kills: 1, longestKill: 12, weapon: 'awp' });
  assert.ok(a.flush());
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['stats.json']);
  const b = new StatsStore({ file, log: quiet });
  assert.equal(b.size, 1);
  const r = b.get('kaptan');
  assert.equal(r.kills, 3);
  assert.equal(r.longestKill, 31.5); // en büyüğü kalır
  assert.deepEqual({ ...r.weapons }, { rifle: 1, awp: 1 });
});

test('bozuk dosya .bak olarak saklanır, temiz başlanır', (t) => {
  const file = tmpFile(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const bad of ['{ yarım', '[]', 'null', '{"players":5}']) {
    fs.writeFileSync(file, bad);
    const s = new StatsStore({ file, log: quiet, delay: 1e6 });
    assert.equal(s.size, 0);
    assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), bad);
    s.add('x', { kills: 1 });
    assert.ok(s.flush());
    assert.equal(new StatsStore({ file, log: quiet }).size, 1);
  }
});

test('bozuk kayıt alanları süzülür', (t) => {
  const file = tmpFile(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{"players":[null,5,{"name":""},{"name":"A","kills":"9","deaths":-3,"xp":1e999,"weapons":{"rifle":4,"__proto__":7,"yok":2}}]}');
  const s = new StatsStore({ file, log: quiet });
  assert.equal(s.size, 1);
  const r = s.get('a');
  assert.deepEqual([r.kills, r.deaths, r.xp], [0, 0, 0]);
  assert.deepEqual({ ...r.weapons }, { rifle: 4 });
});

test('prototype adlı nickler zararsız', () => {
  const s = new StatsStore({ log: quiet });
  for (const n of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    assert.equal(s.get(n), null);
    s.add(n, { kills: 1, xp: 10, __proto__: { polluted: 1 }, weapon: 'constructor' });
    assert.equal(s.get(n).kills, 1);
  }
  assert.equal({}.kills, undefined);
  assert.equal({}.polluted, undefined);
  assert.equal(s.board({ sort: 'kills', nick: '__proto__' }).me.name, '__proto__');
  assert.equal(s.board({ sort: '__proto__' }).sort, 'xp');
});

test('kayıt sayısı sınırlı: en düşük XP silinir', () => {
  const s = new StatsStore({ max: 50, log: quiet });
  for (let i = 0; i < 80; i++) s.add(`p${i}`, { xp: 1000 - i }, i + 1);
  assert.ok(s.size <= 50);
  assert.ok(s.get('p0'));
});

test('sıralamalar: alt sınırlar, arama, limit ve kötü parametreler', () => {
  const s = new StatsStore({ log: quiet });
  s.add('Az', { kills: 5, xp: 1 });
  s.add('Çok', { kills: 40, deaths: 10, headshots: 20, xp: 5000, shots: 200, hits: 50, longestKill: 44.26 });
  s.add('Orta', { kills: 20, deaths: 2, headshots: 2, xp: 900, shots: 50, hits: 50 });
  assert.deepEqual(s.board({ sort: 'kills' }).rows.map((r) => r.name), ['Çok', 'Orta', 'Az']);
  assert.deepEqual(s.board({ sort: 'kd' }).rows.map((r) => r.name), ['Orta', 'Çok']);
  assert.deepEqual(s.board({ sort: 'accuracy' }).rows.map((r) => [r.name, r.acc]), [['Çok', 25]]);
  const found = s.board({ sort: 'xp', q: 'ORTA' }).rows;
  assert.deepEqual(found.map((r) => [r.pos, r.name]), [[2, 'Orta']]);
  assert.equal(s.board({ limit: 1 }).rows.length, 1);
  for (const bad of [{ limit: -5 }, { limit: 1e9 }, { limit: 'x' }, { sort: {} }, { nick: {} }, { q: [] }, undefined]) assert.ok(s.board(bad).ok);
  const me = s.board({ sort: 'kills', nick: 'çok' }).me;
  assert.deepEqual([me.pos, me.longest, me.kd, me.hs], [1, 44.3, 4, 50]);
});

test('seviye eğrisi ve unvanlar tutarlı', () => {
  for (let l = 1; l <= 100; l++) {
    assert.equal(levelOf(xpForLevel(l)), l);
    if (l > 1) assert.equal(levelOf(xpForLevel(l) - 1), l - 1);
  }
  assert.ok(RANKS.length >= 12 && RANKS.length <= 15);
  for (const bad of [NaN, -5, null, undefined, 'x', Infinity]) assert.ok(rankOf(bad).level >= 1);
});

test('maçta istatistik: öldürme, ölüm, asist, bot, isimsiz oyuncu, maç sonu', (t) => {
  const { room, stats, join, play, place, clock } = makeRoom(t);
  const a = join('a', { name: 'Ali' });
  const b = join('b', { name: 'Berk' });
  const c = join('c', { name: 'Player123', statName: null });
  room.limits.score = 1e6;
  play();
  a.team = 'red';
  b.team = c.team = 'blue';
  place(a, 0, 0, 0);
  place(b, 0, 0, -20);
  const kill = (k, v, w = 'rifle', head = false) => {
    v.alive = true;
    v.hp = 100;
    v.protectedUntil = 0;
    room.applyDamage(k, v, head, null, clock.t, 100, w);
  };
  kill(a, b, 'rifle', true);
  const A = stats.get('Ali');
  assert.deepEqual([A.kills, A.headshots, A.longestKill, A.damage, A.xp], [1, 1, 20, 100, XP.KILL + XP.HEADSHOT]);
  assert.equal(stats.get('Berk').deaths, 1);
  kill(a, c); // isimsiz kurban: öldürme sayılır, kurbanın kaydı açılmaz
  assert.equal(stats.get('Ali').kills, 2);
  assert.equal(stats.get('Player123'), null);
  // Ölü oyuncuya ikinci hasar sayılmaz
  room.applyDamage(a, c, false, null, clock.t, 100, 'rifle');
  assert.equal(stats.get('Ali').kills, 2);
  // Bot: ayrı sayaç, sınırlı XP
  room.onAddBot(room.hostId);
  const bot = [...room.players.values()].find((p) => p.isBot);
  bot.team = 'blue';
  const xp0 = stats.get('Ali').xp;
  for (let i = 0; i < 60; i++) kill(a, bot);
  assert.equal(stats.get('Ali').kills, 2);
  assert.equal(stats.get('Ali').botKills, 60);
  assert.equal(stats.get('Ali').xp - xp0, XP.BOT_MATCH_CAP);
  assert.equal(stats.get(bot.name), null);
  kill(bot, a);
  assert.deepEqual([stats.get('Ali').deaths, stats.get('Ali').botDeaths], [0, 1]);
  // Ortadan çıkan kazandığını korur
  room.removePlayer('b');
  assert.equal(stats.get('Berk').deaths, 1);
  room.scores = { red: 9, blue: 1 };
  clock.t += 60000;
  room.endMatch();
  const E = stats.get('Ali');
  assert.deepEqual([E.matches, E.wins, E.losses], [1, 1, 0]);
  assert.ok(E.playTime >= 60 && E.playTime < 62, `süre ${E.playTime}`);
});

test('aynı nick ile ikinci sekme kendini besleyemez', (t) => {
  const { room, stats, join, play, clock } = makeRoom(t);
  const a = join('a', { name: 'Ali' });
  const b = join('b', { name: 'ALİ' });
  play();
  a.team = 'red';
  b.team = 'blue';
  room.applyDamage(a, b, false, null, clock.t, 100, 'rifle');
  assert.equal(stats.get('ali').kills, 0);
});
