import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, LOADOUT_OPTIONS, HITBOX, rangeMult, hitDamage, reloadMs, timeToKill } from '@comic-strike/shared/constants.js';
import { castShot } from '../src/HitScan.js';
import { makeRoom } from './helpers.js';

const guns = [...LOADOUT_OPTIONS.primary, ...LOADOUT_OPTIONS.pistol].map((id) => WEAPONS[id]);
const ttk = (id, d, z) => timeToKill(WEAPONS[id], d, z).ms;

test('her silahın kullanım değerleri tam', () => {
  for (const w of guns) {
    assert.equal(typeof w.RECOIL.up, 'number', w.id);
    assert.equal(typeof w.RECOIL.recover, 'number', w.id);
    for (const k of ['ADS_MS', 'SPRINT_OUT_MS', 'MOVE_MULT', 'RELOAD_MS', 'RELOAD_EMPTY_MS', 'RELOAD_TIME', 'SPREAD_BASE', 'SPREAD_MOVE', 'SPREAD_RUN', 'SPREAD_AIR', 'SPEED_MULT']) {
      assert.ok(Number.isFinite(w[k]), `${w.id}.${k}`);
    }
    assert.ok(w.ROLE && w.BEST.length === 2, w.id);
    assert.ok(w.RELOAD_MS <= w.RELOAD_EMPTY_MS);
    if (w.RANGE_FALL) assert.ok(w.RANGE_FALL[0] < w.RANGE_FALL[1] && w.RANGE_FALL[2] > 0 && w.RANGE_FALL[2] <= 1, w.id);
  }
});

test('mesafe düşüşü: sınırlarda sürekli ve azalan', () => {
  const w = WEAPONS.rifle;
  const [a, b, m] = w.RANGE_FALL;
  assert.equal(rangeMult(w, 0), 1);
  assert.equal(rangeMult(w, a), 1);
  assert.ok(Math.abs(rangeMult(w, (a + b) / 2) - (1 + m) / 2) < 1e-9);
  assert.equal(rangeMult(w, b), m);
  assert.equal(rangeMult(w, 999), m);
  assert.equal(rangeMult({}, 50), 1);
  assert.equal(rangeMult(w, NaN), 1);
});

test('denge: öldürme süreleri hedef aralıkta, her silah kendi mesafesinde iyi', () => {
  for (const id of ['rifle', 'carbine', 'smg', 'lmg']) {
    const w = WEAPONS[id];
    const mid = (w.BEST[0] + w.BEST[1]) / 2;
    assert.ok(ttk(id, mid) >= 250 && ttk(id, mid) <= 420, `${id} ${ttk(id, mid)}`);
  }
  const autos = ['rifle', 'carbine', 'smg', 'lmg'];
  const best = (d) => autos.reduce((a, b) => (ttk(b, d) < ttk(a, d) ? b : a));
  assert.equal(best(6), 'smg');
  assert.ok(['rifle', 'carbine'].includes(best(24)));
  assert.equal(best(60), 'lmg');
  // AWP: kafa ve göğüs tek atış, karın ve bacak değil
  assert.equal(ttk('awp', 60, 'head'), 0);
  assert.equal(ttk('awp', 60, 'chest'), 0);
  assert.ok(ttk('awp', 60, 'body') > 0 && ttk('awp', 60, 'leg') > 0);
  // Pompalı: sadece dibinde tek atış
  assert.equal(ttk('shotgun', 4), 0);
  assert.ok(ttk('shotgun', 9) > 0);
  // Tabancalar ana silahlardan yavaş ama işe yarar
  for (const id of LOADOUT_OPTIONS.pistol) assert.ok(ttk(id, 8) > 400 && ttk(id, 8) < 900, `${id} ${ttk(id, 8)}`);
  // Alev / dondurucu tek başına baskın değil
  assert.ok(ttk('flamer', 3) >= 600);
  assert.ok(ttk('freezer', 3) >= 1500);
});

test('isabet bölgesi: kafa, göğüs, karın, bacak', () => {
  const v = { player: {}, pos: [0, 0, -10], crouch: false };
  const zone = (y) => castShot([0, y, 0], [0, 0, -1], [], [v], 50).zone;
  assert.equal(zone(HITBOX.HEAD_Y), 'head');
  assert.equal(zone(HITBOX.CHEST_BOTTOM + 0.1), 'chest');
  assert.equal(zone(HITBOX.LEG_TOP + 0.05), 'body');
  assert.equal(zone(0.3), 'leg');
});

test('sunucu atışı mesafe düşüşünü ve bölgeyi uygular', (t) => {
  const { room, join, play, place, clock } = makeRoom(t, { map: 'sniper' });
  room.map.forceLoadout; // bu haritada ana silah AWP
  const a = join('a');
  const b = join('b');
  play();
  a.team = 'red';
  b.team = 'blue';
  // Duvarlardan bağımsız olsun: katı kutular yok sayılır
  room.solidsAt = () => [];
  const shot = (id, dist, y) => {
    a.weapon = id;
    a.ammo[id] = 5;
    a.reloadUntil = 0;
    b.hp = 100;
    b.alive = true;
    clock.t += 5000;
    place(a, 0, 0, 0);
    place(b, 0, 0, -dist);
    const e = [0, 1.55, 0];
    room.onShoot('a', { d: [0, y - e[1], -dist] });
    return 100 - b.hp;
  };
  const w = WEAPONS.smg;
  assert.equal(shot('smg', 5, 0.9), Math.round(w.DAMAGE));
  assert.equal(shot('smg', 40, 0.9), Math.round(w.DAMAGE * w.RANGE_FALL[2]));
  assert.equal(shot('smg', 5, 0.3), Math.round(hitDamage(w, 5, 'leg')));
  assert.equal(shot('awp', 40, 1.15), 100);
  assert.equal(shot('awp', 40, 0.9), 90);
});

test('dolu şarjörle taktik, boşla uzun doldurma', (t) => {
  const { join, play, room, clock } = makeRoom(t);
  const a = join('a', { loadout: { primary: 'rifle' } });
  join('b');
  play();
  a.weapon = 'rifle';
  a.ammo.rifle = 12;
  room.onReload('a');
  assert.equal(a.reloadUntil - clock.t, WEAPONS.rifle.RELOAD_MS);
  a.reloadUntil = 0;
  a.ammo.rifle = 0;
  room.onReload('a');
  assert.equal(a.reloadUntil - clock.t, WEAPONS.rifle.RELOAD_EMPTY_MS);
  clock.t = a.reloadUntil;
  a.bot = null;
  room.tick();
  assert.equal(a.ammo.rifle, WEAPONS.rifle.MAG_SIZE);
  assert.equal(reloadMs(WEAPONS.rifle, 1), WEAPONS.rifle.RELOAD_MS);
});

test('arkadan bıçak tek vuruş, önden değil', (t) => {
  const { room, join, play, place, clock } = makeRoom(t);
  const a = join('a');
  const b = join('b');
  play();
  a.team = 'red';
  b.team = 'blue';
  room.solidsAt = () => [];
  const stab = (yaw) => {
    clock.t += 3000;
    a.weapon = 'knife';
    b.hp = 100;
    b.alive = true;
    b.yaw = yaw;
    place(a, 0, 0, 0);
    place(b, 0, 0, -1.2);
    room.onShoot('a', { d: [0, -0.4, -1] });
    return 100 - b.hp;
  };
  assert.equal(stab(0), 100); // kurban da -Z'ye bakıyor: sırtı dönük
  assert.equal(stab(Math.PI), 50); // yüz yüze
});
