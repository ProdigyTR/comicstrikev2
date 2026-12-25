// Oda kuralları: silah seçimi, atış aralığı, oylama, düzenekler, hava desteği hedefi, yay, isim, botların dikilmemesi
import test from 'node:test';
import assert from 'node:assert/strict';
import { MSG } from '@comic-strike/shared/protocol.js';
import { WEAPONS, KILLSTREAK, PLAYER, REGEN, VOTE } from '@comic-strike/shared/constants.js';
import { castShot } from '../src/HitScan.js';
import { hitsBody } from '../src/Bot.js';
import { makeRoom } from './helpers.js';

const LOAD = { primary: 'rifle', pistol: 'cannon', nade: 'he' };

test('yaşarken yapılan seçim eldeki silahları bozmaz, sonraki doğuşta gelir', (t) => {
  const { room, join, play } = makeRoom(t);
  const a = join('a', { loadout: LOAD });
  play();
  a.fired = true;
  room.onSetLoadout('a', { primary: 'awp', pistol: 'popper', nade: 'smoke' });
  assert.equal(a.socket.last(MSG.LOADOUT).now, false);
  assert.equal(a.socket.last(MSG.LOADOUT).loadout.primary, 'awp');
  for (const w of ['cannon', 'he', 'knife', 'rifle']) {
    room.onSwitch('a', w);
    assert.equal(a.weapon, w);
  }
  room.onSwitch('a', 'awp');
  assert.equal(a.weapon, 'rifle');
  room.spawn(a);
  assert.equal(a.weapon, 'awp');
  assert.equal(a.ammo.awp, WEAPONS.awp.MAG_SIZE);
  // Ateş etmeden önceki seçim hemen uygulanır ve bekleyen seçim kalmaz
  room.onSetLoadout('a', LOAD);
  assert.equal(a.weapon, 'rifle');
  room.spawn(a);
  assert.equal(a.weapon, 'rifle');
});

test('gecikme oynasa da atışlar düşmez; ortalama atış hızı aşılamaz', (t) => {
  const { room, join, play, clock } = makeRoom(t);
  const a = join('a', { loadout: { ...LOAD, primary: 'smg' } });
  play();
  const w = WEAPONS.smg;
  const start = clock.t + 1000;
  const late = [0, 60, 5, 0, 90, 20, 0, 45, 45, 0];
  let at = 0;
  for (let i = 0; i < 20; i++) {
    at = Math.max(at, start + i * w.FIRE_INTERVAL + late[i % late.length]); // sıralı kanal: sonra gelen öne geçemez
    clock.t = at;
    room.onShoot('a', { d: [0, 1, 0] });
  }
  assert.equal(a.ammo.smg, w.MAG_SIZE - 20);
  a.ammo.smg = 1000;
  clock.t += 1000;
  for (let i = 0; i < 1000; i++) {
    clock.t += 5;
    room.onShoot('a', { d: [0, 1, 0] });
  }
  assert.ok(1000 - a.ammo.smg <= 5000 / (w.FIRE_INTERVAL * 0.97) + 4, `${1000 - a.ammo.smg} atış`);
});

test('AWP atışından hemen sonra hızlı bıçak vurur ama AWP beklemesi silinmez', (t) => {
  const m = makeRoom(t);
  const { room, clock } = m;
  const a = m.join('a', { loadout: { ...LOAD, primary: 'awp' } });
  const b = m.join('b');
  a.team = 'red';
  b.team = 'blue';
  m.play();
  const [x, y, z] = a.pos;
  const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dz]) => !hitsBody(room.solids, x + dx * 1.2, y, z + dz * 1.2));
  m.place(b, x + dir[0] * 1.2, y, z + dir[1] * 1.2);
  room.onShoot('a', { d: [0, 1, 0] });
  assert.equal(a.ammo.awp, WEAPONS.awp.MAG_SIZE - 1);
  clock.t += 50;
  room.onSwitch('a', 'knife');
  clock.t += 130;
  b.record(clock.t);
  room.onShoot('a', { d: [dir[0], -0.2, dir[1]] });
  assert.ok(b.hp < 100, 'bıçak vurmadı');
  clock.t += 340;
  room.onSwitch('a', 'awp');
  clock.t += 200;
  room.onShoot('a', { d: [0, 1, 0] });
  assert.equal(a.ammo.awp, WEAPONS.awp.MAG_SIZE - 1, 'bıçak AWP beklemesini sildi');
  clock.t += 900;
  room.onShoot('a', { d: [0, 1, 0] });
  assert.equal(a.ammo.awp, WEAPONS.awp.MAG_SIZE - 2);
});

