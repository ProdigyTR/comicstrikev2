import * as THREE from 'three';
import { SPRAY } from '@comic-strike/shared/constants.js';
import { sprayTexture } from './Sprays.js';
import { toon } from './Toon.js';
import { t } from '../i18n.js';

// ======================================================================
// Çizgi film efektleri: namlu alevi, çarpma kıvılcımı, taş / tahta kırığı, patlama, duman, iz mermisi,
// boş kovan, mermi izi ve "KAPOW!" yazıları.
//
// Bütün parçacıklar TEK örneklenmiş mesh'tir (1 çizim çağrısı, tek resim atlası). Mermi izleri de öyle.
// Resimler gri tonda boyanır, rengi parçacık verir. Harici dosya yoktur.
// ======================================================================

const INK = '#3a2a35';
const rand = (a, b) => a + Math.random() * (b - a);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function starPath(g, cx, cy, spikes, outer, inner, jitter = 0) {
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = (i % 2 ? inner : outer) * (1 + (Math.random() - 0.5) * jitter);
    const a = (i / (spikes * 2)) * Math.PI * 2;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
}

/** Elle çizilmiş gibi, biri kalın biri ince iki kat kontur */
function sketchStroke(g, width, path) {
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = width;
  path();
  g.stroke();
}

let _star;
/** Eski API: yıldız dokusu (silah modeli kullanabilir) */
export function starTexture() {
  return (_star ??= canvasTexture(128, 128, (g, s) => {
    starPath(g, s / 2, s / 2, 9, s * 0.48, s * 0.2, 0.25);
    g.fillStyle = '#ffb02e';
    g.fill();
    starPath(g, s / 2, s / 2, 9, s * 0.34, s * 0.15, 0.3);
    g.fillStyle = '#ffe17a';
    g.fill();
    starPath(g, s / 2, s / 2, 7, s * 0.2, s * 0.1, 0.3);
    g.fillStyle = '#fffdf0';
    g.fill();
  }));
}

// ---------------- Parçacık atlası (4 x 4 hücre) ----------------

const CELL = 256;
const N = 4;
const C = { star: 0, puff: 1, puff2: 2, cloud: 3, flame: 4, burst: 5, ink: 6, ring: 7, chip: 8, splinter: 9, streak: 10, drop: 11, flake: 12, leaf: 13, flash: 14, shard: 15 };

/** Üç tonlu yumuşak bulut kümesi. blobs: [x, y, r] (0..1) */
function cloudPaint(g, s, blobs, line = 7) {
  const shape = (dx, dy, k, grow = 0) => {
    g.beginPath();
    for (const [x, y, r] of blobs) {
      g.moveTo(s * x + dx + s * r * k + grow, s * y + dy);
      g.arc(s * x + dx, s * y + dy, s * r * k + grow, 0, Math.PI * 2);
    }
    g.fill();
  };
  g.fillStyle = 'rgb(120, 104, 128)';
  shape(0, 0, 1, line);
  g.fillStyle = 'rgb(186, 180, 200)';
  shape(0, 0, 1);
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgb(226, 222, 232)';
  shape(-s * 0.02, -s * 0.05, 0.92);
  g.fillStyle = 'rgb(255, 254, 250)';
  shape(-s * 0.04, -s * 0.1, 0.66);
  g.restore();
}

const PAINT = {
  star(g, s) {
    const v = [];
    for (let i = 0; i < 18; i++) v.push((i % 2 ? 0.19 : 0.47) * (0.86 + Math.random() * 0.2));
    const path = (k) => {
      g.beginPath();
      v.forEach((r, i) => g.lineTo(s / 2 + Math.cos((i / 18) * 6.283) * r * s * k, s / 2 + Math.sin((i / 18) * 6.283) * r * s * k));
      g.closePath();
    };
    g.fillStyle = 'rgb(196, 150, 120)';
    path(1);
    g.fill();
    g.fillStyle = 'rgb(255, 236, 190)';
    path(0.8);
    g.fill();
    g.fillStyle = '#fff';
    path(0.52);
    g.fill();
  },
  puff: (g, s) => cloudPaint(g, s, [[0.5, 0.52, 0.27], [0.33, 0.56, 0.17], [0.67, 0.55, 0.18], [0.44, 0.35, 0.18], [0.61, 0.37, 0.16], [0.5, 0.68, 0.18]]),
  puff2: (g, s) => cloudPaint(g, s, [[0.48, 0.5, 0.25], [0.66, 0.44, 0.19], [0.32, 0.45, 0.18], [0.55, 0.67, 0.19], [0.36, 0.64, 0.15], [0.53, 0.31, 0.16]]),
  cloud: (g, s) => cloudPaint(g, s, [[0.5, 0.5, 0.3], [0.27, 0.56, 0.2], [0.73, 0.55, 0.2], [0.38, 0.32, 0.2], [0.63, 0.32, 0.2], [0.42, 0.72, 0.19], [0.62, 0.72, 0.18]], 4),
  flame(g, s) {
    const drop = (k, col, dy) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(s * 0.5, s * (0.5 - 0.46 * k) + dy);
      g.bezierCurveTo(s * (0.5 + 0.12 * k), s * (0.5 - 0.2 * k) + dy, s * (0.5 + 0.36 * k), s * 0.5 + dy, s * (0.5 + 0.3 * k), s * (0.5 + 0.22 * k) + dy);
      g.bezierCurveTo(s * (0.5 + 0.24 * k), s * (0.5 + 0.44 * k) + dy, s * (0.5 - 0.24 * k), s * (0.5 + 0.44 * k) + dy, s * (0.5 - 0.3 * k), s * (0.5 + 0.22 * k) + dy);
      g.bezierCurveTo(s * (0.5 - 0.34 * k), s * (0.5 + 0.02 * k) + dy, s * (0.5 - 0.14 * k), s * (0.5 - 0.06 * k) + dy, s * 0.5, s * (0.5 - 0.46 * k) + dy);
      g.fill();
    };
    drop(1, 'rgb(255, 120, 70)', 0);
    drop(0.76, 'rgb(255, 190, 90)', s * 0.07);
    drop(0.46, 'rgb(255, 250, 215)', s * 0.13);
  },
  burst(g, s) {
    const path = (k, j) => starPath(g, s / 2, s / 2, 13, s * 0.49 * k, s * 0.31 * k, j);
    path(1, 0.22);
    g.fillStyle = 'rgb(232, 84, 48)';
    g.fill();
    path(0.82, 0.2);
    g.fillStyle = 'rgb(255, 158, 58)';
    g.fill();
    path(0.6, 0.2);
    g.fillStyle = 'rgb(255, 224, 120)';
    g.fill();
    path(0.36, 0.2);
    g.fillStyle = '#fffdf2';
    g.fill();
  },
  ink(g, s) {
    g.fillStyle = '#fff';
    const c = s / 2;
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = s * (0.15 + 0.07 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 9));
      g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    g.fill();
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * 6.283 + Math.random() * 0.4;
      const d = s * rand(0.24, 0.43);
      const r = s * rand(0.016, 0.045);
      g.beginPath();
      g.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, r * 1.7, r, a, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgba(255, 255, 255, 0.9)';
  },
  ring(g, s) {
    for (const [r, w, a] of [[0.4, 0.09, 0.35], [0.42, 0.045, 1]]) {
      g.strokeStyle = `rgba(255, 255, 255, ${a})`;
      g.lineWidth = s * w;
      g.beginPath();
      for (let i = 0; i <= 48; i++) {
        const q = (i / 48) * 6.283;
        const rr = s * r * (1 + 0.03 * Math.sin(q * 7));
        g.lineTo(s / 2 + Math.cos(q) * rr, s / 2 + Math.sin(q) * rr);
      }
      g.stroke();
    }
  },
  chip(g, s) {
    const p = [[0.2, 0.42], [0.42, 0.16], [0.76, 0.28], [0.84, 0.62], [0.52, 0.84], [0.26, 0.7]];
    const path = () => {
      g.beginPath();
      for (const [x, y] of p) g.lineTo(x * s, y * s);
      g.closePath();
    };
    path();
    g.fillStyle = 'rgb(190, 184, 196)';
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    for (const [x, y] of [[0.2, 0.42], [0.42, 0.16], [0.76, 0.28], [0.52, 0.5]]) g.lineTo(x * s, y * s);
    g.fill();
    sketchStroke(g, 14, path);
  },
  splinter(g, s) {
    const path = () => {
      g.beginPath();
      for (const [x, y] of [[0.04, 0.52], [0.3, 0.42], [0.96, 0.46], [0.7, 0.58], [0.34, 0.6]]) g.lineTo(x * s, y * s);
      g.closePath();
    };
    path();
    g.fillStyle = '#fff';
    g.fill();
    sketchStroke(g, 9, path);
  },
  streak(g, s) {
    const lg = g.createLinearGradient(0, 0, s, 0);
    lg.addColorStop(0, 'rgba(255, 255, 255, 0)');
    lg.addColorStop(0.75, 'rgba(255, 255, 255, 0.9)');
    lg.addColorStop(1, 'rgba(255, 255, 255, 1)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(0, s / 2);
    g.quadraticCurveTo(s * 0.8, s * 0.28, s * 0.94, s * 0.42);
    g.quadraticCurveTo(s, s / 2, s * 0.94, s * 0.58);
    g.quadraticCurveTo(s * 0.8, s * 0.72, 0, s / 2);
    g.fill();
  },
  drop(g, s) {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(s * 0.08, s * 0.5);
    g.bezierCurveTo(s * 0.5, s * 0.34, s * 0.62, s * 0.2, s * 0.78, s * 0.32);
    g.bezierCurveTo(s * 1, s * 0.46, s * 0.94, s * 0.74, s * 0.7, s * 0.72);
    g.bezierCurveTo(s * 0.52, s * 0.7, s * 0.4, s * 0.56, s * 0.08, s * 0.5);
    g.fill();
  },
  flake(g, s) {
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    g.lineWidth = s * 0.07;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.283;
      const at = (d, o = 0) => [s / 2 + Math.cos(a) * d * s - Math.sin(a) * o * s, s / 2 + Math.sin(a) * d * s + Math.cos(a) * o * s];
      g.beginPath();
      g.moveTo(s / 2, s / 2);
      g.lineTo(...at(0.42));
      g.moveTo(...at(0.36, 0.12));
      g.lineTo(...at(0.24));
      g.lineTo(...at(0.36, -0.12));
      g.stroke();
    }
  },
  leaf(g, s) {
    const path = () => {
      g.beginPath();
      g.moveTo(s * 0.1, s * 0.6);
      g.quadraticCurveTo(s * 0.4, s * 0.1, s * 0.92, s * 0.32);
      g.quadraticCurveTo(s * 0.7, s * 0.86, s * 0.1, s * 0.6);
      g.closePath();
    };
    path();
    g.fillStyle = '#fff';
    g.fill();
    sketchStroke(g, 10, path);
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(s * 0.12, s * 0.6);
    g.lineTo(s * 0.8, s * 0.4);
    g.stroke();
  },
  flash(g, s) {
    // dört kollu parlama
    for (const [k, a] of [[1, 0.5], [0.78, 1]]) {
      g.fillStyle = `rgba(255, 255, 255, ${a})`;
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = (i % 2 ? 0.075 : i % 4 ? 0.34 : 0.49) * k * s;
        g.lineTo(s / 2 + Math.cos((i / 8) * 6.283) * r, s / 2 + Math.sin((i / 8) * 6.283) * r);
      }
      g.fill();
    }
  },
  shard(g, s) {
    const path = () => {
      g.beginPath();
      for (const [x, y] of [[0.14, 0.78], [0.46, 0.08], [0.88, 0.66]]) g.lineTo(x * s, y * s);
      g.closePath();
    };
    path();
    g.fillStyle = 'rgba(255, 255, 255, 0.75)';
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 12;
    g.stroke();
  },
};

