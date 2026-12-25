import * as THREE from 'three';
import { Kit, loft, puff, tube, star, arc, dome } from './shapes.js';
import { B, rigFor, ARM_A, UPPER, FORE, ANKLE, SHIN, HEAD_S, HEAD_Y, EYE } from './rig.js';

// ======================================================================
// Karakter modelleri: 4 karakter × erkek / kız. Her çeşit bir kez kurulur, bütün oyuncular paylaşır.
// Renkler palet yuvasından gelir (T.*, bkz. material.js): takım, ten, saç ve vurgu rengi oyuncuya göre değişir.
// Yuvadan boyanan parçada `c` çarpan gibi davranır (#fff: aynen, gri: koyusu).
// ======================================================================

/** Palet yuvaları (aTag) */
export const T = { own: 0, skin: 1, hair: 2, team: 3, dark: 4, accent: 5, pants: 6, glove: 7, light: 8, iris: 9, boot: 10, hat: 11 };
export const PALETTE_SIZE = 12;

export const DEC = 16; // tag + DEC: üstüne kıyafet çizimleri basılır (bkz. decals.js); + DEC * 2: kuru kafa çizimleri; + DEC * 3: sadece önden (yüz)

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------- Kemik ağırlıkları ----------------

const torsoSkin = (x, y) => {
  const a = ss(0.82, 0.95, y);
  const b = ss(0.97, 1.1, y);
  return [[B.hips, 1 - a], [B.spine, a * (1 - b)], [B.chest, b]];
};
const KNEE = ANKLE + SHIN;
const legSkin = (sx) => (x, y) => {
  const [th, sh, ft] = sx > 0 ? [B.thighR, B.shinR, B.footR] : [B.thighL, B.shinL, B.footL];
  const k = ss(KNEE - 0.07, KNEE + 0.07, y);
  const h = ss(0.76, 0.86, y) * 0.7;
  const f = 1 - ss(ANKLE - 0.03, ANKLE + 0.05, y);
  return [[sh, (1 - k) * (1 - f)], [th, k * (1 - h)], [B.hips, k * h], [ft, f]];
};
const armSkin = (sx, rig) => {
  const [up, fo, ha] = sx > 0 ? [B.armR, B.foreR, B.handR] : [B.armL, B.foreL, B.handL];
  const s = Math.sin(ARM_A) * sx;
  const c = -Math.cos(ARM_A);
  return (x, y) => {
    const t = (x - sx * rig.sh) * s + (y - rig.shY) * c;
    const k = ss(UPPER - 0.055, UPPER + 0.055, t);
    const h = ss(UPPER + FORE - 0.025, UPPER + FORE + 0.02, t);
    return [[up, 1 - k], [fo, k * (1 - h)], [ha, k * h]];
  };
};
const fingSkin = (sx, rig) => {
  const [ha, fi] = sx > 0 ? [B.handR, B.fingR] : [B.handL, B.fingL];
  const s = Math.sin(ARM_A) * sx;
  const c = -Math.cos(ARM_A);
  return (x, y) => {
    const k = ss(0.065, 0.1, (x - sx * rig.sh) * s + (y - rig.shY) * c - UPPER - FORE);
    return [[ha, 1 - k], [fi, k]];
  };
};

const _q = new THREE.Quaternion();
const mat = (p = [0, 0, 0], r = [0, 0, 0], s = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    _q.setFromEuler(new THREE.Euler(...r)),
    Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s),
  );
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);

/** Halkalardan yüzey: yüzde ve gövdede parçaları yüzeye oturtmak için (x, y) → ön yüzün z'si */
function frontOf(rings) {
  return (x, y, back = false) => {
    let i = 0;
    while (i < rings.length - 2 && rings[i + 1][0] < y) i++;
    const a = rings[i];
    const b = rings[i + 1];
    const k = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0] || 1)));
    const v = (n, d = 0) => (a[n] ?? d) + ((b[n] ?? d) - (a[n] ?? d)) * k;
    const e = v(4, 2);
    const u = Math.min(0.98, Math.abs(x) / Math.max(0.01, v(1)));
    const z = v(2) * (1 - u ** e) ** (1 / e);
    return v(3) + (back ? z : -z);
  };
}

/** Yassı parçayı yüzeye giydir: köşelerin z'sine yüzeyin z'si eklenir */
function drape(g, front, dx = 0, dy = 0, back = false) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + front(p.getX(i) + dx, p.getY(i) + dy, back));
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

// ======================================================================
// Gövde
// ======================================================================

