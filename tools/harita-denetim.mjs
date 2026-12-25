// Harita denetimi: bütün haritaları (ya da verilenleri) gerçek hareket kurallarıyla tarar, sorunları koordinatlarıyla yazar.
//   node tools/harita-denetim.mjs                 → hepsi
//   node tools/harita-denetim.mjs archery pool    → sadece bunlar
//   node tools/harita-denetim.mjs archery --bilgi → bilgi satırları da (alçak geçitler, yüksek yüzeyler, ince direkler)
// Çıkış kodu: HATA varsa 1, yoksa 0.
//
// Neye bakar?
//  · Görüntü: titreşen (aynı düzlemde, farklı renkli) yüzeyler, eş / boş kutular, havada duran ve duvara gömülü parçalar,
//    içinden geçilen ama duvar / siper gibi görünen süsler, arkası boş kalan pencere ve tabelalar
//  · Hareket: 25 cm'lik ızgarada, her kattaki durulabilir noktalar. Basamak 0.45, zıplama + havada basamak ≈ 1.5 m,
//    koşarak atlama, çömelme, pedler, portal ve asansörler. Tuzak çukurlar, harita dışına kaçış, ulaşılamayan bayraklar
//  · Doğuş: duvar içinde / zeminsiz / birbirine yakın noktalar, duvara bakan doğuş, doğuştan doğuşa görüş
//  · Pedler: gerçek fizik motoruyla (Rapier) fırlatma denemesi. Botlar: sunucunun A* ızgarası bölünmüş mü
import { MAPS } from '../shared/maps.js';
import { PLAYER, PAD, padSteer } from '../shared/constants.js';

const args = process.argv.slice(2);
const INFO = args.includes('--bilgi');
const only = args.filter((a) => !a.startsWith('--'));
const ids = only.length ? only : Object.keys(MAPS);

const STEP = 0.46; // kendiliğinden çıkılan basamak
const STAND = 1.74; // ayakta gereken boşluk (gövde 1.7 + kontrolcü payı)
const DUCK = 1.18; // çömelince gereken boşluk
const R = 0.33;
const CELL = 0.25;
const PLAY_AREA = { office: { x: [-32, 43], z: [-42, 40] } }; // sınırları bounds'tan dar olan haritalar (çitin içi)
const r1 = (v) => (Math.round(v * 10) / 10 + 0).toFixed(1);
const r2 = (v) => Math.round(v * 100) / 100 + 0;
const at = (x, y, z) => `(${r1(x)}, ${r1(y)}, ${r1(z)})`;
const size = (b) => `${r2(b.max[0] - b.min[0])}×${r2(b.max[1] - b.min[1])}×${r2(b.max[2] - b.min[2])}`;
const mid = (b) => [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2);

// ---------------- Kutu dizini (XZ ızgarası) ----------------
class Index {
  constructor(boxes, cell = 3) {
    this.cell = cell;
    this.map = new Map();
    this.big = [];
    this.stamp = new Int32Array(boxes.length);
    this.n = 0;
    this.boxes = boxes;
    boxes.forEach((b, i) => {
      if ((b.max[0] - b.min[0]) * (b.max[2] - b.min[2]) > 2500) return this.big.push(i);
      this.cells(b, (k) => (this.map.get(k) ?? this.map.set(k, []).get(k)).push(i));
    });
  }

  cells(b, fn) {
    const c = this.cell;
    for (let i = Math.floor(b.min[0] / c); i <= Math.floor(b.max[0] / c); i++) {
      for (let j = Math.floor(b.min[2] / c); j <= Math.floor(b.max[2] / c); j++) fn(i * 100003 + j);
    }
  }

  /** a kutusuyla (pay kadar büyütülmüş) kesişen kutular */
  near(a, pad = 0) {
    this.n++;
    const q = { min: [a.min[0] - pad, 0, a.min[2] - pad], max: [a.max[0] + pad, 0, a.max[2] + pad] };
    const out = [];
    const take = (i) => {
      if (this.stamp[i] === this.n) return;
      this.stamp[i] = this.n;
      const b = this.boxes[i];
      for (let k = 0; k < 3; k++) if (b.max[k] < a.min[k] - pad || b.min[k] > a.max[k] + pad) return;
      out.push(i);
    };
    this.big.forEach(take);
    this.cells(q, (k) => this.map.get(k)?.forEach(take));
    return out;
  }

  /** Nokta bir kutunun içinde mi (skip: hariç tutulan sıra numaraları) */
  inside(p, skip, test) {
    for (const i of this.near({ min: p, max: p })) {
      const b = this.boxes[i];
      if (skip.includes(i) || (test && !test(b))) continue;
      if (p[0] > b.min[0] && p[0] < b.max[0] && p[1] > b.min[1] && p[1] < b.max[1] && p[2] > b.min[2] && p[2] < b.max[2]) return true;
    }
    return false;
  }

  /** Işın: en yakın kutuya mesafe */
  ray(o, d, max, test) {
    const a = { min: [0, 1, 2].map((i) => Math.min(o[i], o[i] + d[i] * max)), max: [0, 1, 2].map((i) => Math.max(o[i], o[i] + d[i] * max)) };
    let best = max;
    for (const i of this.near(a)) {
      const b = this.boxes[i];
      if (test && !test(b)) continue;
      let t0 = 0;
      let t1 = best;
      for (let k = 0; k < 3 && t0 <= t1; k++) {
        if (Math.abs(d[k]) < 1e-9) {
          if (o[k] < b.min[k] || o[k] > b.max[k]) t1 = -1;
          continue;
        }
        const p = (b.min[k] - o[k]) / d[k];
        const q = (b.max[k] - o[k]) / d[k];
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
      }
      if (t0 <= t1 && t0 < best) best = t0;
    }
    return best;
  }
}

/** Renk → paletteki adı (rapor okunabilsin) */
function namer(map) {
  const m = new Map();
  for (const [k, v] of Object.entries(map.palette ?? {})) {
    for (const [i, c] of [v].flat().entries()) m.set(c.toLowerCase(), [...(m.get(c.toLowerCase()) ?? []), Array.isArray(v) ? `${k}[${i}]` : k]);
  }
  const fn = (c) => m.get(c.toLowerCase())?.join('/') ?? c;
  fn.map = m;
  return fn;
}

