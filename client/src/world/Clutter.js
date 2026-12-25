import * as THREE from 'three';
import { mergeParts, partsMaterial, hullMaterial } from '../fx/Toon.js';

// ======================================================================
// Ufak eşyalar: duvar diplerinde ve yolda duran taş, mantar, kabak, teneke kutu, terlik, somun, zar...
// En çok 30 cm boyundadır; çarpışması yoktur (ayağa takılmaz, mermiyi durdurmaz). Harita dört parçaya bölünür: parça başına 2 çizim.
// ======================================================================

const lathe = (pts, seg = 12) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const cyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n);
const ball = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

/** Kırık yüzlü çakıl */
function pebble(r, rnd, flat = 0.62) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  const a = rnd() * 9;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = r * (1 + 0.16 * Math.sin(x * 3 + a) * Math.sin(z * 3.4 + a * 2) + 0.08 * Math.sin(y * 5 + a));
    p.setXYZ(i, x * k, Math.max(-r * 0.3, y * k * flat), z * k);
  }
  g.computeVertexNormals();
  return g;
}
const pick = (l, rnd) => l[Math.floor(rnd() * l.length)];

/** ad: (rnd) → mergeParts parçaları; zemin y = 0, birim metre */
const ITEMS = {
  stones: (rnd, cols = ['#a79c94', '#8f8791', '#bdb09c']) => Array.from({ length: 2 + Math.floor(rnd() * 3) }, (_, i) => {
    const r = i ? 0.05 + rnd() * 0.05 : 0.11 + rnd() * 0.07;
    const a = rnd() * 6.28;
    return { g: pebble(r, rnd), c: pick(cols, rnd), p: [i ? Math.cos(a) * 0.2 : 0, r * 0.28, i ? Math.sin(a) * 0.2 : 0], r: [0, rnd() * 6, 0], tex: 'rock', dense: 5 };
  }),
  sandstones: (rnd) => ITEMS.stones(rnd, ['#d6b684', '#c29f6d', '#b98f63']),
  iceStones: (rnd) => ITEMS.stones(rnd, ['#a9d4ee', '#d6ecf8', '#8fc3e6']),
  snowPile: (rnd) => Array.from({ length: 3 }, (_, i) => ({ g: pebble(0.2 - i * 0.045, rnd, 0.7), c: '#f3f7fd', p: [i ? (rnd() - 0.5) * 0.36 : 0, 0.03, i ? (rnd() - 0.5) * 0.36 : 0], tex: 'snow' })),
  snowballs: () => [[-0.09, 0.07, 0], [0.09, 0.07, 0.02], [0, 0.07, 0.15], [0.01, 0.19, 0.06]].map((p) => ({ g: ball(0.078), c: '#f6f9ff', p, tex: 'snow' })),
  mushroom: (rnd) => {
    const out = [];
    const cap = pick(['#cf4f3d', '#d98a3d', '#b86a4a'], rnd);
    for (const [x, z, s] of [[0, 0, 1], [0.13, 0.06, 0.66], [-0.09, 0.11, 0.5]]) {
      out.push({ g: lathe([[0, 0], [0.036, 0], [0.026, 0.06], [0.024, 0.12], [0, 0.13]], 9), c: '#f3e6cc', p: [x, 0, z], s });
      out.push({ g: lathe([[0.02, 0.1], [0.098, 0.098], [0.105, 0.115], [0.085, 0.16], [0.045, 0.188], [0, 0.195]], 12), c: cap, p: [x, 0, z], s });
      for (let i = 0; i < 4; i++) out.push({ g: new THREE.OctahedronGeometry(0.017, 1), c: '#fff6e2', p: [x + Math.cos(i * 1.7) * 0.058 * s, 0.176 * s, z + Math.sin(i * 1.7) * 0.058 * s], s: [s, s * 0.6, s] });
    }
    return out;
  },
  pumpkin: (rnd) => {
    const s = 0.8 + rnd() * 0.45;
    const out = [];
    for (let i = 0; i < 8; i++) out.push({ g: ball(0.09, 7, 6), c: i % 2 ? '#e58a35' : '#d97a2b', p: [Math.cos(i * 0.785) * 0.068 * s, 0.1 * s, Math.sin(i * 0.785) * 0.068 * s], s: [s * 0.85, s * 1.08, s * 0.85] });
    out.push({ g: cyl(0.012, 0.022, 0.08, 6), c: '#6f7a3f', p: [0.01, 0.22 * s, 0], r: [0.2, 0, -0.35], tex: 'wood', dense: 6 });
    return out;
  },
  can: (rnd) => {
    const c = pick(['#d2503f', '#4f86b8', '#e0b04a', '#5f9a68'], rnd);
    const up = rnd() < 0.4;
    const m = new THREE.Matrix4().makeRotationZ(up ? 0 : Math.PI / 2).setPosition(0, up ? 0.075 : 0.045, 0);
    return [
      { g: cyl(0.045, 0.045, 0.14, 12), c, m, gloss: 0.5 },
      { g: cyl(0.0465, 0.0465, 0.045, 12), c: '#fff3dc', m },
      { g: cyl(0.036, 0.045, 0.012, 12), c: '#c9ccd6', m: m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.076, 0)), tex: 'metal', dense: 6 },
      { g: cyl(0.045, 0.036, 0.012, 12), c: '#c9ccd6', m: m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.076, 0)), tex: 'metal', dense: 6 },
    ];
  },
  bottle: (rnd) => {
    const lying = rnd() < 0.5;
    const m = new THREE.Matrix4().makeRotationZ(lying ? Math.PI / 2 : 0).setPosition(0, lying ? 0.045 : 0, 0);
    const c = pick(['#5f9a6c', '#8a5a34', '#6f9fb8'], rnd);
    return [
      { g: lathe([[0, 0], [0.043, 0.004], [0.045, 0.13], [0.018, 0.18], [0.017, 0.23], [0.021, 0.235], [0.021, 0.25], [0, 0.25]], 12), c, m, gloss: 0.8 },
      { g: cyl(0.0462, 0.0462, 0.055, 12), c: '#f3e2b8', m: m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.08, 0)) },
    ];
  },
  paperBall: (rnd) => [{ g: pebble(0.055, rnd, 0.95), c: '#f3ead4', p: [0, 0.045, 0] }, { g: pebble(0.04, rnd, 0.95), c: '#e9dcc0', p: [0.16, 0.035, 0.07] }],
  trashBag: (rnd) => {
    const c = pick(['#4a4654', '#3f4a5e', '#55484a'], rnd);
    return [
      { g: lathe([[0, 0], [0.14, 0.01], [0.175, 0.08], [0.15, 0.17], [0.07, 0.235], [0.025, 0.25], [0.05, 0.29], [0.02, 0.285], [0, 0.27]], 11), c, s: [1, 1, 0.86], gloss: 0.4, tex: 'fabric', dense: 1 },
      { g: new THREE.TorusGeometry(0.03, 0.009, 5, 10), c: '#e0b04a', p: [0, 0.25, 0], r: [Math.PI / 2, 0, 0] },
    ];
  },
  pot: (rnd) => {
    const out = [
      { g: lathe([[0, 0], [0.075, 0], [0.1, 0.13], [0.115, 0.132], [0.115, 0.16], [0.095, 0.16], [0.085, 0.14], [0, 0.14]], 12), c: '#b8623f' },
    ];
    for (let i = 0; i < 7; i++) out.push({ g: ball(0.05, 7, 5), c: i % 2 ? '#6fa04f' : '#5a8a48', p: [Math.cos(i * 0.9) * 0.06, 0.19 + (i % 3) * 0.03, Math.sin(i * 0.9) * 0.06], s: [1, 0.8, 1], tex: 'leaves', dense: 6 });
    for (let i = 0; i < 3; i++) out.push({ g: ball(0.022, 6, 5), c: pick(['#f6d25c', '#f29ab8', '#fff4e2'], rnd), p: [Math.cos(i * 2.1) * 0.06, 0.265, Math.sin(i * 2.1) * 0.06] });
    return out;
  },
  bucket: (rnd) => [
    { g: lathe([[0, 0], [0.085, 0], [0.12, 0.2], [0.128, 0.205], [0.128, 0.22], [0.11, 0.22], [0.08, 0.02], [0, 0.02]], 14), c: pick(['#8f95a8', '#5f8bb0', '#c9604a'], rnd), tex: 'metal', dense: 4 },
    { g: new THREE.TorusGeometry(0.122, 0.006, 5, 14, Math.PI), c: '#5a5562', p: [0, 0.2, 0], r: [0.9, 0, 0] },
  ],
  sandals: (rnd) => {
    const c = pick(['#f08a5b', '#5fb0c9', '#e86a8a', '#f2c14e'], rnd);
    const out = [];
    for (const [x, z, a] of [[-0.07, 0, 0.12], [0.07, 0.05, -0.25]]) {
      out.push({ g: cyl(0.05, 0.05, 0.022, 12), c, p: [x, 0.013, z], r: [0, a, 0], s: [0.9, 1, 2.2] });
      out.push({ g: new THREE.TorusGeometry(0.042, 0.007, 5, 10, Math.PI), c: '#fff6e2', p: [x, 0.02, z - 0.03], r: [0, a, 0], s: [0.9, 0.9, 1] });
    }
    return out;
  },
  duck: () => [
    { g: ball(0.09, 12, 9), c: '#f7cf4a', p: [0, 0.07, 0], s: [0.85, 0.75, 1.1], gloss: 0.5 },
    { g: ball(0.058, 11, 8), c: '#f7cf4a', p: [0, 0.165, -0.045], gloss: 0.5 },
    { g: ball(0.026, 8, 5), c: '#ee7d3a', p: [0, 0.155, -0.105], s: [1.1, 0.5, 1] },
    { g: cyl(0.0, 0.03, 0.07, 6), c: '#f7cf4a', p: [0, 0.105, 0.1], r: [0.9, 0, 0] },
    ...[-1, 1].map((s) => ({ g: ball(0.0095, 6, 5), c: '#33262f', p: [s * 0.03, 0.18, -0.09] })),
  ],
  starfish: (rnd) => Array.from({ length: 5 }, (_, i) => ({ g: cyl(0.005, 0.034, 0.12, 6), c: pick(['#ee8a5b', '#e8705f'], rnd), p: [Math.cos(i * 1.2566) * 0.055, 0.016, Math.sin(i * 1.2566) * 0.055], r: [Math.PI / 2, 0, i * 1.2566 - Math.PI / 2], s: [1, 1, 0.55] })),
  skull: () => [
    { g: ball(0.09, 11, 8), c: '#f1e6cd', p: [0, 0.085, 0.03], s: [0.9, 0.8, 1] },
    { g: cyl(0.035, 0.055, 0.15, 9), c: '#ead9b8', p: [0, 0.055, -0.09], r: [-1.35, 0, 0] },
    ...[-1, 1].map((s) => ({ g: ball(0.022, 7, 6), c: '#4a3a3a', p: [s * 0.045, 0.1, -0.045] })),
    ...[-1, 1].map((s) => ({ g: cyl(0.006, 0.022, 0.19, 7), c: '#d8c39a', p: [s * 0.16, 0.145, 0.05], r: [0, 0, -s * 1.15] })),
  ],
  cactus: (rnd) => {
    const s = 0.85 + rnd() * 0.3;
    const out = [
      { g: new THREE.CapsuleGeometry(0.055, 0.17, 4, 9), c: '#6f9a55', p: [0, 0.14 * s, 0], s, tex: 'fabric', dense: 2 },
      { g: new THREE.CapsuleGeometry(0.03, 0.06, 3, 8), c: '#7ba85d', p: [0.085 * s, 0.16 * s, 0], r: [0, 0, -0.25], s },
      { g: new THREE.CapsuleGeometry(0.026, 0.045, 3, 8), c: '#7ba85d', p: [-0.078 * s, 0.13 * s, 0], r: [0, 0, 0.3], s },
      { g: ball(0.026, 7, 5), c: '#f08ab0', p: [0, 0.285 * s, 0], s: [1.2, 0.7, 1.2] },
    ];
    return out;
  },
  bolts: (rnd) => {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const a = rnd() * 6.28;
      const p = [Math.cos(a) * 0.12, 0.02, Math.sin(a) * 0.12];
      if (i % 2) out.push({ g: new THREE.TorusGeometry(0.032, 0.015, 5, 6), c: '#a9a5b5', p, r: [Math.PI / 2, 0, a], tex: 'metal', dense: 6 });
      else out.push({ g: cyl(0.013, 0.013, 0.1, 7), c: '#8f8b9b', p, r: [Math.PI / 2, 0, a], tex: 'metal', dense: 6 }, { g: cyl(0.028, 0.028, 0.022, 6), c: '#c2a05a', p: [p[0] - Math.sin(a) * 0.05, 0.02, p[2] + Math.cos(a) * 0.05], r: [Math.PI / 2, 0, a], tex: 'metal', dense: 6 });
    }
    return out;
  },
  gear: (rnd) => {
    const c = pick(['#a8703f', '#8f8b9b', '#c2a05a'], rnd);
    const out = [{ g: new THREE.TorusGeometry(0.1, 0.03, 6, 14), c, p: [0, 0.03, 0], r: [Math.PI / 2, 0, 0], tex: 'metal', dense: 5 }];
    for (let i = 0; i < 9; i++) out.push({ g: box(0.045, 0.05, 0.04), c, p: [Math.cos(i * 0.698) * 0.14, 0.03, Math.sin(i * 0.698) * 0.14], r: [0, -i * 0.698, 0], tex: 'metal', dense: 5 });
    return out;
  },
  toolbox: (rnd) => {
    const c = pick(['#c9503f', '#e0a23f', '#4f86b8'], rnd);
    return [
      { g: box(0.34, 0.14, 0.17), c, p: [0, 0.07, 0], tex: 'metal', dense: 3 },
      { g: box(0.35, 0.03, 0.18), c: '#4a4654', p: [0, 0.15, 0], tex: 'metal', dense: 3 },
      { g: new THREE.TorusGeometry(0.06, 0.011, 5, 10, Math.PI), c: '#4a4654', p: [0, 0.16, 0] },
      ...[-0.1, 0.1].map((x) => ({ g: box(0.03, 0.045, 0.012), c: '#f0d58a', p: [x, 0.125, 0.09] })),
    ];
  },
  cable: (rnd) => {
    const c = pick(['#e0863f', '#4f86b8', '#4a4654'], rnd);
    return [0, 1, 2].map((i) => ({ g: new THREE.TorusGeometry(0.12 - i * 0.012, 0.015, 5, 16), c, p: [i * 0.012, 0.016 + i * 0.027, (i - 1) * 0.014], r: [Math.PI / 2, 0, i] }));
  },
  cup: (rnd) => {
    const lying = rnd() < 0.4;
    const m = new THREE.Matrix4().makeRotationZ(lying ? 1.48 : 0).setPosition(0, lying ? 0.036 : 0, 0);
    return [
      { g: lathe([[0, 0], [0.028, 0], [0.039, 0.1], [0, 0.1]], 11), c: '#fff6e2', m },
      { g: lathe([[0.0335, 0.03], [0.0365, 0.028], [0.0395, 0.068], [0.0365, 0.07]], 11), c: '#b87a4a', m },
      { g: lathe([[0, 0.112], [0.036, 0.11], [0.043, 0.1], [0.043, 0.094], [0, 0.094]], 11), c: '#6d4a3a', m },
    ];
  },
  noodleBox: () => [
    { g: new THREE.CylinderGeometry(0.095, 0.062, 0.13, 4, 1), c: '#fff3dc', p: [0, 0.065, 0], r: [0, Math.PI / 4, 0] },
    { g: new THREE.CylinderGeometry(0.0965, 0.0855, 0.045, 4, 1), c: '#d9503f', p: [0, 0.1, 0], r: [0, Math.PI / 4, 0] },
    ...[0, 1].map((i) => ({ g: cyl(0.005, 0.005, 0.22, 5), c: '#d9a55c', p: [0.02 + i * 0.022, 0.19, 0.01], r: [0.25, 0, -0.35 - i * 0.1] })),
  ],
  glowstick: (rnd) => [{ g: new THREE.CapsuleGeometry(0.013, 0.17, 3, 7), c: pick(['#5ff0cf', '#ff7dc4', '#ffd166'], rnd), p: [0, 0.015, 0], r: [0, 0, Math.PI / 2], gloss: 2 }],
  marbles: (rnd) => [[0, 0, 0.13], [0.24, 0.1, 0.09], [-0.12, 0.24, 0.075]].map(([x, z, r]) => ({ g: ball(r, 16, 11), c: pick(['#4f9fd0', '#e0604c', '#6fb46a', '#f0b43f', '#9a7fd0'], rnd), p: [x, r, z], gloss: 0.9 })),
  die: () => {
    const out = [{ g: box(0.26, 0.26, 0.26), c: '#fff6e2', p: [0, 0.13, 0], gloss: 0.4 }];
    const dot = (p, r) => out.push({ g: cyl(0.026, 0.026, 0.006, 9), c: '#d9503f', p, r });
    for (const [a, b] of [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]]) dot([a * 0.07, 0.261, b * 0.07], [0, 0, 0]);
    for (const [a, b] of [[-1, -1], [1, 1], [0, 0]]) dot([a * 0.07, 0.13 + b * 0.07, 0.131], [Math.PI / 2, 0, 0]), dot([-0.131, 0.13 + b * 0.07, a * 0.07], [0, 0, Math.PI / 2]);
    for (const b of [-1, 1]) dot([b * 0.07, 0.13 + b * 0.07, -0.131], [Math.PI / 2, 0, 0]), dot([0.131, 0.13 + b * 0.07, b * 0.07], [0, 0, Math.PI / 2]);
    return out;
  },
  crayon: (rnd) => {
    const c = pick(['#d9503f', '#4f86b8', '#5f9a4c', '#f0b43f', '#8a5bc0'], rnd);
    const r = [0, 0, Math.PI / 2];
    return [{ g: cyl(0.06, 0.06, 0.62, 12), c, p: [0, 0.06, 0], r }, { g: cyl(0.0615, 0.0615, 0.4, 12), c: '#fff1d6', p: [0.03, 0.06, 0], r }, { g: cyl(0.02, 0.055, 0.12, 12), c, p: [-0.37, 0.06, 0], r }];
  },
  brick: (rnd) => {
    const c = pick(['#d9503f', '#4f86b8', '#5f9a4c', '#f0b43f'], rnd);
    return [{ g: box(0.4, 0.17, 0.2), c, p: [0, 0.085, 0], gloss: 0.5 }, ...[-0.15, -0.05, 0.05, 0.15].flatMap((x) => [-0.05, 0.05].map((z) => ({ g: cyl(0.032, 0.032, 0.04, 10), c, p: [x, 0.19, z], gloss: 0.5 })))];
  },
  log: (rnd) => [{ g: cyl(0.075, 0.085, 0.42, 10), c: '#8a5b3a', p: [0, 0.08, 0], r: [0, 0, Math.PI / 2], tex: 'wood', dense: 2 }, { g: cyl(0.062, 0.062, 0.425, 10), c: '#e2b980', p: [0, 0.082, 0], r: [0, 0, Math.PI / 2] }, { g: pebble(0.06, rnd), c: '#7fa052', p: [0.06, 0.15, 0.02], tex: 'leaves', dense: 6 }],
};

