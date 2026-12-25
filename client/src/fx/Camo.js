import * as THREE from 'three';
import { CAMOS } from '@comic-strike/shared/looks.js';

// ======================================================================
// Silah kamuflajları: her desen 256 px'lik, dikişsiz tekrarlanan, elle çizilmiş bir karo.
// Yalnızca seçilen desen boyanır (ilk kullanımda 5-30 ms) ve paylaşılır.
// ======================================================================

const S = 256;
const INK = '#2c2130';

/** Parlaklık (0..1), ışıma (0..1), karo boyu (m), kayma hızı (karo/sn) */
const FINISH = {
  altin: [1, 0.12, 0.16, 0],
  elmas: [1, 0.3, 0.15, 0],
  galaksi: [0.35, 0.8, 0.2, 0.012],
  lav: [0.2, 1, 0.17, 0],
  karadelik: [0.4, 1, 0.19, 0.05],
  seker: [0.6, 0, 0.13, 0],
};

const seeded = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647);

class Tile {
  constructor(seed) {
    this.cv = document.createElement('canvas');
    this.cv.width = this.cv.height = S;
    this.g = this.cv.getContext('2d');
    this.rnd = seeded(seed * 7919 + 13);
  }

  r(a, b) {
    return a + (b - a) * this.rnd();
  }

  fill(c) {
    this.g.fillStyle = c;
    this.g.fillRect(0, 0, S, S);
  }

  /** Karonun kenarından taşan şekil öbür kenardan girer */
  wrap(draw) {
    for (let x = -S; x <= S; x += S) for (let y = -S; y <= S; y += S) {
      this.g.save();
      this.g.translate(x, y);
      draw(this.g);
      this.g.restore();
    }
  }

  path(p, close = true) {
    const { g } = this;
    g.beginPath();
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (close) {
      g.moveTo(...mid(p[p.length - 1], p[0]));
      p.forEach((q, i) => g.quadraticCurveTo(...q, ...mid(q, p[(i + 1) % p.length])));
      g.closePath();
    } else {
      g.moveTo(...p[0]);
      for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(...p[i], ...mid(p[i], p[i + 1]));
      g.lineTo(...p[p.length - 1]);
    }
  }

  shape(p, col, w = 3, ink = INK, a = 1) {
    this.wrap((g) => {
      g.globalAlpha = a;
      this.path(p);
      g.fillStyle = col;
      g.fill();
      if (!w) return;
      g.lineWidth = w;
      g.lineJoin = 'round';
      g.strokeStyle = ink;
      g.stroke();
    });
  }

  line(p, w, col, a = 1) {
    this.wrap((g) => {
      g.globalAlpha = a;
      this.path(p, false);
      g.lineWidth = w;
      g.lineCap = 'round';
      g.strokeStyle = col;
      g.stroke();
    });
  }

