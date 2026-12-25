import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ======================================================================
// Haritanın özel eşyaları: kutu yerine elle kurulan biçimler (palmiye, karlı çam, kar aracının paleti, peluş ayı).
// Çarpışma kutuları değişmez; burası yalnızca o kutuların nasıl çizileceğini söyler.
// special(map)(B, sink, it) → true: çizildi (ya da başka parçayla birlikte çizilecek), kutuyu ayrıca çizme
// ======================================================================

const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Üçgen listesinden köşeleri keskin geometri */
function tris(list) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(2), 3));
  g.computeVertexNormals();
  return g;
}

/** Dört köşeli yüz (iki yüzü de görünür) */
const both = (out, a, b, c, d) => out.push([a, b, c], [a, c, d], [a, c, b], [a, d, c]);

/** Elips top: hafif köşeli (kutusunu doldurur) */
function lump(rx, ry, rz, square = 0.12, seg = 16) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 - square + square / Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
    p.setXYZ(i, x * k * rx, y * k * ry, z * k * rz);
  }
  g.computeVertexNormals();
  return g;
}

/** Parça ekle: kutusu it olan eşyaya, verilen boya ve dokuyla */
function add(B, sink, it, geo, at, color, tex = 'plain', scale) {
  geo.computeBoundingBox();
  const s = geo.boundingBox.getSize(new THREE.Vector3());
  B.soft(sink, { ...it, w: s.x, h: s.y, d: s.z, spec: { name: 'special', tex, color, scale } }, geo, 1, at);
}

// ---------------- Palmiye: halkalı, hafif eğik gövde; sarkan yapraklar; hindistan cevizleri ----------------
function palm(B, sink, it) {
  const { b, h } = it;
  const x = (b.min[0] + b.max[0]) / 2;
  const z = (b.min[2] + b.max[2]) / 2;
  const y0 = b.min[1];
  const r = rng(Math.round(Math.abs(x * 31 + z * 17)) + 11);
  const lean = r() * Math.PI * 2;
  const bend = (t) => Math.sin(t * Math.PI * 0.5) * 0.14;
  const pts = [];
  const n = 13;
  for (let k = 0; k < n; k++) {
    const R = 0.29 - 0.11 * (k / n);
    pts.push(new THREE.Vector2(R, (k / n) * h), new THREE.Vector2(R * 0.8, ((k + 0.88) / n) * h));
  }
  const g = new THREE.LatheGeometry(pts, 10);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h;
    p.setX(i, p.getX(i) + Math.cos(lean) * bend(t));
    p.setZ(i, p.getZ(i) + Math.sin(lean) * bend(t));
  }
  g.computeVertexNormals();
  add(B, sink, it, g, [x, y0, z], '#a8784d', 'wood', 1.4);
  const top = [x + Math.cos(lean) * 0.14, y0 + h - 0.04, z + Math.sin(lean) * 0.14];
  const rows = 8;
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (r() - 0.5) * 0.3;
    const L = 1.75 + r() * 0.5;
    const up = i % 2 ? 0.75 : 0.42;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const line = [];
    for (let k = 0; k <= rows; k++) {
      const t = k / rows;
      const d = 0.06 + L * t;
      const y = up * Math.sin(t * 2.3) - 1.45 * t * t * (i % 2 ? 0.8 : 1);
      // testere kenarlı yaprak: dilimler sırayla geniş ve dar
      const w = 0.4 * Math.sin(Math.PI * Math.min(1, 0.14 + t * 0.86)) * (k % 2 ? 1 : 0.62) + (k === rows ? 0 : 0.03);
      line.push({ m: [c * d, y, s * d], l: [c * d - s * w - c * 0.1 * t, y - w * 0.5, s * d + c * w - s * 0.1 * t], r: [c * d + s * w - c * 0.1 * t, y - w * 0.5, s * d - c * w - s * 0.1 * t] });
    }
    const T = [];
    for (let k = 0; k < rows; k++) {
      both(T, line[k].m, line[k + 1].m, line[k + 1].l, line[k].l);
      both(T, line[k + 1].m, line[k].m, line[k].r, line[k + 1].r);
    }
    add(B, sink, it, tris(T), top, i % 3 ? '#4f9a4a' : '#6fb04e', 'leaves', 1.6);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + lean;
    add(B, sink, it, lump(0.12, 0.13, 0.12, 0, 10), [top[0] + Math.cos(a) * 0.2, top[1] - 0.12, top[2] + Math.sin(a) * 0.2], '#6b4428', 'wood', 0.8);
  }
}

// ---------------- Karlı çam: dört kat sarkık etek, her katın üstünde dalgalı kar ----------------
function skirt(r, y0, y1, n, wave, drop) {
  const ring = (k, rad, y, amp) => {
    const a = (k / n) * Math.PI * 2;
    const o = k % 2;
    return [Math.cos(a) * rad * (o ? 1 : 1 - amp), y - (o ? drop : 0), Math.sin(a) * rad * (o ? 1 : 1 - amp)];
  };
  const T = [];
  const ym = y0 + (y1 - y0) * 0.42;
  for (let k = 0; k < n; k++) {
    const A = ring(k, r, y0, wave);
    const B = ring(k + 1, r, y0, wave);
    const C = ring(k, r * 0.52, ym, wave * 0.4);
    const D = ring(k + 1, r * 0.52, ym, wave * 0.4);
    T.push([A, C, B], [B, C, D], [C, [0, y1, 0], D], [B, [0, y0 + 0.22, 0], A]);
  }
  return tris(T);
}

function pine(B, sink, it) {
  const { b } = it;
  const at = [(b.min[0] + b.max[0]) / 2, b.min[1] - 1.5, (b.min[2] + b.max[2]) / 2];
  const r = rng(Math.round(Math.abs(at[0] * 37 + at[2] * 23)) + 5);
  const LAYERS = [[1.42, 1.3, 3.05], [1.18, 2.3, 3.95], [0.9, 3.2, 4.75], [0.58, 4.05, 5.6]];
  LAYERS.forEach(([R, y0, y1], i) => {
    const g = skirt(R, y0, y1, 18, 0.16, 0.14).rotateY(r() * 3);
    add(B, sink, it, g, at, i % 2 ? '#3f8a63' : '#357a58', 'leaves', 1.3);
    const s = skirt(R * 0.74, y0 + (y1 - y0) * 0.27, y1 + 0.07, 14, 0.2, 0.13).rotateY(r() * 3);
    add(B, sink, it, s, at, '#f2f6ff', 'snow', 2);
  });
  add(B, sink, it, lump(0.13, 0.17, 0.13, 0, 10), [at[0], at[1] + 5.66, at[2]], '#f7faff', 'snow', 2);
}

// ---------------- Kar aracının paleti ----------------
function track(B, sink, it) {
  const { b, w, h, d } = it;
  const c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const R = h / 2;
  const out = c[0] < -17 ? -1 : 1; // aracın dış yanı
  add(B, sink, it, new RoundedBoxGeometry(w, h, d, 4, R * 0.96), c, '#38333f', 'plain');
  const L = d / 2 - R;
  const T = [];
  const n = 13;
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) T.push([s * (R + 0.012), -L + (2 * L * i) / n, 0]);
  for (const s of [-1, 1]) for (let i = 1; i < 5; i++) { const a = (i / 5) * Math.PI; T.push([Math.cos(a) * (R + 0.012), s * (L + Math.sin(a) * (R + 0.012)), s * (Math.PI / 2 - a) * -1]); }
  for (const [y, z, a] of T) add(B, sink, it, new RoundedBoxGeometry(w + 0.05, 0.07, 0.12, 1, 0.02).rotateX(a), [c[0], c[1] + y, c[2] + z], '#57505f', 'metal');
  for (let i = 0; i < 5; i++) {
    const big = i === 0 || i === 4;
    const g = new THREE.CylinderGeometry(big ? 0.21 : 0.16, big ? 0.21 : 0.16, 0.06, 14).rotateZ(Math.PI / 2);
    const z = c[2] - L + (2 * L * i) / 4;
    add(B, sink, it, g, [c[0] + out * (w / 2 + 0.02), c[1] - (big ? 0 : 0.04), z], '#c9c4d1', 'metal');
    add(B, sink, it, new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10).rotateZ(Math.PI / 2), [c[0] + out * (w / 2 + 0.06), c[1] - (big ? 0 : 0.04), z], '#e0474c', 'plain');
  }
}

// ---------------- Güneş paneli: ayaklar üstünde eğik, mavi camlı levha ----------------
function solar(B, sink, it) {
  const { b, w, h, d } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const s = c[2] < 0 ? 1 : -1; // binanın ortasına eğik
  const tilt = 0.5;
  const L = d / Math.cos(tilt) + 0.1;
  add(B, sink, it, new RoundedBoxGeometry(w, 0.09, L, 2, 0.03).rotateX(tilt * s), [c[0], c[1] + h * 0.62, c[2]], '#d9dbe6', 'metal');
  const n = 4;
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) {
    const g = new RoundedBoxGeometry(w / n - 0.08, 0.05, L / 2 - 0.09, 1, 0.02).translate(-w / 2 + ((i + 0.5) * w) / n, 0.045, (k * L) / 4).rotateX(tilt * s);
    add(B, sink, it, g, [c[0], c[1] + h * 0.62, c[2]], (i + (k > 0)) % 2 ? '#3f78c4' : '#4a88d6', 'tile', 0.5);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const H = h * 0.62 - Math.sin(tilt) * L * 0.4 * z * s;
    add(B, sink, it, new THREE.CylinderGeometry(0.04, 0.04, H, 8), [c[0] + x * w * 0.4, c[1] + H / 2, c[2] + z * d * 0.38], '#6b6878', 'metal');
  }
}

// ---------------- Peluş ayı (dev odanın yatağında) ----------------
function bear(B, sink, it) {
  const { b } = it;
  const x = (b.min[0] + b.max[0]) / 2;
  const y = b.min[1];
  const z = (b.min[2] + b.max[2]) / 2;
  const F = '#d98a4c';
  const D = '#c4743a';
  const C = '#f6dfb4';
  const K = '#3a2b33';
  const e = (dx, dy, dz, rx, ry, rz, c, tex = 'fabric', sq = 0.1) => add(B, sink, it, lump(rx, ry, rz, sq, rx > 0.3 ? 20 : 12), [x + dx, y + dy, z + dz], c, tex, 1.1);
  e(0, 1.02, 0, 0.98, 1.08, 1.08, F, 'fabric', 0.2);
  e(-0.6, 0.98, 0, 0.5, 0.78, 0.74, C);
  e(0, 2.72, 0, 0.8, 0.78, 0.9, F);
  e(-0.66, 2.5, 0, 0.38, 0.3, 0.4, C);
  e(-1.0, 2.62, 0, 0.1, 0.1, 0.15, K, 'plain', 0);
  for (const s of [-1, 1]) {
    e(-0.7, 2.93, s * 0.33, 0.09, 0.13, 0.1, K, 'plain', 0);
    e(-0.78, 2.98, s * 0.33 - 0.03, 0.025, 0.035, 0.03, '#ffffff', 'plain', 0);
    e(-0.68, 2.62, s * 0.56, 0.08, 0.09, 0.13, '#f0a08c', 'plain', 0); // yanak
    e(0.05, 3.44, s * 0.62, 0.2, 0.32, 0.33, F);
    e(-0.1, 3.44, s * 0.62, 0.11, 0.2, 0.21, C);
    e(-0.42, 1.42, s * 1.06, 0.4, 0.64, 0.33, D);
    e(-0.95, 0.36, s * 0.68, 0.76, 0.37, 0.42, D);
    e(-1.62, 0.4, s * 0.68, 0.12, 0.25, 0.27, C);
    // papyon
    e(-0.74, 1.98, s * 0.28, 0.12, 0.2, 0.24, '#d9433f', 'fabric', 0);
    e(-0.8, 2.36, s * 0.09, 0.2, 0.03, 0.1, K, 'plain', 0); // gülümseme
  }
  e(-0.84, 1.98, 0, 0.1, 0.11, 0.1, '#f2b84b', 'plain', 0);
}

// ---------------- Plastik oyuncak asker: yuvarlak taban, miğfer, omuzda tüfek ----------------
function soldier(B, sink, it) {
  const { b } = it;
  const x = (b.min[0] + b.max[0]) / 2;
  const y = b.min[1];
  const z = (b.min[2] + b.max[2]) / 2;
  const G = '#5f9a4c';
  const D = '#4b8040';
  const L = '#7bb562';
  const yaw = Math.atan2(-x, -z); // odanın ortasına bakar
  const e = (dx, dy, dz, g, c) => add(B, sink, it, g.translate(dx, dy, dz).rotateY(yaw), [x, y, z], c);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 5, 12);
  e(0, 0.05, 0, new THREE.CylinderGeometry(0.42, 0.46, 0.1, 20), D);
  for (const s of [-1, 1]) {
    e(s * 0.17, 0.36, 0, cap(0.13, 0.34).rotateZ(s * 0.1), G);
    e(s * 0.19, 0.15, 0.06, lump(0.14, 0.09, 0.22), D); // bot
    e(s * 0.34, 1.0, 0.05, cap(0.1, 0.26).rotateX(-0.5).rotateZ(s * 0.35), G);
  }
  e(0, 0.86, 0, lump(0.3, 0.38, 0.23, 0.2), G);
  e(0, 0.66, 0, new THREE.CylinderGeometry(0.28, 0.29, 0.1, 16), D); // kemer
  for (const s of [-1, 1]) e(s * 0.16, 0.95, 0.21, new RoundedBoxGeometry(0.15, 0.15, 0.08, 2, 0.03), L);
  e(0.02, 0.98, 0.33, new RoundedBoxGeometry(0.07, 0.12, 0.8, 2, 0.03).rotateX(-0.25).rotateY(-0.7), D); // tüfek
  e(0, 1.36, 0.02, lump(0.21, 0.22, 0.21), L);
  e(0, 1.47, 0, new THREE.SphereGeometry(0.29, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, 0.86, 1.08), G); // miğfer
  e(0, 1.42, 0.01, new THREE.CylinderGeometry(0.31, 0.33, 0.045, 20).scale(1, 1, 1.08), D);
  e(0, 1.31, 0.22, lump(0.035, 0.04, 0.04), G); // burun
}

/** Nişan tahtasının halkası: kare değil, yuvarlak */
function ring(B, sink, it) {
  const { b, w, h } = it;
  add(B, sink, it, new THREE.CylinderGeometry(h / 2, h / 2, w, 28).rotateZ(Math.PI / 2), [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2), it.spec.name === 'red' ? '#d8493f' : '#f6eeda', 'plain');
}

// ---------------- Kum torbası siperi: sıra sıra dizilmiş, ağzı bağlı torbalar ----------------
const SACK = ['#cdb27c', '#c2a56e', '#d8bf8b', '#b99b66', '#cfae74'];
function sandbags(B, sink, it, top = 0) {
  const { b } = it;
  const long = it.w >= it.d ? 0 : 2; // siperin uzandığı eksen
  const L = long ? it.d : it.w;
  const D = long ? it.w : it.d;
  const H = it.h + top;
  const r = rng(Math.round(Math.abs(b.min[0] * 37 + b.min[2] * 53)) + 5);
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const rows = Math.max(2, Math.round(H / 0.29));
  const hh = H / rows;
  for (let j = 0; j < rows; j++) {
    // Bir sıra boyuna, bir sıra enine: gerçek siper gibi örülür
    const head = j % 2 === 1;
    const n = Math.max(2, Math.round(L / (head ? 0.5 : 0.78)));
    const s = L / n;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) * s - L / 2;
      const g = lump(s * 0.535, hh * 0.6, D * (head ? 0.53 : 0.49), 0.34, 9);
      g.rotateZ((r() - 0.5) * 0.07).rotateY((r() - 0.5) * 0.09);
      if (long) g.rotateY(Math.PI / 2);
      const at = [c[0], c[1] + (j + 0.5) * hh, c[2]];
      at[long] += u;
      add(B, sink, it, g, at, SACK[Math.floor(r() * SACK.length)], 'fabric');
      // Büzülmüş ağız: enine torbada ön ve arka yüzde, uçtaki boyuna torbada yanda
      if (head ? r() < 0.55 : i === 0 || i === n - 1) {
        const ear = new THREE.ConeGeometry(0.075, 0.13, 7, 1).rotateX(Math.PI / 2);
        const tie = new THREE.TorusGeometry(0.036, 0.014, 5, 8);
        const face = head ? (r() < 0.5 ? 1 : -1) : i ? 1 : -1;
        const ax = head ? 2 - long : long;
        const reach = head ? D * 0.53 : s * 0.535;
        for (const [q, out, col] of [[ear, 0.03, '#d8bf8b'], [tie, 0.005, '#8a5a3c']]) {
          if (ax === 0) q.rotateY((face * -Math.PI) / 2);
          else if (face > 0) q.rotateY(Math.PI);
          const p = [...at];
          p[ax] += face * (reach + out);
          add(B, sink, it, q, p, col, 'plain');
        }
      }
    }
  }
}

