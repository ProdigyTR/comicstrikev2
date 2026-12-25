import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MECH_SHAPE } from '@comic-strike/shared/gadgets.js';
import { buildModel } from '../fx/Toon.js';

// ======================================================================
// Fabrikanın robotları: teneke oyuncak gibi yuvarlak hatlı dev mech ve küçük alarm robotları.
// Çarpışma kutuları shared/gadgets.js'teki ölçülerle hesaplanır; buradaki biçimler o kutuları doldurur.
// ======================================================================

const YEL = '#efb54a';
const ORG = '#d9862f';
const DARK = '#4b4664';
const DEEP = '#2b2438';
const GREY = '#9298ac';
const RED = '#d8564a';
const CREAM = '#f5ead0';
const TEAL = '#55bfb0';

export const rbox = (w, h, d, r = 0.12, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (r0, r1, h, seg = 20) => new THREE.CylinderGeometry(r0, r1, h, seg);
export const ball = (rx, ry = rx, rz = rx, seg = 18) => new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)).scale(rx, ry, rz);
export const FWD = [Math.PI / 2, 0, 0]; // silindiri öne çevir

/** Parça listesi: add(geometri, renk, [x,y,z], {r, tex, gloss}) */
export function list() {
  const parts = [];
  const add = (g, c, p = [0, 0, 0], o = {}) => parts.push({ g, c, p, ...o });
  add.both = (g, c, [x, y, z], o = {}) => {
    for (const s of [-1, 1]) add(g, c, [x * s, y, z], o.r ? { ...o, r: [o.r[0], o.r[1] * s, o.r[2] * s] } : o);
  };
  add.done = (width) => {
    const m = buildModel(parts, { width });
    for (const g of new Set(parts.map((q) => q.g))) g.dispose();
    return m;
  };
  return add;
}

/**
 * Dev mech: { body, head, lids: [sol, sağ], eyes: [mesh...], key, legs: [{ boot, thigh }] }
 * Gövdenin merkezi 0; önü +z. Bacak: bot (diziyle birlikte ayağa bağlı) + piston (kalçadan dize uzanır, boyu 1).
 */
