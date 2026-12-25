import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_IDS, solidsOf, MAPS } from '@comic-strike/shared/maps.js';
import { castShot, rayAABB } from '../src/HitScan.js';
import { nearSolids } from '../src/Solids.js';
import { hitsBody, groundBelow } from '../src/Bot.js';

let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

test('uzamsal dizin bütün listeyi taramakla aynı sonucu verir', () => {
  for (const id of MAP_IDS) {
    const solids = solidsOf(id);
    const plain = solids.map((b) => ({ min: b.min, max: b.max }));
    const B = MAPS[id].bounds;
    for (let i = 0; i < 1500; i++) {
      const o = [(rnd() * 2 - 1) * (B.x + 4), rnd() * 14 - 2, (rnd() * 2 - 1) * (B.z + 4)];
      let d = [rnd() - 0.5, (rnd() - 0.5) * 0.6, rnd() - 0.5];
      if (i % 10 === 0) d = [[1, 0, 0], [0, 0, -1], [0, -1, 0], [0, 1, 0], [-1, 0, 0]][(i / 10) % 5];
      const len = Math.hypot(...d);
      d = d.map((c) => c / len);
      const range = 5 + rnd() * 120;
      let best = range;
      for (const b of plain) {
        const t = rayAABB(o, d, b.min, b.max, best);
        if (t >= 0 && t < best) best = t;
      }
      assert.ok(Math.abs(castShot(o, d, solids, [], range).distance - best) < 1e-9, `${id} ışın ${i}`);
      const small = (r) => plain.filter((b) => o[0] + r > b.min[0] && o[0] - r < b.max[0] && o[2] + r > b.min[2] && o[2] - r < b.max[2]);
      const near = new Set(nearSolids(solids, o[0], o[2]).map((b) => b.min));
      for (const b of small(1)) assert.ok(near.has(b.min), `${id} yakın kutu eksik`);
      // 40'tan kısa diziler dizinsiz (düz tarama) çalışır: karşılaştırma için parçalara böl
      let hit = false;
      let g = -Infinity;
      for (let k = 0; k < plain.length; k += 30) {
        const part = plain.slice(k, k + 30);
        hit ||= hitsBody(part, ...o);
        g = Math.max(g, groundBelow(part, ...o));
      }
      assert.equal(hitsBody(solids, ...o), hit);
      assert.equal(groundBelow(solids, ...o), g);
    }
  }
});