function body(kit, rig, ch) {
  const { f } = rig;
  const add = (g, o) => kit.add(g, { skin: torsoSkin, ...o });
  const both = (g, o, skin) => {
    const m = o.m ?? mat(o.p, o.r, o.s);
    kit.add(g, { ...o, m, skin: skin(1) });
    kit.add(g, { ...o, m: MIRROR.clone().multiply(m), skin: skin(-1) });
  };

  // --- Gövde (hep takım rengi) ---
  const torso = f
    ? [[0.7, 0], [0.71, 0.09, 0.08], [0.745, 0.158, 0.125], [0.8, 0.183, 0.142, 0.004], [0.86, 0.168, 0.13], [0.93, 0.143, 0.115], [1.0, 0.145, 0.12], [1.07, 0.16, 0.138, -0.008], [1.13, 0.17, 0.146, -0.014], [1.2, 0.168, 0.122, -0.002], [1.25, 0.135, 0.1], [1.29, 0.085, 0.082], [1.31, 0]]
    : [[0.7, 0], [0.71, 0.09, 0.08], [0.745, 0.156, 0.125], [0.8, 0.176, 0.14], [0.88, 0.172, 0.136], [0.96, 0.178, 0.138], [1.05, 0.198, 0.15, -0.004], [1.14, 0.213, 0.156, -0.006], [1.21, 0.207, 0.138], [1.26, 0.165, 0.112], [1.3, 0.095, 0.09], [1.32, 0]];
  const front = frontOf(torso);
  add(loft(torso.filter((q) => q[0] < 0.97 || q[0] > 1.1), 13), { tag: T.team + DEC, tex: 'fabric', dense: 2 });
  // Pantolonun beli
  const wy = 0.835;
  add(loft([[0.69, 0], [0.7, 0.1, 0.09], [0.745, f ? 0.168 : 0.166, 0.134], [0.8, f ? 0.192 : 0.186, 0.15, 0.003], [wy, f ? 0.186 : 0.185, 0.146], [wy + 0.004, 0.15, 0.12]], 12), { tag: T.pants + DEC, tex: 'fabric', dense: 2 });

  // --- Yelek: takımın koyusu, dolgun ---
  const vest = torso.filter((r) => r[0] >= 0.95 && r[0] <= 1.22).map(([y, rx, rz, cz = 0]) => [y, rx + 0.02, rz + 0.022, cz, 2.5]);
  const v0 = vest[0];
  const v1 = vest[vest.length - 1];
  const vr = [[v0[0] - 0.03, v0[1] * 0.8, v0[2] * 0.8, v0[3], 2.5], [v0[0] - 0.028, v0[1] * 0.98, v0[2] * 0.98, v0[3], 2.5], ...vest, [v1[0] + 0.035, v1[1] * 0.86, v1[2] * 0.94, v1[3], 2.4], [v1[0] + 0.05, v1[1] * 0.66, v1[2] * 0.78, v1[3], 2.3]];
  const vf = frontOf(vr);
  add(loft(vr, 13), { tag: T.dark + DEC, tex: 'fabric', dense: 3 });
  // Vurgu şeridi: göğsü çepeçevre sarar (uzaktan da seçilir)
  const sy = f ? 1.135 : 1.13;
  const band = [sy - 0.02, sy - 0.018, sy + 0.018, sy + 0.02].map((y, i) => {
    const e = i === 0 || i === 3 ? 0 : 0.009;
    return [y, (f ? 0.19 : 0.232) + e, (f ? 0.167 : 0.177) + e, f ? -0.013 : -0.006, 2.5];
  });
  add(loft(band, 15), { tag: T.accent, tex: 'fabric', dense: 3 });
  // Omuz askıları
  for (const sx of [1, -1]) {
    const x = sx * (f ? 0.088 : 0.108);
    add(tube([[x * 0.95, 1.15, vf(x, 1.15) - 0.004], [x, 1.215, vf(x, 1.215) - 0.012], [x * 1.06, 1.272, -0.05], [x * 1.06, 1.274, 0.045], [x, 1.21, vf(x, 1.21, true) + 0.01]], 0.03, { n: 6, seg: 5, flat: 0.36, up: [0, 0.4, -1] }), { tag: T.dark, c: '#dcd6e0', tex: 'fabric', dense: 3 });
    add(puff(0.05, 0.034, 0.022, { seg: 7, rows: 3 }), { p: [x * 0.96, 1.185, vf(x, 1.185) - 0.018], c: '#d8b45a', tex: 'metal', gloss: 0.8, ink: false });
  }
  // Ön cepler: kapaklı üç cep
  for (const [x, w] of f ? [[-0.082, 0.07], [0, 0.074], [0.082, 0.07]] : [[-0.1, 0.082], [0, 0.086], [0.1, 0.082]]) {
    const z = vf(x, 1.0);
    const ry = -x * 3.4;
    add(puff(w, 0.1, 0.055, { e: 4, ev: 4, seg: 8, rows: 4 }), { p: [x, 0.995, z - 0.012], r: [0, ry, 0], tag: T.dark, c: '#f3eef6', tex: 'fabric', dense: 4 });
    add(puff(w + 0.008, 0.042, 0.062, { e: 4, ev: 3, seg: 8, rows: 3 }), { p: [x, 1.035, z - 0.013], r: [0, ry, 0], tag: T.dark, c: '#c9c2d2', tex: 'fabric', dense: 4 });
    add(puff(0.016, 0.016, 0.012, { seg: 5, rows: 3 }), { p: [x - Math.sin(ry) * 0.033, 1.026, z - 0.046], c: '#e8c15a', tex: 'metal', gloss: 0.9, ink: false });
  }

  // --- Kemer + toka ---
  const by = 0.853;
  const br = f ? [0.18, 0.143] : [0.187, 0.15];
  add(loft([[by - 0.027, br[0] * 0.95, br[1] * 0.95], [by - 0.023, br[0] + 0.006, br[1] + 0.006], [by + 0.023, br[0] + 0.002, br[1] + 0.004], [by + 0.027, br[0] * 0.93, br[1] * 0.93]], 16), { tag: T.accent, c: '#e6d6d0', tex: 'metal', dense: 2 });
  add(puff(0.078, 0.062, 0.026, { e: 4, ev: 4, seg: 8, rows: 4 }), { p: [0, by, -br[1] - 0.01], c: '#edc65c', tex: 'metal', gloss: 1 });
  add(puff(0.044, 0.03, 0.02, { e: 4, ev: 4, seg: 8, rows: 4 }), { p: [0, by, -br[1] - 0.019], tag: T.dark, tex: 'metal', ink: false });
  for (const x of [-0.13, 0.135]) add(puff(0.062, 0.076, 0.05, { e: 3.4, ev: 3.4, seg: 7, rows: 4 }), { p: [x, by - 0.01, -0.1], r: [0, -x * 5, 0], c: '#7a5236', tex: 'fabric', dense: 4 });

  // --- Sırt çantası, matara, telsiz ---
  const bz = front(0, 1.1, true);
  add(puff(f ? 0.23 : 0.27, 0.3, 0.16, { e: 3.4, ev: 3.2, seg: 10, rows: 5 }), { p: [0, 1.09, bz + 0.075], tag: T.team + DEC, c: '#f2ebe6', tex: 'fabric', dense: 3 });
  add(puff(f ? 0.18 : 0.2, 0.12, 0.07, { e: 3.6, ev: 3.4, seg: 9, rows: 4 }), { p: [0, 1.02, bz + 0.15], tag: T.dark + DEC, tex: 'fabric', dense: 3 });
  add(puff(f ? 0.2 : 0.225, 0.07, 0.14, { e: 3.6, ev: 3, seg: 10, rows: 4 }), { p: [0, 1.215, bz + 0.09], tag: T.dark + DEC, c: '#eee6f0', tex: 'fabric', dense: 3 });
  for (const x of [-0.055, 0.055]) {
    add(tube([[x, 1.24, bz + 0.13], [x, 1.18, bz + 0.158], [x, 1.1, bz + 0.162]], 0.013, { n: 2, seg: 4, flat: 0.5, up: [0, 0, 1] }), { c: '#6b4630', tex: 'fabric', ink: false });
    add(puff(0.034, 0.028, 0.014, { seg: 6, rows: 3 }), { p: [x, 1.105, bz + 0.17], c: '#edc65c', tex: 'metal', gloss: 0.9, ink: false });
  }
  // Sarılı mat: vurgu renginde
  add(tube([[-(f ? 0.13 : 0.155), 0.925, bz + 0.09], [0, 0.922, bz + 0.095], [f ? 0.13 : 0.155, 0.925, bz + 0.09]], 0.048, { n: 2, seg: 9, up: [0, 1, 0] }), { tag: T.accent, tex: 'fabric', dense: 3, paint: (c, x) => { if (Math.abs(x) > (f ? 0.128 : 0.152)) c.multiplyScalar(0.55); } });
  // Telsiz: sol omuzda
  add(puff(0.046, 0.088, 0.036, { e: 4, ev: 4, seg: 8, rows: 5 }), { p: [f ? -0.125 : -0.15, 1.2, -0.115], r: [-0.25, 0.35, 0.08], c: '#3d3a46', tex: 'metal', gloss: 0.3, skin: B.chest });
  add(tube([[f ? -0.137 : -0.162, 1.24, -0.105], [f ? -0.142 : -0.168, 1.36, -0.085]], [0.007, 0.005], { n: 2, seg: 5 }), { c: '#2f2c36', skin: B.chest });
  add(puff(0.018, 0.018, 0.018, { seg: 6, rows: 4 }), { p: [f ? -0.142 : -0.168, 1.368, -0.084], tag: T.accent, gloss: 0.6, skin: B.chest });

  // --- Yaka ve boyun ---
  const scarf = ch === 'roxy' || ch === 'ziggy';
  kit.add(loft([[1.2, 0.07, 0.07, 0], [1.28, 0.062, 0.062, 0.002], [1.34, 0.06, 0.06, 0.004], [1.42, 0.066, 0.066, 0.005]], 10), { tag: ch === 'bones' ? T.dark : T.skin, skin: (x, y) => { const k = ss(1.26, 1.36, y); return [[B.chest, 1 - k], [B.neck, k]]; }, paint: (c, x, y) => c.multiplyScalar(0.8 + 0.1 * ss(1.38, 1.26, y)) });
  if (scarf) {
    add(loft([[1.235, 0.09, 0.09, -0.005], [1.245, 0.122, 0.12, -0.012, 2.3], [1.285, 0.128, 0.122, -0.01, 2.3], [1.31, 0.1, 0.098, -0.004], [1.315, 0.075, 0.075]], 12), { tag: T.accent, tex: 'fabric', dense: 3, skin: B.chest });
    add(tube([[0.01, 1.275, -0.1], [0.006, 1.22, vf(0, 1.22) - 0.014], [0, 1.15, vf(0, 1.15) - 0.02], [-0.004, 1.085, vf(0, 1.09) - 0.012]], [0.095, 0.082, 0.045, 0], { n: 5, seg: 8, flat: 0.26, up: [0, 0, 1] }), { tag: T.accent, c: '#f2e6e6', tex: 'fabric', dense: 3, skin: B.chest });
  } else {
    add(loft([[1.235, 0.09, 0.09], [1.245, 0.112, 0.105, 0.002, 2.3], [1.305, 0.1, 0.095, 0.006, 2.2], [1.315, 0.08, 0.08, 0.006]], 12), { tag: T.light, tex: 'fabric', dense: 3, skin: B.chest });
  }

  // --- Kollar: omuz topu + kol + kıvrık manşet ---
  const k = f ? 0.86 : 1;
  const mR = mat([rig.sh, rig.shY, 0], [0, 0, ARM_A]);
  const arm = (g, o, skin = (sx) => armSkin(sx, rig)) => {
    g.applyMatrix4(mR);
    both(g, { ...o, m: new THREE.Matrix4() }, skin);
  };
  const at = (g, p, r, s) => g.applyMatrix4(mat(p, r, s));
  arm(loft([[-0.455, 0], [-0.45, 0.04 * k, 0.04 * k], [-0.41, 0.058 * k, 0.056 * k], [-0.31, 0.061 * k, 0.062 * k, 0.002], [-0.265, 0.06 * k, 0.064 * k, 0.004], [-0.235, 0.06 * k, 0.064 * k, 0.004], [-0.2, 0.063 * k, 0.064 * k], [-0.12, 0.071 * k, 0.071 * k], [-0.05, 0.079 * k, 0.08 * k], [0.01, 0.079 * k, 0.081 * k], [0.05, 0.06 * k, 0.064 * k], [0.072, 0.03, 0.032], [0.078, 0]], 9), { tag: T.team + DEC, tex: 'fabric', dense: 2 });
  arm(loft([[-0.462, 0.048 * k, 0.048 * k], [-0.458, 0.066 * k, 0.064 * k], [-0.412, 0.07 * k, 0.068 * k], [-0.406, 0.055 * k, 0.055 * k]], 11), { tag: T.light, tex: 'fabric', dense: 3 });
  // Omuz arması: yıldızlı yuvarlak yama
  arm(at(puff(0.018, 0.1, 0.1, { e: 2.4, ev: 2.4, seg: 8, rows: 6 }), [0.079 * k, -0.085, 0]), { tag: T.dark, tex: 'fabric', dense: 4, ink: false });
  arm(at(star(0.036, 0.017, 0.007), [0.087 * k, -0.085, 0], [0, Math.PI / 2, 0]), { tag: T.accent, tex: 'plain', gloss: 0.3, ink: false, far: true });
  // Dirseklik
  arm(at(puff(0.088 * k, 0.1, 0.045, { e: 2.8, ev: 2.8, seg: 8, rows: 5 }), [0, -0.25, 0.052 * k]), { tag: T.dark, c: '#e9e2ee', tex: 'metal', gloss: 0.2 });

  // --- Eldivenler: avuç + dört parmak + baş parmak ---
  const hx = -0.006;
  const W = -(UPPER + FORE);
  const gk = f ? 0.96 : 1.12;
  arm(loft([[W - 0.03, 0.04, 0.042], [W - 0.022, 0.054 * gk, 0.056 * gk], [W + 0.018, 0.06 * gk, 0.06 * gk], [W + 0.024, 0.045, 0.045]], 10), { tag: T.accent, tex: 'fabric', dense: 4 });
  arm(at(puff(0.062 * gk, 0.112 * gk, 0.104 * gk, { e: 2.8, ev: 2.8, seg: 9, rows: 5 }), [hx, W - 0.05, 0]), { tag: T.glove, tex: 'fabric', dense: 4 });
  for (let i = 0; i < 4; i++) {
    const z = (-0.036 + i * 0.024) * gk;
    const l = [0.92, 1.06, 1, 0.84][i] * gk;
    arm(tube([[hx + 0.004, W - 0.085, z], [hx - 0.002, W - 0.085 - 0.03 * l, z * 1.04], [hx - 0.018, W - 0.085 - 0.055 * l, z * 1.05]], [0.0165 * gk, 0.0165 * gk, 0.0145 * gk], { n: 2, seg: 5 }), { tag: T.glove, c: i % 2 ? '#fff' : '#f2ece6', tex: 'fabric', dense: 4 }, (sx) => fingSkin(sx, rig));
  }
  arm(tube([[hx, W - 0.03, -0.034 * gk], [hx - 0.012, W - 0.06, -0.066 * gk], [hx - 0.03, W - 0.092, -0.068 * gk]], [0.02 * gk, 0.019 * gk, 0.015 * gk], { n: 3, seg: 6 }), { tag: T.glove, tex: 'fabric', dense: 4 }, (sx) => () => [[sx > 0 ? B.handR : B.handL, 1]]);
  // Eldiven sırtındaki plaka
  arm(at(puff(0.018, 0.056, 0.066, { e: 3, ev: 3, seg: 8, rows: 4 }), [0.031 * gk + hx, W - 0.05, 0]), { tag: T.dark, tex: 'metal', gloss: 0.3 }, (sx) => () => [[sx > 0 ? B.handR : B.handL, 1]]);

  // --- Bacaklar ---
  const lx = rig.hip;
  const t = f ? 1.02 : 1;
  const c = f ? 0.88 : 1;
  const leg = (g, o, skin = legSkin) => both(g, { ...o, p: o.p ?? [lx, 0, 0] }, skin);
  leg(loft([[0.155, 0], [0.16, 0.05, 0.05], [0.18, 0.076 * c, 0.08 * c], [0.225, 0.085 * c, 0.09 * c, 0.004], [0.29, 0.08 * c, 0.088 * c, 0.008], [0.385, 0.074 * c, 0.082 * c, 0.005], [0.45, 0.074 * c, 0.081 * c], [0.5, 0.078 * c, 0.086 * c], [0.58, 0.087 * t, 0.095 * t], [0.67, 0.096 * t, 0.105 * t], [0.75, 0.098 * t, 0.112 * t], [0.81, 0.085, 0.1], [0.84, 0]], 10), { tag: T.pants + DEC, tex: 'fabric', dense: 2 });
  // Yan şerit: takım rengi bacakta da görünür
  leg(tube([[0.098 * t, 0.74, 0], [0.094 * t, 0.62, 0], [0.078 * c, 0.46, 0], [0.081 * c, 0.3, 0.006], [0.083 * c, 0.215, 0.004]], [0.02, 0.02, 0.018, 0.018, 0.016], { n: 8, seg: 5, flat: 0.5, up: [1, 0, 0] }), { tag: T.team, tex: 'fabric', dense: 3, ink: false });
  // Dizlik
  const knee = (sx) => () => (sx > 0 ? [[B.thighR, 0.5], [B.shinR, 0.5]] : [[B.thighL, 0.5], [B.shinL, 0.5]]);
  leg(puff(0.118 * c, 0.136, 0.056, { e: 3, ev: 2.8, seg: 9, rows: 5 }), { p: [lx, KNEE + 0.005, -0.066 * c], tag: T.dark, tex: 'metal', gloss: 0.25 }, knee);
  leg(puff(0.076 * c, 0.078, 0.03, { e: 2.6, ev: 2.6, seg: 7, rows: 4 }), { p: [lx, KNEE + 0.008, -0.088 * c], tag: T.light, tex: 'metal', gloss: 0.4 }, knee);
  leg(loft([[KNEE - 0.012, 0.07 * c, 0.076 * c], [KNEE - 0.01, 0.08 * c, 0.087 * c], [KNEE + 0.01, 0.08 * c, 0.087 * c], [KNEE + 0.012, 0.07 * c, 0.076 * c]], 10), { tag: T.dark, c: '#cfc8d6', ink: false });
  // Kılıf: sağ uyluk
  kit.add(loft([[0.6, 0.085, 0.09], [0.603, 0.1 * t, 0.108 * t], [0.628, 0.102 * t, 0.11 * t], [0.631, 0.085, 0.09]], 11), { p: [lx, 0, 0], c: '#6b4630', tex: 'fabric', dense: 3, skin: legSkin(1) });
  kit.add(puff(0.046, 0.15, 0.09, { e: 3, ev: 3, seg: 7, rows: 5 }), { p: [lx + 0.108 * t, 0.635, 0.0], r: [0, 0, 0.1], c: '#7a5236', tex: 'fabric', dense: 4, skin: B.thighR });
  kit.add(puff(0.03, 0.05, 0.045, { e: 3, ev: 3, seg: 7, rows: 4 }), { p: [lx + 0.112 * t, 0.725, 0.012], r: [0.3, 0, 0.1], c: '#3b3843', tex: 'metal', gloss: 0.4, skin: B.thighR });

  // --- Postallar ---
  const foot = (sx) => () => [[sx > 0 ? B.footR : B.footL, 1]];
  const shaft = (sx) => (x, y) => { const q = ss(0.09, 0.17, y); return sx > 0 ? [[B.footR, 1 - q], [B.shinR, q]] : [[B.footL, 1 - q], [B.shinL, q]]; };
  const bk = f ? 0.96 : 1.1;
  leg(loft([[0.03, 0], [0.035, 0.05, 0.06], [0.07, 0.068 * bk, 0.076 * bk, 0.004], [0.13, 0.07 * bk, 0.076 * bk, 0.002], [0.2, 0.082 * bk, 0.088 * bk, 0.004], [0.232, 0.088 * bk, 0.095 * bk, 0.004]], 10), { tag: T.boot, tex: 'fabric', dense: 3 }, shaft);
  leg(loft([[0.206, 0.075 * bk, 0.08 * bk], [0.21, 0.092 * bk, 0.099 * bk, 0.004], [0.24, 0.094 * bk, 0.101 * bk, 0.004], [0.246, 0.075 * bk, 0.08 * bk]], 10), { tag: T.boot, c: '#cbb8a8', tex: 'fabric', dense: 4 }, shaft);
  leg(tube([[0, 0.068, 0.045], [0, 0.074, -0.04], [0, 0.066, -0.115], [0, 0.06, -0.17]], [0.056 * bk, 0.062 * bk, 0.066 * bk, 0.052 * bk], { n: 4, seg: 8, flat: 0.92, up: [0, 1, 0] }), { tag: T.boot, tex: 'fabric', dense: 3 }, foot);
  leg(puff(0.142 * bk, 0.092, 0.12, { e: 2.5, ev: 2.4, seg: 10, rows: 5 }), { p: [lx, 0.062, -0.15], tag: T.boot, c: '#b9a79c', tex: 'metal', gloss: 0.35 }, foot);
  leg(loft([[0, 0.066 * bk, 0.148, -0.052, 3.2], [0.006, 0.076 * bk, 0.162, -0.052, 3.2], [0.034, 0.077 * bk, 0.163, -0.052, 3.2], [0.04, 0.06 * bk, 0.14, -0.052, 3.2]], 14), { c: '#4a4350', tex: 'fabric', dense: 3 }, foot);
  for (let i = 0; i < 3; i++) leg(puff(0.066 * bk, 0.013, 0.016, { seg: 4, rows: 3 }), { p: [lx, 0.108 + i * 0.03, -0.082 * bk + (i === 0 ? -0.01 : 0)], r: [0, 0, i % 2 ? 0.22 : -0.22], c: '#f0e6cf', ink: false }, shaft);

  // --- Karaktere özel gövde ayrıntıları ---
  if (ch === 'max') {
    // Apoletler ve madalya
    arm(at(puff(0.1 * k, 0.032, 0.12 * k, { e: 2.6, ev: 2.4, seg: 10, rows: 5 }), [-0.004, 0.072, 0], [0, 0, -ARM_A * 0.7]), { c: '#e9bd4c', tex: 'metal', gloss: 0.7 });
    for (let i = 0; i < 5; i++) arm(at(puff(0.02, 0.04, 0.022, { seg: 5, rows: 4 }), [0.052 * k, 0.042, (-0.044 + i * 0.022) * k], [0, 0, -0.2]), { c: '#f2d27a', tex: 'metal', ink: false });
    add(star(0.032, 0.015, 0.01), { p: [f ? 0.085 : 0.105, 1.095, vf(0.1, 1.095) - 0.006], r: [0, Math.PI - 0.35, 0], c: '#f7cf5e', tex: 'metal', gloss: 1, skin: B.chest });
  } else if (ch === 'ziggy') {
    // Çantada akü ve kıvrılan kablo; yelekte şimşek
    add(puff(0.07, 0.13, 0.07, { e: 4, ev: 4, seg: 8, rows: 5 }), { p: [0.155, 1.09, bz + 0.07], tag: T.accent, tex: 'metal', gloss: 0.5, skin: B.chest });
    add(tube([[0.155, 1.16, bz + 0.07], [0.19, 1.24, bz + 0.05], [0.13, 1.28, bz + 0.02]], 0.011, { n: 5, seg: 5 }), { c: '#3b3843', skin: B.chest });
    add(tube([[f ? 0.06 : 0.075, 1.215, 0], [f ? 0.085 : 0.105, 1.165, 0], [f ? 0.055 : 0.07, 1.16, 0], [f ? 0.08 : 0.1, 1.09, 0]].map(([x, y]) => [x, y, vf(x, y) - 0.008]), [0.015, 0.014, 0.014, 0.003], { sharp: true, seg: 5, flat: 0.5, up: [0, 0, 1] }), { c: '#ffe169', gloss: 0.4, skin: B.chest });
  } else if (ch === 'bones') {
    // Yelekte beyaz kaburgalar
    for (const [y, w] of [[1.19, 0.1], [1.155, 0.115], [1.085, 0.105]]) {
      for (const sx of [1, -1]) {
        const x1 = sx * w * (f ? 0.84 : 1);
        add(tube([[sx * 0.012, y - 0.004, 0], [x1 * 0.55, y + 0.01, 0], [x1, y - 0.012, 0]].map(([x, yy]) => [x, yy, vf(x, yy) - (y === 1.085 ? 0.006 : 0.008)]), [0.01, 0.0125, 0.009], { n: 4, seg: 5, flat: 0.5, up: [0, 0, 1] }), { c: '#f3ecdb', skin: B.chest, ink: false });
      }
    }
    add(tube([[0, 1.21, 0], [0, 1.15, 0], [0, 1.065, 0]].map(([x, y]) => [x, y, vf(x, y) - 0.008]), 0.012, { n: 4, seg: 5, flat: 0.5, up: [0, 0, 1] }), { c: '#f3ecdb', skin: B.chest, ink: false });
  }
}

