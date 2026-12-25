import * as THREE from 'three';
import { mergeParts, partsMaterial, hullMaterial } from './Toon.js';
import { worldWeapon } from '../player/weaponModels.js';
import { ARROW } from '@comic-strike/shared/constants.js';

// Havada uçan nesneler: elde tutulan bombanın aynısı, roket ve oklar. Geometri tür başına bir kez kurulur
// (nesne başına 2 çizim: gövde + kontur).

const cache = new Map();
const once = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

function mesh(geo, ink = 0.008) {
  const m = new THREE.Mesh(geo, partsMaterial('world'));
  const line = new THREE.Mesh(geo, hullMaterial(ink, 'world'));
  line.raycast = () => {};
  m.add(line);
  return m;
}

/** Yandan çizilmiş çizgi döndürülerek gövde (uçuş yönü +Y) */
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** Kanat / tüy: ince plaka, x dışa doğru */
function fin(pts, t = 0.008) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: t, bevelEnabled: false });
  g.translate(0, 0, -t / 2);
  return g;
}

function rocket() {
  const parts = [
    { g: lathe([[0, -0.26], [0.05, -0.26], [0.062, -0.22], [0.068, -0.05], [0.068, 0.12]]), c: '#6f8148', tex: 'metal', dense: 3 },
    { g: lathe([[0.071, 0.1], [0.077, 0.115], [0.077, 0.15], [0.071, 0.165]]), c: '#f2c14e', tex: 'plain', dense: 2 },
    { g: lathe([[0.07, 0.16], [0.09, 0.2], [0.086, 0.27], [0.055, 0.36], [0.02, 0.405], [0, 0.41]]), c: '#c9503f', tex: 'plain', dense: 2, gloss: 0.4 },
    { g: lathe([[0.03, -0.3], [0.055, -0.33], [0.045, -0.26]], 10), c: '#45414d', tex: 'metal', dense: 3 },
  ];
  const f = fin([[0.055, -0.06], [0.15, -0.21], [0.15, -0.3], [0.055, -0.25]], 0.012);
  for (let i = 0; i < 4; i++) parts.push({ g: f, r: [0, (i * Math.PI) / 2 + Math.PI / 4, 0], c: '#c9503f', tex: 'metal', dense: 3 });
  return mergeParts(parts);
}

function arrow(type) {
  const tip = ['#dfe3ea', '#ef7c3a', '#7fb84a'][type] ?? ARROW[ARROW.TYPES[type]]?.color;
  const feather = ['#f6efdd', '#c9503f', '#5f8f55'][type] ?? '#f6efdd';
  const parts = [
    { g: new THREE.CylinderGeometry(0.015, 0.015, 0.8, 7), c: '#c79a5c', tex: 'wood', dense: 4 },
    { g: lathe([[0.02, 0.37], [0.026, 0.385], [0.026, 0.41], [0.018, 0.42]], 8), c: '#5a4632', tex: 'plain' },
    { g: lathe([[0.012, 0.41], [0.046, 0.44], [0.03, 0.5], [0, 0.57]], 4), c: tip, tex: 'metal', dense: 3, gloss: 0.7 },
    { g: lathe([[0, -0.425], [0.02, -0.42], [0.02, -0.39], [0.015, -0.385]], 8), c: feather, tex: 'plain' },
  ];
  // Ateş oku: ucun altında yağlı bez; zehir oku: yeşil şişe
  if (type === 1) parts.push({ g: new THREE.IcosahedronGeometry(0.05, 1), p: [0, 0.35, 0], s: [1, 1.25, 1], c: '#f2a23a', tex: 'fabric', dense: 4, gloss: 2 });
  if (type === 2) parts.push({ g: lathe([[0, 0.29], [0.036, 0.3], [0.042, 0.33], [0.036, 0.36], [0, 0.37]], 10), c: '#a4dc5a', tex: 'plain', gloss: 1 });
  const f = fin([[0.012, -0.2], [0.062, -0.27], [0.066, -0.37], [0.012, -0.345]], 0.006);
  for (let i = 0; i < 3; i++) parts.push({ g: f, r: [0, (i * Math.PI * 2) / 3, 0], c: i ? feather : '#fffaf0', tex: 'fabric', dense: 4 });
  return mergeParts(parts).translate(0, -0.3, 0); // başlangıç noktası uca yakın: saplanınca gövdesi dışarıda kalır
}

/** Uçan ok (+Y uçuş yönü) */
export const arrowMesh = (type) => mesh(once(`arrow${type}`, () => arrow(type)), 0.006);

/** Uçan bomba / roket. Merkezi başlangıç noktasında; roketin burnu +Y */
export function thrownMesh(id) {
  if (id === 'bazooka') return mesh(once('rocket', rocket), 0.011);
  const { object } = worldWeapon(id);
  const c = once(`mid${id}`, () => {
    object.geometry.computeBoundingBox();
    return object.geometry.boundingBox.getCenter(new THREE.Vector3());
  });
  const g = new THREE.Group();
  object.position.copy(c).negate();
  g.add(object);
  g.scale.setScalar(1.3); // havada seçilebilsin
  return g;
}
