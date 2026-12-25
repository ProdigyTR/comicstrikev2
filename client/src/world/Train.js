import * as THREE from 'three';
import { trainParts, trainSolids, trainX, TRAIN_WHEELS } from '@comic-strike/shared/train.js';
import { list, rbox, cyl, ball, FWD } from './Robots.js';

const RED = '#d9574b';
const BLUE = '#5b8fc4';
const YEL = '#f0bf55';
const GREEN = '#6fae74';
const DARK = '#453d4e';
const CREAM = '#f7ecd2';
const BRASS = '#e2a83c';
const SIDE = [0, 0, Math.PI / 2]; // silindiri ray boyunca yatır

/** Beş köşeli, kabarık yıldız (öne bakar) */
function star(R, depth) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? R * 0.5 : R;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}

/** Görünen model: shared/train.js'teki çarpışma kutularını dolduran yuvarlak hatlı oyuncak tren (+x ileri) */
function buildTrain() {
  const a = list();
  // ---- Vagon ----
  a(rbox(7.1, 0.26, 2.66, 0.1), DARK, [0, 0.22, 0], { tex: 'wood' });
  a(rbox(7.0, 0.05, 2.5, 0.02), '#c98f4e', [0, 0.335, 0], { tex: 'planks' });
  for (const s of [-1, 1]) {
    const v = s * 1.235;
    for (const c of [-1, 1]) {
      a(rbox(2.72, 1.3, 0.17, 0.08), YEL, [c * 2.15, 1.0, v], { tex: 'plain' });
      a(rbox(2.76, 0.13, 0.24, 0.06), RED, [c * 2.15, 1.63, v]); // pencere pervazı
      a(rbox(2.74, 0.13, 0.22, 0.06), RED, [c * 2.15, 0.44, v]);
      a(cyl(0.36, 0.36, 0.05, 24), CREAM, [c * 2.15, 1.04, v + s * 0.09], { r: FWD });
      a(star(0.27, 0.05), BLUE, [c * 2.15, 1.02, v + s * 0.1], { r: s > 0 ? [0, 0, 0] : [0, Math.PI, 0] });
      a(rbox(0.12, 1.3, 0.24, 0.05), GREEN, [c * 0.83, 1.0, v]); // kapı pervazı
    }
    for (const u of [-3.41, -2.06, -0.89, 0.89, 2.06, 3.41]) a(new THREE.CapsuleGeometry(0.075, 0.5, 4, 10), GREEN, [u, 1.93, v]);
    // Saçak: iki renkli yarım yuvarlaklar
    for (let i = 0; i < 15; i++) a(cyl(0.25, 0.25, 0.05, 14), i % 2 ? CREAM : RED, [-3.43 + i * 0.49, 2.26, s * 1.44], { r: FWD });
  }
  for (const u of [-3.42, 3.42]) {
    a(rbox(0.17, 1.3, 2.4, 0.08), YEL, [u, 1.0, 0]);
    a(rbox(0.24, 0.13, 2.4, 0.06), RED, [u, 1.63, 0]);
    a(new THREE.CapsuleGeometry(0.075, 0.5, 4, 10), GREEN, [u, 1.93, 0]);
  }
  a(rbox(7.32, 0.2, 2.98, 0.1), RED, [-0.02, 2.33, 0], { tex: 'metal' });
  a(rbox(7.36, 0.07, 3.02, 0.03), CREAM, [-0.02, 2.24, 0]);

  // ---- Lokomotif ----
  a(rbox(2.55, 0.4, 2.1, 0.14), DARK, [4.86, 0.4, 0], { tex: 'metal' }); // şasi
  a(rbox(1.5, 0.56, 2.16, 0.2), RED, [5.2, 0.82, 0], { tex: 'metal' }); // yan depolar
  a(cyl(0.62, 0.62, 1.75, 28).rotateZ(Math.PI / 2).scale(1, 1, 1.42), RED, [5.12, 0.9, 0], { tex: 'metal' }); // kazan
  for (const u of [4.75, 5.35]) a(cyl(0.65, 0.65, 0.09, 28).rotateZ(Math.PI / 2).scale(1, 1, 1.42), BRASS, [u, 0.9, 0]);
  a(cyl(0.6, 0.64, 0.14, 28).rotateZ(Math.PI / 2).scale(1, 1, 1.4), CREAM, [6.03, 0.9, 0]); // yüz
  for (const s of [-1, 1]) {
    a(ball(0.07, 0.21, 0.17), '#ffffff', [6.12, 1.06, s * 0.27]); // gözler
    a(ball(0.05, 0.11, 0.085), '#2b2438', [6.175, 1.04, s * 0.24]);
    a(ball(0.02, 0.035, 0.03, 8), '#ffffff', [6.22, 1.085, s * 0.215]);
    a(rbox(0.04, 0.05, 0.2, 0.02), DARK, [6.13, 1.34, s * 0.28], { r: [s * -0.25, 0, 0] }); // kaşlar
    a(ball(0.03, 0.06, 0.09), '#f0978a', [6.11, 0.8, s * 0.5]); // yanak
    a(cyl(0.13, 0.13, 0.24, 16), DARK, [6.22, 0.42, s * 0.72], { r: SIDE }); // tamponlar
    a(cyl(0.2, 0.2, 0.07, 18), CREAM, [6.36, 0.42, s * 0.72], { r: SIDE });
  }
  a(new THREE.TorusGeometry(0.2, 0.03, 6, 14, Math.PI).rotateX(Math.PI).rotateY(Math.PI / 2), DARK, [6.12, 0.78, 0]); // gülümseme
  a(ball(0.09, 0.08, 0.09), RED, [6.16, 0.89, 0]); // burun
  a(rbox(0.16, 0.26, 1.9, 0.07), RED, [6.1, 0.4, 0]);
  // Baca, buhar kubbesi, düdük
  a(cyl(0.21, 0.24, 0.62, 18), DARK, [5.55, 1.76, 0]);
  a(cyl(0.36, 0.22, 0.3, 20), DARK, [5.55, 2.16, 0]);
  a(cyl(0.38, 0.38, 0.09, 20), BRASS, [5.55, 2.33, 0]);
  a(ball(0.26, 0.3, 0.3), BRASS, [4.98, 1.5, 0]);
  // Makinist kabini
  a(rbox(1.02, 2.1, 2.26, 0.16), BLUE, [4.1, 1.44, 0], { tex: 'metal' });
  a(rbox(1.34, 0.16, 2.6, 0.08), RED, [4.1, 2.52, 0], { tex: 'metal' });
  for (const s of [-1, 1]) {
    a(rbox(0.66, 0.62, 0.08, 0.12), CREAM, [4.1, 1.95, s * 1.13]);
    a(rbox(0.5, 0.46, 0.08, 0.08), '#3f5f7d', [4.1, 1.95, s * 1.15]);
    a(rbox(0.08, 0.07, 0.03, 0.02), '#cfe8f2', [3.98, 2.06, s * 1.19], { r: [0, 0, 0.6] });
    a(cyl(0.24, 0.24, 0.05, 20), CREAM, [4.1, 1.22, s * 1.13], { r: FWD });
    a(star(0.17, 0.04), RED, [4.1, 1.21, s * 1.15], { r: s > 0 ? [0, 0, 0] : [0, Math.PI, 0] });
    a(ball(0.05, 0.2, 0.2), '#3f5f7d', [4.6, 2.0, s * 0.62]); // öne bakan yuvarlak cam
  }
  return a.done(0.02);
}

