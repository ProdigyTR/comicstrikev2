import * as THREE from 'three';

// ======================================================================
// Silah modelleme takımı
//
// Hazır model yoktur: her silah yandan çizilmiş profillerden (prof), tornalanmış borulardan (tube) ve
// yumuşak tüplerden (saus) kurulur. Bütün profillerde kenar pahı vardır; paha "aşınmış boya" olarak
// gövdeden açık renk verilir (wear) ve normali iki komşu yüz arasında yumuşar: az üçgenle yumuşak kenar.
//
// Koordinatlar metre: namlu -Z, yukarı +Y, sağ +X. Profil noktaları [z, y, köşe yarıçapı?].
// hi=false: dünya modeli (diğer oyuncuların elindeki) → pah ve ufak parçalar atlanır, az üçgen.
// ======================================================================

const col = new THREE.Color();
const warm = new THREE.Color('#fff3da');
const cool = new THREE.Color('#dfe8ff');
const dark = new THREE.Color('#241a2e');
/** Rengi aç (k>0) / koyult (k<0) */
export function tint(c, k) {
  col.set(c);
  col.lerp(k > 0 ? (col.b > col.r * 1.1 ? cool : warm) : dark, Math.abs(k));
  return `#${col.getHexString()}`;
}

/** Üçgen biriktirici: konum + normal; köşe yönü verilen normale göre kendiliğinden düzeltilir */
class Tris {
  constructor() {
    this.p = [];
    this.n = [];
  }
  tri(a, b, c, na, nb, nc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (x * x + y * y + z * z < 1e-18) return; // sıfır alanlı
    const s = x * (na[0] + nb[0] + nc[0]) + y * (na[1] + nb[1] + nc[1]) + z * (na[2] + nb[2] + nc[2]);
    if (s >= 0) {
      this.p.push(...a, ...b, ...c);
      this.n.push(...na, ...nb, ...nc);
    } else {
      this.p.push(...a, ...c, ...b);
      this.n.push(...na, ...nc, ...nb);
    }
  }
  quad(a, b, c, d, na, nb, nc, nd) {
    this.tri(a, b, c, na, nb, nc);
    this.tri(a, c, d, na, nc, nd);
  }
  geo() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    return g;
  }
}

/** Köşeleri yuvarla: [z, y, r] listesi → nokta listesi (e: bu noktadan sonraki kenar küçük pah mı) */
function expand(pts, hi) {
  const out = [];
  const N = pts.length;
  for (let i = 0; i < N; i++) {
    const p = pts[i];
    const r = p[2] ?? 0;
    if (!r || (!hi && r < 0.008)) {
      out.push({ x: p[0], y: p[1], e: false });
      continue;
    }
    const a = pts[(i + N - 1) % N];
    const b = pts[(i + 1) % N];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1;
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const ra = Math.min(r, la * 0.49);
    const rb = Math.min(r, lb * 0.49);
    const s = [p[0] + ((a[0] - p[0]) / la) * ra, p[1] + ((a[1] - p[1]) / la) * ra];
    const t = [p[0] + ((b[0] - p[0]) / lb) * rb, p[1] + ((b[1] - p[1]) / lb) * rb];
    const n = hi ? (r > 0.02 ? 5 : r > 0.009 ? 3 : r > 0.005 ? 2 : 1) : r > 0.02 ? 2 : 1;
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const v = 1 - u;
      out.push({
        x: v * v * s[0] + 2 * v * u * p[0] + u * u * t[0],
        y: v * v * s[1] + 2 * v * u * p[1] + u * u * t[1],
        e: k < n && r <= 0.0055,
      });
    }
  }
  return out.filter((p, i) => {
    const q = out[(i + 1) % out.length];
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-5;
  });
}

const area = (c) => c.reduce((s, p, i) => {
  const q = c[(i + 1) % c.length];
  return s + p.x * q.y - q.x * p.y;
}, 0);