// ---------------- 1) Görüntü denetimi ----------------
function visual(map, rep) {
  const boxes = map.boxes;
  const idx = new Index(boxes);
  const name = namer(map);
  const label = (b) => `${name(b.color)} ${size(b)} @${at(...mid(b))}`;
  const seenKey = new Map();
  boxes.forEach((b, i) => {
    if ([0, 1, 2].some((k) => !(b.max[k] - b.min[k] > 0.0005))) rep('HATA', 'boş kutu', label(b));
    const key = [...b.min, ...b.max].map((v) => v.toFixed(3)).join();
    if (seenKey.has(key)) {
      const o = boxes[seenKey.get(key)];
      rep(o.color === b.color ? 'UYARI' : 'HATA', 'eş kutu', `${label(b)} = ${name(o.color)}`);
    } else seenKey.set(key, i);
  });
  // Palette dışı renkler ve aynı renkli iki ad
  const raw = new Map();
  for (const b of boxes) if (!name.map.has(b.color.toLowerCase())) raw.set(b.color, (raw.get(b.color) ?? 0) + 1);
  if (raw.size) rep('UYARI', 'palette dışı renk', [...raw].map(([c, n]) => `${c}×${n}`).join(' '));
  for (const [c, names] of name.map) if (names.length > 1) rep('UYARI', 'aynı renkli palette adları', `${c}: ${names.join(', ')}`);

  // Titreşen yüzeyler: aynı yöne bakan, aynı düzlemde, farklı renkli ve görünür
  const EPS = 0.0025;
  const fights = new Map();
  boxes.forEach((a, i) => {
    for (const j of idx.near(a, EPS)) {
      if (j <= i) continue;
      const b = boxes[j];
      if (a.color === b.color || a.glass || b.glass) continue;
      for (let k = 0; k < 3; k++) {
        const u = (k + 1) % 3;
        const v = (k + 2) % 3;
        const u0 = Math.max(a.min[u], b.min[u]);
        const u1 = Math.min(a.max[u], b.max[u]);
        const v0 = Math.max(a.min[v], b.min[v]);
        const v1 = Math.min(a.max[v], b.max[v]);
        if (u1 - u0 < 0.02 || v1 - v0 < 0.02 || (u1 - u0) * (v1 - v0) < 0.004) continue;
        for (const side of ['min', 'max']) {
          if (Math.abs(a[side][k] - b[side][k]) > EPS) continue;
          const s = side === 'max' ? 1 : -1;
          if (k === 1 && s < 0 && a.min[1] < 0.02) continue; // yere oturan kutuların altı görünmez
          // görünür mü: ortak alanda birkaç noktanın önü açık mı
          let vis = 0;
          for (const [fu, fv] of [[0.5, 0.5], [0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]]) {
            const p = [0, 0, 0];
            p[k] = a[side][k] + s * 0.004;
            p[u] = u0 + (u1 - u0) * fu;
            p[v] = v0 + (v1 - v0) * fv;
            const out = Math.abs(p[0]) > map.bounds.x + 0.65 || Math.abs(p[2]) > map.bounds.z + 0.65; // sınır duvarının arkası görünmez
            if (!out && !idx.inside(p, [i, j])) vis++;
          }
          if (!vis) continue;
          const key = `${name(a.color)} ~ ${name(b.color)}`;
          const list = fights.get(key) ?? fights.set(key, []).get(key);
          list.push({ area: (u1 - u0) * (v1 - v0), p: [0, 1, 2].map((q) => (q === k ? a[side][k] : q === u ? (u0 + u1) / 2 : (v0 + v1) / 2)), ax: 'xyz'[k] });
        }
      }
    }
  });
  for (const [key, l] of fights) {
    l.sort((p, q) => q.area - p.area);
    rep('HATA', 'titreşen yüzey', `${key}: ${l.length} yerde, en büyüğü ${r2(l[0].area)} m² ${l[0].ax} yüzü ${at(...l[0].p)}${l[1] ? ` · ${at(...l[1].p)}` : ''}`, l.length);
  }

  // Havada duran parçalar: zemine / duvara değerek bağlanan parçalar dışında kalanlar
  const link = new Uint8Array(boxes.length);
  const queue = [];
  boxes.forEach((b, i) => {
    if (b.min[1] <= 0.03 && b.max[1] > -1.01) {
      link[i] = 1;
      queue.push(i);
    }
  });
  while (queue.length) {
    const i = queue.pop();
    for (const j of idx.near(boxes[i], 0.03)) {
      if (link[j]) continue;
      link[j] = 1;
      queue.push(j);
    }
  }
  const floating = new Set();
  boxes.forEach((b, i) => {
    if (!link[i]) floating.add(i);
  });
  const done = new Set();
  for (const i of floating) {
    if (done.has(i)) continue;
    const group = [i];
    done.add(i);
    for (let q = 0; q < group.length; q++) for (const j of idx.near(boxes[group[q]], 0.03)) if (floating.has(j) && !done.has(j)) done.add(j), group.push(j);
    const solid = group.some((q) => boxes[q].solid);
    const hang = Math.min(...group.map((q) => boxes[q].min[1]));
    const hung = !solid && group.every((i) => /^lamp/.test(name(boxes[i].color) ?? '')); // tavandan sarkan lamba normal
    rep(solid ? 'HATA' : hung ? 'bilgi' : 'UYARI', solid ? 'havada duran katı' : 'havada duran süs', `${group.length} parça, altı y=${r2(hang)}: ${label(boxes[i])}`);
  }

  // Tamamen gömülü süsler ve arkası boş kalan pencere / tabela
  boxes.forEach((b, i) => {
    if (b.solid) return;
    const d = [0, 1, 2].map((k) => b.max[k] - b.min[k]);
    const c = mid(b);
    let open = 0;
    for (let k = 0; k < 3; k++) {
      for (const s of [-1, 1]) {
        const u = (k + 1) % 3;
        const v = (k + 2) % 3;
        for (const [fu, fv] of [[0, 0], [0.42, 0.42], [-0.42, 0.42], [0.42, -0.42], [-0.42, -0.42]]) {
          const p = [...c];
          p[k] += s * (d[k] / 2 + 0.002);
          p[u] += d[u] * fu;
          p[v] += d[v] * fv;
          if (!idx.inside(p, [i], (o) => !o.glass)) open++;
        }
      }
    }
    if (!open) rep('UYARI', 'tamamen gömülü süs', label(b));
    const thin = d[0] <= 0.16 ? 0 : d[2] <= 0.16 ? 2 : -1;
    if (thin >= 0 && d[1] >= 0.5 && d[2 - thin] >= 0.5 && b.max[1] > 0.4) {
      const u = 2 - thin;
      let back = 0;
      let gap = null;
      const pts = [[0, 0], [0.45, 0.45], [-0.45, 0.45], [0.45, -0.45], [-0.45, -0.45]];
      for (const [fu, fv] of pts) {
        const p = [...c];
        p[u] += d[u] * fu;
        p[1] += d[1] * fv;
        const hit = [-1, 1].some((s) => {
          const q = [...p];
          q[thin] += s * (d[thin] / 2 + 0.06);
          return idx.inside(q, [i], (o) => o.solid) || idx.inside(p, [i], (o) => o.solid);
        });
        if (hit) back++;
        else gap ??= p;
      }
      if (back > 1 && gap) rep('UYARI', 'pano / pencere kısmen boşlukta', `${label(b)} boş nokta ${at(...gap)}`);
    }
  });
  const B = map.bounds;
  boxes.forEach((b) => {
    if (!b.solid || b.max[0] - b.min[0] > 100 || b.max[2] - b.min[2] > 110) return;
    if (b.min[0] > B.x + 2.5 || b.max[0] < -B.x - 2.5 || b.min[2] > B.z + 2.5 || b.max[2] < -B.z - 2.5) rep('bilgi', 'sınır dışında katı (manzara)', label(b));
  });
  return { idx, name, label };
}

