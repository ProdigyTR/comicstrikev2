// Seri ödülleri (radar, cephane, hava desteği), can yenilenmesi ve yay hasarı
import test from 'node:test';
import assert from 'node:assert/strict';
import { MSG } from '@comic-strike/shared/protocol.js';
import { KILLSTREAK, REGEN, ARROW, PLAYER } from '@comic-strike/shared/constants.js';
import { makeRoom } from './helpers.js';

/** Maçı başlat: a kırmızıda, b mavide, ikisi de açık alanda, doğuş koruması yok */
function duel(t, opt) {
  const m = makeRoom(t, opt);
  const a = m.join('a');
  const b = m.join('b');
  a.team = 'red';
  b.team = 'blue';
  m.room.startMatch();
  m.clock.t += 60000;
  m.room.tick();
  m.clock.t += 50;
  m.room.tick();
  for (const p of [a, b]) p.protectedUntil = 0;
  return { ...m, a, b };
}

const kill = (m, by, v) => {
  v.alive = true;
  v.hp = 1;
  v.protectedUntil = 0;
  m.room.applyDamage(by, v, false, null, m.clock.t, 50, 'rifle');
};

test('seri ödülleri 3, 5 ve 7 öldürmede bir kez verilir; ölünce seri sıfırlanır', (t) => {
  const m = duel(t);
  for (let i = 1; i <= 7; i++) {
    kill(m, m.a, m.b);
    const want = KILLSTREAK.ORDER.filter((k) => KILLSTREAK[k].NEED <= i);
    assert.deepEqual(m.a.rewards, want, `${i}. öldürme`);
  }
  assert.equal(m.a.socket.last(MSG.STREAKS).got, 'strike');
  kill(m, m.b, m.a);
  assert.equal(m.a.streak, 0);
  assert.equal(m.a.rewards.length, 3, 'kazanılan ödül ölünce kaybolmaz');
  kill(m, m.b, m.b);
  assert.deepEqual(m.b.rewards, [], 'kendini vurmak ödül getirmez');
});

test('olmayan ödül kullanılamaz; bozuk hedef ödülü harcamaz', (t) => {
  const m = duel(t);
  m.room.onUseStreak('a', { k: 'radar' });
  assert.equal(m.all.filter((e) => e.event === MSG.STREAK).length, 0);
  m.a.rewards = ['strike'];
  for (const p of [undefined, [1, 2], [NaN, 0, 0], [9999, 0, 0], ['x', 0, 0], [0, 1e9, 0]]) m.room.onUseStreak('a', { k: 'strike', p });
  for (const d of [null, 5, 'radar', {}, { k: '__proto__' }]) m.room.onUseStreak('a', d);
  assert.deepEqual(m.a.rewards, ['strike']);
});

test('cephane canı, yedek mermiyi ve bombayı doldurur', (t) => {
  const m = duel(t);
  const { a } = m;
  a.rewards = ['supply'];
  a.hp = 12;
  a.reserve[a.loadout.primary] = 0;
  a.nades[a.loadout.nade] = 0;
  m.room.onUseStreak('a', { k: 'supply' });
  assert.equal(a.hp, PLAYER.MAX_HP);
  assert.ok(a.reserve[a.loadout.primary] > 0);
  assert.ok(a.nades[a.loadout.nade] > 0);
  assert.deepEqual(a.rewards, []);
});

test('hava desteği gecikmeyle düşer, hedefteki rakibi vurur, takım arkadaşını vurmaz', (t) => {
  const m = duel(t);
  const { a, b, room, clock } = m;
  const c = m.join('c');
  c.team = 'red';
  c.alive = true;
  c.protectedUntil = 0;
  const S = KILLSTREAK.strike;
  a.rewards = ['strike'];
  const at = [a.pos[0], a.pos[1], a.pos[2] + (a.pos[2] < 0 ? 12 : -12)];
  b.pos = [...at];
  c.pos = [at[0] + 1.2, at[1], at[2]];
  c.hp = b.hp = 100;
  room.onUseStreak('a', { k: 'strike', p: at });
  assert.deepEqual(a.rewards, []);
  const ev = m.all.filter((e) => e.event === MSG.STREAK).at(-1).data;
  assert.ok(ev.ps.length >= 1 && ev.ps.length <= S.BOMBS);
  clock.t += S.DELAY - 200;
  room.streaks.tick(clock.t);
  assert.equal(b.hp, 100, 'bombalar hemen düşmez');
  for (let i = 0; i < 20; i++) {
    clock.t += 100;
    room.streaks.tick(clock.t);
  }
  assert.ok(b.hp < 100, 'hedefteki rakip hasar aldı');
  assert.equal(c.hp, 100, 'takım arkadaşı hasar almadı');
  assert.equal(room.streaks.bombs.length, 0);
});

test('can, son hasardan REGEN.DELAY sonra dolmaya başlar ve hasarla kesilir', (t) => {
  const m = duel(t);
  const { a, b, room, clock } = m;
  room.applyDamage(b, a, false, null, clock.t, 40, 'rifle');
  assert.equal(a.hp, 60);
  const run = (ms) => {
    for (let s = 0; s < ms; s += 50) {
      clock.t += 50;
      room.updateRegen(clock.t, 50);
    }
  };
  run(REGEN.DELAY - 200);
  assert.equal(a.hp, 60);
  run(1200);
  assert.ok(a.hp > 60 + REGEN.PER_SEC * 0.6 && a.hp < 100, `can ${a.hp}`);
  room.applyDamage(b, a, false, null, clock.t, 10, 'rifle');
  const hp = a.hp;
  run(1000);
  assert.equal(a.hp, hp);
  run(REGEN.DELAY + 6000);
  assert.equal(a.hp, 100);
});

test('ok: tam gerilmiş kafa atışı öldürür, gövde iki okta öldürür, az gerilmiş ok zayıftır', (t) => {
  const m = duel(t, { map: 'archery' });
  const { a, b, room, clock } = m;
  const hit = (head, pow) => {
    b.alive = true;
    b.hp = 100;
    b.protectedUntil = 0;
    room.arrowHit({ g: 1, a: 0, pow, by: a, head, direct: b, sim: { p: [...b.pos] }, from: a.pos }, clock.t);
    return 100 - b.hp;
  };
  assert.equal(hit(true, 1), 100);
  const body = hit(false, 1);
  assert.ok(body >= 50 && body < 100, `gövde ${body}`);
  assert.ok(hit(false, 0.4) < body);
  for (const type of ['fire', 'poison']) assert.ok(ARROW[type].DAMAGE + ARROW[type].DOT * ARROW[type].TICKS >= 50, type);
});
