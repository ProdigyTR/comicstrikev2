import * as THREE from 'three';
import { rbox, cyl, ball, list } from './Robots.js';

// ======================================================================
// Haritanın kendi kendine kıpırdayan süsleri: değirmenin yelkenleri, su çarkı, kamp ateşi.
// Yalnız görüntüdür; çarpışma kutuları haritada durur (kutuların kendisi Shapes.js'te çizilmez).
// ======================================================================

const WOOD = '#7a5236';
const DARK = '#5a3d2c';
const CLOTH = '#f1e4c6';
/** Az üçgenli tahta: her karede dönen yüzlerce parça var, uzaktan bakılır */
const beam = (w, h, d, r) => rbox(w, h, d, r, 1);

/** Yelken takımı: göbek ve kafesli dört kanat (ön yüzü -z, merkezi 0) */
function sails(accent) {
  const add = list();
  add(cyl(0.3, 0.34, 0.26, 14), DARK, [0, 0, 0], { r: [Math.PI / 2, 0, 0], tex: 'wood' });
  add(ball(0.2, 0.2, 0.17, 14), '#d9a441', [0, 0, -0.16]);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // Kanadın kendi düzleminde (u: yana, v: uca) → döndürülmüş yer
    const at = (u, v, z = 0) => [u * c - v * s, u * s + v * c, z];
    const put = (g, col, u, v, z, o = {}) => add(g, col, at(u, v, z), { r: [0, 0, a], ...o });
    put(beam(0.13, 3.1, 0.11, 0.04), WOOD, 0, 1.6, 0, { tex: 'wood' });
    put(beam(0.82, 2.2, 0.035, 0.015), CLOTH, 0.5, 1.95, 0.03, { tex: 'fabric' });
    put(beam(0.82, 0.34, 0.045, 0.015), accent, 0.5, 2.9, 0.03, { tex: 'fabric' });
    put(beam(0.06, 2.3, 0.07, 0.02), WOOD, 0.9, 1.95, 0, { tex: 'wood' });
    for (let i = 0; i < 6; i++) put(beam(0.98, 0.05, 0.07, 0.02), WOOD, 0.45, 0.86 + i * 0.44, -0.01, { tex: 'wood' });
  }
  return add.done(0.013);
}

/** Su çarkı: iki çember, parmaklar ve kepçeler (dönme ekseni x) */
function wheel() {
  const add = list();
  const R = 1.34;
  for (const x of [-0.26, 0.26]) {
    add(new THREE.TorusGeometry(R, 0.065, 8, 30), WOOD, [x, 0, 0], { r: [0, Math.PI / 2, 0], tex: 'wood' });
    for (let i = 0; i < 6; i++) add(beam(0.07, R * 2, 0.1, 0.03), DARK, [x, 0, 0], { r: [(i * Math.PI) / 6, 0, 0], tex: 'wood' });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    add(beam(0.62, 0.42, 0.05, 0.02), i % 2 ? WOOD : '#8d6341', [0, Math.cos(a) * (R + 0.09), Math.sin(a) * (R + 0.09)], { r: [a, 0, 0], tex: 'wood' });
  }
  add(cyl(0.17, 0.17, 0.74, 14), '#6b6878', [0, 0, 0], { r: [0, 0, Math.PI / 2], tex: 'metal' });
  return add.done(0.013);
}

/** Dönen: { group, update(dt, effects, göz) } ya da null (haritada kıpırdayan bir şey yoksa) */
export function createMotion(map) {
  const center = (name, test = () => true) =>
    map.boxes.filter((b) => b.color === map.palette?.[name] && test(b)).map((b) => [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2]);
  const fires = center('ember').map((p) => ({ p, acc: 0 }));
  if (map.id !== 'archery' && !fires.length) return null;

  const group = new THREE.Group();
  group.name = 'motion';
  const rotors = [];
  let water = null;
  if (map.id === 'archery') {
    // Değirmen (shared/archery.js: MX = 19, yelken göbeği 8,2 m'de)
    for (const s of [-1, 1]) {
      const r = sails(s < 0 ? '#c8473b' : '#3f6f9f');
      r.position.set(19, 8.2, s * 2.12);
      r.rotation.y = s < 0 ? 0 : Math.PI;
      r.userData.s = -s;
      rotors.push(r);
    }
    water = wheel();
    water.position.set(23.17, 1.17, 0);
    group.add(...rotors, water);
    for (const o of [...rotors, water]) o.traverse((m) => { m.castShadow = false; });
  }

  return {
    group,
    update(dt, effects, eye) {
      for (const r of rotors) r.rotation.z += r.userData.s * dt * 0.5;
      if (water) water.rotation.x += dt * 0.55;
      if (!effects) return;
      for (const f of fires) {
        const d = Math.hypot(f.p[0] - eye.x, f.p[2] - eye.z);
        if (d > 45) continue;
        f.acc += dt * (d < 18 ? 11 : 6);
        while (f.acc >= 1) {
          f.acc -= 1;
          effects.campfire(f.p[0], f.p[1] + 0.18, f.p[2]);
        }
      }
    },
  };
}