// ---------------- 2) Yürünebilirlik ızgarası ----------------
class Nav {
  constructor(map) {
    this.map = map;
    const B = map.bounds;
    this.solids = map.boxes.filter((b) => b.solid);
    for (const g of map.gadgets?.glass ?? []) this.solids.push({ ...g, solid: true });
    this.g = PLAYER.GRAVITY * (map.gravity ?? 1);
    this.jump = PLAYER.JUMP_VELOCITY ** 2 / (2 * this.g) + 0.42; // havada da basamak çıkılır (fizik motoruyla ölçüldü: 1.53 m)
    this.x0 = -B.x - 4;
    this.z0 = -B.z - 4;
    this.nx = Math.ceil((B.x + 4) * 2 / CELL);
    this.nz = Math.ceil((B.z + 4) * 2 / CELL);
    const N = this.nx * this.nz;
    this.body = Array.from({ length: N }, () => []); // hücre merkezindeki gövdeye değen kutular [alt, üst, merkezi kaplıyor mu]
    const lo = new Set();
    this.solids.forEach((b) => {
      const i0 = Math.max(0, Math.floor((b.min[0] - R - this.x0) / CELL));
      const i1 = Math.min(this.nx - 1, Math.floor((b.max[0] + R - this.x0) / CELL));
      const j0 = Math.max(0, Math.floor((b.min[2] - R - this.z0) / CELL));
      const j1 = Math.min(this.nz - 1, Math.floor((b.max[2] + R - this.z0) / CELL));
      for (let j = j0; j <= j1; j++) {
        const z = this.z0 + (j + 0.5) * CELL;
        const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
        for (let i = i0; i <= i1; i++) {
          const x = this.x0 + (i + 0.5) * CELL;
          const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
          const d = Math.hypot(dx, dz);
          if (d < R) this.body[j * this.nx + i].push([b.min[1], b.max[1], d]);
        }
      }
    });
    lo.clear();
    this.start = new Int32Array(N + 1);
    const cell = [];
    const ys = [];
    const duck = [];
    for (let c = 0; c < N; c++) {
      this.start[c] = ys.length;
      const list = this.body[c];
      const tops = [];
      for (const [, top, d] of list) if (d < 0.18 && !tops.some((t) => Math.abs(t - top) < 0.02)) tops.push(top);
      tops.sort((a, b) => a - b);
      for (const t of tops) {
        const room = this.room(c, t);
        if (room < DUCK) continue;
        cell.push(c);
        ys.push(t);
        duck.push(room < STAND ? 1 : 0);
      }
    }
    this.start[N] = ys.length;
    this.cell = Int32Array.from(cell);
    this.y = Float32Array.from(ys);
    this.duck = Uint8Array.from(duck);
    this.n = ys.length;
  }

  /** c hücresinde y'de duran oyuncunun başının üstündeki boşluk (0: gövde sığmıyor) */
  room(c, y) {
    let h = 99;
    for (const [lo, hi, d] of this.body[c]) {
      if (hi <= y + 0.03) continue;
      if (d < 0.12 && lo < y + 0.3) return 0; // merkezi bir kutunun içinde
      if (hi <= y + STEP) continue;
      if (lo < y + STEP) return 0;
      h = Math.min(h, lo - y);
    }
    return h;
  }

  /** c hücresinde ylo..yhi arası boş mu */
  free(c, ylo, yhi) {
    for (const [lo, hi] of this.body[c]) if (hi > ylo && lo < yhi) return false;
    return true;
  }

  pos(n) {
    const c = this.cell[n];
    return [this.x0 + ((c % this.nx) + 0.5) * CELL, this.y[n], this.z0 + (Math.floor(c / this.nx) + 0.5) * CELL];
  }

  at(x, z) {
    const i = Math.floor((x - this.x0) / CELL);
    const j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }

  /** (x, y, z)'ye en yakın düğüm */
  find(x, y, z, rad = 0.6, dy = 0.5) {
    let best = -1;
    let bd = Infinity;
    const k = Math.ceil(rad / CELL);
    for (let j = -k; j <= k; j++) {
      for (let i = -k; i <= k; i++) {
        const c = this.at(x + i * CELL, z + j * CELL);
        if (c < 0) continue;
        for (let n = this.start[c]; n < this.start[c + 1]; n++) {
          const d = Math.hypot(i, j) * CELL + Math.abs(this.y[n] - y) * 2;
          if (Math.abs(this.y[n] - y) <= dy && d < bd) {
            bd = d;
            best = n;
          }
        }
      }
    }
    return best;
  }