/** Harita başına: [eşya, adet, yer, yüzey dokuları]  yer: 'edge' duvar dibi · 'open' açıkta */
const PLAN = {
  city: [['can', 12, 'edge', 'asphalt,paving'], ['bottle', 8, 'edge', 'asphalt,paving'], ['trashBag', 9, 'edge', 'asphalt,paving'], ['pot', 9, 'edge', 'paving'], ['paperBall', 7, 'edge', 'asphalt,paving'], ['stones', 9, 'edge', 'asphalt'], ['noodleBox', 4, 'edge', 'asphalt,paving'], ['bucket', 4, 'edge', 'asphalt,paving'], ['can', 5, 'open', 'asphalt']],
  pool: [['sandals', 10, 'edge', 'tile'], ['duck', 6, 'edge', 'tile'], ['bucket', 5, 'edge', 'tile,grass'], ['starfish', 8, 'open', 'tile'], ['bottle', 6, 'edge', 'tile'], ['pot', 12, 'edge', 'tile,grass'], ['stones', 9, 'edge', 'grass'], ['mushroom', 5, 'edge', 'grass']],
  frost: [['snowPile', 26, 'edge', 'snow'], ['snowballs', 9, 'edge', 'snow'], ['iceStones', 14, 'edge', 'snow,ice'], ['stones', 9, 'open', 'snow'], ['log', 6, 'edge', 'snow'], ['bucket', 2, 'edge', 'snow']],
  scrap: [['bolts', 14, 'edge', 'dirt,sand,concrete'], ['gear', 11, 'edge', 'dirt,sand,concrete'], ['toolbox', 7, 'edge', 'dirt,sand,concrete,planks'], ['can', 9, 'edge', 'dirt,sand'], ['sandstones', 24, 'open', 'dirt,sand'], ['bucket', 6, 'edge', 'dirt,sand'], ['cable', 7, 'edge', 'dirt,sand,concrete'], ['cactus', 8, 'edge', 'dirt']],
  sniper: [['sandstones', 34, 'open', 'dirt,sand'], ['sandstones', 14, 'edge', 'dirt,sand'], ['cactus', 24, 'open', 'dirt'], ['cactus', 8, 'edge', 'dirt'], ['skull', 5, 'open', 'dirt,sand'], ['bottle', 5, 'edge', 'dirt,sand,planks']],
  station: [['toolbox', 12, 'edge', 'tech'], ['cable', 14, 'edge', 'tech'], ['bolts', 12, 'edge', 'tech'], ['cup', 9, 'edge', 'tech'], ['can', 7, 'edge', 'tech']],
  office: [['cup', 12, 'edge', 'planks,tile,concrete'], ['paperBall', 16, 'edge', 'planks,tile'], ['pot', 14, 'edge', 'concrete,plaster,tile,planks'], ['stones', 12, 'edge', 'concrete,plaster'], ['toolbox', 2, 'edge', 'tile,planks'], ['can', 6, 'edge', 'concrete,plaster']],
  giant: [['marbles', 10, 'open', 'planks,carpet'], ['die', 7, 'open', 'planks,carpet'], ['crayon', 12, 'open', 'planks,carpet'], ['brick', 14, 'open', 'planks,carpet'], ['duck', 2, 'edge', 'planks,carpet']],
  neoist: [['noodleBox', 12, 'edge', 'asphalt,paving'], ['can', 14, 'edge', 'asphalt,paving'], ['trashBag', 10, 'edge', 'asphalt,paving'], ['glowstick', 16, 'open', 'asphalt,paving'], ['cable', 7, 'edge', 'asphalt,concrete'], ['bolts', 6, 'edge', 'concrete'], ['pot', 5, 'edge', 'paving']],
  archery: [['pumpkin', 18, 'edge', 'grass,dirt'], ['mushroom', 22, 'edge', 'grass'], ['stones', 22, 'open', 'grass,dirt'], ['log', 9, 'edge', 'grass'], ['bucket', 5, 'edge', 'grass,dirt,stone'], ['pumpkin', 8, 'open', 'grass']],
};

