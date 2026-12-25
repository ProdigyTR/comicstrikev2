import * as THREE from 'three';
import { mergeParts, partsMaterial, gunMaterial, hullMaterial } from '../../fx/Toon.js';
import { WEAPONS } from '@comic-strike/shared/constants.js';
import { Kit } from './kit.js';
import { gunDef } from './guns.js';

export const VIEW_INK = 0.0015; // birinci şahıs kontur kalınlığı (m)
/** Sadece animasyon sırasında görünen takımlar */
export const SPARE = new Set(['drop', 'shell', 'loader', 'head0', 'head1', 'head2', 'string0', 'string1']);

const geos = new Map(); // id → { def, pieces: { takım: geometri } }

/** Yayın hareketli küçük parçaları: ip telleri ve ok uçları */
function bowExtras(k) {
  for (const s of [0, 1]) {
    k.on(`string${s}`);
    k.tube([[0.5, 0], [0.5, 0.0016], [-0.5, 0.0016], [-0.5, 0]], { c: '#fff3d6', seg: 6 });
  }
  const y = 0.052, z = -0.62;
  k.on('head0', [0, y, 0.05]);
  k.prof([[z + 0.01, y - 0.004], [z + 0.014, y - 0.015], [z - 0.045, y], [z + 0.014, y + 0.015], [z + 0.01, y + 0.004]], 0.005, { c: '#dfe6f2', b: 0.0015, gloss: 0.8, wear: 0.6 });
  k.tube([[z + 0.03, 0.0048], [z, 0.0048], [z - 0.004, 0.003]], { y, c: '#aab2c6', seg: 8, gloss: 0.6 });
  k.on('head1', [0, y, 0.05]);
  k.saus([[0, y, z + 0.02], [0, y, z - 0.014]], [0.0095, 0.0105], { c: '#f6ead0', tex: 'fabric', dense: 3, rings: 4, seg: 8 });
  k.saus([[0, y, z - 0.002], [0, y + 0.006, z - 0.026], [0, y + 0.02, z - 0.05]], [0.0125, 0.0115, 0.0012], { c: '#ff8a1f', gloss: 2, rings: 8, seg: 8, up: [1, 0, 0] });
  k.saus([[0, y + 0.002, z - 0.004], [0.004, y + 0.014, z - 0.012], [0.003, y + 0.032, z - 0.014]], [0.0085, 0.007, 0.0008], { c: '#ffe066', gloss: 2, rings: 6, seg: 7, up: [1, 0, 0] });
  k.on('head2', [0, y, 0.05]);
  k.prof([[z + 0.012, y - 0.005], [z + 0.002, y - 0.013], [z - 0.042, y], [z + 0.002, y + 0.013], [z + 0.012, y + 0.005]], 0.006, { c: '#9bd13c', b: 0.0018, gloss: 0.9, wear: 0.5 });
  k.ball(0, y - 0.013, z - 0.004, [0.0042, 0.0062, 0.0042], { c: '#c4f25a', gloss: 2, seg: 8 });
  k.ball(0.002, y - 0.002, z - 0.03, [0.004, 0.004, 0.004], { c: '#c4f25a', gloss: 2, seg: 8 });
}

// Yazılar: { geo, v0, v1, i0, i1, c } köşe ve üçgen aralıkları, c: z'de iki kat orta nokta
const labels = [];
let flipped = false;

function flip({ geo, v0, v1, i0, i1, c }) {
  const p = geo.attributes.position;
  for (let i = v0; i < v1; i++) p.setZ(i, c - p.getZ(i));
  p.needsUpdate = true;
  const x = geo.index;
  for (let i = i0; i < i1; i += 3) {
    const a = x.getX(i);
    x.setX(i, x.getX(i + 1));
    x.setX(i + 1, a);
  }
  x.needsUpdate = true;
}

/** Sol el: sahne aynalandığı için yazılar kendi içinde de çevrilir, düz okunur */
export function mirrorLabels(on) {
  if (on === flipped) return;
  flipped = on;
  labels.forEach(flip);
}
export const labelsMirrored = () => flipped;

