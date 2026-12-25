import { t } from '../i18n.js';

// ======================================================================
// Duvar ve zemin süsleri: hepsi canvas'a fırça ve mürekkeple boyanır (dış dosya yok).
// ART[ad] = { s: [en, boy] metre, k: piksel/metre, paint(q) }  ·  q: Brush (birim: piksel, w x h)
// Yerleştirme: Dressing.js
// ======================================================================

export const INK = '#3b2f38';

/** Fırça: titrek mürekkep çizgisi, yumuşak leke, tarama */
export class Brush {
  constructor(g, w, h, rnd) {
    Object.assign(this, { g, w, h, rnd });
    g.lineCap = g.lineJoin = 'round';
  }

  r(a, b) {
    return a + this.rnd() * (b - a);
  }

  pick(l) {
    return l[Math.floor(this.rnd() * l.length)];
  }

  /** Noktalardan geçen yumuşak yol */
  path(pts, close = false) {
    const { g } = this;
    g.beginPath();
    const n = pts.length;
    if (close) {
      const m = (i) => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
      g.moveTo(...m(n - 1));
      for (let i = 0; i < n; i++) g.quadraticCurveTo(...pts[i], ...m(i));
      g.closePath();
    } else {
      g.moveTo(...pts[0]);
      for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      if (n > 1) g.lineTo(...pts[n - 1]);
    }
  }

  /** Köşeli çokgen */
  poly(pts) {
    const { g } = this;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
    g.closePath();
  }

