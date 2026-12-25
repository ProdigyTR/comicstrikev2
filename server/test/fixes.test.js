// Oyunda görülen tek tek hataların geri gelmemesi için küçük denemeler
import test from 'node:test';
import assert from 'node:assert/strict';
import { MSG } from '@comic-strike/shared/protocol.js';
import { WEAPONS, FLAG, FLAG_STATE, padSteer, PLAYER } from '@comic-strike/shared/constants.js';
import { hitsBody, groundBelow } from '../src/Bot.js';
import { makeRoom, openSpot } from './helpers.js';

const open = (room) => (x, z, r) => {
  for (let dx = -r; dx <= r; dx += 0.5) for (let dz = -r; dz <= r; dz += 0.5) if (hitsBody(room.solids, x + dx, 0, z + dz) || Math.abs(groundBelow(room.solids, x + dx, 0, z + dz)) > 0.05) return false;
  return true;
};

test('havada ölen bayrak taşıyıcının bayrağı ve mermi kutusu yere düşer', (t) => {
  const m = makeRoom(t, { map: 'city', mode: 'ctf' });
  const a = m.join('a');
  const b = m.join('b');
  m.play();
  const [x, z] = openSpot(m.room, open(m.room));
  const flag = m.room.flags[a.team === 'red' ? 'blue' : 'red'];
  flag.state = FLAG_STATE.CARRIED;
  flag.carrier = a;
  m.place(a, x, 6, z);
  m.room.applyDamage(b, a, false, [...a.pos], m.clock.t, 500, 'rifle');
  assert.equal(a.alive, false);
  assert.ok(Math.abs(flag.pos[1]) < 0.05, `bayrak y=${flag.pos[1]}`);
  const box = [...m.room.drops.values()][0];
  assert.ok(box && Math.abs(box.p[1]) < 0.05, `kutu y=${box?.p[1]}`);
});

test('mermi kutusu, öldürerek biriken fazla mermiyi silmez', (t) => {
  const m = makeRoom(t, { mode: 'ffa' });
  const a = m.join('a');
  m.join('b');
  m.play();
  const { primary, pistol } = a.loadout;
  a.reserve[primary] = WEAPONS[primary].RESERVE * 2;
  a.reserve[pistol] = 0;
  m.room.drops.set(1, { id: 1, p: [...a.pos], until: m.clock.t + 9999 });
  m.room.updateDrops(m.clock.t);
  assert.equal(m.room.drops.size, 0);
  assert.equal(a.reserve[primary], WEAPONS[primary].RESERVE * 2);
  assert.ok(a.reserve[pistol] > 0);
});

test('AWP haritasından sonra botlar kendi silahına döner', (t) => {
  const m = makeRoom(t, { map: 'city' });
  m.join('a');
  for (let i = 0; i < 5; i++) m.room.onAddBot('a');
  m.play();
  const bots = [...m.room.players.values()].filter((p) => p.isBot);
  const before = bots.map((p) => p.loadout.primary);
  for (const map of ['sniper', 'city']) {
    m.room.mapId = map;
    m.play();
    if (map === 'sniper') assert.ok(bots.every((p) => p.loadout.primary === 'awp'));
  }
  assert.deepEqual(bots.map((p) => p.loadout.primary), before);
});

test('botlar sis bulutunun arkasını göremez, dibindekini görür', (t) => {
  const m = makeRoom(t, { map: 'sniper' });
  const a = m.join('a');
  m.room.onAddBot('a');
  m.play();
  const bot = [...m.room.players.values()].find((p) => p.isBot);
  const [x, z] = openSpot(m.room, open(m.room), 6);
  m.place(a, x - 6, 0, z);
  m.place(bot, x + 6, 0, z);
  assert.equal(bot.bot.canSee(a), true);
  m.room.smokes.push({ p: [x, 0.1, z], until: m.clock.t + 5000 });
  assert.equal(bot.bot.canSee(a), false);
  m.place(bot, x - 4.5, 0, z);
  assert.equal(bot.bot.canSee(a), true);
  m.place(bot, x + 6, 0, z);
  m.clock.t += 5001;
  assert.equal(bot.bot.canSee(a), true);
});