// ======================================================================
// Kafa: yüz + saç + başlık
// ======================================================================

const HEAD_M = {
  m: [[1.293, 0, 0, -0.045], [1.297, 0.07, 0.055, -0.052, 2.4], [1.32, 0.12, 0.1, -0.046, 2.6], [1.365, 0.158, 0.147, -0.025, 2.5], [1.42, 0.178, 0.172, -0.012, 2.3], [1.48, 0.19, 0.187, -0.002, 2.1], [1.54, 0.195, 0.193, 0.004], [1.6, 0.188, 0.188, 0.008], [1.65, 0.163, 0.166, 0.01], [1.69, 0.118, 0.122, 0.012], [1.715, 0.062, 0.065, 0.012], [1.724, 0, 0, 0.012]],
  f: [[1.312, 0, 0, -0.066], [1.316, 0.045, 0.04, -0.07], [1.336, 0.09, 0.083, -0.058], [1.376, 0.138, 0.134, -0.032], [1.43, 0.172, 0.168, -0.014], [1.485, 0.187, 0.184, -0.003], [1.54, 0.192, 0.19, 0.004], [1.6, 0.186, 0.186, 0.008], [1.65, 0.162, 0.165, 0.01], [1.69, 0.118, 0.122, 0.012], [1.715, 0.062, 0.065, 0.012], [1.724, 0, 0, 0.012]],
  skull: [[1.3, 0, 0, -0.05], [1.304, 0.06, 0.05, -0.056, 2.5], [1.325, 0.1, 0.088, -0.05, 2.6], [1.365, 0.122, 0.122, -0.042, 2.6], [1.405, 0.142, 0.145, -0.032, 2.3], [1.445, 0.178, 0.172, -0.014], [1.49, 0.194, 0.188, -0.002], [1.55, 0.2, 0.197, 0.006], [1.61, 0.192, 0.192, 0.01], [1.66, 0.165, 0.168, 0.012], [1.7, 0.112, 0.116, 0.014], [1.722, 0.05, 0.052, 0.014], [1.73, 0, 0, 0.014]],
};

