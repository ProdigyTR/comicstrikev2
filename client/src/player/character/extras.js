import * as THREE from 'three';
import { sketchToon, buildModel } from '../../fx/Toon.js';
import { tube, puff } from './shapes.js';

// Karakterin çevresindeki parçalar: yumuşak gölge, buz kalıbı, isim etiketi. Hepsi paylaşılır.

let shadowMat = null;
const shadowGeo = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);

/** Ayak altındaki yumuşak kenarlı gölge */
export function blobShadow() {
  if (!shadowMat) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 3, 32, 32, 31);
    r.addColorStop(0, 'rgba(38,24,44,0.62)');
    r.addColorStop(0.55, 'rgba(38,24,44,0.42)');
    r.addColorStop(1, 'rgba(38,24,44,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }
  const m = new THREE.Mesh(shadowGeo, shadowMat);
  m.position.y = 0.03;
  m.raycast = () => {};
  return m;
}

let arrowParts = null;
/** Yay kirişi + takılı ok (yay uzayında). draw(gerginlik 0..1, ok görünsün mü) */
export function bowString() {
  const geo = new THREE.BufferGeometry();
  const p = new Float32Array(9);
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const line = new THREE.Line(geo, (arrowParts ??= { line: new THREE.LineBasicMaterial({ color: '#fff3d6' }) }).line);
  line.frustumCulled = false;
  line.raycast = () => {};
  const arrow = buildModel([
    { g: tube([[0, 0, 0], [0, 0, -0.62]], 0.0075, { n: 1, seg: 5, up: [0, 1, 0] }), c: '#e8c88e', tex: 'wood' },
    { g: puff(0.034, 0.012, 0.06, { e: 2, ev: 2, seg: 6, rows: 4 }), c: '#dfe6f2', p: [0, 0, -0.64], tex: 'metal', gloss: 0.7 },
    ...[0, 2.1, 4.2].map((a) => ({ g: puff(0.006, 0.04, 0.09, { e: 3, ev: 2.4, seg: 6, rows: 4 }), c: a ? '#fff3d6' : '#e2483d', m: new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(0, 0.022, -0.05)) })),
  ], { width: 0.005 });
  arrow.traverse((o) => (o.raycast = () => {}));
  line.add(arrow);
  line.draw = (pull, on) => {
    const z = 0.036 + pull * 0.42;
    p.set([0, 0.424, 0.036, 0, 0.052, z, 0, -0.424, 0.036]);
    geo.attributes.position.needsUpdate = true;
    arrow.position.set(0, 0.052, z + 0.01);
    arrow.visible = on && pull > 0.02;
  };
  line.draw(0, false);
  return line;
}

let ice = null;
/** Buz kalıbı: yontulmuş, yarı saydam blok + dipte kristaller + parlak kenar çizgileri (sadece donunca çizilir) */
export function iceBlock() {
  if (!ice) {
    const pos = [];
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    // Köşeleri yontulmuş prizma: n kenarlı halkalar
    const prism = (cx, cz, rings, n, lean = [0, 0]) => {
      const R = rings.map(([y, r], j) =>
        Array.from({ length: n }, (_, i) => {
          const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2;
          const q = r * (0.9 + rnd() * 0.2);
          return [cx + Math.cos(a) * q + lean[0] * y, y + (r ? (rnd() - 0.5) * 0.06 : 0), cz + Math.sin(a) * q + lean[1] * y];
        }),
      );
      for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < n; i++) {
        const k = (i + 1) % n;
        const a = R[j];
        const b = R[j + 1];
        if (j % 2) pos.push(...a[i], ...b[k], ...a[k], ...a[i], ...b[i], ...b[k]);
        else pos.push(...a[i], ...b[i], ...a[k], ...a[k], ...b[i], ...b[k]);
      }
    };
    prism(0, 0, [[0.02, 0.6], [0.5, 0.58], [1.15, 0.55], [1.7, 0.45], [2.0, 0.2], [2.04, 0]], 7);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd();
      const h = 0.34 + rnd() * 0.4;
      prism(Math.cos(a) * 0.56, Math.sin(a) * 0.56, [[0, 0.13], [h * 0.65, 0.1], [h, 0]], 5, [Math.cos(a) * 0.3, Math.sin(a) * 0.3]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mat = sketchToon({ color: '#8fd8f7', tex: 'ice', scale: 1.1, gloss: 0.8, transparent: true, opacity: 0.42, depthWrite: false });
    const edges = new THREE.EdgesGeometry(geo, 12);
    ice = { geo, mat, edges, line: new THREE.LineBasicMaterial({ color: '#f2fcff', transparent: true, opacity: 0.75 }) };
  }
  const m = new THREE.Mesh(ice.geo, ice.mat);
  const l = new THREE.LineSegments(ice.edges, ice.line);
  m.renderOrder = 6;
  m.raycast = l.raycast = () => {};
  m.add(l);
  m.visible = false;
  return m;
}

/** Elle yazılmış isim etiketi: kalın kontur, hafif eğik harfler, altında fırça çizgisi */
export function nameTexture(name, color, light) {
  const W = 512;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const text = String(name ?? '').slice(0, 24);
  let size = 78;
  const font = () => (g.font = `${size}px Bangers, 'Comic Sans MS', Impact, sans-serif`);
  font();
  const gap = 2;
  const width = () => [...text].reduce((s, ch) => s + g.measureText(ch).width + gap, -gap);
  while (width() > W - 44 && size > 26) {
    size -= 4;
    font();
  }
  const w = width();
  let seed = 7;
  for (const ch of text) seed = (seed * 31 + ch.codePointAt(0)) % 9973;
  const rnd = () => ((seed = (seed * 16807 + 11) % 2147483647) / 2147483647) - 0.5;
  const letters = [];
  let x = (W - w) / 2;
  for (const ch of text) {
    const cw = g.measureText(ch).width;
    letters.push([ch, x + cw / 2, 58 + rnd() * 5, rnd() * 0.09]);
    x += cw + gap;
  }
  g.textAlign = 'center';
  const each = (fn) => {
    for (const [ch, lx, ly, r] of letters) {
      g.save();
      g.translate(lx, ly);
      g.rotate(r);
      fn(ch);
      g.restore();
    }
  };
  // Alt çizgi: takım renginde tek fırça darbesi
  const uy = 58 + size * 0.56;
  g.strokeStyle = '#2a1d28';
  g.lineWidth = 15;
  const line = () => {
    g.beginPath();
    g.moveTo((W - w) / 2 + 6, uy + 2);
    g.quadraticCurveTo(W / 2, uy - 6, (W + w) / 2 - 6, uy + 3);
    g.stroke();
  };
  line();
  g.strokeStyle = color;
  g.lineWidth = 7;
  line();
  g.lineWidth = 15;
  g.strokeStyle = '#2a1d28';
  each((ch) => g.strokeText(ch, 0, 0));
  each((ch) => {
    const f = g.createLinearGradient(0, -size * 0.4, 0, size * 0.4);
    f.addColorStop(0, '#fffaf0');
    f.addColorStop(0.42, light);
    f.addColorStop(1, color);
    g.fillStyle = f;
    g.fillText(ch, 0, 0);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}
