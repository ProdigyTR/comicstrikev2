import * as THREE from 'three';
import { mergeParts } from '../../fx/Toon.js';

// ======================================================================
// Yumuşak biçimler: karakterin her parçası bu birkaç fonksiyondan çıkar.
//  loft : üst üste halkalar (gövde, kafa, bacak...)     puff : şişirilmiş kutu / küre (yastık gibi köşeler)
//  tube : eğri boyunca incelip kalınlaşan hortum (saç tutamı, kayış, parmak)     star : tombul yıldız
// Dikişsizdirler: halkanın ilk ve son köşesi aynıdır, normaller ve kontur kesintisiz akar.
// ======================================================================

const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;

function finish(pos, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Halkaları üçgenle: rows[j] = { i: ilk köşe, n: 1 (kutup) | seg } */
function stitch(rows, seg, idx) {
  for (let j = 0; j < rows.length - 1; j++) {
    const a = rows[j];
    const b = rows[j + 1];
    for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg;
      if (a.n === 1 && b.n === 1) continue;
      if (a.n === 1) idx.push(a.i, b.i + i, b.i + k);
      else if (b.n === 1) idx.push(a.i + i, b.i, a.i + k);
      else idx.push(a.i + i, b.i + i, a.i + k, a.i + k, b.i + i, b.i + k);
    }
  }
}

/** rings: [y, rx, rz, cz = 0, e = 2 (2: elips, büyük: kutumsu), cx = 0]; rx = 0 olan uç halka tek noktadır */
export function loft(rings, seg = 12) {
  const pos = [];
  const idx = [];
  const rows = [];
  for (const [y, rx, rz, cz = 0, e = 2, cx = 0] of rings) {
    const row = { i: pos.length / 3, n: rx <= 1e-5 ? 1 : seg };
    rows.push(row);
    if (row.n === 1) {
      pos.push(cx, y, cz);
      continue;
    }
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(cx + rx * spow(Math.cos(a), 2 / e), y, cz + rz * spow(Math.sin(a), 2 / e));
    }
  }
  stitch(rows, seg, idx);
  return finish(pos, idx);
}

/** Şişkin kutu: e büyüdükçe köşeler belirginleşir (2: elipsoit) */
export function puff(w, h, d, { e = 3, ev = 3, seg = 10, rows = 6 } = {}) {
  const rings = [];
  for (let j = 0; j <= rows; j++) {
    const f = -Math.PI / 2 + (Math.PI * j) / rows;
    const r = j === 0 || j === rows ? 0 : Math.cos(f) ** (2 / ev);
    rings.push([(spow(Math.sin(f), 2 / ev) * h) / 2, (w / 2) * r, (d / 2) * r, 0, e]);
  }
  return loft(rings, seg);
}

const _t = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n = new THREE.Vector3();

/**
 * Eğri boyunca hortum. pts: [[x,y,z], ...], radii: sayı | [r0, r1, ...] (eğri boyunca eşit aralıklı)
 * n: halka sayısı, flat: up yönündeki yassılık, sharp: köşeli yol (yıldırım saç)
 */
export function tube(pts, radii, { n = 6, seg = 6, flat = 1, up = [0, 0, 1], sharp = false, caps = true } = {}) {
  const V = pts.map((p) => new THREE.Vector3(...p));
  const curve = sharp || V.length < 3 ? null : new THREE.CatmullRomCurve3(V);
  if (sharp) n = V.length - 1;
  const at = (t, out) => {
    if (curve) return curve.getPoint(t, out);
    const f = Math.min(t, 0.99999) * (V.length - 1);
    const i = Math.floor(f);
    return out.lerpVectors(V[i], V[i + 1], f - i);
  };
  const rad = (t) => {
    if (!Array.isArray(radii)) return radii;
    const f = Math.min(t, 0.99999) * (radii.length - 1);
    const i = Math.floor(f);
    return radii[i] + (radii[i + 1] - radii[i]) * (f - i);
  };
  const U = new THREE.Vector3(...up).normalize();
  const pos = [];
  const idx = [];
  const rows = [];
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const o = new THREE.Vector3();
  const pole = (t, dir) => {
    at(t, p);
    at(t + (dir < 0 ? 0.02 : -0.02), q);
    p.addScaledVector(q.sub(p).normalize(), -rad(t) * 0.55);
    rows.push({ i: pos.length / 3, n: 1 });
    pos.push(p.x, p.y, p.z);
  };
  if (caps) pole(0, -1);
  for (let j = 0; j <= n; j++) {
    const t = j / n;
    const r = rad(t);
    at(t, p);
    at(Math.max(0, t - 0.03), q);
    at(Math.min(1, t + 0.03), o);
    _t.subVectors(o, q).normalize();
    _s.crossVectors(_t, U);
    if (_s.lengthSq() < 1e-4) _s.crossVectors(_t, _n.set(1, 0, 0));
    _s.normalize();
    _n.crossVectors(_s, _t);
    rows.push({ i: pos.length / 3, n: r < 1e-4 ? 1 : seg });
    if (r < 1e-4) {
      pos.push(p.x, p.y, p.z);
      continue;
    }
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r * flat;
      pos.push(p.x + _s.x * c + _n.x * s, p.y + _s.y * c + _n.y * s, p.z + _s.z * c + _n.z * s);
    }
  }
  if (caps && rad(1) > 1e-4) pole(1, 1);
  stitch(rows, seg, idx);
  return finish(pos, idx);
}