/** S: Dressing.surfaces(map). Dönen: grup ya da null */
export function createClutter(map, S) {
  const plan = PLAN[map.id];
  if (!plan) return null;
  const { rnd, ground, hit, all } = S;
  const pads = [...(map.pads ?? []).map((p) => p.c), ...Object.values(map.flags ?? {})].filter((p) => Array.isArray(p) && Number.isFinite(p[0]));
  const faces = [];
  for (const { b } of all) {
    if (b.glass || !b.solid || b.min[1] > 0.4 || b.max[1] < 0.55) continue;
    for (const axis of [0, 2]) {
      const len = b.max[2 - axis] - b.min[2 - axis];
      if (len < 0.8 || len > 150) continue;
      for (const dir of [-1, 1]) {
        const face = dir > 0 ? b.max[axis] : b.min[axis];
        if (Math.abs(face) < (axis === 0 ? map.bounds.x : map.bounds.z) + 0.8) faces.push({ b, axis, dir, face, len });
      }
    }
  }
  let sum = 0;
  const acc = faces.map((f) => (sum += Math.min(f.len, 10)));
  const quads = [[], [], [], []]; // görüş dışındaki çeyrek çizilmesin
  const spots = [];
  const M = new THREE.Matrix4();
  const m2 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [name, count, at, on] of plan) {
    const surf = on.split(',');
    for (let n = 0, tries = 0; n < count && tries < count * 40; tries++) {
      let x;
      let z;
      if (at === 'edge') {
        const r = rnd() * sum;
        const f = faces[acc.findIndex((a) => a >= r)];
        const p = [0, 0, 0];
        p[f.axis] = f.face + f.dir * (0.26 + rnd() * 0.16);
        p[2 - f.axis] = f.b.min[2 - f.axis] + 0.2 + rnd() * (f.len - 0.4);
        [x, , z] = p;
      } else {
        x = (rnd() * 2 - 1) * (map.bounds.x - 0.6);
        z = (rnd() * 2 - 1) * (map.bounds.z - 0.6);
      }
      if (Math.abs(x) > map.bounds.x - 0.2 || Math.abs(z) > map.bounds.z - 0.2) continue;
      if (map.train && Math.abs(z - map.train.z) < 2.2) continue; // ray boş kalsın
      const g = ground(x, z);
      if (!g || !surf.includes(g.tex)) continue;
      if (spots.some((o) => Math.hypot(o[0] - x, o[1] - z) < 1.1) || pads.some((p) => Math.hypot(p[0] - x, p[2] - z) < 1.6)) continue;
      let ok = true;
      for (let i = 0; i < 6 && ok; i++) {
        const ax = x + Math.cos(i * 1.047) * 0.2;
        const az = z + Math.sin(i * 1.047) * 0.2;
        const o = ground(ax, az);
        ok = !!o && Math.abs(o.y - g.y) < 0.03 && !hit(ax, g.y + 0.05, az) && !hit(ax, g.y + 0.3, az);
      }
      if (!ok) continue;
      spots.push([x, z]);
      M.makeRotationY(rnd() * 6.283).setPosition(x, g.y - 0.004, z);
      for (const part of ITEMS[name](rnd)) {
        const s = part.s ?? 1;
        if (part.m) m2.copy(part.m);
        else m2.compose(new THREE.Vector3(...(part.p ?? [0, 0, 0])), q.setFromEuler(e.set(...(part.r ?? [0, 0, 0]))), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
        quads[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)].push({ ...part, m: new THREE.Matrix4().multiplyMatrices(M, m2) });
      }
      n++;
    }
  }
  const root = new THREE.Group();
  root.name = 'clutter';
  root.userData.spots = spots;
  for (const parts of quads) {
    if (!parts.length) continue;
    const geo = mergeParts(parts);
    const mesh = new THREE.Mesh(geo, partsMaterial('world'));
    mesh.castShadow = mesh.receiveShadow = true;
    const ink = new THREE.Mesh(geo, hullMaterial(0.006, 'world'));
    mesh.add(ink);
    for (const o of [mesh, ink]) {
      o.matrixAutoUpdate = false;
      o.raycast = () => {};
    }
    root.add(mesh);
  }
  return root.children.length ? root : null;
}