  blob(x, y, r, n = 9, jag = 0.32, sx = 1, sy = 1) {
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const k = r * (1 + this.r(-jag, jag));
      return [x + Math.cos(a) * k * sx, y + Math.sin(a) * k * sy];
    });
  }

  circle(x, y, r, ry = r) {
    return Array.from({ length: 12 }, (_, i) => [x + Math.cos((i / 12) * 6.283) * r * 1.03, y + Math.sin((i / 12) * 6.283) * ry * 1.03]);
  }

  /** Her yerine serpilmiş fırça izleri: düz boya kalmasın */
  strokes(n, light, dark, a = 0.3) {
    for (let i = 0; i < n; i++) {
      const x = this.r(0, S);
      const y = this.r(0, S);
      const l = this.r(10, 30);
      this.line([[x, y], [x + l * 0.5, y - l * 0.2 + this.r(-2, 2)], [x + l, y - l * 0.45]], this.r(1.5, 3.5), i % 2 ? light : dark, a);
    }
  }

  star(x, y, r, n = 4, k = 0.32) {
    return Array.from({ length: n * 2 }, (_, i) => {
      const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
      const q = i % 2 ? r * k : r;
      return [x + Math.cos(a) * q, y + Math.sin(a) * q];
    });
  }

  /** Köşeli çokgen (yumuşatılmadan) */
  poly(p, col, w = 0, ink = INK) {
    this.wrap((g) => {
      g.beginPath();
      p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
      g.closePath();
      g.fillStyle = col;
      g.fill();
      if (!w) return;
      g.lineWidth = w;
      g.lineJoin = 'round';
      g.strokeStyle = ink;
      g.stroke();
    });
  }

  /** Hücreli desen: paint(hücre no, kenara uzaklık px, komşu no) → [r, g, b] */
  cells(n, paint) {
    const p = Array.from({ length: n }, () => [this.r(0, S), this.r(0, S)]);
    const im = this.g.createImageData(S, S);
    const wrapD = (d) => (d > S / 2 ? d - S : d < -S / 2 ? d + S : d);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const wx = x + Math.sin((y / S) * Math.PI * 6) * 3;
      const wy = y + Math.sin((x / S) * Math.PI * 6) * 3;
      let a = 1e9, b = 1e9, ia = 0;
      for (let i = 0; i < n; i++) {
        const dx = wrapD(p[i][0] - wx);
        const dy = wrapD(p[i][1] - wy);
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < a) (b = a), (a = d), (ia = i);
        else if (d < b) b = d;
      }
      const c = paint(ia, b - a, a);
      const k = (y * S + x) * 4;
      im.data[k] = c[0];
      im.data[k + 1] = c[1];
      im.data[k + 2] = c[2];
      im.data[k + 3] = 255;
    }
    this.g.putImageData(im, 0, 0);
  }
}

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, k)));

/** Klasik lekeli kamuflaj */
const blotch = (base, tones, ink) => (t) => {
  t.fill(base);
  tones.forEach(([c, n, r0, r1], k) => {
    for (let i = 0; i < n; i++) t.shape(t.blob(t.r(0, S), t.r(0, S), t.r(r0, r1), 10, 0.42, t.r(0.8, 1.5), t.r(0.6, 1)), c, k < 2 ? 2 : 0, ink);
  });
  t.strokes(46, '#ffffff', ink, 0.16);
};