export function buildMech(eyeMat) {
  const S = MECH_SHAPE;
  const [bw, bh, bd] = S.BODY;
  const body = new THREE.Group();

  // ---- Gövde: teneke fıçı ----
  let a = list();
  a(rbox(bw, 1.75, bd - 0.1, 0.6, 5), YEL, [0, 0.22, 0], { tex: 'metal' });
  a(rbox(bw - 0.9, 0.62, bd - 0.7, 0.26), DARK, [0, -0.78, 0], { tex: 'metal' });
  a(rbox(bw + 0.06, 0.2, bd - 0.02, 0.09), ORG, [0, -0.34, 0]); // kemer
  a(rbox(2.7, 1.1, 0.34, 0.16), CREAM, [0, 0.32, bd / 2 - 0.08], { tex: 'plain' });
  a(cyl(0.5, 0.54, 0.16, 26), DARK, [-0.62, 0.32, bd / 2 + 0.12], { r: FWD });
  a(cyl(0.38, 0.38, 0.1, 24), '#8ff0df', [-0.62, 0.32, bd / 2 + 0.2], { r: FWD, gloss: 2 }); // enerji camı
  for (let i = 0; i < 3; i++) a(rbox(0.92, 0.12, 0.1, 0.05), DEEP, [0.62, 0.6 - i * 0.25, bd / 2 + 0.1]); // ızgara
  for (let i = 0; i < 3; i++) a(ball(0.075, 0.075, 0.05), [RED, YEL, TEAL][i], [0.36 + i * 0.26, -0.1, bd / 2 + 0.1]);
  a.both(ball(0.06, 0.06, 0.04, 10), GREY, [1.75, 0.85, bd / 2 - 0.13]);
  a.both(ball(0.06, 0.06, 0.04, 10), GREY, [1.75, -0.05, bd / 2 - 0.05]);
  // Yaka
  a(cyl(1.0, 1.2, 0.26, 26), DARK, [0, 1.12, 0.2]);
  // Omuzlar: yarım küre zırh, şerit, top
  a.both(ball(0.78, 0.74, 0.9), RED, [bw / 2 + 0.42, 0.56, 0], { tex: 'metal' });
  a.both(cyl(0.8, 0.82, 0.14, 24), CREAM, [bw / 2 + 0.42, 0.34, 0]);
  a.both(cyl(0.36, 0.42, 0.7, 18), DARK, [bw / 2 + 0.42, 0.02, 0]);
  a.both(cyl(0.3, 0.34, 1.7, 20), GREY, [bw / 2 + 0.45, -0.1, 0.95], { r: FWD, tex: 'metal' });
  a.both(cyl(0.4, 0.4, 0.3, 20), YEL, [bw / 2 + 0.45, -0.1, 1.72], { r: FWD });
  a.both(cyl(0.24, 0.24, 0.04, 18), DEEP, [bw / 2 + 0.45, -0.1, 1.88], { r: FWD });
  a.both(cyl(0.38, 0.38, 0.16, 20), DARK, [bw / 2 + 0.45, -0.1, 0.62], { r: FWD });
  a.both(cyl(0.26, 0.26, 0.42, 16), ORG, [bw / 2 + 0.45, -0.42, 0.4]); // şarjör tamburu
  // Sırt: kazan ve egzozlar
  a(rbox(2.7, 1.35, 0.72, 0.24), GREY, [0, 0.3, -bd / 2 - 0.15], { tex: 'metal' });
  a.both(cyl(0.17, 0.19, 1.25, 16), DARK, [1.0, 1.15, -bd / 2 - 0.12]);
  a.both(cyl(0.25, 0.22, 0.16, 16), RED, [1.0, 1.75, -bd / 2 - 0.12]);
  a(cyl(0.13, 0.13, 0.3, 14), YEL, [0, 0.35, -bd / 2 - 0.62], { r: FWD });
  body.add(a.done(0.028));

  // ---- Kurma anahtarı: uyanınca döner ----
  a = list();
  a(cyl(0.08, 0.08, 0.34, 12), YEL, [0, 0, -0.1], { r: FWD });
  for (const s of [-1, 1]) a(new THREE.TorusGeometry(0.3, 0.095, 10, 22), YEL, [s * 0.36, 0, -0.32]);
  const key = a.done(0.022);
  key.position.set(0, 0.35, -bd / 2 - 0.72);
  body.add(key);

  // ---- Baş ----
  const head = new THREE.Group();
  a = list();
  a(ball(1.02, 0.72, 0.84, 24), YEL, [0, 0.04, 0], { tex: 'metal' });
  a(rbox(1.75, 0.42, 1.3, 0.18), DARK, [0, -0.36, 0.08]);
  for (let i = 0; i < 6; i++) a(rbox(0.19, 0.2, 0.08, 0.035), CREAM, [-0.55 + i * 0.22, -0.36, 0.74]); // dişler
  a.both(cyl(0.4, 0.43, 0.3, 24), GREY, [0.43, 0.12, 0.68], { r: FWD });
  a.both(cyl(0.33, 0.33, 0.06, 24), DEEP, [0.43, 0.12, 0.83], { r: FWD });
  a.both(cyl(0.3, 0.36, 0.22, 20), RED, [1.02, 0.02, 0], { r: [0, 0, Math.PI / 2] });
  a(cyl(0.035, 0.045, 0.7, 10), DARK, [0.5, 0.92, -0.2], { r: [-0.15, 0, -0.16] });
  a(ball(0.12), RED, [0.56, 1.28, -0.25]);
  a(rbox(0.3, 0.16, 1.1, 0.07), ORG, [0, 0.72, -0.05], { r: [0.05, 0, 0] }); // tepelik
  head.add(a.done(0.024));
  const lens = ball(0.27, 0.27, 0.12);
  const eyes = [-1, 1].map((s) => {
    const e = new THREE.Mesh(lens, eyeMat);
    e.position.set(s * 0.43, 0.12, 0.85);
    head.add(e);
    return e;
  });
  // Göz kapakları: uyurken kapalı, uyanınca çatık
  const half = new THREE.SphereGeometry(0.37, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const lids = [-1, 1].map((s) => {
    const tilt = new THREE.Group();
    tilt.position.set(s * 0.43, 0.12, 0.8);
    const lid = buildModel([{ g: half, c: ORG }], { width: 0.02 });
    tilt.add(lid);
    head.add(tilt);
    return { tilt, lid, s };
  });
  half.dispose();
  head.position.set(0, bh / 2 + S.HEAD[1] / 2 + 0.08, 0.3);
  body.add(head);

  // ---- Bacaklar ----
  const W = S.LEG_W;
  a = list();
  a(rbox(W + 0.5, 0.42, W + 0.85, 0.2), DARK, [0, 0.23, 0.12], { tex: 'metal' });
  a.both(ball(0.46, 0.3, 0.52), RED, [0.44, 0.24, W / 2 + 0.42]); // ayak parmakları
  a(cyl(0.5, 0.62, 0.3, 22), GREY, [0, 0.54, 0]);
  a(rbox(W, 1.3, W, 0.42, 4), YEL, [0, 1.28, 0], { tex: 'metal' });
  a(rbox(W + 0.05, 0.16, W + 0.05, 0.08), ORG, [0, 0.92, 0]);
  a(ball(0.42, 0.36, 0.2), CREAM, [0, 1.55, W / 2 - 0.04]); // dizlik
  a(cyl(0.48, 0.56, 0.2, 22), DARK, [0, 1.98, 0]);
  const boot = a.done(0.026);
  a = list();
  a(cyl(0.3, 0.3, 1, 18), GREY, [0, 0, 0]);
  for (const y of [-0.3, -0.05, 0.2]) a(cyl(0.36, 0.36, 0.09, 18), DARK, [0, y, 0]);
  a(ball(0.5, 0.42, 0.5), DARK, [0, 0.48, 0]);
  const thigh = a.done(0.024);
  const legs = [0, 1].map(() => ({ boot: boot.clone(), thigh: thigh.clone() }));
  return { body, head, lids, eyes, key, legs };
}

/** Küçük alarm robotu: modeller bir kez kurulur, her robot kopyasını kullanır (geometri paylaşılır) */
export function botFactory() {
  let kit = null;
  const make = () => {
    let a = list();
    a(rbox(0.74, 0.6, 0.55, 0.2, 4), CREAM, [0, 0, 0], { tex: 'metal' });
    a(rbox(0.77, 0.13, 0.58, 0.06), ORG, [0, -0.13, 0]);
    a(rbox(0.5, 0.12, 0.42, 0.05), DARK, [0, -0.32, 0]);
    a(cyl(0.1, 0.1, 0.04, 16), DARK, [-0.16, 0.1, 0.28], { r: FWD });
    a(cyl(0.07, 0.07, 0.03, 16), '#ff6a55', [-0.16, 0.1, 0.3], { r: FWD, gloss: 2 });
    for (let i = 0; i < 2; i++) a(rbox(0.22, 0.04, 0.03, 0.012), DEEP, [0.15, 0.13 - i * 0.08, 0.28]);
    a(cyl(0.1, 0.12, 0.1, 14), DARK, [0, 0.33, 0]);
    // Kafa: eski televizyon
    a(rbox(0.58, 0.38, 0.46, 0.13, 4), TEAL, [0, 0.55, 0.01], { tex: 'metal' });
    a(rbox(0.46, 0.25, 0.06, 0.08), DEEP, [0, 0.55, 0.22]);
    a.both(cyl(0.07, 0.09, 0.07, 14), RED, [0.31, 0.55, 0], { r: [0, 0, Math.PI / 2] });
    a(cyl(0.012, 0.015, 0.26, 8), DARK, [0.1, 0.85, -0.05], { r: [0, 0, -0.25] });
    a(ball(0.045, 0.045, 0.045, 12), RED, [0.135, 0.98, -0.05]);
    // Kollar: solda kıskaç, sağda namlu
    a.both(ball(0.13, 0.13, 0.13, 14), RED, [0.43, 0.12, 0]);
    a(new THREE.CapsuleGeometry(0.06, 0.2, 4, 10), DARK, [-0.47, -0.03, 0.08], { r: [-0.7, 0, 0] });
    a(ball(0.09, 0.09, 0.09, 12), YEL, [-0.47, -0.12, 0.2]);
    for (const s of [-1, 1]) a(rbox(0.035, 0.06, 0.15, 0.015), YEL, [-0.47 + s * 0.055, -0.12, 0.3], { r: [0, -s * 0.3, 0] });
    a(cyl(0.085, 0.085, 0.3, 16), DARK, [0.47, 0.0, 0.14], { r: FWD });
    a(cyl(0.055, 0.055, 0.28, 14), GREY, [0.47, 0.0, 0.38], { r: FWD });
    a(cyl(0.085, 0.07, 0.07, 14), ORG, [0.47, 0.0, 0.52], { r: FWD });
    const body = a.done(0.013);
    a = list();
    a(new THREE.CapsuleGeometry(0.065, 0.3, 4, 10), DARK, [0, -0.2, 0]);
    a(ball(0.09, 0.09, 0.09, 12), GREY, [0, -0.24, 0]);
    a(ball(0.14, 0.09, 0.2, 14), RED, [0, -0.47, 0.05]);
    const leg = a.done(0.013);
    // Çatık iki göz
    const q = [];
    for (const s of [-1, 1]) {
      const v = [[-0.075, 0.045 + s * 0.022], [0.075, 0.045 - s * 0.022], [0.075, -0.04], [-0.075, -0.04]].map(([x, y]) => [x + s * 0.105, y, 0]);
      q.push(...v[0], ...v[2], ...v[1], ...v[0], ...v[3], ...v[2]);
    }
    const eye = new THREE.BufferGeometry();
    eye.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
    return { body, leg, eye };
  };
  return {
    /** { root, body, legs, eye } */
    create(eyeMat) {
      kit ??= make();
      const root = new THREE.Group();
      const body = kit.body.clone();
      body.position.y = 0.85;
      const eye = new THREE.Mesh(kit.eye, eyeMat);
      eye.position.set(0, 0.55, 0.256);
      body.add(eye);
      const legs = [-0.18, 0.18].map((x) => {
        const l = kit.leg.clone();
        l.position.set(x, 0.56, 0);
        root.add(l);
        return l;
      });
      root.add(body);
      return { root, body, legs, eye };
    },
    dispose() {
      for (const m of [kit?.body, kit?.leg]) m?.geometry.dispose();
      kit?.eye.dispose();
      kit = null;
    },
  };
}

/** Uçan araba: üstü açık, yuvarlak hatlı gövde; altında parlayan dört itici. Taban y=0, yarı boy 1.6 x 2.5; ön -z */
export function buildCar(color, glow) {
  const a = list();
  a(rbox(3.26, 0.46, 5.06, 0.2, 4), color, [0, -0.235, 0], { tex: 'metal' });
  a(rbox(3.0, 0.1, 4.7, 0.05), DARK, [0, -0.04, 0], { tex: 'metal' }); // zemin
  a(rbox(3.34, 0.1, 5.14, 0.05), CREAM, [0, -0.24, 0]); // krom kuşak
  for (const s of [-1, 1]) {
    a(rbox(0.2, 0.62, 4.9, 0.09), color, [s * 1.51, 0.29, 0], { tex: 'metal' });
    a(rbox(0.26, 0.09, 4.7, 0.045), CREAM, [s * 1.51, 0.61, 0]); // kol dayama
    a(rbox(0.24, 0.42, 1.0, 0.1), color, [s * 1.52, 0.78, 2.05], { r: [0.28, 0, 0], tex: 'metal' }); // kuyruk kanadı
    a(ball(0.1, 0.1, 0.07), RED, [s * 1.52, 0.72, 2.56], { gloss: 2 });
    // Farlar ve stoplar
    a(cyl(0.27, 0.3, 0.14, 22), CREAM, [s * 1.12, -0.16, -2.55], { r: FWD });
    a(cyl(0.2, 0.2, 0.06, 20), '#fff3b0', [s * 1.12, -0.16, -2.63], { r: FWD, gloss: 2 });
    a(rbox(0.55, 0.2, 0.1, 0.05), '#ff5a4a', [s * 1.12, -0.16, 2.54], { gloss: 2 });
    // Ayna
    a(cyl(0.025, 0.025, 0.24, 8), DARK, [s * 1.62, 0.62, -1.5], { r: [0, 0, s * -0.9] });
    a(ball(0.13, 0.1, 0.05, 12), color, [s * 1.76, 0.7, -1.5]);
    // İticiler: halka + parlayan göbek
    for (const z of [-1.65, 1.65]) {
      a(cyl(0.44, 0.5, 0.26, 22), DARK, [s * 1.1, -0.56, z]);
      a(cyl(0.34, 0.34, 0.06, 20), glow, [s * 1.1, -0.7, z], { gloss: 2 });
    }
  }
  for (let i = 0; i < 5; i++) a(rbox(0.16, 0.24, 0.08, 0.03), DEEP, [-0.44 + i * 0.22, -0.18, -2.53]); // ızgara
  a(rbox(2.84, 0.25, 0.28, 0.1), color, [0, 0.12, -2.34], { tex: 'metal' });
  a(rbox(2.84, 0.25, 0.28, 0.1), color, [0, 0.12, 2.34], { tex: 'metal' });
  a(rbox(0.5, 0.16, 0.05, 0.03), CREAM, [0, -0.2, 2.56]); // plaka
  return a.done(0.02);
}

/** Kargo dronu: { mesh, rotors: [x, z][] , blade } — platform y=0, yarı boy 1.3 */
export function buildDrone(glow) {
  let a = list();
  a(rbox(2.6, 0.26, 2.6, 0.12), GREY, [0, -0.125, 0], { tex: 'metal' });
  a(rbox(2.72, 0.09, 2.72, 0.045), glow, [0, -0.27, 0], { gloss: 2 });
  a(rbox(0.85, 0.8, 0.85, 0.09), ORG, [-0.775, 0.4, 0.775], { tex: 'crate' });
  a.both(rbox(0.12, 0.07, 1.5, 0.03), YEL, [1.05, 0.02, -0.3]);
  // Direk ve gövde
  a(cyl(0.09, 0.13, 2.3, 14), DARK, [0, 1.15, 0]);
  a(cyl(0.24, 0.32, 0.14, 18), ORG, [0, 0.07, 0]);
  a(ball(0.66, 0.42, 0.66, 22), YEL, [0, 2.55, 0], { tex: 'metal' });
  a(cyl(0.67, 0.67, 0.1, 26), DARK, [0, 2.52, 0]);
  a(cyl(0.24, 0.26, 0.12, 20), DARK, [0, 2.58, -0.62], { r: FWD });
  a(cyl(0.16, 0.16, 0.06, 18), '#ff6a55', [0, 2.58, -0.69], { r: FWD, gloss: 2 }); // göz
  a(cyl(0.015, 0.02, 0.4, 8), DARK, [0.2, 3.1, 0.1]);
  a(ball(0.055, 0.055, 0.055, 10), RED, [0.2, 3.3, 0.1]);
  const rotors = [[-1.8, 0], [1.8, 0], [0, -1.8], [0, 1.8]];
  for (const [x, z] of rotors) {
    a(new THREE.CapsuleGeometry(0.075, 1.0, 4, 10), DARK, [x * 0.62, 2.5, z * 0.62], { r: x ? [0, 0, Math.PI / 2] : FWD });
    a(cyl(0.16, 0.2, 0.22, 16), RED, [x, 2.55, z]);
    a(new THREE.TorusGeometry(0.72, 0.05, 8, 30), CREAM, [x, 2.62, z], { r: FWD });
  }
  const mesh = a.done(0.018);
  a = list();
  a(rbox(1.3, 0.035, 0.2, 0.016, 2), DEEP, [0, 0, 0], { r: [0.18, 0, 0] });
  a(ball(0.09, 0.08, 0.09, 12), YEL, [0, 0.03, 0]);
  const blade = a.done(0);
  return { mesh, rotors, blade };
}

/** Bandın üstündeki pres kolu: { head, piston (boyu 1), sleeve (tavandaki sabit kılıf) }. Başın merkezi 0, yarı boy 0.75 x 0.3 */
export function buildPress() {
  let a = list();
  a(rbox(1.5, 0.2, 1.5, 0.08), GREY, [0, -0.2, 0], { tex: 'metal' });
  a(rbox(1.42, 0.34, 1.42, 0.14), YEL, [0, 0.03, 0], { tex: 'metal' });
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) a(rbox(0.17, 0.13, 0.03, 0.012), DEEP, k === 0 ? [-0.51 + i * 0.34, 0.03, 0.71] : k === 1 ? [-0.51 + i * 0.34, 0.03, -0.71] : [k === 2 ? 0.71 : -0.71, 0.03, -0.51 + i * 0.34], { r: k < 2 ? [0, 0, 0.5] : [0, Math.PI / 2, 0] });
  a(cyl(0.34, 0.5, 0.22, 20), DARK, [0, 0.28, 0]);
  a.both(ball(0.07, 0.05, 0.07, 10), GREY, [0.55, 0.2, 0.55]);
  a.both(ball(0.07, 0.05, 0.07, 10), GREY, [0.55, 0.2, -0.55]);
  const head = a.done(0.018);
  a = list();
  a(cyl(0.13, 0.13, 1, 16), '#c9cede', [0, 0, 0]);
  const piston = a.done(0.016);
  a = list();
  a(cyl(0.24, 0.24, 1.1, 18), DARK, [0, 0, 0], { tex: 'metal' });
  for (const y of [-0.52, -0.2]) a(cyl(0.29, 0.29, 0.1, 18), ORG, [0, y, 0]);
  const sleeve = a.done(0.016);
  return { head, piston, sleeve };
}

