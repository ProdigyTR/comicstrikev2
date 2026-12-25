import * as THREE from 'three';
import { mergeParts, partsMaterial, hullMaterial } from '../fx/Toon.js';
import { gunDef } from './weapon/guns.js';

const cache = new Map();

function build(id) {
  const d = gunDef(id, false);
  const parts = Object.values(d.parts).flat();
  const turn = id === 'knife' ? 0 : 0;
  const geo = mergeParts(parts);
  for (const p of parts) p.g.dispose();
  const left = d.left?.p ?? null;
  return { geo, turn, tip: [...d.muzzle], left: left && ['popper', 'cannon', 'revolver'].includes(id) ? null : left && [...left] };
}

/**
 * Üçüncü şahıs (dünya) silah modeli: birinci şahıs modelin sade hâli (aynı renk ve siluet, tek ağ + kontur).
 * Başlangıç noktası sağ elin kabzayı tuttuğu yer, namlu -Z, yukarı +Y, metre. Geometri id başına bir kez kurulur.
 * Döner: { object, tip: [x,y,z] namlu ucu, left: [x,y,z] | null sol elin tuttuğu yer }
 */
export function worldWeapon(id) {
  if (!cache.has(id)) cache.set(id, build(id));
  const m = cache.get(id);
  const object = new THREE.Mesh(m.geo, partsMaterial('world'));
  const line = new THREE.Mesh(m.geo, hullMaterial(0.007, 'world'));
  line.raycast = () => {};
  line.name = 'ink';
  object.add(line);
  return { object, tip: [...m.tip], left: m.left ? [...m.left] : null };
}