// ---------------- Çöl çalısı: bodur yaprak kümeleri, aralarında kuru dallar ----------------
function scrub(B, sink, it) {
  const { b, w, d } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const r = rng(Math.round(Math.abs(c[0] * 41 + c[2] * 29)) + 3);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + r() * 0.5;
    const k = i ? 0.34 : 0;
    const R = i ? 0.2 + r() * 0.1 : 0.34;
    add(B, sink, it, lump(R * 1.15, R, R * 1.1, 0.1, 10), [c[0] + Math.cos(a) * w * k, c[1] + R * 0.62, c[2] + Math.sin(a) * d * k], ['#a3b068', '#bcbf74', '#8fa35a'][i % 3], 'leaves', 0.75);
  }
  for (let i = 0; i < 5; i++) {
    const a = r() * 6.283;
    const g = new THREE.CylinderGeometry(0.008, 0.018, 0.55, 5).translate(0, 0.27, 0).rotateZ(0.25 + r() * 0.5).rotateY(a);
    add(B, sink, it, g, [c[0] + (r() - 0.5) * 0.5, c[1] + 0.12, c[2] + (r() - 0.5) * 0.4], '#8a6a4b', 'plain');
  }
}

/** İki halka arasını örten şerit (halkalar aynı sayıda nokta, dışarı bakar) */
function strip(lo, hi) {
  const n = lo.length;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= n; i++) pos.push(...lo[i % n], ...hi[i % n]);
  for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const INK = '#3b2f38';
/** İki nokta arasına ince mürekkep çizgisi */
function line(B, sink, it, p, q, r = 0.011, col = INK) {
  const a = new THREE.Vector3(...p);
  const v = new THREE.Vector3(...q).sub(a);
  const g = new THREE.CylinderGeometry(r, r, v.length(), 4, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
  add(B, sink, it, g, a.addScaledVector(v, 0.5).toArray(), col, 'plain');
}

// ---------------- Teras: köşesi yuvarlak toprak set, üstünden aşağı sarkan dalgalı çim ----------------
function turf(B, sink, it) {
  const { b, w, h, d, spec } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const r = rng(Math.round(Math.abs(c[0] * 23 + c[2] * 47 + c[1] * 11)) + 9);
  const R = Math.min(0.5, w * 0.22, d * 0.22);
  // Yuvarlatılmış dikdörtgenin çevresi: [x, z, dışa bakan yön]
  const ring = [];
  const side = (x0, z0, x1, z1, nx, nz) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.17));
    for (let i = 0; i < n; i++) ring.push([x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, nx, nz]);
  };
  const corner = (cx, cz, a0) => { for (let i = 0; i < 4; i++) { const a = a0 + (i / 4) * (Math.PI / 2); ring.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R, Math.cos(a), Math.sin(a)]); } };
  const X = w / 2;
  const Z = d / 2;
  side(X, -Z + R, X, Z - R, 1, 0);
  corner(X - R, Z - R, 0);
  side(X - R, Z, -X + R, Z, 0, 1);
  corner(-X + R, Z - R, Math.PI / 2);
  side(-X, Z - R, -X, -Z + R, -1, 0);
  corner(-X + R, -Z + R, Math.PI);
  side(-X + R, -Z, X - R, -Z, 0, -1);
  corner(X - R, -Z + R, Math.PI * 1.5);
  const at = (y, out) => ring.map(([x, z, nx, nz], i) => [x + nx * (typeof out === 'function' ? out(i) : out), typeof y === 'function' ? y(i) : y, z + nz * (typeof out === 'function' ? out(i) : out)]);
  ring.reverse(); // şerit dışarı baksın
  // Sarkan çimin alt kenarı: üç nokta bir dil
  const hang = it.hang ?? Math.min(0.2, h * 0.5);
  const tongue = ring.map((_, i) => (it.bare ? 0.25 : i % 3 === 1 ? 1 : 0.42) * (0.78 + r() * 0.44)); // bare: saçaksız toprak
  const low = at((i) => h - 0.05 - hang * tongue[i], 0.035);
  const col = '#' + B.color(it).getHexString();
  const grassy = spec.tex === 'grass';
  // Üst yüz
  const top = [[0, h, 0], ...at(h, -0.02)];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(top.flat(), 3));
  const n = ring.length;
  g.setIndex(Array.from({ length: n }, (_, i) => [0, 1 + ((i + 1) % n), 1 + i]).flat());
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) g.setIndex(Array.from({ length: n }, (_, i) => [0, 1 + i, 1 + ((i + 1) % n)]).flat()), g.computeVertexNormals();
  add(B, sink, it, g, c, col, spec.tex);
  // Dudak ve sarkan çim, altında mürekkep çizgisi, en altta toprak
  add(B, sink, it, strip(at(h - 0.05, 0.05), at(h, -0.02)), c, col, spec.tex);
  add(B, sink, it, strip(low, at(h - 0.05, 0.05)), c, col, spec.tex);
  add(B, sink, it, strip(low.map(([x, y, z]) => [x, y - 0.026, z]), low), c, INK, 'plain');
  if (it.cap) return; // yalnız örtü (kar), altı çizilmez
  add(B, sink, it, strip(at(0, 0.0), at(h - 0.04, 0.0)), c, grassy ? '#a5764c' : '#b08a5a', 'dirt');
  add(B, sink, it, strip(at(0, 0.02), at(0.022, 0.012)), c, INK, 'plain');
  if (b.solid && w * d > 4) B.grass.push(it);
}

/** Kutunun üstüne kenarından sarkan kar örtüsü; kutunun kendisi ayrıca çizilir */
function snowCap(B, sink, it) {
  const { b } = it;
  const y = b.max[1];
  const big = Math.min(it.w, it.d) > 1.3;
  const e = 0.035;
  const box = { min: [b.min[0] - e, y - 0.02, b.min[2] - e], max: [b.max[0] + e, y + 0.09, b.max[2] + e], solid: false };
  const part = { ...it, b: box, w: it.w + e * 2, h: 0.11, d: it.d + e * 2, cap: true, hang: big ? 0.3 : 0.2, spec: { name: 'snowCap', tex: 'snow', color: '#f4f8fc' } };
  turf({ soft: B.soft.bind(B), color: () => new THREE.Color('#f4f8fc'), grass: [] }, sink, part);
}

// ---------------- Yol bariyeri: eteği geniş beton, üstünde eğik uyarı şeritleri ----------------
function barrier(B, sink, it) {
  const { b, h } = it;
  const long = it.w >= it.d ? 0 : 2;
  const L = long ? it.d : it.w;
  const T = (long ? it.w : it.d) / 2;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const half = [[T, 0], [T, 0.12], [T * 0.76, 0.4], [T * 0.64, h - 0.06], [T * 0.5, h]];
  const sh = new THREE.Shape([...half, ...half.slice().reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }).translate(0, 0, -L / 2);
  const turn = (q) => (long ? q : q.rotateY(Math.PI / 2));
  const put = (q, col, tex) => add(B, sink, it, turn(q), c, col, tex);
  put(g, '#' + B.color(it).getHexString(), 'concrete');
  const pt = (x, y, z) => (long ? [c[0] + x, c[1] + y, c[2] + z] : [c[0] + z, c[1] + y, c[2] - x]);
  // Yüzün y yüksekliğindeki dış noktası
  const face = (y) => T * (0.76 - (0.12 * (y - 0.4)) / (h - 0.46)) + 0.006;
  const y0 = 0.48;
  const y1 = h - 0.14;
  const n = Math.round(L / 0.42);
  const s = L / n;
  for (const f of [-1, 1]) {
    const band = [];
    const red = [];
    // Beyaz zemin + kırmızı eğik şeritler
    const poly = (list, pts, e) => { const P = pts.map(([z, y]) => [f * (face(y) + e), y, z]); for (let i = 1; i < P.length - 1; i++) list.push(f > 0 ? [P[0], P[i + 1], P[i]] : [P[0], P[i], P[i + 1]]); };
    poly(band, [[-L / 2 + 0.04, y0], [L / 2 - 0.04, y0], [L / 2 - 0.04, y1], [-L / 2 + 0.04, y1]], 0);
    for (let i = 0; i < n; i++) {
      const z = -L / 2 + i * s;
      const lo = -L / 2 + 0.04;
      const hi = L / 2 - 0.04;
      const k = s * 0.45;
      const cl = (v) => Math.min(hi, Math.max(lo, v));
      poly(red, [[cl(z), y0], [cl(z + s * 0.5), y0], [cl(z + s * 0.5 + k), y1], [cl(z + k), y1]], 0.004);
    }
    put(tris(band), '#fbf3e2', 'plain');
    put(tris(red), '#dd5a45', 'plain');
    // Eteğinde iki su deliği
    for (const u of [-0.25, 0.25]) put(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(f * (T - 0.008), 0, u * L), INK, 'plain');
    for (const [x, y] of [[T * 0.5, h], [T * 0.76, 0.4], [T, 0.012]]) line(B, sink, it, pt(f * x, y, -L / 2), pt(f * x, y, L / 2));
    for (const e of [-1, 1]) for (let i = 1; i < half.length; i++) line(B, sink, it, pt(f * half[i - 1][0], half[i - 1][1], (e * L) / 2), pt(f * half[i][0], half[i][1], (e * L) / 2));
  }
  for (const e of [-1, 1]) line(B, sink, it, pt(-T * 0.5, h, (e * L) / 2), pt(T * 0.5, h, (e * L) / 2));
}

// ---------------- Okçu kampı ----------------
/** Çadır: çizgili kumaş çatı, dilimli saçak, açık kapı, gergi ipleri */
function tent(B, sink, it) {
  const { b, w, d } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const f = c[2] < 0 ? 1 : -1; // kapı sahaya bakar
  const trim = B.items.find((q) => /^(red|blue)$/.test(q.spec.name) && q.w > 2 && Math.abs(q.b.min[1] - it.b.max[1]) < 0.05 && q.b.min[0] < c[0] && q.b.max[0] > c[0] && q.b.min[2] < c[2] && q.b.max[2] > c[2]);
  const team = trim ? '#' + B.color(trim).getHexString() : '#c8473b';
  const cream = '#f3e6c8';
  const W = w / 2;
  const D = d / 2;
  add(B, sink, it, new RoundedBoxGeometry(w - 0.08, 1.56, d - 0.08, 2, 0.05), [c[0], c[1] + 0.78, c[2]], cream, 'fabric');
  // Çatının yarım kesiti: tepeden saçağa, ortası hafif sarkık
  const half = [[0, 2.92], [0.5, 2.42], [1.12, 1.99], [1.72, 1.7], [W + 0.24, 1.5]];
  const n = 8;
  const Z = D + 0.16;
  const s = (Z * 2) / n;
  const lists = [[], []];
  for (let i = 0; i < n; i++) {
    const L = lists[i % 2];
    const z0 = -Z + i * s;
    const z1 = z0 + s;
    for (const e of [-1, 1]) {
      for (let k = 1; k < half.length; k++) both(L, [e * half[k - 1][0], half[k - 1][1], z0], [e * half[k][0], half[k][1], z0], [e * half[k][0], half[k][1], z1], [e * half[k - 1][0], half[k - 1][1], z1]);
      // Saçaktaki dil
      const [x, y] = half.at(-1);
      const tip = [];
      for (let k = 0; k <= 6; k++) tip.push([e * (x + 0.01), y - Math.sin((k / 6) * Math.PI) * 0.22, z0 + (s * k) / 6]);
      for (let k = 1; k < tip.length - 1; k++) L.push([tip[0], tip[k], tip[k + 1]], [tip[0], tip[k + 1], tip[k]]);
      for (let k = 1; k < tip.length; k++) line(B, sink, it, tip[k - 1].map((v, q) => v + c[q]), tip[k].map((v, q) => v + c[q]), 0.009);
    }
  }
  add(B, sink, it, tris(lists[0]), c, team, 'fabric');
  add(B, sink, it, tris(lists[1]), c, cream, 'fabric');
  // Üçgen alınlıklar
  const gable = [];
  for (const e of [-1, 1]) for (let k = 1; k < half.length; k++) for (const x of [-1, 1]) both(gable, [x * Math.min(W, half[k - 1][0]), half[k - 1][1] - 0.02, e * (D - 0.05)], [x * Math.min(W, half[k][0]), half[k][1] - 0.02, e * (D - 0.05)], [x * Math.min(W, half[k][0]), 1.45, e * (D - 0.05)], [x * Math.min(W, half[k - 1][0]), 1.45, e * (D - 0.05)]);
  add(B, sink, it, tris(gable), c, cream, 'fabric');
  // Kapı: karanlık aralık ve iki yana toplanmış perde
  const door = [];
  const zf = f * (D + 0.006);
  both(door, [-0.52, 0, zf], [0.52, 0, zf], [0.34, 1.62, zf], [-0.34, 1.62, zf]);
  add(B, sink, it, tris(door), c, '#4a3340', 'plain');
  for (const e of [-1, 1]) {
    add(B, sink, it, lump(0.17, 0.62, 0.07, 0.1, 10), [c[0] + e * 0.56, c[1] + 0.62, c[2] + f * (D + 0.03)], team, 'fabric');
    add(B, sink, it, lump(0.1, 0.42, 0.06, 0.1, 10).rotateZ(e * 0.24), [c[0] + e * 0.44, c[1] + 1.3, c[2] + f * (D + 0.03)], team, 'fabric');
    add(B, sink, it, new THREE.TorusGeometry(0.09, 0.028, 6, 12).rotateX(Math.PI / 2), [c[0] + e * 0.54, c[1] + 0.98, c[2] + f * (D + 0.04)], '#e8b64c', 'plain');
    // Direk başları ve gergi ipleri
    add(B, sink, it, lump(0.075, 0.075, 0.075, 0.05, 10), [c[0], c[1] + 2.96, c[2] + e * Z], '#e8b64c', 'plain');
    for (const x of [-1, 1]) {
      const peg = [c[0] + x * (W + 0.75), c[1] + 0.05, c[2] + e * (Z + 0.45)];
      line(B, sink, it, [c[0] + x * (W + 0.22), c[1] + 1.5, c[2] + e * Z], peg, 0.012, '#c9a56a');
      add(B, sink, it, new THREE.CylinderGeometry(0.03, 0.018, 0.24, 6).rotateZ(x * -0.4), peg, '#7a5236', 'wood');
    }
  }
  line(B, sink, it, [c[0], c[1] + 2.93, c[2] - Z], [c[0], c[1] + 2.93, c[2] + Z], 0.022);
}

/** Saman kukla başı: dikişli gülümseme, düğme gözler, hasır şapka */
function strawHead(B, sink, it) {
  const { b } = it;
  const c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const f = c[2] < 0 ? 1 : -1;
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z * f], col, tex);
  e(lump(0.21, 0.23, 0.2, 0.2, 14), 0, 0, 0, '#ecd9ae', 'fabric');
  for (const s of [-1, 1]) {
    e(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 12).rotateX(Math.PI / 2), s * 0.08, 0.045, 0.2, INK);
    e(new THREE.CylinderGeometry(0.012, 0.012, 0.024, 6).rotateX(Math.PI / 2), s * 0.08 + 0.01, 0.055, 0.205, '#fff4dc');
  }
  for (let i = 0; i < 5; i++) { const u = (i - 2) * 0.042; e(new THREE.BoxGeometry(0.01, 0.045, 0.01), u, -0.085 + Math.abs(i - 2) * 0.014, 0.197 - Math.abs(i - 2) * 0.006, INK); }
  e(new THREE.TorusGeometry(0.12, 0.007, 4, 14, Math.PI * 0.72).rotateZ(Math.PI * 1.14), 0, 0.02, 0.194, INK);
  e(new THREE.CylinderGeometry(0.36, 0.38, 0.035, 18), 0, 0.17, 0, '#e0b45a', 'hay');
  e(lump(0.2, 0.15, 0.2, 0.12, 14), 0, 0.23, 0, '#e8c06a', 'hay');
  e(new THREE.CylinderGeometry(0.212, 0.212, 0.05, 18), 0, 0.205, 0, '#c8473b', 'fabric');
}