const H = mat([0, HEAD_Y * (1 - HEAD_S), 0], [0, 0, 0], HEAD_S); // kafa büyütme (HEAD_Y sabit kalır)

function head(kit, rig, ch) {
  const { f } = rig;
  const skull = ch === 'bones';
  const rings = HEAD_M[skull ? 'skull' : f ? 'f' : 'm'];
  const front = frontOf(rings);
  const put = (g, { p, r, s, m, skin = B.head, ...o } = {}) => kit.add(g, { ...o, skin, m: H.clone().multiply(m ?? mat(p, r, s)) });
  const two = (g, { p, r, s, skin, ...o } = {}) => {
    const m = mat(p, r, s);
    put(g, { ...o, skin: skin?.(1), m });
    put(g, { ...o, skin: skin?.(-1), m: MIRROR.clone().multiply(m) });
  };
  const E = EYE;
  // Yanak allığı, göz çukuru gölgesi (H uzayından geri çevrilmiş konum)
  const face = (fn) => (c, x, y, z, nx, ny, nz) => fn(c, x / HEAD_S, HEAD_Y + (y - HEAD_Y) / HEAD_S, z / HEAD_S, nx, ny, nz);
  put(loft(rings, 16), {
    tag: skull ? T.own + DEC * 2 : T.skin + DEC * 3,
    c: skull ? '#fff6e2' : '#fff',
    dense: 1,
    paint: face((c, x, y, z) => {
      if (z > -0.04) return;
      const ax = Math.abs(x);
      if (skull) {
        // Çökük yanaklar ve şakaklar
        const d = Math.hypot((ax - 0.135) / 0.05, (y - 1.405) / 0.04);
        c.multiplyScalar(1 - 0.5 * ss(1.3, 0.2, d));
        const e = Math.hypot((ax - E.x) / 0.095, (y - E.y) / 0.11);
        c.multiplyScalar(1 - 0.35 * ss(1.15, 0.75, e));
      } else {
        const d = Math.hypot((ax - 0.115) / 0.05, (y - 1.425) / 0.034);
        const k = ss(1.35, 0.2, d) * (f ? 0.5 : 0.34);
        c.g *= 1 - k * 0.62;
        c.b *= 1 - k * 0.56;
        const e = Math.hypot((ax - E.x) / 0.09, (y - E.y) / 0.1);
        const q = ss(1.15, 0.8, e) * 0.2;
        c.r *= 1 - q * 0.6;
        c.g *= 1 - q;
        c.b *= 1 - q * 0.85;
        if (ch === 'max' && !f) {
          // Kirli sakal gölgesi
          const s = ss(1.415, 1.36, y + ax * 0.12) * 0.3;
          c.multiplyScalar(1 - s);
        }
      }
    }),
  });

  // --- Gözler ---
  if (skull) {
    two(puff(0.128, 0.15, 0.05, { e: 2.2, ev: 2.2, seg: 12, rows: 6 }), { p: [E.x, E.y, front(E.x, E.y) + 0.006], r: [0.05, 0.36, 0.12], c: '#2a2130', flat: true });
  } else {
    two(dome(E.r * 2, E.r * 2 * E.sy, E.r, 14, 3), { p: [E.x, E.y, E.z], c: '#fffdf6', gloss: 0.25, flat: true });
  }
  const ez = E.z - E.r;
  const iris = (o) => ({ skin: () => B.pupils, ink: false, flat: true, far: true, ...o });
  if (skull) {
    two(dome(0.058, 0.066, 0.008, 12, 2), iris({ p: [E.x - 0.006, E.y - 0.004, ez + 0.0], tag: T.iris, gloss: 2 }));
    two(dome(0.024, 0.03, 0.006, 8, 2), iris({ p: [E.x - 0.006, E.y, ez - 0.008], c: '#fffbe6', gloss: 2 }));
  } else {
    two(dome(0.066, 0.08, 0.009, 13, 2), iris({ p: [E.x - 0.007, E.y - 0.003, ez + 0.002], tag: T.iris, paint: (c, x, y, z) => c.multiplyScalar(z > (ez + 0.0005) * HEAD_S ? 0.3 : 1.15) }));
    two(dome(0.036, 0.046, 0.006, 10, 2), iris({ p: [E.x - 0.008, E.y - 0.002, ez - 0.005], c: '#191320' }));
    // Parıltı iki gözde de aynı yanda (ışık tek yönden gelir)
    for (const sx of [1, -1]) {
      put(dome(0.022, 0.026, 0.0045, 8, 2), { p: [sx * (E.x - 0.008) + 0.014, E.y + 0.02, ez - 0.0095], c: '#ffffff', gloss: 2, skin: B.pupils, ink: false, flat: true });
      put(dome(0.01, 0.012, 0.003, 6, 1), { p: [sx * (E.x - 0.008) - 0.013, E.y - 0.02, ez - 0.0085], c: '#ffffff', gloss: 2, skin: B.pupils, ink: false, flat: true });
    }
  }
  // Göz kapağı: gözün üst yarısını saran kabuk (Animator döndürür)
  {
    const r = E.r * 1.07;
    const lid = loft([[-0.0005, r * 0.9, r * 0.9], [-0.001, r, r], [r * 0.3, r * 0.954, r * 0.954], [r * 0.6, r * 0.8, r * 0.8], [r * 0.85, r * 0.527, r * 0.527], [r, 0]].map(([y, ...q]) => [y * E.sy, ...q]), 12);
    two(lid, { p: [E.x, E.y, E.z], skin: () => B.lids, tag: skull ? T.own : T.skin, c: skull ? '#cfc4ae' : f ? '#e2b9b4' : '#dfc1b0', dense: 1, ink: true });
  }
  if (f && !skull) {
    // Kirpikler
    for (const [a, l] of [[0.42, 0.036], [0.78, 0.034], [1.12, 0.026]]) {
      const x = Math.cos(a) * 0.062;
      const y = Math.sin(a) * 0.076;
      two(tube([[x, y, 0], [x + Math.cos(a) * l * 0.8, y + Math.sin(a) * l * 0.55, 0.004], [x + Math.cos(a) * l * 1.1, y + Math.sin(a) * l * 1.15, 0.008]], [0.009, 0.006, 0], { n: 3, seg: 4 }), { p: [E.x, E.y, E.z - 0.03], c: '#2a1d28', ink: false, flat: true });
    }
  }
  // Kaşlar
  const bw = f ? 0.72 : ch === 'max' ? 1.35 : 1.05;
  for (const sx of [1, -1]) {
    put(tube([[-0.05 * sx, -0.004, 0.006], [0, 0.008 * (f ? 1.6 : 1), -0.004], [0.052 * sx, -0.012, 0.022]], [0.011 * bw, 0.0135 * bw, 0.005], { n: 3, seg: 5, flat: 0.7, up: [0, 0, 1] }), {
      p: [0.08 * sx, 1.608, front(0.08, 1.608) - 0.004], skin: sx > 0 ? B.browR : B.browL, tag: skull ? T.own : T.hair, c: skull ? '#3a2f40' : '#8d8088', ink: !f,
    });
  }

  // --- Burun, kulak, ağız ---
  const MOUTH = skull ? '#2a2130' : '#6e2a30';
  if (skull) {
    two(puff(0.022, 0.044, 0.02, { e: 2, ev: 1.7, seg: 7, rows: 5 }), { p: [0.012, 1.437, front(0.01, 1.437) - 0.0], r: [0, 0.1, -0.22], c: '#2a2130', ink: false, flat: true });
    // Dişler: sıra sıra tombul
    put(drape(puff(0.17, 0.062, 0.012, { e: 3, ev: 3, seg: 12, rows: 4 }), front, 0, 1.372), { p: [0, 1.372, 0.002], c: '#3a2f40', ink: false, flat: true, skin: B.mouth });
    for (let i = -3; i <= 3; i++) for (const dy of [0.0145, -0.0145]) {
      const x = i * 0.022;
      const y = 1.372 + dy - (1 - Math.abs(i) / 3) * 0.004;
      put(puff(0.02, 0.027, 0.014, { e: 3.5, ev: 3.5, seg: 6, rows: 3 }), { p: [x, y, front(x, y) - 0.007], c: '#fff8e6', ink: false, flat: true, skin: B.mouth });
    }
  } else {
    put(puff(f ? 0.04 : ch === 'max' ? 0.066 : 0.052, f ? 0.036 : 0.05, f ? 0.045 : 0.06, { e: 2, ev: 2, seg: 10, rows: 7 }), { p: [0, 1.452, front(0, 1.452) - (f ? 0.008 : 0.014)], tag: T.skin, c: '#f7cfc4', dense: 1 });
    two(puff(0.036, 0.082, 0.055, { e: 2.2, ev: 2.2, seg: 8, rows: 6 }), { p: [0.196, 1.492, 0.012], r: [0, -0.3, -0.12], tag: T.skin, c: '#fbe4dc', dense: 1 });
    two(puff(0.018, 0.046, 0.028, { e: 2, ev: 2, seg: 7, rows: 5 }), { p: [0.21, 1.492, 0.002], r: [0, -0.3, -0.12], tag: T.skin, c: '#c98d80', ink: false });
    // Gülümseme
    const my = f ? 1.402 : 1.4;
    const smile = drape(arc(f ? 0.04 : 0.052, f ? 0.0085 : 0.0065, Math.PI * 1.1, Math.PI * 1.9, { n: 6, seg: 5, ry: f ? 0.022 : 0.026 }), front, 0, my);
    put(smile, { p: [ch === 'ziggy' ? 0.012 : 0, my, -0.002], c: f ? (ch === 'roxy' ? '#d23d6e' : '#c4525e') : MOUTH, ink: false, flat: true, skin: B.mouth });
    if (f) put(drape(puff(0.05, 0.014, 0.012, { seg: 8, rows: 4 }), front, 0, 1.374), { p: [0, 1.374, 0], tag: T.skin, c: '#d9a097', ink: false, skin: B.mouth });
  }
  // Bağıran ağız (ateş ederken / vurulunca büyür)
  {
    const y = 1.38;
    put(drape(puff(0.088, 0.066, 0.018, { e: 2.3, ev: 2.2, seg: 10, rows: 4 }), front, 0, y), { p: [0, y, -0.002], c: '#4c1620', skin: B.shout, ink: false, flat: true });
    if (!skull) {
      put(drape(puff(0.066, 0.016, 0.012, { e: 4, ev: 3, seg: 8, rows: 4 }), front, 0, y + 0.02), { p: [0, y + 0.02, -0.008], c: '#fffaf0', skin: B.shout, ink: false, flat: true });
      put(drape(puff(0.05, 0.024, 0.012, { e: 2, ev: 2, seg: 8, rows: 4 }), front, 0, y - 0.018), { p: [0, y - 0.018, -0.008], c: '#e2707a', skin: B.shout, ink: false, flat: true });
    }
  }
  // Ölünce: X gözler
  for (const sx of [1, -1]) for (const d of [1, -1]) {
    put(tube([[-0.04, -0.048 * d, 0.008], [0, 0, -0.006], [0.04, 0.048 * d, 0.008]], 0.0115, { n: 2, seg: 4 }), { p: [sx * (E.x + 0.002), E.y, ez - 0.004], c: skull ? '#fff2c8' : '#2a1d28', gloss: skull ? 2 : 0, skin: B.dead, ink: false, flat: true });
  }

  ({ max, ziggy, roxy, bones })[ch](put, two, f, front);
}