let _atlas;
function atlas() {
  if (_atlas) return _atlas;
  _atlas = canvasTexture(CELL * N, CELL * N, (g) => {
    for (const [name, i] of Object.entries(C)) {
      g.save();
      g.translate((i % N) * CELL, Math.floor(i / N) * CELL);
      g.beginPath();
      g.rect(2, 2, CELL - 4, CELL - 4);
      g.clip();
      PAINT[name](g, CELL);
      g.restore();
    }
  });
  _atlas.anisotropy = 2;
  return _atlas;
}

const MAX = 700;

/** Bütün parçacıklar: tek örneklenmiş dörtgen kümesi. Kameradan uzaklığa göre sıralanıp tek çağrıda çizilir. */
class Particles {
  constructor(scene) {
    this.live = [];
    this.pool = [];
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.a = { iPos: at(4), iSize: at(4), iCol: at(4), iAxis: at(3) };
    for (const [k, v] of Object.entries(this.a)) geo.setAttribute(k, v);
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: atlas() } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 iPos; attribute vec4 iSize; attribute vec4 iCol; attribute vec3 iAxis;
        varying vec2 vU; varying vec4 vC;
        void main() {
          vec2 q = position.xy;
          float cell = iSize.z;
          vU = ( vec2( mod( cell, ${N}.0 ), ${N - 1}.0 - floor( cell / ${N}.0 ) ) + 0.01 + ( q + 0.5 ) * 0.98 ) / ${N}.0;
          vC = iCol;
          vec4 mv;
          if ( iSize.w > 1.5 ) {
            // yere yatık (şok halkası)
            mv = viewMatrix * vec4( iPos.xyz + vec3( q.x * iSize.x, 0.0, q.y * iSize.y ), 1.0 );
          } else if ( iSize.w > 0.5 ) {
            // hız yönünde uzayan çizgi (kıvılcım, iz mermisi)
            vec3 toCam = normalize( cameraPosition - iPos.xyz );
            vec3 side = cross( iAxis, toCam );
            side /= max( length( side ), 0.001 );
            mv = viewMatrix * vec4( iPos.xyz + iAxis * q.x * iSize.x + side * q.y * iSize.y, 1.0 );
          } else {
            float c = cos( iPos.w ), s = sin( iPos.w );
            mv = viewMatrix * vec4( iPos.xyz, 1.0 );
            mv.xy += mat2( c, s, -s, c ) * ( q * iSize.xy );
          }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec2 vU; varying vec4 vC;
        void main() {
          vec4 t = texture2D( uMap, vU );
          float a = t.a * vC.a;
          if ( a < 0.02 ) discard;
          gl_FragColor = vec4( t.rgb * vC.rgb, a );
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
    this.order = [];
  }

  /**
   * o: { size, sy, life, vel:[x,y,z], grav, drag, grow, rot, spin, color, color2, alpha, fade: 'out'|'inout'|'pop', mode: 0|1|2, axis, delay, floor }
   */
  add(cell, x, y, z, o) {
    if (this.live.length >= MAX) return null;
    const p = this.pool.pop() ?? { c0: new THREE.Color(), c1: new THREE.Color() };
    p.cell = cell;
    p.x = x;
    p.y = y;
    p.z = z;
    p.size = o.size;
    p.sy = o.sy ?? o.size;
    p.life = p.max = o.life;
    p.vx = o.vel?.[0] ?? 0;
    p.vy = o.vel?.[1] ?? 0;
    p.vz = o.vel?.[2] ?? 0;
    p.grav = o.grav ?? 0;
    p.drag = o.drag ?? 0;
    p.grow = o.grow ?? 0;
    p.rot = o.rot ?? Math.random() * 6.283;
    p.spin = o.spin ?? 0;
    p.alpha = o.alpha ?? 1;
    p.fade = o.fade ?? 'out';
    p.mode = o.mode ?? 0;
    p.ax = o.axis?.x ?? 0;
    p.ay = o.axis?.y ?? 0;
    p.az = o.axis?.z ?? 0;
    p.delay = o.delay ?? 0;
    p.floor = o.floor ?? -1e9;
    p.follow = o.follow ?? false; // çizginin ekseni hızı izlesin
    p.end = o.end ?? 0;
    p.c0.set(o.color ?? '#ffffff');
    if (o.color2) p.c1.set(o.color2);
    p.two = !!o.color2;
    this.live.push(p);
    return p;
  }

  update(dt, cam) {
    const { live } = this;
    let n = 0;
    for (let i = 0; i < live.length; i++) {
      const p = live[i];
      if (p.delay > 0) {
        p.delay -= dt;
        live[n++] = p;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.push(p);
        continue;
      }
      if (p.drag) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
        p.vz *= k;
      }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floor && p.vy < 0) {
        // yerde seken kırık
        p.y = p.floor;
        p.vy *= -0.35;
        p.vx *= 0.55;
        p.vz *= 0.55;
        p.spin *= 0.5;
      }
      p.rot += p.spin * dt;
      live[n++] = p;
    }
    live.length = n;
    // Uzaktan yakına sırala
    const ord = this.order;
    ord.length = 0;
    const c = cam?.position;
    for (const p of live) {
      if (p.delay > 0) continue;
      p.d = c ? (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2 : 0;
      ord.push(p);
    }
    ord.sort((a, b) => b.d - a.d);
    const { iPos, iSize, iCol, iAxis } = this.a;
    for (let i = 0; i < ord.length; i++) {
      const p = ord[i];
      const k = 1 - p.life / p.max;
      let s = 1 + p.grow * (1 - (1 - k) * (1 - k));
      let a = p.alpha;
      if (p.fade === 'out') a *= k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
      else if (p.fade === 'smoke') {
        const age = p.max - p.life;
        s *= 0.35 + 0.65 * (1 - (1 - Math.min(1, age / 0.8)) ** 2);
        a *= Math.min(1, age / 0.4, p.life / 2.2);
      } else if (p.fade === 'shrink') s *= 1 - k * k;
      const o4 = i * 4;
      iPos.array[o4] = p.x;
      iPos.array[o4 + 1] = p.y;
      iPos.array[o4 + 2] = p.z;
      iPos.array[o4 + 3] = p.rot;
      iSize.array[o4] = p.size * (p.mode === 1 ? 1 : s);
      iSize.array[o4 + 1] = p.sy * s;
      iSize.array[o4 + 2] = p.cell;
      iSize.array[o4 + 3] = p.mode;
      const { c0, c1 } = p;
      const q = p.two ? Math.min(1, k * 1.4) : 0;
      iCol.array[o4] = c0.r + (c1.r - c0.r) * q;
      iCol.array[o4 + 1] = c0.g + (c1.g - c0.g) * q;
      iCol.array[o4 + 2] = c0.b + (c1.b - c0.b) * q;
      iCol.array[o4 + 3] = a;
      let { ax, ay, az } = p;
      if (p.follow) {
        const l = Math.hypot(p.vx, p.vy, p.vz) || 1;
        ax = p.vx / l;
        ay = p.vy / l;
        az = p.vz / l;
      }
      iAxis.array[i * 3] = ax;
      iAxis.array[i * 3 + 1] = ay;
      iAxis.array[i * 3 + 2] = az;
    }
    this.geo.instanceCount = ord.length;
    this.mesh.visible = ord.length > 0;
    if (ord.length) for (const at of Object.values(this.a)) {
      at.clearUpdateRanges();
      at.addUpdateRange(0, ord.length * at.itemSize);
      at.needsUpdate = true;
    }
  }