// ---------------- Hurda tepesi: toprak basamaklar, aralarından fırlayan ıvır zıvır ----------------
const SCRAP = [
  // araba lastiği
  (e, r) => { const t = r() < 0.5; e(new THREE.TorusGeometry(0.24, 0.1, 8, 16).rotateX(t ? Math.PI / 2 : 0.35), 0, t ? 0.09 : 0.24, 0, '#403b45'); },
  // varil (yan yatmış, yarısı gömülü)
  (e, r) => { const col = ['#3f86a8', '#c8553d', '#5f8f55', '#d9a441'][Math.floor(r() * 4)]; const g = (q) => q.rotateZ(Math.PI / 2 - 0.35); e(g(new THREE.CylinderGeometry(0.23, 0.23, 0.72, 14)), 0, 0.14, 0, col, 'metal'); for (const y of [-0.2, 0.2]) e(g(new THREE.TorusGeometry(0.235, 0.022, 5, 16).rotateX(Math.PI / 2).translate(0, y, 0)), 0, 0.14, 0, '#4b4664', 'metal'); },
  // dişli
  (e, r) => { const tilt = 0.5 + r() * 0.6; const g = (q) => q.rotateX(tilt); e(g(new THREE.CylinderGeometry(0.24, 0.24, 0.07, 16)), 0, 0.16, 0, '#d0913f', 'metal'); for (let i = 0; i < 8; i++) e(g(new RoundedBoxGeometry(0.1, 0.07, 0.1, 1, 0.02).translate(0.27, 0, 0).rotateY((i / 8) * 6.283)), 0, 0.16, 0, '#d0913f', 'metal'); e(g(new THREE.CylinderGeometry(0.09, 0.09, 0.09, 12)), 0, 0.16, 0, INK); },
  // boru dirseği
  (e, r) => { e(new THREE.CylinderGeometry(0.075, 0.075, 0.8, 10).rotateZ(0.5 + r()), 0, 0.22, 0, '#7f8fa3', 'metal'); e(new THREE.TorusGeometry(0.16, 0.075, 8, 10, Math.PI / 2), 0.24, 0.3, 0.05, '#93a4b8', 'metal'); },
  // eski televizyon
  (e) => { e(new RoundedBoxGeometry(0.52, 0.42, 0.34, 2, 0.05).rotateZ(0.16), 0, 0.2, 0, '#a8643c', 'wood'); e(new RoundedBoxGeometry(0.34, 0.28, 0.03, 2, 0.012).rotateZ(0.16), -0.05, 0.21, 0.17, '#9fd0c6'); for (const y of [0.13, 0.27]) e(new THREE.CylinderGeometry(0.028, 0.028, 0.04, 10).rotateX(Math.PI / 2), 0.2, y + 0.03, 0.18, '#f4ecd6'); for (const s of [-1, 1]) e(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 5).translate(0, 0.17, 0).rotateZ(s * 0.5 + 0.16), -0.04, 0.4, 0, INK); },
  // yay
  (e) => { for (let i = 0; i < 6; i++) e(new THREE.TorusGeometry(0.1, 0.018, 5, 14).rotateX(Math.PI / 2 + 0.16), i * 0.012, 0.05 + i * 0.075, 0, '#b9bfd0', 'metal'); },
  // buruşuk kasa
  (e, r) => { e(new RoundedBoxGeometry(0.5, 0.34, 0.4, 1, 0.03).rotateY(r() * 2).rotateZ(0.2), 0, 0.13, 0, '#b98a52', 'wood'); },
  // saç levha
  (e, r) => { e(new RoundedBoxGeometry(0.7, 0.03, 0.42, 1, 0.012).rotateZ(0.6 + r() * 0.4), 0, 0.2, 0, ['#c8553d', '#5f9f8f', '#d9b24c'][Math.floor(r() * 3)], 'corrugated'); },
];
function heap(B, sink, it) {
  const { b } = it;
  const y1 = b.max[1];
  const lvl = Math.round(y1 / 0.4);
  const part = { ...it, bare: true, b: { ...b, min: [b.min[0], y1 - 0.4, b.min[2]] }, h: 0.4, spec: { ...it.spec, tex: 'dirt', color: lvl % 2 ? '#b08a5c' : '#9c7a54', scale: undefined } };
  turf({ soft: B.soft.bind(B), color: () => new THREE.Color(part.spec.color), grass: [] }, sink, part);
  const r = rng(lvl * 97 + 13);
  const [X, Z] = [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2];
  const H = it.w / 2;
  const n = Math.max(3, Math.round(it.w * 1.7));
  let last = -1;
  for (let i = 0; i < n; i++) {
    // Basamağın dip köşesine yakın dizilir: yürünen kenar boş kalsın
    const s = ((i + 0.15 + r() * 0.7) / n) * 4;
    const side = Math.floor(s) % 4;
    const u = ((s % 1) * 2 - 1) * (H - 0.35);
    const v = H - 0.02;
    const [x, z] = [[u, -v], [v, u], [-u, v], [-v, -u]][side];
    let k = Math.floor(r() * SCRAP.length);
    if (k === last) k = (k + 1) % SCRAP.length;
    last = k;
    const yaw = r() * 6.283;
    const scale = 1 + r() * 0.4;
    const [c, q] = [Math.cos(yaw) * scale, Math.sin(yaw) * scale];
    SCRAP[k]((g, gx, gy, gz, col, tex = 'plain') => add(B, sink, part, g.scale(scale, scale, scale).rotateY(yaw), [X + x + gx * c + gz * q, y1 - 0.38 + gy * scale, Z + z - gx * q + gz * c], col, tex), r);
  }
  return true;
}

/** Atölye tezgâhı: kalın tabla, ayaklar, alt raf, mengene ve alet çantası */
function bench(B, sink, it) {
  const { b, w, h, d } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const e = (g, x, y, z, col, tex = 'wood') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z], col, tex);
  for (let i = 0; i < 4; i++) e(new RoundedBoxGeometry(w, 0.1, d / 4 - 0.012, 1, 0.02), 0, h - 0.05, -d / 2 + (d / 4) * (i + 0.5), i % 2 ? '#a8764a' : '#b98656');
  for (const x of [-1, 1]) for (const z of [-1, 1]) e(new RoundedBoxGeometry(0.13, h - 0.1, 0.13, 1, 0.03), x * (w / 2 - 0.12), (h - 0.1) / 2, z * (d / 2 - 0.1), '#7a5236');
  e(new RoundedBoxGeometry(w - 0.16, 0.06, d - 0.12, 1, 0.02), 0, 0.22, 0, '#8d6341');
  for (const z of [-1, 1]) e(new RoundedBoxGeometry(w - 0.1, 0.12, 0.05, 1, 0.02), 0, h - 0.18, z * (d / 2 - 0.1), '#7a5236');
  e(new RoundedBoxGeometry(0.5, 0.24, 0.26, 2, 0.04), -w * 0.26, 0.37, 0, '#c8553d', 'metal');
  e(new THREE.TorusGeometry(0.09, 0.018, 6, 12, Math.PI), -w * 0.26, 0.49, 0, '#4b4664', 'metal');
  e(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 14), w * 0.2, 0.4, 0.06, '#3f86a8', 'metal');
  e(new RoundedBoxGeometry(0.2, 0.16, 0.24, 1, 0.03), w * 0.36, h + 0.07, 0, '#5d7a94', 'metal');
  e(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6).rotateX(Math.PI / 2), w * 0.36, h + 0.08, 0.2, '#b9bfd0', 'metal');
  e(new THREE.CylinderGeometry(0.02, 0.026, 0.36, 7).rotateZ(Math.PI / 2).rotateY(0.5), -w * 0.12, h + 0.025, 0.05, '#c98f56');
  e(new RoundedBoxGeometry(0.08, 0.07, 0.17, 1, 0.02).rotateY(0.5), -w * 0.12 - 0.15, h + 0.035, 0.13, '#8f94a4', 'metal');
}

/** Fıçı: göbekli tahtalar, demir çemberler; ağzı açık ya da kapaklı */
function cask(B, sink, it, open = false) {
  const { b, w, h, d } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const R = Math.min(w, d) / 2;
  const belly = (t) => R * (0.82 + 0.18 * Math.sin(t * Math.PI));
  const n = 12;
  const g = [];
  // Her tahta ayrı bir yüz: aralarında mürekkep çizgisi
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * 6.283;
    const a1 = ((i + 1) / n) * 6.283;
    for (let k = 0; k < 6; k++) {
      const p = (a, t) => [Math.cos(a) * belly(t), t * h, Math.sin(a) * belly(t)];
      const [q0, q1, q2, q3] = [p(a0, k / 6), p(a1, k / 6), p(a1, (k + 1) / 6), p(a0, (k + 1) / 6)];
      g.push([q0, q2, q1], [q0, q3, q2]);
      line(B, sink, it, q0.map((v, j) => v + c[j]), q3.map((v, j) => v + c[j]), 0.008);
    }
  }
  add(B, sink, it, tris(g), c, '#a87346', 'wood');
  for (const t of [0.14, 0.4, 0.66, 0.9]) add(B, sink, it, new THREE.CylinderGeometry(belly(t + 0.03) + 0.014, belly(t - 0.03) + 0.014, h * 0.07, 20, 1, true), [c[0], c[1] + h * t, c[2]], '#5d5a6b', 'metal');
  add(B, sink, it, new THREE.CylinderGeometry(R * 0.8, R * 0.8, 0.02, 18), [c[0], c[1] + h * (open ? 0.86 : 0.95), c[2]], open ? '#3a2a28' : '#8d6341', open ? 'plain' : 'wood');
  add(B, sink, it, new THREE.TorusGeometry(R * 0.81, 0.03, 6, 20).rotateX(Math.PI / 2), [c[0], c[1] + h, c[2]], '#8d6341', 'wood');
}

/** Sehpaya dayalı yay */
function rackBow(B, sink, it) {
  const { b, h } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const f = c[2] < 0 ? -1 : 1;
  const H = h * 0.94;
  const p = (t) => [c[0] + 0.2 * Math.sin(t * Math.PI) - 0.04, c[1] + 0.02 + t * H, c[2] - f * (0.6 - 0.24 * t)]; // sehpanın sahaya bakan yüzünde
  const col = ['#8a4f2c', '#a0622f', '#6d3f2a'][Math.abs(Math.round(c[0] * 10)) % 3];
  for (let i = 0; i < 10; i++) line(B, sink, it, p(i / 10), p((i + 1) / 10), 0.018 + 0.014 * Math.sin(((i + 0.5) / 10) * Math.PI), col);
  line(B, sink, it, p(0), p(1), 0.005, '#f4ecd6');
  line(B, sink, it, p(0.44), p(0.56), 0.036, '#c8473b');
}

/** Kamp ateşinin odunları: birbirine çatılmış kütükler, altında kor (alevi Motion.js çıkarır) */
function logs(B, sink, it) {
  const { b } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + 0.3;
    const g = new THREE.CylinderGeometry(0.055, 0.075, 0.82, 8).translate(0, 0.3, 0).rotateZ(0.78).rotateY(a);
    add(B, sink, it, g, [c[0] + Math.cos(a) * 0.4, c[1] + 0.02, c[2] - Math.sin(a) * 0.4], i % 2 ? '#6b4630' : '#83583b', 'wood');
  }
  const glow = { ...it, spec: { ...it.spec, tex: 'plain', emit: it.spec.emit ?? 1, light: 0 } };
  for (let i = 0; i < 7; i++) { const a = i * 2.4; const g = lump(0.075, 0.055, 0.07, 0.2, 7); B.soft(sink, { ...glow, w: 0.15, h: 0.11, d: 0.14 }, g, 1, [c[0] + Math.cos(a) * 0.05 * i * 0.55, c[1] + 0.06, c[2] + Math.sin(a) * 0.05 * i * 0.55]); }
}

/** Değirmen kulesinin kiremitli, çan eğrili külahı */
function spire(B, sink, it) {
  const { b, w } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const R = (w / 2 + 0.22) * Math.SQRT2;
  const pts = [[R, 0.0], [R * 0.78, 0.38], [R * 0.56, 0.92], [R * 0.36, 1.6], [R * 0.16, 2.35], [0.02, 2.95]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 4).rotateY(Math.PI / 4).toNonIndexed();
  g.computeVertexNormals();
  add(B, sink, it, g, c, '#' + B.color(it).getHexString(), 'shingle');
  add(B, sink, it, new RoundedBoxGeometry(w + 0.46, 0.14, w + 0.46, 2, 0.05), [c[0], c[1] - 0.04, c[2]], '#6b4630', 'wood');
  add(B, sink, it, lump(0.15, 0.15, 0.15, 0.05, 12), [c[0], c[1] + 3.02, c[2]], '#e8b64c', 'plain');
  add(B, sink, it, new THREE.CylinderGeometry(0.025, 0.035, 0.7, 8), [c[0], c[1] + 3.4, c[2]], INK, 'plain');
  for (const k of [0, 1]) line(B, sink, it, [c[0] - (k ? 0 : 0.4), c[1] + 3.5, c[2] - (k ? 0.4 : 0)], [c[0] + (k ? 0 : 0.4), c[1] + 3.5, c[2] + (k ? 0.4 : 0)], 0.018);
  // Köşe sırtlarında mürekkep
  for (let q = 0; q < 4; q++) { const a = Math.PI / 4 + (q * Math.PI) / 2; for (let i = 1; i < pts.length; i++) line(B, sink, it, [c[0] + Math.cos(a) * pts[i - 1].x, c[1] + pts[i - 1].y, c[2] + Math.sin(a) * pts[i - 1].x], [c[0] + Math.cos(a) * pts[i].x, c[1] + pts[i].y, c[2] + Math.sin(a) * pts[i].x], 0.018); }
}

// ---------------- Havuz başı ----------------
const mid = ({ b }) => [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
const CREAM = '#fff4de';

/** Şemsiye: sekiz dilimli, kenarı dilli, ucu toplu; altında ağırlık */
function parasol(B, sink, it) {
  const c = mid(it);
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z], col, tex);
  e(new THREE.CylinderGeometry(0.045, 0.045, 3.02, 8), 0, 1.51, 0, '#f3ead6');
  e(new THREE.CylinderGeometry(0.2, 0.3, 0.16, 16), 0, 0.08, 0, '#b9b4c6', 'stone');
  e(new THREE.SphereGeometry(0.075, 10, 8), 0, 3.12, 0, '#f2b63c');
  const turn = Math.abs(c[0] * 1.7 + c[2]) % 0.7;
  const p = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
  const L = [[], []];
  const S = 8;
  for (let i = 0; i < S; i++) {
    const out = L[i % 2];
    const a0 = turn + (i / S) * Math.PI * 2;
    const da = (Math.PI * 2) / S;
    const m = 5;
    for (let k = 0; k < m; k++) {
      const u = a0 + (da * k) / m;
      const v = a0 + (da * (k + 1)) / m;
      // Dilim ortada hafif sarkar: çubuklar arasında gergin bez
      const sag = (q) => 1 - Math.sin(((q - a0) / da) * Math.PI) * 0.045;
      both(out, p(u, 0.02, 3.06), p(u, 0.02, 3.06), p(v, 0.8 * sag(v), 2.88), p(u, 0.8 * sag(u), 2.88));
      both(out, p(u, 0.8 * sag(u), 2.88), p(v, 0.8 * sag(v), 2.88), p(v, 1.46 * sag(v), 2.58), p(u, 1.46 * sag(u), 2.58));
      const dip = (q) => 2.58 - 0.05 - Math.sin(((q - a0) / da) * Math.PI) * 0.13;
      both(out, p(u, 1.46 * sag(u), 2.58), p(v, 1.46 * sag(v), 2.58), p(v, 1.47 * sag(v), dip(v)), p(u, 1.47 * sag(u), dip(u)));
      const P = [p(u, 1.475 * sag(u), dip(u)), p(v, 1.475 * sag(v), dip(v))].map((q) => q.map((w, n) => w + c[n]));
      line(B, sink, it, P[0], P[1], 0.011);
    }
    const q = [p(a0, 0.05, 3.065), p(a0, 0.8, 2.888), p(a0, 1.465, 2.585)].map((r) => r.map((w, n) => w + c[n]));
    line(B, sink, it, q[0], q[1], 0.009);
    line(B, sink, it, q[1], q[2], 0.009);
  }
  e(tris(L[0]), 0, 0, 0, '#ff7aa8', 'fabric');
  e(tris(L[1]), 0, 0, 0, CREAM, 'fabric');
}

