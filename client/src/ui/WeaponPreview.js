import * as THREE from 'three';
import { WEAPONS } from '@comic-strike/shared/constants.js';
import { weaponModel, paintWeapon, labelsMirrored } from '../player/weapon/build.js';
import { solidBounds } from './weaponIcons.js';

/**
 * Silah seçim ekranında 3 boyutlu, kendi etrafında dönen silah önizlemesi.
 * Birinci şahıs silah modelleri elsiz kurulur (geometriler oyunla ortaktır); her silah ilk seçildiğinde hazırlanır.
 */
export class WeaponPreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = null; // ilk gösterimde oluşturulur
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#fff4dc', '#56627e', 1.8));
    const light = new THREE.DirectionalLight('#ffffff', 2.4);
    light.position.set(2, 3, 2);
    this.scene.add(light);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 20);
    this.camera.position.set(0, 0.3, 1.5);
    this.camera.lookAt(0, 0, 0);
    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    this.models = {}; // id → ortalanmış model
    this.current = null;
    this.running = false;
    this.angle = 0;
  }

  show(id) {
    if (!WEAPONS[id] || this.current === id) return;
    this.current = id;
    this.pivot.clear();
    this.models[id] ??= this.build(id);
    this.pivot.add(this.models[id]);
    this.angle = -0.6;
  }

  setCamo(id) {
    if (this.camo === id) return;
    this.camo = id;
    for (const m of this.guns ?? []) paintWeapon(m, id);
  }

  /** Modeli ortala ve çerçeveye sığdır (yedek parçalar kapalı kalır) */
  build(id) {
    const model = weaponModel(id);
    const { group, parts, def } = model;
    paintWeapon(model, this.camo);
    (this.guns ??= []).push(model);
    // Yayın iki teli kirişin uçları ile kabza hizası arasında gergin dursun
    if (id === 'bow')
      for (const s of [0, 1]) {
        const g = parts[`string${s}`].g;
        const a = new THREE.Vector3(...def.tips[s]);
        const b = new THREE.Vector3(...def.nock);
        g.visible = true;
        g.position.copy(a).add(b).multiplyScalar(0.5);
        g.scale.set(1, 1, a.distanceTo(b));
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.sub(a).normalize());
      }
    const box = solidBounds(group);
    const size = box.getSize(new THREE.Vector3());
    const holder = new THREE.Group();
    group.position.sub(box.getCenter(new THREE.Vector3()));
    holder.add(group);
    holder.scale.setScalar(1.3 / Math.max(size.x, size.y * 2.45, size.z, 0.01));
    holder.rotation.z = 0.12;
    return holder;
  }

  start() {
    if (this.running) return;
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    }
    this.running = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.angle += dt * 1.1;
      this.pivot.rotation.y = this.angle;
      this.pivot.scale.x = labelsMirrored() ? -1 : 1; // sol el ayarı: yazılar düz okunsun
      const w = this.canvas.clientWidth || 300;
      const h = this.canvas.clientHeight || 170;
      if (this.w !== w || this.h !== h) {
        this.w = w;
        this.h = h;
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
  }
}
