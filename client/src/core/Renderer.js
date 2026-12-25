import * as THREE from 'three';
import { sketch } from '../fx/Toon.js';
import { skyDark } from '../world/Scenery.js';

const SKY = '#8ecae6';
const EMP_SKY = new THREE.Color('#15122b'); // EMP: elektrik kesilince gökyüzü / sis
const PARCHMENT = new THREE.Color('#ece2cb'); // gökyüzü / sis bu kâğıt rengine doğru soldurulur

/** Kâğıt dokusu: lif çizgileri + tanecikler (bir kez çizilir, ekranda tekrarlanır) */
function paperTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const img = g.getImageData(0, 0, S, S);
  // Sıcak, hafif sarımsı kâğıt; tanecikler çok ince
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 255 - rnd() * rnd() * 7;
    img.data[i] = v;
    img.data[i + 1] = v - 2;
    img.data[i + 2] = v - 7;
  }
  g.putImageData(img, 0, 0);
  // Kâğıt lifleri
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const a = rnd() * Math.PI;
    const l = 6 + rnd() * 18;
    g.strokeStyle = `rgba(150, 120, 95, ${0.015 + rnd() * 0.03})`;
    g.lineWidth = 0.6 + rnd();
    for (const ox of [0, -S, S]) {
      for (const oy of [0, -S, S]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 + 2, y + oy + Math.sin(a) * l * 0.5, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Ekranın üstüne çarpma (multiply) ile çizilen kâğıt dokusu + vinyet.
 * Eskiden CSS mix-blend-mode katmanıydı; tarayıcı bunu her karede ayrı bir yüzeyde
 * birleştiriyordu. Artık WebGL içinde tek bir üçgen çizimi.
 */
class PaperOverlay {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uPaper: { value: paperTexture() },
        uRes: { value: new THREE.Vector2(1, 1) },
        uPixelRatio: sketch.uPixelRatio,
        uBoil: sketch.uBoil,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPaper;
        uniform vec2 uRes;
        uniform float uPixelRatio;
        uniform float uBoil;
        varying vec2 vUv;
        void main() {
          // Kâğıt dokusu ekran pikseline sabit (kamera dönünce kaymaz)
          vec3 paper = texture2D(uPaper, gl_FragCoord.xy / uPixelRatio / 256.0).rgb;
          vec2 c = vUv - 0.5;
          c.x *= uRes.x / uRes.y;
          // Eski resim kenarları gibi hafif, sıcak vinyet
          float vig = 1.0 - smoothstep(0.55, 1.15, length(c)) * 0.2;
          gl_FragColor = vec4(paper * vig, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
    });
    // Tek büyük üçgen ekranı kaplar
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  setSize(w, h) {
    this.material.uniforms.uRes.value.set(w, h);
  }
}

/** Çözünürlük ve gölge ayarı. auto: kare hızı düşerse çözünürlük kendiliğinden iner, toparlayınca çıkar */
const QUALITY = {
  low: { ratio: 0.75, shadow: 1024 },
  medium: { ratio: 1, shadow: 1536 },
  high: { ratio: 1.5, shadow: 2048 },
  auto: { ratio: 1.25, shadow: 2048, dynamic: true },
};
const STEPS = [0.55, 0.65, 0.75, 0.85, 1, 1.25, 1.5, 2];
const _p = new THREE.Vector3();

/** WebGL renderer, sahne, kamera ve ışıklar. */
export class Renderer {
  constructor(canvas, settings) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // yayında derleme günlüğü beklenmez
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    // Gölgeyi sadece harita oluşturur ve harita hareket etmez: gölge haritası her karede değil,
    // yalnızca harita yüklenince bir kez çizilir ve bulanıklaştırılır (VSM). Pikselde tek okuma, yumuşak kenar.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 50, 190); // uzak yerler gökyüzüne karışır (hava perspektifi)

    this.camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.08, 420);
    this.camera.rotation.order = 'YXZ';

    this.hemi = new THREE.HemisphereLight('#c3d9f7', '#c2a68c', 1.9);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight('#ffe6bd', 2.1);
    sun.position.set(30, 60, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2.4;
    sun.shadow.blurSamples = 10;
    this.scene.add(sun, sun.target);
    this.sun = sun;
    this.mood = { hemi: 1.9, sunI: 2.1 };
    this.dark = 0;

    this.paper = new PaperOverlay();
    this.resizeListeners = [];
    this.frameMs = 16;
    this.slow = 0;
    this.fast = 0;
    this.retryAt = 0;
    this.topMs = 0; // en üst basamakta ölçülen yavaş kare süresi
    this.holdAt = 0; // bu ana kadar çözünürlüğe dokunma (sn)
    this.applyQuality(settings.quality);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** Haritanın ışığı ve sisi (bkz. materials.js MOODS) */
  setMood(mood, map) {
    this.mood = mood;
    this.hemi.color.set(mood.sky);
    this.hemi.groundColor.set(mood.ground);
    this.sun.color.set(mood.sun);
    sketch.uSkyRim.value.set(mood.rim);
    sketch.uNight.value = mood.night ?? 0;
    this.skyBase = new THREE.Color(mood.fog);
    this.scene.fog.near = mood.near;
    this.scene.fog.far = mood.far;
    // Güneş kamerası haritayı tam sarsın: gölge çözünürlüğü boşa gitmesin
    const { sun } = this;
    const b = map.bounds;
    _p.set(...mood.dir).normalize();
    sun.position.copy(_p).multiplyScalar(110);
    sun.target.position.set(0, 0, 0);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    const cam = sun.shadow.camera;
    cam.position.copy(sun.position);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const inv = cam.matrixWorld.clone().invert();
    const e = { l: 1e9, r: -1e9, b: 1e9, t: -1e9, n: 1e9, f: -1e9 };
    const top = Math.min(26, Math.max(8, ...map.boxes.filter((q) => q.max[0] - q.min[0] < 100 && Math.abs(q.min[0]) < b.x + 6 && Math.abs(q.min[2]) < b.z + 6).map((q) => q.max[1])));
    for (const x of [-b.x - 2, b.x + 2]) for (const y of [-3, top]) for (const z of [-b.z - 2, b.z + 2]) {
      _p.set(x, y, z).applyMatrix4(inv);
      e.l = Math.min(e.l, _p.x);
      e.r = Math.max(e.r, _p.x);
      e.b = Math.min(e.b, _p.y);
      e.t = Math.max(e.t, _p.y);
      e.n = Math.min(e.n, -_p.z);
      e.f = Math.max(e.f, -_p.z);
    }
    Object.assign(cam, { left: e.l, right: e.r, bottom: e.b, top: e.t, near: Math.max(0.5, e.n - 14), far: e.f + 4 });
    cam.updateProjectionMatrix();
    this.dark = -1;
    this.setDark(0);
  }

  /** EMP karartması: k = 0 (normal) .. 1 (elektrik kesik). Her kare yumuşakça hedefe yaklaştırılır. */
  setDark(k) {
    if (Math.abs(k - this.dark) < 0.001) return;
    this.dark = k;
    this.hemi.intensity = this.mood.hemi * (1 - k * 0.78);
    this.sun.intensity = this.mood.sunI * (1 - k * 0.9);
    skyDark.value = k;
    if (this.skyBase) {
      this.scene.background.copy(this.skyBase).lerp(EMP_SKY, k * 0.85);
      this.scene.fog.color.copy(this.scene.background);
    }
    // Çimenin aldığı ışık (kendi shader'ı var): ortam + güneş
    this.lit ??= new THREE.Color();
    this.lit.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.27);
    this.lit.r += this.hemi.color.r * this.hemi.intensity * 0.29;
    this.lit.g += this.hemi.color.g * this.hemi.intensity * 0.29;
    this.lit.b += this.hemi.color.b * this.hemi.intensity * 0.29;
    this.onLit?.(this.lit);
  }

  get aspect() {
    return window.innerWidth / window.innerHeight;
  }

  /** Harita değişince gölge haritasını bir kez yeniden çiz */
  refreshShadows() {
    this.renderer.shadowMap.needsUpdate = true;
  }

  applyQuality(quality) {
    const q = QUALITY[quality] ?? QUALITY.auto;
    if (q === this.quality) return; // ses / hassasiyet kaydırıcısı oynarken gölgeler yeniden çizilmesin
    this.quality = q;
    this.holdAt = 0;
    this.maxRatio = Math.min(window.devicePixelRatio, q.ratio, 2);
    if (q.ratio < 1) this.maxRatio = q.ratio * Math.min(window.devicePixelRatio, 1.25);
    this.setRatio(this.maxRatio);
    if (this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.mapPass?.dispose();
      this.sun.shadow.map = this.sun.shadow.mapPass = null;
    }
    this.refreshShadows();
    this.resize();
  }

  setRatio(r) {
    this.ratio = r;
    this.renderer.setPixelRatio(r);
    sketch.uPixelRatio.value = r;
  }

  /** Dinamik çözünürlük: kare süresi uzarsa bir basamak in, uzun süre akıcıysa bir basamak çıkmayı dene */
  adapt(dt, now) {
    if (!this.quality.dynamic || document.hidden || dt > 0.2 || now < this.holdAt) return;
    this.frameMs += (dt * 1000 - this.frameMs) * 0.05;
    if (this.frameMs > 19.5) this.slow += dt;
    else this.slow = Math.max(0, this.slow - dt * 2);
    this.fast = this.frameMs < 17.6 ? this.fast + dt : 0;
    if (this.slow > 1.2) {
      const next = STEPS.filter((s) => s < this.ratio - 0.01).pop();
      this.slow = 0;
      this.fast = 0;
      if (this.ratio > this.maxRatio - 0.01) this.topMs = this.frameMs;
      if (!next) {
        // En altta da hızlanmadıysa sorun çözünürlük değil (30 / 50 Hz ekran, pil tasarrufu, işlemci): boşuna bulanık kalmasın
        if (this.frameMs > this.topMs * 0.92) {
          this.holdAt = now + 600;
          this.setRatio(this.maxRatio);
          this.frameMs = 16;
        }
        return;
      }
      // Yeni çıkılan basamak tutmadıysa bir süre tekrar deneme
      this.retryAt = now + Math.min(240, (this.backoff = Math.min(240, (this.backoff ?? 10) * 2)));
      this.setRatio(next);
      this.frameMs = 16;
    } else if (this.fast > 6 && now > this.retryAt && this.ratio < this.maxRatio - 0.01) {
      this.fast = 0;
      this.setRatio(Math.min(this.maxRatio, STEPS.find((s) => s > this.ratio + 0.01) ?? this.maxRatio));
      this.frameMs = 16;
    }
  }

  onResize(fn) {
    this.resizeListeners.push(fn);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.paper.setSize(w, h);
    for (const fn of this.resizeListeners) fn(w / h);
  }

  render(overlay, dt = 0.016) {
    const r = this.renderer;
    r.info.reset();
    sketch.uTime.value = (performance.now() / 1000) % 3600;
    r.clear();
    r.render(this.scene, this.camera);
    if (overlay?.visible) {
      r.clearDepth();
      r.render(overlay.scene, overlay.camera);
    }
    r.render(this.paper.scene, this.paper.camera);
    this.adapt(dt, performance.now() / 1000);
  }
}