/** Kafa parçasını kendi yüksekliğinde (cy) öne / arkaya yatır: { p, r } */
const tilt = (a, cy, dz = 0, dy = 0) => ({ p: [0, cy * (1 - Math.cos(a)) + dy, -cy * Math.sin(a) + dz], r: [a, 0, 0] });

const hairPaint = (c, x, y, z, nx, ny) => c.multiplyScalar(0.84 + 0.26 * ss(-0.7, 0.9, ny));
const HAIR = { tag: T.hair, tex: 'wood', dense: 3, paint: hairPaint };

/** Kafanın arkasını ve tepesini saran saç kabuğu */
const cap = (y0, g = 0.012, back = 0.03, r = 1, hat = false) =>
  loft([[y0, 0, 0, 0.06], [y0 + 0.006, 0.12, 0.09, 0.066], [y0 + 0.035, 0.172 * r, 0.14, 0.058], [y0 + 0.09, 0.196 * r + g, 0.185, back + 0.014], [1.56, 0.197 * r + g, 0.193 + g, back], [1.62, 0.186 * r + g, 0.186 + g, back - 0.006], [1.67, 0.152 + g, 0.155 + g, back - 0.012], [1.712, 0.095 + g, 0.1 + g, back - 0.016], [1.738, 0, 0, back - 0.018]].slice(0, hat ? 6 : 9), 14);