/** Tavan tareti: tek gözlü yuvarlak kafa, çift namlu, çatık kaş (önü +z, dönme merkezi 0) */
export function buildTurret() {
  const a = list();
  a(ball(0.46, 0.42, 0.46, 20), YEL, [0, 0, 0], { tex: 'metal' });
  a(new THREE.TorusGeometry(0.465, 0.04, 8, 26), DARK, [0, 0.02, 0], { r: [Math.PI / 2, 0, 0] });
  a(cyl(0.26, 0.3, 0.14, 18), DARK, [0, 0.04, 0.37], { r: FWD });
  a(new THREE.TorusGeometry(0.24, 0.045, 8, 20), GREY, [0, 0.04, 0.44], { tex: 'metal' });
  a(rbox(0.56, 0.1, 0.14, 0.04), ORG, [0, 0.27, 0.36], { r: [0.35, 0, 0] });
  a.both(cyl(0.12, 0.15, 0.34, 12), DARK, [0.44, -0.08, 0.08], { r: FWD });
  a.both(cyl(0.065, 0.065, 0.62, 12), GREY, [0.44, -0.08, 0.46], { r: FWD, tex: 'metal' });
  a.both(cyl(0.095, 0.095, 0.12, 12), RED, [0.44, -0.08, 0.76], { r: FWD });
  a(cyl(0.02, 0.026, 0.3, 6), DEEP, [-0.2, 0.46, -0.16], { r: [-0.3, 0, 0.2] });
  a(ball(0.055, 0.055, 0.055, 10), RED, [-0.24, 0.61, -0.2]);
  for (const s of [-1, 1]) a(ball(0.04, 0.04, 0.03, 8), GREY, [s * 0.3, -0.2, 0.28]);
  return a.done(0.018);
}

