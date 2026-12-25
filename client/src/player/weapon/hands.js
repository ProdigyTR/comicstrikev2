import * as THREE from 'three';
import { mergeParts, partsMaterial, hullMaterial } from '../../fx/Toon.js';
import { TEAM_INFO } from '@comic-strike/shared/constants.js';
import { SKIN_TONES, DEFAULT_LOOK, accentFor } from '@comic-strike/shared/looks.js';
import { sausGeo, tubeGeo, tint } from './kit.js';

// ======================================================================
// Birinci şahıs elleri: yarım parmaklı eldiven, ten rengi parmak uçları, kıvrık kollu takım renkli kol.
//
// El "tokalaşma" duruşunda kurulur (sağ el): avuç -X'e bakar, başparmak yukarı (+Y), parmaklar -Z'ye uzanır,
// tutulan cismin ekseni Y'dir ve merkezden geçer. Sol el aynı ağın aynasıdır.
// Her poz (kabza, şarjör, çimdik, düz el...) aynı köşe sayısıyla üretilir; pozlar arasında köşeler
// işlemcide yumuşakça karıştırılır: parmaklar gerçekten açılıp kapanır, ek materyal / çizim gerekmez.
// ======================================================================

const DEG = Math.PI / 180;
// Renk yuvaları (aTag): renkler setLook ile değişir, ağ yeniden kurulmaz
const SKIN = 1, NAIL = 2, GLOVE = 3, PAD = 4, STRAP = 5, SLEEVE = 6, HEM = 7, BUTTON = 8;

// Parmaklar: [y, kalınlık, uzunluk çarpanı, z]
const FINGERS = [
  [0.0305, 0.0106, 1, 0],
  [0.0105, 0.011, 1.08, -0.003],
  [-0.0095, 0.0106, 1.02, -0.001],
  [-0.028, 0.0094, 0.82, 0.004],
];
const LEN = [0.037, 0.025, 0.019];

// Poz: her parmak için eklem açıları (derece) + başparmak yolu
const T_WRAP = [[0.021, 0.021, 0.05], [0.004, 0.036, 0.04], [-0.016, 0.037, 0.018], [-0.026, 0.034, -0.006]];
const T_SIDE = [[0.021, 0.022, 0.05], [0.004, 0.036, 0.036], [-0.013, 0.043, 0.014], [-0.022, 0.045, -0.012]];
const T_OUT = [[0.02, 0.022, 0.05], [0.006, 0.044, 0.04], [-0.002, 0.062, 0.022], [-0.006, 0.073, 0.004]];
const T_PINCH = [[0.021, 0.021, 0.048], [0.004, 0.033, 0.026], [-0.007, 0.034, -0.003], [-0.008, 0.03, -0.026]];
const T_OPEN = [[0.021, 0.021, 0.05], [0.003, 0.04, 0.036], [-0.009, 0.05, 0.012], [-0.013, 0.053, -0.01]];
const POSES = {
  grip: { f: [[26, 74, 60], [28, 76, 62], [30, 76, 62], [34, 74, 60]], t: T_WRAP },
  trigger: { f: [[16, 44, 34], [28, 76, 62], [30, 76, 62], [34, 74, 60]], t: T_WRAP },
  pull: { f: [[18, 62, 46], [28, 76, 62], [30, 76, 62], [34, 74, 60]], t: T_WRAP },
  fore: { f: [[8, 62, 50], [8, 62, 50], [9, 62, 50], [12, 62, 50]], t: T_SIDE },
  mag: { f: [[10, 70, 58], [10, 70, 58], [12, 70, 58], [14, 70, 58]], t: T_SIDE },
  wide: { f: [[4, 46, 42], [2, 46, 42], [4, 46, 42], [8, 48, 42]], t: T_OUT },
  pinch: { f: [[34, 48, 26], [38, 52, 30], [58, 70, 48], [64, 74, 50]], t: T_PINCH },
  hook: { f: [[34, 78, 46], [36, 78, 46], [40, 78, 48], [46, 78, 48]], t: T_OPEN },
  flat: { f: [[4, 8, 6], [2, 8, 6], [4, 8, 6], [8, 10, 8]], t: T_OPEN },
  open: { f: [[12, 28, 22], [14, 30, 24], [18, 34, 26], [24, 38, 28]], t: T_OPEN },
  ball: { f: [[10, 50, 44], [10, 50, 44], [12, 52, 44], [16, 56, 46]], t: T_SIDE },
  can: { f: [[18, 62, 52], [18, 62, 52], [20, 64, 52], [24, 66, 52]], t: T_WRAP },
  cup: { f: [[16, 58, 46], [18, 60, 46], [20, 60, 46], [24, 62, 48]], t: T_SIDE },
  tray: { f: [[2, 18, 20], [0, 18, 20], [2, 20, 22], [8, 24, 24]], t: T_OUT },
};