function max(put, two, f) {
  // Kaptan şapkası: siperlik + şerit + kabarık tepe + yıldız
  const on = tilt(-0.1, 1.65, -0.022, 0.008);
  put(loft([[1.575, 0.19, 0.19, 0.004], [1.58, 0.212, 0.212, 0.004], [1.632, 0.21, 0.21, 0.006], [1.64, 0.19, 0.19, 0.006]], 16), { ...on, tag: T.dark, tex: 'fabric', dense: 3 });
  put(loft([[1.628, 0.2, 0.2, 0.004], [1.645, 0.214, 0.214, 0.004], [1.685, 0.262, 0.266, -0.006], [1.715, 0.27, 0.276, -0.008], [1.742, 0.246, 0.25, -0.004], [1.757, 0.15, 0.15, 0], [1.752, 0, 0, 0]], 16), { ...on, tag: T.hat, tex: 'fabric', dense: 2 });
  put(loft([[1.6, 0.214, 0.214, 0.004], [1.602, 0.22, 0.22, 0.004], [1.614, 0.22, 0.22, 0.004], [1.616, 0.214, 0.214, 0.004]], 16), { ...on, c: '#e9bd4c', tex: 'metal', gloss: 0.7, ink: false });
  put(puff(0.33, 0.026, 0.2, { e: 2.5, ev: 2.4, seg: 14, rows: 5 }), { p: [0, 1.566, -0.232], r: [-0.4, 0, 0], c: '#2b2733', tex: 'metal', gloss: 0.9 });
  put(puff(0.096, 0.09, 0.024, { e: 2.2, ev: 2.2, seg: 9, rows: 5 }), { p: [0, 1.668, -0.28], r: [-0.5, 0, 0], tag: T.dark, tex: 'metal' });
  put(star(0.046, 0.022, 0.018), { p: [0, 1.662, -0.297], r: [-0.5, Math.PI, 0], c: '#ffd65a', tex: 'metal', gloss: 1 });
  if (f) {
    // Küt kesim kızıl saç + yandan perçem
    put(cap(1.33, 0.018, 0.04, 1.06, true), { ...HAIR });
    two(tube([[0.165, 1.6, -0.09], [0.2, 1.5, -0.09], [0.196, 1.4, -0.075], [0.158, 1.345, -0.095]], [0.03, 0.044, 0.044, 0.008], { n: 6, seg: 7, flat: 0.8, up: [1, 0, 0] }), HAIR);
    put(tube([[0.05, 1.605, -0.165], [-0.03, 1.59, -0.192], [-0.11, 1.565, -0.17], [-0.17, 1.5, -0.12]], [0.022, 0.03, 0.03, 0.005], { n: 6, seg: 7, flat: 0.7, up: [0, 0, 1] }), HAIR);
  } else {
    put(cap(1.42, 0.004, 0.032, 1, true), { ...HAIR });
    // Favori + pala bıyık
    two(tube([[0.19, 1.57, -0.035], [0.19, 1.48, -0.045], [0.176, 1.42, -0.062]], [0.02, 0.022, 0.008], { n: 4, seg: 6, flat: 0.7, up: [1, 0, 0] }), HAIR);
    two(tube([[0.004, 1.424, -0.206], [0.045, 1.414, -0.2], [0.085, 1.408, -0.178], [0.118, 1.432, -0.156]], [0.017, 0.025, 0.018, 0.003], { n: 7, seg: 7, flat: 0.85, up: [0, 0, 1] }), HAIR);
  }
}