  /** Yürüme / zıplama / düşme komşuları: fn(komşu, tür) — tür 0 yürü, 1 zıpla, 2 düş */
  steps(n, fn) {
    const c = this.cell[n];
    const y = this.y[n];
    const i = c % this.nx;
    let edge = false;
    for (const [d, ok] of [[1, i < this.nx - 1], [-1, i > 0], [this.nx, c + this.nx < this.body.length], [-this.nx, c >= this.nx]]) {
      if (!ok) continue;
      const e = c + d;
      let level = false;
      for (let m = this.start[e]; m < this.start[e + 1]; m++) {
        const dh = this.y[m] - y;
        const duck = this.duck[n] || this.duck[m];
        if (Math.abs(dh) <= STEP) {
          const top = Math.max(y, this.y[m]) + (duck ? DUCK : STAND);
          if ((dh <= 0.03 || this.free(c, y + STEP, top)) && (dh >= -0.03 || this.free(e, this.y[m] + STEP, top))) {
            fn(m, 0);
            level = true;
          }
        } else if (dh > 0) {
          if (dh <= this.jump && !duck && this.free(c, y + STEP, this.y[m] + STAND)) fn(m, 1);
        } else if (this.free(e, this.y[m] + STEP, y + (duck ? DUCK : STAND))) fn(m, 2);
      }
      if (!level) edge = true;
    }
    return edge;
  }

  /** Balistik uçuş: düştüğü düğüm (yoksa -1). steer: havada hız düzeltmesi [vx, vz, oran] */
  fly(p, v, steer, tall = PLAYER.HEIGHT) {
    let [x, y, z] = p;
    let [vx, vy, vz] = v;
    const dt = 1 / 40;
    let c = this.at(x, z);
    for (let t = 0; t < 6; t += dt) {
      if (steer) {
        if (steer[2] === 1.2) [vx, vz] = padSteer(vx, vz, steer[0], steer[1], dt); // pedden uçuş
        else {
          const k = Math.min(1, steer[2] * dt);
          vx += (steer[0] - vx) * k;
          vz += (steer[1] - vz) * k;
        }
      }
      vy -= this.g * dt;
      const nx = x + vx * dt;
      const nz = z + vz * dt;
      const e = this.at(nx, nz);
      if (e < 0) return -2; // ızgaranın dışına uçtu
      if (e === c || this.free(e, y + STEP, y + tall)) {
        x = nx;
        z = nz;
        c = e;
      } else {
        vx = 0;
        vz = 0;
      }
      let ny = y + vy * dt;
      if (vy > 0) {
        if (!this.free(c, y + STEP, ny + tall)) vy = 0, (ny = y);
      } else {
        for (let m = this.start[c + 1] - 1; m >= this.start[c]; m--) {
          if (this.y[m] <= y + STEP && this.y[m] >= ny - 0.02) return m;
        }
        if (ny < -8) return -1;
      }
      y = ny;
    }
    return -1;
  }

  /** src'den ulaşılan düğümler. opt.jump=false: sadece yürüyerek. Kenarları saklar (geri dönüş araması için). */
  reach(src, opt = {}) {
    const seen = new Uint8Array(this.n);
    const from = [];
    const to = [];
    const q = [];
    this.out ??= [];
    const visit = (a, b) => {
      if (b < 0) return;
      from.push(a);
      to.push(b);
      if (!seen[b]) {
        seen[b] = 1;
        q.push(b);
      }
    };
    for (const s of src) if (s >= 0 && !seen[s]) (seen[s] = 1), q.push(s);
    const pads = this.map.pads ?? [];
    const links = this.links();
    for (let k = 0; k < q.length; k++) {
      const n = q[k];
      const edge = this.steps(n, (m, kind) => {
        if (kind !== 1 || opt.jump !== false) visit(n, m);
      });
      const p = this.pos(n);
      for (const l of links) if (Math.abs(p[0] - l.p[0]) < l.r && Math.abs(p[2] - l.p[2]) < l.r && Math.abs(p[1] - l.p[1]) < 0.7) for (const m of l.to) visit(n, m);
      if (opt.jump === false) continue;
      for (const pad of pads) {
        if (Math.hypot(p[0] - pad.c[0], p[2] - pad.c[2]) > pad.r || Math.abs(p[1] - pad.c[1]) > 0.45) continue;
        for (const st of [null, [9, 0, 1.2], [-9, 0, 1.2], [0, 9, 1.2], [0, -9, 1.2]]) visit(n, this.fly(p, pad.v, st));
      }
      if (!edge) continue;
      // Kenardan yürüyüp düşme (gövde kenara yarıçapı kadar binebildiği için komşu hücre yetmez)
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        visit(n, this.fly(p, [Math.cos(ang) * 4, 0, Math.sin(ang) * 4], null, this.duck[n] ? DUCK : PLAYER.HEIGHT));
      }
      // Kenardan koşarak atlama (16 yön, koşu ve yürüme hızı); çömelerek zıplanmaz
      if (this.duck[n]) continue;
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        for (const sp of [PLAYER.RUN_SPEED, PLAYER.WALK_SPEED]) visit(n, this.fly(p, [Math.cos(ang) * sp, PLAYER.JUMP_VELOCITY, Math.sin(ang) * sp]));
      }
    }
    return { seen, from, to, count: q.length };
  }

  /** Portal ve hareketli platformlar: [{p, r, to: [düğümler]}] */
  links() {
    if (this._links) return this._links;
    const g = this.map.gadgets;
    const out = [];
    for (const p of g?.portals ?? []) out.push({ p: p.c, r: p.r, to: [this.find(...p.to)] });
    for (const m of g?.movers ?? []) {
      const ends = m.path.map((p) => {
        const nodes = [];
        const hx = m.deck.x1 + 0.7;
        const hz = m.deck.z1 + 0.7;
        for (let x = -hx; x <= hx; x += CELL) for (let z = -hz; z <= hz; z += CELL) nodes.push(this.find(p[0] + x, p[1] + 0.2, p[2] + z, 0.1, 0.7));
        return { p, nodes: [...new Set(nodes)].filter((n) => n >= 0) };
      });
      for (const a of ends) for (const b of ends) if (a !== b) out.push({ p: a.p, r: Math.max(m.deck.x1, m.deck.z1) + 0.6, to: b.nodes });
    }
    return (this._links = out);
  }

  /** src kümesine geri dönebilen düğümler (reach'in kenarlarıyla) */
  back(res, src) {
    const head = new Int32Array(this.n).fill(-1);
    const next = new Int32Array(res.to.length);
    for (let e = 0; e < res.to.length; e++) {
      next[e] = head[res.to[e]];
      head[res.to[e]] = e;
    }
    const seen = new Uint8Array(this.n);
    const q = src.filter((s) => s >= 0);
    for (const s of q) seen[s] = 1;
    for (let k = 0; k < q.length; k++) for (let e = head[q[k]]; e >= 0; e = next[e]) if (!seen[res.from[e]]) (seen[res.from[e]] = 1), q.push(res.from[e]);
    return seen;
  }

  /** Düğüm kümesini komşu öbeklere ayırır: [{area, c: [x, y, z], y0, y1}] büyükten küçüğe */
  clusters(test) {
    const done = new Uint8Array(this.n);
    const out = [];
    for (let s = 0; s < this.n; s++) {
      if (done[s] || !test(s)) continue;
      const q = [s];
      done[s] = 1;
      const sum = [0, 0, 0];
      const box = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
      for (let k = 0; k < q.length; k++) {
        const p = this.pos(q[k]);
        for (let a = 0; a < 3; a++) {
          sum[a] += p[a];
          box.min[a] = Math.min(box.min[a], p[a]);
          box.max[a] = Math.max(box.max[a], p[a]);
        }
        const c = this.cell[q[k]];
        for (const e of [c + 1, c - 1, c + this.nx, c - this.nx]) {
          if (e < 0 || e >= this.body.length) continue;
          for (let m = this.start[e]; m < this.start[e + 1]; m++) if (!done[m] && Math.abs(this.y[m] - p[1]) <= STEP && test(m)) (done[m] = 1), q.push(m);
        }
      }
      out.push({ area: q.length * CELL * CELL, c: sum.map((v) => v / q.length), box, nodes: q });
    }
    return out.sort((a, b) => b.area - a.area);
  }
}