function finger([y, r, k, z], a, spread) {
  const K = [0.0335, y, z];
  const pts = [K];
  let ang = 0;
  let p = K;
  for (let i = 0; i < 3; i++) {
    ang += a[i] * DEG;
    const l = LEN[i] * k;
    p = [p[0] - Math.sin(ang) * l, p[1] + spread * l * Math.cos(ang), p[2] - Math.cos(ang) * l];
    pts.push(p);
  }
  return { pts, r, ang };
}
const lerp3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

function handParts(name) {
  const P = POSES[name];
  const L = [];
  const add = (g, tag, tex = 'plain', dense = 1, m = {}) => L.push({ g, tag, c: '#ffffff', tex, dense, ...m });
  // Avuç ve el sırtı
  add(sausGeo([[0.022, -0.002, 0.088], [0.0255, -0.001, 0.055], [0.029, 0.001, 0.024], [0.031, 0.002, 0.002]], [[0.0195, 0.0255], [0.0205, 0.0335], [0.019, 0.0405], [0.0135, 0.0395]], { rings: 12, seg: 14 }), GLOVE, 'fabric', 2);
  // Başparmak kökü
  add(sausGeo([[0.021, 0.006, 0.066], [0.0165, 0.018, 0.047], P.t[1]], [0.0165, 0.0165, 0.0128], { rings: 8, seg: 10, up: [1, 0, 0] }), GLOVE, 'fabric', 2);
  FINGERS.forEach((f, i) => {
    const { pts, r, ang } = finger(f, P.f[i], (1.2 - i) * 0.055);
    const back = [pts[0][0] - 0.003, pts[0][1] * 0.96, pts[0][2] + 0.016];
    add(sausGeo([back, pts[0], lerp3(pts[0], pts[1], 0.55), lerp3(pts[0], pts[1], 0.96)], [r * 0.95, r * 1.2, r * 1.14, r * 1.12], { rings: 7, seg: 10, up: [0, 1, 0], cap: 0.6 }), GLOVE, 'fabric', 2);
    add(sausGeo([lerp3(pts[0], pts[1], 0.7), pts[1], pts[2], pts[3]], [r * 0.95, r * 0.97, r * 0.93, r * 0.8], { rings: 10, seg: 9, up: [0, 1, 0] }), SKIN);
    // Tırnak
    const d = [-Math.sin(ang), 0, -Math.cos(ang)];
    const n = [Math.cos(ang), 0, -Math.sin(ang)];
    const c = pts[3].map((v, j) => v - d[j] * 0.001 + n[j] * r * 0.72);
    add(sausGeo([c.map((v, j) => v - d[j] * 0.0045), c.map((v, j) => v + d[j] * 0.0045)], [[0.0022, r * 0.46]], { rings: 2, seg: 6, up: [0, 1, 0], cap: 1.6 }), NAIL);
    // Boğum koruması
    add(sausGeo([[pts[0][0] + r * 0.72, pts[0][1], pts[0][2] + 0.0085], [pts[0][0] + r * 0.8 - Math.sin(P.f[i][0] * DEG) * 0.006, pts[0][1], pts[0][2] - 0.008]], [[0.0052, r * 0.86]], { rings: 3, seg: 8, up: [0, 1, 0], cap: 1.4 }), PAD);
  });
  // Başparmak: eldivenli kök + ten rengi uç
  const t = P.t;
  add(sausGeo([t[0], t[1], lerp3(t[1], t[2], 0.45)], [0.0142, 0.0136, 0.0126], { rings: 7, seg: 10, up: [1, 0, 0], cap: 0.6 }), GLOVE, 'fabric', 2);
  add(sausGeo([lerp3(t[1], t[2], 0.25), t[2], t[3]], [0.0106, 0.0109, 0.0092], { rings: 8, seg: 9, up: [1, 0, 0] }), SKIN);
  // Bilek bandı + tokası
  add(sausGeo([[0.0226, -0.002, 0.076], [0.0218, -0.0025, 0.093]], [[0.0212, 0.0272], [0.0218, 0.0278]], { rings: 3, seg: 14, cap: 0.5 }), STRAP, 'fabric', 3);
  add(sausGeo([[0.0425, -0.002, 0.0765], [0.0425, -0.0025, 0.0915]], [[0.0035, 0.0095]], { rings: 3, seg: 6, cap: 0.6 }), PAD);
  return L;
}