/** Kenar normalleri; açısı küçük köşelerde komşu kenarla ortalanır (yuvarlak görünür) */
function sideNormals(c) {
  const N = c.length;
  const n = c.map((p, i) => {
    const q = c[(i + 1) % N];
    const dx = q.x - p.x, dy = q.y - p.y;
    const l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l];
  });
  const join = (a, b) => {
    const d = a[0] * b[0] + a[1] * b[1];
    if (d < 0.7) return null;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  return { n, start: n.map((m, i) => join(n[(i + N - 1) % N], m) ?? m), end: n.map((m, i) => join(m, n[(i + 1) % N]) ?? m) };
}

/** Yan profil → X ekseninde w kalınlığında, b pahlı katı. { main, edge } döner (edge: pahlar) */
export function profGeo(pts, w, b = 0.004, hi = true, holes = []) {
  if (!hi) b = 0;
  const main = new Tris();
  const edge = new Tris();
  const list = [pts, ...holes].map((q, i) => {
    const c = expand(q, hi);
    const cw = area(c) < 0;
    if (i === 0 ? cw : !cw) {
      c.reverse();
      const e = c.map((p) => p.e);
      c.forEach((p, k) => (p.e = e[(k + 1) % c.length]));
    }
    return c;
  });
  const H = w / 2;
  const h = H - b;
  const inner = [];
  for (const c of list) {
    const N = c.length;
    const { n, start, end } = sideNormals(c);
    const q = c.map((p, i) => {
      if (!b) return p;
      const a = n[(i + N - 1) % N];
      const m = n[i];
      const k = Math.max(0.35, 1 + a[0] * m[0] + a[1] * m[1]);
      return { x: p.x - (b * (a[0] + m[0])) / k, y: p.y - (b * (a[1] + m[1])) / k };
    });
    inner.push(q);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const p0 = c[i], p1 = c[j];
      const n0 = [0, start[i][1], start[i][0]];
      const n1 = [0, end[i][1], end[i][0]];
      (p0.e ? edge : main).quad([-h, p0.y, p0.x], [-h, p1.y, p1.x], [h, p1.y, p1.x], [h, p0.y, p0.x], n0, n1, n1, n0);
      if (b)
        for (const s of [-1, 1]) {
          const cap = [s, 0, 0];
          edge.quad([s * h, p0.y, p0.x], [s * h, p1.y, p1.x], [s * H, q[j].y, q[j].x], [s * H, q[i].y, q[i].x], n0, n1, cap, cap);
        }
    }
  }
  const flat = inner.map((c) => c.map((p) => new THREE.Vector2(p.x, p.y)));
  const faces = THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1));
  const all = flat.flat();
  for (const s of [-1, 1]) {
    const cap = [s, 0, 0];
    for (const f of faces) main.tri(...f.map((i) => [s * H, all[i].y, all[i].x]), cap, cap, cap);
  }
  return { main: main.geo(), edge: edge.geo() };
}

/** Torna: [z, r] noktaları arkadan (+Z) öne, dıştan; önden içeri girip geri dönerse namlu deliği olur */
export function tubeGeo(pts, seg = 14, hi = true, sharp = 0.72) {
  if (!hi) seg = Math.max(5, Math.round(seg * 0.6));
  const main = new Tris();
  const edge = new Tris();
  const N = pts.length - 1;
  const n = [];
  for (let i = 0; i < N; i++) {
    const dz = pts[i + 1][0] - pts[i][0];
    const dr = pts[i + 1][1] - pts[i][1];
    const l = Math.hypot(dz, dr) || 1;
    n.push([-dz / l, dr / l, l, Math.abs(dz * dr) > 1e-8 && l < 0.0075]);
  }
  const mix = (a, b) => {
    if (!a || !b || a[0] * b[0] + a[1] * b[1] < sharp) return null;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  const cs = [];
  for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2 + Math.PI / seg;
    cs.push([Math.cos(a), Math.sin(a)]);
  }
  for (let i = 0; i < N; i++) {
    const [z0, r0] = pts[i];
    const [z1, r1] = pts[i + 1];
    if (n[i][2] < 1e-6) continue;
    const a = mix(n[i - 1], n[i]) ?? n[i];
    const b = mix(n[i], n[i + 1]) ?? n[i];
    const dst = n[i][3] ? edge : main;
    for (let k = 0; k < seg; k++) {
      const [c0, s0] = cs[k];
      const [c1, s1] = cs[k + 1];
      dst.quad(
        [c0 * r0, s0 * r0, z0], [c1 * r0, s1 * r0, z0], [c1 * r1, s1 * r1, z1], [c0 * r1, s0 * r1, z1],
        [c0 * a[0], s0 * a[0], a[1]], [c1 * a[0], s1 * a[0], a[1]], [c1 * b[0], s1 * b[0], b[1]], [c0 * b[0], s0 * b[0], b[1]],
      );
    }
  }
  return { main: main.geo(), edge: edge.geo() };
}

