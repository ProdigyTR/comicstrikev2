import { DUCK, TEAMS, isEnemy } from '@comic-strike/shared/constants.js';
import { MSG } from '@comic-strike/shared/protocol.js';
import { gridFor, groundBelow } from './Bot.js';

const r2 = (v) => Math.round(v * 100) / 100;
const HEAT = 6; // m: kalabalık ölçümünün kare boyu
const places = new Map(); // harita → ördeğin çıkabileceği yerler

/** Doğuş yerinden yürüyerek ulaşılabilen, çevresi açık zemin noktaları (harita başına bir kez hesaplanır) */
export function duckPlaces(mapId, map, solids) {
  if (places.has(mapId)) return places.get(mapId);
  const g = gridFor(mapId, map, solids);
  const { nx, nz, ok, B } = g;
  const at = (i, j) => [-B.x + i + 0.5, -B.z + j + 0.5];
  const cell = (x, z) => Math.floor(z + B.z) * nx + Math.floor(x + B.x);
  const height = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (ok[j * nx + i]) height[j * nx + i] = groundBelow(solids, at(i, j)[0], 0, at(i, j)[1]);
  const seen = new Uint8Array(nx * nz);
  const queue = [];
  for (const list of Object.values(map.spawns)) {
    for (const s of list) {
      const p = s.pos ?? s.p ?? s;
      const c = cell(p[0], p[2]);
      if (ok[c] && !seen[c]) seen[c] = queue.push(c);
    }
  }
  const NEXT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    const i = c % nx;
    const j = (c - i) / nx;
    for (const [dx, dz] of NEXT) {
      const a = i + dx;
      const b = j + dz;
      const n = b * nx + a;
      if (a < 0 || b < 0 || a >= nx || b >= nz || seen[n] || !ok[n] || Math.abs(height[n] - height[c]) > 0.5) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  const rail = map.train ? (x, z) => Math.abs(z - (map.train.z ?? 0)) < 2.6 : () => false;
  const out = [];
  for (const c of queue) {
    const i = c % nx;
    const j = (c - i) / nx;
    const [x, z] = at(i, j);
    if (rail(x, z) || !NEXT.every(([dx, dz]) => seen[(j + dz) * nx + i + dx])) continue;
    if ((map.pads ?? []).some((p) => Math.hypot(p.c[0] - x, p.c[2] - z) < p.r + 1.2)) continue;
    if (Math.abs(groundBelow(solids, x, height[c], z) - height[c]) > 0.01) continue; // basamak kenarı
    out.push([x, height[c], z]);
  }
  places.set(mapId, out);
  return out;
}

/**
 * Altın ördek: oyuncuların en az uğradığı köşede belirir; ilk dokunan canını, mermisini, bombalarını doldurur
 * ve bir seri ödülü kapar. Yerdeki kutularla aynı listede durur (room.drops, k: 'duck').
 */
export class Duck {
  constructor(room) {
    this.room = room;
    this.reset(0);
  }

  reset(now) {
    this.id = 0; // sahnedeki ördeğin kutu numarası
    this.next = now + DUCK.FIRST;
    this.heat = new Map(); // kare → son zamanlarda burada geçen süre
    this.sampled = 0;
  }

  key(x, z) {
    return Math.floor(x / HEAT) * 1000 + Math.floor(z / HEAT);
  }

  tick(now) {
    const { room } = this;
    if (room.gun) return; // Silah Yarışı'nda herkes aynı silahla başlar, ödül yok
    if (now - this.sampled > 1000) {
      this.sampled = now;
      for (const [k, v] of this.heat) this.heat.set(k, v * 0.985);
      for (const p of room.players.values()) {
        if (!p.alive) continue;
        const k = this.key(p.pos[0], p.pos[2]);
        this.heat.set(k, (this.heat.get(k) ?? 0) + 1);
      }
    }
    if (this.id) {
      if (room.drops.has(this.id)) return;
      this.id = 0;
      this.next = now + DUCK.EVERY;
    }
    if (now < this.next) return;
    const p = this.place();
    if (!p) return void (this.next = now + 5000);
    const d = { id: room.nextDropId++, p: p.map(r2), k: 'duck', until: Infinity };
    this.id = d.id;
    room.drops.set(d.id, d);
    room.emit(MSG.DROP, { id: d.id, p: d.p, k: 'duck', n: 1 });
  }

  /** En sakin yer: rastgele adaylardan kalabalığı en az olan; takımlara eşit uzaklıkta olması tercih edilir */
  place() {
    const { room } = this;
    const list = duckPlaces(room.mapId, room.map, room.solids);
    if (!list.length) return null;
    const mid = (l) => l.reduce((a, s) => [a[0] + (s.pos ?? s.p ?? s)[0] / l.length, a[1] + (s.pos ?? s.p ?? s)[2] / l.length], [0, 0]);
    const homes = !room.ffa && room.map.spawns.red ? TEAMS.map((t) => mid(room.map.spawns[t])) : null;
    let best = null;
    let bs = Infinity;
    for (let i = 0; i < 40; i++) {
      const c = list[Math.floor(Math.random() * list.length)];
      if ([...room.players.values()].some((p) => p.alive && Math.hypot(p.pos[0] - c[0], p.pos[2] - c[2]) < DUCK.CLEAR)) continue;
      let s = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) s += (this.heat.get(this.key(c[0] + dx * HEAT, c[2] + dz * HEAT)) ?? 0) * (dx || dz ? 0.35 : 1);
      if (homes) s += Math.abs(Math.hypot(c[0] - homes[0][0], c[2] - homes[0][1]) - Math.hypot(c[0] - homes[1][0], c[2] - homes[1][1])) * DUCK.FAIR;
      if (s < bs) {
        bs = s;
        best = c;
      }
    }
    return best;
  }

  /** Ördeği kapan: can + cephane, gerçek oyuncuya ayrıca bir seri ödülü */
  take(p, now) {
    const { room } = this;
    room.streaks.supply(p);
    if (p.isBot) return;
    const k = Math.random() < DUCK.STRIKE ? 'strike' : 'radar';
    p.rewards ??= [];
    if (!p.rewards.includes(k)) p.rewards.push(k);
    room.streaks.send(p, k);
    room.stat(p, { ducks: 1 }, now);
  }

  /** Bot için: yakındaki ördeğin yeri (yolunu biraz uzatmaya değiyorsa) */
  near(p) {
    const d = this.id && this.room.drops.get(this.id);
    if (!d || Math.abs(d.p[1] - p.pos[1]) > 2 || Math.hypot(d.p[0] - p.pos[0], d.p[2] - p.pos[2]) > DUCK.BOT) return null;
    for (const o of this.room.players.values()) if (o.alive && isEnemy(o, p) && Math.hypot(o.pos[0] - p.pos[0], o.pos[2] - p.pos[2]) < 9) return null;
    return d.p;
  }
}