/** Öne (-Z) bakan yarım küre: göz akı, iris, mercek. Arkası yoktur (kafanın içinde kalır). d: çıkıntı */
export function dome(w, h, d, seg = 12, rows = 4) {
  const pos = [];
  const idx = [];
  const R = [];
  for (let j = 0; j <= rows; j++) {
    const f = (j / rows) * (Math.PI / 2);
    const r = Math.cos(f);
    const row = { i: pos.length / 3, n: j === rows ? 1 : seg };
    R.push(row);
    for (let i = 0; i < row.n; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push((Math.cos(a) * r * w) / 2, j === rows ? 0 : (-Math.sin(a) * r * h) / 2, -Math.sin(f) * d);
    }
  }
  stitch(R, seg, idx);
  // halkalar -Z'ye ilerler: üçgenleri dışa çevir
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  return finish(pos, idx);
}

/** Tombul yıldız (+Z'ye bakar) */
export function star(R = 0.05, r = 0.024, depth = 0.012) {
  const pos = [0, 0, depth];
  const idx = [];
  for (const z of [0, -depth * 0.4]) {
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
      const q = i % 2 ? r : R;
      pos.push(Math.cos(a) * q, Math.sin(a) * q, z);
    }
  }
  for (let i = 0; i < 10; i++) {
    const k = (i + 1) % 10;
    idx.push(0, 1 + i, 1 + k, 1 + i, 11 + i, 1 + k, 1 + k, 11 + i, 11 + k);
  }
  return finish(pos, idx).toNonIndexed();
}

/** Yassı halka / kavis (gülümseme, gözlük kayışı): XY düzleminde, +Z'ye bakar */
export function arc(R, r, a0, a1, { n = 10, seg = 5, ry = R } = {}) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([Math.cos(a) * R, Math.sin(a) * ry, 0]);
  }
  return tube(pts, r, { n, seg });
}

/**
 * Parça toplayıcı. add(geometri, { ...mergeParts seçenekleri, paint?, ink? })
 *  paint(renk, x, y, z, nx, ny, nz): köşe köşe el boyaması (yanak allığı, kök gölgesi...)
 *  ink: false → parçanın kontur çizgisi olmaz (göz bebeği, dikiş gibi minik ayrıntılar)
 */
export class Kit {
  constructor() {
    this.parts = [];
  }

  add(g, o = {}) {
    const normal = g.index ? g : g;
    if (!normal.attributes.normal) normal.computeVertexNormals();
    this.parts.push({ g: normal, ...o });
    return this;
  }

  /** Aynı parçayı sağa ve sola (x aynası). fn(sx) seçenekleri döndürür; sx = +1 sağ, -1 sol */
  pair(g, fn) {
    for (const sx of [1, -1]) this.add(g, fn(sx));
    return this;
  }

  /** { geo, ink, farGeo, farInk }: aynı nitelikleri paylaşan geometriler (kontur üçgenleri ve uzak hâlleri) */
  build(paintAll, inkOf = () => [0.1, 0.06, 0.09]) {
    const { parts } = this;
    const geo = mergeParts(parts);
    const P = geo.attributes.position;
    const N = geo.attributes.normal;
    const C = geo.attributes.color;
    const col = new THREE.Color();
    const index = geo.index.array;
    const line = [];
    const far = []; // uzaktan çizilen sade hâl: birkaç piksele düşecek parçalar atlanır
    const farLine = [];
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    let v = 0;
    let f = 0;
    for (const p of parts) {
      const n = p.g.attributes.position.count;
      const tri = p.g.index ? p.g.index.count : n;
      for (let i = v; i < v + n; i++) {
        col.fromBufferAttribute(C, i);
        p.paint?.(col, P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i));
        if (!p.flat) paintAll?.(col, P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i));
        C.setXYZ(i, col.r, col.g, col.b);
      }
      box.makeEmpty();
      for (let i = v; i < v + n; i++) box.expandByPoint(size.fromBufferAttribute(P, i));
      box.getSize(size);
      const big = Math.max(size.x, size.y, size.z);
      const ink = p.ink !== false;
      for (let i = f; i < f + tri; i++) {
        if (ink) line.push(index[i]);
        if (big > 0.085 || p.far) far.push(index[i]);
        if (ink && big > 0.13) farLine.push(index[i]);
      }
      v += n;
      f += tri;
    }
    const ink = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'aSmooth', 'skinIndex', 'skinWeight']) ink.setAttribute(k, geo.attributes[k]);
    // Kontur rengi: palet yuvasındaki parçalarda sabit, koyu ve sıcak bir mürekkep
    const lc = new Float32Array(C.array);
    v = 0;
    for (const p of parts) {
      const n = p.g.attributes.position.count;
      if (p.tag) for (let i = v * 3; i < (v + n) * 3; i += 3) lc.set(inkOf(p.tag), i);
      v += n;
    }
    ink.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    const share = (from, list) => {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(from.attributes)) g.setAttribute(k, a);
      g.setIndex(new THREE.BufferAttribute(new index.constructor(list), 1));
      return g;
    };
    ink.setIndex(new THREE.BufferAttribute(new index.constructor(line), 1));
    for (const p of parts) p.g.dispose();
    return { geo, ink, farGeo: share(geo, far), farInk: share(ink, farLine) };
  }
}
