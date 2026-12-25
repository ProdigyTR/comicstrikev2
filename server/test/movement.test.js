// Hareket denetimi (server/src/Movement.js): dürüst istemci geri çekilmez, uçma / ışınlanma / duvardan geçme tutmaz
import test from 'node:test';
import assert from 'node:assert/strict';
import { MSG } from '@comic-strike/shared/protocol.js';
import { PLAYER, SLIDE, HOOK, FLAG, MANTLE } from '@comic-strike/shared/constants.js';
import { hitsBody, groundBelow } from '../src/Bot.js';
import { castShot } from '../src/HitScan.js';
import { makeRoom } from './helpers.js';

const DT = 1000 / 30;

/** Tek oyunculu maç; send(x, y, z): bir hareket paketi */
function solo(t, map = 'city') {
  const m = makeRoom(t, { map });
  const a = m.join('a');
  m.play();
  const send = (x, y, z, f = FLAG.MOVING) => m.room.onInput('a', { l: a.life, p: [x, y, z], y: 0, pi: 0, f });
  return { ...m, a, send, fixes: () => a.socket.count(MSG.CORRECTION) };
}

/** x yönünde `len` metre boş ve düz koridor: başlangıç noktası */
function lane(room, len) {
  const B = room.map.bounds;
  const s = room.solids;
  for (let z = -B.z + 2; z < B.z - 2; z += 0.5) {
    for (let x = -B.x + 1; x < B.x - len - 1; x += 0.5) {
      let ok = true;
      for (let d = 0; d <= len && ok; d += 0.3) ok = !hitsBody(s, x + d, 0, z) && Math.abs(groundBelow(s, x + d, 0, z)) < 0.05;
      if (ok) return [x, z];
    }
  }
  throw new Error('koridor yok');
}

test('ağ takılıp paketler toplu gelince kayan oyuncu geri çekilmez', (t) => {
  const m = solo(t);
  const [x0, z] = lane(m.room, 12);
  m.place(m.a, x0, 0, z);
  const step = (SLIDE.SPEED * 50) / 1000; // 20 paket/sn'de bir paketlik kayma
  let x = x0;
  for (let i = 0; i < 5; i++) {
    m.clock.t += 50;
    m.send((x += step), 0, z);
  }
  m.clock.t += 500; // takılma: 10 paket aynı anda gelir
  for (let i = 0; i < 10; i++) m.send((x += step), 0, z);
  assert.equal(m.fixes(), 0);
  assert.ok(Math.abs(m.a.pos[0] - x) < 1e-6);
});

test('sık paketle hız kazanılmaz, tek pakette ışınlanılmaz', (t) => {
  const m = solo(t);
  const [x0, z] = lane(m.room, 20);
  m.place(m.a, x0, 0, z);
  for (let i = 0; i < 90; i++) {
    m.clock.t += 1000 / 90;
    m.send(Math.min(m.a.pos[0] + 0.5, x0 + 20), 0, z); // 45 m/sn
  }
  assert.ok(m.a.pos[0] - x0 < PLAYER.RUN_SPEED * 1.35 + 3, `1 sn'de ${(m.a.pos[0] - x0).toFixed(1)} m`);
  m.place(m.a, x0, 0, z);
  m.clock.t += 400;
  m.send(x0 + 5, 0, z);
  assert.equal(m.a.pos[0], x0);
});

test('zıplama ve tırmanma serbest; havada asılı kalan yere indirilir', (t) => {
  const m = solo(t);
  const [x, z] = lane(m.room, 3);
  m.place(m.a, x, 0, z);
  // Zıplama + tepede tırmanma yüksekliği
  let y = 0;
  let v = PLAYER.JUMP_VELOCITY;
  for (let i = 0; i < 40; i++) {
    m.clock.t += DT;
    v -= (PLAYER.GRAVITY * DT) / 1000;
    y = Math.max(0, y + (v * DT) / 1000);
    m.send(x, y, z);
  }
  for (let i = 1; i <= 10; i++) {
    m.clock.t += DT;
    m.send(x, (MANTLE.TOTAL * i) / 10, z);
  }
  assert.equal(m.fixes(), 0);
  // Uçma: yükselmeye devam / asılı kalma
  let top = 0;
  for (let i = 0; i < 150; i++) {
    m.clock.t += DT;
    m.send(x, m.a.pos[1] + 0.3, z);
    top = Math.max(top, m.a.pos[1]);
  }
  assert.ok(top < 2.6, `yükseklik ${top}`);
  m.place(m.a, x, 0, z);
  m.clock.t += DT;
  m.send(x, 0, z);
  m.clock.t += DT;
  m.send(x, 0.9, z);
  for (let i = 0; i < 90; i++) {
    m.clock.t += DT;
    m.send(x, 0.9, z);
    if (m.a.pos[1] === 0) break;
  }
  assert.equal(m.a.pos[1], 0, 'asılı kaldı');
});