/** Şezlong: beyaz boru iskelet, boğumlu minder, yatık sırt, yastık ve çizgili havlu (başı -x'te) */
function sunbed(B, sink, it) {
  const c = mid(it);
  const col = '#' + B.color(it).getHexString();
  const e = (g, x, y, z, k, tex = 'plain') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z], k, tex);
  for (const s of [-1, 1]) {
    e(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8).rotateZ(Math.PI / 2), 0.2, 0.31, s * 0.35, CREAM);
    for (const x of [-0.45, 0.78]) e(new THREE.CylinderGeometry(0.026, 0.026, 0.34, 8).rotateZ(x < 0 ? -0.2 : 0.2), x, 0.16, s * 0.35, CREAM);
    e(new THREE.CylinderGeometry(0.026, 0.026, 0.74, 8).rotateZ(0.62), -0.71, 0.58, s * 0.35, CREAM);
  }
  for (let i = 0; i < 4; i++) e(new RoundedBoxGeometry(0.36, 0.14, 0.76, 3, 0.06), -0.34 + i * 0.36, 0.39, 0, col, 'fabric');
  for (let i = 0; i < 2; i++) e(new RoundedBoxGeometry(0.34, 0.13, 0.76, 3, 0.06).rotateZ(-0.95), -0.61 - i * 0.19, 0.53 + i * 0.27, 0, col, 'fabric');
  e(new RoundedBoxGeometry(0.2, 0.1, 0.5, 3, 0.05).rotateZ(-0.95), -0.71, 0.86, 0, CREAM, 'fabric');
  // Havlu: ayak ucuna atılmış, iki yandan sarkıyor
  for (let i = 0; i < 5; i++) {
    const k = i % 2 ? CREAM : '#38b6c9';
    e(new RoundedBoxGeometry(0.115, 0.03, 0.82, 1, 0.012), 0.2 + i * 0.11, 0.475, 0, k, 'fabric');
    for (const s of [-1, 1]) e(new RoundedBoxGeometry(0.115, 0.2 + (i % 2) * 0.03, 0.025, 1, 0.01), 0.2 + i * 0.11, 0.38, s * 0.405, k, 'fabric');
  }
}

/** Çizgili tente: kutunun üstünü örter, dört kenarından dilli saçak sarkar */
function awning(B, sink, it, col) {
  const { b } = it;
  const e = 0.05;
  const [x0, x1, z0, z1] = [b.min[0] - e, b.max[0] + e, b.min[2] - e, b.max[2] + e];
  const [y0, y1] = [b.min[1] + 0.01, b.max[1] + 0.012];
  const L = [[], []];
  const nx = Math.round((x1 - x0) / 0.34) | 1;
  const nz = Math.round((z1 - z0) / 0.34) | 1;
  const flap = (list, P, Q, tone) => { // P→Q saçak parçası: düz şerit + yarım daire dil
    const at = (t, y) => [P[0] + (Q[0] - P[0]) * t, y, P[1] + (Q[1] - P[1]) * t];
    both(list, at(0, y1), at(1, y1), at(1, y0), at(0, y0));
    let prev = at(0, y0);
    for (let k = 1; k <= 6; k++) {
      const q = at(k / 6, y0 - Math.sin((k / 6) * Math.PI) * 0.16);
      if (k < 6) list.push([at(0, y0), prev, q], [at(0, y0), q, prev]);
      line(B, sink, it, prev, q, 0.01);
      prev = q;
    }
    list.push([at(0, y0), prev, at(5 / 6, y0 - 0.08)], [at(0, y0), at(5 / 6, y0 - 0.08), prev]);
  };
  for (let i = 0; i < nx; i++) {
    const u = x0 + ((x1 - x0) * i) / nx;
    const v = x0 + ((x1 - x0) * (i + 1)) / nx;
    both(L[i % 2], [u, y1, z0], [v, y1, z0], [v, y1, z1], [u, y1, z1]);
    for (const z of [z0, z1]) flap(L[i % 2], [u, z], [v, z]);
  }
  for (let i = 0; i < nz; i++) for (const x of [x0, x1]) flap(L[i % 2], [x, z0 + ((z1 - z0) * i) / nz], [x, z0 + ((z1 - z0) * (i + 1)) / nz]);
  both(L[0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  for (const [p, q] of [[[x0, z0], [x1, z0]], [[x0, z1], [x1, z1]], [[x0, z0], [x0, z1]], [[x1, z0], [x1, z1]]]) line(B, sink, it, [p[0], y1, p[1]], [q[0], y1, q[1]], 0.013);
  add(B, sink, it, tris(L[0]), [0, 0, 0], col, 'fabric');
  add(B, sink, it, tris(L[1]), [0, 0, 0], CREAM, 'fabric');
}

/** Külahta dondurma: taban noktası at, boyu 1 birim */
function cone(B, sink, it, at, k, tones, tilt = 0) {
  const e = (g, x, y, col, tex = 'plain') => add(B, sink, it, g.translate(x, y, 0).scale(k, k, k).rotateZ(tilt), at, col, tex);
  e(new THREE.ConeGeometry(0.21, 0.56, 14).rotateX(Math.PI), 0, 0.28, '#d99a52', 'fabric');
  e(new THREE.TorusGeometry(0.2, 0.035, 6, 16).rotateX(Math.PI / 2), 0, 0.55, '#c27f3c');
  e(new THREE.SphereGeometry(0.22, 14, 10), 0, 0.68, tones[0]);
  e(new THREE.SphereGeometry(0.18, 14, 10), 0.03, 0.9, tones[1]);
  e(new THREE.SphereGeometry(0.055, 8, 6), 0.05, 1.1, '#d8344a');
}

/** Dondurma büfesi: iki yüzünde servis penceresi, tezgâhta külahlar, tepesinde dev dondurma */
function kiosk(B, sink, it) {
  const { w, h, d } = it;
  const c = mid(it);
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z], col, tex);
  e(new RoundedBoxGeometry(w - 0.06, h, d - 0.06, 3, 0.09), 0, h / 2, 0, '#ffd75e', 'plaster');
  e(new RoundedBoxGeometry(w, 0.2, d, 2, 0.05), 0, 0.1, 0, '#8d6bb8');
  for (const f of [-1, 1]) {
    const z = f * (d / 2);
    // Alt yüzde dikey lambri
    for (let i = 0; i < 9; i++) e(new RoundedBoxGeometry(0.31, 0.72, 0.05, 1, 0.018), -1.28 + i * 0.32, 0.6, z, i % 2 ? CREAM : '#ff8fb3');
    e(new RoundedBoxGeometry(2.3, 0.86, 0.04, 2, 0.02), 0, 1.6, z - f * 0.01, '#3a2c4a');
    for (const s of [-1, 1]) e(new RoundedBoxGeometry(0.1, 0.98, 0.09, 2, 0.03), s * 1.17, 1.6, z, CREAM);
    e(new RoundedBoxGeometry(2.44, 0.1, 0.09, 2, 0.03), 0, 2.06, z, CREAM);
    e(new RoundedBoxGeometry(2.7, 0.09, 0.34, 2, 0.04), 0, 1.13, z + f * 0.1, '#c98b52', 'wood');
    // İçeride raflar ve kavanozlar
    e(new RoundedBoxGeometry(2.1, 0.04, 0.03, 1, 0.01), 0, 1.74, z + f * 0.012, '#8a6248');
    for (let i = 0; i < 6; i++) e(new RoundedBoxGeometry(0.15, 0.19, 0.03, 2, 0.014), -0.86 + i * 0.35, 1.86, z + f * 0.014, ['#ff7aa8', '#7fd6c2', '#ffcf4a', '#b48be0'][i % 4]);
    for (let i = 0; i < 3; i++) cone(B, sink, it, [c[0] + (-0.55 + i * 0.36) * f, c[1] + 1.17, c[2] + z + f * 0.12], 0.4, [['#ff9cc0', '#fff1d8'], ['#9fe0cf', '#ffd968'], ['#8a5a3c', '#ff9cc0']][i]);
    e(new RoundedBoxGeometry(0.36, 0.26, 0.2, 2, 0.05), 0.75 * f, 1.3, z + f * 0.1, '#6fcfc0');
  }
  cone(B, sink, it, [c[0], c[1] + h + 0.22, c[2]], 1.15, ['#ff8fb3', '#fff1d8'], 0.12);
}

/** Dondurma dolabı: yuvarlak köşeli, cam kapaklı */
function freezer(B, sink, it) {
  const { w, h, d } = it;
  const c = mid(it);
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z], col, tex);
  e(new RoundedBoxGeometry(w, h - 0.08, d, 3, 0.11), 0, h / 2 + 0.04, 0, '#8fdccb');
  e(new RoundedBoxGeometry(w - 0.12, 0.12, d - 0.08, 2, 0.03), 0, 0.06, 0, '#4b4664');
  for (const f of [-1, 1]) {
    for (const s of [-1, 1]) {
      e(new RoundedBoxGeometry(w / 2 - 0.12, h * 0.62, 0.05, 2, 0.022), (s * w) / 4, h * 0.54, f * (d / 2), CREAM);
      e(new RoundedBoxGeometry(w / 2 - 0.26, h * 0.54, 0.05, 2, 0.022), (s * w) / 4, h * 0.54, f * (d / 2 + 0.008), '#3f6f8f');
      e(new RoundedBoxGeometry(0.035, 0.4, 0.06, 2, 0.016), s * 0.09, h * 0.54, f * (d / 2 + 0.045), '#c9cede');
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) e(new RoundedBoxGeometry(0.1, 0.2, 0.03, 2, 0.014), (s * w) / 4 - 0.16 + i * 0.16, h * 0.36 + j * 0.34, f * (d / 2 + 0.03), ['#ff7aa8', '#ffcf4a', '#7fd6c2', '#b48be0', '#ff9a52'][(i + j * 2 + (s > 0 ? 1 : 0)) % 5]);
    }
    e(new RoundedBoxGeometry(w * 0.66, 0.2, 0.05, 2, 0.022), 0, h - 0.18, f * (d / 2), '#ff7aa8');
  }
}

/** Üst üste atılmış can simitleri */
function rings(B, sink, it) {
  const { w, h } = it;
  const c = mid(it);
  const tone = [['#ff7a6b', CREAM], ['#4fbfd6', CREAM], ['#ffcf4a', '#ff9a52'], ['#ff8fb3', CREAM]];
  const t = h / 8;
  for (let i = 0; i < 4; i++) {
    const R = w / 2 - t + 0.02;
    const [dx, dz] = [[0, 0], [0.04, -0.03], [-0.04, 0.02], [0.03, 0.04]][i];
    for (let k = 0; k < 8; k++) add(B, sink, it, new THREE.TorusGeometry(R, t, 9, 5, Math.PI / 4).rotateX(Math.PI / 2).rotateY(k * (Math.PI / 4) + i * 0.3), [c[0] + dx, c[1] + t + i * t * 2, c[2] + dz], tone[i][k % 2]);
  }
  add(B, sink, it, new THREE.CylinderGeometry(w / 2 - t * 2.1, w / 2 - t * 2.1, h * 0.9, 14), [c[0], c[1] + h * 0.45, c[2]], '#5a4a70');
}

/** Deniz topu: renkli dilimler */
function beachBall(B, sink, it) {
  const r = it.w / 2 + 0.02;
  const c = mid(it);
  const tone = ['#ff6f61', CREAM, '#ffcf4a', CREAM, '#4fbfd6', CREAM];
  for (let i = 0; i < 6; i++) add(B, sink, it, new THREE.SphereGeometry(r, 4, 14, (i * Math.PI) / 3, Math.PI / 3).rotateZ(0.5).rotateY(0.6), [c[0], c[1] + r, c[2]], tone[i]);
  for (const s of [-1, 1]) add(B, sink, it, new THREE.SphereGeometry(r * 0.2, 10, 6).scale(1, 0.4, 1).translate(0, s * r * 0.95, 0).rotateZ(0.5).rotateY(0.6), [c[0], c[1] + r, c[2]], CREAM);
}

/** Bar tezgâhının üstü: kalın, kenarı yuvarlak ahşap */
function slab(B, sink, it) {
  const { w, h, d } = it;
  const c = mid(it);
  add(B, sink, it, new RoundedBoxGeometry(w, h + 0.03, d, 3, 0.05), [c[0], c[1] + h / 2, c[2]], '#d8a468', 'wood');
}

// ---------------- Ofis ----------------
const POP = ['#3fa7a0', '#f2a03b', '#e0604f', '#6d8fd6'];

/** Ofis sandalyesi: beş kollu tekerlekli ayak, yumuşak oturak, file sırtlık, kolçaklar */
function deskChair(B, sink, it) {
  const c = mid(it);
  const back = B.items.find((q) => q.spec.name === 'chair' && Math.abs(q.h - 0.65) < 0.01 && Math.abs((q.b.min[0] + q.b.max[0]) / 2 - c[0]) < 0.05 && Math.abs((q.b.min[2] + q.b.max[2]) / 2 - c[2]) < 0.4);
  const f = back && (back.b.min[2] + back.b.max[2]) / 2 < c[2] ? -1 : 1; // sırtlığın yönü
  const y0 = c[1] - 0.42;
  const k = Math.abs(Math.round(c[0] * 3.1 + c[2] * 1.7));
  const col = POP[k % 4];
  const yaw = (((k * 7) % 5) - 2) * 0.09;
  const e = (g, x, y, z, color, tex = 'plain') => add(B, sink, it, g.translate(x, 0, z * f).rotateY(yaw), [c[0], y0 + y, c[2]], color, tex);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    e(new THREE.BoxGeometry(0.28, 0.035, 0.05).rotateZ(-0.12).rotateY(-a), Math.cos(a) * 0.14, 0.085, Math.sin(a) * 0.14 * f, '#4b4664');
    e(new THREE.SphereGeometry(0.036, 6, 4), Math.cos(a) * 0.27, 0.036, Math.sin(a) * 0.27 * f, '#2b2733');
  }
  e(new THREE.CylinderGeometry(0.028, 0.04, 0.32, 8), 0, 0.25, 0, '#b9bfcc', 'metal');
  e(new RoundedBoxGeometry(0.54, 0.11, 0.52, 2, 0.05), 0, 0.46, 0, col, 'fabric');
  e(new THREE.BoxGeometry(0.3, 0.04, 0.3), 0, 0.395, 0, '#3a3548');
  e(new THREE.BoxGeometry(0.05, 0.34, 0.04).rotateX(f * 0.12), 0, 0.6, 0.27, '#3a3548');
  e(new RoundedBoxGeometry(0.5, 0.5, 0.07, 2, 0.032).rotateX(f * 0.12), 0, 0.88, 0.3, '#4b4664', 'fabric');
  e(new RoundedBoxGeometry(0.4, 0.14, 0.05, 1, 0.022).rotateX(f * 0.12), 0, 0.7, 0.26, col, 'fabric');
  for (const s of [-1, 1]) {
    e(new THREE.BoxGeometry(0.03, 0.2, 0.05), s * 0.28, 0.56, 0.05, '#3a3548');
    e(new RoundedBoxGeometry(0.06, 0.035, 0.28, 1, 0.016), s * 0.28, 0.67, 0.02, '#4b4664');
  }
}

/** Puf: yuvarlak, ortası düğmeli minder */
function pouf(B, sink, it) {
  const c = mid(it);
  const r = Math.min(it.w, it.d) / 2 + 0.03;
  const col = POP[Math.abs(Math.round(c[0] * 1.3 + c[2])) % 4];
  add(B, sink, it, new THREE.CylinderGeometry(r * 0.9, r * 0.82, it.h * 0.3, 16), [c[0], c[1] + it.h * 0.15, c[2]], '#5a4a3f', 'wood');
  add(B, sink, it, lump(r, it.h * 0.38, r, 0.16, 16), [c[0], c[1] + it.h * 0.63, c[2]], col, 'fabric');
  add(B, sink, it, new THREE.TorusGeometry(r * 0.99, 0.014, 5, 20).rotateX(Math.PI / 2), [c[0], c[1] + it.h * 0.63, c[2]], CREAM);
  add(B, sink, it, new THREE.SphereGeometry(0.03, 8, 6), [c[0], c[1] + it.h * 1.0, c[2]], CREAM);
}

/** Bar taburesi: yuvarlak minder, krom ayak, ayak halkası */
function stool(B, sink, it) {
  const c = mid(it);
  const e = (g, y, col, tex = 'plain') => add(B, sink, it, g, [c[0], y, c[2]], col, tex);
  e(new THREE.CylinderGeometry(0.2, 0.18, 0.1, 18), c[1] + 0.02, '#e0604f', 'fabric');
  e(new THREE.CylinderGeometry(0.205, 0.205, 0.025, 18), c[1] - 0.02, '#c9cede', 'metal');
  e(new THREE.CylinderGeometry(0.028, 0.034, c[1] - 0.05, 8), c[1] / 2, '#c9cede', 'metal');
  e(new THREE.TorusGeometry(0.15, 0.015, 6, 18).rotateX(Math.PI / 2), 0.26, '#c9cede', 'metal');
  e(new THREE.CylinderGeometry(0.06, 0.2, 0.05, 18), 0.025, '#c9cede', 'metal');
}