function ziggy(put, two, f) {
  // Yıldırım saçlar: kırık çizgili, sivri tutamlar
  const zig = (p, dir, len, r, bend = 0.03) => {
    const d = new THREE.Vector3(...dir).normalize();
    const s = new THREE.Vector3(d.y, -d.x, 0.2).normalize().multiplyScalar(bend);
    const at = (t, k) => [p[0] + d.x * len * t + s.x * k, p[1] + d.y * len * t + s.y * k, p[2] + d.z * len * t + s.z * k];
    return tube([at(0, 0), at(0.36, 1), at(0.5, -0.5), at(1, 0.7)], [r, r * 0.9, r * 0.78, 0], { sharp: true, seg: 6, flat: 0.7, up: [0, 0, 1], caps: false });
  };
  const blonde = { ...HAIR, paint: (c, x, y, z, nx, ny) => c.multiplyScalar(0.72 + 0.34 * ss(1.55, 1.9, y) + 0.12 * ss(-0.5, 0.8, ny)) };
  put(cap(f ? 1.36 : 1.4, 0.008, 0.034), { ...HAIR });
  if (f) {
    // İki yanda çatal şimşek örgü
    for (const sx of [1, -1]) {
      put(puff(0.07, 0.07, 0.07), { p: [sx * 0.19, 1.63, 0.05], tag: T.accent, tex: 'fabric' });
      put(zig([sx * 0.2, 1.65, 0.05], [sx * 0.8, 0.75, 0.15], 0.24, 0.062, 0.03 * sx), blonde);
      put(zig([sx * 0.2, 1.63, 0.06], [sx * 1, 0.05, 0.3], 0.21, 0.052, -0.026 * sx), blonde);
      put(zig([sx * 0.2, 1.62, 0.06], [sx * 0.7, -0.75, 0.3], 0.2, 0.046, 0.022 * sx), blonde);
    }
    for (const [x, l] of [[-0.09, 0.12], [-0.02, 0.14], [0.06, 0.12]]) put(zig([x, 1.665, -0.12], [x * 2.2, -0.5, -0.62], l, 0.04, 0.012), blonde);
  } else {
    for (const [x, z, dx, dy, dz, l, r] of [
      [0, -0.06, 0.02, 1, -0.32, 0.27, 0.075], [-0.085, -0.03, -0.45, 1, -0.2, 0.25, 0.066], [0.085, -0.03, 0.45, 1, -0.2, 0.25, 0.066],
      [-0.14, 0.03, -1, 0.75, 0, 0.21, 0.058], [0.14, 0.03, 1, 0.75, 0, 0.21, 0.058],
      [0, 0.06, 0, 1, 0.4, 0.26, 0.076], [-0.09, 0.1, -0.6, 0.7, 0.75, 0.21, 0.064], [0.09, 0.1, 0.6, 0.7, 0.75, 0.21, 0.064], [0, 0.15, 0, 0.25, 1, 0.17, 0.062],
    ]) put(zig([x, 1.655 - Math.abs(x) * 0.4 - Math.max(0, z) * 0.35, z], [dx, dy, dz], l, r, 0.024 * (x < 0 ? -1 : 1)), blonde);
  }
  // Alındaki gözlük: kayış + iki cam
  put(loft([[1.585, 0.18, 0.18, 0.02], [1.588, 0.207, 0.21, 0.018], [1.618, 0.204, 0.207, 0.018], [1.621, 0.18, 0.18, 0.02]], 16), { tag: T.dark, tex: 'fabric', dense: 3 });
  const lens = loft([[-0.03, 0.05, 0.05], [-0.02, 0.066, 0.066], [0.02, 0.064, 0.064], [0.032, 0.052, 0.052], [0.024, 0.046, 0.046], [0.024, 0]], 14);
  two(lens, { p: [0.074, 1.628, -0.196], r: [-Math.PI / 2 + 0.22, 0, -0.3], c: '#4a4658', tex: 'metal', gloss: 0.6 });
  two(dome(0.096, 0.096, 0.016, 12, 3), { p: [0.079, 1.633, -0.215], r: [0.22, -0.3, 0], tag: T.accent, gloss: 1, ink: false, flat: true, paint: (c, x, y) => c.multiplyScalar(0.8 + 0.5 * ss(1.61, 1.7, y)) });
  put(puff(0.05, 0.024, 0.03), { p: [0, 1.63, -0.212], c: '#4a4658', tex: 'metal' });
}

function roxy(put, two, f) {
  // Saç bandı + arkada savrulan uçlar
  if (f) put(tube([[0.207, 1.5, 0.0], [0.214, 1.61, -0.012], [0.158, 1.712, -0.03], [0, 1.758, -0.04], [-0.158, 1.712, -0.03], [-0.214, 1.61, -0.012], [-0.207, 1.5, 0.0]], 0.021, { n: 9, seg: 5, flat: 0.5, up: [0, 0, 1] }), { tag: T.accent, tex: 'fabric', dense: 3 });
  else put(loft([[1.583, 0.186, 0.184, 0.012], [1.586, 0.213, 0.208, 0.012], [1.642, 0.204, 0.201, 0.012], [1.645, 0.17, 0.17, 0.012]], 16), { ...tilt(0.12, 1.61, -0.012), tag: T.accent, tex: 'fabric', dense: 3 });
  put(star(f ? 0.04 : 0.032, f ? 0.019 : 0.015, 0.014), { p: f ? [0.135, 1.742, -0.06] : [0, 1.622, -0.226], r: [0, Math.PI, f ? 0.5 : 0.1], c: '#ffd65a', tex: 'metal', gloss: 0.8 });
  if (f) {
    put(cap(1.4, 0.014, 0.034), { ...HAIR });
    // Yüksek, kabarık at kuyruğu
    put(puff(0.082, 0.07, 0.082), { p: [0, 1.7, 0.15], tag: T.accent, tex: 'fabric' });
    put(tube([[0, 1.7, 0.16], [0, 1.77, 0.25], [0, 1.7, 0.35], [0, 1.55, 0.37], [0, 1.4, 0.34], [0, 1.27, 0.38]], [0.045, 0.078, 0.092, 0.084, 0.06, 0], { n: 11, seg: 9, flat: 0.86, up: [0, 0, 1] }), { ...HAIR, skin: B.tail, ink: true });
    put(tube([[0.0, 1.71, 0.19], [0.06, 1.75, 0.27], [0.085, 1.62, 0.34], [0.06, 1.46, 0.4]], [0.01, 0.05, 0.045, 0], { n: 6, seg: 6, up: [0, 0, 1], caps: false }), { ...HAIR, skin: B.tail });
    // Kâkül ve yüzün yanından inen tutamlar
    put(tube([[0.07, 1.7, -0.1], [0.0, 1.69, -0.175], [-0.08, 1.645, -0.195], [-0.155, 1.57, -0.16], [-0.185, 1.5, -0.12]], [0.035, 0.05, 0.05, 0.036, 0], { n: 8, seg: 8, flat: 0.7, up: [0, 0, 1] }), HAIR);
    put(tube([[0.05, 1.705, -0.1], [0.11, 1.68, -0.155], [0.165, 1.61, -0.14], [0.19, 1.52, -0.11]], [0.03, 0.042, 0.034, 0], { n: 7, seg: 7, flat: 0.7, up: [0, 0, 1] }), HAIR);
    two(tube([[0.192, 1.53, -0.06], [0.2, 1.44, -0.075], [0.178, 1.35, -0.09]], [0.022, 0.024, 0], { n: 5, seg: 6, up: [1, 0, 0] }), HAIR);
    // Halka küpe
    two(arc(0.03, 0.0055, 0, Math.PI * 2, { n: 8, seg: 4 }), { p: [0.208, 1.42, 0.01], r: [0, Math.PI / 2, 0], c: '#f4cd62', tex: 'metal', gloss: 1, ink: false });
  } else {
    put(cap(1.44, -0.004, 0.03), { ...HAIR, c: '#a99aa4' });
    // Kabarık, geriye taranmış perçem
    for (const [x, w, l] of [[0, 0.075, 1], [-0.075, 0.06, 0.92], [0.075, 0.06, 0.92]]) {
      put(tube([[x, 1.665, -0.13], [x * 1.1, 1.75 * 1, -0.2 * l], [x * 1.1, 1.8 * 1, -0.12], [x * 0.9, 1.775, 0.02], [x * 0.7, 1.7, 0.14]], [w * 0.7, w, w * 1.02, w * 0.9, 0.01], { n: 9, seg: 8, flat: 0.9, up: [0, 0, 1] }), HAIR);
    }
    // Keçi sakalı + küpe
    put(tube([[0, 1.345, -0.175], [0, 1.31, -0.165], [0, 1.27, -0.15]], [0.03, 0.028, 0], { n: 4, seg: 7, flat: 0.8, up: [0, 0, 1] }), HAIR);
    put(puff(0.022, 0.022, 0.022, { seg: 7, rows: 5 }), { p: [0.212, 1.452, 0.0], c: '#f4cd62', tex: 'metal', gloss: 1, ink: false });
    for (const sx of [1, -1]) put(tube([[0, 1.6, 0.2], [sx * 0.05, 1.54, 0.27], [sx * 0.07, 1.43, 0.3]], [0.022, 0.034, 0.024], { n: 5, seg: 6, flat: 0.4, up: [0, 0, 1] }), { tag: T.accent, tex: 'fabric', dense: 3, skin: B.tail });
  }
}