const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
/**
 * Yumuşak tüp (parmak, kol, kayış, kablo): noktalardan geçen eğri boyunca, uçları yuvarlak.
 * radii: her noktada yarıçap ya da [enine, boyuna]; up: kesitin "boyuna" ekseni (bükülme düzleminin dışı).
 * Aynı rings/seg ile üretilen iki tüpün köşe sayısı aynıdır: el pozları arasında geçiş bununla yapılır.
 */
export function sausGeo(points, radii, { rings = 10, seg = 8, up = [0, 1, 0], cap = 1, closed = false } = {}) {
  const v = points.map((p) => new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(v, closed, 'centripetal');
  const U = new THREE.Vector3(...up).normalize();
  const M = points.length - 1;
  const rad = (u) => {
    const f = Math.min(M - 1e-6, Math.max(0, u * M));
    const i = Math.floor(f);
    const k = f - i;
    const a = [radii[Math.min(i, radii.length - 1)]].flat();
    const b = [radii[Math.min(i + 1, radii.length - 1)]].flat();
    const s = k * k * (3 - 2 * k);
    return [a[0] + (b[0] - a[0]) * s, (a[1] ?? a[0]) + ((b[1] ?? b[0]) - (a[1] ?? a[0])) * s];
  };
  // Halkalar: [u, uçta taşma, küçülme]
  const rows = [];
  const capN = cap ? 2 : 0;
  for (let i = capN; i > 0; i--) rows.push([0, -Math.sin((i / (capN + 0.35)) * 1.5708), Math.cos((i / (capN + 0.35)) * 1.5708)]);
  for (let i = 0; i <= rings; i++) rows.push([i / rings, 0, 1]);
  for (let i = 1; i <= capN; i++) rows.push([1, Math.sin((i / (capN + 0.35)) * 1.5708), Math.cos((i / (capN + 0.35)) * 1.5708)]);
  const pos = [];
  for (const [u, o, k] of rows) {
    curve.getPoint(u, _p);
    curve.getTangent(u, _t);
    _n.copy(U).addScaledVector(_t, -U.dot(_t)).normalize();
    _b.crossVectors(_t, _n);
    const [ra, rb] = rad(u);
    _p.addScaledVector(_t, o * Math.min(ra, rb) * (cap || 1));
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const x = Math.cos(a) * ra * k;
      const y = Math.sin(a) * rb * k;
      pos.push(_p.x + _b.x * x + _n.x * y, _p.y + _b.y * x + _n.y * y, _p.z + _b.z * x + _n.z * y);
    }
  }
  const idx = [];
  const R = rows.length;
  for (let r = 0; r < R - 1; r++)
    for (let s = 0; s < seg; s++) {
      const a = r * seg + s, b = r * seg + ((s + 1) % seg);
      idx.push(a, a + seg, b, b, a + seg, b + seg);
    }
  // Uç kapakları
  for (const [r, f] of [[0, 1], [R - 1, 0]]) {
    const c = pos.length / 3;
    let x = 0, y = 0, z = 0;
    for (let s = 0; s < seg; s++) {
      x += pos[(r * seg + s) * 3];
      y += pos[(r * seg + s) * 3 + 1];
      z += pos[(r * seg + s) * 3 + 2];
    }
    pos.push(x / seg, y / seg, z / seg);
    for (let s = 0; s < seg; s++) {
      const a = r * seg + s, b = r * seg + ((s + 1) % seg);
      if (f) idx.push(c, a, b);
      else idx.push(c, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Yıldız / şimşek gibi yassı çıkartmalar için çokgen noktaları (z, y düzleminde) */
export function starPts(z, y, R, n = 5, k = 0.45, rot = 0) {
  const out = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2 + rot;
    const r = i % 2 ? R * k : R;
    out.push([z + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return out;
}
export const boltPts = (z, y, s) => [[0.1, 1], [-0.55, -0.12], [-0.05, -0.12], [-0.25, -1], [0.55, 0.22], [0.08, 0.22], [0.5, 1]].map(([a, b]) => [z - a * s, y + b * s]);

/**
 * Silah kurucu. Parçalar "hareketli takımlara" ayrılır (body, mag, bolt...); her takım tek ağ olur.
 * k.on('mag', [x,y,z]) sonraki parçaları mag takımına koyar (dönme noktası verilen yer).
 * Seçenekler: c renk · tex · dense · gloss · wear (pah açıklığı, 0: yok) · b pah · p/r yerleşim · fine: sadece yakın modelde
 */
/** Çizgi yazı tipi: iki haneli noktalar (x 0-4, y 0-6), '/' kalemi kaldırır */
const FONT = {
  A: '00 26 40/12 32', B: '00 06 36 45 44 33 03/33 42 41 30 00', C: '45 36 16 05 01 10 30 41', D: '00 06 26 44 42 20 00', E: '46 06 00 40/03 33',
  G: '45 36 16 05 01 10 30 41 43 23', H: '00 06/40 46/03 43', I: '20 26', K: '00 06/46 02/13 40', M: '00 06 23 46 40', N: '00 06 40 46', O: '10 01 05 16 36 45 41 30 10',
  P: '00 06 36 45 44 33 03', R: '00 06 36 45 44 33 03/23 40', S: '45 36 16 05 04 13 33 42 41 30 10 01', T: '06 46/26 20', U: '06 01 10 30 41 46', V: '06 20 46', W: '06 10 24 30 46',
  X: '00 46/06 40', Z: '06 46 00 40', 0: '10 01 05 16 36 45 41 30 10', 4: '30 36 02 42', 5: '46 06 03 33 42 41 30 10 01', 7: '06 46 10', '-': '13 33', '.': '20 21', '!': '26 22/20 21',
};

export class Kit {
  constructor(hi) {
    this.hi = hi;
    this.parts = {};
    this.pivot = {};
    this.on('body');
  }

  on(name, pivot = [0, 0, 0]) {
    this.name = name;
    this.list = this.parts[name] ??= [];
    this.pivot[name] ??= pivot;
    return this;
  }

  put(g, o) {
    if (o.fine && !this.hi) return this;
    const base = { c: o.c, p: o.p, r: o.r, s: o.s, tex: o.tex ?? 'plain', dense: o.dense ?? 1, gloss: o.gloss ?? 0, tag: o.tag };
    const { main, edge } = g.isBufferGeometry ? { main: g } : g;
    if (main) this.list.push({ ...base, g: main });
    if (edge) this.list.push({ ...base, g: edge, c: o.wear === 0 ? o.c : tint(o.c, o.wear ?? 0.3), tex: 'plain' });
    return this;
  }

  /** Yan profil katısı. o.x: merkez kayması */
  prof(pts, w, o) {
    if (o.fine && !this.hi) return this;
    const p = o.x ? [o.x, 0, 0] : o.p;
    return this.put(profGeo(pts, w, o.b ?? Math.min(0.004, w * 0.2), this.hi, o.holes), { ...o, p });
  }

  /** Kutu (merkez x,y,z · boyut w,h,d) */
  box(x, y, z, w, h, d, o) {
    if (o.fine && !this.hi) return this;
    const b = o.b ?? Math.min(0.003, Math.min(w, h, d) * 0.22);
    const pts = [[-d / 2, -h / 2, b], [d / 2, -h / 2, b], [d / 2, h / 2, b], [-d / 2, h / 2, b]];
    return this.put(profGeo(pts, w, b, this.hi), { ...o, p: [x, y, z] });
  }

  /** Z ekseninde torna. x,y: eksenin yeri */
  tube(pts, o) {
    if (o.fine && !this.hi) return this;
    return this.put(tubeGeo(pts, o.seg ?? 14, this.hi, o.sharp), { ...o, p: o.p ?? [o.x ?? 0, o.y ?? 0, 0] });
  }

  /** Düz silindir (Z ekseni ya da o.r ile döndürülmüş), kenarları kırık */
  cyl(x, y, z, r, len, o) {
    const e = Math.min(0.0025, r * 0.3, len * 0.3);
    const h = len / 2;
    return this.tube([[h, 0], [h, r - e], [h - e, r], [-h + e, r], [-h, r - e], [-h, 0]], { ...o, p: [x, y, z] });
  }

  /** İki nokta arası ince çubuk */
  rod(a, b, r, o) {
    if (o.fine && !this.hi) return this;
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const d = B.clone().sub(A);
    const len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), d.normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    const m = A.add(B).multiplyScalar(0.5);
    return this.cyl(m.x, m.y, m.z, r, len, { seg: 8, ...o, r: [e.x, e.y, e.z] });
  }

  saus(points, radii, o = {}) {
    if (o.fine && !this.hi) return this;
    const lo = this.hi ? {} : { rings: Math.min(o.rings ?? 10, points.length + 1), seg: 5, cap: 0 };
    return this.put(sausGeo(points, radii, { ...o, ...lo }), o);
  }

  ball(x, y, z, r, o = {}) {
    const g = new THREE.SphereGeometry(1, this.hi ? (o.seg ?? 14) : 7, this.hi ? Math.round((o.seg ?? 14) * 0.7) : 5);
    return this.put(g, { ...o, p: [x, y, z], s: Array.isArray(r) ? r : [r, r, r] });
  }

  torus(x, y, z, R, r, o = {}) {
    if (o.fine && !this.hi) return this;
    return this.put(new THREE.TorusGeometry(R, r, this.hi ? 7 : 4, this.hi ? 18 : 8, o.arc), { ...o, p: [x, y, z] });
  }

  // ---------------- Hazır küçük parçalar ----------------

  /** Yan yüzde vida (s: +1 sağ, -1 sol, 0 iki yan) */
  screw(x, y, z, r = 0.0042, c = '#c9cdd6') {
    for (const s of [-1, 1]) {
      this.cyl(s * x, y, z, r, 0.003, { c, r: [0, Math.PI / 2, 0], seg: 10, gloss: 0.5, fine: true });
      this.box(s * (x + 0.0013), y, z, 0.001, r * 0.45, r * 1.5, { c: '#2a2433', b: 0, r: [0.7, 0, 0], fine: true });
    }
    return this;
  }

  /** Yan yüze yapışık yassı çıkartma: iki yanda */
  decal(pts, x, o) {
    for (const s of o.side ? [o.side] : [-1, 1]) this.prof(pts, 0.0012, { b: 0, wear: 0, fine: true, ...o, x: s * x });
    return this;
  }

  /**
   * Yan yüze baskı: konturu ve kalınlığı olmayan yassı şekiller (yazı, çizik, panel çizgisi).
   * polys: dışbükey çokgenler [[z, y], ...] · side: -1 sol, 1 sağ, yoksa ikisi
   */
  print(polys, x, o = {}) {
    if (!this.hi) return this;
    for (const s of o.side ? [o.side] : [-1, 1]) {
      const pos = [], idx = [];
      for (const q of polys) {
        const b = pos.length / 3;
        let area = 0;
        q.forEach(([z, y], i) => {
          const [z1, y1] = q[(i + 1) % q.length];
          area += z * y1 - z1 * y;
          pos.push(s * x, y, z);
        });
        // Dışarı bakan yön: +X'te (y, z) sağ el kuralı
        for (let i = 1; i < q.length - 1; i++) idx.push(...(area * s > 0 ? [b, b + i + 1, b + i] : [b, b + i, b + i + 1]));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 ? 0 : s)), 3));
      g.setIndex(idx);
      this.put(g, { tex: 'plain', gloss: 0, ...o });
    }
    return this;
  }

  /** Çizgi harflerle yazı. (z, y): orta nokta, h: harf boyu. Her iki yandan da düz okunur */
  text(str, z, y, h, x, o = {}) {
    const u = h / 6;
    const w = (o.bold ?? 1.15) * u * 0.5;
    const adv = 5.6 * u;
    for (const s of o.side ? [o.side] : [-1, 1]) {
      const polys = [];
      [...str].forEach((ch, i) => {
        const x0 = (i - (str.length - 1) / 2) * adv - 2 * u;
        for (const line of (FONT[ch] ?? '').split('/')) {
          const p = line.trim().split(' ').filter(Boolean).map((c) => [x0 + +c[0] * u, (+c[1] - 3) * u]);
          for (let k = 1; k < p.length; k++) {
            const [ax, ay] = p[k - 1], [bx, by] = p[k];
            const l = Math.hypot(bx - ax, by - ay) || 1;
            const dx = ((bx - ax) / l) * w, dy = ((by - ay) / l) * w;
            const e = 0.6;
            polys.push([[ax - dx * e - dy, ay - dy * e + dx], [bx + dx * e - dy, by + dy * e + dx], [bx + dx * e + dy, by + dy * e - dx], [ax - dx * e + dy, ay - dy * e - dx]].map(([a, b]) => [z - s * (a + b * (o.slant ?? 0)), y + b]));
          }
        }
      });
      // tag: sol el görünümünde (sahne aynalı) yazı ters okunmasın diye build.js bu köşeleri bulup çevirir
      this.print(polys, x, { ...o, side: s, tag: 1 });
    }
    return this;
  }

  /** Kullanılmışlık izleri: ince, iki ucu sivri çizikler ve küçük boya kalkıkları (her silahta sabit) */
  scuffs(z0, z1, y0, y1, x, o = {}) {
    let s = o.seed ?? 5;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    rnd();
    for (const side of o.side ? [o.side] : [-1, 1]) {
      const polys = [];
      for (let i = 0; i < (o.n ?? 7); i++) {
        const z = z0 + (z1 - z0) * rnd(), y = y0 + (y1 - y0) * rnd();
        const a = -0.5 + rnd() * 0.9 + (o.a ?? 0);
        const chip = rnd() < 0.3;
        const l = chip ? 0.0025 + rnd() * 0.002 : 0.005 + rnd() * 0.012;
        const w = chip ? 0.0011 + rnd() * 0.0009 : 0.00035 + rnd() * 0.0004;
        const c = Math.cos(a), t = Math.sin(a);
        polys.push([[-l, 0], [-l * 0.2, w], [l * 0.6, w * 0.7], [l, 0], [l * 0.3, -w], [-l * 0.5, -w * 0.8]].map(([p, q]) => [z + p * c - q * t, y + p * t + q * c]));
      }
      this.print(polys, x, { ...o, side });
    }
    return this;
  }

  /** Aksesuar rayı: taban + dişler */
  rail(y, z0, z1, w = 0.02, c = '#3a3d4d') {
    const len = z0 - z1;
    this.box(0, y, (z0 + z1) / 2, w, 0.006, len, { c, b: 0.0015 });
    const n = Math.max(2, Math.round(len / 0.013));
    for (let i = 0; i < n; i++) this.box(0, y + 0.005, z0 - ((i + 0.5) * len) / n, w * 0.92, 0.005, (len / n) * 0.55, { c, b: 0.0012, fine: true });
    return this;
  }

  /** Tetik + korkuluk. z: tetiğin yeri, y: gövde altı */
  trigger(z, y, c = '#3a3d4d', tc = '#c9cdd6', w = 0.012, len = 0.034) {
    const o = [[z + len * 0.6, y + 0.004], [z + len * 0.64, y - 0.031, 0.012], [z - len * 0.58, y - 0.035, 0.014], [z - len * 0.9, y + 0.004]];
    const h = [[z + len * 0.42, y - 0.001], [z + len * 0.45, y - 0.0255, 0.01], [z - len * 0.45, y - 0.0285, 0.011], [z - len * 0.68, y - 0.001]];
    this.prof(o, w, { c, holes: [h], b: 0.0013 });
    this.prof([[z + 0.004, y + 0.002], [z + 0.006, y - 0.012, 0.004], [z - 0.002, y - 0.024, 0.002], [z - 0.005, y - 0.022, 0.002], [z, y - 0.01, 0.004], [z - 0.004, y + 0.002]], 0.007, { c: tc, b: 0.0015, gloss: 0.4 });
    return this;
  }
}