/** Kapaklı dolap: gövde + yan yana kapaklar, kulplar; faces: hangi uzun yüzler */
function cupboard(B, sink, it, { body, door, knob = '#c9cede', step = 0.62, drawer = false, faces = [-1, 1], tex = 'plain' }) {
  const { h } = it;
  const c = mid(it);
  const long = it.w >= it.d ? 0 : 2;
  const L = long ? it.d : it.w;
  const D = long ? it.w : it.d;
  const turn = (g) => (long ? g.rotateY(Math.PI / 2) : g);
  const e = (g, x, y, z, col, t = 'plain') => add(B, sink, it, turn(g.translate(x, y, z)), c, col, t);
  e(new RoundedBoxGeometry(L, h, D, 1, 0.02), 0, h / 2, 0, body, tex);
  const foot = c[1] < 0.2 || Math.abs((c[1] % 5) - 0) < 0.05 ? 0.09 : 0.03;
  const n = Math.max(2, Math.round(L / step));
  const s = L / n;
  for (const f of faces) for (let i = 0; i < n; i++) {
    const x = -L / 2 + (i + 0.5) * s;
    const z = f * (D / 2 + 0.008);
    const top = drawer ? 0.2 : 0;
    const H = h - foot - 0.04 - (top ? top + 0.02 : 0);
    e(new RoundedBoxGeometry(s - 0.035, H, 0.03, 2, 0.013), x, foot + H / 2, z, door, tex);
    e(new RoundedBoxGeometry(s - 0.17, H - 0.14, 0.03, 1, 0.012), x, foot + H / 2, z + f * 0.006, body, tex);
    e(new RoundedBoxGeometry(0.022, 0.16, 0.03, 1, 0.01), x + (i % 2 ? -1 : 1) * (s / 2 - 0.075), foot + (h > 1.2 || !drawer ? H * 0.5 : H - 0.16), z + f * 0.03, knob, 'metal');
    if (top) {
      e(new RoundedBoxGeometry(s - 0.035, top - 0.02, 0.03, 2, 0.013), x, h - 0.03 - top / 2, z, door, tex);
      e(new RoundedBoxGeometry(0.18, 0.022, 0.03, 1, 0.01), x, h - 0.03 - top / 2, z + f * 0.03, knob, 'metal');
    }
  }
}

/** Buzdolabı: yuvarlak köşeli iki kapak, uzun kulplar, mıknatıslı notlar */
function fridge(B, sink, it) {
  const { w, h, d } = it;
  const c = mid(it);
  const f = c[2] < 0 ? 1 : -1;
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z * f], col, tex);
  e(new RoundedBoxGeometry(w - 0.02, h - 0.05, d - 0.06, 3, 0.07), 0, h / 2 + 0.02, -0.02, '#7fc4bd');
  e(new RoundedBoxGeometry(w - 0.04, 0.6, 0.09, 3, 0.04), 0, h - 0.35, d / 2 - 0.03, '#93d6cd');
  e(new RoundedBoxGeometry(w - 0.04, h - 0.78, 0.09, 3, 0.04), 0, (h - 0.78) / 2 + 0.09, d / 2 - 0.03, '#93d6cd');
  e(new RoundedBoxGeometry(0.035, 0.3, 0.05, 2, 0.016), -w / 2 + 0.12, h - 0.38, d / 2 + 0.04, '#e9edf2', 'metal');
  e(new RoundedBoxGeometry(0.035, 0.46, 0.05, 2, 0.016), -w / 2 + 0.12, h - 0.98, d / 2 + 0.04, '#e9edf2', 'metal');
  for (const [x, y, k, r] of [[0.12, 1.02, '#ffe07a', 0.1], [0.24, 0.86, '#ff9cc0', -0.14], [0.05, 0.8, CREAM, 0.05]]) {
    e(new THREE.BoxGeometry(0.13, 0.13, 0.008).rotateZ(r), x, y, d / 2 + 0.02, k);
    e(new THREE.SphereGeometry(0.016, 6, 5), x, y + 0.05, d / 2 + 0.027, '#e0604f');
  }
}

// ---------------- Uzay istasyonu ----------------
/** Köşesi yuvarlak kare levha: taban merkezi 0, yüksekliği h, köşe yarıçapı r */
function tile(w, d, h, r) {
  const s = new THREE.Shape();
  const [x, y] = [w / 2, d / 2];
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y).lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 7 }).rotateX(-Math.PI / 2);
}
const glowing = (B, sink, it, g, at, color) => B.soft(sink, { ...it, w: 0.6, h: 0.6, d: 0.6, spec: { name: 'special', tex: 'plain', color, emit: 1 } }, g, 1, at);

/** Mekik: tombul gövde, kokpit camı, geriye yatık kanatlar, kuyruk, motorlar, iniş ayakları (burnu sahanın ortasına bakar) */
function shuttle(B, sink, it) {
  const c = mid(it);
  const f = c[2] < 0 ? 1 : -1;
  const y0 = c[1] - 0.8;
  const team = f > 0 ? '#e2574c' : '#3f7fd6';
  const at = [c[0], y0, c[2]];
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g.translate(x, y, z).rotateY(f > 0 ? 0 : Math.PI), at, col, tex);
  const lit = (g, x, y, z, col) => glowing(B, sink, it, g.translate(x, y, z).rotateY(f > 0 ? 0 : Math.PI), at, col);
  const WHITE = '#eef0f8';
  const DK = '#4b4a6b';
  e(new RoundedBoxGeometry(5.9, 2.5, 8, 6, 0.95), 0, 2.12, 0, WHITE, 'panel');
  e(new RoundedBoxGeometry(5.2, 0.7, 7.2, 4, 0.3), 0, 1.02, 0, DK, 'metal'); // ısı kalkanı
  e(lump(2.06, 1.0, 1.55, 0.14, 20), 0, 1.92, 3.75, WHITE, 'panel'); // burun
  e(lump(0.62, 0.42, 0.5, 0.05, 14), 0, 1.72, 4.98, team);
  // Kokpit camı: üç dilim
  e(new RoundedBoxGeometry(3.3, 0.95, 0.6, 4, 0.24).rotateX(-0.62), 0, 2.92, 3.62, DK);
  for (const [x, w, r] of [[0, 1.12, 0], [-1.12, 0.92, -0.12], [1.12, 0.92, 0.12]]) e(new RoundedBoxGeometry(w, 0.7, 0.1, 3, 0.045).rotateY(r).rotateX(-0.62), x, 2.98 - Math.abs(r) * 0.2, 3.92 - Math.abs(r) * 0.6, '#86d8ec');
  e(new THREE.BoxGeometry(0.1, 0.55, 0.02).rotateZ(-0.5).rotateX(-0.62), 0.16, 3.0, 3.99, '#e6fbff');
  // Takım renginde iki kuşak
  for (const z of [0.1, -2.7]) e(new RoundedBoxGeometry(5.98, 2.58, z > 0 ? 0.55 : 0.26, 5, 0.12), 0, 2.12, z, team);
  for (const s of [-1, 1]) {
    // Lombozlar ve kapı
    for (const z of [2.1, 1.15]) {
      e(new THREE.TorusGeometry(0.29, 0.07, 8, 20).rotateY(Math.PI / 2), s * 2.95, 2.4, z, '#e8a04c', 'metal');
      e(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 20).rotateZ(Math.PI / 2), s * 2.95, 2.4, z, '#86d8ec');
    }
    e(new RoundedBoxGeometry(0.05, 1.5, 0.95, 2, 0.02), s * 2.95, 1.95, -1.05, '#cfd4ea', 'metal');
    e(new RoundedBoxGeometry(0.05, 0.3, 0.44, 2, 0.02), s * 2.98, 2.34, -1.05, '#86d8ec');
    e(new RoundedBoxGeometry(0.06, 0.06, 0.26, 1, 0.02), s * 2.99, 1.85, -0.76, DK);
    // Kanat: kökü geniş, ucu geriye çekik
    const sh = new THREE.Shape([[2.7, 1.0], [3.4, 0.86], [6.16, -1.05], [6.16, -2.55], [2.7, -2.9]].map(([x, z]) => new THREE.Vector2(x * s, z)));
    e(new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }).rotateX(Math.PI / 2), 0, 1.66, 0, WHITE, 'panel');
    const tip = new THREE.Shape([[3.9, 0.36], [4.5, -0.06], [4.5, -2.72], [3.9, -2.78]].map(([x, z]) => new THREE.Vector2(x * s, z)));
    e(new THREE.ExtrudeGeometry(tip, { depth: 0.32, bevelEnabled: false }).rotateX(Math.PI / 2), 0, 1.72, 0, team);
    const fin = new THREE.Shape([[-0.8, 0], [-2.65, 0], [-2.9, 0.75], [-2.2, 0.75]].map(([z, y]) => new THREE.Vector2(z, y)));
    e(new THREE.ExtrudeGeometry(fin, { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).rotateY(-Math.PI / 2), s * 6.0 + 0.1, 1.66, 0, team);
    lit(new THREE.SphereGeometry(0.09, 10, 8), s * 6.0, 2.46, -2.72, f > 0 ? '#ff7a6b' : '#7ac8ff');
    // Motor: çan lüle + kor
    e(new THREE.CylinderGeometry(0.52, 0.62, 0.7, 20).rotateX(Math.PI / 2), s * 1.6, 1.85, -4.1, DK, 'metal');
    e(new THREE.CylinderGeometry(0.72, 0.5, 0.5, 20, 1, true).rotateX(-Math.PI / 2), s * 1.6, 1.85, -4.5, '#8c90b4', 'metal');
    e(new THREE.TorusGeometry(0.72, 0.05, 8, 24), s * 1.6, 1.85, -4.74, '#e8a04c', 'metal');
    lit(new THREE.CircleGeometry(0.5, 20).rotateY(Math.PI), s * 1.6, 1.85, -4.46, '#ffb765');
    lit(new THREE.CircleGeometry(0.28, 18).rotateY(Math.PI), s * 1.6, 1.85, -4.48, '#fff1c2');
    // İniş ayakları
    for (const z of [-3, 3]) {
      e(new THREE.CylinderGeometry(0.09, 0.09, 0.85, 10).rotateZ(s * 0.18), s * 2.18, 0.46, z, '#c9cede', 'metal');
      e(new THREE.CylinderGeometry(0.32, 0.42, 0.13, 18), s * 2.24, 0.065, z, '#e8a04c', 'metal');
    }
  }
  // Kuyruk
  const tail = new THREE.Shape([[-2.0, 0], [-4.35, 0], [-4.75, 2.1], [-3.7, 2.1]].map(([z, y]) => new THREE.Vector2(z, y)));
  e(new THREE.ExtrudeGeometry(tail, { depth: 0.24, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }).rotateY(-Math.PI / 2), 0.12, 3.32, 0, WHITE, 'panel');
  const cap = new THREE.Shape([[-3.2, 1.42], [-4.66, 1.42], [-4.8, 2.16], [-3.68, 2.16]].map(([z, y]) => new THREE.Vector2(z, y)));
  e(new THREE.ExtrudeGeometry(cap, { depth: 0.38, bevelEnabled: false }).rotateY(-Math.PI / 2), 0.19, 3.32, 0, team);
}

/** Hologram: halkalı küçük gezegen ve uyduları; altında projektör tablası */
function hologram(B, sink, it) {
  const c = mid(it);
  const k = Math.min(it.w, it.h, it.d) / 1.5;
  const y = c[1] + it.h / 2 + 0.04;
  add(B, sink, it, new THREE.CylinderGeometry(0.62 * k, 0.74 * k, 0.1, 24), [c[0], c[1] + 0.05, c[2]], '#4b4a6b', 'metal');
  add(B, sink, it, new THREE.TorusGeometry(0.6 * k, 0.04, 8, 28).rotateX(Math.PI / 2), [c[0], c[1] + 0.11, c[2]], '#e8a04c', 'metal');
  const g = (q, dx, dy, dz, col) => glowing(B, sink, it, q, [c[0] + dx, y + dy, c[2] + dz], col);
  g(new THREE.CircleGeometry(0.52 * k, 24).rotateX(-Math.PI / 2), 0, c[1] + 0.12 - y, 0, '#8ffdf0');
  const r = 0.5 * k;
  g(new THREE.SphereGeometry(r, 24, 16), 0, 0, 0, '#37b9c4');
  for (const [lat, w] of [[0.62, 0.05], [0.2, 0.075], [-0.22, 0.05], [-0.66, 0.06]]) g(new THREE.TorusGeometry(r * Math.cos(lat) + 0.002, w * k * 0.7, 5, 28).rotateX(Math.PI / 2).rotateZ(0.3), -Math.sin(lat) * r * 0.3, Math.sin(lat) * r * 0.95, 0, lat > 0 ? '#7ff0e2' : '#58d6d2');
  g(new THREE.RingGeometry(r * 1.4, r * 1.75, 40).rotateX(-Math.PI / 2).rotateZ(0.42), 0, 0, 0, '#c4fff6');
  g(new THREE.RingGeometry(r * 1.4, r * 1.75, 40).rotateX(Math.PI / 2).rotateZ(0.42), 0, -0.004, 0, '#9ff5ea');
  g(new THREE.SphereGeometry(r * 0.2, 12, 8), r * 1.5, r * 1.15, r * 0.4, '#ffe08a');
  g(new THREE.SphereGeometry(r * 0.14, 10, 8), -r * 1.35, r * 1.0, -r * 0.8, '#ff9fc6');
}

/** Tankı saran yuvarlak bilezik */
function hoop(B, sink, it, col, lit = false) {
  const c = mid(it);
  const g = new THREE.TorusGeometry(it.w / 2 - 0.02, it.h * 0.42, 8, 30).rotateX(Math.PI / 2);
  const at = [c[0], c[1] + it.h / 2, c[2]];
  if (lit) glowing(B, sink, it, g, at, col);
  else add(B, sink, it, g, at, col, 'metal');
}

/** Reaktör çekirdeği: köşesi yuvarlak parlak sütun, üstünde kıvrılan enerji damarları */
function reactor(B, sink, it) {
  const c = mid(it);
  glowing(B, sink, it, tile(it.w, it.d, it.h, 0.95), c, '#4fd9cf');
  const r = it.w / 2 + 0.02;
  for (let q = 0; q < 4; q++) for (const [o, col, w] of [[0, '#d9fffa', 0.13], [1.9, '#8df5ea', 0.09]]) {
    const list = [];
    const P = [];
    for (let i = 0; i <= 26; i++) P.push([Math.sin(i * 0.62 + o + q * 1.3) * 0.62 + Math.sin(i * 1.7 + o) * 0.12, (i / 26) * it.h]);
    for (let i = 1; i <= 26; i++) both(list, [P[i - 1][0] - w, P[i - 1][1], r], [P[i - 1][0] + w, P[i - 1][1], r], [P[i][0] + w, P[i][1], r], [P[i][0] - w, P[i][1], r]);
    glowing(B, sink, it, tris(list).rotateY((q * Math.PI) / 2), c, col);
  }
}
function reactorRing(B, sink, it) {
  const c = mid(it);
  add(B, sink, it, tile(it.w + 0.1, it.d + 0.1, it.h, 1.3), c, '#4b4a6b', 'metal');
  glowing(B, sink, it, tile(it.w + 0.2, it.d + 0.2, it.h * 0.36, 1.35), [c[0], c[1] + it.h * 0.32, c[2]], '#b9fff6');
}

/** Enerji varili: boğumlu metal gövde, parlayan pencere */
function drum(B, sink, it) {
  const { w, h } = it;
  const c = mid(it);
  const r = w / 2;
  add(B, sink, it, new THREE.CylinderGeometry(r * 0.96, r * 0.96, h, 20), [c[0], c[1] + h / 2, c[2]], '#e8a04c', 'metal');
  for (const y of [0.05, 0.34, 0.68, 0.96]) add(B, sink, it, new THREE.TorusGeometry(r * 0.96, 0.045, 7, 24).rotateX(Math.PI / 2), [c[0], c[1] + h * y, c[2]], '#4b4a6b', 'metal');
  glowing(B, sink, it, new THREE.CylinderGeometry(r * 0.985, r * 0.985, h * 0.2, 20, 1, true), [c[0], c[1] + h * 0.51, c[2]], '#6ff0e0');
  add(B, sink, it, new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12), [c[0] + r * 0.4, c[1] + h + 0.02, c[2]], '#4b4a6b', 'metal');
}

/** Deney tüpündeki jöle yaratık */
function specimen(B, sink, it) {
  const c = mid(it);
  const f = c[2] < 0 ? 1 : -1;
  const k = Math.abs(Math.round(c[0] * 1.3 + c[2]));
  const col = ['#6ff0e0', '#ff9fc6', '#ffd76a', '#a9f08a'][k % 4];
  glowing(B, sink, it, lump(0.19, 0.21, 0.18, 0.06, 14), [c[0], c[1] + 0.2, c[2]], col);
  glowing(B, sink, it, new THREE.SphereGeometry(0.05, 8, 6), [c[0] + 0.08, c[1] + 0.46, c[2]], col);
  for (const z of [f, -f]) {
    for (const s of [-1, 1]) add(B, sink, it, new THREE.SphereGeometry(0.032, 8, 6), [c[0] + s * 0.07, c[1] + 0.25, c[2] + z * 0.165], INK);
    add(B, sink, it, new THREE.TorusGeometry(0.045, 0.011, 5, 10, Math.PI).rotateZ(Math.PI), [c[0], c[1] + 0.19, c[2] + z * 0.182], INK);
  }
  add(B, sink, it, new THREE.CylinderGeometry(0.29, 0.31, 0.06, 18), [c[0], c[1] - 0.03, c[2]], '#4b4a6b', 'metal');
  add(B, sink, it, new THREE.CylinderGeometry(0.2, 0.31, 0.1, 18), [c[0], c[1] + 0.88, c[2]], '#e8a04c', 'metal');
}

