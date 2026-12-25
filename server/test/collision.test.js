import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER, COLLIDE } from '@comic-strike/shared/constants.js';
import { contact, resolvePlayers, splitDir, leadBody, bodyDist } from '@comic-strike/shared/collision.js';
import { MSG } from '@comic-strike/shared/protocol.js';
import { hitsBody, groundBelow } from '../src/Bot.js';
import { makeRoom } from './helpers.js';

const H = PLAYER.HEIGHT;
const body = (id, x, z, extra = {}) => ({ id, x, y: 0, z, h: H, ...extra });
const DT = 1 / 60;

/** İki tarafı da kendi istemcisi gibi yürüt: karşı taraf `lag` kare geriden görülür. walls(x, z) → konumu sınırla */
function simulate(a, b, va, vb, frames, { lag = 9, friend = false, clamp = (p) => p } = {}) {
  const hist = [];
  const out = { x: 0, z: 0, lift: null };
  let min = Infinity;
  const track = [];
  for (let i = 0; i < frames; i++) {
    hist.push([{ ...a }, { ...b }]);
    const at = Math.max(0, hist.length - 1 - lag);
    const seen = hist[at];
    const old = hist[Math.max(0, at - 1)];
    for (const [me, v, other, prev] of [[a, va, seen[1], old[1]], [b, vb, seen[0], old[0]]]) {
      const vel = { x: v[0], y: 0, z: v[1] };
      resolvePlayers(me, vel, [{ ...other, friend, vx: (other.x - prev.x) / DT, vz: (other.z - prev.z) / DT }], DT, out);
      me.x += (vel.x + out.x) * DT;
      me.z += (vel.z + out.z) * DT;
      clamp(me);
    }
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    min = Math.min(min, d);
    track.push(d);
  }
  return { min, track, end: track.at(-1) };
}

test('duran rakibin içinden geçilmez, titreme olmaz', () => {
  const a = body('a', -3, 0);
  const b = body('b', 0, 0);
  const r = simulate(a, b, [PLAYER.RUN_SPEED, 0], [0, 0], 240);
  assert.ok(a.x < b.x, 'öbür tarafa geçti');
  assert.ok(r.min > COLLIDE.DIST - 0.05, `en az ${r.min}`);
  const tail = r.track.slice(-60);
  assert.ok(Math.max(...tail) - Math.min(...tail) < 0.01, 'titriyor');
});

test('birbirine koşan iki gerçek oyuncu (ağ gecikmesiyle) iç içe geçmez', () => {
  for (const [speed, side, delay, friend] of [[4.5, 0, 40], [7.2, 0, 40], [7.2, 0.3, 40], [7.2, 0, 90], [4.5, 0.15, 90], [4.5, 0, 40, true], [7.2, 0, 40, true], [7.2, 0.1, 90, true]]) {
    // Her istemci ötekini sunucunun 50 ms'de bir yolladığı, delay ms geç gelen konumlardan bilir
    const p = [{ id: 'a', x: 0, y: 0, z: 0, h: H }, { id: 'b', x: side, y: 0, z: 8, h: H }];
    const sent = [[], []];
    const push = [{ x: 0, z: 0, lift: null }, { x: 0, z: 0, lift: null }];
    let min = Infinity;
    for (let i = 0; i < 150; i++) {
      const now = (i * 1000) / 60;
      if (i % 3 === 0) for (const k of [0, 1]) sent[k].push({ t: now, x: p[k].x, y: 0, z: p[k].z });
      const next = [0, 1].map((k) => {
        const o = 1 - k;
        const buf = sent[o].filter((s) => s.t <= now - delay);
        const other = { id: p[o].id, h: H, friend, ...(buf.length ? leadBody(buf, now, 10, p[k], {}, bodyDist({ friend })) : { x: p[o].x, y: 0, z: p[o].z }) };
        const vel = { x: 0, y: 0, z: (k ? -1 : 1) * speed };
        resolvePlayers(p[k], vel, [other], DT, push[k]);
        return [p[k].x + (vel.x + push[k].x) * DT, p[k].z + (vel.z + push[k].z) * DT];
      });
      next.forEach(([x, z], k) => Object.assign(p[k], { x, z }));
      min = Math.min(min, Math.hypot(p[0].x - p[1].x, p[0].z - p[1].z));
    }
    assert.ok(min > (friend ? 0.38 : 0.5), `${friend ? 'arkadaş, ' : ''}hız ${speed}, yan ${side}, gecikme ${delay}: en yakın ${min.toFixed(2)}`);
  }
});

