// Altın ördek: çıkacağı yerler, kapma ödülü, istatistik
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, solidsOf } from '@comic-strike/shared/maps.js';
import { DUCK, PLAYER, KILLSTREAK } from '@comic-strike/shared/constants.js';
import { MSG } from '@comic-strike/shared/protocol.js';
import { duckPlaces } from '../src/Duck.js';
import { hitsBody, groundBelow } from '../src/Bot.js';
import { makeRoom } from './helpers.js';

test('her haritada ördeğin çıkabileceği, ayakta durulan yeterli yer var', () => {
  for (const id of Object.keys(MAPS)) {
    const solids = solidsOf(id);
    const list = duckPlaces(id, MAPS[id], solids);
    assert.ok(list.length > 150, `${id}: ${list.length} yer`);
    for (const [x, y, z] of list) {
      assert.ok(!hitsBody(solids, x, y, z), `${id}: (${x}, ${y}, ${z}) duvarın içinde`);
      assert.ok(Math.abs(groundBelow(solids, x, y, z) - y) < 0.01, `${id}: (${x}, ${y}, ${z}) havada`);
    }
  }
});

/** Maçı başlatıp ördeğin çıkmasını bekle */
function hunt(t, opt) {
  const m = makeRoom(t, opt);
  const a = m.join('a');
  m.play();
  const run = (ms) => {
    for (let k = 0; k < ms; k += 500) {
      m.clock.t += 500;
      a.lastInput = m.clock.t;
      m.room.tick();
    }
  };
  run(DUCK.FIRST + 1000);
  const drop = [...m.room.drops.values()].find((d) => d.k === 'duck');
  return { ...m, a, run, drop };
}

test('ördek oyuncudan uzakta çıkar, kapan canını doldurur ve bir seri ödülü alır', (t) => {
  const m = hunt(t);
  assert.ok(m.drop, 'ördek çıktı');
  assert.ok(m.all.some((e) => e.event === MSG.DROP && e.data.k === 'duck' && e.data.n === 1), 'herkese duyuruldu');
  assert.ok(Math.hypot(m.drop.p[0] - m.a.pos[0], m.drop.p[2] - m.a.pos[2]) >= DUCK.CLEAR);
  m.a.hp = 20;
  m.a.alive = true;
  m.place(m.a, ...m.drop.p);
  m.run(500);
  assert.equal(m.a.hp, PLAYER.MAX_HP);
  assert.equal(m.a.rewards.length, 1);
  assert.ok(KILLSTREAK.ORDER.includes(m.a.rewards[0]));
  assert.equal(m.a.socket.last(MSG.STREAKS).got, m.a.rewards[0]);
  assert.equal(m.stats.get('a').ducks, 1);
  assert.ok(![...m.room.drops.values()].some((d) => d.k === 'duck'), 'alınınca kaybolur');
  m.run(DUCK.EVERY + 2000);
  assert.equal([...m.room.drops.values()].filter((d) => d.k === 'duck').length, 1, 'sonra yenisi çıkar');
});

test('Silah Yarışı\'nda ördek çıkmaz', (t) => {
  assert.equal(hunt(t, { mode: 'gun' }).drop, undefined);
});