/** Ranza yatağı: çekmeceli kasa ya da üst raf; minder, yastık, katlı yorgan */
function berth(B, sink, it) {
  const { w, h, d } = it;
  const c = mid(it);
  const s = c[0] < 0 ? -1 : 1; // baş ucu dış duvarda
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z], col, tex);
  const col = Math.round(Math.abs(c[2])) % 2 ? '#ef8f5b' : '#4fa8c9';
  e(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.06, h * 0.4)), 0, h / 2, 0, '#7f8cc4', 'metal');
  if (h > 0.5) for (const z of [-1, 1]) for (const x of [-0.62, 0.62]) {
    e(new RoundedBoxGeometry(1.12, 0.42, 0.04, 2, 0.018), x, 0.33, z * (d / 2 + 0.004), '#a6b1e2', 'metal');
    e(new RoundedBoxGeometry(0.28, 0.04, 0.05, 1, 0.016), x, 0.42, z * (d / 2 + 0.03), '#e8a04c');
  }
  e(new RoundedBoxGeometry(w - 0.12, 0.14, d - 0.12, 3, 0.06), 0, h + 0.05, 0, CREAM, 'fabric');
  e(new RoundedBoxGeometry(0.4, 0.15, d - 0.42, 3, 0.07), s * (w / 2 - 0.34), h + 0.17, 0, '#ffffff', 'fabric');
  e(new RoundedBoxGeometry(w * 0.56, 0.11, d - 0.06, 3, 0.05), -s * w * 0.18, h + 0.115, 0, col, 'fabric');
  e(new RoundedBoxGeometry(0.24, 0.13, d - 0.05, 3, 0.06), s * w * 0.12, h + 0.125, 0, CREAM, 'fabric');
  for (const z of [-1, 1]) e(new RoundedBoxGeometry(w * 0.56, 0.22, 0.05, 2, 0.022), -s * w * 0.18, h + 0.02, z * (d / 2 + 0.005), col, 'fabric');
}

/** Robot kol: döner taban, iki eklem, kıskaç */
function robotArm(B, sink, it) {
  const c = mid(it);
  const s = Math.sign(c[0]) || 1;
  const e = (g, x, y, z, col, tex = 'metal') => add(B, sink, it, g, [c[0] + x * s, y, c[2] + z], col, tex);
  const W = '#eef0f8';
  const O = '#e8a04c';
  e(tile(1.2, 1.2, 0.5, 0.2), 0, 0, 0, '#4b4a6b');
  e(new THREE.CylinderGeometry(0.42, 0.52, 0.32, 22), 0, 0.64, 0, O);
  e(new THREE.SphereGeometry(0.27, 16, 12), 0, 0.95, 0, W);
  const seg = (a, b, r0, r1, col) => { const v = [b[0] - a[0], b[1] - a[1]]; const L = Math.hypot(...v); e(new THREE.CylinderGeometry(r1, r0, L, 14).rotateZ(-Math.atan2(v[0], v[1]) * s), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0, col); };
  seg([0, 0.95], [-0.12, 2.35], 0.16, 0.13, W);
  e(new THREE.CylinderGeometry(0.21, 0.21, 0.42, 18).rotateX(Math.PI / 2), -0.12, 2.42, 0, O);
  seg([-0.12, 2.42], [1.2, 2.5], 0.12, 0.09, W);
  e(new THREE.CylinderGeometry(0.15, 0.15, 0.32, 16).rotateX(Math.PI / 2), 1.24, 2.48, 0, O);
  seg([1.24, 2.48], [1.36, 2.14], 0.08, 0.08, '#4b4a6b');
  for (const k of [-1, 1]) {
    e(new RoundedBoxGeometry(0.06, 0.26, 0.09, 2, 0.02).rotateZ(k * 0.5), 1.37 + k * 0.11, 2.02, 0, O);
    e(new RoundedBoxGeometry(0.05, 0.2, 0.08, 2, 0.02).rotateZ(-k * 0.4), 1.37 + k * 0.13, 1.83, 0, '#4b4a6b');
  }
  e(new THREE.TorusGeometry(0.5, 0.022, 6, 16, Math.PI * 0.9).rotateZ(0.2), 0.25, 1.95, 0.16, '#d8564a', 'plain');
}

/** Kaptan koltuğu (sırtı dış duvara) */
function captain(B, sink, it) {
  const c = mid(it);
  const s = c[0] < -28 ? 1 : -1;
  const e = (g, x, y, z, col, tex = 'fabric') => add(B, sink, it, g, [c[0] + x * s, c[1] + y, c[2] + z], col, tex);
  const O = '#e07a4c';
  e(new THREE.CylinderGeometry(0.3, 0.42, 0.12, 22), 0, 0.06, 0, '#4b4a6b', 'metal');
  e(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 12), 0, 0.25, 0, '#c9cede', 'metal');
  e(new RoundedBoxGeometry(0.86, 0.2, 0.84, 3, 0.09), 0.03, 0.48, 0, O);
  e(new RoundedBoxGeometry(0.2, 0.95, 0.84, 3, 0.09).rotateZ(0.14 * s), -0.4, 0.95, 0, O);
  e(new RoundedBoxGeometry(0.2, 0.26, 0.5, 3, 0.09).rotateZ(0.14 * s), -0.44, 1.46, 0, CREAM);
  for (const z of [-1, 1]) {
    e(new RoundedBoxGeometry(0.62, 0.1, 0.15, 2, 0.045), 0.04, 0.76, z * 0.46, '#4b4a6b', 'metal');
    e(new RoundedBoxGeometry(0.08, 0.24, 0.1, 1, 0.02), 0.1, 0.62, z * 0.46, '#4b4a6b', 'metal');
    e(new THREE.SphereGeometry(0.04, 8, 6), 0.24, 0.82, z * 0.46, z > 0 ? '#e2574c' : '#6ff0e0', 'plain');
  }
}

// ---------------- Dev oda ----------------
/** Kurmalı oyuncak araba (burnu +x): yuvarlak kaporta, kabin, tombul tekerlekler, arkada kurma kolu */
function toyCar(B, sink, it) {
  const c = mid(it);
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g, [c[0] + x, y, c[2] + z], col, tex);
  const BL = '#3f86c9';
  e(new RoundedBoxGeometry(5, 0.86, 2.36, 4, 0.34), 0, 0.98, 0, BL);
  e(new RoundedBoxGeometry(1.7, 0.62, 2.2, 4, 0.28), 1.5, 1.42, 0, BL); // kaput
  e(new RoundedBoxGeometry(1.1, 0.5, 2.2, 4, 0.24), -1.8, 1.42, 0, BL); // bagaj
  e(new RoundedBoxGeometry(5.1, 0.16, 2.44, 2, 0.07), 0, 0.72, 0, CREAM);
  // Kabin: cam kuşağı ve kırmızı tavan
  e(new RoundedBoxGeometry(2.5, 0.86, 2.06, 3, 0.2), -0.4, 2.0, 0, BL);
  e(new RoundedBoxGeometry(2.62, 0.24, 2.2, 3, 0.11), -0.4, 2.68, 0, '#e2574c');
  for (const s of [-1, 1]) {
    for (const x of [-0.98, 0.16]) {
      e(new RoundedBoxGeometry(1.0, 0.56, 0.05, 2, 0.022), x, 2.2, s * 1.03, CREAM);
      e(new RoundedBoxGeometry(0.88, 0.45, 0.06, 2, 0.022), x, 2.2, s * 1.035, '#a9dcea');
      e(new THREE.BoxGeometry(0.09, 0.4, 0.012).rotateZ(-0.5), x + 0.12, 2.2, s * 1.07, '#e6f7fb');
    }
    e(new RoundedBoxGeometry(0.24, 0.05, 0.05, 1, 0.02), -0.62, 1.66, s * 1.2, CREAM);
    // Yan şerit ve numara
    e(new RoundedBoxGeometry(4.2, 0.13, 0.03, 1, 0.012), 0, 1.1, s * 1.18, '#ffd04f');
    e(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 22).rotateX(Math.PI / 2), 0.15, 1.13, s * 1.19, CREAM);
    e(new RoundedBoxGeometry(0.28, 0.07, 0.03, 1, 0.012), 0.15, 1.28, s * 1.225, INK);
    e(new RoundedBoxGeometry(0.075, 0.34, 0.03, 1, 0.012).rotateZ(-0.34 * s), 0.17, 1.1, s * 1.225, INK);
    for (const x of [-1.6, 1.6]) {
      e(new THREE.CylinderGeometry(0.58, 0.58, 0.46, 24).rotateX(Math.PI / 2), x, 0.58, s * 1.2, '#3a3340');
      e(new THREE.TorusGeometry(0.47, 0.115, 8, 24), x, 0.58, s * 1.4, '#4a4252');
      e(new THREE.CylinderGeometry(0.34, 0.36, 0.1, 20).rotateX(Math.PI / 2), x, 0.58, s * 1.42, '#ffd04f');
      e(new THREE.SphereGeometry(0.12, 12, 8).scale(1, 1, 0.6), x, 0.58, s * 1.49, '#e2574c');
      e(new THREE.TorusGeometry(0.68, 0.09, 8, 18, Math.PI), x, 0.62, s * 1.12, '#326ea8'); // çamurluk
    }
    e(new THREE.SphereGeometry(0.27, 14, 10).scale(0.55, 1, 1), 2.44, 1.14, s * 0.72, CREAM); // farlar
    e(new THREE.SphereGeometry(0.17, 12, 8).scale(0.6, 1, 1), 2.55, 1.14, s * 0.72, '#fff1a8');
    e(new THREE.SphereGeometry(0.15, 10, 8).scale(0.5, 1, 1), -2.5, 1.12, s * 0.8, '#e2574c');
  }
  for (const [x, k] of [[0.86, 1], [-1.66, -1]]) {
    e(new RoundedBoxGeometry(0.06, 0.56, 1.7, 2, 0.025), x, 2.18, 0, CREAM);
    e(new RoundedBoxGeometry(0.07, 0.45, 1.56, 2, 0.025), x + k * 0.008, 2.18, 0, '#a9dcea');
  }
  // Gülen ızgara, tampon
  for (let i = 0; i < 7; i++) e(new THREE.SphereGeometry(0.05, 8, 6), 2.52, 0.92 + Math.pow((i - 3) / 3, 2) * 0.09, (i - 3) * 0.13, INK);
  e(new RoundedBoxGeometry(0.2, 0.2, 2.3, 3, 0.09), 2.56, 0.66, 0, '#d9dee8', 'metal');
  e(new RoundedBoxGeometry(0.2, 0.2, 2.3, 3, 0.09), -2.56, 0.66, 0, '#d9dee8', 'metal');
  // Kurma kolu
  e(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 10).rotateZ(Math.PI / 2), -2.7, 1.35, 0, '#d9a53a', 'metal');
  for (const s of [-1, 1]) e(new THREE.TorusGeometry(0.24, 0.07, 8, 18).rotateY(Math.PI / 2), -2.96, 1.35 + s * 0.27, 0, '#ffd04f', 'metal');
}

/** Ayaklı abajur: yuvarlak taban, bilezikli direk, saçaklı şapka */
function floorLamp(B, sink, it) {
  const c = mid(it);
  const e = (g, y, col, tex = 'plain') => add(B, sink, it, g, [c[0], y, c[2]], col, tex);
  e(new THREE.CylinderGeometry(0.62, 0.92, 0.3, 26), 0.15, '#8a5a3c', 'wood');
  e(new THREE.SphereGeometry(0.3, 14, 10), 0.42, '#d9a53a', 'metal');
  e(new THREE.CylinderGeometry(0.11, 0.15, 9, 12), 4.8, '#8a5a3c', 'wood');
  for (const y of [3.2, 6.2, 9.1]) e(new THREE.TorusGeometry(0.17, 0.07, 8, 16).rotateX(Math.PI / 2), y, '#d9a53a', 'metal');
}
function lampShade(B, sink, it) {
  const c = mid(it);
  const y = c[1];
  const pts = [[1.62, 0], [1.42, 0.7], [1.12, 1.6], [0.92, 2.4]].map(([r, h]) => new THREE.Vector2(r, h));
  const glow = (g, at, color) => B.soft(sink, { ...it, w: 1, h: 1, d: 1, spec: { name: 'special', tex: 'plain', color, emit: 1 } }, g, 1, at);
  glow(new THREE.LatheGeometry(pts, 22), [c[0], y, c[2]], '#ffe3a0');
  glow(new THREE.CircleGeometry(1.6, 22).rotateX(Math.PI / 2), [c[0], y + 0.04, c[2]], '#fff2c4');
  glow(new THREE.CircleGeometry(0.92, 22).rotateX(-Math.PI / 2), [c[0], y + 2.38, c[2]], '#fff2c4');
  for (const [r, h] of [[1.62, 0], [0.92, 2.4]]) add(B, sink, it, new THREE.TorusGeometry(r, 0.06, 7, 26).rotateX(Math.PI / 2), [c[0], y + h, c[2]], '#e2574c');
  for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; add(B, sink, it, new THREE.SphereGeometry(0.1, 8, 6), [c[0] + Math.cos(a) * 1.62, y - 0.12, c[2] + Math.sin(a) * 1.62], '#e2574c'); }
}

/** Koli: bantlı, baskılı (yukarı oku, kadeh) mukavva kutu */
function carton(B, sink, it) {
  const { w, h, d } = it;
  const c = mid(it);
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, g, [c[0] + x, c[1] + y, c[2] + z], col, tex);
  const K = '#8f6238';
  e(new RoundedBoxGeometry(w, h, d, 2, 0.03), 0, h / 2, 0, '#cf9a5e');
  e(new THREE.BoxGeometry(w * 0.13, 0.014, d + 0.012), 0, h + 0.002, 0, '#ecd9a6');
  for (const s of [-1, 1]) e(new THREE.BoxGeometry(w * 0.13, h * 0.24, 0.014), 0, h * 0.88, s * (d / 2 + 0.002), '#ecd9a6');
  for (const s of [-1, 1]) e(new THREE.BoxGeometry(w * 0.42, 0.012, 0.02), s * w * 0.27, h + 0.001, 0, K);
  const face = (yaw) => {
    const p = (g, x, y) => add(B, sink, it, g.translate(x, y, (yaw % 2 ? w : d) / 2 + 0.004).rotateY((yaw * Math.PI) / 2), [c[0], c[1], c[2]], K);
    for (const x of [0.12, 0.26]) { // iki ok
      p(new THREE.BoxGeometry(w * 0.035, h * 0.16, 0.006), w * x, h * 0.26);
      p(tris([[[-w * 0.055, 0, 0.003], [w * 0.055, 0, 0.003], [0, h * 0.09, 0.003]]]), w * x, h * 0.34);
    }
    p(new THREE.BoxGeometry(w * 0.24, h * 0.02, 0.006), w * 0.19, h * 0.15);
    // kadeh
    p(tris([[[-w * 0.07, h * 0.12, 0.003], [-w * 0.045, 0, 0.003], [w * 0.045, 0, 0.003]], [[-w * 0.07, h * 0.12, 0.003], [w * 0.045, 0, 0.003], [w * 0.07, h * 0.12, 0.003]]]), -w * 0.2, h * 0.28);
    p(new THREE.BoxGeometry(w * 0.018, h * 0.09, 0.006), -w * 0.2, h * 0.235);
    p(new THREE.BoxGeometry(w * 0.09, h * 0.018, 0.006), -w * 0.2, h * 0.185);
  };
  for (let i = 0; i < 4; i++) face(i);
}