  clear() {
    this.pool.push(...this.live);
    this.live.length = 0;
    this.geo.instanceCount = 0;
  }
}

// ---------------- Yüzey izleri ----------------

const DECALS = 96;
const D = { stone: 0, metal: 1, wood: 2, scorch: 3 };
let _decalTex;
function decalAtlas() {
  return (_decalTex ??= canvasTexture(512, 512, (g) => {
    const at = (i, fn) => {
      g.save();
      g.translate((i % 2) * 256 + 128, Math.floor(i / 2) * 256 + 128);
      fn();
      g.restore();
    };
    const blob = (r, j, col) => {
      g.fillStyle = col;
      g.beginPath();
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * 6.283;
        const q = r * (1 + j * Math.sin(a * 5 + r));
        g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
      }
      g.fill();
    };
    const rays = (n, a, b, w, col) => {
      g.strokeStyle = col;
      g.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const q = (i / n) * 6.283 + (i % 3) * 0.2;
        const l = b * (0.6 + ((i * 7) % 5) * 0.1);
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(Math.cos(q) * a, Math.sin(q) * a);
        g.lineTo(Math.cos(q + 0.12) * l * 0.7, Math.sin(q + 0.12) * l * 0.7);
        g.lineTo(Math.cos(q) * l, Math.sin(q) * l);
        g.stroke();
      }
    };
    at(D.stone, () => {
      blob(60, 0.13, 'rgba(255, 244, 226, 0.85)');
      blob(46, 0.12, 'rgba(110, 84, 92, 0.95)');
      blob(28, 0.1, 'rgba(48, 34, 46, 1)');
      rays(7, 40, 112, 6, 'rgba(58, 42, 53, 0.85)');
    });
    at(D.metal, () => {
      blob(58, 0.05, 'rgba(255, 255, 255, 0.75)');
      blob(48, 0.05, 'rgba(92, 88, 112, 0.95)');
      blob(26, 0.06, 'rgba(38, 32, 50, 1)');
      g.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      g.lineWidth = 7;
      g.beginPath();
      g.arc(0, 0, 40, 0.5, 2.2);
      g.stroke();
    });
    at(D.wood, () => {
      g.save();
      g.scale(1, 0.62);
      rays(12, 30, 108, 9, 'rgba(246, 214, 160, 0.95)');
      blob(52, 0.2, 'rgba(120, 78, 52, 0.95)');
      blob(30, 0.12, 'rgba(48, 30, 34, 1)');
      g.restore();
    });
    at(D.scorch, () => {
      const q = g.createRadialGradient(0, 0, 0, 0, 0, 118);
      q.addColorStop(0, 'rgba(44, 32, 44, 0.9)');
      q.addColorStop(0.55, 'rgba(62, 44, 52, 0.7)');
      q.addColorStop(1, 'rgba(62, 44, 52, 0)');
      g.fillStyle = q;
      g.fillRect(-128, -128, 256, 256);
      rays(17, 50, 118, 13, 'rgba(48, 36, 48, 0.55)');
    });
  }));
}