test('oylama sürerken biri çıkınca çoğunluk yeniden hesaplanır', (t) => {
  const { room, join, play, clock, all } = makeRoom(t);
  join('a');
  join('b');
  play();
  room.players.get('a').kills = 4;
  room.onRestartRequest('a');
  assert.ok(room.vote);
  join('c');
  assert.equal(all.filter((e) => e.event === MSG.VOTE_STATE).at(-1).data.total, 3, 'yeni gelen oylamayı görür');
  room.removePlayer('c');
  clock.t += VOTE.DURATION / 4;
  room.removePlayer('b');
  assert.equal(room.vote, null);
  assert.equal(room.state, 'countdown');
  assert.equal(room.players.get('a').kills, 0);
});

test('pompalı ve alev silahı da tarete hasar verir', (t) => {
  const m = makeRoom(t, { map: 'neoist' });
  const a = m.join('a', { loadout: { ...LOAD, primary: 'shotgun' } });
  m.play();
  const c = m.room.map.gadgets.turret.c;
  // Tareti gören, 3-6 m uzakta bir yer
  let from = null;
  for (let r = 3; r < 6 && !from; r += 0.5) {
    for (let k = 0; k < 24 && !from; k++) {
      const p = [c[0] + Math.cos(k / 3.82) * r, c[1] - 1.6, c[2] + Math.sin(k / 3.82) * r];
      const e = [p[0], p[1] + PLAYER.EYE, p[2]];
      const d = c.map((v, i) => v - e[i]);
      const len = Math.hypot(...d);
      if (castShot(e, d.map((v) => v / len), m.room.solidsAt(), [], len).distance >= len - 0.6) from = p;
    }
  }
  assert.ok(from, 'taret görünmüyor');
  for (const id of ['shotgun', 'flamer']) {
    a.loadout.primary = id;
    a.resetLoadout();
    m.place(a, ...from);
    m.room.gx.turret.hp = 160;
    m.clock.t += 2000;
    m.room.onShoot('a', { d: c.map((v, i) => v - from[i] - (i === 1 ? PLAYER.EYE : 0)) });
    assert.ok(m.room.gx.turret.hp < 160, id);
  }
});

test('duvara bakarak istenen hava desteği tek noktaya yığılmaz', (t) => {
  const m = makeRoom(t);
  const a = m.join('a');
  m.play();
  const s = m.room.solids;
  const eye = [a.pos[0], a.pos[1] + PLAYER.EYE, a.pos[2]];
  let tried = 0;
  for (let k = 0; k < 32; k++) {
    const dir = [Math.cos(k / 5.1), 0, Math.sin(k / 5.1)];
    const hit = castShot(eye, dir, s, [], 80);
    if (hit.distance >= 80 || hit.distance < 6) continue;
    for (const e of [-0.01, 0.01]) {
      m.room.streaks.bombs.length = 0;
      a.rewards = ['strike'];
      m.room.onUseStreak('a', { k: 'strike', p: hit.point.map((c, i) => c + dir[i] * e) });
      const pts = new Set(m.room.streaks.bombs.map((b) => b.p.join()));
      if (!pts.size) continue;
      tried++;
      assert.ok(pts.size >= 3, `${pts.size} ayrı nokta (${k})`);
    }
  }
  assert.ok(tried > 10);
  assert.ok(KILLSTREAK.strike.BOMBS >= 3);
});

test('hava desteği isteyen doğuş korumasını kaybeder', (t) => {
  const { room, join, play, clock } = makeRoom(t);
  const a = join('a');
  play();
  a.protectedUntil = clock.t + 2000;
  a.rewards = ['strike'];
  room.onUseStreak('a', { k: 'strike', p: [a.pos[0], 0, a.pos[2]] });
  assert.equal(a.rewards.length, 0);
  assert.ok(a.protectedUntil <= clock.t);
});