test('ışınlanan ya da duran oyuncu için ileri tahmin yapılmaz', () => {
  const me = { x: 50, z: 50 };
  assert.deepEqual(leadBody([{ t: 0, x: 0, y: 0, z: 0 }, { t: 50, x: 0, y: 0, z: 0 }, { t: 100, x: 9, y: 0, z: 0 }], 150, 45, me, {}), { x: 9, y: 0, z: 0 });
  assert.deepEqual(leadBody([{ t: 0, x: 0, y: 0, z: 0 }, { t: 50, x: 0.3, y: 0, z: 0 }, { t: 100, x: 0.3, y: 0, z: 0 }], 150, 45, me, {}), { x: 0.3, y: 0, z: 0 });
});

test('çapraz yürüyünce rakibin yanından kayılır', () => {
  const a = body('a', -2, 0.25);
  const b = body('b', 0, 0);
  simulate(a, b, [5, 0], [0, 0], 120);
  assert.ok(a.x > 0.5, `takıldı: ${a.x}`);
});

test('iç içe doğanlar yumuşakça ayrılır', () => {
  for (const friend of [false, true]) {
    const a = body('a', 0, 0);
    const b = body('b', 0, 0);
    const r = simulate(a, b, [0, 0], [0, 0], 90, { friend });
    assert.ok(r.end > COLLIDE.DIST - COLLIDE.SLOP - 0.02, `ayrılmadı ${r.end}`);
    for (let i = 1; i < r.track.length; i++) assert.ok(r.track[i] - r.track[i - 1] < (2 * COLLIDE.PUSH_MAX * DT) + 1e-6, 'sıçradı');
  }
  const [x, z] = splitDir('a', 'b');
  const [x2, z2] = splitDir('b', 'a');
  assert.ok(Math.abs(x + x2) < 1e-9 && Math.abs(z + z2) < 1e-9);
});

test('tek kişilik koridorda duran takım arkadaşı itilerek ilerletilir', () => {
  const a = body('a', -2, 0);
  const b = body('b', 0, 0);
  const clamp = (p) => {
    p.z = Math.max(-0.05, Math.min(0.05, p.z));
  };
  const r = simulate(a, b, [PLAYER.WALK_SPEED, 0], [0, 0], 300, { friend: true, clamp });
  assert.ok(b.x > 1.5, `arkadaş açılmadı: ${b.x}`);
  assert.ok(a.x < b.x);
  assert.ok(r.min > 0.4, `fazla iç içe: ${r.min}`);
});

test('kafaya basılınca yana kayılıp inilir', () => {
  const me = { id: 'a', x: 0.05, y: H + 0.4, z: 0, h: H };
  const other = body('b', 0, 0);
  const out = { x: 0, z: 0, lift: null };
  const vel = { x: 0, y: 0, z: 0 };
  let f = 0;
  for (; f < 240 && me.y > 0; f++) {
    vel.y -= PLAYER.GRAVITY * DT;
    resolvePlayers(me, vel, [other], DT, out);
    let dy = vel.y * DT;
    if (out.lift !== null) dy = Math.max(dy, Math.min(out.lift - me.y, 3 * DT));
    me.x += (vel.x + out.x) * DT;
    me.z += (vel.z + out.z) * DT;
    me.y = Math.max(0, me.y + dy);
  }
  assert.ok(f < 90, `kafada kaldı (${f} kare)`);
  assert.ok(Math.hypot(me.x, me.z) > COLLIDE.DIST - 0.1);
});

test('donmuş oyuncu itilmez; üst üste katlarda temas yok', () => {
  const out = { x: 0, z: 0, lift: null };
  resolvePlayers(body('a', 0.3, 0), { x: 0, y: 0, z: 0 }, [body('b', 0, 0)], DT, out, true);
  assert.deepEqual([out.x, out.z], [0, 0]);
  assert.equal(contact(body('a', 0, 0), body('b', 0, 0, { y: 3 })), null);
});