  blob(cx, cy, rx, ry, n = 14, j = 0.12) {
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const k = 1.06 + this.r(-j, j);
      return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
    });
  }

  fill(pts, col, a = 1, sharp = false) {
    this.g.globalAlpha = a;
    this.g.fillStyle = col;
    sharp ? this.poly(pts) : this.path(pts, true);
    this.g.fill();
    this.g.globalAlpha = 1;
  }

  /** Basınçlı mürekkep çizgisi: ortası kalın, uçları ince, kenarı titrek */
  ink(pts, w = 4, col = INK, close = false, a = 0.92) {
    const p = close ? [...pts, pts[0], pts[1]] : pts;
    const s = [];
    for (let i = 0; i < p.length - 1; i++) {
      const [x0, y0] = p[i];
      const [x1, y1] = p[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 7));
      for (let k = 0; k < n; k++) s.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
    }
    s.push(p[p.length - 1]);
    // iki kez yumuşat
    for (let r = 0; r < 2; r++) for (let i = 1; i < s.length - 1; i++) s[i] = [(s[i - 1][0] + s[i][0] * 2 + s[i + 1][0]) / 4, (s[i - 1][1] + s[i][1] * 2 + s[i + 1][1]) / 4];
    const L = [];
    const R = [];
    let j = 0;
    for (let i = 0; i < s.length; i++) {
      const [ax, ay] = s[Math.max(0, i - 1)];
      const [bx, by] = s[Math.min(s.length - 1, i + 1)];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      j = j * 0.7 + this.r(-0.3, 0.3) * 0.3;
      const k = i / Math.max(1, s.length - 1);
      const q = (w / 2) * (close ? 0.92 : 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, k * 1.15))) * (1 + j);
      L.push([s[i][0] - ((by - ay) / l) * q, s[i][1] + ((bx - ax) / l) * q]);
      R.push([s[i][0] + ((by - ay) / l) * q, s[i][1] - ((bx - ax) / l) * q]);
    }
    this.g.globalAlpha = a;
    this.g.fillStyle = col;
    this.poly([...L, ...R.reverse()]);
    this.g.fill();
    this.g.globalAlpha = 1;
  }

  /** Boyalı, mürekkep çerçeveli leke */
  shape(pts, col, w = 4, sharp = false, line = INK) {
    this.fill(pts, col, 1, sharp);
    this.g.save();
    sharp ? this.poly(pts) : this.path(pts, true);
    this.g.clip();
    this.streaks(6);
    this.g.restore();
    if (w) this.ink(sharp ? pts.flatMap((p, i) => { const n = pts[(i + 1) % pts.length]; return [p, [p[0] + (n[0] - p[0]) * 0.04, p[1] + (n[1] - p[1]) * 0.04], [p[0] + (n[0] - p[0]) * 0.96, p[1] + (n[1] - p[1]) * 0.96]]; }) : pts, w, line, true);
  }

  /** Şeklin içine açık / koyu fırça izleri */
  streaks(n, a = 0.1) {
    const { g, w, h } = this;
    for (let i = 0; i < n; i++) {
      g.globalAlpha = a;
      g.strokeStyle = i % 2 ? '#fff8e6' : '#2c1f3a';
      g.lineWidth = this.r(h * 0.03, h * 0.1);
      const y = this.r(0, h);
      g.beginPath();
      g.moveTo(this.r(-0.1, 0.4) * w, y);
      g.quadraticCurveTo(w * 0.5, y + this.r(-14, 14), this.r(0.6, 1.1) * w, y + this.r(-20, 20));
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  /** Alt kenara tarama gölgesi (kalıp içinde) */
  hatch(pts, step = 9, w = 2.4, a = 0.3, sharp = false) {
    const { g } = this;
    g.save();
    sharp ? this.poly(pts) : this.path(pts, true);
    g.clip();
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y1 = Math.max(...ys);
    const H = (y1 - Math.min(...ys)) * 0.45;
    for (let x = x0; x < x1 + H; x += step * this.r(0.8, 1.25)) this.ink([[x, y1 - H * this.r(0.5, 1)], [x - H * 0.6, y1 + 4]], w, INK, false, a);
    g.restore();
  }

  /** Bangers yazısı; Türkçe metin oyunun diline çevrilir */
  text(raw, x, y, size, col, o = {}) {
    const { g } = this;
    const s = t(raw);
    g.save();
    g.translate(x, y);
    g.rotate(o.rot ?? 0);
    g.transform(1, 0, o.skew ?? 0, 1, 0, 0);
    g.font = `${size}px Bangers, Impact, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const m = o.max;
    if (o.drop) {
      g.fillStyle = g.strokeStyle = o.drop;
      g.lineWidth = size * 0.2;
      g.strokeText(s, size * 0.07, size * 0.09, m);
    }
    g.strokeStyle = o.line ?? INK;
    g.lineWidth = size * (o.lw ?? 0.16);
    if (o.lw !== 0) g.strokeText(s, 0, 0, m);
    g.fillStyle = col;
    g.fillText(s, 0, 0, m);
    g.restore();
  }

  /** Boyanın dökülmüş, silinmiş yerleri (duvar resmi eski dursun) */
  wear(n = 60, size = 5) {
    const { g } = this;
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < n; i++) {
      g.globalAlpha = this.r(0.25, 0.8);
      this.path(this.blob(this.r(0, this.w), this.r(0, this.h), this.r(1, size), this.r(1, size * 0.7), 7, 0.4), true);
      g.fill();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}

// ---------------- Ortak parçalar ----------------

const spill = (q, col, light) => {
  const { w, h } = q;
  const pts = q.blob(w / 2, h / 2, w * 0.4, h * 0.38, 16, 0.2);
  q.fill(pts, col, 0.5);
  q.fill(pts.map(([x, y]) => [w / 2 + (x - w / 2) * 0.86, h / 2 + (y - h / 2) * 0.82]), col, 0.4);
  q.ink(pts, 3, INK, true, 0.4);
  for (let i = 0; i < 4; i++) q.fill(q.blob(q.r(0.06, 0.94) * w, q.r(0.08, 0.92) * h, q.r(3, 9), q.r(2, 6), 8), col, 0.55);
  if (light) {
    q.ink([[w * 0.26, h * 0.36], [w * 0.4, h * 0.27], [w * 0.56, h * 0.27]], 6, light, false, 0.75);
    q.ink([[w * 0.6, h * 0.7], [w * 0.7, h * 0.66], [w * 0.76, h * 0.58]], 4, light, false, 0.55);
  }
};

const leaf = (q, x, y, a, s, col) => {
  const c = Math.cos(a);
  const n = Math.sin(a);
  const at = (u, v) => [x + (u * c - v * n) * s, y + (u * n + v * c) * s];
  const pts = [at(-1, 0), at(-0.5, -0.42), at(0.2, -0.4), at(1, 0), at(0.2, 0.4), at(-0.5, 0.42)];
  q.fill(pts, col);
  q.ink([at(-1.4, 0.05), at(0.75, 0)], Math.max(1.2, s * 0.12), INK, false, 0.6);
  q.ink(pts, Math.max(1.4, s * 0.15), INK, true, 0.75);
};

const scatter = (cols) => (q) => {
  for (let i = 0; i < 15; i++) {
    const a = q.r(0, 6.28);
    const d = Math.sqrt(q.rnd()) * 0.42;
    leaf(q, q.w * (0.5 + Math.cos(a) * d), q.h * (0.5 + Math.sin(a) * d), q.r(0, 6.28), q.r(7, 13), q.pick(cols));
  }
};

/** Tebeşir çizgisi: pütürlü */
const chalk = (q, pts, col, w = 6, close = false) => {
  q.ink(pts, w, col, close, 0.62);
  q.ink(pts.map(([x, y]) => [x + q.r(-2, 2), y + q.r(-2, 2)]), w * 0.55, '#fffdf6', close, 0.45);
};
const circle = (cx, cy, r, n = 18, ry = r) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 6.283) * r, cy + Math.sin((i / n) * 6.283) * ry]);

const prints = (col, a, boot) => (q) => {
  const { w, h } = q;
  for (let i = 0; i < 6; i++) {
    const x = w * (0.08 + i * 0.165);
    const y = h * (0.5 + (i % 2 ? 0.2 : -0.2) + q.r(-0.04, 0.04));
    q.fill(q.blob(x, y, w * 0.042, h * 0.11, 10, 0.05), col, a);
    q.fill(q.blob(x - w * 0.052, y, w * 0.022, h * 0.085, 8, 0.05), col, a);
    if (boot) for (let k = -1; k < 2; k++) q.ink([[x + k * w * 0.02, y - h * 0.07], [x + k * w * 0.02, y + h * 0.07]], 2, '#ffffff', false, 0.35);
  }
};

const tyre = (col, a) => (q) => {
  const { w, h } = q;
  for (const v of [0.24, 0.76]) for (let x = 6; x < w - 6; x += 11) {
    if (q.rnd() < 0.12) continue;
    const y = h * v + Math.sin((x / w) * 3) * h * 0.05;
    q.ink([[x, y - h * 0.11], [x + 6, y], [x, y + h * 0.11]], 4.5, col, false, a * q.r(0.6, 1) * Math.min(1, (Math.min(x, w - x) / w) * 6));
  }
};

const flower = (q, x, y, r, col) => {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283 + 0.3;
    const p = q.blob(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, r * 0.48, r * 0.48, 8, 0.05);
    q.fill(p, col);
    q.ink(p, 1.8, INK, true, 0.6);
  }
  q.fill(circle(x, y, r * 0.34, 9), '#f7c948');
};

/** Sarkan sarmaşık: dallar + yapraklar */
const ivy = (cols, bloom) => (q) => {
  const { w, h } = q;
  for (let i = 0; i < 9; i++) {
    let x = w * (0.08 + i * 0.105);
    const len = h * (0.45 + 0.5 * Math.sin(((i + 0.6) / 9.4) * Math.PI)) * q.r(0.75, 1.02);
    const pts = [];
    for (let y = -4; y < len; y += 14) pts.push([(x += q.r(-5, 5)), y]);
    q.ink(pts, 5, '#5d4a36', false, 0.9);
    for (const [px, py] of pts) for (let k = 0; k < 2; k++) {
      const s = q.r(8, 14) * (1.05 - (py / h) * 0.4);
      leaf(q, px + q.r(-13, 13), py + q.r(-5, 7), q.r(0.6, 2.5), s, q.pick(cols));
    }
  }
  for (let i = 0; i < 26; i++) leaf(q, q.r(0.06, 0.94) * w, q.r(2, 22), q.r(0.4, 2.7), q.r(10, 15), q.pick(cols));
  if (bloom) for (let i = 0; i < 9; i++) flower(q, q.r(0.12, 0.88) * w, q.r(0.06, 0.55) * h, q.r(9, 13), q.pick(bloom));
};

const burst = (cx, cy, r0, r1, n, sq = 1) => Array.from({ length: n * 2 }, (_, i) => {
  const a = (i / (n * 2)) * 6.283;
  const r = i % 2 ? r0 : r1 * (0.88 + ((i * 7) % 5) * 0.05);
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * sq];
});

const eye = (q, x, y, r, look = [0.2, 0.15]) => {
  q.shape(circle(x, y, r, 16, r * 1.15), '#fffdf6', r * 0.17);
  q.fill(circle(x + r * look[0], y + r * look[1], r * 0.5, 12, r * 0.6), '#33262f');
  q.fill(circle(x + r * (look[0] - 0.16), y + r * (look[1] - 0.24), r * 0.17, 8), '#ffffff');
};

// Takım işaretleri: kırmızı fitilli bomba, mavi şimşekli kalkan
const emblem = (q, x, y, r, team) => {
  if (team === 'red') {
    q.shape(circle(x, y + r * 0.12, r * 0.7, 20), '#3b2d3d', r * 0.07);
    q.ink([[x - r * 0.42, y - r * 0.05], [x - r * 0.3, y - r * 0.3], [x - r * 0.1, y - r * 0.4]], r * 0.1, '#ffffff', false, 0.85);
    q.shape([[x + r * 0.2, y - r * 0.62], [x + r * 0.46, y - r * 0.74], [x + r * 0.6, y - r * 0.46], [x + r * 0.38, y - r * 0.34]], '#6d5a72', r * 0.05, true);
    q.ink([[x + r * 0.52, y - r * 0.68], [x + r * 0.66, y - r * 0.92], [x + r * 0.9, y - r * 0.84]], r * 0.07, '#e9d9b0');
    q.shape(burst(x + r * 0.96, y - r * 0.82, r * 0.3, r * 0.14, 8), '#ffd35a', r * 0.04, true);
    for (const s of [-1, 1]) q.shape(circle(x + s * r * 0.22, y + r * 0.1, r * 0.13, 12, r * 0.17), '#fff6de', r * 0.03);
    q.ink([[x - r * 0.24, y + r * 0.42], [x, y + r * 0.54], [x + r * 0.24, y + r * 0.42]], r * 0.07, '#fff6de');
  } else {
    q.shape([[x - r * 0.72, y - r * 0.72], [x, y - r * 0.92], [x + r * 0.72, y - r * 0.72], [x + r * 0.66, y + r * 0.2], [x, y + r * 0.92], [x - r * 0.66, y + r * 0.2]], '#e9f1fb', r * 0.07, true);
    q.shape([[x - r * 0.52, y - r * 0.54], [x, y - r * 0.7], [x + r * 0.52, y - r * 0.54], [x + r * 0.48, y + r * 0.12], [x, y + r * 0.66], [x - r * 0.48, y + r * 0.12]], '#3a6fb0', r * 0.045, true);
    q.shape([[x + r * 0.12, y - r * 0.56], [x - r * 0.3, y + r * 0.04], [x - r * 0.04, y + r * 0.04], [x - r * 0.14, y + r * 0.5], [x + r * 0.32, y - r * 0.14], [x + r * 0.05, y - r * 0.14]], '#ffd35a', r * 0.05, true);
  }
};

/** Doğuş yerindeki kilim: şeritli kenar, püsküller, ortada takım işareti */
const mat = (team) => ({
  s: [12, 4.4], k: 46,
  paint(q) {
    const { w, h } = q;
    const [col, dark, light] = team === 'red' ? ['#c0524a', '#8e3438', '#f0c9a4'] : ['#4c7cb4', '#30547f', '#cfe2f2'];
    const box = (e, c, l, a) => q.shape([[e, e], [w - e, e], [w - e, h - e], [e, h - e]], c, l, true);
    for (const x of [0, 1]) for (let i = 0; i < 26; i++) { const y = 12 + ((h - 24) * i) / 25; q.ink([[x ? w - 13 : 13, y], [x ? w - 1 : 1, y + q.r(-3, 3)]], 4, light, false, 0.95); }
    box(12, dark, 4); box(24, light, 3); box(33, col, 3);
    for (let i = 0; i < 30; i++) { const x = 40 + ((w - 80) * i) / 29; for (const y of [18, h - 18]) q.fill([[x - 6, y - 4], [x, y - 7 * (y < h / 2 ? 1 : -1)], [x + 6, y - 4]], light, 0.9, true); }
    for (const s of [-1, 1]) for (let i = 1; i < 4; i++) {
      const x = w / 2 + s * (h * 0.36 + i * h * 0.27);
      const r = h * (0.17 - i * 0.02);
      q.shape([[x - r, h / 2], [x, h / 2 - r * 1.35], [x + r, h / 2], [x, h / 2 + r * 1.35]], i % 2 ? light : dark, 3, true);
      q.shape([[x - r * 0.45, h / 2], [x, h / 2 - r * 0.6], [x + r * 0.45, h / 2], [x, h / 2 + r * 0.6]], i % 2 ? col : light, 2, true);
    }
    q.shape(circle(w / 2, h / 2, h * 0.34, 28), light, 4);
    emblem(q, w / 2 - (team === 'red' ? h * 0.02 : 0), h / 2, h * 0.27, team);
    for (let i = 0; i < 90; i++) { const y = q.r(26, h - 26); const x = q.r(20, w - 60); q.ink([[x, y], [x + q.r(12, 40), y + q.r(-1, 1)]], 1.6, i % 2 ? '#2a1c2a' : '#ffffff', false, 0.16); }
  },
});

/** Surdaki dev takım bayrağı: iplerle gerilmiş, kıvrımlı bez */
const flagCloth = (team) => ({
  s: [10, 3], k: 62,
  paint(q) {
    const { w, h } = q;
    const [col, dark, light] = team === 'red' ? ['#cf4f43', '#93323a', '#ffdf9e'] : ['#4179bd', '#2a4f86', '#d6e8f6'];
    const P = [];
    for (let i = 0; i <= 10; i++) P.push([w * (0.012 + 0.0976 * i), 7 + Math.sin((i / 10) * Math.PI * 5) ** 2 * 7]);
    for (let i = 10; i >= 0; i--) P.push([w * (0.012 + 0.0976 * i) + q.r(-3, 3), h - 8 - (i % 2) * 9]);
    q.shape(P, col, 5, true);
    q.g.save(); q.poly(P); q.g.clip();
    q.fill([[0, h * 0.8], [w, h * 0.76], [w, h], [0, h]], dark, 0.55, true);
    q.fill([[0, h * 0.72], [w, h * 0.68], [w, h * 0.75], [0, h * 0.79]], light, 0.95, true);
    for (let i = 1; i < 10; i++) { const x = w * (i / 10) + q.r(-8, 8); q.ink([[x, 4], [x + q.r(-9, 9), h * 0.5], [x + q.r(-6, 6), h]], q.r(7, 13), dark, false, 0.34); q.ink([[x + 13, 4], [x + 13 + q.r(-9, 9), h * 0.5], [x + 13, h]], 5, '#ffffff', false, 0.15); }
    for (const x of [0.13, 0.25, 0.75, 0.87]) q.shape(burst(w * x, h * 0.4, h * (Math.abs(x - 0.5) > 0.3 ? 0.13 : 0.2), h * (Math.abs(x - 0.5) > 0.3 ? 0.055 : 0.085), 5), light, 4, true);
    q.g.restore();
    q.shape(circle(w / 2, h * 0.47, h * 0.43, 26), light, 5);
    emblem(q, w / 2 - (team === 'red' ? h * 0.03 : 0), h * 0.47, h * 0.36, team);
    for (let i = 0; i <= 10; i += 2) q.shape(circle(w * (0.012 + 0.0976 * i) + (i ? (i > 9 ? -9 : 0) : 9), 15, 5, 10), '#efe6d2', 2.5);
  },
});

/** Zar yüzü */
const die = (n) => ({
  s: [2.4, 2.4], k: 60,
  paint(q) {
    const c = q.w / 2;
    const d = q.w * 0.27;
    const at = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]] }[n];
    for (const [x, y] of at) {
      const r = q.w * (n === 1 ? 0.15 : 0.1);
      q.shape(circle(c + x * d, c + y * d, r, 18), '#fff3da', r * 0.16);
      q.ink([[c + x * d - r * 0.55, c + y * d + r * 0.3], [c + x * d, c + y * d + r * 0.62], [c + x * d + r * 0.55, c + y * d + r * 0.3]], r * 0.2, '#d8b98e', false, 0.8);
    }
  },
});

const banner = (col, dark, mark) => ({
  s: [1.1, 2.3], k: 150,
  paint(q) {
    const { w, h } = q;
    const e = w * 0.1;
    const pts = [[e, h * 0.05], [w - e, h * 0.05], [w - e * 1.2, h * 0.8], [w / 2, h * 0.97], [e * 1.2, h * 0.8]];
    q.shape(pts, col, 5, true);
    q.g.save();
    q.poly(pts);
    q.g.clip();
    for (const u of [0.24, 0.5, 0.78]) q.ink([[w * u, h * 0.05], [w * (u + 0.02), h * 0.5], [w * (u - 0.01), h * 0.96]], 9, dark, false, 0.35);
    q.g.restore();
    q.ink([[e * 1.9, h * 0.1], [e * 2, h * 0.77], [w / 2, h * 0.905], [w - e * 2, h * 0.77], [w - e * 1.9, h * 0.1]], 5, '#f0cf86', false, 0.95);
    mark(q, w / 2, h * 0.42, w * 0.25);
    q.ink([[0, h * 0.035], [w, h * 0.035]], 11, '#6d4a30', false, 1);
    for (const x of [0.03, 0.97]) q.shape(circle(w * x, h * 0.035, w * 0.045, 10), '#d9a441', 2.5);
  },
});

// ---------------- Zemin ----------------

/** Neon tabela: koyu zemin ve ışıklı cam boru (dışta hale, içte beyaz çekirdek) */
const board = (q) => q.shape([[7, 7], [q.w - 7, 7], [q.w - 7, q.h - 7], [7, q.h - 7]], '#2a2050', 6, true);
const neon = (q, pts, col, w = 8) => { q.ink(pts, w * 2.6, col, false, 0.28); q.ink(pts, w, col, false, 1); q.ink(pts, w * 0.34, '#ffffff', false, 0.92); };

export const ART = {
  manhole: { s: [1, 1], k: 170, paint(q) {
    const c = q.w / 2;
    q.fill(circle(c, c, c * 0.9, 24), '#2b2433', 0.35);
    q.shape(circle(c, c, c * 0.8, 26), '#7b7c8c', 6);
    q.ink(circle(c, c, c * 0.64, 24), 4, INK, true, 0.7);
    for (let i = -3; i <= 3; i++) for (let k = -3; k <= 3; k++) if (Math.hypot(i, k) < 3.4) q.fill(q.blob(c + i * c * 0.17, c + k * c * 0.17, c * 0.055, c * 0.055, 6), i + k & 1 ? '#a3a5b5' : '#5a5868');
    q.ink([[c * 0.45, c * 0.5], [c * 0.75, c * 0.33], [c * 1.1, c * 0.3]], 5, '#e2e3ee', false, 0.6);
  } },
  drain: { s: [1.1, 0.55], k: 170, paint(q) {
    const { w, h } = q;
    q.shape([[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8]], '#73727f', 6, true);
    for (let i = 0; i < 9; i++) q.ink([[w * (0.12 + i * 0.095), h * 0.24], [w * (0.12 + i * 0.095), h * 0.76]], 9, '#2b2433', false, 0.95);
  } },
  puddle: { s: [2.4, 1.5], k: 110, paint: (q) => spill(q, '#6f9cc4', '#eef8ff') },
  oil: { s: [1.7, 1.2], k: 120, paint: (q) => { spill(q, '#33293a', '#a98bd0'); q.ink([[q.w * 0.3, q.h * 0.55], [q.w * 0.45, q.h * 0.62], [q.w * 0.6, q.h * 0.52]], 7, '#5fb4b0', false, 0.35); } },
  paper: { s: [0.55, 0.42], k: 230, paint(q) {
    const { w, h } = q;
    const p = [[w * 0.12, h * 0.16], [w * 0.84, h * 0.08], [w * 0.92, h * 0.82], [w * 0.2, h * 0.92]];
    q.shape(p, '#f4ecd6', 4, true);
    q.ink([[w * 0.24, h * 0.28], [w * 0.76, h * 0.22]], 7, INK, false, 0.8);
    q.fill([[w * 0.28, h * 0.42], [w * 0.5, h * 0.4], [w * 0.52, h * 0.72], [w * 0.31, h * 0.74]], '#9fb3bf', 1, true);
    for (let i = 0; i < 5; i++) q.ink([[w * 0.58, h * (0.4 + i * 0.09)], [w * 0.82, h * (0.38 + i * 0.09)]], 2.4, INK, false, 0.5);
    q.ink([[w * 0.5, h * 0.12], [w * 0.55, h * 0.88]], 2.4, INK, false, 0.3);
  } },
  leavesGreen: { s: [1.5, 1.2], k: 120, paint: scatter(['#8fb35c', '#6f9a49', '#b9c26a']) },
  leavesFall: { s: [1.7, 1.4], k: 120, paint: scatter(['#e08a3c', '#d9583b', '#e9b44c', '#b5652f']) },
  crack: { s: [2.2, 1.3], k: 100, paint(q) {
    const { w, h } = q;
    for (let b = 0; b < 4; b++) {
      let x = w * 0.5, y = h * 0.5, a = b * 1.6 + q.r(-0.4, 0.4);
      const pts = [[x, y]];
      for (let i = 0; i < 7; i++) { a += q.r(-0.7, 0.7); x += Math.cos(a) * w * 0.07; y += Math.sin(a) * h * 0.075; pts.push([x, y]); if (i === 3) q.ink([[x, y], [x + Math.cos(a + 1) * 16, y + Math.sin(a + 1) * 16]], 3, INK, false, 0.55); }
      q.ink(pts, 5, INK, false, 0.6);
    }
  } },
  chalkHop: { s: [1.2, 3.2], k: 95, paint(q) {
    const { w, h } = q; const s = h / 7; const cols = ['#ffd3e0', '#cfe8ff', '#fff2b8'];
    const sq = (x, y, n) => { chalk(q, [[x - s * 0.45, y - s * 0.45], [x + s * 0.45, y - s * 0.43], [x + s * 0.44, y + s * 0.45], [x - s * 0.46, y + s * 0.44], [x - s * 0.45, y - s * 0.45]], cols[n % 3], 5); q.text(String(n), x, y, s * 0.55, cols[(n + 1) % 3], { lw: 0 }); };
    sq(w / 2, h - s * 0.6, 1); sq(w / 2, h - s * 1.6, 2); sq(w * 0.28, h - s * 2.6, 3); sq(w * 0.72, h - s * 2.6, 4); sq(w / 2, h - s * 3.6, 5); sq(w * 0.28, h - s * 4.6, 6); sq(w * 0.72, h - s * 4.6, 7);
    chalk(q, circle(w / 2, s * 0.95, s * 0.72, 14), cols[1], 5, true);
  } },
  chalkSun: { s: [1.5, 1.5], k: 105, paint(q) {
    const c = q.w / 2;
    chalk(q, circle(c, c, c * 0.42, 16), '#ffe27a', 7, true);
    for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283; chalk(q, [[c + Math.cos(a) * c * 0.54, c + Math.sin(a) * c * 0.54], [c + Math.cos(a) * c * (i % 2 ? 0.74 : 0.88), c + Math.sin(a) * c * (i % 2 ? 0.74 : 0.88)]], '#ffcf6a', 6); }
    for (const s of [-1, 1]) chalk(q, [[c + s * c * 0.17, c * 0.86], [c + s * c * 0.16, c * 0.96]], '#fff6dc', 7);
    chalk(q, [[c * 0.78, c * 1.12], [c, c * 1.23], [c * 1.22, c * 1.12]], '#fff6dc', 6);
  } },
  chalkCat: { s: [1.5, 1.4], k: 105, paint(q) {
    const { w, h } = q; const c = '#d9ecff';
    chalk(q, [[w * 0.24, h * 0.52], [w * 0.22, h * 0.14], [w * 0.38, h * 0.28], [w * 0.62, h * 0.28], [w * 0.78, h * 0.14], [w * 0.77, h * 0.52], [w * 0.66, h * 0.78], [w * 0.36, h * 0.79]], c, 7, true);
    for (const s of [-1, 1]) { chalk(q, circle(w * (0.5 + s * 0.12), h * 0.46, w * 0.035, 8), '#fff2b8', 6, true); for (let i = 0; i < 3; i++) chalk(q, [[w * (0.5 + s * 0.18), h * (0.58 + i * 0.05)], [w * (0.5 + s * 0.42), h * (0.52 + i * 0.09)]], c, 3.5); }
    chalk(q, [[w * 0.42, h * 0.64], [w * 0.47, h * 0.68], [w * 0.5, h * 0.61], [w * 0.53, h * 0.68], [w * 0.58, h * 0.64]], '#ffd3e0', 5);
  } },
  arrow: { s: [1.1, 2.8], k: 90, paint(q) {
    const { w, h } = q;
    q.fill([[w * 0.38, h * 0.96], [w * 0.38, h * 0.42], [w * 0.14, h * 0.42], [w * 0.5, h * 0.05], [w * 0.86, h * 0.42], [w * 0.62, h * 0.42], [w * 0.62, h * 0.96]], '#f2ead2', 0.85, true);
    q.wear(90, 7);
  } },
  crosswalk: { s: [4.4, 2.4], k: 70, paint(q) {
    const { w, h } = q;
    for (let i = 0; i < 6; i++) { const x = w * (0.03 + i * 0.165); q.fill([[x, h * 0.05], [x + w * 0.095, h * 0.04], [x + w * 0.093, h * 0.95], [x + 2, h * 0.96]], '#f4edd8', 0.86, true); }
    q.wear(190, 7);
  } },
  parkNo: { s: [1.3, 1.3], k: 100, paint(q) { q.text(String(1 + Math.floor(q.r(0, 48))), q.w / 2, q.h * 0.53, q.h * 0.72, '#f4edd8', { lw: 0 }); q.wear(60, 6); } },
  tyres: { s: [4.2, 1.7], k: 70, paint: tyre('#2f2836', 0.42) },
  tyresSand: { s: [4.4, 1.7], k: 70, paint: tyre('#7a4f2c', 0.38) },
  stepsSand: { s: [3, 0.8], k: 100, paint: prints('#8c6534', 0.4) },
  stepsMud: { s: [3, 0.8], k: 100, paint: prints('#5d4330', 0.42) },
  stepsSnow: { s: [3, 0.8], k: 100, paint: prints('#8fb0d6', 0.62, true) },
  stepsWet: { s: [2.6, 0.8], k: 100, paint(q) {
    for (let i = 0; i < 6; i++) { const x = q.w * (0.1 + i * 0.16); const y = q.h * (i % 2 ? 0.7 : 0.3); q.fill(q.blob(x, y, 14, 9, 9, 0.06), '#7fa6bd', 0.5); for (let k = 0; k < 4; k++) q.fill(circle(x + 19, y - 9 + k * 6, 3, 6), '#7fa6bd', 0.5); }
  } },
  skiTrack: { s: [5, 0.9], k: 70, paint(q) {
    for (const v of [0.32, 0.62]) { const p = Array.from({ length: 9 }, (_, i) => [(i / 8) * q.w, q.h * (v + Math.sin(i * 0.8) * 0.08)]); q.ink(p, 9, '#8fb0d6', false, 0.6); q.ink(p.map(([x, y]) => [x, y - 4]), 3, '#ffffff', false, 0.9); }
  } },
  snowAngel: { s: [2, 2], k: 90, paint(q) {
    const { w, h } = q; const c = '#9dbbe0';
    for (const s of [-1, 1]) { q.fill([[w * 0.5, h * 0.36], [w * (0.5 + s * 0.42), h * 0.2], [w * (0.5 + s * 0.46), h * 0.42], [w * (0.5 + s * 0.34), h * 0.6], [w * 0.5, h * 0.54]], c, 0.42); q.fill([[w * 0.5, h * 0.55], [w * (0.5 + s * 0.3), h * 0.88], [w * (0.5 + s * 0.1), h * 0.94]], c, 0.42); }
    q.fill(q.blob(w * 0.5, h * 0.48, w * 0.1, h * 0.2), c, 0.65); q.fill(circle(w * 0.5, h * 0.22, w * 0.085, 14), c, 0.7);
    q.ink([[w * 0.1, h * 0.2], [w * 0.05, h * 0.42], [w * 0.16, h * 0.62]], 4, '#6f94c4', false, 0.55); q.ink([[w * 0.9, h * 0.2], [w * 0.95, h * 0.42], [w * 0.84, h * 0.62]], 4, '#6f94c4', false, 0.55);
  } },
  frostLines: { s: [2.6, 1.8], k: 80, paint(q) {
    for (let i = 0; i < 7; i++) { const x = q.r(0.1, 0.8) * q.w; const y = q.r(0.1, 0.9) * q.h; q.ink([[x, y], [x + q.r(24, 60), y + q.r(-18, 18)]], 4, '#ffffff', false, 0.7); }
    for (let i = 0; i < 5; i++) { const x = q.r(0.15, 0.85) * q.w; const y = q.r(0.15, 0.85) * q.h; for (let k = 0; k < 3; k++) { const a = k * 1.047 + 0.2; q.ink([[x - Math.cos(a) * 9, y - Math.sin(a) * 9], [x + Math.cos(a) * 9, y + Math.sin(a) * 9]], 2.6, '#ffffff', false, 0.85); } }
  } },
  pebbles: { s: [1.4, 1], k: 120, paint(q) {
    for (let i = 0; i < 11; i++) { const p = q.blob(q.r(0.12, 0.88) * q.w, q.r(0.15, 0.85) * q.h, q.r(4, 12), q.r(3, 8), 8, 0.12); q.shape(p, q.pick(['#cdb99a', '#a9988a', '#e2d3b4']), 2.6); }
  } },
  flowers: { s: [1.3, 1.1], k: 130, paint(q) {
    for (let i = 0; i < 9; i++) leaf(q, q.r(0.15, 0.85) * q.w, q.r(0.2, 0.85) * q.h, q.r(0, 6), q.r(9, 15), q.pick(['#7fa852', '#94b85e']));
    for (let i = 0; i < 6; i++) flower(q, q.r(0.16, 0.84) * q.w, q.r(0.18, 0.82) * q.h, q.r(9, 14), q.pick(['#fff4e2', '#f2a7c3', '#f6d25c', '#b9a5ea']));
  } },
  crayonHouse: { s: [4, 3.2], k: 62, paint(q) {
    const { w, h } = q; const L = (p, c, b = 7) => { chalk(q, p, c, b); };
    L([[w * 0.2, h * 0.85], [w * 0.2, h * 0.45], [w * 0.62, h * 0.45], [w * 0.62, h * 0.85], [w * 0.2, h * 0.85]], '#d9583b'); L([[w * 0.14, h * 0.47], [w * 0.41, h * 0.16], [w * 0.68, h * 0.47]], '#b5452f'); L([[w * 0.36, h * 0.85], [w * 0.36, h * 0.62], [w * 0.48, h * 0.62], [w * 0.48, h * 0.85]], '#7a4b2a');
    L(circle(w * 0.84, h * 0.2, w * 0.08, 14), '#f2b83a'); for (let i = 0; i < 8; i++) { const a = i * 0.785; L([[w * 0.84 + Math.cos(a) * w * 0.1, h * 0.2 + Math.sin(a) * w * 0.1], [w * 0.84 + Math.cos(a) * w * 0.14, h * 0.2 + Math.sin(a) * w * 0.14]], '#f2b83a', 5); }
    L([[w * 0.03, h * 0.88], [w * 0.4, h * 0.9], [w * 0.97, h * 0.87]], '#5f9a4c', 10); L([[w * 0.82, h * 0.87], [w * 0.82, h * 0.62]], '#7a4b2a', 9); L(circle(w * 0.82, h * 0.52, w * 0.08, 12), '#5f9a4c', 9);
  } },
  crayonCat: { s: [3, 2.6], k: 62, paint(q) {
    const { w, h } = q; const c = '#4a72b8';
    chalk(q, circle(w * 0.36, h * 0.4, w * 0.2, 16), c, 7, true); chalk(q, [[w * 0.2, h * 0.28], [w * 0.2, h * 0.06], [w * 0.32, h * 0.18]], c, 7); chalk(q, [[w * 0.41, h * 0.17], [w * 0.54, h * 0.06], [w * 0.53, h * 0.3]], c, 7); chalk(q, circle(w * 0.6, h * 0.66, w * 0.22, 16, h * 0.17), c, 7, true); chalk(q, [[w * 0.8, h * 0.6], [w * 0.95, h * 0.44], [w * 0.9, h * 0.25]], c, 8);
    for (const x of [0.46, 0.56, 0.68, 0.76]) chalk(q, [[w * x, h * 0.8], [w * x, h * 0.96]], c, 7); for (const x of [0.3, 0.42]) q.fill(circle(w * x, h * 0.38, 5, 8), '#d9583b'); chalk(q, [[w * 0.29, h * 0.5], [w * 0.36, h * 0.55], [w * 0.44, h * 0.49]], '#d9583b', 5);
  } },
  crumbs: { s: [1.6, 1.2], k: 90, paint(q) { for (let i = 0; i < 16; i++) q.shape(q.blob(q.r(0.1, 0.9) * q.w, q.r(0.1, 0.9) * q.h, q.r(3, 10), q.r(3, 8), 7, 0.25), q.pick(['#d9a05c', '#c58443', '#efc988']), 2); } },
  hazard: { s: [2.4, 0.7], k: 95, paint(q) {
    const { g, w, h } = q; g.save(); q.poly([[4, 6], [w - 5, 4], [w - 4, h - 5], [5, h - 4]]); g.clip(); g.fillStyle = '#efbb45'; g.fillRect(0, 0, w, h); for (let x = -h; x < w; x += 44) q.fill([[x, h], [x + h, 0], [x + h + 22, 0], [x + 22, h]], '#3b3346', 1, true); g.restore(); q.wear(110, 5);
  } },
  deckMark: { s: [2.2, 1.1], k: 95, paint(q) { q.text(q.pick(['A-7', 'B-12', 'C-3', 'D-9']), q.w * 0.42, q.h * 0.54, q.h * 0.7, '#f2ead2', { lw: 0 }); q.fill([[q.w * 0.76, q.h * 0.25], [q.w * 0.96, q.h * 0.5], [q.w * 0.76, q.h * 0.75]], '#e8a04c', 1, true); q.wear(70, 5); } },
  neonPuddle: { s: [2.6, 1.6], k: 100, paint(q) {
    const { w, h } = q; spill(q, '#3a2f6b', '#ff9fd8'); q.ink([[w * 0.35, h * 0.6], [w * 0.5, h * 0.66], [w * 0.68, h * 0.6]], 7, '#5fe3d0', false, 0.6); q.ink([[w * 0.42, h * 0.45], [w * 0.55, h * 0.48]], 6, '#ffd166', false, 0.5);
  } },
  coffee: { s: [0.7, 0.7], k: 170, paint(q) { const c = q.w / 2; q.ink(circle(c, c, c * 0.6, 18), 7, '#7a4b2a', true, 0.6); q.ink(circle(c * 1.1, c * 0.95, c * 0.58, 18), 3, '#7a4b2a', true, 0.4); for (let i = 0; i < 4; i++) q.fill(circle(q.r(0.1, 0.9) * q.w, q.r(0.1, 0.9) * q.h, q.r(2, 5), 7), '#7a4b2a', 0.5); } },
  rug: { s: [2.6, 1.7], k: 95, paint(q) {
    const { w, h } = q; q.shape([[12, 10], [w - 12, 10], [w - 12, h - 10], [12, h - 10]], '#a8584f', 5, true); q.ink([[28, 26], [w - 28, 26], [w - 28, h - 26], [28, h - 26], [28, 26]], 6, '#f0cf86', false, 0.9);
    for (let i = 0; i < 5; i++) q.shape([[w * (0.2 + i * 0.15), h * 0.3], [w * (0.265 + i * 0.15), h * 0.5], [w * (0.2 + i * 0.15), h * 0.7], [w * (0.135 + i * 0.15), h * 0.5]], i % 2 ? '#5e86a8' : '#e8b85c', 3, true); for (let y = 14; y < h - 10; y += 9) for (const x of [2, w - 10]) q.ink([[x, y], [x + 8, y + 2]], 3, '#f0e2c4', false, 0.9);
  } },

  // ---------------- Duvar resimleri ----------------

  muralBam: { s: [5.2, 2.7], k: 98, paint(q) {
    const { w, h } = q;
    q.shape(burst(w / 2, h / 2, h * 0.34, h * 0.56, 15, 0.86).map(([x, y]) => [w / 2 + (x - w / 2) * 1.6, y]), '#e8b23c', 8, true);
    q.shape(burst(w / 2, h / 2, h * 0.27, h * 0.42, 13, 0.86).map(([x, y]) => [w / 2 + (x - w / 2) * 1.62, y]), '#f4e3b2', 0, true);
    for (let y = 0; y < h; y += 13) for (let x = (y % 26) / 2; x < w; x += 13) if (Math.hypot((x - w / 2) / 1.6, y - h / 2) < h * 0.3) q.fill(circle(x, y, 1 + 3 * (y / h), 6), '#d9704a', 0.35);
    q.text('BAM!', w / 2, h * 0.52, h * 0.5, '#d8503f', { rot: -0.08, skew: -0.12, drop: '#3b2f38' });
    q.wear(180, 8);
  } },
  muralCat: { s: [4.4, 3], k: 92, paint(q) {
    const { w, h } = q; const c = w * 0.46;
    q.fill(q.blob(w / 2, h * 0.56, w * 0.46, h * 0.4, 16, 0.1), '#8fc7c0', 0.85);
    q.shape([[c - h * 0.3, h * 0.42], [c - h * 0.33, h * 0.06], [c - h * 0.12, h * 0.2], [c + h * 0.12, h * 0.2], [c + h * 0.33, h * 0.06], [c + h * 0.3, h * 0.42], [c + h * 0.3, h * 0.68], [c, h * 0.86], [c - h * 0.3, h * 0.68]], '#e8893f', 8);
    for (const s of [-1, 1]) { q.ink([[c + s * h * 0.17, h * 0.2], [c + s * h * 0.12, h * 0.3]], 9, '#a5532a', false, 0.8); q.shape(circle(c + s * h * 0.13, h * 0.45, h * 0.105, 14), '#33262f', 6); q.ink([[c + s * h * 0.09, h * 0.41], [c + s * h * 0.13, h * 0.38]], 7, '#8fd0ee', false, 0.95); for (let i = 0; i < 3; i++) q.ink([[c + s * h * 0.2, h * (0.6 + i * 0.05)], [c + s * h * 0.42, h * (0.55 + i * 0.09)]], 3.5, INK, false, 0.8); }
    q.ink([[c - h * 0.03, h * 0.43], [c + h * 0.03, h * 0.43]], 9, '#33262f', false, 1); q.fill([[c - 9, h * 0.565], [c + 9, h * 0.565], [c, h * 0.605]], '#d8606a'); q.ink([[c - h * 0.1, h * 0.65], [c - h * 0.04, h * 0.69], [c, h * 0.61], [c + h * 0.04, h * 0.69], [c + h * 0.1, h * 0.65]], 6);
    q.text('MİYAV', w * 0.83, h * 0.24, h * 0.18, '#fff4d8', { rot: 0.12 }); q.wear(160, 8);
  } },
  muralRocket: { s: [3.4, 3.4], k: 92, paint(q) {
    const { w, h, g } = q;
    q.fill(q.blob(w / 2, h / 2, w * 0.45, h * 0.45, 16, 0.07), '#3f4f86', 0.92); for (let i = 0; i < 16; i++) q.fill(burst(q.r(0.12, 0.88) * w, q.r(0.12, 0.88) * h, 2, q.r(5, 9), 4), '#ffe9a8', 0.95, true);
    q.shape(circle(w * 0.76, h * 0.26, w * 0.085, 14), '#efc988', 5); q.ink([[w * 0.64, h * 0.31], [w * 0.77, h * 0.27], [w * 0.88, h * 0.2]], 5, '#d9704a', false, 1);
    g.save(); g.translate(w * 0.46, h * 0.52); g.rotate(0.5);
    const s = h * 0.3; q.shape([[-s * 0.24, s * 0.75], [0, s * 1.35], [s * 0.24, s * 0.75]], '#f2a23a', 6); q.shape([[-s * 0.34, s * 0.35], [-s * 0.72, s * 0.95], [-s * 0.26, s * 0.75]], '#d8503f', 6, true); q.shape([[s * 0.34, s * 0.35], [s * 0.72, s * 0.95], [s * 0.26, s * 0.75]], '#d8503f', 6, true);
    q.shape([[0, -s * 1.15], [s * 0.36, -s * 0.5], [s * 0.38, s * 0.3], [s * 0.24, s * 0.78], [-s * 0.24, s * 0.78], [-s * 0.38, s * 0.3], [-s * 0.36, -s * 0.5]], '#f6eedb', 7); q.shape(circle(0, -s * 0.22, s * 0.2, 14), '#78c0ea', 6); q.ink([[-s * 0.33, s * 0.34], [0, s * 0.42], [s * 0.33, s * 0.34]], 6, '#d8503f', false, 1); g.restore(); q.wear(140, 7);
  } },
  muralCrew: { s: [5.4, 2.7], k: 92, paint(q) {
    const { w, h } = q; q.fill([[0, h * 0.24], [w * 0.98, h * 0.12], [w, h * 0.86], [w * 0.02, h * 0.95]], '#5f8bb0', 0.9, true);
    q.fill([[0, h * 0.72], [w, h * 0.6], [w, h * 0.86], [w * 0.02, h * 0.95]], '#e8b85c', 0.95, true);
    q.text('COMIC', w * 0.33, h * 0.38, h * 0.36, '#fff4d8', { rot: -0.05, skew: -0.14, drop: '#3b2f38' }); q.text('CITY', w * 0.63, h * 0.66, h * 0.36, '#e8604c', { rot: -0.05, skew: -0.14, drop: '#3b2f38' });
    q.shape(burst(w * 0.86, h * 0.32, h * 0.07, h * 0.17, 5), '#f7d25c', 6, true); q.ink([[w * 0.06, h * 0.7], [w * 0.2, h * 0.62], [w * 0.14, h * 0.8], [w * 0.34, h * 0.73]], 8, '#fff4d8', false, 0.9); q.wear(200, 8);
  } },
  muralRobot: { s: [3.6, 3], k: 92, paint(q) {
    const { w, h } = q; q.fill(q.blob(w / 2, h * 0.55, w * 0.45, h * 0.41, 15, 0.12), '#d99a4e', 0.85); q.ink([[w * 0.5, h * 0.24], [w * 0.5, h * 0.12]], 9); q.shape(circle(w * 0.5, h * 0.1, h * 0.045, 12), '#d8503f', 5);
    q.shape([[w * 0.27, h * 0.24], [w * 0.73, h * 0.22], [w * 0.75, h * 0.64], [w * 0.26, h * 0.65]], '#8aa0a8', 8, true); eye(q, w * 0.4, h * 0.4, h * 0.085, [0.25, 0.2]); eye(q, w * 0.6, h * 0.39, h * 0.105, [-0.2, 0.1]);
    q.shape([[w * 0.36, h * 0.53], [w * 0.65, h * 0.52], [w * 0.64, h * 0.6], [w * 0.37, h * 0.61]], '#f3ead2', 5, true); for (let i = 1; i < 6; i++) q.ink([[w * (0.36 + i * 0.047), h * 0.53], [w * (0.365 + i * 0.046), h * 0.605]], 3.5); q.shape([[w * 0.33, h * 0.67], [w * 0.68, h * 0.66], [w * 0.7, h * 0.95], [w * 0.31, h * 0.95]], '#6f868f', 7, true); q.shape(burst(w * 0.5, h * 0.8, h * 0.05, h * 0.085, 8), '#efbb45', 5, true); q.wear(150, 8);
  } },
  muralWave: { s: [6, 2.7], k: 86, paint(q) {
    const { w, h, g } = q; g.save(); q.path(q.blob(w / 2, h / 2, w * 0.47, h * 0.46, 18, 0.05), true); g.clip();
    g.fillStyle = '#f9dca0'; g.fillRect(0, 0, w, h); q.fill(circle(w * 0.72, h * 0.42, h * 0.2, 20), '#ee7d4b'); for (let i = 0; i < 9; i++) { const a = -0.1 - i * 0.37; q.ink([[w * 0.72 + Math.cos(a) * h * 0.25, h * 0.42 + Math.sin(a) * h * 0.25], [w * 0.72 + Math.cos(a) * h * 0.36, h * 0.42 + Math.sin(a) * h * 0.36]], 8, '#ee7d4b', false, 0.9); }
    for (const [y, c] of [[0.55, '#5fb0c9'], [0.68, '#3f8fb5'], [0.82, '#2f6f9c']]) { const p = [[-20, h * 1.1]]; for (let x = -20; x <= w + 30; x += 26) p.push([x, h * y + Math.sin(x * 0.045 + y * 20) * h * 0.045]); p.push([w + 20, h * 1.1]); q.fill(p, c, 1, true); q.ink(p.slice(1, -1), 6, '#fdf6e2', false, 0.9); }
    q.ink([[w * 0.2, h * 0.75], [w * 0.22, h * 0.5], [w * 0.27, h * 0.28]], 14, '#8a5b36', false, 1); for (let i = 0; i < 6; i++) { const a = -2.9 + i * 0.52; q.shape([[w * 0.27, h * 0.27], [w * 0.27 + Math.cos(a) * h * 0.22, h * 0.24 + Math.sin(a) * h * 0.16], [w * 0.27 + Math.cos(a) * h * 0.38, h * 0.34 + Math.sin(a) * h * 0.18]], '#4f9a68', 4); } g.restore(); q.wear(170, 8);
  } },
  muralFlamingo: { s: [2.4, 3], k: 92, paint(q) {
    const { w, h } = q; q.fill(q.blob(w / 2, h / 2, w * 0.44, h * 0.44, 14, 0.08), '#8fd0c0', 0.85); q.ink([[w * 0.5, h * 0.6], [w * 0.49, h * 0.78], [w * 0.52, h * 0.94]], 8, '#c9586c'); q.ink([[w * 0.58, h * 0.6], [w * 0.66, h * 0.72], [w * 0.5, h * 0.76]], 8, '#c9586c');
    q.shape([[w * 0.34, h * 0.5], [w * 0.52, h * 0.4], [w * 0.78, h * 0.46], [w * 0.9, h * 0.58], [w * 0.62, h * 0.66], [w * 0.4, h * 0.62]], '#f08aa0', 7); q.ink([[w * 0.4, h * 0.52], [w * 0.22, h * 0.42], [w * 0.36, h * 0.3], [w * 0.3, h * 0.17], [w * 0.43, h * 0.14]], 24, INK, false, 1); q.ink([[w * 0.4, h * 0.52], [w * 0.22, h * 0.42], [w * 0.36, h * 0.3], [w * 0.3, h * 0.17], [w * 0.43, h * 0.14]], 15, '#f08aa0', false, 1); q.shape(q.blob(w * 0.42, h * 0.15, w * 0.085, h * 0.05, 12, 0.03), '#f08aa0', 6); q.shape([[w * 0.47, h * 0.125], [w * 0.57, h * 0.15], [w * 0.6, h * 0.21], [w * 0.56, h * 0.245], [w * 0.53, h * 0.2], [w * 0.47, h * 0.18]], '#fff4d8', 5); q.fill([[w * 0.6, h * 0.2], [w * 0.565, h * 0.25], [w * 0.54, h * 0.205]], INK); q.fill(circle(w * 0.425, h * 0.14, 5, 8), INK); q.fill(circle(w * 0.42, h * 0.136, 1.8, 6), '#ffffff'); q.ink([[w * 0.5, h * 0.52], [w * 0.66, h * 0.55], [w * 0.8, h * 0.54]], 5, '#c9586c', false, 0.8); q.wear(110, 7);
  } },
  muralPlanet: { s: [3.2, 2.4], k: 95, paint(q) {
    const { w, h } = q; q.shape([[10, 10], [w - 10, 12], [w - 12, h - 10], [12, h - 12]], '#39407e', 6, true); for (let i = 0; i < 22; i++) q.fill(burst(q.r(0.08, 0.92) * w, q.r(0.1, 0.9) * h, 1.5, q.r(3, 7), 4), '#ffe9a8', 0.9, true);
    q.shape(circle(w * 0.45, h * 0.52, h * 0.25, 20), '#ee9a5b', 6); q.ink([[w * 0.3, h * 0.45], [w * 0.45, h * 0.48], [w * 0.6, h * 0.43]], 8, '#c9603f', false, 0.7); q.ink([[w * 0.32, h * 0.6], [w * 0.47, h * 0.63], [w * 0.58, h * 0.58]], 7, '#c9603f', false, 0.6); q.ink([[w * 0.12, h * 0.68], [w * 0.4, h * 0.62], [w * 0.8, h * 0.34]], 11, '#f0cf86', false, 1); q.shape(circle(w * 0.82, h * 0.66, h * 0.07, 12), '#8fc7e8', 5); q.text('KEŞFET!', w * 0.7, h * 0.86, h * 0.13, '#fff4d8');
  } },
  ivy: { s: [2.8, 2.4], k: 95, paint: ivy(['#5f9a4c', '#79ad55', '#4a8046', '#93bd62']) },
  ivyBloom: { s: [2.8, 2.4], k: 95, paint: ivy(['#5f9a4c', '#79ad55', '#4a8046'], ['#f08ab0', '#f7c0d4', '#fff0dc']) },
  ivyFall: { s: [2.8, 2.4], k: 95, paint: ivy(['#d9703b', '#e09a45', '#b5452f', '#a88a3e']) },
  matRed: mat('red'),
  matBlue: mat('blue'),
  clothRed: flagCloth('red'),
  clothBlue: flagCloth('blue'),
  die1: die(1), die2: die(2), die3: die(3), die4: die(4), die5: die(5), die6: die(6),
  icicles: { s: [3, 0.95], k: 105, paint(q) {
    const { w, h } = q; for (let i = 0; i < 22; i++) { const x = w * (0.03 + i * 0.044); const l = h * q.r(0.35, 0.95) * (i % 3 ? 0.7 : 1); const b = w * q.r(0.017, 0.028); const p = [[x - b, 10], [x + b, 10], [x + b * 0.35, l * 0.6], [x, l], [x - b * 0.5, l * 0.55]]; q.shape(p, '#c6e6fa', 2.6, false, '#5f86b4'); q.ink([[x - b * 0.3, 14], [x - b * 0.15, l * 0.55]], 3, '#ffffff', false, 0.95); }
    q.shape([[0, 0], [w, 0], [w, 14], [w * 0.8, 22], [w * 0.6, 13], [w * 0.4, 23], [w * 0.2, 13], [0, 20]], '#fbfdff', 3, false, '#7f9cc4');
  } },
  drips: { s: [1.5, 2.2], k: 90, paint(q) { for (let i = 0; i < 9; i++) { const x = q.w * (0.08 + i * 0.105) + q.r(-6, 6); q.ink([[x, 0], [x + q.r(-3, 3), q.h * q.r(0.3, 0.55)], [x + q.r(-5, 5), q.h * q.r(0.6, 0.98)]], q.r(5, 13), '#4a3540', false, 0.2); } } },
  rust: { s: [1.6, 1.9], k: 90, paint(q) { for (let i = 0; i < 9; i++) { const x = q.w * (0.1 + i * 0.1); q.ink([[x, 6], [x + q.r(-3, 3), q.h * q.r(0.3, 0.9)]], q.r(5, 14), '#a3562c', false, 0.32); } q.fill(q.blob(q.w / 2, 16, q.w * 0.44, 15, 14, 0.3), '#8f4a28', 0.5); } },
  ...Object.fromEntries([0, 1, 2].map((v) => [`brickPatch${v}`, { s: [[2.2, 1.5], [1.3, 1.7], [1.7, 0.9]][v], k: 105, paint(q) {
    // Dökülmüş sıva: altından tuğlalar görünür, kenarında kalın sıva dudağı
    const { w, h, g } = q;
    const n = 15;
    const p = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283; const k = (i % 2 ? 1 : 0.84) * q.r(0.86, 1.04); return [w / 2 + Math.cos(a) * w * 0.45 * k, h / 2 + Math.sin(a) * h * 0.44 * k]; });
    q.fill(p.map(([x, y]) => [w / 2 + (x - w / 2) * 1.07, h / 2 + (y - h / 2) * 1.09]), '#fffaf0', 0.5, true);
    q.fill(p, '#8a6a60', 1, true);
    g.save(); q.poly(p); g.clip();
    const bw = 34, bh = 17;
    for (let r = -1; r * bh < h + bh; r++) for (let k = -1; k * bw < w + bw; k++) { const x = k * bw + (r % 2 ? bw / 2 : 0); const y = r * bh; q.fill([[x + 2, y + 2], [x + bw - 2, y + 2.5], [x + bw - 2, y + bh - 2], [x + 2.5, y + bh - 2]], q.pick(['#c0705a', '#b5604c', '#cc8066', '#a85846']), 1, true); q.ink([[x + 4, y + 4], [x + bw - 5, y + 4]], 2.4, '#ffd9bd', false, 0.4); }
    q.ink(p.map(([x, y]) => [x - 3, y + 7]), 17, '#3b2430', true, 0.3); // sıvanın gölgesi
    g.restore();
    q.ink([...p, p[0]].flatMap((c, i, l) => { const e = l[(i + 1) % l.length]; return [c, [(c[0] + e[0]) / 2, (c[1] + e[1]) / 2]]; }), 5.5, INK, false, 0.85);
    for (let i = 0; i < 3; i++) { const c = p[Math.floor(q.rnd() * n)]; const dx = Math.sign(c[0] - w / 2); q.ink([c, [c[0] + dx * q.r(5, 11), c[1] + q.r(-9, 9)], [c[0] + dx * q.r(12, 20), c[1] + q.r(-15, 15)]], 3, INK, false, 0.6); }
  } }])),
  vent: { s: [1, 0.75], k: 150, paint(q) { const { w, h } = q; q.shape([[7, 7], [w - 7, 7], [w - 7, h - 7], [7, h - 7]], '#a9aab8', 6, true); q.fill([[20, 20], [w - 20, 20], [w - 20, h - 20], [20, h - 20]], '#4a4658', 1, true); for (let i = 0; i < 5; i++) q.ink([[20, 28 + i * (h - 52) / 4], [w - 20, 27 + i * (h - 52) / 4]], 8, '#c9cad6', false, 1); for (const [x, y] of [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]]) q.fill(circle(x, y, 3.4, 7), INK); } },
  panel: { s: [1.7, 1.2], k: 130, paint(q) {
    const { w, h } = q; q.shape([[7, 7], [w - 7, 7], [w - 7, h - 7], [7, h - 7]], '#5b6290', 6, true); q.shape([[w * 0.09, h * 0.14], [w * 0.55, h * 0.14], [w * 0.55, h * 0.6], [w * 0.09, h * 0.6]], '#2c4a5e', 5, true); q.ink([[w * 0.12, h * 0.46], [w * 0.22, h * 0.44], [w * 0.27, h * 0.24], [w * 0.33, h * 0.5], [w * 0.4, h * 0.38], [w * 0.52, h * 0.38]], 4, '#7fe8c8', false, 1);
    for (let i = 0; i < 9; i++) q.shape(circle(w * (0.65 + (i % 3) * 0.11), h * (0.22 + Math.floor(i / 3) * 0.17), h * 0.05, 10), q.pick(['#e8604c', '#efbb45', '#7fc98a', '#dfe3f0']), 3); for (let i = 0; i < 4; i++) { q.ink([[w * (0.14 + i * 0.12), h * 0.7], [w * (0.14 + i * 0.12), h * 0.88]], 5, '#2b2f52', false, 1); q.shape([[w * (0.11 + i * 0.12), h * (0.74 + (i % 2) * 0.05)], [w * (0.17 + i * 0.12), h * (0.74 + (i % 2) * 0.05)], [w * (0.17 + i * 0.12), h * (0.8 + (i % 2) * 0.05)], [w * (0.11 + i * 0.12), h * (0.8 + (i % 2) * 0.05)]], '#dfe3f0', 2.5, true); } q.shape([[w * 0.64, h * 0.72], [w * 0.92, h * 0.72], [w * 0.92, h * 0.86], [w * 0.64, h * 0.86]], '#e8a04c', 4, true);
  } },
  tally: { s: [1.4, 0.8], k: 110, paint(q) { const { w, h } = q; for (let k = 0; k < 3; k++) { const x = w * (0.08 + k * 0.32); for (let i = 0; i < 4; i++) chalk(q, [[x + i * 9, h * 0.2 + q.r(-3, 3)], [x + i * 9 + q.r(-2, 2), h * 0.78]], '#f4ecd6', 5); if (k < 2) chalk(q, [[x - 6, h * 0.66], [x + 34, h * 0.32]], '#f4ecd6', 5); } } },
  drawing: { s: [2.4, 1.8], k: 100, paint(q) {
    const { w, h } = q; q.shape([[8, 12], [w - 10, 6], [w - 6, h - 12], [12, h - 6]], '#fbf5e4', 5, true); const c = [['#d9583b', 0.24], ['#4a72b8', 0.46], ['#5f9a4c', 0.66], ['#8a5bc0', 0.84]];
    c.forEach(([col, x], i) => { const s = i > 1 ? 0.75 : 1; const y = h * 0.8; chalk(q, circle(w * x, y - h * 0.42 * s, h * 0.085 * s, 12), col, 5, true); chalk(q, [[w * x, y - h * 0.33 * s], [w * x, y - h * 0.14 * s]], col, 5); chalk(q, [[w * x - 11, y], [w * x, y - h * 0.14 * s], [w * x + 11, y]], col, 5); chalk(q, [[w * x - 15, y - h * 0.24 * s], [w * x + 15, y - h * 0.25 * s]], col, 5); }); chalk(q, circle(w * 0.86, h * 0.2, h * 0.08, 10), '#f2b83a', 6, true); chalk(q, [[w * 0.05, h * 0.84], [w * 0.95, h * 0.82]], '#5f9a4c', 7); for (const [x, y] of [[0.05, 0.08], [0.93, 0.05]]) q.fill([[w * x - 14, h * y - 4], [w * x + 16, h * y - 8], [w * x + 17, h * y + 8], [w * x - 12, h * y + 12]], '#f0dfa0', 0.85, true);
  } },
  bannerRed: banner('#b8473b', '#7c2a2a', (q, x, y, r) => { q.shape([[x - r, y - r * 0.9], [x + r, y - r * 0.9], [x + r * 0.9, y + r * 0.3], [x, y + r * 1.2], [x - r * 0.9, y + r * 0.3]], '#f0cf86', 5); q.ink([[x, y - r * 0.8], [x, y + r]], 7, '#b8473b', false, 1); q.ink([[x - r * 0.85, y - r * 0.1], [x + r * 0.85, y - r * 0.1]], 7, '#b8473b', false, 1); }),
  bannerBlue: banner('#3f6f9f', '#264a70', (q, x, y, r) => { q.shape(circle(x, y, r * 0.95, 18), '#f0cf86', 5); q.shape(circle(x, y, r * 0.6, 16), '#3f6f9f', 4); q.shape(circle(x, y, r * 0.26, 12), '#f0cf86', 3); }),
  bannerGold: banner('#d9a441', '#9a6a26', (q, x, y, r) => { q.ink([[x, y + r * 1.3], [x, y - r * 0.5]], 9, '#6d4a30', false, 1); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) leaf(q, x + s * r * 0.45, y - r * 0.5 + i * r * 0.42, s > 0 ? -0.5 : 3.64, r * 0.42, '#5f8f55'); }),
  stencil: { s: [1.6, 1.1], k: 100, paint(q) { q.text(q.pick(['07', '13', '42', '99']), q.w / 2, q.h * 0.54, q.h * 0.86, '#f4ecd6', { lw: 0 }); q.wear(120, 6); } },
  neonNoodle: { s: [2.6, 1.3], k: 105, glow: true, paint(q) { const { w, h } = q; q.shape([[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8]], '#2a2050', 6, true); const l = (p, c, b = 8) => { q.ink(p, b * 2.2, c, false, 0.3); q.ink(p, b, c, false, 1); q.ink(p, b * 0.35, '#ffffff', false, 0.9); }; l([[w * 0.1, h * 0.5], [w * 0.16, h * 0.8], [w * 0.34, h * 0.8], [w * 0.4, h * 0.5], [w * 0.1, h * 0.5]], '#ff7db8'); for (let i = 0; i < 3; i++) l([[w * (0.17 + i * 0.08), h * 0.4], [w * (0.19 + i * 0.08), h * 0.3], [w * (0.16 + i * 0.08), h * 0.2]], '#ffd166', 5); q.text('NOODLE', w * 0.69, h * 0.53, h * 0.42, '#7ff0dc', { line: '#1d8f86', lw: 0.12, max: w * 0.5 }); } },
  neonArcade: { s: [2.4, 1.3], k: 105, glow: true, paint(q) { const { w, h } = q; q.shape([[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8]], '#33205c', 6, true); q.ink([[20, 20], [w - 20, 20], [w - 20, h - 20], [20, h - 20], [20, 20]], 7, '#ffd166', false, 1); q.text('ARCADE', w / 2, h * 0.42, h * 0.42, '#ff9fd8', { line: '#a8327c', lw: 0.12 }); for (let i = 0; i < 5; i++) q.fill(circle(w * (0.26 + i * 0.12), h * 0.74, 6, 9), i < 2 ? '#7ff0dc' : '#ffd166'); q.fill([[w * 0.14, h * 0.64], [w * 0.21, h * 0.74], [w * 0.14, h * 0.84]], '#7ff0dc', 1, true); } },
  // ---------------- Yeri belli resimler (Dressing.js FIXED) ----------------
  ...Object.fromEntries([['A', '#fff4d8', '#d9433f'], ['B', '#fff4d8', '#2f6fae'], ['C', '#fff4d8', '#3f8f4f'], ['7', '#fff4d8', '#8a4fa8']].map(([ch, paper, ink], i) => [`toy${i}`, { s: [1.6, 1.6], k: 120, paint(q) { const { w, h } = q; const m = w * 0.05; q.shape([[m, m], [w - m, m], [w - m, h - m], [m, h - m]], paper, 6, true); q.ink([[m * 2.6, m * 2.6], [w - m * 2.6, m * 2.6], [w - m * 2.6, h - m * 2.6], [m * 2.6, h - m * 2.6], [m * 2.6, m * 2.6]], 5, ink, false, 0.9); q.text(ch, w / 2, h * 0.53, h * 0.66, ink, { lw: 0.08 }); q.wear(46, 5); } }])),
  toyStar: { s: [1.6, 1.6], k: 120, paint(q) { const c = q.w / 2; q.shape(circle(c, c, c * 0.88, 26), '#fff4d8', 6); q.ink(circle(c, c, c * 0.76, 26), 5, '#e08a2c', true, 0.9); q.shape(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 6.283 - 1.571; const r = c * (i % 2 ? 0.28 : 0.62); return [c + Math.cos(a) * r, c + Math.sin(a) * r]; }), '#f2b233', 6, true); q.wear(40, 5); } },
  toyCat: { s: [1.6, 1.6], k: 120, paint(q) { const c = q.w / 2; q.shape(circle(c, c, c * 0.88, 26), '#fff4d8', 6); q.ink(circle(c, c, c * 0.76, 26), 5, '#3f8f4f', true, 0.9); q.shape([[c * 0.52, c * 0.98], [c * 0.5, c * 0.45], [c * 0.8, c * 0.66], [c * 1.2, c * 0.66], [c * 1.5, c * 0.45], [c * 1.48, c * 0.98], [c * 1.3, c * 1.38], [c, c * 1.48], [c * 0.7, c * 1.38]], '#e9924c', 6, true); eye(q, c * 0.78, c * 0.98, c * 0.1); eye(q, c * 1.22, c * 0.98, c * 0.1); q.fill(circle(c, c * 1.17, c * 0.05, 8), INK); q.ink([[c * 0.86, c * 1.27], [c * 0.93, c * 1.31], [c, c * 1.23], [c * 1.07, c * 1.31], [c * 1.14, c * 1.27]], 5); for (const s of [-1, 1]) for (const v of [0, 0.1]) q.ink([[c + s * c * 0.28, c * (1.16 + v)], [c + s * c * 0.66, c * (1.1 + v * 1.6)]], 3); } },
  // Ofisteki TV: platform oyunu ekranı
  tvGame: { s: [3.12, 1.72], k: 170, glow: 1.5, paint(q) {
    const { w, h, g } = q;
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#6db8ea'); sky.addColorStop(1, '#cfeef2'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    q.shape(circle(w * 0.86, h * 0.2, h * 0.1, 18), '#ffd968', 5);
    for (const [x, y, s] of [[0.16, 0.2, 1], [0.5, 0.13, 0.75], [0.68, 0.3, 0.6]]) q.shape(q.blob(w * x, h * y, h * 0.17 * s, h * 0.075 * s, 11, 0.16), '#ffffff', 4);
    for (const [x, r, c] of [[0.12, 0.3, '#8fcf86'], [0.42, 0.24, '#7cc277'], [0.8, 0.34, '#8fcf86']]) q.shape(circle(w * x, h * 0.86, h * r, 24), c, 5);
    q.shape([[-10, h * 0.8], [w * 0.55, h * 0.8], [w * 0.55, h + 10], [-10, h + 10]], '#c98a4e', 6, true); q.shape([[w * 0.69, h * 0.8], [w + 10, h * 0.8], [w + 10, h + 10], [w * 0.69, h + 10]], '#c98a4e', 6, true);
    for (const [a, b] of [[-10, 0.55 * w], [0.69 * w, w + 10]]) { q.shape([[a, h * 0.775], [b, h * 0.775], [b, h * 0.85], [a, h * 0.85]], '#5fb558', 5, true); }
    for (const [x, y, n] of [[0.3, 0.5, 3], [0.6, 0.42, 2]]) for (let i = 0; i < n; i++) q.shape([[w * x + i * h * 0.12, h * y], [w * x + (i + 1) * h * 0.12, h * y], [w * x + (i + 1) * h * 0.12, h * (y + 0.12)], [w * x + i * h * 0.12, h * (y + 0.12)]], i === 1 ? '#ffd968' : '#d98a4c', 4.5, true);
    q.text('?', w * 0.3 + h * 0.18, h * 0.565, h * 0.1, '#8a4f1c', { lw: 0 });
    for (let i = 0; i < 4; i++) q.shape(circle(w * (0.52 + i * 0.045), h * (0.64 - Math.sin((i + 0.5) * 0.8) * 0.09), h * 0.032, 12, h * 0.042), '#ffd23f', 3.5);
    const x = w * 0.42, y = h * 0.6; // zıplayan kahraman
    q.ink([[x - 8, y + 26], [x - 24, y + 40]], 11, INK); q.ink([[x + 10, y + 26], [x + 30, y + 30]], 11, INK); q.ink([[x + 16, y + 2], [x + 38, y - 20]], 10, INK); q.ink([[x - 16, y + 4], [x - 34, y + 14]], 10, INK);
    q.shape(q.blob(x, y + 10, 22, 22, 12, 0.04), '#e0474c', 5); q.shape(q.blob(x + 2, y - 22, 21, 19, 12, 0.04), '#ffd9b3', 5); q.shape([[x - 22, y - 26], [x - 14, y - 46], [x + 12, y - 46], [x + 24, y - 30], [x + 34, y - 26]], '#2f6fae', 5, true); q.fill(circle(x + 9, y - 20, 3.6, 8), INK); q.ink([[x + 4, y - 11], [x + 11, y - 9], [x + 17, y - 13]], 3.5);
    q.shape(q.blob(w * 0.82, h * 0.71, h * 0.085, h * 0.075, 12, 0.05), '#8a4fa8', 5); eye(q, w * 0.805, h * 0.69, h * 0.026, [-0.3, 0.1]); eye(q, w * 0.84, h * 0.69, h * 0.026, [-0.3, 0.1]);
    for (let i = 0; i < 3; i++) q.shape([[w * (0.035 + i * 0.045), h * 0.075], [w * (0.045 + i * 0.045), h * 0.05], [w * (0.055 + i * 0.045), h * 0.07], [w * (0.065 + i * 0.045), h * 0.05], [w * (0.075 + i * 0.045), h * 0.075], [w * (0.055 + i * 0.045), h * 0.125]], '#e0474c', 3);
    q.text('12500', w * 0.6, h * 0.085, h * 0.1, '#ffffff', { lw: 0.16 });
  } },
  // Ofis: monitörlerde açık kalan işler, duvarda tablolar
  mon0: { s: [0.52, 0.28], k: 300, glow: 1.35, paint(q) { const { w, h, g } = q; g.fillStyle = '#e8f3f7'; g.fillRect(0, 0, w, h); q.fill([[0, 0], [w, 0], [w, h * 0.15], [0, h * 0.15]], '#5fa0c9', 1, true); for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) q.fill([[w * (0.05 + x * 0.152), h * (0.23 + y * 0.145)], [w * (0.18 + x * 0.152), h * (0.23 + y * 0.145)], [w * (0.18 + x * 0.152), h * (0.33 + y * 0.145)], [w * (0.05 + x * 0.152), h * (0.33 + y * 0.145)]], (x * 3 + y * 7) % 5 === 0 ? '#8fcf86' : (x + y * 2) % 7 === 0 ? '#f0a08c' : '#c4d9e4', 1, true); } },
  mon1: { s: [0.52, 0.28], k: 300, glow: 1.35, paint(q) { const { w, h, g } = q; g.fillStyle = '#2b2740'; g.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { let x = w * (0.06 + [0, 1, 2, 2, 1, 2, 1, 0][i] * 0.06); for (let k = 0; k < 3; k++) { const l = q.r(0.06, 0.2) * w; q.ink([[x, h * (0.12 + i * 0.108)], [x + l, h * (0.12 + i * 0.108)]], 6, q.pick(['#7ff0dc', '#ff9fd8', '#ffd166', '#c9c4f0']), false, 1); x += l + 9; } } } },
  mon2: { s: [0.52, 0.28], k: 300, glow: 1.35, paint(q) { const { w, h, g } = q; g.fillStyle = '#8fcbe8'; g.fillRect(0, 0, w, h); q.shape(circle(w * 0.22, h * 1.15, h * 0.5, 18), '#7cc277', 3); q.shape(circle(w * 0.75, h * 1.2, h * 0.62, 18), '#8fd08a', 3); q.shape(q.blob(w * 0.5, h * 0.5, h * 0.2, h * 0.17, 12, 0.03), '#ffd23f', 3.5); q.shape(circle(w * 0.55, h * 0.31, h * 0.12, 12), '#ffd23f', 3.5); q.fill([[w * 0.6, h * 0.29], [w * 0.665, h * 0.33], [w * 0.6, h * 0.37]], '#ee7a2c', 1, true); q.fill(circle(w * 0.565, h * 0.28, 3, 7), INK); for (let i = 0; i < 4; i++) q.shape([[w * 0.03, h * (0.08 + i * 0.2)], [w * 0.1, h * (0.08 + i * 0.2)], [w * 0.1, h * (0.2 + i * 0.2)], [w * 0.03, h * (0.2 + i * 0.2)]], ['#fff4d8', '#f0a08c', '#ffd166', '#c4d9e4'][i], 2, true); } },
  mon3: { s: [0.52, 0.28], k: 300, glow: 1.35, paint(q) { const { w, h, g } = q; g.fillStyle = '#fdf6e4'; g.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) { const v = [0.3, 0.45, 0.38, 0.6, 0.52, 0.72][i]; q.shape([[w * (0.08 + i * 0.09), h * 0.88], [w * (0.14 + i * 0.09), h * 0.88], [w * (0.14 + i * 0.09), h * (0.88 - v)], [w * (0.08 + i * 0.09), h * (0.88 - v)]], ['#5fa0c9', '#f2b84b', '#ef8a6a'][i % 3], 2.5, true); } const c = [w * 0.81, h * 0.52]; const r = h * 0.27; q.shape(circle(...c, r, 20), '#8fcf86', 3); q.fill([c, ...Array.from({ length: 7 }, (_, i) => [c[0] + Math.cos(-1.57 + i * 0.35) * r, c[1] + Math.sin(-1.57 + i * 0.35) * r])], '#e0503f', 1, true); } },
  artDuck: { s: [1.7, 1.15], k: 130, paint(q) { const { w, h, g } = q; const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#7f9a86'); s.addColorStop(1, '#c9b27a'); g.fillStyle = s; g.fillRect(0, 0, w, h); q.fill([[0, h * 0.55], [w * 0.2, h * 0.42], [w * 0.36, h * 0.56], [w * 0.62, h * 0.46], [w * 0.82, h * 0.58], [w, h * 0.48], [w, h], [0, h]], '#6d7f55', 0.8); q.ink([[w * 0.8, h], [w * 0.72, h * 0.75], [w * 0.88, h * 0.62], [w * 0.82, h * 0.5]], 9, '#d9c48f', false, 0.9); q.shape([[w * 0.24, h * 1.05], [w * 0.3, h * 0.76], [w * 0.42, h * 0.66], [w * 0.6, h * 0.66], [w * 0.7, h * 0.78], [w * 0.75, h * 1.05]], '#4f3a34', 5); q.shape(q.blob(w * 0.5, h * 0.4, h * 0.2, h * 0.23, 16, 0.02), '#ffd23f', 5); q.ink([[w * 0.38, h * 0.62], [w * 0.36, h * 0.35], [w * 0.42, h * 0.16], [w * 0.52, h * 0.13], [w * 0.61, h * 0.2], [w * 0.64, h * 0.4], [w * 0.62, h * 0.62]], 17, '#4f3a34', false, 1); eye(q, w * 0.46, h * 0.36, h * 0.036); eye(q, w * 0.55, h * 0.36, h * 0.036); q.shape([[w * 0.44, h * 0.47], [w * 0.51, h * 0.45], [w * 0.58, h * 0.47], [w * 0.51, h * 0.53]], '#ee7a2c', 4); } },
  artNight: { s: [1.6, 1.1], k: 130, paint(q) { const { w, h, g } = q; g.fillStyle = '#2f5596'; g.fillRect(0, 0, w, h); for (let i = 0; i < 80; i++) { const x = q.r(0, w); const y = q.r(0, h * 0.72); const a = Math.sin(x * 0.03) * 0.8 + y * 0.01; q.ink([[x, y], [x + Math.cos(a) * 14, y + Math.sin(a) * 9], [x + Math.cos(a) * 30, y + Math.sin(a) * 20]], q.r(3, 7), q.pick(['#5f8fd0', '#8fb8e8', '#24437c', '#c9dff2']), false, 0.8); } for (const [x, y, r] of [[0.8, 0.2, 0.13], [0.2, 0.18, 0.07], [0.45, 0.13, 0.06], [0.58, 0.4, 0.08], [0.3, 0.43, 0.055]]) for (let k = 3; k > 0; k--) q.ink(circle(w * x, h * y, h * r * k * 0.42, 14), 5, k === 1 ? '#fff3b8' : '#ffd166', true, 0.9); q.fill([[0, h * 0.78], [w * 0.3, h * 0.68], [w * 0.62, h * 0.78], [w, h * 0.66], [w, h * 1.1], [0, h * 1.1]], '#27405c', 1); q.shape([[w * 0.1, h * 1.02], [w * 0.13, h * 0.5], [w * 0.17, h * 0.22], [w * 0.215, h * 0.52], [w * 0.26, h * 1.02]], '#24382f', 4); for (let i = 0; i < 5; i++) q.shape([[w * (0.4 + i * 0.115), h * 0.94], [w * (0.4 + i * 0.115), h * 0.82], [w * (0.44 + i * 0.115), h * 0.76], [w * (0.48 + i * 0.115), h * 0.82], [w * (0.48 + i * 0.115), h * 0.94]], i % 2 ? '#d9a05c' : '#8fa8c9', 3, true); } },
  artCat: { s: [1.3, 1.1], k: 130, paint(q) { const { w, h, g } = q; g.fillStyle = '#e8b0a0'; g.fillRect(0, 0, w, h); q.fill(circle(w * 0.5, h * 0.52, h * 0.44, 26), '#f7e2c0', 0.9); q.shape([[w * 0.22, h * 1.05], [w * 0.28, h * 0.8], [w * 0.72, h * 0.8], [w * 0.78, h * 1.05]], '#3f5f8a', 5); q.shape([[w * 0.3, h * 0.55], [w * 0.29, h * 0.18], [w * 0.43, h * 0.31], [w * 0.57, h * 0.31], [w * 0.71, h * 0.18], [w * 0.7, h * 0.55], [w * 0.62, h * 0.74], [w * 0.5, h * 0.79], [w * 0.38, h * 0.74]], '#6f6878', 5, true); eye(q, w * 0.42, h * 0.5, h * 0.055); eye(q, w * 0.585, h * 0.5, h * 0.055); q.ink(circle(w * 0.585, h * 0.5, h * 0.095, 16), 4, '#d9a441', true, 1); q.ink([[w * 0.655, h * 0.55], [w * 0.69, h * 0.7], [w * 0.68, h * 0.86]], 3, '#d9a441', false, 1); q.fill([[w * 0.48, h * 0.6], [w * 0.53, h * 0.6], [w * 0.505, h * 0.635]], '#f0a08c', 1, true); q.ink([[w * 0.44, h * 0.665], [w * 0.475, h * 0.69], [w * 0.505, h * 0.645], [w * 0.535, h * 0.69], [w * 0.57, h * 0.665]], 4); q.shape([[w * 0.42, h * 0.83], [w * 0.5, h * 0.86], [w * 0.58, h * 0.83], [w * 0.58, h * 0.93], [w * 0.5, h * 0.89], [w * 0.42, h * 0.93]], '#e0503f', 4, true); } },
  artSea: { s: [2.8, 0.85], k: 110, paint(q) { const { w, h, g } = q; const s = g.createLinearGradient(0, 0, 0, h * 0.6); s.addColorStop(0, '#f7b87a'); s.addColorStop(1, '#fde8b8'); g.fillStyle = s; g.fillRect(0, 0, w, h); q.shape(circle(w * 0.72, h * 0.46, h * 0.2, 18), '#fff3c4', 0); for (const [y, c] of [[0.52, '#5fa8b8'], [0.68, '#3f8aa5'], [0.85, '#2f6c8c']]) { const p = [[-10, h * 1.1]]; for (let x = -10; x <= w + 20; x += 18) p.push([x, h * y + Math.sin(x * 0.07 + y * 30) * h * 0.03]); p.push([w + 10, h * 1.1]); q.fill(p, c, 1, true); q.ink(p.slice(1, -1), 3.5, '#eaf7f2', false, 0.7); } for (const [x, k, c] of [[0.24, 1, '#e0503f'], [0.5, 0.62, '#fff4d8'], [0.86, 0.5, '#f2b84b']]) { const X = w * x; const Y = h * 0.63; q.shape([[X - 34 * k, Y], [X + 38 * k, Y], [X + 26 * k, Y + 14 * k], [X - 24 * k, Y + 14 * k]], '#7a4b32', 3.5, true); q.shape([[X, Y - 4], [X, Y - 52 * k], [X + 34 * k, Y - 5]], c, 3.5, true); q.shape([[X - 5 * k, Y - 5], [X - 5 * k, Y - 40 * k], [X - 26 * k, Y - 5]], '#fff8e6', 3.5, true); } } },
  // Acil çıkış levhası: koşan adam, kapı, ok (yazısız: her dilde anlaşılır)
  exitSign: { s: [1, 0.3], k: 300, glow: 1.5, paint(q) {
    const { w, h, g } = q;
    g.fillStyle = '#2fa65a'; g.fillRect(0, 0, w, h);
    const P = '#f4fff2';
    q.ink([[w * 0.03, h * 0.09], [w * 0.97, h * 0.09], [w * 0.97, h * 0.91], [w * 0.03, h * 0.91], [w * 0.03, h * 0.09]], 5, P);
    q.fill([[w * 0.42, h * 0.2], [w * 0.55, h * 0.2], [w * 0.55, h * 0.82], [w * 0.42, h * 0.82]], P, 1, true); // kapı
    const x = w * 0.33; // koşan adam
    q.fill(circle(x + 10, h * 0.27, h * 0.085, 12), P);
    q.ink([[x + 4, h * 0.4], [x - 4, h * 0.6]], 15, P); q.ink([[x - 4, h * 0.6], [x + 14, h * 0.7], [x + 8, h * 0.83]], 9, P); q.ink([[x - 5, h * 0.6], [x - 14, h * 0.74], [x - 32, h * 0.76]], 9, P);
    q.ink([[x + 4, h * 0.4], [x + 20, h * 0.5], [x + 32, h * 0.43]], 7, P); q.ink([[x + 2, h * 0.41], [x - 16, h * 0.43], [x - 24, h * 0.56]], 7, P);
    q.ink([[w * 0.66, h * 0.5], [w * 0.86, h * 0.5]], 11, P); q.ink([[w * 0.79, h * 0.3], [w * 0.88, h * 0.5], [w * 0.79, h * 0.7]], 11, P); // ok
  } },
  // İstasyon ekranları
  scrOrbit: { s: [5, 2.4], k: 84, glow: 1.6, paint(q) { const { w, h, g } = q; g.fillStyle = '#143a4a'; g.fillRect(0, 0, w, h); for (let i = 1; i < 10; i++) q.ink([[(w * i) / 10, 0], [(w * i) / 10, h]], 1.6, '#2f7f8c', false, 0.45); for (let i = 1; i < 5; i++) q.ink([[0, (h * i) / 5], [w, (h * i) / 5]], 1.6, '#2f7f8c', false, 0.45); q.shape(circle(w * 0.36, h * 0.52, h * 0.2, 22), '#4fb0c9', 5); q.shape(q.blob(w * 0.33, h * 0.47, h * 0.09, h * 0.06, 10, 0.25), '#7fd08a', 3); q.shape(q.blob(w * 0.41, h * 0.6, h * 0.06, h * 0.05, 9, 0.25), '#7fd08a', 3); for (const [r, c] of [[0.3, '#ffd166'], [0.42, '#7ff0dc']]) q.ink(circle(w * 0.36, h * 0.52, h * r * 1.5, 34, h * r * 0.75), 4, c, true, 0.9); q.shape(circle(w * 0.36 + h * 0.44, h * 0.47, 10, 10), '#ffd166', 3); q.shape([[w * 0.2, h * 0.24], [w * 0.24, h * 0.17], [w * 0.28, h * 0.24], [w * 0.24, h * 0.3]], '#ff8f6b', 3.5, true); q.text('ALTAY-7', w * 0.8, h * 0.18, h * 0.13, '#d6fbff', { lw: 0 }); for (let i = 0; i < 5; i++) { q.fill([[w * 0.68, h * (0.34 + i * 0.11)], [w * (0.72 + q.rnd() * 0.2), h * (0.34 + i * 0.11)], [w * (0.72 + q.rnd() * 0.2), h * (0.395 + i * 0.11)], [w * 0.68, h * (0.395 + i * 0.11)]], i % 2 ? '#7ff0dc' : '#ffd166', 0.9, true); } q.ink([[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8], [8, 8]], 6, '#7ff0dc', false, 0.8); } },
  scrWave: { s: [5, 2.4], k: 84, glow: 1.6, paint(q) { const { w, h, g } = q; g.fillStyle = '#2b2350'; g.fillRect(0, 0, w, h); for (let i = 1; i < 6; i++) q.ink([[w * 0.05, (h * i) / 6], [w * 0.95, (h * i) / 6]], 1.6, '#7a68c4', false, 0.5); const p = []; for (let i = 0; i <= 44; i++) { const u = i / 44; const k = i % 15; p.push([w * (0.05 + u * 0.55), h * (0.4 - (k === 6 ? 0.24 : k === 7 ? -0.16 : k === 5 ? -0.04 : 0))]); } q.ink(p, 6, '#7ff0dc', false, 1); for (let i = 0; i < 9; i++) { const v = q.r(0.1, 0.3); q.shape([[w * (0.06 + i * 0.06), h * 0.92], [w * (0.1 + i * 0.06), h * 0.92], [w * (0.1 + i * 0.06), h * (0.92 - v)], [w * (0.06 + i * 0.06), h * (0.92 - v)]], ['#ff9fd8', '#ffd166', '#8fd0ff'][i % 3], 3, true); } q.shape(q.blob(w * 0.8, h * 0.5, h * 0.27, h * 0.25, 16, 0.02), '#8fd0ff', 6); eye(q, w * 0.76, h * 0.46, h * 0.06, [0, 0.1]); eye(q, w * 0.84, h * 0.46, h * 0.06, [0, 0.1]); q.ink([[w * 0.75, h * 0.59], [w * 0.8, h * 0.655], [w * 0.85, h * 0.59]], 6); q.ink([[w * 0.8, h * 0.25], [w * 0.8, h * 0.14]], 5); q.fill(circle(w * 0.8, h * 0.12, 8, 9), '#ff8f6b'); q.ink([[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8], [8, 8]], 6, '#ff9fd8', false, 0.8); } },
  scrBars: { s: [4.4, 1], k: 90, glow: 1.6, paint(q) { const { w, h, g } = q; g.fillStyle = '#17414c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { const v = 0.16 + 0.5 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37)); q.fill([[w * (0.04 + i * 0.0195), h * 0.82], [w * (0.053 + i * 0.0195), h * 0.82], [w * (0.053 + i * 0.0195), h * (0.82 - v)], [w * (0.04 + i * 0.0195), h * (0.82 - v)]], i % 5 === 2 ? '#ffd166' : '#7ff0dc', 1, true); } for (let i = 0; i < 4; i++) { const cx = w * (0.63 + i * 0.09); q.ink(circle(cx, h * 0.36, h * 0.17, 14), 4, ['#ff9fd8', '#ffd166', '#8fd0ff', '#7ff0dc'][i], true, 1); q.ink([[cx, h * 0.36], [cx + h * 0.11, h * (0.27 + i * 0.05)]], 4, '#ffffff', false, 0.9); q.ink([[cx - h * 0.14, h * 0.7], [cx + h * 0.14, h * 0.7]], 6, '#d6fbff', false, 0.8); } q.ink([[6, 6], [w - 6, 6], [w - 6, h - 6], [6, h - 6], [6, 6]], 5, '#7ff0dc', false, 0.8); } },
  scrBoard: { s: [16, 4.6], k: 56, glow: 1.15, paint(q) { const { w, h, g } = q; g.fillStyle = '#1d3f58'; g.fillRect(0, 0, w, h); for (let i = 1; i < 30; i++) q.ink([[(w * i) / 30, 0], [(w * i) / 30, h]], 1.5, '#4d93a8', false, 0.4); for (let i = 1; i < 9; i++) q.ink([[0, (h * i) / 9], [w, (h * i) / 9]], 1.5, '#4d93a8', false, 0.4); for (let i = 0; i < 40; i++) q.fill(burst(q.r(0.02, 0.98) * w, q.r(0.05, 0.95) * h, 1.2, q.r(2, 6), 4), '#d6fbff', 0.7, true); q.ink([[w * 0.03, h * 0.86], [w * 0.2, h * 0.93], [w * 0.5, h * 0.87], [w * 0.75, h * 0.94], [w * 0.97, h * 0.84]], 5, '#ffd166', false, 0.8); for (const [x, y, r, c] of [[0.045, 0.2, 0.11, '#ee9a5b'], [0.5, 0.16, 0.08, '#8fc7e8'], [0.955, 0.24, 0.12, '#c48fe0'], [0.5, 0.87, 0.07, '#7fd08a']]) { q.shape(circle(w * x, h * y, h * r, 20), c, 5); q.ink(circle(w * x, h * y, h * r * 1.7, 26, h * r * 0.5), 3, '#ffe9a8', true, 0.8); } q.ink([[10, 10], [w - 10, 10], [w - 10, h - 10], [10, h - 10], [10, 10]], 9, '#7ff0dc', false, 0.7); } },
  helipad: { s: [6.8, 6.8], k: 62, paint(q) { const c = q.w / 2; q.fill(circle(c, c, c * 0.97, 40), '#5f6b78', 0.75); q.ink(circle(c, c, c * 0.9, 44), 17, '#f4edd8', true, 0.95); q.ink(circle(c, c, c * 0.76, 44), 7, '#e8a04c', true, 0.9); for (const s of [-1, 1]) q.ink([[c + s * c * 0.28, c * 0.52], [c + s * c * 0.28, c], [c + s * c * 0.28, c * 1.48]], 34, '#f4edd8', true, 0.95); q.ink([[c * 0.72, c], [c, c], [c * 1.28, c]], 32, '#f4edd8', true, 0.95); q.wear(170, 8); } },
  billboard: { s: [8.1, 2.85], k: 84, paint(q) { const { w, h, g } = q; g.fillStyle = '#ffcf4d'; g.fillRect(0, 0, w, h); for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283; q.fill([[w * 0.3, h * 0.55], [w * 0.3 + Math.cos(a) * w, h * 0.55 + Math.sin(a) * w], [w * 0.3 + Math.cos(a + 0.16) * w, h * 0.55 + Math.sin(a + 0.16) * w]], '#ffe08a', 0.9, true); } for (let y = 0; y < h; y += 15) for (let x = (y % 30) / 2; x < w; x += 15) q.fill(circle(x, y, 1 + 3 * (y / h), 7), '#ee9a2e', 0.35);
    q.shape(burst(w * 0.2, h * 0.52, h * 0.3, h * 0.47, 11, 0.95), '#e0503f', 8, true); q.shape(q.blob(w * 0.2, h * 0.56, h * 0.23, h * 0.19, 14, 0.03), '#ffd23f', 7); q.shape(circle(w * 0.215, h * 0.32, h * 0.14, 18), '#ffd23f', 7); q.shape([[w * 0.247, h * 0.31], [w * 0.29, h * 0.33], [w * 0.286, h * 0.375], [w * 0.245, h * 0.385]], '#ee7a2c', 6); eye(q, w * 0.222, h * 0.29, h * 0.036, [0.3, 0]); q.shape([[w * 0.145, h * 0.52], [w * 0.185, h * 0.48], [w * 0.225, h * 0.55], [w * 0.18, h * 0.63]], '#ffb21c', 6);
    q.text('COMIC STRIKE', w * 0.66, h * 0.37, h * 0.38, '#fff8e2', { lw: 0.2, drop: '#c8402f', rot: -0.03, max: w * 0.62 }); q.text('ALTIN ÖRDEĞİ KAP!', w * 0.66, h * 0.74, h * 0.2, '#d9423a', { line: '#fff8e2', lw: 0.2, rot: -0.03, max: w * 0.56 }); q.ink([[10, 10], [w - 10, 10], [w - 10, h - 10], [10, h - 10], [10, 10]], 11, INK, false, 0.9); q.wear(90, 7); } },
  boardsWall: { s: [2.3, 2.35], k: 92, paint(q) { const { w, h } = q; const B = [['#ef8a6a', '#fff4dc'], ['#5fb0c9', '#ffd166'], ['#f2b84b', '#e0503f']]; B.forEach(([c, s], i) => { const x = w * (0.2 + i * 0.3); const t = (i - 1) * 0.05; const at = (u, v) => [x + u * w * 0.115 + (0.5 - v) * w * t, h * (0.04 + v * 0.93)]; const p = [at(0, 0), at(0.75, 0.16), at(1, 0.5), at(0.8, 0.86), at(0, 1), at(-0.8, 0.86), at(-1, 0.5), at(-0.75, 0.16)]; q.shape(p, c, 7); q.ink([at(0, 0.08), at(0, 0.5), at(0, 0.93)], 5, s, false, 0.95); const y = 0.3 + i * 0.12; q.fill([at(-0.85, y), at(0.85, y - 0.05), at(0.92, y + 0.06), at(-0.92, y + 0.11)], s, 0.95, true); q.ink([at(-0.5, 0.2), at(-0.66, 0.5)], 5, '#ffffff', false, 0.55); }); q.wear(40, 5); } },
  washLine: { s: [3.6, 1.5], k: 92, paint(q) { const { w, h } = q; const y = (x) => h * (0.1 + 0.1 * Math.sin((x / w) * 3.14)); q.ink([[0, y(0)], [w * 0.25, y(w * 0.25)], [w * 0.5, y(w * 0.5)], [w * 0.75, y(w * 0.75)], [w, y(w)]], 5, '#6d4a30', false, 1); [['#ef8a6a', '#fff4dc', 0.05, 0.2, 0.75], ['#fff4dc', '#5fb0c9', 0.29, 0.2, 0.6], ['#5fb0c9', '#ffd166', 0.53, 0.19, 0.78], ['#f2b84b', '#e0503f', 0.76, 0.18, 0.62]].forEach(([c, s, x, ww, hh], i) => { const x0 = w * x; const x1 = w * (x + ww); const y0 = y(x0); const y1 = y(x1); const b = h * hh; const sw = i % 2 ? 6 : -5; const p = [[x0, y0], [(x0 + x1) / 2, (y0 + y1) / 2 + 5], [x1, y1], [x1 + sw, y1 + b * 0.6], [x1 + sw * 1.6, y1 + b], [(x0 + x1) / 2, y0 + b * 1.05], [x0 + sw, y0 + b * 0.97], [x0 + sw * 0.5, y0 + b * 0.5]]; q.shape(p, c, 5); for (const v of i % 2 ? [0.25, 0.5, 0.75] : [0.72, 0.84]) q.ink([[x0 + 7 + sw * v, y0 + b * v], [(x0 + x1) / 2, y0 + b * (v + 0.02)], [x1 - 6 + sw * v, y1 + b * v]], 9, s, false, 0.95); for (const xx of [x0 + 7, x1 - 7]) q.shape([[xx - 4, y(xx) - 9], [xx + 4, y(xx) - 9], [xx + 4, y(xx) + 11], [xx - 4, y(xx) + 11]], '#d9a05c', 2.5, true); }); } },
  pipeRun: { s: [4.4, 1.1], k: 90, paint(q) { const { w, h } = q; [['#ee9a5b', 0.22, 0.2], ['#5fb4b0', 0.52, 0.16], ['#d9c46a', 0.79, 0.14]].forEach(([c, y, r], i) => { const a = h * (y - r / 2); const b = h * (y + r / 2); const bend = w * (0.3 + i * 0.22); q.shape([[0, a], [w, a], [w, b], [0, b]], c, 5, true); q.ink([[6, a + (b - a) * 0.28], [w * 0.5, a + (b - a) * 0.26], [w - 6, a + (b - a) * 0.28]], 4, '#ffffff', false, 0.6); q.ink([[6, b - 5], [w - 6, b - 5]], 6, INK, false, 0.25); for (const x of [0.06, 0.5, 0.94]) q.shape([[w * x - 9, a - 6], [w * x + 9, a - 6], [w * x + 9, b + 6], [w * x - 9, b + 6]], '#8a86a0', 4, true); if (i < 2) { q.shape(circle(bend, (a + b) / 2, h * 0.13, 16), '#e0503f', 4.5); for (let k = 0; k < 3; k++) q.ink([[bend - Math.cos(k * 1.05) * h * 0.11, (a + b) / 2 - Math.sin(k * 1.05) * h * 0.11], [bend + Math.cos(k * 1.05) * h * 0.11, (a + b) / 2 + Math.sin(k * 1.05) * h * 0.11]], 4); q.fill(circle(bend, (a + b) / 2, h * 0.035, 8), '#fff4d8'); } }); } },
  // ---------------- Neon tabelalar (gece haritasının apartmanları) ----------------
  neonCat: { s: [1.9, 1.9], k: 105, glow: 1.5, paint(q) { const c = q.w / 2; board(q); neon(q, [[c * 0.42, c * 1.0], [c * 0.4, c * 0.34], [c * 0.76, c * 0.62], [c * 1.24, c * 0.62], [c * 1.6, c * 0.34], [c * 1.58, c * 1.0], [c * 1.4, c * 1.42], [c, c * 1.6], [c * 0.6, c * 1.42], [c * 0.42, c * 1.0], [c * 0.4, c * 0.7]], '#ff9fd8', 9); for (const s of [-1, 1]) { neon(q, [[c + s * c * 0.4, c * 0.98], [c + s * c * 0.26, c * 0.88], [c + s * c * 0.12, c * 0.98]], '#ffd166', 7); neon(q, [[c + s * c * 0.34, c * 1.18], [c + s * c * 0.76, c * 1.1]], '#7ff0dc', 5); neon(q, [[c + s * c * 0.34, c * 1.28], [c + s * c * 0.74, c * 1.3]], '#7ff0dc', 5); } neon(q, [[c * 0.84, c * 1.26], [c * 0.92, c * 1.33], [c, c * 1.22], [c * 1.08, c * 1.33], [c * 1.16, c * 1.26]], '#ffd166', 6); } },
  neonTea: { s: [1.7, 2.1], k: 105, glow: 1.5, paint(q) { const { w, h } = q; board(q); neon(q, [[w * 0.26, h * 0.42], [w * 0.38, h * 0.58], [w * 0.28, h * 0.76], [w * 0.38, h * 0.83], [w * 0.62, h * 0.83], [w * 0.72, h * 0.76], [w * 0.62, h * 0.58], [w * 0.74, h * 0.42], [w * 0.26, h * 0.42]], '#ff8a6a', 8); neon(q, [[w * 0.32, h * 0.5], [w * 0.5, h * 0.52], [w * 0.68, h * 0.5]], '#ffd166', 6); neon(q, [[w * 0.18, h * 0.89], [w * 0.5, h * 0.92], [w * 0.82, h * 0.89]], '#7ff0dc', 8); for (const x of [0.38, 0.5, 0.62]) neon(q, [[w * x, h * 0.35], [w * (x + 0.05), h * 0.28], [w * (x - 0.04), h * 0.2], [w * (x + 0.03), h * 0.11]], '#c9b6ff', 5); } },
  neonRobot: { s: [2, 1.9], k: 105, glow: 1.5, paint(q) { const { w, h } = q; board(q); neon(q, [[w * 0.24, h * 0.34], [w * 0.3, h * 0.28], [w * 0.7, h * 0.28], [w * 0.76, h * 0.34], [w * 0.76, h * 0.74], [w * 0.7, h * 0.8], [w * 0.3, h * 0.8], [w * 0.24, h * 0.74], [w * 0.24, h * 0.34]], '#7ff0dc', 9); for (const x of [0.4, 0.6]) neon(q, circle(w * x, h * 0.48, h * 0.075, 12).concat([[w * x + h * 0.075, h * 0.48]]), '#ff9fd8', 6); neon(q, [[w * 0.36, h * 0.66], [w * 0.43, h * 0.62], [w * 0.5, h * 0.68], [w * 0.57, h * 0.62], [w * 0.64, h * 0.66]], '#ffd166', 6); neon(q, [[w * 0.5, h * 0.28], [w * 0.5, h * 0.16]], '#7ff0dc', 6); neon(q, circle(w * 0.5, h * 0.12, h * 0.03, 8), '#ff7a6a', 6); for (const s of [0.16, 0.84]) neon(q, [[w * s, h * 0.44], [w * s, h * 0.62]], '#ffd166', 9); } },
  neonBolt: { s: [1.6, 2.1], k: 105, glow: 1.5, paint(q) { const { w, h } = q; board(q); neon(q, [[w * 0.62, h * 0.12], [w * 0.28, h * 0.54], [w * 0.48, h * 0.55], [w * 0.36, h * 0.88], [w * 0.74, h * 0.42], [w * 0.52, h * 0.42], [w * 0.62, h * 0.12]], '#ffd166', 9); neon(q, [[w * 0.16, h * 0.3], [w * 0.24, h * 0.24]], '#ff9fd8', 6); neon(q, [[w * 0.8, h * 0.68], [w * 0.88, h * 0.62]], '#ff9fd8', 6); } },
  // ---------------- Ofis: tahta, ekran, pano, saat, kilim ----------------
  wboard: { s: [5, 1.4], k: 130, paint(q) { const { w, h, g } = q; g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h); q.ink([[5, 5], [w - 5, 5], [w - 5, h - 5], [5, h - 5], [5, 5]], 9, '#8f94a4', false, 1); const B = '#2f6fae'; const R = '#d8493f'; const G = '#3f9a5a'; const box = (x, y, c) => q.ink([[x - 44, y - 21], [x + 44, y - 23], [x + 46, y + 20], [x - 43, y + 22], [x - 44, y - 21]], 5, c, false, 1); const arrow = (a, b, c) => { q.ink([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 7], b], 4.5, c, false, 1); const t = Math.atan2(b[1] - a[1], b[0] - a[0]); for (const s of [-0.5, 0.5]) q.ink([b, [b[0] - Math.cos(t + s) * 15, b[1] - Math.sin(t + s) * 15]], 4.5, c, false, 1); }; box(80, 58, B); box(230, 58, B); box(230, 134, G); arrow([128, 56], [182, 56], INK); arrow([230, 82], [230, 108], INK); q.ink([[60, 52], [98, 54]], 4, B, false, 0.8); q.ink([[58, 64], [90, 65]], 4, B, false, 0.8); q.ink([[210, 58], [250, 60]], 4, B, false, 0.8); q.ink([[212, 134], [224, 143], [250, 122]], 6, G, false, 1); q.ink([[80, 108], [118, 134], [80, 160], [42, 134], [80, 108]], 5, R, false, 1); q.text('?', 80, 136, 32, R, { lw: 0 }); arrow([80, 82], [80, 104], INK); arrow([120, 134], [180, 134], INK); q.ink([[330, 150], [332, 34]], 4.5, INK, false, 1); q.ink([[328, 150], [470, 151]], 4.5, INK, false, 1); q.ink([[334, 140], [362, 122], [388, 128], [414, 92], [440, 66], [464, 38]], 7, R, false, 1); q.ink([[334, 132], [370, 134], [410, 116], [462, 104]], 5, B, false, 0.9); [['#ffe27a', 505, 40], ['#ff9fb8', 556, 34], ['#9fe0c4', 607, 44], ['#ffe27a', 512, 98], ['#a9c9f5', 565, 104]].forEach(([c, x, y], i) => { const r = (i % 3 - 1) * 2; q.shape([[x - 21, y - 19 + r], [x + 21, y - 21 - r], [x + 22, y + 20 - r], [x - 20, y + 22 + r]], c, 3, true); for (let k = 0; k < 3; k++) q.ink([[x - 14, y - 8 + k * 9], [x + 12 - k * 5, y - 9 + k * 9]], 2.6, INK, false, 0.7); }); q.ink([[492, 150], [500, 140], [512, 144], [516, 156], [506, 164], [494, 160], [492, 150]], 4.5, R, false, 1); for (const s of [-1, 1]) for (let k = 0; k < 2; k++) q.ink([[504 + s * 12, 148 + k * 8], [504 + s * 23, 144 + k * 12]], 3, R, false, 1); q.ink([[482, 168], [530, 134]], 5, INK, false, 0.9); } },
  tvSlide: { s: [3.5, 1.3], k: 130, glow: 1.35, paint(q) { const { w, h, g } = q; g.fillStyle = '#23425f'; g.fillRect(0, 0, w, h); q.fill([[0, 0], [w, 0], [w, h * 0.2], [0, h * 0.2]], '#ffd166', 1, true); q.ink([[w * 0.05, h * 0.1], [w * 0.4, h * 0.1]], 9, '#23425f', false, 0.9); [0.3, 0.5, 0.42, 0.68, 0.82].forEach((v, i) => q.shape([[w * (0.08 + i * 0.09), h * 0.9], [w * (0.08 + i * 0.09), h * (0.9 - v * 0.6)], [w * (0.145 + i * 0.09), h * (0.9 - v * 0.6)], [w * (0.145 + i * 0.09), h * 0.9]], ['#ef8a6a', '#5fb4b0', '#ffd166', '#8fb8e8', '#7bc27a'][i], 3.5, true)); q.shape(circle(w * 0.73, h * 0.56, h * 0.29, 24), '#5fb4b0', 4); q.shape([[w * 0.73, h * 0.56], [w * 0.73, h * 0.27], [w * 0.79, h * 0.3], [w * 0.835, h * 0.44], [w * 0.84, h * 0.56]], '#ef8a6a', 4, true); for (let i = 0; i < 3; i++) q.ink([[w * 0.89, h * (0.4 + i * 0.16)], [w * 0.965, h * (0.4 + i * 0.16)]], 6, ['#ef8a6a', '#5fb4b0', '#fff4dc'][i], false, 1); } },
  kanban: { s: [2.5, 1.5], k: 110, paint(q) { const { w, h } = q; q.shape([[6, 6], [w - 6, 6], [w - 6, h - 6], [6, h - 6]], '#c98f56', 7, true, '#6d4a30'); for (let i = 0; i < 60; i++) q.ink([[q.r(16, w - 16), q.r(16, h - 16)], [q.r(16, w - 16), q.r(16, h - 16)]].map((p, k, l) => (k ? [l[0][0] + 6, l[0][1] + 3] : p)), 3, '#8f5f36', false, 0.35); const note = (x, y, c, a, ww = 26, hh = 24) => { const p = [[-ww, -hh], [ww, -hh], [ww, hh], [-ww, hh]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]); q.fill(p.map(([u, v]) => [u + 4, v + 5]), '#5b3a24', 0.35, true); q.shape(p, c, 3, true); q.fill(circle(x, y - hh * 0.72, 5, 9), '#d8493f'); }; note(48, 50, '#ffe27a', -0.06); note(110, 46, '#9fe0c4', 0.05); note(52, 112, '#ff9fb8', 0.04); note(116, 112, '#a9c9f5', -0.05); for (const [x, y] of [[48, 54], [110, 50], [52, 116], [116, 116]]) for (let k = 0; k < 2; k++) q.ink([[x - 15, y - 3 + k * 9], [x + 13 - k * 7, y - 3 + k * 9]], 2.6, INK, false, 0.65); note(205, 60, '#fff8e6', 0.04, 44, 36); q.fill([[172, 72], [190, 52], [204, 66], [220, 46], [240, 74], [238, 88], [172, 88]], '#7bc27a', 1, true); q.fill(circle(228, 44, 7, 10), '#ffd166'); note(196, 128, '#fff8e6', -0.05, 28, 22); q.ink([[184, 130], [193, 139], [212, 118]], 5, '#3f9a5a', false, 1); q.ink([[232, 104], [246, 122], [238, 140]], 3, '#d8493f', false, 0.9); } },
  clock: { s: [0.95, 0.95], k: 140, paint(q) { const c = q.w / 2; q.shape(circle(c, c, c * 0.88, 28), '#d8574a', 6); q.shape(circle(c, c, c * 0.7, 26), '#fdf6e4', 4); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; q.ink([[c + Math.cos(a) * c * 0.6, c + Math.sin(a) * c * 0.6], [c + Math.cos(a) * c * (i % 3 ? 0.53 : 0.46), c + Math.sin(a) * c * (i % 3 ? 0.53 : 0.46)]], i % 3 ? 3 : 5, INK, false, 1); } q.ink([[c, c], [c * 0.76, c * 0.7]], 7, INK, false, 1); q.ink([[c, c], [c * 1.3, c * 0.62]], 5, INK, false, 1); q.fill(circle(c, c, 6, 10), '#d8574a'); } },
  rugLounge: { s: [3.6, 5.4], k: 74, paint(q) { const { w, h } = q; const r = (m, c, l) => q.shape([[m, m], [w - m, m], [w - m, h - m], [m, h - m]], c, l, true); r(8, '#2f5f7a', 6); r(24, '#f3e3bd', 4); r(36, '#d9694f', 4); r(58, '#2f5f7a', 4); for (let i = 0; i < 5; i++) { const y = h * (0.18 + i * 0.16); const o = i % 2 ? '#f0bf55' : '#f3e3bd'; q.shape([[w / 2, y - 26], [w / 2 + 44, y], [w / 2, y + 26], [w / 2 - 44, y]], o, 3.5, true); q.fill([[w / 2, y - 12], [w / 2 + 20, y], [w / 2, y + 12], [w / 2 - 20, y]], '#d9694f', 1, true); } for (let y = 46; y < h - 40; y += 26) for (const x of [47, w - 47]) q.fill([[x - 6, y], [x, y - 8], [x + 6, y], [x, y + 8]], '#f3e3bd', 1, true); for (let x = 12; x < w - 8; x += 9) for (const [a, b] of [[1, 9], [h - 9, h - 1]]) q.ink([[x, a], [x + q.r(-2, 2), b]], 2.6, '#f3e3bd', false, 0.95); q.wear(50, 6); } },
  neonArrow: { s: [2.2, 0.8], k: 100, glow: 1.8, paint(q) { const { w, h } = q; q.shape([[6, 6], [w - 6, 6], [w - 6, h - 6], [6, h - 6]], '#2b2d58', 5, true); for (let i = 0; i < 4; i++) { const x = w * (0.14 + i * 0.2); const p = [[x, h * 0.24], [x + w * 0.1, h * 0.5], [x, h * 0.76]]; q.ink(p, 22, ['#7ff0dc', '#7ff0dc', '#ffd166', '#ff9fd8'][i], false, 0.3); q.ink(p, 10, ['#7ff0dc', '#7ff0dc', '#ffd166', '#ff9fd8'][i], false, 1); q.ink(p, 3.5, '#ffffff', false, 0.9); } } },
  // Havuz duvarının dibini dolanan çini kuşak
  tileBand: { s: [3.2, 1], k: 120, paint(q) { const { w, h, g } = q; const n = 10; const m = 3; const a = w / n; const cols = ['#6fc3d3', '#5ab0c8', '#83cfd8', '#4fa3c0']; for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) { const y0 = h * 0.06 + (y * h * 0.88) / m; const b = (h * 0.88) / m; const mid = y === 1; const col = mid ? (x % 2 ? '#fff4dc' : '#f6e3bd') : cols[(x * 3 + y * 5 + ((x * y) % 3)) % 4]; q.fill([[x * a + 2, y0 + 2], [(x + 1) * a - 2, y0 + 2], [(x + 1) * a - 2, y0 + b - 2], [x * a + 2, y0 + b - 2]], col, 1, true); q.ink([[x * a + 5, y0 + 6], [(x + 1) * a - 12, y0 + 5]], 3, '#ffffff', false, 0.5); if (mid) { if (x % 2) q.fill([[x * a + a * 0.5, y0 + b * 0.16], [x * a + a * 0.86, y0 + b * 0.5], [x * a + a * 0.5, y0 + b * 0.84], [x * a + a * 0.14, y0 + b * 0.5]], '#ef8a6a', 1, true); else q.ink([[x * a + a * 0.12, y0 + b * 0.62], [x * a + a * 0.32, y0 + b * 0.32], [x * a + a * 0.5, y0 + b * 0.6], [x * a + a * 0.7, y0 + b * 0.32], [x * a + a * 0.9, y0 + b * 0.6]], 6, '#3f8fb5', false, 1); } } for (let y = 0; y <= m; y++) q.ink([[0, h * 0.06 + (y * h * 0.88) / m], [w * 0.5, h * 0.062 + (y * h * 0.88) / m], [w, h * 0.06 + (y * h * 0.88) / m]], 4.5, INK, true, 0.72); for (let x = 0; x <= n; x++) q.ink([[x * a, h * 0.06], [x * a, h * 0.5], [x * a, h * 0.94]], 2.6, INK, true, 0.6); } },
  neonMoon: { s: [1.6, 1.6], k: 105, glow: true, paint(q) { const c = q.w / 2; q.shape(circle(c, c, c * 0.86, 22), '#2a2050', 6); q.fill([[c * 1.3, c * 0.45], [c * 0.8, c * 0.4], [c * 0.5, c * 0.85], [c * 0.62, c * 1.35], [c * 1.15, c * 1.55], [c * 1.42, c * 1.4], [c * 0.98, c * 1.18], [c * 0.95, c * 0.75]], '#ffd166'); q.fill(burst(c * 1.32, c * 0.86, 5, 14, 4), '#7ff0dc', 1, true); } },
};

// Duvara asılan tablolar: aynı resim, ahşap çerçeveli
for (const n of ['artSea', 'artNight', 'artCat', 'artDuck']) {
  const { s: [a, b], k, paint } = ART[n];
  ART[`${n}F`] = {
    s: [a + 0.16, b + 0.16], k,
    paint(q) {
      const { g, w, h } = q;
      const m = 0.08 * k;
      q.shape([[3, 3], [w - 3, 3], [w - 3, h - 3], [3, h - 3]], '#8a5a3a', 6, true);
      g.save();
      g.translate(m, m);
      g.beginPath();
      g.rect(0, 0, w - 2 * m, h - 2 * m);
      g.clip();
      paint(new Brush(g, w - 2 * m, h - 2 * m, q.rnd));
      g.restore();
      q.ink([[m, m], [w - m, m], [w - m, h - m], [m, h - m], [m, m]], 5);
    },
  };
}