test('botlar yürüyen hedefe ok atarken önüne nişan alır', (t) => {
  const m = makeRoom(t, { map: 'archery', mode: 'ffa' });
  const h = m.join('h');
  m.room.onAddBot('h');
  m.play();
  const bot = [...m.room.players.values()].find((p) => p.bot);
  const shots = [];
  bot.bot.skill = 0.8;
  m.room.onShoot = (id, d) => {
    if (id === bot.id) shots.push(d);
  };
  // Dümdüz boş zeminde, 12 m ötede z yönünde yürüyen hedef
  const floor = [{ min: [-99, -1, -99], max: [99, 0, 99] }];
  m.room.solidsAt = () => floor;
  const [cx, cz] = [-6, 0];
  let lead = 0;
  let counted = 0;
  for (let i = 0; i < 1600; i++) {
    m.clock.t += 50;
    const k = (i * 0.2) % 16;
    const dir = k < 8 ? 1 : -1;
    m.place(bot, cx, 0, cz);
    m.place(h, cx + 12, 0, cz + (k < 8 ? k - 4 : 12 - k));
    h.hp = 100;
    h.record(m.clock.t);
    const n = shots.length;
    m.room.tick();
    if (shots.length === n || k % 8 < 2) continue; // yeni dönmüşse hız ölçümü henüz oturmamıştır
    const d = shots.at(-1).d;
    counted++;
    lead += ((d[2] / d[0]) * 12 - (h.pos[2] - cz)) * dir > 0 ? 1 : -1;
  }
  assert.ok(counted > 5, `${counted} ok`);
  assert.ok(lead > 0, `önüne atılan − arkasına atılan: ${lead} / ${counted}`);
});

test('yay: iki ok arasında gerilebileceğinden güçlü ok atılamaz', (t) => {
  const { room, join, play, clock } = makeRoom(t, { map: 'archery' });
  join('a');
  play();
  const w = WEAPONS.bow;
  const pow = () => room.grenades.at(-1).pow;
  room.onShoot('a', { d: [0, 1, 0], c: 1, a: 0 });
  assert.equal(pow(), 1);
  clock.t += w.FIRE_INTERVAL + w.DRAW_TIME;
  room.onShoot('a', { d: [0, 1, 0], c: 1, a: 0 });
  assert.equal(pow(), 1, 'dürüst tam gerilmiş ok');
  clock.t += w.FIRE_INTERVAL * 0.85;
  room.onShoot('a', { d: [0, 1, 0], c: 1, a: 0 });
  assert.equal(room.grenades.length, 3);
  assert.ok(pow() < 0.6, `güç ${pow()}`);
});

test('uzun lobiden sonraki ilk adım geçmiş süreyi saymaz', (t) => {
  const { room, join, clock } = makeRoom(t, { map: 'giant', mode: 'ffa' });
  join('a');
  room.startMatch();
  clock.t += 50;
  room.tick();
  room.state = 'lobby';
  clock.t += 300000;
  room.startMatch();
  assert.equal(room.lastTick, clock.t);
});

test('yeniden canlanmada can yenileme eski hasarı hatırlamaz; ölüyken can dolmaz', (t) => {
  const { room, join, play, clock } = makeRoom(t);
  const a = join('a');
  play();
  room.applyDamage(a, a, false, null, clock.t, 200, 'fall');
  assert.equal(a.alive, false);
  clock.t += REGEN.DELAY + 100;
  room.updateRegen(clock.t, 200);
  assert.equal(a.hp, 0);
});

test('botlar uzun süre dikilmez (havuz kenarı, dar aralık, engel arkası, tren)', (t) => {
  // mock.method her çağrıyı kaydeder, uzun bot maçında çok yavaş: elle değiştirilir
  const { random } = Math;
  const { now } = Date;
  const plain = { mock: { method: (o, k, f) => (o[k] = f) }, after: (f) => t.after(f) };
  t.after(() => Object.assign(Math, { random }) && Object.assign(Date, { now }));
  for (const [map, seed] of [['pool', 4], ['station', 14], ['neoist', 12], ['giant', 21]]) {
    let sd = seed * 99991;
    Math.random = () => {
      sd = (sd + 0x6d2b79f5) | 0;
      let k = Math.imul(sd ^ (sd >>> 15), 1 | sd);
      k = (k + Math.imul(k ^ (k >>> 7), 61 | k)) ^ k;
      return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
    };
    const { room, join, play, clock, all } = makeRoom(plain, { map });
    const h = join('h');
    for (let i = 0; i < 7; i++) room.onAddBot('h');
    room.limits.score = 9999;
    play();
    const at = new Map();
    let worst = 0;
    for (let i = 0; i < 1800; i++) {
      h.alive = false;
      h.respawnAt = Infinity;
      clock.t += 50;
      room.tick();
      all.length = 0;
      for (const p of room.players.values()) {
        if (!p.bot) continue;
        const s = at.get(p.id);
        if (!p.alive || p.frozen || !s || Math.hypot(p.pos[0] - s[0], p.pos[2] - s[1]) > 1.2) at.set(p.id, [p.pos[0], p.pos[2], clock.t]);
        else worst = Math.max(worst, clock.t - s[2]);
      }
    }
    assert.ok(worst < 12000, `${map}: ${worst} ms`);
  }
});
