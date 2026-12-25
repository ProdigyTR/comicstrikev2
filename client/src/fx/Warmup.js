import * as THREE from 'three';
import { WEAPONS } from '@comic-strike/shared/constants.js';
import { gunMaterial } from './Toon.js';
import { worldWeapon } from '../player/weaponModels.js';
import { iceBlock, bowString } from '../player/character/extras.js';
import { thrownMesh, arrowMesh } from './Thrown.js';

/**
 * Sahneyi (gizli ve görüş dışı her şey dahil) ekranın 8x8 piksellik köşesine bir kez çizer:
 * gölgelendiriciler derlenir, köşe verileri ve dokular ekran kartına gider. Sonraki kare üstünü siler.
 * Ara hedefe değil doğrudan ekrana çizilir: three.js ara hedef için ayrı gölgelendirici derler, işe yaramaz.
 */
export function drawAll(renderer, scene, camera) {
  const was = [];
  scene.traverse((o) => {
    if (o.visible && !o.frustumCulled) return;
    was.push([o, o.visible, o.frustumCulled]);
    o.visible = true;
    o.frustumCulled = false;
  });
  const size = renderer.getSize(new THREE.Vector2());
  renderer.setViewport(0, 0, 8, 8);
  renderer.setScissor(0, 0, 8, 8);
  renderer.setScissorTest(true);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, size.x, size.y);
  renderer.setScissor(0, 0, size.x, size.y);
  for (const [o, v, c] of was) {
    o.visible = v;
    o.frustumCulled = c;
  }
}

/** Maç ortasında ilk kez ortaya çıkan nesneler: buz, ok, bomba, roket, düşen silah... (haritanın altında, geçici) */
export function showroom(extra = []) {
  const g = new THREE.Group();
  g.position.y = -60;
  g.add(iceBlock(), arrowMesh(0), arrowMesh(1), arrowMesh(2), thrownMesh('bazooka'), bowString(), ...extra);
  for (const id of Object.keys(WEAPONS)) g.add(worldWeapon(id).object);
  const camo = worldWeapon('rifle').object;
  camo.material = gunMaterial('world', 'orman');
  g.add(camo);
  return g;
}