/** Yazı köşelerini (aTag = 1) bul; nitelik ekran kartına hiç gitmeden silinir */
function findLabels(geo) {
  const tag = geo.attributes.aTag;
  if (!tag) return;
  const x = geo.index;
  const p = geo.attributes.position;
  for (let i = 0; i < tag.count; i++) {
    if (!tag.array[i]) continue;
    // Aynı yandaki bitişik köşeler tek yazıdır
    const l = { geo, v0: i, v1: i, i0: 0, i1: 0, c: 0 };
    const side = Math.sign(p.getX(i));
    let lo = Infinity, hi = -Infinity;
    while (l.v1 < tag.count && tag.array[l.v1] && Math.sign(p.getX(l.v1)) === side) {
      const z = p.getZ(l.v1++);
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
    }
    l.c = lo + hi;
    while (x.getX(l.i0) < l.v0) l.i0 += 3;
    l.i1 = l.i0;
    while (l.i1 < x.count && x.getX(l.i1) < l.v1) l.i1 += 3;
    labels.push(l);
    if (flipped) flip(l);
    i = l.v1 - 1;
  }
  geo.deleteAttribute('aTag');
}

function source(id) {
  if (!geos.has(id)) {
    const def = gunDef(id, true);
    const pieces = {};
    const add = (parts) => {
      for (const [name, list] of Object.entries(parts)) {
        pieces[name] = mergeParts(list);
        findLabels(pieces[name]);
        for (const p of list) p.g.dispose();
      }
    };
    add(def.parts);
    if (id === 'bow') {
      const k = new Kit(true);
      bowExtras(k);
      delete k.parts.body;
      Object.assign(def.pivot, k.pivot);
      add(k.parts);
    }
    def.parts = null; // kaynak parçalar artık gereksiz
    geos.set(id, { def, pieces });
  }
  return geos.get(id);
}

/** Kurulu mu (kurulmadıysa ilk kullanımda ~10-25 ms sürer) */
export const isBuilt = (id) => geos.has(id);

/**
 * Silah modeli kur (geometriler paylaşılır). Döner: { id, def, group, parts: { ad: { g, spin, pivot } }, tris }
 *   g: animasyonla oynayan grup (dönme noktasında) · spin: g'nin içinde, kendi ekseninde dönme (silindir, vana)
 */
export function weaponModel(id) {
  const { def, pieces } = source(id);
  const group = new THREE.Group();
  const parts = {};
  let tris = 0;
  const put = (name, geo) => {
    const pivot = new THREE.Vector3(...(def.pivot[name === 'drop' ? 'mag' : name] ?? [0, 0, 0]));
    const mesh = new THREE.Mesh(geo, partsMaterial('view'));
    const ink = new THREE.Mesh(geo, hullMaterial(VIEW_INK, 'view'));
    ink.name = 'ink';
    mesh.userData.camo = !/^(string|head|shell|loader)/.test(name); // kamuflaj alır mı
    mesh.add(ink);
    mesh.position.copy(pivot).negate();
    const g = new THREE.Group();
    const spin = new THREE.Group();
    spin.add(mesh);
    g.add(spin);
    g.position.copy(pivot);
    g.visible = !SPARE.has(name);
    g.userData.spare = SPARE.has(name);
    group.add(g);
    parts[name] = { g, spin, pivot };
    tris += geo.index.count / 3;
  };
  for (const [name, geo] of Object.entries(pieces)) put(name, geo);
  // Boş şarjör yere düşerken yenisi elde gelir: ikinci kopya (geometri ortak)
  if (pieces.mag && ['rifle', 'carbine', 'smg', 'awp', 'popper', 'cannon'].includes(id)) put('drop', pieces.mag);
  return { id, def, group, parts, tris, cat: WEAPONS[id].cat };
}

/** Birinci şahıs modelini kamufle et (camo: shared/looks.js CAMOS id'si ya da null) */
export function paintWeapon(model, camo) {
  const m = gunMaterial('view', camo);
  model.group.traverse((o) => {
    if (o.userData.camo) o.material = m;
  });
}