/** Mermi izleri: tek örneklenmiş mesh; dolunca en eskisi silinir */
class Decals {
  constructor(scene) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(DECALS * 4), 4);
    this.quat = new THREE.InstancedBufferAttribute(new Float32Array(DECALS * 4), 4);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(DECALS * 2), 2);
    geo.setAttribute('iPos', this.pos);
    geo.setAttribute('iQuat', this.quat);
    geo.setAttribute('iInfo', this.info);
    geo.instanceCount = 0;
    this.geo = geo;
    this.i = 0;
    this.fading = [];
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: decalAtlas() } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
      vertexShader: /* glsl */ `
        attribute vec4 iPos; attribute vec4 iQuat; attribute vec2 iInfo;
        varying vec2 vU; varying float vA;
        void main() {
          vec3 p = vec3( position.xy * iPos.w, 0.0 );
          p += 2.0 * cross( iQuat.xyz, cross( iQuat.xyz, p ) + iQuat.w * p );
          vU = ( vec2( mod( iInfo.x, 2.0 ), 1.0 - floor( iInfo.x / 2.0 ) ) + 0.01 + ( position.xy + 0.5 ) * 0.98 ) / 2.0;
          vA = iInfo.y;
          gl_Position = projectionMatrix * viewMatrix * vec4( iPos.xyz + p, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec2 vU; varying float vA;
        void main() {
          vec4 t = texture2D( uMap, vU );
          if ( t.a * vA < 0.02 ) discard;
          gl_FragColor = vec4( t.rgb, t.a * vA );
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }

  add(kind, p, n, size, life = 0) {
    const i = this.i;
    this.i = (i + 1) % DECALS;
    _n.set(n.x, n.y, n.z);
    _q.setFromUnitVectors(_z, _n);
    _q2.setFromAxisAngle(_z, kind === D.wood ? rand(-0.2, 0.2) : Math.random() * 6.283);
    _q.multiply(_q2);
    this.pos.setXYZW(i, p.x + n.x * 0.012, p.y + n.y * 0.012, p.z + n.z * 0.012, size);
    this.quat.setXYZW(i, _q.x, _q.y, _q.z, _q.w);
    this.info.setXY(i, kind, 1);
    this.pos.needsUpdate = this.quat.needsUpdate = this.info.needsUpdate = true;
    this.geo.instanceCount = Math.max(this.geo.instanceCount, i + 1);
    this.fading = this.fading.filter((f) => f.i !== i);
    if (life) this.fading.push({ i, life });
  }

  update(dt) {
    if (!this.fading.length) return;
    for (let k = this.fading.length - 1; k >= 0; k--) {
      const f = this.fading[k];
      f.life -= dt;
      if (f.life < 3) {
        this.info.setY(f.i, Math.max(0, f.life / 3));
        this.info.needsUpdate = true;
      }
      if (f.life <= 0) this.fading.splice(k, 1);
    }
  }

  clear() {
    this.i = 0;
    this.fading.length = 0;
    this.geo.instanceCount = 0;
  }
}

// ---------------- Boş kovanlar ----------------

const CASES = 36;
/** Silahtan fırlayan kovanlar: yere düşer, seker, biraz sonra kaybolur. Tek örneklenmiş mesh */
class Casings {
  constructor(scene) {
    const g = new THREE.CylinderGeometry(0.011, 0.012, 0.05, 8);
    g.rotateX(Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, toon('#e8b23c', 'world', { tex: 'metal', gloss: 0.8 }), CASES);
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.items = [];
    scene.add(this.mesh);
  }

  add(p, v, size = 1, floor = 0) {
    if (this.items.length >= CASES) this.items.shift();
    this.items.push({ p: p.clone(), v: v.clone(), e: new THREE.Euler(rand(0, 6), rand(0, 6), 0), w: rand(14, 26), life: 2.6, size, floor });
  }

  update(dt) {
    const { items, mesh } = this;
    if (!items.length) {
      mesh.count = 0;
      mesh.visible = false;
      return;
    }
    for (let i = items.length - 1; i >= 0; i--) {
      const c = items[i];
      c.life -= dt;
      if (c.life <= 0) {
        items.splice(i, 1);
        continue;
      }
      c.v.y -= 11 * dt;
      c.p.addScaledVector(c.v, dt);
      if (c.p.y < c.floor + 0.012) {
        c.p.y = c.floor + 0.012;
        c.v.y = c.v.y < -0.8 ? -c.v.y * 0.4 : 0;
        c.v.x *= 0.5;
        c.v.z *= 0.5;
        c.w *= 0.45;
        c.e.x *= 0.4;
      }
      c.e.y += c.w * dt;
      c.e.x += c.w * 0.6 * dt;
    }
    items.forEach((c, i) => {
      _q.setFromEuler(c.e);
      _s.setScalar(c.size * Math.min(1, c.life * 3));
      mesh.setMatrixAt(i, _m.compose(c.p, _q, _s));
    });
    mesh.count = items.length;
    mesh.visible = true;
    mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.items.length = 0;
    this.mesh.count = 0;
  }
}

// ---------------- Yazılar ----------------

const wordCache = new Map();
const numCache = new Map();
/** Uçuşan hasar sayısı dokusu: kalın konturlu çizgi roman rakamı */
function numberTexture(text, color) {
  const key = text + color;
  if (!numCache.has(key)) {
    numCache.set(
      key,
      canvasTexture(256, 128, (g, w, h) => {
        g.font = '96px Bangers, Impact, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 18;
        g.strokeStyle = INK;
        g.strokeText(text, w / 2, h / 2 + 4);
        g.fillStyle = color;
        g.fillText(text, w / 2, h / 2 + 4);
      }),
    );
  }
  return numCache.get(key);
}

function wordTexture(text, color) {
  text = t(text);
  const key = text + color;
  if (!wordCache.has(key)) {
    wordCache.set(
      key,
      canvasTexture(512, 256, (g, w, h) => {
        // Yassı patlama balonu: gölge, dolgu, iç ışık
        const seed = [];
        for (let i = 0; i < 28; i++) seed.push((i % 2 ? 165 : 240) * rand(0.9, 1.08));
        const path = (k, dy = 0) => {
          g.beginPath();
          seed.forEach((r, i) => g.lineTo(w / 2 + Math.cos((i / 28) * 6.283) * r * k, h / 2 + dy + Math.sin((i / 28) * 6.283) * r * k * 0.5));
          g.closePath();
        };
        g.fillStyle = 'rgba(58, 42, 53, 0.35)';
        path(1, 9);
        g.fill();
        g.fillStyle = '#ffe08a';
        path(1);
        g.fill();
        g.fillStyle = '#fff6cf';
        path(0.84);
        g.fill();
        sketchStroke(g, 9, () => path(1));
        g.font = '110px Bangers, Impact, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 20;
        g.strokeStyle = INK;
        g.strokeText(text, w / 2, h / 2 + 6, 420);
        g.fillStyle = color;
        g.fillText(text, w / 2, h / 2 + 6, 420);
      }),
    );
  }
  return wordCache.get(key);
}

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _d = new THREE.Vector3();
const _col = new THREE.Color();
const lighten = (hex, k) => `#${_col.set(hex).lerp(WHITE, k).getHexString()}`;
const WHITE = new THREE.Color('#ffffff');
const UP = new THREE.Vector3(0, 1, 0);