function bones(put, two, f) {
  // Silindir şapka (hafif yamuk) + kurdele
  const hat = (k, p, r) => {
    put(loft([[0, 0.2, 0.2], [0.004, 0.3, 0.3], [0.02, 0.302, 0.302], [0.028, 0.2, 0.2]], 18), { p, r, s: k, tag: T.dark, tex: 'fabric', dense: 3 });
    put(loft([[0.01, 0.198, 0.198], [0.08, 0.186, 0.186], [0.16, 0.19, 0.19], [0.225, 0.208, 0.208], [0.238, 0.196, 0.196], [0.24, 0]], 15), { p, r, s: k, tag: T.dark, tex: 'fabric', dense: 3 });
    put(loft([[0.024, 0.19, 0.19], [0.026, 0.204, 0.204], [0.074, 0.196, 0.196], [0.076, 0.18, 0.18]], 15), { p, r, s: k, tag: T.hat, tex: 'fabric', dense: 3 });
  };
  if (f) {
    // Uzun saç + başın yanında küçük şapka + gül
    put(cap(1.36, 0.014, 0.038, 1.04), { ...HAIR });
    two(tube([[0.13, 1.66, -0.12], [0.196, 1.57, -0.11], [0.212, 1.44, -0.07], [0.2, 1.28, -0.06], [0.17, 1.17, -0.1]], [0.03, 0.046, 0.052, 0.044, 0], { n: 7, seg: 7, flat: 0.8, up: [1, 0, 0] }), HAIR);
    put(tube([[0, 1.6, 0.17], [0, 1.45, 0.22], [0, 1.3, 0.215], [0, 1.16, 0.25]], [0.1, 0.12, 0.1, 0], { n: 8, seg: 9, flat: 0.55, up: [0, 0, 1] }), { ...HAIR, skin: B.tail });
    put(tube([[0.02, 1.7, -0.1], [-0.05, 1.68, -0.17], [-0.12, 1.625, -0.165], [-0.17, 1.55, -0.12]], [0.03, 0.046, 0.04, 0], { n: 7, seg: 7, flat: 0.7, up: [0, 0, 1] }), HAIR);
    put(tube([[0.0, 1.7, -0.1], [0.06, 1.68, -0.165], [0.13, 1.62, -0.15], [0.175, 1.54, -0.115]], [0.03, 0.042, 0.036, 0], { n: 7, seg: 7, flat: 0.7, up: [0, 0, 1] }), HAIR);
    hat(0.56, [0.075, 1.715, 0.01], [0.05, 0, -0.32]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      put(puff(0.044, 0.044, 0.03, { e: 2, ev: 2, seg: 6, rows: 4 }), { p: [-0.135 + Math.cos(a) * 0.028, 1.675 + Math.sin(a) * 0.028, -0.13], r: [0, 0.5, 0], tag: T.accent, dense: 2 });
    }
    put(puff(0.03, 0.03, 0.03, { seg: 7, rows: 5 }), { p: [-0.138, 1.675, -0.146], c: '#ffd65a', ink: false });
  } else {
    hat(1, [0.01, 1.655, 0.012], [0.07, 0, -0.09]);
    put(puff(0.05, 0.13, 0.012, { e: 2, ev: 1.6, seg: 7, rows: 6 }), { p: [0.17, 1.8, -0.09], r: [0.15, 0.95, -0.3], tag: T.accent, tex: 'fabric' });
  }
}

// ======================================================================

// Kontur rengi (doğrusal, ×0.1 kullanılır): ten ve saçta sıcak kahve, kumaşta morumsu koyu
const INK = { 0: [0.08, 0.05, 0.08], [T.skin]: [0.6, 0.18, 0.1], [T.hair]: [0.22, 0.08, 0.08] };

const cache = new Map();

/** Karakter çeşidi: { geo, ink, rig, tris }. Bir kez kurulur, herkes paylaşır */
export function characterModel(ch, g) {
  const key = `${ch}|${g}`;
  let m = cache.get(key);
  if (m) return m;
  const rig = rigFor(g);
  const kit = new Kit();
  body(kit, rig, ch);
  head(kit, rig, ch);
  // Elle gölgeleme: alta bakan yüzler ve bacak arası / koltuk altı koyulaşır, tepeler açılır
  const built = kit.build((c, x, y, z, nx, ny) => {
    let k = 1 - 0.17 * ss(0.05, -0.85, ny) + 0.05 * ss(0.4, 1, ny);
    if (y < 0.8) k *= 1 - 0.22 * ss(0.075, 0.015, Math.abs(x)) * ss(0.35, 0.7, y);
    k *= 0.9 + 0.1 * ss(0, 0.35, y);
    c.r *= k;
    c.g *= k;
    c.b *= Math.min(1.2, k * 1.02 + (1 - k) * 0.12);
  }, (tag) => INK[tag % DEC] ?? INK[0]);
  m = { ...built, rig, tris: built.geo.index.count / 3, inkTris: built.ink.index.count / 3 };
  cache.set(key, m);
  return m;
}

/** Bütün çeşitleri tarayıcı boştayken sırayla kur: ilk rakip görününce takılma olmasın */
export function preloadCharacters() {
  const list = [];
  for (const g of ['m', 'f']) for (const c of ['max', 'ziggy', 'roxy', 'bones']) list.push([c, g]);
  const idle = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 60));
  const next = () => {
    const n = list.shift();
    if (!n) return;
    characterModel(...n);
    idle(next, { timeout: 4000 });
  };
  idle(next, { timeout: 4000 });
}