const span = (c) => `${at(...c.c)} ${r2(c.box.max[0] - c.box.min[0] + CELL)}×${r2(c.box.max[2] - c.box.min[2] + CELL)} m`;

function movement(map, rep, vis) {
  const nav = new Nav(map);
  const B = map.bounds;
  const S = map.spawns;
  const teams = map.ffaOnly ? [] : ['red', 'blue'];
  const all = [...(S.red ?? []), ...(S.blue ?? []), ...(S.ffa ?? [])];
  const src = all.map((s) => nav.find(s[0], s[1] - 0.1, s[2], 0.3, 0.6)).filter((n) => n >= 0);
  const home = src.slice(0, 1);
  const F = nav.reach(home.length ? home : src);
  const back = nav.back(F, home);
  const both = (n) => F.seen[n] && back[n];
  // Doğuşlar ve bayraklar birbirine ulaşıyor mu
  const targets = all.map((s, i) => [`doğuş ${i}`, s]);
  if (map.flags && !map.ffaOnly) for (const t of teams) targets.push([`${t} bayrağı`, map.flags[t]]);
  const walk = nav.reach(home, { jump: false });
  for (const [what, p] of targets) {
    const n = nav.find(p[0], p[1] - 0.1, p[2], 0.45, 0.6);
    if (n < 0) rep('HATA', 'durulamayan hedef', `${what} ${at(...p)}`);
    else if (!both(n)) rep('HATA', 'ulaşılamayan hedef', `${what} ${at(...p)}`);
    else if (!walk.seen[n]) rep('UYARI', 'sadece zıplayarak ulaşılan hedef', `${what} ${at(...p)}`);
  }
  // Tuzaklar: girilir ama çıkılamaz
  const area = PLAY_AREA[map.id];
  const outside = (n) => {
    const p = nav.pos(n);
    if (area) return p[0] < area.x[0] - 0.2 || p[0] > area.x[1] + 0.2 || p[2] < area.z[0] - 0.2 || p[2] > area.z[1] + 0.2;
    return Math.abs(p[0]) > B.x + 0.5 || Math.abs(p[2]) > B.z + 0.5;
  };
  for (const c of nav.clusters((n) => F.seen[n] && !back[n] && !outside(n))) if (c.area >= 0.2) rep('HATA', 'tuzak (girilir, çıkılamaz)', `${span(c)} alan ${r1(c.area)} m²`);
  const leaks = nav.clusters((n) => F.seen[n] && outside(n)).filter((c) => c.area >= 0.12);
  for (const c of leaks.slice(0, 6)) rep('HATA', 'harita dışına kaçış', `${span(c)} alan ${r1(c.area)} m²`);
  if (leaks.length > 6) rep('HATA', 'harita dışına kaçış', `… ${leaks.length - 6} yer daha`);
  // Sınır duvarının üstüne çıkma (bounds'un içinde kalsa da)
  // Merdivende alçak tavan: ayakta duran komşudan bir basamak yukarısı sadece çömelerek
  const low = nav.clusters((n) => {
    if (!F.seen[n] || !nav.duck[n]) return false;
    let hit = false;
    nav.steps(n, (m, k) => {
      const dh = Math.abs(nav.y[m] - nav.y[n]);
      if (k === 0 && dh > 0.15 && !nav.duck[m] && nav.y[n] > nav.y[m]) hit = true;
    });
    return hit;
  });
  // (merdivenin yan kenarındaki dar şerit zararsız: ortasından ayakta geçilir)
  for (const c of low) if (c.area >= 0.12) rep(c.area >= 0.4 ? 'UYARI' : 'bilgi', 'basamakta alçak tavan', span(c));
  // Ulaşılabilir ama ayakta durulmayan yerler (bilgi) ve yüksek yüzeyler
  for (const c of nav.clusters((n) => F.seen[n] && nav.duck[n]).slice(0, 14)) if (c.area > 0.5) rep('bilgi', 'eğilerek geçilen yer', `${span(c)} ${r1(c.area)} m²`);
  const plats = nav.clusters((n) => nav.y[n] > 1.6 && !nav.duck[n] && !outside(n)).filter((c) => c.area >= 4);
  for (const c of plats) {
    const w = c.nodes.filter((n) => walk.seen[n]).length / c.nodes.length;
    const f = c.nodes.filter((n) => F.seen[n]).length / c.nodes.length;
    rep('bilgi', 'yüksek yüzey', `${span(c)} ${r1(c.area)} m²: ${w > 0.3 ? 'yürüyerek' : f > 0.3 ? 'zıplayarak / pedle' : 'ULAŞILAMAZ'}`);
  }

  // İçinden geçilen ama katı görünen süsler
  const deco = map.boxes.filter((b) => !b.solid);
  const ghosts = new Map();
  for (const b of deco) {
    const w = b.max[0] - b.min[0];
    const d = b.max[2] - b.min[2];
    const h = b.max[1] - b.min[1];
    if (h < 0.45 || Math.max(w, d) < 0.45 || Math.min(w, d) < 0.05) continue;
    let hits = 0;
    let where = null;
    const kx = Math.max(1, Math.round(w / CELL));
    const kz = Math.max(1, Math.round(d / CELL));
    for (let ix = 0; ix < kx; ix++) {
      for (let iz = 0; iz < kz; iz++) {
        const x = b.min[0] + ((ix + 0.5) * w) / kx;
        const z = b.min[2] + ((iz + 0.5) * d) / kz;
        const c = nav.at(x, z);
        if (c < 0) continue;
        for (let n = nav.start[c]; n < nav.start[c + 1]; n++) {
          const y = nav.y[n];
          if (F.seen[n] && b.max[1] > y + 0.6 && b.min[1] < y + 1.45) {
            hits++;
            where = [x, y, z];
          }
        }
      }
    }
    if (hits < 3) continue;
    const key = `${vis.name(b.color)} ${size(b)}`;
    const g = ghosts.get(key) ?? ghosts.set(key, { n: 0, where, big: h > 0.9 && Math.max(w, d) > 0.9 }).get(key);
    g.n++;
  }
  for (const [k, g] of ghosts) rep(g.big ? 'UYARI' : 'bilgi', 'içinden geçilen süs', `${k} ×${g.n} ${at(...g.where)}`);

  // Takılınan incecik katılar (tek başına duran direk vb.)
  for (const b of map.boxes) {
    if (!b.solid || b.glass) continue;
    const w = b.max[0] - b.min[0];
    const d = b.max[2] - b.min[2];
    if (Math.max(w, d) > 0.22) continue;
    const n = nav.find((b.min[0] + b.max[0]) / 2, Math.max(0, b.min[1]), (b.min[2] + b.max[2]) / 2, 0.8, 0.5);
    if (n < 0 || !F.seen[n] || b.max[1] < nav.y[n] + STEP || b.min[1] > nav.y[n] + 1.7) continue;
    rep('bilgi', 'ince katı', vis.label(b));
  }
  return { nav, F, back, walk };
}