const PAINT = {
  orman: blotch('#8c9c58', [['#54733f', 9, 26, 44], ['#8f6b44', 7, 18, 32], ['#2f3d2e', 9, 9, 19]], '#263021'),
  col: blotch('#e8cd95', [['#c89c60', 9, 24, 42], ['#a0744a', 6, 14, 26], ['#f7eac6', 8, 9, 18]], '#6d4a2e'),
  kar(t) {
    t.fill('#eef3f8');
    const q = 16;
    for (const [c, n] of [['#c2d1e0', 26], ['#8ea4bd', 18], ['#566c88', 12]]) for (let i = 0; i < n; i++) {
      let x = Math.floor(t.r(0, 16)) * q;
      let y = Math.floor(t.r(0, 16)) * q;
      for (let k = 0; k < 4; k++) {
        t.poly([[x + t.r(-1, 1), y], [x + q, y + t.r(-1, 1)], [x + q + t.r(-1, 1), y + q], [x, y + q]], c);
        t.rnd() < 0.5 ? (x += q) : (y += q);
      }
    }
    t.strokes(40, '#ffffff', '#40556f', 0.22);
  },
  kaplan(t) {
    t.fill('#f39a2f');
    for (let i = 0; i < 10; i++) t.shape(t.blob(t.r(0, S), t.r(0, S), t.r(16, 30), 9, 0.3, 1.6, 0.7), i % 2 ? '#ffc05a' : '#e07a1e', 0, INK, 0.55);
    for (let i = 0; i < 12; i++) {
      const x = (i % 6) * 43 + (Math.floor(i / 6) % 2) * 21 + t.r(-5, 5);
      const y = Math.floor(i / 6) * 128 - 14 + t.r(-14, 14);
      const h = t.r(118, 158);
      const w = t.r(11, 17);
      const b = t.r(-18, 18);
      t.shape([[x, y], [x + w + b, y + h * 0.3], [x + w * 0.8 + b, y + h * 0.65], [x + t.r(-6, 6), y + h], [x - w * 0.5 + b, y + h * 0.66], [x - w * 0.8 + b, y + h * 0.3]], '#2d1f24', 0);
    }
    t.strokes(34, '#ffe2a0', '#a4531a', 0.35);
  },
  zebra(t) {
    t.fill('#f8f3e7');
    for (let k = 0; k < 5; k++) {
      const x0 = k * (S / 5);
      const ph = t.r(0, 6.28);
      const L = [];
      const R = [];
      for (let i = 0; i <= 16; i++) {
        const y = (i / 16) * S;
        const a = (i / 16) * Math.PI * 2;
        const x = x0 + Math.sin(a + ph) * 13 + Math.sin(a * 2 + ph * 2) * 6;
        const w = 11 + Math.sin(a * 3 + ph) * 5.5;
        L.push([x - w, y]);
        R.push([x + w, y]);
      }
      t.poly([...L, ...R.reverse()], '#2a2029');
    }
    for (let i = 0; i < 7; i++) t.shape(t.blob(t.r(0, S), t.r(0, S), t.r(4, 8), 7, 0.3, 1.8, 0.6), '#2a2029', 0);
    t.strokes(36, '#ffffff', '#8b7f8c', 0.3);
  },
  leopar(t) {
    t.fill('#eebb62');
    for (let i = 0; i < 8; i++) t.shape(t.blob(t.r(0, S), t.r(0, S), t.r(18, 34)), '#f9d48b', 0, INK, 0.5);
    for (let i = 0; i < 20; i++) {
      const x = (i % 5) * 51 + (Math.floor(i / 5) % 2) * 25 + t.r(-6, 6);
      const y = Math.floor(i / 5) * 64 + t.r(-7, 7);
      const r = t.r(11, 16);
      t.shape(t.blob(x, y, r * 0.75, 8, 0.2), '#c37e34', 0);
      const a0 = t.r(0, 6.28);
      for (let k = 0; k < 3; k++) {
        const a = a0 + k * 2.1;
        t.line([[x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(a + 0.7) * r * 1.16, y + Math.sin(a + 0.7) * r * 1.16], [x + Math.cos(a + 1.35) * r, y + Math.sin(a + 1.35) * r]], t.r(5, 8), '#35211f');
      }
      t.shape(t.blob(x + 26, y + 20, 3.4, 7, 0.3), '#35211f', 0);
    }
    t.strokes(30, '#fff0c4', '#a3672a', 0.3);
  },
  cizgi(t) {
    t.fill('#ffd746');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const k = 0.5 + 0.5 * Math.sin((x / 16) * 6.283) * Math.cos((y / 16) * 6.283);
      t.shape(t.circle(x * 16 + (y % 2) * 8, y * 16, 1.5 + k * 5), '#f0503c', 0);
    }
    for (const [x, y, r, c] of [[62, 70, 40, '#3f8fe0'], [190, 184, 44, '#ffffff'], [196, 50, 26, '#ffffff'], [64, 200, 28, '#3f8fe0']]) {
      t.poly(t.star(x, y, r, 9, 0.6), c, 5);
      t.poly(t.star(x, y, r * 0.5, 5, 0.45), c === '#ffffff' ? '#f0503c' : '#ffd746', 3.5);
    }
  },
  gokkusagi(t) {
    const C = ['#ef4f4a', '#f98f34', '#ffd348', '#63bd59', '#42b3da', '#4d73d6', '#9a5bd0', '#f07fb6'];
    const w = S / C.length;
    C.forEach((c, i) => t.poly([[i * w, 0], [(i + 1) * w + 1, 0], [(i + 1) * w + 1 - S, S], [i * w - S, S]], c));
    for (let i = 0; i < C.length; i++) t.line([[i * w, 0], [i * w - S * 0.25 + t.r(-3, 3), S * 0.25], [i * w - S * 0.5, S * 0.5], [i * w - S * 0.75 + t.r(-3, 3), S * 0.75], [i * w - S, S]], 3, INK, 0.75);
    for (let i = 0; i < 60; i++) { const x = t.r(0, S); const y = t.r(0, S); t.line([[x, y], [x - 9, y + 9], [x - 18, y + 18 + t.r(-2, 2)]], t.r(1.5, 3), i % 3 ? '#ffffff' : INK, 0.25); }
  },
  galaksi(t) {
    t.fill('#241b52');
    for (let i = 0; i < 16; i++) t.shape(t.blob(t.r(0, S), t.r(0, S), t.r(20, 46), 10, 0.4, 1.7, 0.7), ['#4a2d8f', '#7a35a8', '#2b4aa5', '#c0449c'][i % 4], 0, INK, 0.45);
    for (let i = 0; i < 9; i++) t.shape(t.blob(t.r(0, S), t.r(0, S), t.r(8, 18), 9, 0.4, 1.9, 0.6), i % 2 ? '#f07fc0' : '#5fb0f0', 0, INK, 0.5);
    for (let i = 0; i < 80; i++) t.shape(t.circle(t.r(0, S), t.r(0, S), t.r(0.8, 2.1)), i % 4 ? '#ffffff' : '#ffe79a', 0);
    for (let i = 0; i < 9; i++) t.poly(t.star(t.r(0, S), t.r(0, S), t.r(6, 13), 4, 0.2), i % 3 ? '#ffffff' : '#ffe79a');
    t.shape(t.circle(70, 182, 17), '#ffb35c', 3);
    t.line([[42, 190], [70, 187], [99, 172]], 5, '#ffe2a8');
  },
  lav(t) {
    const hot = hex('#ffe27a'), mid = hex('#ff7d22'), red = hex('#9c2c20'), rock = hex('#3a2c33');
    const tone = Array.from({ length: 26 }, () => t.r(0.75, 1.25));
    t.cells(26, (i, e, a) => {
      if (e < 3.5) return lerp(hot, mid, e / 3.5);
      if (e < 7) return lerp(mid, red, (e - 3.5) / 3.5);
      if (e < 11) return lerp(red, rock, (e - 7) / 4);
      return rock.map((v) => v * tone[i] * (1.15 - a * 0.006));
    });
    t.strokes(26, '#7b5d62', '#1e151b', 0.5);
  },
  seker(t) {
    t.fill('#ff9fc8');
    for (let i = 0; i < 4; i++) {
      const x = i * 64;
      t.poly([[x, 0], [x + 30, 0], [x + 30 - S, S], [x - S, S]], '#fff6f2');
      for (const e of [0, 30]) t.line([[x + e, 0], [x + e - S / 2 + t.r(-2, 2), S / 2], [x + e - S, S]], 2.6, '#a8457a', 0.8);
    }
    const C = ['#5cc8e8', '#ffd84f', '#7ed07a', '#b07ae0', '#ff6d62'];
    for (let i = 0; i < 34; i++) {
      const x = t.r(0, S), y = t.r(0, S), a = t.r(0, 3.14);
      const p = [[x, y], [x + Math.cos(a) * 6, y + Math.sin(a) * 6], [x + Math.cos(a) * 12, y + Math.sin(a) * 12]];
      t.line(p, 8, INK);
      t.line(p, 4.6, C[i % 5]);
    }
  },
  ordek(t) {
    t.fill('#55bfc4');
    for (let i = 0; i < 9; i++) { const x = t.r(0, S), y = t.r(0, S); t.line([[x, y], [x + 12, y - 6], [x + 24, y], [x + 36, y - 6], [x + 48, y]], 3.5, '#8fe0de', 0.9); }
    for (const [x, y, s, f] of [[54, 58, 1, 1], [182, 44, 0.8, -1], [122, 138, 1.05, -1], [218, 162, 0.85, 1], [44, 200, 0.85, 1], [156, 226, 0.75, -1]]) {
      const P = (a) => a.map(([u, v]) => [x + u * s * f, y + v * s]);
      t.shape(P([[-34, 0], [-22, 20], [6, 26], [30, 16], [34, -4], [44, -16], [24, -12], [8, -6], [-12, -8]]), '#ffd23c', 4);
      t.shape(P([[-36, -18], [-24, -34], [-6, -32], [0, -16], [-10, -2], [-28, -2]]), '#ffdf5e', 4);
      t.shape(P([[-52, -12], [-36, -20], [-32, -10], [-38, -5]]), '#ff8b33', 3.4);
      t.line(P([[4, 6], [16, 12], [28, 4]]), 4, '#d49a1c');
      t.shape(t.circle(x - 20 * s * f, y - 21 * s, 3.4 * s), INK, 0);
    }
  },
  altin(t) {
    t.fill('#eeb02c');
    for (let i = 0; i < 26; i++) t.shape(t.blob(t.r(0, S), t.r(0, S), t.r(12, 26), 8, 0.35, 1.3, 0.8), ['#ffd95e', '#d8931c', '#f7c343'][i % 3], 0, INK, 0.75);
    for (let i = 0; i < 26; i++) { const x = t.r(0, S), y = t.r(0, S), r = t.r(8, 17); t.line([[x - r, y + r * 0.3], [x - r * 0.3, y - r * 0.5], [x + r, y - r * 0.2]], t.r(2, 4), i % 3 ? '#fff2a8' : '#9c6010', 0.75); }
    for (let i = 0; i < 6; i++) t.poly(t.star(t.r(0, S), t.r(0, S), t.r(9, 16), 4, 0.18), '#fffbe0');
  },
  elmas(t) {
    const C = ['#e9fbff', '#b9ebff', '#86d3fb', '#5cb4ee', '#d5f4ff', '#9fdcff'].map(hex);
    const w = hex('#ffffff');
    t.cells(38, (i, e, a) => (e < 2.6 ? lerp(w, C[i % 6], (e - 1.4) / 1.2) : lerp(C[i % 6], C[(i * 3 + 1) % 6], a / 34)));
    for (let i = 0; i < 9; i++) t.poly(t.star(t.r(0, S), t.r(0, S), t.r(9, 18), 4, 0.16), '#ffffff');
  },
  karadelik(t) {
    t.fill('#160f26');
    for (let k = 0; k < 13; k++) {
      const y0 = (k / 13) * S;
      const ph = t.r(0, 6.28);
      const p = [];
      for (let i = 0; i <= 14; i++) { const a = (i / 14) * 6.283; p.push([(i / 14) * S, y0 + Math.sin(a + ph) * 17 + Math.sin(a * 2 - ph) * 8]); }
      const c = ['#7b2ff2', '#c33fe0', '#3d5cf5', '#ff6ad0', '#37c5f0'][k % 5];
      t.line(p, t.r(9, 15), c, 0.35);
      t.line(p, t.r(2.5, 5), c, 0.95);
      if (k % 3 === 0) t.line(p, 1.6, '#ffffff', 0.9);
    }
    for (let i = 0; i < 36; i++) t.shape(t.circle(t.r(0, S), t.r(0, S), t.r(0.9, 2.3)), '#ffffff', 0);
  },
};

const canvases = new Map();
const textures = new Map();

/** Desenin boyanmış karosu (silah ekranındaki düğmeler de bunu kullanır) */
export function camoCanvas(id) {
  if (!canvases.has(id)) {
    const t = new Tile(CAMOS.findIndex((c) => c.id === id) + 1);
    PAINT[id](t);
    canvases.set(id, t.cv);
  }
  return canvases.get(id);
}

/** Dönen: { map: doku, p: [parlaklık, ışıma, 1/karo boyu, kayma] } */
export function camoPaint(id) {
  if (!textures.has(id)) {
    const map = new THREE.CanvasTexture(camoCanvas(id));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const [gloss, glow, size, drift] = FINISH[id] ?? [0.15, 0, 0.17, 0];
    textures.set(id, { map, p: new THREE.Vector4(gloss, glow, 1 / size, drift) });
  }
  return textures.get(id);
}