/** Telli oyuncak tekerlek (yarıçap 0.38) */
function buildWheel() {
  const a = list();
  a(cyl(0.3, 0.3, 0.1, 20), RED, [0, 0, 0], { r: FWD });
  a(new THREE.TorusGeometry(0.325, 0.058, 8, 24), DARK, [0, 0, 0]);
  for (let i = 0; i < 3; i++) a(rbox(0.6, 0.075, 0.17, 0.03), CREAM, [0, 0, 0], { r: [0, 0, (i * Math.PI) / 3] });
  a(cyl(0.1, 0.1, 0.24, 14), BRASS, [0, 0, 0], { r: FWD });
  return a.done(0.014);
}

/**
 * Hareketli oyuncak tren: görünüm + çarpışma kutuları. Konum shared/train.js'ten (sunucu saatiyle) hesaplanır.
 * Dönen { group, update(t) } nesnesi her karede güncellenir.
 */
export function createTrain(train, physics) {
  const group = new THREE.Group();
  group.name = 'train';
  const start = trainSolids(train, 0);
  const colliders = trainParts().map(([u0, u1, v0, v1, y0, y1], i) => {
    const b = start[i];
    return physics.addBox((b.min[0] + b.max[0]) / 2, (y0 + y1) / 2, (b.min[2] + b.max[2]) / 2, (u1 - u0) / 2, (y1 - y0) / 2, (v1 - v0) / 2);
  });
  group.add(buildTrain());
  const wheel = buildWheel();
  const wheels = TRAIN_WHEELS.map(([u, v]) => {
    const w = wheel.clone();
    w.position.set(u, 0.38, v);
    group.add(w);
    return w;
  });
  group.position.z = train.z;

  const update = (t) => {
    const x = trainX(train, t);
    if (x === group.position.x) return;
    group.position.x = x;
    for (const w of wheels) w.rotation.z = -x / 0.38;
    trainParts().forEach(([u0, u1, v0, v1, y0, y1], i) => {
      colliders[i].setTranslation({ x: x + (u0 + u1) / 2, y: (y0 + y1) / 2, z: train.z + (v0 + v1) / 2 });
    });
  };
  update(Date.now());
  return { group, update };
}