// ---------------- 3) Doğuş noktaları ----------------
function spawns(map, rep) {
  const solids = map.boxes.filter((b) => b.solid);
  const idx = new Index(solids);
  const S = map.spawns;
  for (const [team, list] of Object.entries(S)) {
    if (map.ffaOnly && team !== 'ffa') continue;
    list.forEach((s, i) => {
      const [x, y, z, yaw] = s;
      const tag = `${team}[${i}] ${at(x, y, z)}`;
      let floor = -Infinity;
      let clear = 9;
      for (const b of solids) {
        const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
        const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
        const d = Math.hypot(dx, dz);
        if (d < 0.2 && b.max[1] <= y + 0.06 && b.max[1] > floor) floor = b.max[1];
        if (b.max[1] > y + STEP && b.min[1] < y + PLAYER.HEIGHT) clear = Math.min(clear, d);
      }
      if (clear <= PLAYER.RADIUS) rep('HATA', 'doğuş duvarın içinde', tag);
      else if (clear < 0.55) rep('UYARI', 'doğuş duvara çok yakın', `${tag} ${r2(clear)} m`);
      if (floor < y - 0.6) rep('HATA', 'doğuşun altı boş', `${tag} zemin y=${r2(floor)}`);
      const dir = [-Math.sin(yaw), 0, -Math.cos(yaw)];
      const front = idx.ray([x, y + PLAYER.EYE, z], dir, 40);
      if (front < 2) rep('UYARI', 'doğuş duvara bakıyor', `${tag} ${r2(front)} m`);
      for (let j = 0; j < i; j++) {
        const d = Math.hypot(list[j][0] - x, list[j][2] - z);
        if (d < 1.2 && Math.abs(list[j][1] - y) < 1.5) rep('UYARI', 'doğuşlar iç içe', `${team}[${i}]–[${j}] ${r2(d)} m ${at(x, y, z)}`);
      }
    });
  }
  const see = (a, b) => {
    const o = [a[0], a[1] + PLAYER.EYE, a[2]];
    let ok = false;
    for (const h of [1.1, 1.5]) {
      const d = [b[0] - o[0], b[1] + h - o[1], b[2] - o[2]];
      const L = Math.hypot(...d);
      if (idx.ray(o, d.map((v) => v / L), L, (q) => !q.glass) >= L - 0.01) ok = true;
    }
    return ok;
  };
  if (!map.ffaOnly && S.red && S.blue) {
    const pairs = [];
    S.red.forEach((a, i) => S.blue.forEach((b, j) => see(a, b) && pairs.push(`red[${i}]→blue[${j}]`)));
    if (pairs.length) rep('UYARI', 'doğuştan doğuşa görüş', `${pairs.length} çift: ${pairs.slice(0, 5).join(', ')}`);
  }
  if (S.ffa) {
    const near = [];
    S.ffa.forEach((a, i) => S.ffa.forEach((b, j) => j > i && Math.hypot(a[0] - b[0], a[2] - b[2]) < 12 && see(a, b) && near.push(`[${i}]–[${j}]`)));
    if (near.length) rep('bilgi', 'yakın ve birbirini gören FFA doğuşları', `${near.length} çift: ${near.slice(0, 8).join(' ')}`);
    if (S.ffa.length < 12) rep('UYARI', 'az FFA doğuşu', `${S.ffa.length} nokta`);
  }
}