test('sınır duvarına bakarak hava desteği istenebilir', (t) => {
  const m = makeRoom(t, { map: 'neoist' });
  const a = m.join('a');
  m.play();
  const B = m.room.map.bounds;
  m.place(a, B.x - 8, 0, a.pos[2]);
  assert.notEqual(m.room.streaks.strike(a, [B.x + 0.5, 1.6, a.pos[2]], m.clock.t), false);
});

test('donma haberi ulaşmadan basılan silah tuşu geçerlidir', (t) => {
  const m = makeRoom(t);
  const a = m.join('a');
  m.play();
  a.frozenAt = m.clock.t;
  a.frozenUntil = m.clock.t + 3000;
  m.clock.t += 40;
  m.room.onSwitch('a', a.loadout.pistol);
  assert.equal(a.weapon, a.loadout.pistol);
  m.clock.t += 1000;
  m.room.onSwitch('a', a.loadout.primary);
  assert.equal(a.weapon, a.loadout.pistol);
});

test('odadan çıkanın mayını söner', (t) => {
  const m = makeRoom(t, { mode: 'ffa' });
  const a = m.join('a');
  m.join('b');
  m.play();
  m.room.grenades.push({ g: 7, t: 'mine', by: a, born: m.clock.t, sim: { p: [...a.pos] } });
  m.room.removePlayer('a');
  assert.equal(m.room.grenades.length, 0);
});

test('ofisin hızlı çatı pedinden uçan oyuncu havada geri çekilmez', (t) => {
  const m = makeRoom(t, { map: 'office' });
  const a = m.join('a');
  m.play();
  for (const pad of m.room.map.pads) {
    const f = Math.hypot(pad.v[0], pad.v[2]);
    const [ux, uz] = [pad.v[0] / f, pad.v[2] / f];
    let [x, y, z] = [pad.c[0] - ux * 1.2, pad.c[1], pad.c[2] - uz * 1.2];
    let v = [ux * PLAYER.RUN_SPEED, 0, uz * PLAYER.RUN_SPEED];
    m.place(a, x, y, z);
    a.budget = 1.2; // koşarak gelen oyuncunun birikmiş hakkı olmaz
    let flying = false;
    const late = [];
    const dt = 1 / 60;
    const before = a.socket.count(MSG.CORRECTION);
    for (let i = 0; i < 110; i++) {
      if (!flying && Math.hypot(x - pad.c[0], z - pad.c[2]) < pad.r) {
        flying = true;
        v = [...pad.v];
      }
      if (flying) {
        [v[0], v[2]] = padSteer(v[0], v[2], ux * PLAYER.RUN_SPEED, uz * PLAYER.RUN_SPEED, dt);
        v[1] -= PLAYER.GRAVITY * dt;
      }
      const g = groundBelow(m.room.solids, x + v[0] * dt, y, z + v[2] * dt);
      [x, y, z] = [x + v[0] * dt, Math.max(flying ? y + v[1] * dt : y, Number.isFinite(g) ? g : -99), z + v[2] * dt];
      m.clock.t += 1000 * dt;
      // 30 paket/sn; ağ titremesiyle paketler ikişer ikişer gelir
      if (i % 2) late.push([x, y, z]);
      if (late.length === 2) for (const q of late.splice(0)) m.room.onInput('a', { l: a.life, p: q, y: 0, pi: 0, f: FLAG.MOVING });
      if (flying && v[1] < 0 && y <= g + 0.01) break;
    }
    assert.ok(flying);
    assert.ok(y > 5, `çatıya çıkamadı: y=${y.toFixed(1)}`);
    assert.equal(a.socket.count(MSG.CORRECTION) - before, 0);
  }
});

test('duvarda kırılan molotofun alevi yere yayılır', (t) => {
  const m = makeRoom(t, { mode: 'ffa' });
  const a = m.join('a');
  m.play();
  const [x, z] = openSpot(m.room, open(m.room));
  m.room.explode({ g: 9, t: 'molotov', by: a, sim: { p: [x, 2.4, z] } }, m.clock.t);
  assert.ok(Math.abs(m.room.clouds[0].pos[1]) < 0.05, `alev y=${m.room.clouds[0].pos[1]}`);
  assert.ok(Math.abs(m.all.filter((e) => e.event === MSG.BOOM).at(-1).data.p[1]) < 0.05);
});