/** İçecek otomatı (önü -x'e bakar, tabanı 0): gövde modeli + ışıklı vitrin resmi */
export function buildVending() {
  const a = list();
  a(rbox(0.86, 2.02, 1.36, 0.12), '#d4576f', [0.02, 1.06, 0], { tex: 'metal' });
  a(rbox(0.9, 0.16, 1.42, 0.06), DARK, [0.01, 0.1, 0]);
  a(rbox(0.9, 0.34, 1.42, 0.12), '#55bfb0', [0, 2.06, 0]);
  a(rbox(0.06, 1.24, 1.02, 0.05), DEEP, [-0.42, 1.36, -0.12]);
  a(rbox(0.07, 0.24, 0.8, 0.05), DEEP, [-0.41, 0.42, -0.12]);
  a(rbox(0.1, 0.05, 0.84, 0.02), GREY, [-0.43, 0.56, -0.12], { tex: 'metal' });
  a(rbox(0.05, 0.46, 0.17, 0.03), CREAM, [-0.42, 1.42, 0.53]);
  for (let i = 0; i < 6; i++) a(cyl(0.024, 0.024, 0.03, 8), [RED, YEL, TEAL][i % 3], [-0.455, 1.56 - Math.floor(i / 2) * 0.08, 0.49 + (i % 2) * 0.08], { r: [0, 0, Math.PI / 2] });
  a(rbox(0.04, 0.09, 0.03, 0.01), DEEP, [-0.45, 1.27, 0.53]);
  a(cyl(0.035, 0.035, 0.05, 10), GREY, [-0.45, 1.0, 0.53], { r: [0, 0, Math.PI / 2], tex: 'metal' });
  for (const z of [-1, 1]) a(cyl(0.07, 0.09, 0.08, 10), DEEP, [-0.28, 0.02, z * 0.52]);
  const mesh = a.done(0.016);

  const c = document.createElement('canvas');
  c.width = 400;
  c.height = 600;
  const g = c.getContext('2d');
  g.lineJoin = g.lineCap = 'round';
  const bg = g.createLinearGradient(0, 0, 0, 600);
  bg.addColorStop(0, '#fff6d8');
  bg.addColorStop(1, '#ffd98f');
  g.fillStyle = bg;
  g.fillRect(0, 0, 400, 600);
  const cols = ['#e2574c', '#3fa7a0', '#f2a93b', '#7a63c9', '#5aa860', '#ef7fae'];
  for (let j = 0; j < 4; j++) {
    const y = 128 + j * 143;
    for (let i = 0; i < 4; i++) {
      const x = 56 + i * 96;
      const col = cols[(i * 2 + j * 3) % 6];
      const w = j % 2 ? 26 : 30;
      const h = j % 2 ? 92 : 78;
      g.lineWidth = 6;
      g.strokeStyle = '#3b2f38';
      g.fillStyle = col;
      g.beginPath();
      if (j % 2) { // şişe
        g.moveTo(x - 9, y - h);
        g.lineTo(x + 9, y - h);
        g.quadraticCurveTo(x + 10, y - h + 30, x + w, y - h + 46);
        g.lineTo(x + w - 2, y);
        g.lineTo(x - w + 2, y);
        g.lineTo(x - w, y - h + 46);
        g.quadraticCurveTo(x - 10, y - h + 30, x - 9, y - h);
      } else g.roundRect(x - w, y - h, w * 2, h, 11);
      g.fill();
      g.stroke();
      g.fillStyle = '#fff8e6'; // etiket: gülen yüz
      g.beginPath();
      g.arc(x, y - 30, 17, 0, 7);
      g.fill();
      g.fillStyle = '#3b2f38';
      for (const s of [-6, 6]) { g.beginPath(); g.arc(x + s, y - 33, 3, 0, 7); g.fill(); }
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(x, y - 29, 8, 0.25, Math.PI - 0.25);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.75)';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x - w + 10, y - h + (j % 2 ? 54 : 14));
      g.lineTo(x - w + 10, y - 40);
      g.stroke();
    }
    g.fillStyle = '#8f94a8';
    g.fillRect(0, y + 2, 400, 13);
    g.fillStyle = '#3b2f38';
    g.fillRect(0, y + 15, 400, 5);
    for (let i = 0; i < 4; i++) { g.fillStyle = '#ffffff'; g.fillRect(40 + i * 96, y + 1, 32, 15); g.fillStyle = '#d8493f'; g.fillRect(45 + i * 96, y + 6, 20, 5); }
  }
  // Camdaki çapraz parlama
  g.fillStyle = 'rgba(255,255,255,0.24)';
  for (const [x, w] of [[60, 70], [170, 26]]) { g.beginPath(); g.moveTo(x + 230, 0); g.lineTo(x + 230 + w, 0); g.lineTo(x + w - 60, 600); g.lineTo(x - 60, 600); g.fill(); }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.16), new THREE.MeshBasicMaterial({ map, color: '#f2f2f2' }));
  face.rotation.y = -Math.PI / 2;
  face.position.set(-0.455, 1.36, -0.12);
  face.userData.ownMap = face.userData.ownMaterial = true;
  mesh.add(face);
  return mesh;
}