// ---------------- Şehir ----------------
/** Sokak feneri: dökme ayak, bilezikli direk, çapraz kol, camlı fener ve külahı */
function lantern(B, sink, it) {
  const c = mid(it);
  const h = it.h;
  const e = (g, y, col, tex = 'metal') => add(B, sink, it, g, [c[0], c[1] + y, c[2]], col, tex);
  const P = '#3f6660';
  e(new THREE.CylinderGeometry(0.19, 0.27, 0.16, 8), 0.08, P);
  e(new THREE.CylinderGeometry(0.12, 0.18, 0.5, 10), 0.4, P);
  for (const y of [0.18, 0.66, h * 0.55, h - 0.35]) e(new THREE.TorusGeometry(y < 0.3 ? 0.19 : 0.1, 0.03, 7, 16).rotateX(Math.PI / 2), y, '#e0b04a', 'plain');
  e(new THREE.CylinderGeometry(0.055, 0.085, h - 0.6, 10), 0.6 + (h - 0.6) / 2, P);
  e(new THREE.CylinderGeometry(0.026, 0.026, 0.86, 8).rotateZ(Math.PI / 2), h - 0.42, P);
  for (const s of [-1, 1]) add(B, sink, it, new THREE.SphereGeometry(0.05, 8, 6), [c[0] + s * 0.44, c[1] + h - 0.42, c[2]], '#e0b04a');
  e(new THREE.CylinderGeometry(0.19, 0.1, 0.1, 6), h + 0.0, P);
  B.soft(sink, { ...it, w: 0.4, h: 0.4, d: 0.4, spec: { name: 'special', tex: 'plain', color: '#fff0b4', emit: 1 } }, new THREE.CylinderGeometry(0.25, 0.16, 0.44, 6), 1, [c[0], c[1] + h + 0.27, c[2]]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    line(B, sink, it, [c[0] + Math.sin(a) * 0.165, c[1] + h + 0.05, c[2] + Math.cos(a) * 0.165], [c[0] + Math.sin(a) * 0.255, c[1] + h + 0.49, c[2] + Math.cos(a) * 0.255], 0.018, P);
  }
  e(new THREE.CylinderGeometry(0.06, 0.34, 0.2, 6), h + 0.58, P);
  e(new THREE.SphereGeometry(0.05, 8, 6), h + 0.72, '#e0b04a', 'plain');
}

/** Meydandaki anıt: yivli sütun, başlık */
function column(B, sink, it) {
  const c = mid(it);
  const h = it.h;
  const e = (g, y, col, tex = 'stone') => add(B, sink, it, g, [c[0], c[1] + y, c[2]], col, tex);
  const S = '#e6dcc8';
  e(tile(1.24, 1.24, 0.22, 0.08), 0, S);
  e(new THREE.CylinderGeometry(0.56, 0.6, 0.16, 26), 0.3, S);
  e(new THREE.CylinderGeometry(0.42, 0.5, h - 0.8, 20), 0.38 + (h - 0.8) / 2, S, 'plaster');
  for (let i = 0; i < 12; i++) { // yivler
    const a = (i / 12) * Math.PI * 2;
    line(B, sink, it, [c[0] + Math.cos(a) * 0.503, c[1] + 0.44, c[2] + Math.sin(a) * 0.503], [c[0] + Math.cos(a) * 0.424, c[1] + h - 0.48, c[2] + Math.sin(a) * 0.424], 0.016, '#a5987f');
  }
  e(new THREE.CylinderGeometry(0.58, 0.44, 0.22, 26), h - 0.32, S);
  e(tile(1.3, 1.3, 0.22, 0.1), h - 0.21, S);
}

/** Anıtın tepesi: altın tabla üstünde altın ördek */
function goldDuck(B, sink, it) {
  const c = mid(it);
  const y0 = it.b.max[1];
  const G = '#f4b93a';
  const e = (g, x, y, z, col = G, tex = 'metal') => add(B, sink, it, g, [c[0] + x, y, c[2] + z], col, tex);
  e(tile(it.w, it.d, it.h, 0.28), 0, it.b.min[1], 0, '#e0a233');
  e(tile(it.w - 0.5, it.d - 0.5, 0.12, 0.3), 0, y0, 0, '#c98a24');
  const y = y0 + 0.12;
  e(lump(0.62, 0.44, 0.78, 0.08, 20), 0, y + 0.42, 0);
  e(lump(0.2, 0.3, 0.3, 0, 12).rotateX(-0.6), 0, y + 0.72, -0.72);
  for (const s of [-1, 1]) {
    e(lump(0.13, 0.28, 0.5, 0.05, 14).rotateX(0.25), s * 0.58, y + 0.5, -0.06, '#e0a233');
    e(new THREE.SphereGeometry(0.065, 10, 8), s * 0.24, y + 1.32, 0.72, INK, 'plain');
    e(new THREE.SphereGeometry(0.022, 6, 5), s * 0.25, y + 1.345, 0.775, '#ffffff', 'plain');
  }
  e(lump(0.42, 0.42, 0.42, 0.02, 18), 0, y + 1.2, 0.42);
  e(lump(0.24, 0.075, 0.26, 0.1, 12), 0, y + 1.14, 0.9, '#e8743a', 'plain');
  e(lump(0.19, 0.05, 0.19, 0.1, 12), 0, y + 1.05, 0.86, '#cf5f2c', 'plain');
}

// ---------------- Fabrika mahallesi ----------------
/** Korkuluk levhası: sarı-siyah eğik şeritli, üstü borulu */
function guard(B, sink, it) {
  const { h } = it;
  const long = it.w >= it.d ? 0 : 2;
  const Ln = long ? it.d : it.w;
  const T = (long ? it.w : it.d) / 2;
  const c = mid(it);
  const turn = (g) => (long ? g.rotateY(Math.PI / 2) : g);
  const e = (g, x, y, z, col, tex = 'plain') => add(B, sink, it, turn(g.translate(x, y, z)), c, col, tex);
  const r = Math.max(0.045, T * 0.8);
  e(new RoundedBoxGeometry(Ln, h - r, T * 1.4, 1, 0.02), 0, (h - r) / 2, 0, '#eeb23c', 'metal');
  e(new THREE.CylinderGeometry(r, r, Ln, 10).rotateZ(Math.PI / 2), 0, h - r, 0, '#f7c955');
  const m = Math.max(1, Math.round(Ln / 2.4));
  for (let i = 0; i <= m; i++) e(new RoundedBoxGeometry(0.1, h - 0.02, T * 2 + 0.03, 1, 0.02), -Ln / 2 + 0.05 + ((Ln - 0.1) * i) / m, h / 2 - 0.01, 0, '#4b4664', 'metal');
  const n = Math.max(2, Math.round(Ln / 0.5));
  const s = Ln / n;
  const [y0, y1] = [h * 0.16, h - r * 2 - h * 0.1];
  const lean = Math.min(s * 0.5, (y1 - y0) * 0.8);
  const list = [];
  for (const f of [-1, 1]) for (let i = 0; i < n; i++) {
    const x = -Ln / 2 + i * s;
    const z = f * (T * 0.7 + 0.004);
    const P = [[x + 0.02, y0, z], [x + s * 0.48, y0, z], [x + s * 0.48 + lean, y1, z], [x + 0.02 + lean, y1, z]].map((p) => [Math.min(Ln / 2, p[0]), p[1], p[2]]);
    if (f > 0) list.push([P[0], P[1], P[2]], [P[0], P[2], P[3]]);
    else list.push([P[0], P[2], P[1]], [P[0], P[3], P[2]]);
  }
  e(tris(list), 0, 0, 0, '#3d3650');
}

/** Sokak lambası: aşağıdan yukarı incelen direk, kıvrık boyun, çan başlık, parlak ampul */
function lampPost(B, sink, it) {
  const { b, h } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const head = B.items.find((q) => q.spec.name === 'yellow' && Math.abs(q.b.min[1] - b.max[1]) < 0.05 && Math.hypot((q.b.min[0] + q.b.max[0]) / 2 - c[0], (q.b.min[2] + q.b.max[2]) / 2 - c[2]) < 1);
  const s = head && (head.b.min[0] + head.b.max[0]) / 2 < c[0] ? -1 : 1;
  const e = (g, x, y, col, tex = 'metal') => add(B, sink, it, g, [c[0] + x * s, c[1] + y, c[2]], col, tex);
  const P = '#4d4768';
  e(new THREE.CylinderGeometry(0.17, 0.24, 0.42, 12), 0, 0.21, P);
  e(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 14), 0, 0.45, '#e8b64c', 'plain');
  e(new THREE.CylinderGeometry(0.06, 0.1, h - 0.5, 10), 0, 0.45 + (h - 0.5) / 2, P);
  e(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12), 0, h * 0.62, '#e8b64c', 'plain');
  const bend = new THREE.TorusGeometry(0.36, 0.055, 8, 16, Math.PI);
  e(bend, 0.36, h - 0.02, P);
  const bell = [[0.02, 0.34], [0.09, 0.33], [0.13, 0.22], [0.3, 0.06], [0.36, 0.0], [0.33, -0.02]].reverse().map(([x, y]) => new THREE.Vector2(x, y));
  e(new THREE.LatheGeometry(bell, 18), 0.72, h - 0.34, '#efb54a');
  B.soft(sink, { ...it, w: 0.4, h: 0.3, d: 0.4, spec: { name: 'special', tex: 'plain', color: '#fff0b8', emit: 1 } }, lump(0.19, 0.15, 0.19, 0, 12), 1, [c[0] + 0.72 * s, c[1] + h - 0.36, c[2]]);
}

/** Hurda robot: yamulmuş teneke gövde, kopuk kol, yayla sallanan kafa; bir gözü hâlâ yanıyor */
function wreck(B, sink, it) {
  const { b, w, d } = it;
  const c = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const turn = d > w; // uzun kenarı z'de olan
  const L = Math.max(w, d);
  const T = Math.min(w, d);
  const r = rng(Math.round(Math.abs(c[0] * 19 + c[2] * 31)) + 7);
  const col = ['#7d93ad', '#b98a5e', '#8a7fa8', '#7fa394'][Math.floor(r() * 4)];
  // Kendi ekseni: u uzun kenar, v kısa kenar; yüzü eski kırmızı gözün olduğu yana bakar
  const eye = B.items.find((q) => q.spec.name === 'eye' && Math.hypot((q.b.min[0] + q.b.max[0]) / 2 - c[0], (q.b.min[2] + q.b.max[2]) / 2 - c[2]) < 1);
  const f = eye && (turn ? eye.b.min[0] > c[0] : eye.b.min[2] > c[2]) ? 1 : -1;
  const yaw = turn ? (f > 0 ? Math.PI / 2 : -Math.PI / 2) : f > 0 ? 0 : Math.PI;
  const [cs, sn] = [Math.cos(yaw), Math.sin(yaw)];
  const e = (g, x, y, z, color, tex = 'plain', glow = false) => {
    const at = [c[0] + x * cs + z * sn, c[1] + y, c[2] - x * sn + z * cs];
    g.rotateY(yaw);
    if (glow) B.soft(sink, { ...it, w: 0.2, h: 0.2, d: 0.2, spec: { name: 'special', tex: 'plain', color, emit: 1 } }, g, 1, at);
    else add(B, sink, it, g, at, color, tex);
  };
  e(new RoundedBoxGeometry(L * 0.9, 0.84, T * 0.92, 3, 0.16).rotateZ(0.05), 0, 0.44, 0, col, 'metal');
  e(new RoundedBoxGeometry(L * 0.94, 0.15, T * 0.96, 2, 0.06).rotateZ(0.05), 0, 0.2, 0, '#4b4664', 'metal');
  // Göğüs kapağı açık: içinden dişli ve kablo sarkar
  e(new RoundedBoxGeometry(0.44, 0.34, 0.03, 2, 0.014), -0.1, 0.56, T * 0.46, '#2b2438');
  e(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12).rotateX(Math.PI / 2), -0.17, 0.58, T * 0.48, '#e8b64c', 'metal');
  e(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 10).rotateX(Math.PI / 2), -0.01, 0.51, T * 0.48, '#c9cede', 'metal');
  e(new THREE.TorusGeometry(0.13, 0.014, 5, 12, Math.PI).rotateZ(Math.PI), 0.02, 0.42, T * 0.5, '#d8564a');
  e(new RoundedBoxGeometry(0.44, 0.34, 0.03, 2, 0.014).rotateY(-1.1), 0.24, 0.55, T * 0.46 + 0.17, col, 'metal');
  // Kollar: biri düşmüş, biri sarkık
  for (const s of [-1, 1]) e(new THREE.SphereGeometry(0.15, 12, 9), s * L * 0.47, 0.62, 0, '#4b4664', 'metal');
  e(new THREE.CylinderGeometry(0.075, 0.085, 0.5, 10).rotateZ(0.25), L * 0.5, 0.34, 0.02, '#9aa2b8', 'metal');
  e(new THREE.CylinderGeometry(0.075, 0.085, 0.5, 10).rotateZ(Math.PI / 2).rotateY(0.5), -L * 0.42, 0.08, T * 0.5 + 0.14, '#9aa2b8', 'metal');
  e(new THREE.TorusGeometry(0.09, 0.04, 6, 12, Math.PI * 1.3).rotateX(Math.PI / 2), -L * 0.42 - 0.3, 0.07, T * 0.5 + 0.28, '#e8b64c', 'metal');
  // Yaylı boyun ve yana düşmüş kafa
  for (let i = 0; i < 4; i++) e(new THREE.TorusGeometry(0.1, 0.022, 5, 14).rotateX(Math.PI / 2 + 0.14), 0.1 + i * 0.018, 0.88 + i * 0.06, 0, '#c9cede', 'metal');
  const tilt = (g) => g.rotateZ(-0.2);
  e(tilt(new RoundedBoxGeometry(0.72, 0.5, 0.58, 3, 0.15)), 0.18, 1.32, 0, col, 'metal');
  e(tilt(new RoundedBoxGeometry(0.56, 0.32, 0.05, 2, 0.02)), 0.18, 1.32, 0.29, '#2b2438');
  e(tilt(new THREE.SphereGeometry(0.085, 12, 9).translate(-0.13, 0.02, 0)), 0.18, 1.32, 0.31, '#ff6a55', 'plain', true);
  for (const k of [-1, 1]) e(tilt(new RoundedBoxGeometry(0.17, 0.03, 0.02, 1, 0.008).rotateZ((k * Math.PI) / 4).translate(0.14, 0.02, 0)), 0.18, 1.32, 0.325, '#f4ecd6');
  e(tilt(new THREE.CylinderGeometry(0.012, 0.018, 0.26, 6).rotateZ(0.5).translate(0.1, 0.34, 0)), 0.18, 1.32, 0, INK);
  e(tilt(new THREE.SphereGeometry(0.045, 8, 6).translate(0.03, 0.47, 0)), 0.18, 1.32, 0, '#d8564a');
}

const skip = () => true;
const draw = (fn) => (B, sink, it) => {
  fn(B, sink, it);
  return true;
};

/** Üstünde başka kutu ya da çatı olan kutu (kar oraya yağmaz) */
const covered = (B, { b }) => B.items.some(({ b: o }) => o !== b && o.solid && o.min[1] > b.max[1] - 0.03 && o.min[1] < b.max[1] + 6 && o.min[0] < b.max[0] - 0.02 && o.max[0] > b.min[0] + 0.02 && o.min[2] < b.max[2] - 0.02 && o.max[2] > b.min[2] + 0.02);

/** Gece mahallesinde yerini elle çizilmiş modelin aldığı neon kutular: lamba başı, otomat tabelası, terminal */
export const redrawnGlass = (map, { min, max }) => map.id === 'giant' && Math.abs(max[0] - min[0] - 2.6) < 0.01 && Math.abs(max[1] - min[1] - 1) < 0.01;

export const redrawn = ({ min, max, solid }) => !solid && (
  (Math.abs(min[1] - 5) < 0.01 && Math.abs(max[0] - min[0] - 1.4) < 0.01 && max[1] < 5.25)
  || (Math.abs(min[1] - 2) < 0.01 && Math.abs(max[2] - min[2] - 1.1) < 0.01 && Math.abs(min[0]) > 20)
  || (max[0] < -13.9 && min[0] > -14.7 && min[2] > -0.8 && max[2] < 0.8 && max[1] < 1.9));

