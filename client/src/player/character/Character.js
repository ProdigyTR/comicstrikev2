import * as THREE from 'three';
import { CHARACTERS } from '@comic-strike/shared/constants.js';
import { cleanLook } from '@comic-strike/shared/looks.js';
import { gunMaterial } from '../../fx/Toon.js';
import { worldWeapon } from '../weaponModels.js';
import { characterModel } from './build.js';
import { makeBones, B } from './rig.js';
import { characterMaterial, inkMaterial, fillPalette } from './material.js';
import { Animator, holdOf } from './Animator.js';
import { bowString } from './extras.js';

// ======================================================================
// Tek bir çizgi film karakteri: gövde + mürekkep (2 çizim, ortak iskelet) + eldeki silah.
// Hem oyundaki rakipler (RemotePlayer) hem menü önizlemesi (ui/CharacterPreview) bunu kullanır.
// ======================================================================

const noHit = () => {};
const FRAME = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.75); // kamera dışı eleme küresi (iskelet pozuna bakılmaz)
const _v = new THREE.Vector3();

export class Character {
  constructor() {
    this.root = new THREE.Group(); // ölünce devrilen, kaybolan kısım
    this.gun = new THREE.Group(); // silah (karakter uzayında, gövdeden bağımsız)
    this.outer = new THREE.Group();
    this.outer.add(this.root, this.gun);
    this.anim = new Animator();
    this.mat = characterMaterial();
    this.weapons = new Map();
    this.weapon = null;
    this.tip = new THREE.Object3D();
    this.tip.position.set(0, 0.05, -0.6);
    this.gun.add(this.tip);
    this.out = { gun: this.gun, left: null, body: this.root };
    this.flashT = 0;
    this.fx = { frozen: 0, burn: 0, poison: 0, shield: 0 };
  }

  /** Karakter, takım ve kişisel görünüm. Aynı çeşitse sadece renkler değişir */
  setLook(char, team, look) {
    const id = CHARACTERS[char] ? char : 'max';
    const l = cleanLook(look);
    const key = `${id}|${l.g}`;
    if (key !== this.key) {
      this.key = key;
      this.setModel(characterModel(id, l.g), id);
    }
    fillPalette(this.mat.pal, id, team, l);
    if (l.w !== this.camo) {
      this.camo = l.w;
      for (const w of this.weapons.values()) w.object.material = gunMaterial('world', l.w);
    }
  }

  setModel(model, id) {
    if (this.mesh) {
      this.root.remove(this.mesh, this.ink, this.bones[0]);
      this.skeleton.dispose();
    }
    this.model = model;
    this.far = false;
    model.rig.skullMouth = id === 'bones';
    const { bones, skeleton } = makeBones(model.rig);
    this.bones = bones;
    this.skeleton = skeleton;
    this.mesh = new THREE.SkinnedMesh(model.geo, this.mat.material);
    this.ink = new THREE.SkinnedMesh(model.ink, inkMaterial());
    this.root.add(bones[0]);
    for (const m of [this.mesh, this.ink]) {
      m.raycast = noHit; // isabet testi basit kutularla yapılır (RemotePlayer)
      m.boundingSphere = FRAME;
      m.bind(skeleton, new THREE.Matrix4());
      this.root.add(m);
    }
    this.anim.bind(model.rig, bones);
    if (this.anim.dead) this.anim.revive();
  }

  setWeapon(id) {
    if (this.weapon === id) return;
    this.weapon = id;
    if (this.model3d) this.gun.remove(this.model3d);
    this.model3d = null;
    this.string = null;
    this.out.left = null;
    this.anim.setHold(id);
    if (!id || id === 'none') return;
    let w = this.weapons.get(id);
    if (!w) {
      const { object, tip, left } = worldWeapon(id);
      object.material = gunMaterial('world', this.camo);
      object.traverse((o) => (o.raycast = noHit));
      // Çizgi film oranı: küçük silahlar elde kaybolmasın diye biraz büyütülür
      const k = holdOf(id).scale ?? 1.1;
      object.scale.multiplyScalar(k);
      w = { object, tip: new THREE.Vector3(...(tip ?? [0, 0.05, -0.5])).multiplyScalar(k), left: left ? new THREE.Vector3(...left).multiplyScalar(k) : null };
      if (id === 'bow') object.add((w.string = bowString()));
      this.weapons.set(id, w);
    }
    this.model3d = w.object;
    this.string = w.string ?? null;
    this.gun.add(w.object);
    this.tip.position.copy(w.tip);
    this.out.left = w.left;
  }

  /** Uzakta minik parçalar çizilmez (aynı köşeler, daha kısa üçgen listesi) */
  setFar(far) {
    if (far === this.far) return;
    this.far = far;
    this.mesh.geometry = far ? this.model.farGeo : this.model.geo;
    this.ink.geometry = far ? this.model.farInk : this.model.ink;
  }

  update(dt, s) {
    this.anim.update(dt, s, this.out);
    this.string?.draw(this.anim.pull ?? 0, !this.anim.dead);
  }

  /** Durum boyaları (0..1 hedef) + vurulma parlaması */
  tint(dt, frozen, burn, poison, shield) {
    const { fx } = this.mat;
    const k = 1 - Math.exp(-dt * 9);
    fx.x += ((frozen ? 1 : 0) - fx.x) * k;
    fx.y += ((burn ? 1 : 0) - fx.y) * k;
    fx.z += ((poison ? 1 : 0) - fx.z) * k;
    fx.w += ((shield ? 1 : 0) - fx.w) * k;
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.mat.flash.w = Math.max(0, this.flashT / 0.14) * 0.6;
    }
  }

  flash(color = '#fff2ea') {
    const c = new THREE.Color(color);
    this.mat.flash.set(c.r, c.g, c.b, 0.6);
    this.flashT = 0.14;
  }

  die(dir) {
    this.anim.die(dir);
    this.gun.visible = true;
  }

  revive() {
    this.root.quaternion.identity();
    this.root.position.set(0, 0, 0);
    this.root.scale.setScalar(1);
    this.gun.scale.setScalar(1);
    this.anim.revive();
    this.mat.flash.w = 0;
    this.flashT = 0;
  }

  headWorld(target = _v) {
    return this.bones[B.head].getWorldPosition(target);
  }

  dispose() {
    this.skeleton?.dispose();
    this.mat.material.dispose();
  }
}