/** Hack terminali (ekranı +x'e bakar, tabanı 0): dolap, klavye, yuvarlak köşeli tüplü ekran kasası */
export function buildTerminal() {
  const a = list();
  a(rbox(0.6, 1.12, 1.36, 0.08), DARK, [-0.35, 0.56, 0], { tex: 'metal' });
  a(rbox(0.62, 0.1, 1.42, 0.04), YEL, [-0.34, 0.06, 0]);
  for (let i = 0; i < 4; i++) a(rbox(0.03, 0.05, 0.42, 0.012), DEEP, [-0.045, 0.34 + i * 0.1, -0.34]);
  a(rbox(0.04, 0.34, 0.4, 0.03), GREY, [-0.045, 0.5, 0.36], { tex: 'metal' });
  a(cyl(0.05, 0.05, 0.03, 12), RED, [-0.02, 0.56, 0.36], { r: [0, 0, Math.PI / 2] });
  a(rbox(0.46, 0.09, 1.4, 0.04), YEL, [-0.12, 1.16, 0], { r: [0, 0, -0.16] });
  for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) a(rbox(0.065, 0.04, 0.085, 0.015), i === 4 && j === 1 ? RED : i % 4 ? CREAM : TEAL, [-0.02 - j * 0.09, 1.2 + j * 0.015, -0.46 + i * 0.115], { r: [0, 0, -0.16] });
  a(rbox(0.46, 0.82, 1.28, 0.14), GREY, [-0.28, 1.62, 0], { tex: 'metal' });
  a(rbox(0.07, 0.72, 1.18, 0.06), DEEP, [-0.045, 1.62, 0]);
  a(cyl(0.012, 0.018, 0.4, 6), DEEP, [-0.34, 2.18, 0.42], { r: [0.3, 0, 0] });
  a(ball(0.05, 0.05, 0.05, 10), RED, [-0.34, 2.38, 0.48]);
  return a.done(0.015);
}