/** Dirseklerin kameraya göre yeri (ekran dışı, altta) */
export const ELBOW = { right: new THREE.Vector3(0.19, -0.4, 0.12), left: new THREE.Vector3(-0.07, -0.46, -0.14), bow: new THREE.Vector3(0.3, -0.42, 0.3), knife: new THREE.Vector3(0.24, -0.42, 0.1) };
const WRIST = new THREE.Vector3(0.0218, -0.0025, 0.09);

function sleeveGeo() {
  const t = tubeGeo([[-0.001, 0.0265], [-0.004, 0.034], [-0.001, 0.0378], [0.008, 0.0392], [0.018, 0.038], [0.0205, 0.0345]].reverse(), 18, true, 0.3);
  const L = [
    { g: sausGeo([[0, 0, 0.004], [0, 0.0005, 0.05], [0, -0.001, 0.085], [0, 0.001, 0.12], [0, 0, 0.17], [0, 0, 0.3], [0, 0, 0.44]], [0.031, 0.0345, 0.0335, 0.0375, 0.039, 0.046, 0.052], { rings: 24, seg: 18, cap: 0 }), tag: SLEEVE, tex: 'fabric', dense: 1 },
    { g: t.main, tag: HEM, tex: 'fabric', dense: 2 },
    { g: sausGeo([[0, 0, -0.016], [0, 0, 0.012]], [0.0245, 0.026], { rings: 3, seg: 14, cap: 0.3 }), tag: SKIN },
    // Kol şeridi (takım rengi koyusu) ve düğme
    { g: sausGeo([[0, 0, 0.098], [0, 0, 0.112]], [0.0366, 0.0382], { rings: 3, seg: 18, cap: 0.12 }), tag: HEM, tex: 'fabric', dense: 2 },
    { g: sausGeo([[0.0375, 0.004, 0.008], [0.0412, 0.004, 0.008]], [0.0052], { rings: 1, seg: 10, cap: 0.4, up: [0, 1, 0] }), tag: BUTTON },
  ];
  if (t.edge) L.push({ g: t.edge, tag: HEM, tex: 'fabric', dense: 2 });
  return mergeParts(L.map((p) => ({ c: '#ffffff', ...p })));
}

const ATTR = ['position', 'normal', 'aSmooth'];
const poseCache = new Map();
/** Pozun köşe dizileri { position, normal, aSmooth } (ilk kullanımda kurulur) */
function poseData(name) {
  if (!poseCache.has(name)) {
    const g = mergeParts(handParts(name));
    poseCache.set(name, { geo: g, ...Object.fromEntries(ATTR.map((a) => [a, g.attributes[a].array])) });
  }
  return poseCache.get(name);
}

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);