test('sunucu: derin iç içe yürüyüş reddedilir, küçük örtüşme ve gecikme hoş görülür', (t) => {
  const { room, join, play, place, clock } = makeRoom(t);
  const a = join('a');
  const b = join('b');
  play();
  const input = (p, x, z) => room.onInput(p.id, { l: p.life, p: [x, p.pos[1], z], y: 0, pi: 0, f: 1 });
  // Küçük örtüşme (0.5 m): sorun yok
  place(a, -0.9, 0, 0);
  place(b, 0, 0, 0);
  clock.t += 1500;
  b.record(clock.t);
  input(a, -0.5, 0);
  assert.equal(a.pos[0], -0.5);
  assert.equal(a.socket.count(MSG.CORRECTION), 0);
  // Derine yürüme: konum kabul edilmez, düzeltme yağmuru olmaz
  for (let i = 0; i < 30; i++) {
    clock.t += 33;
    b.record(clock.t);
    input(a, -0.1, 0);
  }
  assert.equal(a.pos[0], -0.5);
  const n = a.socket.count(MSG.CORRECTION);
  assert.ok(n >= 1 && n <= 4, `düzeltme ${n}`);
  assert.equal(a.socket.last(MSG.CORRECTION).s, 1);
  // Uzaklaşmak serbest
  clock.t += 33;
  input(a, -0.7, 0);
  assert.equal(a.pos[0], -0.7);
  // Rakip az önce buraya geldi, oyuncu onu henüz görmedi: hoş görülür
  place(b, 5, 0, 0);
  for (let i = 0; i < 10; i++) {
    clock.t += 50;
    b.record(clock.t);
  }
  b.pos = [-0.4, 0, 0];
  b.record(clock.t);
  input(a, -0.5, 0);
  assert.equal(a.pos[0], -0.5);
});

test('doğuşta kimse iç içe değil (bütün haritalar, 8 oyuncu)', (t) => {
  for (const map of ['city', 'giant', 'office', 'neoist', 'station']) {
    const { room, join, play } = makeRoom(t, { map, mode: 'ffa' });
    for (let i = 0; i < 8; i++) join(`p${i}`).team = 'ffa';
    play();
    for (let round = 0; round < 6; round++) {
      const list = [...room.players.values()];
      for (const p of list) for (const o of list) if (p !== o) assert.ok(Math.hypot(p.pos[0] - o.pos[0], p.pos[2] - o.pos[2]) >= COLLIDE.DIST || Math.abs(p.pos[1] - o.pos[1]) > H, map);
      for (const p of list) room.spawn(p);
    }
    // Aynı noktaya zorlanan doğuş çevreye kayar ve duvara girmez
    const [a, b] = room.players.values();
    const spot = room.freeSpot([...a.pos], b);
    assert.ok(Math.hypot(spot[0] - a.pos[0], spot[2] - a.pos[2]) >= COLLIDE.DIST);
    assert.ok(!hitsBody(room.solidsAt(), ...spot) && groundBelow(room.solidsAt(), ...spot) > spot[1] - 0.35);
    t.mock.restoreAll();
  }
});

test('botlar birbirinin ve oyuncunun içinden geçmez', (t) => {
  const { room, join, play, clock } = makeRoom(t, { mode: 'ffa' });
  const h = join('h');
  for (let i = 0; i < 7; i++) room.onAddBot('h');
  play();
  let worst = Infinity;
  let deep = 0;
  for (let i = 0; i < 1200; i++) {
    clock.t += 50;
    h.protectedUntil = Infinity;
    h.record(clock.t);
    room.tick();
    if (room.state !== 'playing') break;
    const list = [...room.players.values()].filter((p) => p.alive);
    for (let x = 0; x < list.length; x++) {
      for (let y = x + 1; y < list.length; y++) {
        const [p, o] = [list[x], list[y]];
        if (Math.abs(p.pos[1] - o.pos[1]) > 1) continue;
        const d = Math.hypot(p.pos[0] - o.pos[0], p.pos[2] - o.pos[2]);
        worst = Math.min(worst, d);
        if (d < 0.5) deep++;
      }
    }
  }
  assert.ok(deep < 12, `derin iç içelik ${deep} adım, en yakın ${worst.toFixed(2)} m`);
});