/** Terminal ekranı: açık renkli çizim (malzeme rengiyle boyanır); kafatası, kod satırları, ilerleme çubuğu */
export function terminalTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 268;
  const g = c.getContext('2d');
  g.fillStyle = '#262a2e';
  g.fillRect(0, 0, 512, 268);
  g.strokeStyle = g.fillStyle = '#ffffff';
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 8;
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 8; i++) {
    let x = 34 + (i % 3) * 16;
    const y = 34 + i * 25;
    while (x < 262) { const w = 16 + r() * 46; g.globalAlpha = 0.55 + r() * 0.45; g.beginPath(); g.moveTo(x, y); g.lineTo(Math.min(270, x + w), y); g.stroke(); x += w + 20; }
  }
  g.globalAlpha = 1;
  // Neşeli kuru kafa
  g.beginPath();
  g.arc(388, 100, 60, Math.PI * 0.86, Math.PI * 2.14);
  g.lineTo(424, 160);
  g.lineTo(352, 160);
  g.closePath();
  g.fill();
  g.fillStyle = '#262a2e';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(388 + s * 25, 104, 15, 18, 0, 0, 7); g.fill(); }
  g.beginPath();
  g.moveTo(388, 118);
  g.lineTo(379, 134);
  g.lineTo(397, 134);
  g.fill();
  for (let i = 0; i < 3; i++) g.fillRect(367 + i * 17, 146, 6, 16);
  g.lineWidth = 5;
  g.strokeRect(312, 192, 152, 26);
  g.fillStyle = '#ffffff';
  g.fillRect(318, 198, 96, 14);
  g.globalAlpha = 0.16;
  g.fillStyle = '#000000';
  for (let y = 0; y < 268; y += 6) g.fillRect(0, y, 512, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
