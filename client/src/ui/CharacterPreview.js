import * as THREE from 'three';
import { Character } from '../player/character/Character.js';
import { B } from '../player/character/rig.js';
import { blobShadow } from '../player/character/extras.js';
import { sketch } from '../fx/Toon.js';

// Işık hacminin (köşe karartması) dışında, yukarıda bir yer: menüde açık haritadan etkilenmesin
const HIGH = 400;
const IDLE = { vf: 0, vr: 0, vy: 0, dyaw: 0, pitch: 0, air: false, run: false, crouch: 0 };

function stage() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#cfdcf7', '#c2a68c', 1.75));
  const sun = new THREE.DirectionalLight('#ffeac6', 1.9);
  sun.position.set(-4, 7, -4);
  scene.add(sun, sun.target);
  return scene;
}

/**
 * Menüde kendi etrafında yavaşça dönen karakter (WeaponPreview'in karakter hâli).
 * show({ char, look, team, weapon }) → start() / stop(). Çizici ilk start'ta oluşur, durunca hiç iş yapmaz.
 * Sürükleyerek döndürülebilir. wave() el sallatır.
 */
export class CharacterPreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = null;
    this.scene = stage();
    this.pivot = new THREE.Group();
    this.pivot.position.y = HIGH;
    this.scene.add(this.pivot);
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30);
    this.char3d = null;
    this.running = false;
    this.angle = 0.45;
    this.drag = null;
    canvas.addEventListener('pointerdown', (ev) => {
      this.drag = { x: ev.clientX, a: this.angle };
      canvas.setPointerCapture?.(ev.pointerId);
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (this.drag) this.angle = this.drag.a + (ev.clientX - this.drag.x) * 0.012;
    });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => (this.drag = null));
  }

  /** weapon: silah id'si | 'none' (eli boş) */
  show({ char = 'max', look = null, team = 'red', weapon = 'rifle' } = {}) {
    if (!this.char3d) {
      this.char3d = new Character();
      this.pivot.add(this.char3d.outer, blobShadow());
    }
    const changed = this.key && this.key !== `${char}|${look?.g}`;
    this.key = `${char}|${look?.g}`;
    this.char3d.setLook(char, team, look);
    this.char3d.setWeapon(weapon);
    if (changed) this.wave(); // yeni karakter selam verir
  }

  wave() {
    this.char3d?.anim.startEmote('wave');
  }

  start() {
    if (this.running) return;
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    }
    if (!this.char3d) this.show();
    this.running = true;
    const run = (this.run = (this.run ?? 0) + 1); // dur-başlat arka arkaya gelirse eski döngü sürmesin
    let last = performance.now();
    const loop = (now) => {
      if (!this.running || run !== this.run) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!this.drag) this.angle += dt * 0.55;
      this.draw(dt);
      requestAnimationFrame(loop);
    };
    // İlk çizimden önce boya programları arka planda derlensin (menü donmasın)
    this.ready ??= this.renderer.compileAsync(this.scene, this.camera).catch(() => null);
    this.ready.then(() => requestAnimationFrame(loop));
  }

  draw(dt) {
    const w = this.canvas.clientWidth || 260;
    const h = this.canvas.clientHeight || 340;
    if (this.w !== w || this.h !== h) {
      this.w = w;
      this.h = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      // Boyu (şapkayla ~2.05 m) ve silahla enini sığdır
      const half = Math.tan((this.camera.fov * Math.PI) / 360);
      const d = Math.max(1.16 / half, 0.82 / (half * this.camera.aspect));
      this.camera.position.set(0, HIGH + 1.25, -d);
      this.camera.lookAt(0, HIGH + 1.0, 0);
      this.camera.updateProjectionMatrix();
    }
    this.pivot.rotation.y = this.angle;
    this.char3d.update(dt, IDLE);
    sketch.uTime.value = (performance.now() / 1000) % 3600;
    this.renderer.render(this.scene, this.camera);
  }

  stop() {
    this.running = false;
  }

  /** Bkz. characterPortrait */
  portrait(who, size) {
    return characterPortrait(who, size);
  }

  dispose() {
    this.stop();
    this.char3d?.dispose();
    this.renderer?.dispose();
  }
}

let studio = null;
const shots = new Map();

/**
 * Omuzdan yukarı portre (saydam zeminli PNG, data URL). Sonuç saklanır: aynı görünüm bir kez çizilir.
 * renderer verilirse (ör. view.renderer) onun bağlamı kullanılır; verilmezse küçük bir çizici bir kez açılır.
 */
export function characterPortrait({ char = 'max', look = null, team = 'red' } = {}, size = 128, renderer = null) {
  const key = JSON.stringify([char, look, team, size]);
  if (shots.has(key)) return shots.get(key);
  studio ??= { scene: stage(), cam: new THREE.PerspectiveCamera(24, 1, 0.1, 20), who: null };
  const st = studio;
  if (!st.who) {
    st.who = new Character();
    st.who.outer.position.y = HIGH;
    st.scene.add(st.who.outer);
  }
  st.who.setLook(char, team, look);
  st.who.setWeapon('none');
  for (let i = 0; i < 20; i++) st.who.update(0.05, IDLE);
  st.who.anim.look.x = 0;
  st.who.anim.blinkAt = 2;
  st.who.update(0.05, IDLE);
  st.scene.updateMatrixWorld(true);
  const c = st.who.bones[B.head].getWorldPosition(new THREE.Vector3());
  st.cam.position.set(-0.75, c.y + 0.22, -2.05);
  st.cam.lookAt(0, c.y + 0.13, 0);
  let url;
  if (renderer) url = renderInto(renderer, st, size);
  else {
    st.gl ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    st.gl.setPixelRatio(1);
    st.gl.setSize(size, size, false);
    st.gl.render(st.scene, st.cam);
    url = st.gl.domElement.toDataURL('image/png');
  }
  shots.set(key, url);
  return url;
}

const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** Var olan çiziciyle ara tuvale çiz, pikselleri oku */
function renderInto(r, st, size) {
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  const old = { rt: r.getRenderTarget(), color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), auto: r.autoClear };
  r.setRenderTarget(rt);
  r.setClearColor(0x000000, 0);
  r.autoClear = true;
  r.clear();
  r.render(st.scene, st.cam);
  const px = new Uint8Array(size * size * 4);
  r.readRenderTargetPixels(rt, 0, 0, size, size, px);
  r.setRenderTarget(old.rt);
  r.setClearColor(old.color, old.alpha);
  r.autoClear = old.auto;
  rt.dispose();
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  // Y eksenini çevir; ara hedef doğrusal renktedir → sRGB
  for (let y = 0; y < size; y++) {
    const from = (size - 1 - y) * size * 4;
    for (let x = 0; x < size * 4; x++) {
      const v = px[from + x];
      img.data[y * size * 4 + x] = x % 4 === 3 ? v : toSrgb(v / 255) * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