const RULES = {
  neoist: [
    [(it) => it.spec.name === 'trim' && it.h > 4.9 && it.h < 5.1 && it.w < 0.3 && it.d < 0.3, draw(lampPost)],
    [(it) => /^(teal|yellow)$/.test(it.spec.name) && redrawn(it.b), skip],
    [(it) => it.spec.name === 'scrap' && it.b.solid && Math.abs(it.h - 1) < 0.01 && Math.abs(it.w * it.d - 1.17) < 0.02, draw(wreck)],
    [(it) => it.spec.name === 'scrap2' && it.b.solid && Math.abs(it.b.min[1] - 1) < 0.01 && Math.abs(it.w - 0.7) < 0.01 && Math.abs(it.d - 0.7) < 0.01, skip],
    [(it) => it.spec.name === 'eye' && !it.b.solid && Math.abs(it.b.min[1] - 1.25) < 0.01, skip],
    // Otomat ve hack terminali: Robots.js'teki modeller çizer
    [(it) => /^vend2?$/.test(it.spec.name), skip],
    [(it) => it.b.max[0] < -13.9 && it.b.min[0] > -14.7 && it.b.min[2] > -0.8 && it.b.max[2] < 0.8 && it.b.max[1] < 1.3 && it.spec.name === 'trim', skip],
  ],
  sniper: [
    [(it) => it.spec.name === 'sand', (B, sink, it) => (sandbags(B, sink, it, it.h < 1.05 ? 0.12 : 0), true)],
    [(it) => it.spec.name === 'sand2', skip], // üst sıra: siperle birlikte çizilir
    [(it) => it.spec.name === 'grass' && !it.b.solid, draw(scrub)],
  ],
  scrap: [
    [(it) => /^junk2?$/.test(it.spec.name) && it.b.solid, draw(heap)],
    [(it) => it.spec.name === 'wareRoof' && Math.abs(it.h - 0.9) < 0.02 && it.w < 3, draw(bench)],
  ],
  city: [
    [(it) => it.spec.name === 'sand' && it.h > 0.7, (B, sink, it) => (sandbags(B, sink, it), true)],
    [(it) => it.spec.name === 'metal' && it.b.solid && Math.abs(it.h - 4.2) < 0.01 && it.w < 0.2 && it.d < 0.2, draw(lantern)],
    [(it) => it.spec.name === 'lamp' && it.b.min[1] > 4 && Math.abs(it.w - 0.5) < 0.01, skip],
    [(it) => it.spec.name === 'metal' && it.b.solid && Math.abs(it.w - 1.2) < 0.01 && Math.abs(it.h - 3.2) < 0.01, draw(column)],
    [(it) => it.spec.name === 'gold' && Math.abs(it.w - 1.8) < 0.01, draw(goldDuck)],
  ],
  station: [
    // Mekik: gövde kutusu hepsini çizer
    [(it) => it.spec.name === 'panel' && Math.abs(it.w - 6) < 0.01 && Math.abs(it.d - 8) < 0.01, draw(shuttle)],
    [(it) => /^(panel2?|accent|screenDark|trim)$/.test(it.spec.name) && Math.abs(it.b.min[0]) < 6.3 && Math.abs(it.b.max[0]) < 6.3 && Math.min(Math.abs(it.b.min[2]), Math.abs(it.b.max[2])) > 49.5 && Math.max(Math.abs(it.b.min[2]), Math.abs(it.b.max[2])) < 59.8 && it.b.max[1] < 5.7, skip],
    [(it) => it.spec.name === 'holo', draw(hologram)],
    [(it) => it.spec.name === 'accent' && !it.b.solid && Math.abs(it.w - 3.1) < 0.01 && Math.abs(it.d - 3.1) < 0.01, draw((B, s, it) => hoop(B, s, it, '#e8a04c'))],
    [(it) => it.spec.name === 'core' && !it.b.solid && Math.abs(it.w - 2.5) < 0.01 && it.h < 0.4, draw((B, s, it) => hoop(B, s, it, '#8ffdf0', true))],
    [(it) => it.spec.name === 'core' && it.h > 12, draw(reactor)],
    [(it) => it.spec.name === 'glow' && Math.abs(it.w - 4.4) < 0.01 && it.h < 0.45, draw(reactorRing)],
    [(it) => it.spec.name === 'core' && it.b.solid && Math.abs(it.h - 1.4) < 0.01 && Math.abs(it.w - 1) < 0.01, draw(drum)],
    [(it) => /^(core|plant2)$/.test(it.spec.name) && !it.b.solid && Math.abs(it.w - 0.4) < 0.01 && Math.abs(it.h - 0.5) < 0.01, draw(specimen)],
    [(it) => it.spec.name === 'panel2' && it.b.solid && Math.abs(it.w - 7) < 0.01 && Math.abs(it.d - 1.2) < 0.01, draw((B, s, it) => cupboard(B, s, it, { body: '#c3cbea', door: '#eef0f8', knob: '#e8a04c', step: 0.88, drawer: true }))],
    [(it) => it.spec.name === 'locker', draw((B, s, it) => cupboard(B, s, it, { body: '#6573b0', door: '#8f9fdc', knob: '#e8a04c', step: 0.52 }))],
    [(it) => it.spec.name === 'bunk', draw(berth)],
    [(it) => it.spec.name === 'sheet', skip],
    [(it) => it.spec.name === 'accent' && it.b.solid && Math.abs(it.h - 1.6) < 0.01 && it.w < 0.4, draw(robotArm)],
    [(it) => it.spec.name === 'accent' && !it.b.solid && Math.abs(it.w - 1.6) < 0.01 && Math.abs(it.h - 0.3) < 0.01, skip],
    [(it) => it.spec.name === 'trim' && it.b.solid && Math.abs(it.w - 1.2) < 0.01 && Math.abs(it.d - 1.2) < 0.01 && Math.abs(it.h - 0.8) < 0.01, skip],
    [(it) => it.spec.name === 'accent' && it.b.solid && Math.abs(it.w - 1) < 0.01 && Math.abs(it.h - 1.1) < 0.01, draw(captain)],
    [(it) => it.spec.name === 'trim' && it.b.solid && Math.abs(it.w - 0.7) < 0.01 && Math.abs(it.h - 0.55) < 0.01, draw(pouf)],
  ],
  office: [
    [(it) => it.spec.name === 'chair' && Math.abs(it.h - 0.08) < 0.01 && Math.abs(it.w - 0.56) < 0.01, draw(deskChair)],
    [(it) => it.spec.name === 'chair' && Math.abs(it.h - 0.65) < 0.01 && Math.abs(it.w - 0.52) < 0.01, skip],
    [(it) => it.spec.name === 'steel2' && ((Math.abs(it.h - 0.4) < 0.01 && Math.abs(it.w - 0.08) < 0.005 && Math.abs(it.d - 0.08) < 0.005) || (Math.abs(it.h - 0.05) < 0.005 && Math.abs(it.w - 0.48) < 0.01)), skip],
    [(it) => it.spec.name === 'chair' && it.h > 0.4 && it.h < 0.55 && it.w < 0.55, draw(pouf)],
    [(it) => it.spec.name === 'chair' && Math.abs(it.h - 0.06) < 0.01 && it.w < 0.4, draw(stool)],
    [(it) => it.spec.name === 'steel' && Math.abs(it.h - 0.7) < 0.01 && Math.abs(it.w - 0.06) < 0.005 && it.d < 0.06, skip],
    [(it) => it.spec.name === 'counter' && it.w > 8, draw((B, s, it) => cupboard(B, s, it, { body: '#ecdfc6', door: '#fff6e4', knob: '#c98b52', drawer: it.b.solid, faces: [it.b.min[2] < 0 ? 1 : -1] }))],
    [(it) => it.spec.name === 'cabinet', draw((B, s, it) => cupboard(B, s, it, { body: '#6f9aa8', door: '#8db8c4', step: 0.7 }))],
    [(it) => it.spec.name === 'appliance' && it.h > 1.8, draw(fridge)],
    [(it) => it.spec.name === 'solar', draw(solar)],
    [(it) => it.spec.name === 'carPaint' && it.h < 0.1, skip], // tavan, kabinle birlikte çizilir
  ],
  archery: [
    [(it) => /^(red|white)$/.test(it.spec.name) && it.w < 0.09 && it.h > 0.25 && Math.abs(it.h - it.d) < 0.01, draw(ring)],
    // Çadır: gövde kutusu bütün çadırı çizer, basamaklı çatısı ve kapı levhası atlanır
    [(it) => it.spec.name === 'canvas' && it.b.solid && it.w > 3, draw(tent)],
    [(it) => it.spec.name === 'canvas2', skip],
    [(it) => /^(red|blue)$/.test(it.spec.name) && it.b.solid && it.d > 3 && it.b.min[1] > 1.5, skip],
    [(it) => it.spec.name === 'darkWood' && !it.b.solid && Math.abs(it.h - 1.35) < 0.02 && Math.abs(it.w - 1) < 0.02, skip],
    [(it) => it.spec.name === 'canvas' && it.b.solid, draw(strawHead)],
    [(it) => it.spec.name === 'ember', draw(logs)],
    [(it) => it.spec.name === 'wood' && Math.abs(it.w - 0.7) < 0.01 && Math.abs(it.d - 0.7) < 0.01 && Math.abs(it.h - 0.9) < 0.01, (B, sink, it) => (cask(B, sink, it, true), true)],
    [(it) => it.spec.name === 'wood' && Math.abs(it.w - 0.75) < 0.01 && Math.abs(it.d - 0.75) < 0.01 && Math.abs(it.h - 1.05) < 0.01, (B, sink, it) => (cask(B, sink, it), true)],
    [(it) => it.spec.name === 'darkWood' && !it.b.solid && Math.abs(it.w - 0.8) < 0.01 && Math.abs(it.d - 0.8) < 0.01 && it.h < 0.12, skip], // eski köşeli fıçı çemberleri
    [(it) => it.spec.name === 'wood2' && !it.b.solid && Math.abs(it.h - 1.6) < 0.01 && it.w < 0.08, draw(rackBow)],
    [(it) => /^(darkWood|trunk)$/.test(it.spec.name) && !it.b.solid && it.b.min[1] < 0.01 && it.h < 0.27 && Math.abs(Math.max(it.w, it.d) - 1.1) < 0.02, skip], // eski çapraz odunlar
    // Değirmen: külah; yelkenler ve su çarkı Motion.js'te döner
    [(it) => it.spec.name === 'roof' && it.w > 3.5, draw(spire)],
    [(it) => it.spec.name === 'roof' && it.b.min[1] > 8, skip],
    [(it) => it.spec.name === 'canvas' && it.b.min[1] > 5, skip],
    [(it) => it.spec.name === 'darkWood' && !it.b.solid && it.b.min[1] > 5 && it.d < 0.2 && Math.max(it.w, it.h) > 5, skip],
    [(it) => it.b.min[0] > 22.7 && it.b.max[0] < 23.6 && it.h > 1.5 && it.d > 2.3 && /ood$/.test(it.spec.name) && it.b.min[2] < 0 && it.b.max[2] > 0, skip],
  ],
  pool: [
    [(it) => it.spec.name === 'metal' && it.w < 0.13 && it.d < 0.13 && Math.abs(it.h - 2.6) < 0.01, draw(parasol)],
    [(it) => /^(lounger|poolEdge)$/.test(it.spec.name) && !it.b.solid && it.b.min[1] > 2.5, skip], // şemsiyenin eski bezi
    [(it) => /^lounger2?$/.test(it.spec.name) && Math.abs(it.w - 1.9) < 0.01 && Math.abs(it.d - 0.8) < 0.01, draw(sunbed)],
    [(it) => /^lounger2?$/.test(it.spec.name) && Math.abs(it.w - 0.4) < 0.01 && Math.abs(it.d - 0.8) < 0.01, skip],
    [(it) => it.spec.name === 'towel' && !it.b.solid && Math.abs(it.b.min[1] - 0.45) < 0.01, skip],
    [(it) => it.spec.name === 'lounger2' && Math.abs(it.w - 3.2) < 0.01, draw(kiosk)],
    [(it) => it.spec.name === 'lounger' && Math.abs(it.w - 3.8) < 0.01, draw((B, s, it) => awning(B, s, it, '#ff7aa8'))],
    [(it) => it.spec.name === 'cabinDoor', draw((B, s, it) => awning(B, s, it, Math.abs(it.b.min[2] + it.b.max[2]) > 32 ? '#4fbfd6' : '#ff8a5c'))],
    [(it) => it.spec.name === 'cabin' && Math.abs(it.w - 1.6) < 0.01, draw(freezer)],
    [(it) => it.spec.name === 'lounger2' && Math.abs(it.w - 1.4) < 0.01 && Math.abs(it.h - 1.4) < 0.01, draw(rings)],
    [(it) => it.spec.name === 'towel' && it.b.solid && Math.abs(it.w - 0.9) < 0.01, draw(beachBall)],
    [(it) => it.spec.name === 'wallCap' && it.h < 0.13 && Math.abs(it.b.min[1] - 1.15) < 0.01, draw(slab)],
    [(it) => it.spec.name === 'palm' && it.h > 4, draw(palm)],
    [(it) => it.spec.name === 'leaf' && it.b.min[1] > 4.4, skip],
  ],
  frost: [
    [(it) => /^(ice2?|crate)$/.test(it.spec.name) && it.b.solid && it.b.max[1] > 0.8 && it.h > 0.8 && Math.min(it.w, it.d) > 0.85 && Math.max(it.w, it.d) < 8, (B, sink, it) => (covered(B, it) || snowCap(B, sink, it), false)],
    [(it) => it.spec.name === 'pine' && it.h > 1.5, draw(pine)],
    [(it) => it.spec.name === 'pine', skip],
    [(it) => it.spec.name === 'snow' && it.b.min[1] > 4.4 && it.w < 0.9 && it.d < 0.9, skip], // çamın tepesindeki kar
    [(it) => it.spec.name === 'catDark' && it.d > 4, draw(track)],
  ],
  giant: [
    [(it) => it.spec.name === 'blue' && Math.abs(it.w - 5) < 0.01 && Math.abs(it.h - 1.3) < 0.01, draw(toyCar)],
    [(it) => it.spec.name === 'dark' && it.b.solid && Math.abs(it.w - 1.1) < 0.01 && Math.abs(it.d - 0.5) < 0.01, skip], // arabanın eski tekerleri
    [(it) => it.spec.name === 'dark' && it.b.solid && Math.abs(it.h - 9) < 0.01, draw(floorLamp)],
    [(it) => it.spec.name === 'dark' && it.b.solid && Math.abs(it.w - 1.6) < 0.01 && it.h < 0.35, skip],
    [(it) => it.spec.name === 'lamp', draw(lampShade)],
    [(it) => /^cardboard2?$/.test(it.spec.name) && it.b.solid && Math.abs(it.w - it.d) < 0.01 && Math.abs(it.w - it.h) < 0.01, draw(carton)],
    [(it) => it.spec.name === 'tape', skip],
    [(it) => it.spec.name === 'green' && it.b.solid && Math.abs(it.w - 0.8) < 0.01 && Math.abs(it.h - 1.2) < 0.01, draw(soldier)],
    [(it) => it.spec.name === 'pillow' && !it.b.solid && (Math.abs(it.b.min[1] - 1.2) < 0.01), skip], // askerin eski kafası, zarın eski beneği
    [(it) => it.spec.name === 'orange' && it.b.min[0] > 24 && it.w > 2, draw(bear)],
    [(it) => it.spec.name === 'orange' && it.b.min[0] > 24, skip],
  ],
};

/** Aynı yükseklikte bitişiği olan levha (köşesi yuvarlatılırsa arada boşluk kalır) */
const joined = (B, { b }) => B.items.some(({ b: o }) => o !== b && o.solid && Math.abs(o.max[1] - b.max[1]) < 0.02 && o.min[0] <= b.max[0] + 0.05 && o.max[0] >= b.min[0] - 0.05 && o.min[2] <= b.max[2] + 0.05 && o.max[2] >= b.min[2] - 0.05);

/** Yanında aynı malzemeden bitişik kutu var (merdiven basamağı, duvar parçası): tek başına duran eşya değildir */
const flanked = (B, { b, spec }) => B.items.some(({ b: o, spec: s }) => o !== b && o.solid && s.name === spec.name && Math.min(o.max[1], b.max[1]) - Math.max(o.min[1], b.min[1]) > 0.2 && o.min[0] < b.max[0] + 0.03 && o.max[0] > b.min[0] - 0.03 && o.min[2] < b.max[2] + 0.03 && o.max[2] > b.min[2] - 0.03);

/** Bütün haritalarda geçerli biçimler */
const COMMON = [
  // Sarı ince levhalar: tünel ağzı, platform ve asansör korkulukları
  [(it) => /^(hazard|yellow|line|lounger2|flag)$/.test(it.spec.name) && it.b.solid && Math.min(it.w, it.d) < 0.21 && Math.max(it.w, it.d) > 1 && it.h > 0.45 && it.h < 1.1, draw(guard)],
  [(it) => /^(grass|dirt|sand)$/.test(it.spec.tex) && it.b.solid && !it.huge && it.h > 0.2 && it.h < 0.6 && Math.min(it.w, it.d) > 0.85 && it.b.min[1] > -0.01, (B, sink, it) => !joined(B, it) && (turf(B, sink, it), true)],
  [(it) => it.spec.name === 'concrete' && it.b.solid && it.h > 0.95 && it.h < 1.3 && Math.min(it.w, it.d) > 0.45 && Math.min(it.w, it.d) < 0.75 && Math.max(it.w, it.d) > 2, (B, sink, it) => !flanked(B, it) && (barrier(B, sink, it), true)],
];

export function special(map) {
  const list = [...(RULES[map.id] ?? []), ...COMMON];
  return (B, sink, it) => list.find(([test]) => test(it))?.[1](B, sink, it) ?? false;
}