test('pedden fırlayan oyuncu bir çıkıntının dibinden geçerken geri çekilmez', (t) => {
  const m = solo(t, 'neoist');
  const pad = m.room.map.pads.reduce((a, b) => (b.v[1] > a.v[1] ? b : a));
  m.place(m.a, pad.c[0], pad.c[1], pad.c[2]);
  m.clock.t += DT;
  m.send(...pad.c);
  // Yükselirken ayağın hemen altında bir kutu varmış gibi
  const { solidsAt } = m.room;
  const ledge = { min: [pad.c[0] - 1, pad.c[1] + 1.6, pad.c[2] - 1], max: [pad.c[0] + 1, pad.c[1] + 2, pad.c[2] + 1] };
  m.room.solidsAt = (n) => (m.a.pos[1] < pad.c[1] + 2.6 && m.a.pos[1] > pad.c[1] + 1 ? [ledge] : solidsAt.call(m.room, n));
  let v = pad.v[1];
  let y = pad.c[1];
  while (v > -2) {
    m.clock.t += DT;
    v -= (PLAYER.GRAVITY * DT) / 1000;
    y += (v * DT) / 1000;
    m.send(pad.c[0], y, pad.c[2]);
  }
  assert.equal(m.fixes(), 0);
});

test('duvarın içinden geçilmez', (t) => {
  const m = solo(t);
  const s = m.room.solids;
  // İki yanı boş, ince bir duvar bul
  const wall = s.find((b) => {
    const cz = (b.min[2] + b.max[2]) / 2;
    const l = b.min[0] - 0.5;
    const r = b.max[0] + 0.5;
    return b.max[0] - b.min[0] < 0.6 && b.min[1] <= 0.1 && b.max[1] > 1.5 && !hitsBody(s, l, 0, cz) && !hitsBody(s, r, 0, cz) && Math.abs(groundBelow(s, l, 0, cz)) < 0.05 && Math.abs(groundBelow(s, r, 0, cz)) < 0.05;
  });
  assert.ok(wall);
  const z = (wall.min[2] + wall.max[2]) / 2;
  m.place(m.a, wall.min[0] - 0.5, 0, z);
  m.clock.t += 200;
  m.send(wall.max[0] + 0.5, 0, z);
  assert.equal(m.a.pos[0], wall.min[0] - 0.5);
  assert.equal(m.fixes(), 1);
});

test('kanca sadece bir yüzeye tutunur', (t) => {
  const m = solo(t);
  const [x, z] = lane(m.room, 3);
  m.place(m.a, x, 0, z);
  const eye = [x, PLAYER.EYE, z];
  m.room.onHook('a', { p: [x + 1, 1.2, z] });
  assert.equal(m.a.hookUntil, 0, 'boşluğa tutundu');
  const hit = castShot(eye, [0, 0, 1], m.room.solids, [], HOOK.RANGE);
  assert.ok(hit.distance < HOOK.RANGE);
  m.room.onHook('a', { p: hit.point.map((c) => Math.round(c * 100) / 100) });
  assert.ok(m.a.hookUntil > m.clock.t);
});

test('doluysa çevrede seçilen doğuş yeri duvarın öbür yanında olmaz', (t) => {
  const m = makeRoom(t, { map: 'office', mode: 'ffa' });
  const a = m.join('a');
  const b = m.join('b');
  m.play();
  const s = m.room.solids;
  for (const sp of m.room.spawnPoints(a)) {
    m.place(a, sp[0], sp[1], sp[2]);
    const q = m.room.freeSpot(sp, b);
    const d = [q[0] - sp[0], 0, q[2] - sp[2]];
    const len = Math.hypot(d[0], d[2]);
    if (len > 0) assert.ok(castShot([sp[0], sp[1] + 1, sp[2]], d.map((c) => c / len), s, [], len).distance >= len - 1e-6);
  }
});
