// Katı kutular için uzamsal dizin. Haritanın sabit kutuları bir kez ızgaraya yerleştirilir; ışın, gövde ve zemin
// sorguları sadece yakındaki kutulara bakar. Sonuçlar bütün listeyi taramakla birebir aynıdır (server/test/solids.test.js).
//
// Kullanım: solids normal bir dizidir (sabit kutular, ya da sabit + hareketli). Hareketlilerle birleştirilen
// dizilerde solids.base = sabit dizi, solids.dyn = o anki hareketli kutular (bkz. Room.solidsAt).

const EMPTY = [];
const NEAR_CELL = 2; // near() ızgarası (m)
const NEAR_PAD = 1; // near() listesine giren kutuların hücreye en fazla uzaklığı (m)
const RAY_CELL = 4; // ışın ızgarası (m)

class SolidIndex {
  constructor(boxes) {
    this.boxes = boxes;
    const n = boxes.length;
    this.b = new Float64Array(n * 6);
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    boxes.forEach((b, i) => {
      this.b.set([b.min[0], b.min[1], b.min[2], b.max[0], b.max[1], b.max[2]], i * 6);
      x0 = Math.min(x0, b.min[0]);
      z0 = Math.min(z0, b.min[2]);
      x1 = Math.max(x1, b.max[0]);
      z1 = Math.max(z1, b.max[2]);
    });
    if (!n) x0 = z0 = x1 = z1 = 0;
    this.x0 = x0 - NEAR_PAD - 0.01;
    this.z0 = z0 - NEAR_PAD - 0.01;
    this.x1 = x1 + NEAR_PAD + 0.01;
    this.z1 = z1 + NEAR_PAD + 0.01;
    this.stamp = new Uint32Array(n);
    this.tick = 0;
    this.nearGrid = this.fill(NEAR_CELL, NEAR_PAD, (i) => boxes[i]);
    this.rayGrid = this.fill(RAY_CELL, 0.01, (i) => i);
  }

  fill(cell, pad, item) {
    const nx = Math.ceil((this.x1 - this.x0) / cell);
    const nz = Math.ceil((this.z1 - this.z0) / cell);
    const cells = Array.from({ length: nx * nz }, () => []);
    const clampX = (v) => Math.max(0, Math.min(nx - 1, Math.floor((v - this.x0) / cell)));
    const clampZ = (v) => Math.max(0, Math.min(nz - 1, Math.floor((v - this.z0) / cell)));
    this.boxes.forEach((b, i) => {
      for (let j = clampZ(b.min[2] - pad); j <= clampZ(b.max[2] + pad); j++) {
        for (let k = clampX(b.min[0] - pad); k <= clampX(b.max[0] + pad); k++) cells[j * nx + k].push(item(i));
      }
    });
    return { cell, nx, nz, cells };
  }

  /** (x, z) noktasına NEAR_PAD metreden yakın olabilecek bütün kutular */
  near(x, z) {
    if (!(x >= this.x0 && x < this.x1 && z >= this.z0 && z < this.z1)) return EMPTY;
    const g = this.nearGrid;
    return g.cells[Math.floor((z - this.z0) / NEAR_CELL) * g.nx + Math.floor((x - this.x0) / NEAR_CELL)] ?? EMPTY;
  }

  /** i. kutuya giriş uzaklığı; best'ten yakın değilse best (HitScan.rayAABB ile aynı hesap) */
  hit(i, o, d, ix, iy, iz, best) {
    const b = this.b;
    const k = i * 6;
    let tmin = 0;
    let tmax = best;
    for (let a = 0; a < 3; a++) {
      const lo = b[k + a];
      const hi = b[k + a + 3];
      const inv = a === 0 ? ix : a === 1 ? iy : iz;
      if (inv === 0) {
        if (o[a] < lo || o[a] > hi) return best;
        continue;
      }
      const p = (lo - o[a]) * inv;
      const q = (hi - o[a]) * inv;
      const t1 = p > q ? q : p;
      const t2 = p > q ? p : q;
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return best;
    }
    return tmin < best ? tmin : best;
  }

  /** Işının çarptığı en yakın sabit kutunun uzaklığı (yoksa range) */
  ray(o, d, range) {
    const ix = Math.abs(d[0]) < 1e-9 ? 0 : 1 / d[0];
    const iy = Math.abs(d[1]) < 1e-9 ? 0 : 1 / d[1];
    const iz = Math.abs(d[2]) < 1e-9 ? 0 : 1 / d[2];
    let best = range;
    if (!(o[0] > this.x0 && o[0] < this.x1 && o[2] > this.z0 && o[2] < this.z1)) {
      for (let i = 0; i < this.boxes.length; i++) best = this.hit(i, o, d, ix, iy, iz, best);
      return best;
    }
    const { nx, nz, cells } = this.rayGrid;
    let cx = Math.floor((o[0] - this.x0) / RAY_CELL);
    let cz = Math.floor((o[2] - this.z0) / RAY_CELL);
    const sx = ix > 0 ? 1 : -1;
    const sz = iz > 0 ? 1 : -1;
    let tx = ix === 0 ? Infinity : (this.x0 + (cx + (sx > 0 ? 1 : 0)) * RAY_CELL - o[0]) * ix;
    let tz = iz === 0 ? Infinity : (this.z0 + (cz + (sz > 0 ? 1 : 0)) * RAY_CELL - o[2]) * iz;
    const dx = Math.abs(ix) * RAY_CELL;
    const dz = Math.abs(iz) * RAY_CELL;
    if (++this.tick === 0xffffffff) {
      this.stamp.fill(0);
      this.tick = 1;
    }
    const stamp = this.stamp;
    const tick = this.tick;
    while (cx >= 0 && cz >= 0 && cx < nx && cz < nz) {
      const list = cells[cz * nx + cx];
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        if (stamp[i] === tick) continue;
        stamp[i] = tick;
        best = this.hit(i, o, d, ix, iy, iz, best);
      }
      const exit = tx < tz ? tx : tz;
      if (best <= exit) break; // sonraki hücrelerde daha yakını olamaz
      if (tx < tz) {
        cx += sx;
        tx += dx;
      } else {
        cz += sz;
        tz += dz;
      }
    }
    return best;
  }
}

const indexes = new WeakMap();

/** Sabit kutu dizisinin dizini (dizi başına bir kez kurulur). Küçük / geçici diziler için null */
export function indexOf(solids) {
  const base = solids.base ?? solids;
  let ix = indexes.get(base);
  if (ix === undefined) {
    ix = base.length > 40 ? new SolidIndex(base) : null;
    indexes.set(base, ix);
  }
  return ix;
}

/** solids içinden (x, z) çevresindeki 1 m'de bulunabilecek kutular. out: hareketli kutular varsa kullanılacak geçici dizi */
export function nearSolids(solids, x, z, out = []) {
  const ix = indexOf(solids);
  if (!ix) return solids;
  const list = ix.near(x, z);
  const dyn = solids.dyn;
  if (!dyn?.length) return list;
  out.length = 0;
  for (const b of list) out.push(b);
  for (const b of dyn) out.push(b);
  return out;
}