/** Avucun ve başparmağın baktığı yönden elin dönüşü. side: 1 sağ, -1 sol */
export function handQuat(palm, thumb, side, out) {
  _x.set(...palm).normalize().multiplyScalar(-side);
  _y.set(...thumb);
  _y.addScaledVector(_x, -_y.dot(_x)).normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/** Tek el + kol. group silah köküne eklenir; sleeve bilekten dirseğe (elbow) kendiliğinden uzanır */
export class Hand {
  constructor(side, parent, sleeve) {
    this.side = side;
    const src = poseData('open').geo;
    const g = (this.geo = src.clone());
    for (const a of ATTR) g.attributes[a].setUsage(THREE.DynamicDrawUsage);
    this.group = new THREE.Group();
    this.group.userData.hand = true;
    const mk = (geo, w) => {
      const m = new THREE.Mesh(geo, partsMaterial('view'));
      const ink = new THREE.Mesh(geo, hullMaterial(w, 'view'));
      ink.name = 'ink';
      m.add(ink);
      m.frustumCulled = ink.frustumCulled = false; // poz değişince sınır küresi eskir
      m.userData.hand = ink.userData.hand = true;
      return m;
    };
    this.mesh = mk(g, 0.0016);
    this.mesh.scale.x = side; // sol el: ayna
    this.group.add(this.mesh);
    this.arm = new THREE.Group();
    this.arm.userData.hand = true;
    this.arm.add(mk(sleeve, 0.0018));
    parent.add(this.group, this.arm);
    this.elbow = ELBOW[side > 0 ? 'right' : 'left'].clone();
    this.pose = 'open';
    this.from = null;
    this.k = 1;
    this.time = 90;
  }

  set visible(v) {
    this.group.visible = this.arm.visible = v;
  }
  get visible() {
    return this.group.visible;
  }

  /** Poza yumuşak geç (ms) */
  setPose(name, ms = 90) {
    if (name === this.pose) return;
    this.pose = name;
    poseData(name);
    if (ms <= 0) {
      for (const a of ATTR) this.geo.attributes[a].array.set(poseData(name)[a]);
      for (const a of ATTR) this.geo.attributes[a].needsUpdate = true;
      this.k = 1;
      return;
    }
    this.from ??= Object.fromEntries(ATTR.map((a) => [a, new Float32Array(this.geo.attributes[a].array.length)]));
    for (const a of ATTR) this.from[a].set(this.geo.attributes[a].array);
    this.k = 0;
    this.time = ms;
  }

  update(dt) {
    if (this.k >= 1) return;
    this.k = Math.min(1, this.k + (dt * 1000) / this.time);
    const e = this.k * this.k * (3 - 2 * this.k);
    const to = poseData(this.pose);
    for (const a of ATTR) {
      const f = this.from[a], t = to[a], o = this.geo.attributes[a].array;
      for (let i = 0; i < o.length; i++) o[i] = f[i] + (t[i] - f[i]) * e;
      this.geo.attributes[a].needsUpdate = true;
    }
  }

  /** Kolu bilekten dirseğe yönelt. rootInv: kamera uzayından silah köküne dönüşüm (dirsek kameraya göre sabittir) */
  aim(rootInv) {
    _w.copy(WRIST);
    _w.x *= this.side;
    _w.applyQuaternion(this.group.quaternion).add(this.group.position);
    this.arm.position.copy(_w);
    _z.copy(this.elbow).applyMatrix4(rootInv).sub(_w);
    const len = _z.length();
    // Bilek çok bükülmesin: kol yönü elin arka yönüne biraz yaklaşır
    _x.copy(Z).applyQuaternion(this.group.quaternion);
    _z.divideScalar(len || 1).addScaledVector(_x, 0.35).normalize();
    this.arm.quaternion.copy(_q.setFromUnitVectors(Z, _z));
    this.arm.scale.set(1, 1, Math.max(0.8, len / 0.36));
  }
}

const _c = new THREE.Color();
/** İki elin ve kolun rengini takıma ve oyuncunun görünümüne göre boya (köşe renkleri; ağ yeniden kurulmaz) */
export function paintHands(geos, look, team) {
  const l = look ?? DEFAULT_LOOK;
  const info = TEAM_INFO[team] ?? TEAM_INFO.red;
  const skin = SKIN_TONES[l.s] ?? SKIN_TONES[1];
  const accent = accentFor(l, team);
  const glove = accent ?? '#575a78';
  const cols = {
    [SKIN]: skin,
    [NAIL]: tint(skin, 0.45),
    [GLOVE]: glove,
    [PAD]: accent ? tint(glove, -0.45) : tint(info.color, 0.12),
    [STRAP]: accent ? tint(glove, -0.4) : '#3a3b54',
    [SLEEVE]: info.color,
    [HEM]: tint(info.color, -0.34),
    [BUTTON]: '#ffe9b8',
  };
  const rgb = Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, _c.set(v).toArray()]));
  for (const g of geos) {
    const tag = g.attributes.aTag.array;
    const c = g.attributes.color.array;
    for (let i = 0; i < tag.length; i++) {
      const v = rgb[tag[i]] ?? rgb[SKIN];
      c[i * 3] = v[0];
      c[i * 3 + 1] = v[1];
      c[i * 3 + 2] = v[2];
    }
    g.attributes.color.needsUpdate = true;
  }
}

/** Sağ + sol el çifti */
export function makeHands(parent) {
  const sleeve = sleeveGeo();
  const right = new Hand(1, parent, sleeve);
  const left = new Hand(-1, parent, sleeve);
  return { right, left, geos: [right.geo, left.geo, sleeve] };
}
export const HAND_POSES = Object.keys(POSES);