// ---------------- 4) Aynalama ----------------
function symmetry(map, rep, vis) {
  if (map.ffaOnly || map.id === 'scrap') return; // bu ikisi bilerek aynalanmaz
  const key = (b, m) => [b.min[0], b.min[1], m ? -b.max[2] : b.min[2], b.max[0], b.max[1], m ? -b.min[2] : b.max[2]].map((v) => (Math.round(v * 50) / 50 + 0).toFixed(2)).join();
  const set = new Set(map.boxes.map((b) => key(b)));
  const odd = map.boxes.filter((b) => b.solid && b.max[1] > 0.1 && !set.has(key(b, true)));
  if (odd.length) rep(map.id === 'office' ? 'bilgi' : 'UYARI', 'karşı tarafta eşi olmayan katı', `${odd.length} kutu: ${odd.slice(0, 5).map(vis.label).join(' · ')}`);
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] + b[2]) < 0.05;
  map.spawns.red.forEach((a, i) => {
    if (!map.spawns.blue.some((b) => near(a, b))) rep('UYARI', 'doğuşun eşi yok', `red[${i}] ${at(...a)}`);
  });
  for (const p of map.pads ?? []) if (!map.pads.some((q) => near(p.c, q.c) && near(p.v, q.v))) rep('UYARI', 'pedin eşi yok', at(...p.c));
}

// ---------------- 5) Zıplama pedleri (gerçek fizik motoru) ----------------
let RAPIER;
async function pads(map, rep, mv) {
  if (!map.pads?.length) return;
  if (RAPIER === undefined) {
    try {
      RAPIER = (await import('@dimforge/rapier3d-compat')).default;
      const warn = console.warn;
      console.warn = () => {};
      await RAPIER.init();
      console.warn = warn;
    } catch {
      RAPIER = null;
    }
  }
  if (!RAPIER) return rep('bilgi', 'ped', 'fizik motoru yok, ped denemesi atlandı');
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  for (const b of mv.nav.solids) {
    const [x, y, z] = mid(b);
    world.createCollider(RAPIER.ColliderDesc.cuboid((b.max[0] - b.min[0]) / 2, (b.max[1] - b.min[1]) / 2, (b.max[2] - b.min[2]) / 2).setTranslation(x, y, z));
  }
  const half = PLAYER.HEIGHT / 2;
  const col = world.createCollider(RAPIER.ColliderDesc.capsule(half - PLAYER.RADIUS, PLAYER.RADIUS).setTranslation(0, 50, 0));
  world.step();
  const g = PLAYER.GRAVITY * (map.gravity ?? 1);
  const B = map.bounds;
  /** LocalPlayer.update'in fırlatma kısmı: s = havada tutulan yön [x, z, kaç sn] ya da null */
  const launch = (pad, ox, oz, s) => {
    const kcc = world.createCharacterController(0.02);
    kcc.enableAutostep(0.45, 0.2, false);
    kcc.enableSnapToGround(0.3);
    kcc.setSlideEnabled(true);
    const p = [pad.c[0] + ox, pad.c[1] + 0.03, pad.c[2] + oz];
    const v = [...pad.v];
    col.setTranslation({ x: p[0], y: p[1] + half, z: p[2] });
    world.step();
    let top = p[1];
    let ceil = false;
    let wall = false;
    let t = 0;
    const dt = 1 / 60;
    for (; t < 6; t += dt) {
      if (s && t < (s[2] ?? 9)) {
        [v[0], v[2]] = padSteer(v[0], v[2], s[0] * PLAYER.RUN_SPEED, s[1] * PLAYER.RUN_SPEED, dt);
      }
      v[1] -= g * dt;
      kcc.computeColliderMovement(col, { x: v[0] * dt, y: v[1] * dt, z: v[2] * dt });
      const m = kcc.computedMovement();
      if (v[1] > 0 && m.y < v[1] * dt * 0.5) {
        v[1] = 0;
        ceil = true;
      }
      if (Math.hypot(m.x, m.z) < Math.hypot(v[0], v[2]) * dt * 0.5 && Math.hypot(v[0], v[2]) > 1) wall = true;
      p[0] += m.x;
      p[1] += m.y;
      p[2] += m.z;
      top = Math.max(top, p[1]);
      col.setTranslation({ x: p[0], y: p[1] + half, z: p[2] });
      if (kcc.computedGrounded() && t > 0.1) break;
      if (p[1] < -8) break;
    }
    world.removeCharacterController(kcc);
    return { p, top, ceil, wall, t };
  };
  map.pads.forEach((pad) => {
    const tag = `${at(...pad.c)} v=[${pad.v.join(', ')}]`;
    if (pad.v[1] > PAD.MAX_VY) rep('HATA', 'ped sunucu sınırından hızlı', tag);
    const L = Math.hypot(pad.v[0], pad.v[2]) || 1;
    const dir = [pad.v[0] / L, pad.v[2] / L];
    const c = launch(pad, 0, 0, null);
    const e = [launch(pad, dir[0] * pad.r * 0.7, dir[1] * pad.r * 0.7, null), launch(pad, -dir[0] * pad.r * 0.7, -dir[1] * pad.r * 0.7, null), launch(pad, 0, 0, dir), launch(pad, 0, 0, [-dir[1], dir[0], 0.5]), launch(pad, 0, 0, [dir[1], -dir[0], 0.5])];
    if (c.ceil || e.some((q) => q.ceil)) rep('HATA', 'ped tavana çarpıyor', tag);
    for (const q of [c, ...e]) if (Math.abs(q.p[0]) > B.x + 0.4 || Math.abs(q.p[2]) > B.z + 0.4 || q.p[1] < -7) rep('HATA', 'ped harita dışına atıyor', `${tag} → ${at(...q.p)}`);
    const rise = c.p[1] - pad.c[1];
    const n = mv.nav.find(c.p[0], c.p[1], c.p[2], 0.5, 0.6);
    if (n >= 0 && !mv.back[n]) rep('HATA', 'ped çıkışsız yere atıyor', `${tag} → ${at(...c.p)}`);
    // Pedin amacı yükseğe çıkarmaksa (tepe noktası 2 m'den yüksek) kenardan basan da oraya konmalı
    const miss = e.filter((q) => q.p[1] < c.p[1] - 1).length;
    if (c.wall && rise < 0.5) rep('UYARI', 'ped duvara çarpıp düşüyor', `${tag} → ${at(...c.p)}`);
    else if (rise > 1 && miss) rep(miss > 1 ? 'UYARI' : 'bilgi', 'pedin kenarından basan hedefi kaçırıyor', `${tag}: orta → ${at(...c.p)}, kenar → ${e.map((q) => at(...q.p)).join(' ')}`);
    // uzağa (8 m+) atan ped bilerek bir engelin üstünden aşırıyordur
    else if (rise < 0.5 && c.top - pad.c[1] > 4) rep(Math.hypot(c.p[0] - pad.c[0], c.p[2] - pad.c[2]) > 8 ? 'bilgi' : 'UYARI', 'ped yükseğe atıp yere düşürüyor', `${tag} → ${at(...c.p)}`);
    rep('bilgi', 'ped', `${tag} → ${at(...c.p)} tepe ${r1(c.top)} m, ${r1(c.t)} sn`);
  });
  world.free();
}