/** Yüzey dokusu → çarpma türü */
const HIT = {
  metal: ['metal', 'tech', 'panel', 'corrugated', 'plain'],
  wood: ['wood', 'planks', 'crate', 'door', 'pages'],
  glass: ['window', 'shopwindow', 'ice', 'facade'],
  soft: ['grass', 'leaves', 'hay', 'fabric', 'carpet'],
  dirt: ['dirt', 'sand', 'snow', 'asphalt'],
};
const HIT_OF = {};
for (const [k, l] of Object.entries(HIT)) for (const n of l) HIT_OF[n] = k;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.camera = null; // main.js bağlar (sıralama için)
    /** (nokta, normal) => { tex, color } | null — çarpılan yüzey (main.js haritadan bağlar) */
    this.surfaceAt = null;
    this.dropTo = null; // (konum, en fazla) → altındaki zeminin yüksekliği ya da null
    this.parts = new Particles(scene);
    this.marks = new Decals(scene);
    this.cases = new Casings(scene);
    // Yazı ve sayılar ayrı dokulu sprite'lardır; nesneleri yeniden kullanılır
    this.items = [];
    this.spritePool = [];
    this.sprays = new Map(); // oyuncu id -> sticker mesh (her oyuncunun tek sticker'ı olur)
    this.sprayGeo = new THREE.PlaneGeometry(SPRAY.SIZE, SPRAY.SIZE);
    this.smokes = []; // {pos, radius, until}
    this.fires = []; // molotof alev halıları {pos, radius, until, acc}
  }

  // ---------------- Ateş ----------------

  /** Molotof: süre boyunca yerde yanan alev halısı */
  fire(pos, radius, seconds) {
    this.fires.push({ pos: new THREE.Vector3(pos.x, pos.y, pos.z), radius, until: performance.now() + seconds * 1000, acc: 0 });
    this.marks.add(D.scorch, pos, { x: 0, y: 1, z: 0 }, radius * 2.2, seconds + 5);
    _p.set(pos.x, pos.y + 1.6, pos.z);
    this.word(_p, 'FWOOSH!', '#ff7a2a');
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.283;
      this.parts.add(C.shard, pos.x, pos.y + 0.2, pos.z, { size: rand(0.08, 0.16), life: 0.8, vel: [Math.cos(a) * rand(1, 4), rand(1.5, 4), Math.sin(a) * rand(1, 4)], grav: 11, spin: rand(-12, 12), color: '#9fe0a0', floor: pos.y + 0.03 });
    }
  }

  /** Alev silahı / dondurucu püskürtmesi: from'dan dir yönünde reach metreye kadar parçacık demeti */
  stream(from, dir, reach, ice = false) {
    const life = 0.3;
    for (let i = 0; i < 6; i++) {
      const start = rand(0.15, 0.65);
      // Parçacık ömrü boyunca duvarı / menzili geçmesin
      const speed = (Math.max(0.3, reach - start) / life) * rand(0.55, 1);
      const j = speed * 0.17;
      const vel = [dir.x * speed + rand(-0.5, 0.5) * j, dir.y * speed + rand(-0.5, 0.5) * j, dir.z * speed + rand(-0.5, 0.5) * j];
      const s = rand(0.13, 0.26);
      const x = from.x + dir.x * start;
      const y = from.y + dir.y * start;
      const z = from.z + dir.z * start;
      if (ice) this.parts.add(i % 3 ? C.puff : C.flake, x, y, z, { size: s, life, grow: 4.2, vel, spin: rand(-6, 6), color: i % 3 ? '#c9efff' : '#ffffff', color2: '#8fd4f5', alpha: 0.9 });
      else this.parts.add(i % 4 ? C.burst : C.puff2, x, y, z, { size: s, life, grow: 4.6, vel, spin: rand(-8, 8), color: i % 4 ? '#ffffff' : '#6b5058', color2: i % 4 ? '#ff9a6a' : '#4a3a42', alpha: 0.95 });
    }
  }

  /** Alev halılarından alev dilleri çıkar */
  updateFires(dt) {
    const now = performance.now();
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      const left = (f.until - now) / 1000;
      if (left <= 0) {
        this.fires.splice(i, 1);
        continue;
      }
      // Sona doğru alev seyrekleşir
      f.acc += dt * f.radius * f.radius * 3 * Math.min(1, left / 1.5);
      while (f.acc >= 1) {
        f.acc -= 1;
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * f.radius;
        const x = f.pos.x + Math.cos(a) * d;
        const z = f.pos.z + Math.sin(a) * d;
        const s = rand(0.55, 1.15) * (1.15 - (d / f.radius) * 0.45);
        this.parts.add(C.flame, x, f.pos.y + s * 0.36, z, { size: s * 0.8, sy: s, life: rand(0.35, 0.65), vel: [rand(-0.2, 0.2), rand(0.7, 1.7), rand(-0.2, 0.2)], rot: rand(-0.25, 0.25), spin: rand(-0.8, 0.8), color: '#ffffff', color2: '#ff8f6a', fade: 'shrink' });
        if (Math.random() < 0.16) this.parts.add(C.puff, x, f.pos.y + 0.8, z, { size: 0.5, life: 1.3, grow: 1.6, vel: [0, rand(1, 1.8), 0], color: '#6e5a62', alpha: 0.6, spin: rand(-1, 1) });
        if (Math.random() < 0.2) this.parts.add(C.streak, x, f.pos.y + 0.4, z, { size: 0.12, sy: 0.035, life: 0.8, mode: 1, follow: true, vel: [rand(-0.8, 0.8), rand(1.8, 3.2), rand(-0.8, 0.8)], color: '#ffd76b', color2: '#ff6a2a' });
      }
    }
  }

  /** Flaş bombası patlaması: kısa, parlak yıldız */
  flashBurst(pos) {
    const y = pos.y + 0.6;
    this.parts.add(C.flash, pos.x, y, pos.z, { size: 5.5, life: 0.28, grow: 0.8, rot: 0.3, color: '#ffffff' });
    this.parts.add(C.star, pos.x, y, pos.z, { size: 3.4, life: 0.22, grow: 0.9, color: '#fff7d6' });
    this.ringAt(pos.x, pos.y + 0.06, pos.z, 6, 0.4, '#ffffff');
    for (let i = 0; i < 18; i++) this.spark(pos.x, y, pos.z, rand(5, 13), '#ffffff', '#ffe9a0');
    _p.set(pos.x, pos.y + 2, pos.z);
    this.word(_p, 'FLAŞ!', '#ffc93c');
  }

  /** Dondurma bombası: alana yayılan buz bulutu, kar taneleri ve yerde buz izi */
  frostBurst(pos, radius) {
    this.ringAt(pos.x, pos.y + 0.06, pos.z, radius * 2.1, 0.5, '#c9f1ff');
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * radius;
      this.parts.add(i % 2 ? C.puff : C.puff2, pos.x + Math.cos(a) * d * 0.5, pos.y + rand(0.2, 1.6), pos.z + Math.sin(a) * d * 0.5, { size: rand(0.8, 1.5), life: rand(0.7, 1.4), grow: 0.9, vel: [Math.cos(a) * d * 1.4, rand(0.2, 0.7), Math.sin(a) * d * 1.4], drag: 2.4, spin: rand(-1, 1), color: '#dff6ff', color2: '#9fdcf5', alpha: 0.9 });
    }
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * 6.283;
      this.parts.add(i % 3 ? C.flake : C.shard, pos.x, pos.y + 0.4, pos.z, { size: rand(0.12, 0.3), life: rand(0.8, 1.5), vel: [Math.cos(a) * rand(1, 6), rand(1.5, 5), Math.sin(a) * rand(1, 6)], grav: 5, drag: 0.8, spin: rand(-7, 7), color: '#ffffff', color2: '#a9e4fb', floor: pos.y + 0.05 });
    }
    _p.set(pos.x, pos.y + 1.8, pos.z);
    this.word(_p, 'BRRR!', '#58b7ea');
  }

  // ---------------- Atış ----------------

  /** Roket arkasındaki duman izi */
  trail(pos) {
    this.parts.add(C.burst, pos.x, pos.y, pos.z, { size: 0.34, life: 0.12, grow: 0.5, color: '#ffffff' });
    this.parts.add(Math.random() < 0.5 ? C.puff : C.puff2, pos.x, pos.y, pos.z, { size: 0.3, life: 0.9, grow: 2.2, vel: [rand(-0.3, 0.3), rand(0, 0.5), rand(-0.3, 0.3)], spin: rand(-2, 2), color: '#fff3e0', color2: '#b9aeb8', alpha: 0.9 });
  }

  muzzle(pos) {
    this.parts.add(C.star, pos.x, pos.y, pos.z, { size: rand(0.42, 0.6), life: 0.055, color: '#ffe08a' });
    this.parts.add(C.flash, pos.x, pos.y, pos.z, { size: rand(0.6, 0.85), life: 0.045, color: '#ffffff', rot: rand(-0.4, 0.4) });
    this.parts.add(C.puff, pos.x, pos.y, pos.z, { size: 0.12, life: 0.4, grow: 2, vel: [0, 0.5, 0], color: '#f3ecec', alpha: 0.4 });
  }

  /** İz mermisi: namludan hedefe uçan parlak çizgi */
  tracer(from, to) {
    _d.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const dist = _d.length();
    if (dist < 1.2) return;
    _d.divideScalar(dist);
    const len = Math.min(5.5, dist * 0.55);
    const speed = 260;
    const life = Math.max(0.02, (dist - len) / speed);
    this.parts.add(C.streak, from.x + (_d.x * len) / 2, from.y + (_d.y * len) / 2, from.z + (_d.z * len) / 2, {
      size: len, sy: 0.055, life, mode: 1, axis: _d, vel: [_d.x * speed, _d.y * speed, _d.z * speed], color: '#fff3c0', fade: 'none',
    });
  }

  spark(x, y, z, speed, color = '#fff2b0', color2 = '#ff9a3a', n = null) {
    let vx = rand(-1, 1);
    let vy = rand(-1, 1);
    let vz = rand(-1, 1);
    if (n) {
      // yüzeyden dışarı doğru
      vx = n.x * 1.1 + vx * 0.9;
      vy = n.y * 1.1 + vy * 0.9;
      vz = n.z * 1.1 + vz * 0.9;
    }
    const l = Math.hypot(vx, vy, vz) || 1;
    this.parts.add(C.streak, x, y, z, { size: rand(0.12, 0.26), sy: 0.03, life: rand(0.16, 0.42), mode: 1, follow: true, vel: [(vx / l) * speed, (vy / l) * speed + 1, (vz / l) * speed], grav: 13, drag: 1.5, color, color2, fade: 'shrink' });
  }

  ringAt(x, y, z, size, life, color, alpha = 0.9) {
    this.parts.add(C.ring, x, y, z, { size: size * 0.35, life, grow: 1.9, mode: 2, color, alpha });
  }

  /** Mermi çarpması: yüzeyin cinsine ve rengine göre kırık, kıvılcım, toz ve iz */
  impact(point, normal) {
    const s = this.surfaceAt?.(point, normal);
    const kind = HIT_OF[s?.tex] ?? 'stone';
    const col = s?.color ?? '#b9b3bd';
    const n = normal;
    const x = point.x + n.x * 0.04;
    const y = point.y + n.y * 0.04;
    const z = point.z + n.z * 0.04;
    // Dibindeki duvara ateş edince toz bütün ekranı kapatmasın: yakında bulut küçük, seyrek ve yavaştır
    const k = Math.min(1, Math.max(0.22, ((this.camera?.position.distanceTo(point) ?? 9) - 0.3) / 3.2));
    const chips = (cell, count, size, color, grav = 13) => {
      for (let i = 0; i < count; i++) {
        const v = rand(1.4, 4.2);
        this.parts.add(cell, x, y, z, { size: rand(size * 0.6, size * 1.3) * (0.35 + k * 0.65), life: rand(0.35, 0.75), vel: [n.x * v * k + rand(-1.3, 1.3), n.y * v * k + rand(0.2, 2.2), n.z * v * k + rand(-1.3, 1.3)], grav, spin: rand(-16, 16), color, fade: 'shrink' });
      }
    };
    const dust = (count, size, color, alpha = 0.85) => {
      for (let i = 0; i < count; i++) this.parts.add(i % 2 ? C.puff : C.puff2, x, y, z, { size: rand(size * 0.7, size * 1.2) * k, life: rand(0.3, 0.6) * (0.6 + k * 0.4), grow: 1.7, vel: [n.x * rand(0.5, 1.7) * k + rand(-0.4, 0.4) * k, n.y * rand(0.5, 1.7) * k + rand(0, 0.5), n.z * rand(0.5, 1.7) * k + rand(-0.4, 0.4) * k], drag: 2.5, spin: rand(-2, 2), color, alpha: alpha * (0.55 + k * 0.45) });
    };
    if (kind === 'metal') {
      this.parts.add(C.flash, x, y, z, { size: rand(0.3, 0.45), life: 0.07, color: '#fff6cf' });
      for (let i = 0; i < 6; i++) this.spark(x, y, z, rand(3, 8), '#fff2b0', '#ff9a3a', n);
      this.marks.add(D.metal, point, n, rand(0.12, 0.16));
    } else if (kind === 'wood') {
      chips(C.splinter, 5, 0.13, lighten(col, 0.35));
      dust(1, 0.2, lighten(col, 0.45));
      this.marks.add(D.wood, point, n, rand(0.18, 0.24));
    } else if (kind === 'glass') {
      chips(C.shard, 6, 0.09, '#d9f4ff');
      this.parts.add(C.flash, x, y, z, { size: 0.3, life: 0.07, color: '#ffffff' });
      this.marks.add(D.stone, point, n, rand(0.16, 0.2));
    } else if (kind === 'soft') {
      chips(s.tex === 'leaves' ? C.leaf : s.tex === 'fabric' || s.tex === 'carpet' ? C.puff : C.splinter, 5, 0.1, lighten(col, 0.2), 6);
      dust(1, 0.2, lighten(col, 0.4), 0.7);
    } else if (kind === 'dirt') {
      dust(3, 0.24, lighten(col, 0.3));
      chips(C.chip, 4, 0.05, lighten(col, 0.1));
    } else {
      dust(2, 0.22, lighten(col, 0.5));
      chips(C.chip, 4, 0.06, lighten(col, 0.25));
      this.marks.add(D.stone, point, n, rand(0.15, 0.2));
    }
  }

  /** Rakibe isabet: mürekkep sıçraması + kısa parlama */
  splat(point) {
    const x = point[0] ?? point.x;
    const y = point[1] ?? point.y;
    const z = point[2] ?? point.z;
    this.parts.add(C.star, x, y, z, { size: 0.42, life: 0.08, color: '#fff1c4', grow: 0.4 });
    this.parts.add(C.ink, x, y, z, { size: 0.36, life: 0.22, grow: 1, color: '#d63a4a', fade: 'out' });
    for (let i = 0; i < 6; i++) this.parts.add(C.drop, x, y, z, { size: rand(0.09, 0.17), sy: rand(0.05, 0.09), life: rand(0.3, 0.55), mode: 1, follow: true, vel: [rand(-2.6, 2.6), rand(0.6, 3.2), rand(-2.6, 2.6)], grav: 12, color: i % 2 ? '#d63a4a' : '#8c2440', fade: 'shrink' });
  }

  /** Silahtan fırlayan boş kovan. size: tüfek 1, tabanca 0.8, pompalı 1.7. floor: ayak yüksekliği */
  casing(pos, vel, size = 1, floor = 0) {
    this.cases.add(pos, vel, size, floor);
  }

  /** Kayarken / sert inişte ayak altından toz */
  dust(pos, count = 4, color = '#efe6d8', size = 0.35) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283;
      this.parts.add(i % 2 ? C.puff : C.puff2, pos.x + Math.cos(a) * 0.25, pos.y + 0.1, pos.z + Math.sin(a) * 0.25, { size: rand(size * 0.6, size), life: rand(0.35, 0.7), grow: 1.5, vel: [Math.cos(a) * 1.3, rand(0.2, 0.7), Math.sin(a) * 1.3], drag: 3, color, alpha: 0.7, spin: rand(-2, 2) });
    }
  }

  // ---------------- Patlama ----------------

  /** Patlayıcı bomba: parlama → alev topu → duman; şok halkası, kıvılcım, kırıklar, yanık izi */
  explosion(pos) {
    const { x, y, z } = pos;
    this.parts.add(C.flash, x, y + 0.7, z, { size: 7, life: 0.12, color: '#ffffff', rot: 0.4 });
    this.parts.add(C.burst, x, y + 0.7, z, { size: 2.8, life: 0.34, grow: 0.8, color: '#ffffff', color2: '#ffb070', spin: 1.2 });
    this.ringAt(x, y + 0.08, z, 8, 0.42, '#fff0cf');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283;
      this.parts.add(i % 2 ? C.puff : C.puff2, x + Math.cos(a) * 0.4, y + rand(0.4, 1), z + Math.sin(a) * 0.4, { size: rand(0.9, 1.5), life: rand(0.5, 0.8), grow: 1.1, vel: [Math.cos(a) * rand(2, 4.6), rand(0.8, 3), Math.sin(a) * rand(2, 4.6)], drag: 3, spin: rand(-2, 2), color: '#ffcf5a', color2: '#e8553a' });
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * 6.283;
      this.parts.add(i % 2 ? C.puff : C.puff2, x + Math.cos(a) * 0.7, y + rand(0.6, 1.8), z + Math.sin(a) * 0.7, { size: rand(1.1, 1.9), life: rand(1.1, 2), grow: 1, delay: rand(0.12, 0.3), vel: [Math.cos(a) * rand(0.3, 1.4), rand(0.7, 1.8), Math.sin(a) * rand(0.3, 1.4)], drag: 0.8, spin: rand(-0.8, 0.8), color: '#9a7f86', color2: '#564a58', alpha: 0.92 });
    }
    for (let i = 0; i < 20; i++) this.spark(x, y + 0.5, z, rand(6, 16), '#fff2b0', '#ff7a2a');
    const s = this.surfaceAt?.(pos, UP);
    const chip = lighten(s?.color ?? '#8d7f78', 0.12);
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * 6.283;
      const v = rand(1.5, 7);
      this.parts.add(C.chip, x, y + 0.3, z, { size: rand(0.09, 0.26), life: rand(0.8, 1.6), vel: [Math.cos(a) * v, rand(3, 9), Math.sin(a) * v], grav: 15, spin: rand(-14, 14), color: chip, floor: y + 0.05, fade: 'shrink' });
    }
    // Yanık izi: duvarda / havada patlayan roketin izi boşlukta asılı kalmasın, altındaki zemine düşsün
    const down = this.dropTo ? this.dropTo(pos, 1.6) : pos.y;
    if (down !== null) this.marks.add(D.scorch, _p.set(x, down, z), UP, 3.4 - (y - down) * 1.1, 14);
    _p.set(x, y + 2.6, z);
    this.word(_p, 'KABOOM!', '#ff7a2a');
  }

  /** Sis bombası: süre boyunca görüşü kapatan bulut. poison=true ise yeşil zehir bulutu */
  smoke(pos, radius, seconds, poison = false) {
    const center = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.smokes.push({ pos: center, radius, until: performance.now() + seconds * 1000, poison });
    const count = 30;
    for (let i = 0; i < count; i++) {
      // Yarım küre içinde eşit dağılmış noktalar (altın açı): boşluk kalmasın
      const a = i * 2.39996;
      const d = Math.sqrt((i + 0.5) / count) * radius * 0.82;
      const h = 0.5 + ((i * 0.618) % 1) * radius * 0.62 * (1.15 - (d / radius) * 0.5);
      this.parts.add(i % 3 ? C.cloud : C.puff, center.x + Math.cos(a) * d, center.y + h, center.z + Math.sin(a) * d, {
        size: rand(2.8, 4.1), life: seconds + rand(0, 1.4), delay: (d / radius) * 0.45, fade: 'smoke', vel: [0, 0.03, 0], spin: rand(-0.09, 0.09), rot: rand(-0.5, 0.5),
        color: poison ? (i % 2 ? '#a8e05a' : '#c6f07e') : i % 2 ? '#f4f2f6' : '#e4e2ec', alpha: 0.98,
      });
    }
  }

  /** Kamera zehir bulutunun içinde mi? 0..1 */
  poisonDensity(pos) {
    return this.smokeDensity(pos, true);
  }

  /** Kamera sis bulutunun içinde mi? 0..1 yoğunluk (onlyPoison: sadece zehir bulutları) */
  smokeDensity(pos, onlyPoison = false) {
    const now = performance.now();
    let best = 0;
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      if (now > s.until) {
        this.smokes.splice(i, 1);
        continue;
      }
      if (onlyPoison && !s.poison) continue;
      const dx = pos.x - s.pos.x;
      const dz = pos.z - s.pos.z;
      const dy = Math.max(0, pos.y - s.pos.y - s.radius * 0.6);
      const d = Math.hypot(dx, dy, dz) / s.radius;
      const fade = Math.min(1, (s.until - now) / 2000);
      best = Math.max(best, Math.min(1, (1.05 - d) * 3) * fade);
    }
    return Math.max(0, best);
  }

  /** Karaktere özel duvar sticker'ı */
  spray(id, charId, point, normal, from = null, neon = false) {
    let m = this.sprays.get(id);
    if (!m) {
      m = new THREE.Mesh(this.sprayGeo, new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, opacity: 0.92,
      }));
      m.renderOrder = 2;
      this.scene.add(m);
      this.sprays.set(id, m);
    }
    m.material.map = sprayTexture(charId);
    m.material.needsUpdate = true;
    m.position.set(point[0] + normal[0] * 0.02, point[1] + normal[1] * 0.02, point[2] + normal[2] * 0.02);
    // Yere/tavana sıkılırsa yukarı yönü değiştir (lookAt dejenere olmasın)
    if (Math.abs(normal[1]) > 0.9) {
      // Yazının üstü, sıkan oyuncudan uzağa baksın
      const dx = from ? point[0] - from.x : 0;
      const dz = from ? point[2] - from.z : -1;
      const len = Math.hypot(dx, dz) || 1;
      m.up.set(dx / len, 0, dz / len);
    } else m.up.set(0, 1, 0);
    _p.set(m.position.x + normal[0], m.position.y + normal[1], m.position.z + normal[2]);
    m.lookAt(_p);
    m.visible = true;
    // Neon haritada sticker'ın arkasında parlayan neon çerçeve (ışıktan / EMP'den etkilenmez)
    if (neon && !m.userData.rim) {
      const cols = ['#e3609e', '#3fc4ac', '#f2c14e', '#8f7ae0'];
      const k = [...String(id)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % cols.length;
      const rim = new THREE.Mesh(this.sprayGeo, new THREE.MeshBasicMaterial({
        color: cols[k], transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
      }));
      rim.scale.set(1.18, 1.18, 1);
      rim.position.z = -0.005;
      rim.renderOrder = 1;
      m.add(rim);
      m.userData.rim = rim;
    }
    if (m.userData.rim) m.userData.rim.visible = neon;
  }

  /** Kamp ateşinden tek alev dili (arada duman ve kıvılcım) */
  campfire(x, y, z) {
    const a = Math.random() * 6.283;
    const d = Math.random() * 0.2;
    const s = rand(0.4, 0.72) * (1.2 - d * 2);
    this.parts.add(C.flame, x + Math.cos(a) * d, y + s * 0.34, z + Math.sin(a) * d, { size: s * 0.8, sy: s, life: rand(0.4, 0.7), vel: [rand(-0.1, 0.1), rand(0.5, 1.1), rand(-0.1, 0.1)], rot: rand(-0.2, 0.2), spin: rand(-0.6, 0.6), color: '#ffffff', color2: '#ff8f6a', fade: 'shrink' });
    if (Math.random() < 0.1) this.parts.add(C.puff, x, y + 0.7, z, { size: 0.26, life: 1.8, grow: 1.8, vel: [rand(-0.15, 0.15), rand(0.7, 1.1), rand(-0.15, 0.15)], color: '#8a7a80', alpha: 0.4, spin: rand(-1, 1) });
    if (Math.random() < 0.12) this.parts.add(C.streak, x, y + 0.4, z, { size: 0.09, sy: 0.03, life: 0.9, mode: 1, follow: true, vel: [rand(-0.5, 0.5), rand(1.2, 2.2), rand(-0.5, 0.5)], color: '#ffd76b', color2: '#ff6a2a' });
  }

  /** Lokomotif bacasından tek duman topu */
  steam(x, y, z) {
    this.parts.add(Math.random() < 0.5 ? C.puff : C.puff2, x, y, z, { size: rand(0.34, 0.5), life: rand(1.3, 1.9), grow: 1.7, vel: [rand(-0.15, 0.15), rand(1.0, 1.5), rand(-0.15, 0.15)], drag: 0.7, spin: rand(-0.8, 0.8), color: '#ffffff', color2: '#d9cfe0' });
  }

  poof(pos) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      this.parts.add(i % 2 ? C.puff : C.puff2, pos.x + Math.cos(a) * 0.3, pos.y + rand(0.4, 1.4), pos.z + Math.sin(a) * 0.3, { size: rand(0.5, 0.8), life: rand(0.45, 0.8), grow: 1.1, vel: [Math.cos(a) * rand(0.6, 1.8), rand(0.5, 1.5), Math.sin(a) * rand(0.6, 1.8)], drag: 2, spin: rand(-2, 2), color: '#ffffff', color2: '#d9cfe0' });
    }
    for (let i = 0; i < 5; i++) this.parts.add(C.star, pos.x, pos.y + 1.2, pos.z, { size: rand(0.14, 0.26), life: rand(0.5, 0.8), vel: [rand(-2.4, 2.4), rand(1.5, 3.6), rand(-2.4, 2.4)], grav: 7, spin: rand(-8, 8), color: '#ffdf6b', fade: 'shrink' });
  }

  /** Uçan okun izi: alevli okta alev, zehirli okta yeşil duman, normal okta ince rüzgâr çizgisi */
  arrowTrail(pos, type) {
    if (type === 1) {
      this.parts.add(C.flame, pos.x, pos.y, pos.z, { size: rand(0.24, 0.36), life: 0.32, vel: [0, 0.7, 0], rot: rand(-0.3, 0.3), color: '#ffffff', color2: '#ff8f5a', fade: 'shrink' });
      if (Math.random() < 0.5) this.parts.add(C.puff, pos.x, pos.y, pos.z, { size: 0.16, life: 0.6, grow: 1.8, color: '#7a636b', alpha: 0.5 });
    } else if (type === 2) {
      this.parts.add(Math.random() < 0.5 ? C.puff : C.puff2, pos.x, pos.y, pos.z, { size: 0.2, life: 0.8, grow: 1.9, vel: [0, 0.25, 0], color: '#c0f07a', color2: '#7cc83a', alpha: 0.75, spin: rand(-2, 2) });
    } else this.parts.add(C.puff, pos.x, pos.y, pos.z, { size: 0.05, life: 0.28, grow: 0.8, color: '#fffaf0', alpha: 0.6 });
  }

  /** Okun çarptığı yerde küçük efekt (tür rengiyle) */
  arrowImpact(pos, type) {
    if (type === 1) {
      this.parts.add(C.burst, pos.x, pos.y, pos.z, { size: 0.9, life: 0.2, grow: 0.7, color: '#ffffff' });
      for (let i = 0; i < 7; i++) this.parts.add(C.flame, pos.x + rand(-0.25, 0.25), pos.y + rand(0, 0.4), pos.z + rand(-0.25, 0.25), { size: rand(0.35, 0.6), life: rand(0.3, 0.6), vel: [rand(-0.4, 0.4), rand(0.8, 1.6), rand(-0.4, 0.4)], rot: rand(-0.3, 0.3), color: '#ffffff', color2: '#ff8f5a', fade: 'shrink' });
      for (let i = 0; i < 6; i++) this.spark(pos.x, pos.y, pos.z, rand(2, 6));
    } else if (type === 2) {
      for (let i = 0; i < 8; i++) this.parts.add(i % 2 ? C.puff : C.puff2, pos.x + rand(-0.3, 0.3), pos.y + rand(0, 0.4), pos.z + rand(-0.3, 0.3), { size: rand(0.35, 0.6), life: rand(0.7, 1.3), grow: 1.5, vel: [rand(-0.7, 0.7), rand(0.3, 0.8), rand(-0.7, 0.7)], drag: 1.4, color: '#c0f07a', color2: '#7cc83a', alpha: 0.85 });
    } else {
      this.parts.add(C.star, pos.x, pos.y, pos.z, { size: 0.3, life: 0.1, grow: 0.8, color: '#fff3c9' });
      for (let i = 0; i < 4; i++) this.parts.add(C.splinter, pos.x, pos.y, pos.z, { size: rand(0.07, 0.13), life: 0.5, vel: [rand(-1.8, 1.8), rand(0.6, 2.4), rand(-1.8, 1.8)], grav: 11, spin: rand(-14, 14), color: '#e6c893', fade: 'shrink' });
    }
  }

  /** Yanan / zehirlenen oyuncunun üstünde parçacık (kare başına değil, ara ara çağrılır) */
  statusFx(pos, burning, poisoned) {
    const x = pos.x + rand(-0.28, 0.28);
    const y = pos.y + rand(0.3, 1.6);
    const z = pos.z + rand(-0.28, 0.28);
    if (burning) this.parts.add(C.flame, x, y, z, { size: rand(0.3, 0.46), life: rand(0.3, 0.5), vel: [0, 1.4, 0], rot: rand(-0.3, 0.3), color: '#ffffff', color2: '#ff8f5a', fade: 'shrink' });
    if (poisoned) this.parts.add(C.puff, x, y, z, { size: 0.24, life: 0.8, grow: 1.2, vel: [0, 0.5, 0], color: '#c0f07a', color2: '#7cc83a', alpha: 0.8 });
  }

  // ---------------- Yazı sprite'ları ----------------

  sprite(tex, pos, sx, sy, life, o = {}) {
    let s = this.spritePool.pop();
    if (!s) {
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
      s.raycast = () => {};
      this.scene.add(s);
    }
    s.visible = true;
    s.material.map = tex;
    s.material.rotation = o.rot ?? 0;
    s.material.opacity = 1;
    s.position.copy(pos);
    s.scale.set(sx * 0.4, sy * 0.4, 1);
    s.renderOrder = o.order ?? 20;
    this.items.push({ obj: s, life, max: life, sx, sy, near: o.near ?? 0, vel: o.vel ?? null });
  }

  /** Vurulan rakibin üstünde yükselip kaybolan hasar sayısı. scale: kameraya uzaklığa göre büyütme */
  damageNumber(pos, dmg, head, kill, scale = 1) {
    const text = `${dmg}${head ? '!' : ''}`;
    const color = kill ? '#ff5a4f' : head ? '#ffd23f' : '#ffffff';
    const k = (head || kill ? 1.3 : 1) * scale;
    const side = Math.random() < 0.5 ? -1 : 1;
    _p.set(pos.x + rand(-0.25, 0.25) * scale, pos.y, pos.z + rand(-0.25, 0.25) * scale);
    this.sprite(numberTexture(text, color), _p, 0.86 * k, 0.43 * k, 0.75, {
      rot: rand(-0.12, 0.12),
      vel: new THREE.Vector3(side * rand(0.2, 0.7) * scale, 1.5 * scale, 0),
      order: 21,
      near: 3 * k,
    });
  }

  /** Büyük, uzun süre kalan ve duvar arkasından da görünen yazı ("YA HAK!" narası) */
  bigWord(pos, text, color = '#e0503f', scale = 1) {
    this.sprite(wordTexture(text, color), pos, 4.6 * scale, 2.3 * scale, 2.4, { rot: rand(-0.12, 0.12), vel: new THREE.Vector3(0, 0.5, 0), order: 22, near: 11 });
  }

  word(pos, text, color = '#e0503f') {
    this.sprite(wordTexture(text, color), pos, 2.2, 1.1, 0.95, { rot: rand(-0.2, 0.2), vel: new THREE.Vector3(0, 0.9, 0), order: 20, near: 5.5 });
  }

  update(dt) {
    this.updateFires(dt);
    this.parts.update(dt, this.camera);
    this.marks.update(dt);
    this.cases.update(dt);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      const k = 1 - Math.max(0, it.life) / it.max;
      const age = it.max - it.life;
      // Yaylı büyüme: hızla şişer, hafif geri çekilir
      const s = age < 0.09 ? 0.4 + (age / 0.09) * 0.85 : 1 + 0.25 * Math.exp(-(age - 0.09) * 16) * Math.cos((age - 0.09) * 30);
      // Dibimizde patlayan yazı ekranı kaplamasın: yakındayken ekrandaki boyu sabit kalır
      const near = it.near ? Math.min(1, Math.max(0.12, this.camera.position.distanceTo(it.obj.position) / it.near)) : 1;
      it.obj.scale.set(it.sx * s * near, it.sy * s * near, 1);
      it.obj.material.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      if (it.vel) {
        it.vel.y *= Math.exp(-1.6 * dt);
        it.obj.position.addScaledVector(it.vel, dt);
      }
      if (it.life <= 0) {
        it.obj.visible = false;
        this.spritePool.push(it.obj);
        // Sıra önemli değil: sondakini buraya taşı (splice'tan ucuz)
        const last = this.items.pop();
        if (last !== it) this.items[i] = last;
      }
    }
  }

  /** Maç başında shader ve dokuları önceden hazırla: ilk atışta / patlamada takılma olmasın */
  /** draw(): sahneyi bir kez çizen işlev; efekt örnekleri sahnedeyken çağrılır (bkz. Warmup.js) */
  warmup(renderer, camera, draw) {
    this.camera ??= camera;
    _p.set(0, -100, 0);
    this.explosion(_p);
    this.impact(_p, UP);
    this.casing(_p, new THREE.Vector3(), 1, -100);
    for (let i = 0; i < 10; i++) this.damageNumber(_p, 20 + i, false, false);
    this.update(0.016);
    draw();
    for (const tex of [atlas(), decalAtlas()]) renderer.initTexture(tex);
    for (const w of ['HEADSHOT!', 'SHANKED!', 'KAPOW!', 'KABOOM!']) renderer.initTexture(wordTexture(w, '#e0503f'));
    this.clear();
  }

  clear() {
    this.parts.clear();
    this.marks.clear();
    this.cases.clear();
    for (const it of this.items) {
      it.obj.visible = false;
      this.spritePool.push(it.obj);
    }
    this.items.length = 0;
    this.smokes.length = 0;
    this.fires.length = 0;
    for (const m of this.sprays.values()) {
      this.scene.remove(m);
      m.material.dispose();
      m.userData.rim?.material.dispose();
    }
    this.sprays.clear();
  }
}
