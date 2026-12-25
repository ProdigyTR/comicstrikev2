import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildModel } from './Toon.js';

const SPIN = 1.5;

/** Altın ördek: parlak lastik ördek, kafasında taç */
function duckModel() {
  const Y = '#ffc62e';
  const s = (r) => new THREE.SphereGeometry(r, 16, 12);
  return buildModel([
    { g: s(0.26), c: Y, s: [0.92, 0.72, 1.16], gloss: 0.9 },
    { g: s(0.17), c: Y, p: [0, 0.27, 0.15], gloss: 0.9 },
    { g: new THREE.ConeGeometry(0.1, 0.22, 10).rotateX(-0.9), c: Y, p: [0, 0.13, -0.29], gloss: 0.9 },
    { g: s(0.1), c: '#ffb21c', p: [0.21, 0.03, -0.02], s: [0.45, 0.8, 1.5], gloss: 0.8 },
    { g: s(0.1), c: '#ffb21c', p: [-0.21, 0.03, -0.02], s: [0.45, 0.8, 1.5], gloss: 0.8 },
    { g: s(0.07), c: '#ee7a2c', p: [0, 0.24, 0.32], s: [1.25, 0.42, 1], gloss: 0.6 },
    ...[-1, 1].flatMap((x) => [
      { g: s(0.036), c: '#fffdf4', p: [x * 0.08, 0.33, 0.27] },
      { g: s(0.021), c: '#2c2430', p: [x * 0.084, 0.332, 0.297], ink: false },
    ]),
    { g: new THREE.CylinderGeometry(0.085, 0.075, 0.05, 10), c: '#fff1b8', p: [0, 0.45, 0.13], gloss: 1 },
    ...[0, 1, 2, 3, 4].map((i) => ({ g: new THREE.ConeGeometry(0.026, 0.07, 6), c: i % 2 ? '#e0474c' : '#fff1b8', p: [Math.cos(i * 1.257) * 0.07, 0.5, 0.13 + Math.sin(i * 1.257) * 0.07], gloss: 1 })),
  ], { width: 0.012 });
}

/** Ördeğin üstündeki ışık sütunu: uzaktan, çatıların üstünden görünür */
let beam;
function beamMesh() {
  if (!beam) {
    const g = new THREE.CylinderGeometry(0.1, 0.42, 14, 14, 6, true).translate(0, 7, 0);
    const p = g.attributes.position;
    const c = [];
    for (let i = 0; i < p.count; i++) {
      const k = 1 - p.getY(i) / 14;
      c.push(1, 0.8, 0.34, k * k * 0.2);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    beam = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    beam.renderOrder = 7;
  }
  return beam.clone();
}

/** Kutu modelleri bir kez kurulur, düşen her kutu aynı geometriyi paylaşır */
const models = {};
function model(kind) {
  if (models[kind]) return models[kind].clone();
  if (kind === 'duck') return (models.duck = duckModel()).clone();
  const box = new RoundedBoxGeometry(0.52, 0.3, 0.34, 2, 0.035);
  const parts =
    kind === 'hp'
      ? [
          { g: box, c: '#f6efe2', tex: 'metal' },
          { g: new THREE.BoxGeometry(0.28, 0.02, 0.1), c: '#d8443f', p: [0, 0.155, 0] },
          { g: new THREE.BoxGeometry(0.1, 0.02, 0.28), c: '#d8443f', p: [0, 0.156, 0] },
          { g: new THREE.BoxGeometry(0.2, 0.07, 0.02), c: '#d8443f', p: [0, 0, 0.17] },
          { g: new THREE.BoxGeometry(0.07, 0.2, 0.02), c: '#d8443f', p: [0, 0, 0.171] },
          { g: new THREE.TorusGeometry(0.075, 0.016, 6, 14, Math.PI), c: '#5b5566', p: [0, 0.15, -0.09] },
        ]
      : [
          { g: box, c: '#77863f', tex: 'metal' },
          { g: new RoundedBoxGeometry(0.55, 0.07, 0.37, 1, 0.015), c: '#4c5630', tex: 'metal', p: [0, 0.075, 0] },
          { g: new THREE.BoxGeometry(0.3, 0.09, 0.02), c: '#ffd23f', p: [0, -0.04, 0.171] },
          { g: new THREE.BoxGeometry(0.3, 0.09, 0.02), c: '#ffd23f', p: [0, -0.04, -0.171] },
          { g: new THREE.BoxGeometry(0.07, 0.1, 0.05), c: '#b9b3bd', p: [-0.17, 0.06, 0.18], gloss: 0.7 },
          { g: new THREE.BoxGeometry(0.07, 0.1, 0.05), c: '#b9b3bd', p: [0.17, 0.06, 0.18], gloss: 0.7 },
        ];
  if (kind !== 'hp') for (let i = -1; i <= 1; i++) {
    parts.push(
      { g: new THREE.CylinderGeometry(0.034, 0.034, 0.12, 10), c: '#e8b23c', p: [i * 0.12, 0.2, 0], gloss: 0.8 },
      { g: new THREE.SphereGeometry(0.034, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: '#c56a3c', p: [i * 0.12, 0.26, 0], s: [1, 1.8, 1], gloss: 0.7 },
    );
  }
  models[kind] = buildModel(parts, { width: 0.011 });
  return models[kind].clone();
}

const haloGeo = new THREE.RingGeometry(0.34, 0.42, 28).rotateX(-Math.PI / 2);
const halo = {};
const haloMat = (kind) => (halo[kind] ??= new THREE.MeshBasicMaterial({ color: kind === 'hp' ? '#ff8a80' : kind === 'duck' ? '#ffc62e' : '#ffe27a', transparent: true, opacity: 0.75, depthWrite: false }));

/** Ölen oyuncuların düşürdüğü mermi kutuları ve can kutuları: hafifçe zıplayıp döner, altında halka yanar */
export class Drops {
  constructor(scene) {
    this.scene = scene;
    this.items = new Map();
    this.t = 0;
    this.duck = null; // sahnedeki altın ördek
  }

  add(id, p, kind) {
    if (this.items.has(id)) return;
    const g = new THREE.Group();
    const k = kind === 'hp' || kind === 'duck' ? kind : 'ammo';
    const box = model(k);
    const ring = new THREE.Mesh(haloGeo, haloMat(k));
    ring.position.y = 0.07;
    g.add(box, ring);
    if (k === 'duck') {
      g.add(beamMesh());
      this.duck = g; // mini haritada görünür
    }
    g.position.set(p[0], p[1], p[2]);
    g.userData = { box, ring, phase: Math.random() * 6, born: this.t };
    this.scene.add(g);
    this.items.set(id, g);
  }

  remove(id) {
    const g = this.items.get(id);
    if (!g) return null;
    this.scene.remove(g);
    if (g === this.duck) this.duck = null;
    this.items.delete(id);
    return g.position;
  }

  update(dt) {
    this.t += dt;
    for (const g of this.items.values()) {
      const { box, ring, phase, born } = g.userData;
      const pop = Math.min(1, (this.t - born) * 4);
      box.rotation.y += dt * SPIN;
      box.position.y = 0.37 + Math.sin(this.t * 3 + phase) * 0.07;
      box.scale.setScalar(pop * (1.12 - 0.12 * pop) + 0.001);
      ring.scale.setScalar(1 + Math.sin(this.t * 3 + phase) * 0.12);
    }
  }

  clear() {
    for (const g of this.items.values()) this.scene.remove(g);
    this.items.clear();
    this.duck = null;
  }
}