// ---------------- 6) Botlar ----------------
async function bots(map, rep, mv) {
  let Bot;
  try {
    Bot = await import('../server/src/Bot.js');
  } catch (e) {
    return rep('bilgi', 'bot', `Bot.js açılamadı: ${e.message}`);
  }
  if (!Bot.gridFor) return;
  const g = Bot.gridFor(map.id, map, map.boxes.filter((b) => b.solid));
  if (!g?.ok || !g.nx) return rep('bilgi', 'bot', 'A* ızgarasının biçimi değişmiş, denetlenmedi');
  const cs = (g.B.x * 2) / g.nx > 0.7 ? 1 : (g.B.x * 2) / g.nx;
  const cellOf = (x, z) => [Math.max(0, Math.min(g.nx - 1, Math.floor((x + g.B.x) / cs))), Math.max(0, Math.min(g.nz - 1, Math.floor((z + g.B.z) / cs)))];
  const comp = new Int32Array(g.nx * g.nz);
  const list = [];
  for (let s = 0; s < comp.length; s++) {
    if (!g.ok[s] || comp[s]) continue;
    const id = list.length + 1;
    const q = [s];
    comp[s] = id;
    let sx = 0;
    let sz = 0;
    for (let k = 0; k < q.length; k++) {
      const i = q[k] % g.nx;
      const j = Math.floor(q[k] / g.nx);
      sx += i;
      sz += j;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        const n = b * g.nx + a;
        if (a < 0 || b < 0 || a >= g.nx || b >= g.nz || !g.ok[n] || comp[n]) continue;
        comp[n] = id;
        q.push(n);
      }
    }
    list.push({ id, n: q.length, x: -g.B.x + (sx / q.length + 0.5) * cs, z: -g.B.z + (sz / q.length + 0.5) * cs });
  }
  list.sort((a, b) => b.n - a.n);
  const main = list[0]?.id;
  for (const c of list.slice(1)) {
    const n = mv.nav.find(c.x, 0, c.z, 1.5, 0.5);
    if (c.n >= 6 && n >= 0 && mv.F.seen[n]) rep('UYARI', 'bot ızgarasında kopuk bölge', `${at(c.x, 0, c.z)} ${c.n} hücre (ana bölge ${list[0].n})`);
  }
  const S = map.spawns;
  const pts = [];
  for (const [t, l] of Object.entries(S)) if (!map.ffaOnly || t === 'ffa') l.forEach((s, i) => s[1] < 1 && pts.push([`${t}[${i}]`, s]));
  if (!map.ffaOnly) for (const t of ['red', 'blue']) pts.push([`${t} bayrağı`, map.flags[t]]);
  for (const [what, s] of pts) {
    const [i, j] = cellOf(s[0], s[2]);
    let best = 99;
    for (let dj = -7; dj <= 7; dj++) for (let di = -7; di <= 7; di++) {
      const a = i + di;
      const b = j + dj;
      if (a >= 0 && b >= 0 && a < g.nx && b < g.nz && comp[b * g.nx + a] === main) best = Math.min(best, Math.max(Math.abs(di), Math.abs(dj)));
    }
    if (best > 1) rep(best > 2 ? 'HATA' : 'UYARI', 'bot ızgarasının dışında', `${what} ${at(...s)} en yakın yol hücresi ${best} m`);
  }
  if (!map.ffaOnly) {
    const path = Bot.findPath?.(g, map.spawns.red[0], map.flags.blue);
    if (!path) rep('HATA', 'bot rakip bayrağa yol bulamıyor', 'red[0] → blue');
    else rep('bilgi', 'bot yolu', `red[0] → mavi bayrak ${path.length} hücre`);
  }
}

// ---------------- Çalıştır ----------------
const totals = [];
const t0 = performance.now();
for (const id of ids) {
  const map = MAPS[id];
  if (!map) {
    console.log(`Bilinmeyen harita: ${id} (${Object.keys(MAPS).join(', ')})`);
    process.exitCode = 1;
    continue;
  }
  map.id ??= id;
  const t = performance.now();
  const rows = new Map();
  const count = { HATA: 0, UYARI: 0, bilgi: 0 };
  const rep = (level, kind, text, n = 1) => {
    count[level] += n;
    const k = `${level}|${kind}`;
    (rows.get(k) ?? rows.set(k, []).get(k)).push(text);
  };
  const vis = visual(map, rep);
  spawns(map, rep);
  symmetry(map, rep, vis);
  const mv = movement(map, rep, vis);
  await pads(map, rep, mv);
  await bots(map, rep, mv);
  console.log(`\n=== ${id} — ${map.name} · ${map.boxes.length} kutu · sınır ±${map.bounds.x} × ±${map.bounds.z} · ${count.HATA} hata, ${count.UYARI} uyarı (${Math.round(performance.now() - t)} ms)`);
  for (const level of ['HATA', 'UYARI', 'bilgi']) {
    if (level === 'bilgi' && !INFO) continue;
    for (const [k, list] of rows) {
      if (!k.startsWith(`${level}|`)) continue;
      console.log(`  [${level}] ${k.split('|')[1]} (${list.length})`);
      const cap = INFO ? 60 : 14;
      for (const l of list.slice(0, cap)) console.log(`      ${l}`);
      if (list.length > cap) console.log(`      … ${list.length - cap} tane daha`);
    }
  }
  totals.push([id, map.boxes.length, count.HATA, count.UYARI]);
  if (count.HATA) process.exitCode = 1;
}
console.log(`\nÖZET (${Math.round((performance.now() - t0) / 100) / 10} sn)`);
for (const [id, n, h, u] of totals) console.log(`  ${id.padEnd(9)} ${String(n).padStart(5)} kutu  ${String(h).padStart(4)} hata  ${String(u).padStart(4)} uyarı`);
