import * as THREE from 'three';

// ======================================================================
// El boyaması dokular
//
// Hazır resim dosyası yoktur: her yüzey (tuğla, tahta, çimen, taş...) burada fırça darbeleri ve
// mürekkep çizgileriyle canvas üzerine boyanır ve tek bir doku dizisine (sampler2DArray) yüklenir.
// Böylece bütün harita tek materyalle, tek doku bağlamasıyla çizilir.
//
// Doku renk taşımaz, iki kanal taşır; rengi haritanın kutu rengi verir:
//   R = ton   (0.5 nötr · altı gölge boyası · üstü ışık boyası)
//   G = mürekkep (0 yok · 1 tam koyu çizgi)
// Shader (bkz. Toon.js) tonu renk kaydırarak uygular: gölge soğuk, ışık sıcak — çizgi film boyası gibi.
// ======================================================================

export const TEX_SIZE = 512;
const S = TEX_SIZE;

/** Doku katmanları. Sıra = dizideki katman numarası. */
export const TEX = {};
const PAINTERS = [];
/** Katman tanımla: scale = bir doku karosunun dünyadaki boyu (metre) */
export const TEX_SCALE = [];
function layer(name, scale, paint) {
  TEX[name] = PAINTERS.length;
  TEX_SCALE.push(scale);
  PAINTERS.push(paint);
}

/** Boyama yardımcıları: her şey karo kenarlarından taşınca karşı tarafa da çizilir (dikişsiz döşenir) */
class Painter {
  constructor(seed) {
    this.seed = (seed * 7919 + 13) % 2147483647;
    this.tone = Painter.canvas(0);
    this.ink = Painter.canvas(1);
    const t = this.tone;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalAlpha = 1;
    t.fillStyle = 'rgb(128,128,128)';
    t.fillRect(0, 0, S, S);
    const k = this.ink;
    k.setTransform(1, 0, 0, 1, 0, 0);
    k.globalAlpha = 1;
    k.fillStyle = '#000';
    k.fillRect(0, 0, S, S);
    for (const c of [t, k]) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
    }
  }

  static canvas(i) {
    Painter.pool ??= [];
    if (!Painter.pool[i]) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      Painter.pool[i] = c.getContext('2d', { willReadFrequently: true });
    }
    return Painter.pool[i];
  }

  rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  r(a, b) {
    return a + this.rnd() * (b - a);
  }
  i(a, b) {
    return Math.floor(this.r(a, b + 1));
  }
  pick(l) {
    return l[Math.floor(this.rnd() * l.length)];
  }

  /** fn'i (x, y) çevresinde çiz; yarıçap karo dışına taşıyorsa karşı kenarda tekrarla */
  wrap(ctx, x, y, rad, fn) {
    for (let ox = -S; ox <= S; ox += S) {
      if (x + ox + rad < 0 || x + ox - rad > S) continue;
      for (let oy = -S; oy <= S; oy += S) {
        if (y + oy + rad < 0 || y + oy - rad > S) continue;
        ctx.save();
        ctx.translate(x + ox, y + oy);
        fn(ctx);
        ctx.restore();
      }
    }
  }

  static gray(v, a = 1) {
    const g = Math.max(0, Math.min(255, Math.round(128 + v * 127)));
    return `rgba(${g},${g},${g},${a})`;
  }

  /** Yumuşak boya lekesi (v: -1..1 ton) */
  blob(x, y, rad, v, a) {
    this.wrap(this.tone, x, y, rad, (c) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, rad);
      g.addColorStop(0, Painter.gray(v, a));
      g.addColorStop(0.6, Painter.gray(v, a * 0.6));
      g.addColorStop(1, Painter.gray(v, 0));
      c.fillStyle = g;
      c.fillRect(-rad, -rad, rad * 2, rad * 2);
    });
  }

  /** Geniş boya dalgalanması */
  wash(n, rMin, rMax, amp, a = 0.35) {
    for (let i = 0; i < n; i++) this.blob(this.r(0, S), this.r(0, S), this.r(rMin, rMax), this.r(-amp, amp), a);
  }

  /** Fırça darbesi: ortası dolgun, uçları kıl kıl ayrılan, hafif kavisli çizgi demeti */
  brush(x, y, ang, len, w, v, a = 0.35, bend = 0.15) {
    const hairs = Math.max(2, Math.round(w / 3));
    const by = this.r(-bend, bend) * len;
    const list = [];
    for (let h = 0; h < hairs; h++) {
      const off = (h / (hairs - 1 || 1) - 0.5) * w;
      list.push([off, this.r(0, 0.16) * len, this.r(0.84, 1) * len, this.r(0.6, 1), this.r(1.6, 3.4) * (w / hairs / 2.2)]);
    }
    this.wrap(this.tone, x, y, len, (c) => {
      c.rotate(ang);
      for (const [off, x0, x1, al, lw] of list) {
        c.strokeStyle = Painter.gray(v, a * al);
        c.lineWidth = Math.max(1, lw);
        c.beginPath();
        c.moveTo(x0 - len / 2, off);
        c.quadraticCurveTo(0, off + by, x1 - len / 2, off);
        c.stroke();
      }
    });
  }

  brushes(n, ang, spread, len, w, amp, a = 0.3) {
    for (let i = 0; i < n; i++) {
      this.brush(this.r(0, S), this.r(0, S), ang + this.r(-spread, spread), this.r(len * 0.5, len * 1.3), this.r(w * 0.5, w * 1.4), this.r(-amp, amp), a);
    }
  }

  /** Elle çizilmiş mürekkep çizgisi: pts [[x,y],...]; kalınlık yer yer değişir, çizgi yer yer kopar */
  line(pts, w = 3, a = 0.8, gap = 0) {
    const seg = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const d = Math.hypot(bx - ax, by - ay);
      const n = Math.max(1, Math.round(d / 14));
      for (let k = 0; k < n; k++) {
        const t0 = k / n;
        const t1 = (k + 1) / n;
        seg.push([ax + (bx - ax) * t0, ay + (by - ay) * t0, ax + (bx - ax) * t1, ay + (by - ay) * t1]);
      }
    }
    let jx = 0;
    let jy = 0;
    const out = [];
    let lw = w * this.r(0.7, 1.1);
    for (const s of seg) {
      const nx = this.r(-1, 1) * Math.min(1.3, w * 0.35);
      const ny = this.r(-1, 1) * Math.min(1.3, w * 0.35);
      lw += (w * this.r(0.45, 1.35) - lw) * 0.4;
      if (this.rnd() >= gap) out.push([s[0] + jx, s[1] + jy, s[2] + nx, s[3] + ny, lw]);
      jx = nx;
      jy = ny;
    }
    const [x0, y0] = pts[0];
    let rad = 8;
    for (const [x, y] of pts) rad = Math.max(rad, Math.hypot(x - x0, y - y0) + w * 2);
    this.wrap(this.ink, x0, y0, rad, (c) => {
      c.strokeStyle = `rgba(255,255,255,${a})`;
      for (const [ax, ay, bx, by, l] of out) {
        c.lineWidth = l;
        c.beginPath();
        c.moveTo(ax - x0, ay - y0);
        c.lineTo(bx - x0, by - y0);
        c.stroke();
      }
    });
  }

  /** Rastgele yürüyen çatlak */
  crack(x, y, ang, len, w = 2.4, a = 0.7) {
    const pts = [[x, y]];
    let l = 0;
    while (l < len) {
      const d = this.r(10, 26);
      ang += this.r(-0.7, 0.7);
      x += Math.cos(ang) * d;
      y += Math.sin(ang) * d;
      pts.push([x, y]);
      l += d;
    }
    this.line(pts, w, a, 0.08);
    // çatlağın altında ince ışık: kabartma hissi
    this.wrap(this.tone, pts[0][0], pts[0][1], len + 20, (c) => {
      c.strokeStyle = Painter.gray(0.6, 0.35);
      c.lineWidth = 2;
      c.beginPath();
      pts.forEach(([px, py], i) => (i ? c.lineTo(px - pts[0][0] + 2, py - pts[0][1] + 2.5) : c.moveTo(2, 2.5)));
      c.stroke();
    });
    return pts;
  }

  /** Düzensiz (elle kesilmiş) dörtgen yolu */
  roughRect(x0, y0, x1, y1, j = 3, r = 8) {
    const p = (x, y) => [x + this.r(-j, j), y + this.r(-j, j)];
    const a = p(x0, y0), b = p(x1, y0), c = p(x1, y1), d = p(x0, y1);
    return { c: [a, b, c, d], r };
  }

  path(ctx, q, ox = 0, oy = 0) {
    const pts = q.c;
    const n = pts.length;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const nx = pts[(i + 1) % n];
      const pv = pts[(i + n - 1) % n];
      const l1 = Math.hypot(p[0] - pv[0], p[1] - pv[1]) || 1;
      const l2 = Math.hypot(nx[0] - p[0], nx[1] - p[1]) || 1;
      const r1 = Math.min(q.r, l1 / 2.2) / l1;
      const r2 = Math.min(q.r, l2 / 2.2) / l2;
      const s = [p[0] + (pv[0] - p[0]) * r1 - ox, p[1] + (pv[1] - p[1]) * r1 - oy];
      const e = [p[0] + (nx[0] - p[0]) * r2 - ox, p[1] + (nx[1] - p[1]) * r2 - oy];
      if (i) ctx.lineTo(...s);
      else ctx.moveTo(...s);
      ctx.quadraticCurveTo(p[0] - ox, p[1] - oy, ...e);
    }
    ctx.closePath();
  }

  /** Kabartmalı parça (tuğla, taş, karo...): dolgu tonu + üst/sol kenarda ışık, alt/sağda gölge + mürekkep kenar */
  chunk(q, v, { lit = 0.55, dark = 0.55, edge = 4, ink = 0.75, inkW = 2.6, gap = 0.12, fill = 0.9 } = {}) {
    let cx = 0;
    let cy = 0;
    for (const p of q.c) {
      cx += p[0] / q.c.length;
      cy += p[1] / q.c.length;
    }
    let rad = 0;
    for (const p of q.c) rad = Math.max(rad, Math.hypot(p[0] - cx, p[1] - cy) + 6);
    this.wrap(this.tone, cx, cy, rad, (c) => {
      this.path(c, q, cx, cy);
      c.save();
      c.clip();
      c.fillStyle = Painter.gray(v, fill);
      c.fillRect(-rad, -rad, rad * 2, rad * 2);
      c.lineWidth = edge * 2;
      c.strokeStyle = Painter.gray(-dark, 0.55);
      c.save();
      c.translate(-edge * 0.55, -edge * 0.55);
      this.path(c, q, cx, cy);
      c.stroke();
      c.restore();
      c.strokeStyle = Painter.gray(lit, 0.6);
      c.translate(edge * 0.75, edge * 0.75);
      this.path(c, q, cx, cy);
      c.stroke();
      c.restore();
    });
    // Altta kalan eski çizgileri sil: parça üstte duruyor
    if (fill > 0.8) {
      this.wrap(this.ink, cx, cy, rad, (c) => {
        this.path(c, q, cx, cy);
        c.fillStyle = '#000';
        c.fill();
      });
    }
    if (ink > 0) {
      const pts = [...q.c, q.c[0]];
      this.line(pts, inkW, ink, gap);
    }
  }

  /** Serpme benek / çakıl */
  specks(n, rMin, rMax, vals, a = 0.6) {
    for (let i = 0; i < n; i++) {
      const x = this.r(0, S);
      const y = this.r(0, S);
      const r = this.r(rMin, rMax);
      const v = this.pick(vals);
      const sx = this.r(0.7, 1.4);
      const an = this.r(0, 3);
      this.wrap(this.tone, x, y, r * 2, (c) => {
        c.rotate(an);
        c.scale(sx, 1 / sx);
        c.fillStyle = Painter.gray(v, a);
        c.beginPath();
        c.arc(0, 0, r, 0, 7);
        c.fill();
      });
    }
  }

  /** Mürekkep taraması (gölge çizgileri): küçük paralel çizgi demetleri */
  hatch(x, y, ang, n, len, step, w = 1.6, a = 0.35) {
    for (let i = 0; i < n; i++) {
      const o = (i - n / 2) * step;
      const l = len * this.r(0.6, 1.1);
      const cx = x + Math.cos(ang + Math.PI / 2) * o;
      const cy = y + Math.sin(ang + Math.PI / 2) * o;
      const dx = (Math.cos(ang) * l) / 2;
      const dy = (Math.sin(ang) * l) / 2;
      this.line([[cx - dx, cy - dy], [cx + dx, cy + dy]], w, a, 0.05);
    }
  }

  write(out, offset) {
    const a = this.tone.getImageData(0, 0, S, S).data;
    const b = this.ink.getImageData(0, 0, S, S).data;
    // Tuval üstten alta, doku alttan üste: satırları ters çevir
    for (let y = 0; y < S; y++) {
      let o = offset + (S - 1 - y) * S * 2;
      let i = y * S * 4;
      for (let x = 0; x < S; x++, i += 4, o += 2) {
        out[o] = a[i];
        out[o + 1] = b[i];
      }
    }
  }
}

const HALF = Math.PI / 2;

// ---------------- Katmanlar ----------------

// Düz boya: geniş, sakin fırça darbeleri
layer('plain', 3, (p) => {
  p.wash(14, 90, 200, 0.35, 0.3);
  p.brushes(60, 0.35, 0.4, 190, 34, 0.32, 0.16);
  p.brushes(24, 0.35, 0.3, 120, 12, 0.6, 0.14);
});

// Sıvalı duvar: fırça izleri, çatlaklar, dökülen yerde tuğla
layer('plaster', 4, (p) => {
  p.wash(18, 80, 190, 0.4, 0.32);
  p.brushes(80, 0.1, 0.5, 150, 30, 0.34, 0.16);
  p.brushes(30, HALF, 0.2, 130, 10, -0.5, 0.12); // akmış yağmur izi
  // Mala izleri: iç içe yaylar (dökük sıva ayrı süstür, Dressing.js: tekrar eden leke göze batmasın)
  for (let i = 0; i < 9; i++) {
    const x = p.r(0, S);
    const y = p.r(0, S);
    const r = p.r(26, 62);
    const a0 = p.r(0, 6.28);
    for (let k = 0; k < 3; k++) {
      const pts = [];
      for (let q = 0; q <= 8; q++) pts.push([x + Math.cos(a0 + q * 0.2) * (r - k * 8), y + Math.sin(a0 + q * 0.2) * (r - k * 8) * 0.7]);
      p.line(pts, 2.2 - k * 0.4, 0.3 - k * 0.06, 0.12);
    }
  }
  // Küçük sıva kabarıkları ve çentikler
  for (let i = 0; i < 16; i++) p.blob(p.r(0, S), p.r(0, S), p.r(5, 15), p.rnd() < 0.5 ? 0.55 : -0.5, 0.5);
  p.crack(300, 400, -0.6, 120);
  p.crack(180, 90, 1.1, 90, 2);
  p.crack(470, 300, 2.2, 70, 2);
  p.hatch(60, 470, -0.8, 6, 34, 8);
  p.hatch(330, 40, -0.8, 5, 30, 8);
});

// Tuğla duvar: iri, yuvarlak köşeli tuğlalar
layer('brick', 2.4, (p) => {
  p.tone.fillStyle = Painter.gray(-0.5);
  p.tone.fillRect(0, 0, S, S);
  p.brushes(40, 0, 0.3, 100, 14, 0.3, 0.2);
  const rows = 8;
  const cols = 4;
  const h = S / rows;
  const w = S / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * w + (r % 2 ? w / 2 : 0);
      const y = r * h;
      const q = p.roughRect(x + 5, y + 5, x + w - 5, y + h - 5, 2.4, 9);
      p.chunk(q, p.r(-0.16, 0.22), { edge: 3.6, inkW: 2.4, ink: 0.62, gap: 0.2 });
      if (p.rnd() < 0.5) p.brush(x + w / 2, y + h / 2, p.r(-0.1, 0.1), w * 0.6, 14, p.r(-0.3, 0.4), 0.28);
      if (p.rnd() < 0.16) p.hatch(x + w * 0.7, y + h * 0.6, -0.8, 4, 22, 6, 1.5, 0.35);
    }
  }
  p.crack(140, 60, 1.2, 80, 2, 0.6);
});

// Kesme taş duvar (kule, sur): büyük bloklar
layer('stone', 3.2, (p) => {
  p.tone.fillStyle = Painter.gray(-0.55);
  p.tone.fillRect(0, 0, S, S);
  const rows = [96, 78, 100, 74, 90, 74];
  let y = 0;
  rows.forEach((h, r) => {
    let x = r % 2 ? -60 : 0;
    const end = x + S;
    while (x < end - 4) {
      let w = p.r(90, 168);
      if (end - x - w < 70) w = end - x;
      const q = p.roughRect(x + 4, y + 4, x + w - 4, y + h - 4, 4, 15);
      p.chunk(q, p.r(-0.14, 0.2), { edge: 6, inkW: 3, ink: 0.7, gap: 0.12 });
      for (let k = 0; k < 3; k++) p.brush(x + p.r(0.25, 0.75) * w, y + p.r(0.3, 0.7) * h, p.r(-0.5, 0.5), w * 0.45, 18, p.r(-0.28, 0.36), 0.26);
      if (p.rnd() < 0.35) p.hatch(x + w * 0.72, y + h * 0.7, -0.8, 5, 28, 7, 1.6, 0.4);
      if (p.rnd() < 0.3) p.crack(x + w * 0.3, y + 10, 1.2, h * 0.5, 2, 0.6);
      x += w;
    }
    y += h;
  });
  p.specks(40, 2, 5, [-0.5, 0.4], 0.4);
});

// Düzensiz kaldırım taşı
layer('paving', 3, (p) => {
  p.tone.fillStyle = Painter.gray(-0.45);
  p.tone.fillRect(0, 0, S, S);
  const n = 4;
  const c = S / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const ox = y % 2 ? c / 2 : 0;
      const q = p.roughRect(x * c + ox + 4, y * c + 4, x * c + ox + c - 4, y * c + c - 4, 3, 12);
      p.chunk(q, p.r(-0.08, 0.16), { edge: 4, inkW: 2.6, ink: 0.55, gap: 0.2 });
      p.brush(x * c + ox + c / 2, y * c + c / 2, p.r(0, 3), c * 0.7, 22, p.r(-0.25, 0.3), 0.26);
    }
  }
  p.specks(70, 1.5, 4, [-0.5, 0.35], 0.4);
  p.crack(90, 200, 0.6, 100, 2, 0.55);
  p.crack(380, 420, -0.8, 80, 2, 0.55);
});

/** Yatay tahtalar (ortak) */
function planks(p, rows, { nails = true, grain = 9, joint = true } = {}) {
  const h = S / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * h;
    const base = p.r(-0.16, 0.18);
    const cut = joint ? p.r(0.15, 0.85) * S : -999;
    const t = p.tone;
    t.fillStyle = Painter.gray(base, 0.85);
    t.fillRect(0, y, S, h);
    if (joint) {
      t.fillStyle = Painter.gray(base + p.r(-0.16, 0.16), 0.8);
      t.fillRect(0, y, cut, h);
    }
    // damar: uzun dalgalı çizgiler + budak
    for (let g = 0; g < grain; g++) {
      const gy = y + p.r(0.12, 0.88) * h;
      p.brush(p.r(0, S), gy, p.r(-0.03, 0.03), p.r(140, 320), p.r(3, 12), p.r(-0.5, 0.42), 0.34, 0.03);
    }
    if (p.rnd() < 0.55) {
      const kx = p.r(40, S - 40);
      const ky = y + h * p.r(0.35, 0.65);
      for (let k = 3; k >= 1; k--) {
        p.wrap(p.ink, kx, ky, 40, (c) => {
          c.strokeStyle = `rgba(255,255,255,${0.28 + 0.12 * (3 - k)})`;
          c.lineWidth = 1.8;
          c.beginPath();
          c.ellipse(0, 0, k * 9, k * 4.4 * Math.min(1, h / 80), 0, 0, 7);
          c.stroke();
        });
      }
      p.blob(kx, ky, 18, -0.6, 0.5);
    }
    // ışık (üst kenar) ve gölge (alt kenar)
    t.fillStyle = Painter.gray(0.6, 0.42);
    t.fillRect(0, y + 3, S, 4);
    t.fillStyle = Painter.gray(-0.75, 0.55);
    t.fillRect(0, y + h - 7, S, 7);
    p.line([[0, y], [S, y + p.r(-1, 1)]], 3.4, 0.82, 0.05);
    if (joint) {
      p.line([[cut, y + 2], [cut + p.r(-2, 2), y + h - 2]], 3, 0.8);
      if (nails) for (const dx of [-12, 12]) for (const dy of [0.27, 0.73]) {
        p.wrap(p.ink, cut + dx, y + h * dy, 6, (c) => {
          c.fillStyle = 'rgba(255,255,255,0.85)';
          c.beginPath();
          c.arc(0, 0, 3.2, 0, 7);
          c.fill();
        });
        p.blob(cut + dx + 2, y + h * dy + 3, 6, 0.7, 0.6);
      }
    }
  }
}

layer('planks', 2, (p) => planks(p, 5));
// Tek parça ahşap (mobilya, kiriş)
layer('wood', 1.6, (p) => {
  p.wash(8, 80, 160, 0.3, 0.3);
  for (let g = 0; g < 70; g++) p.brush(p.r(0, S), p.r(0, S), p.r(-0.03, 0.03), p.r(160, 420), p.r(3, 16), p.r(-0.48, 0.42), 0.26, 0.03);
  for (let i = 0; i < 9; i++) {
    const y = p.r(0, S);
    const pts = [];
    for (let x = 0; x <= S; x += 32) pts.push([x, y + Math.sin((x / S) * Math.PI * 2 + i) * p.r(5, 9)]);
    p.line(pts, 1.8, 0.4, 0.3);
  }
});

// Tahta sandık (yüze oturtulur): çerçeve + çapraz kuşak + çiviler
layer('crate', 1, (p) => {
  planks(p, 6, { joint: false, nails: false, grain: 7 });
  const t = p.tone;
  const F = 62;
  const beam = (pts, v) => {
    const q = { c: pts, r: 5 };
    p.chunk(q, v, { edge: 7, ink: 0.92, inkW: 5, gap: 0.03, lit: 0.6, dark: 0.7 });
  };
  t.fillStyle = Painter.gray(-0.8, 0.35);
  t.fillRect(0, 0, S, S);
  const d = 40;
  beam([[F - 18, F + d], [F + d, F - 18], [S - F + 18, S - F - d], [S - F - d, S - F + 18]], 0.02);
  beam([[2, 2], [S - 2, 2], [S - 2, F], [2, F]], 0.16);
  beam([[2, S - F], [S - 2, S - F], [S - 2, S - 2], [2, S - 2]], 0.08);
  beam([[2, 2], [F, 2], [F, S - 2], [2, S - 2]], 0.14);
  beam([[S - F, 2], [S - 2, 2], [S - 2, S - 2], [S - F, S - 2]], 0.06);
  for (let i = 0; i < 26; i++) {
    const side = i % 4;
    const u = p.r(30, S - 30);
    const v = p.r(14, F - 12);
    const x = side === 0 ? u : side === 1 ? u : side === 2 ? v : S - v;
    const y = side === 0 ? v : side === 1 ? S - v : u;
    p.brush(x, y, side < 2 ? 0 : HALF, p.r(60, 130), p.r(3, 8), p.r(-0.5, 0.4), 0.3, 0.02);
  }
  for (const x of [F / 2, S - F / 2]) for (const y of [F / 2, S - F / 2]) {
    p.ink.fillStyle = 'rgba(255,255,255,0.9)';
    p.ink.beginPath();
    p.ink.arc(x, y, 8, 0, 7);
    p.ink.fill();
    p.blob(x - 2, y - 3, 7, 0.9, 0.9);
  }
});

// Çimen: üst üste binen kısa fırça darbeleri
layer('grass', 3.4, (p) => {
  p.wash(26, 50, 150, 0.5, 0.4);
  for (let i = 0; i < 900; i++) {
    const x = p.r(0, S);
    const y = p.r(0, S);
    p.brush(x, y, -HALF + p.r(-0.6, 0.6), p.r(14, 34), p.r(3, 8), p.pick([-0.45, -0.3, -0.12, 0.16, 0.32, 0.5]), 0.34, 0.25);
  }
  for (let i = 0; i < 46; i++) {
    // ot tutamları: birkaç mürekkep çizgisi
    const x = p.r(0, S);
    const y = p.r(0, S);
    for (let k = -1; k <= 1; k++) p.line([[x + k * 5, y], [x + k * 9, y - p.r(12, 22)]], 2, 0.34);
  }
});

// Toprak yol
layer('dirt', 3, (p) => {
  p.wash(30, 40, 140, 0.42, 0.36);
  p.brushes(140, 0.1, 0.7, 90, 18, 0.36, 0.2);
  p.specks(90, 2, 6, [-0.55, -0.35, 0.4], 0.5);
  for (let i = 0; i < 26; i++) {
    const x = p.r(0, S);
    const y = p.r(0, S);
    const r = p.r(6, 15);
    const c = [];
    for (let k = 0; k < 7; k++) c.push([x + Math.cos((k / 7) * 6.28) * r * p.r(0.8, 1.2), y + Math.sin((k / 7) * 6.28) * r * 0.75 * p.r(0.8, 1.2)]);
    p.chunk({ c, r: 5 }, p.r(0, 0.35), { edge: 2.6, inkW: 2, ink: 0.6, gap: 0.1 });
  }
  for (let i = 0; i < 6; i++) p.crack(p.r(0, S), p.r(0, S), p.r(0, 6), p.r(30, 70), 1.8, 0.45);
});

// Kum: rüzgâr dalgaları
layer('sand', 3, (p) => {
  p.wash(26, 60, 150, 0.34, 0.34);
  for (let r = 0; r < 13; r++) {
    const y0 = (r / 13) * S + p.r(-10, 10);
    const ph = p.r(0, 6);
    for (let x = 0; x < S; x += 30) {
      if (p.rnd() < 0.2) continue;
      const y = y0 + Math.sin((x / S) * Math.PI * 4 + ph) * 9;
      p.brush(x, y, Math.cos((x / S) * Math.PI * 4 + ph) * 0.22, 54, 9, 0.42, 0.26, 0.05);
      p.brush(x, y + 9, Math.cos((x / S) * Math.PI * 4 + ph) * 0.22, 50, 6, -0.5, 0.24, 0.05);
    }
  }
  p.specks(130, 1.4, 4, [-0.7, 0.6], 0.5);
  for (let i = 0; i < 9; i++) {
    const x = p.r(0, S);
    const y = p.r(0, S);
    const q = p.roughRect(x - 9, y - 6, x + 9, y + 6, 3, 6);
    p.chunk(q, p.r(-0.3, 0.2), { edge: 2.4, ink: 0.6, inkW: 2, gap: 0.1 });
  }
});

// Asfalt
layer('asphalt', 4, (p) => {
  p.wash(24, 60, 170, 0.36, 0.36);
  p.brushes(70, 0, 0.3, 150, 26, 0.24, 0.16);
  p.specks(420, 1.2, 3.2, [-0.5, 0.35, 0.55], 0.36);
  p.crack(60, 120, 0.4, 260, 2.6, 0.6);
  p.crack(330, 380, 2.6, 180, 2.2, 0.55);
  p.crack(420, 90, 1.4, 120, 2, 0.5);
  // yama
  const q = p.roughRect(250, 210, 380, 300, 6, 12);
  p.chunk(q, -0.25, { edge: 4, ink: 0.4, inkW: 2.2, gap: 0.25, fill: 0.6 });
  p.brush(312, 255, 0.1, 100, 40, -0.3, 0.3);
});

// Beton: büyük paneller, kalıp delikleri, lekeler
layer('concrete', 4, (p) => {
  p.wash(22, 70, 180, 0.34, 0.34);
  p.brushes(70, HALF, 0.4, 150, 26, 0.26, 0.15);
  p.specks(120, 1.2, 3.4, [-0.5, 0.35], 0.35);
  for (const y of [0, S / 2]) {
    p.line([[0, y], [S, y]], 3, 0.62, 0.08);
    p.tone.fillStyle = Painter.gray(0.5, 0.35);
    p.tone.fillRect(0, y + 3, S, 4);
  }
  for (const [x, a, b] of [[0, 0, S / 2], [S / 2, 0, S / 2], [S / 4, S / 2, S], [(S * 3) / 4, S / 2, S]]) p.line([[x, a], [x, b]], 3, 0.6, 0.08);
  for (const x of [36, S / 2 - 36, S / 2 + 36, S - 36]) for (const y of [36, S / 2 - 36]) {
    p.blob(x, y, 9, -0.8, 0.8);
    p.wrap(p.ink, x, y, 9, (c) => {
      c.strokeStyle = 'rgba(255,255,255,0.45)';
      c.lineWidth = 1.8;
      c.beginPath();
      c.arc(0, 0, 6, 0, 7);
      c.stroke();
    });
  }
  p.crack(150, 300, 1, 130, 2.2, 0.55);
  p.crack(400, 440, -1.2, 90, 2, 0.5);
  p.hatch(440, 210, -0.8, 6, 34, 8, 1.6, 0.35);
});

// Seramik karo
layer('tile', 2, (p) => {
  p.tone.fillStyle = Painter.gray(-0.35);
  p.tone.fillRect(0, 0, S, S);
  const n = 4;
  const c = S / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const q = p.roughRect(x * c + 4, y * c + 4, x * c + c - 4, y * c + c - 4, 1.4, 9);
      p.chunk(q, p.r(0, 0.14), { edge: 3, ink: 0.4, inkW: 2, gap: 0.3, dark: 0.35 });
      if (p.rnd() < 0.6) p.brush(x * c + c * 0.42, y * c + c * 0.4, -0.8, c * 0.5, 9, 0.75, 0.32, 0.02); // parlama
    }
  }
});

// Metal levha: perçinler, çizikler
layer('metal', 2, (p) => {
  p.wash(12, 80, 180, 0.3, 0.3);
  p.brushes(70, 0.05, 0.12, 220, 16, 0.32, 0.16);
  for (const v of [0, S / 2]) {
    p.line([[0, v], [S, v]], 3.4, 0.8, 0.03);
    p.line([[v, 0], [v, S]], 3.4, 0.8, 0.03);
    p.tone.fillStyle = Painter.gray(0.75, 0.42);
    p.tone.fillRect(0, v + 3, S, 5);
    p.tone.fillRect(v + 3, 0, 4, S);
    p.tone.fillStyle = Painter.gray(-0.6, 0.4);
    p.tone.fillRect(0, (v + S - 8) % S, S, 7);
  }
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) for (const [dx, dy] of [[24, 24], [S / 2 - 24, 24], [24, S / 2 - 24], [S / 2 - 24, S / 2 - 24]]) {
    const cx = (x * S) / 2 + dx;
    const cy = (y * S) / 2 + dy;
    p.wrap(p.ink, cx, cy, 10, (c) => {
      c.strokeStyle = 'rgba(255,255,255,0.75)';
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, 7, 0, 7);
      c.stroke();
    });
    p.blob(cx - 2, cy - 2, 7, 0.9, 0.9);
  }
  for (let i = 0; i < 12; i++) {
    const x = p.r(0, S);
    const y = p.r(0, S);
    const a = p.r(-0.6, 0.2);
    const l = p.r(20, 60);
    p.line([[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], 1.5, 0.35);
    p.brush(x + 6, y + 5, a, l, 3, 0.8, 0.45, 0.01);
  }
});

// Oluklu sac (konteyner, baraka)
layer('corrugated', 2, (p) => {
  const n = 12;
  const w = S / n;
  for (let i = 0; i < n; i++) {
    const g = p.tone.createLinearGradient(i * w, 0, (i + 1) * w, 0);
    g.addColorStop(0, Painter.gray(-0.62));
    g.addColorStop(0.18, Painter.gray(-0.2));
    g.addColorStop(0.42, Painter.gray(0.5));
    g.addColorStop(0.6, Painter.gray(0.14));
    g.addColorStop(0.85, Painter.gray(-0.1));
    g.addColorStop(1, Painter.gray(-0.62));
    p.tone.fillStyle = g;
    p.tone.fillRect(i * w, 0, w + 1, S);
    p.line([[i * w, 0], [i * w, S]], 2.8, 0.72, 0.05);
  }
  p.brushes(50, HALF, 0.08, 150, 9, 0.5, 0.2);
  for (let i = 0; i < 9; i++) p.brush(p.r(0, S), p.r(0, S), HALF, p.r(60, 150), p.r(12, 26), -0.55, 0.26, 0.03); // pas akıntısı
});

// Kiremit / pul çatı
layer('shingle', 2, (p) => {
  const rows = 8;
  const cols = 6;
  const h = S / rows;
  const w = S / cols;
  p.tone.fillStyle = Painter.gray(-0.5);
  p.tone.fillRect(0, 0, S, S);
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = 0; c < cols; c++) {
      const x = c * w + (r % 2 ? w / 2 : 0);
      const y = r * h;
      const q = { c: [[x + 2, y - 6], [x + w - 2, y - 6], [x + w - 2, y + h * 0.75], [x + w * 0.5, y + h * 1.06], [x + 2, y + h * 0.75]], r: 13 };
      p.chunk(q, p.r(-0.16, 0.2), { edge: 4.5, inkW: 3, ink: 0.75, gap: 0.06 });
      if (p.rnd() < 0.5) p.brush(x + w / 2, y + h * 0.4, HALF, h * 0.7, 9, p.r(-0.3, 0.45), 0.3);
    }
  }
});

// Yaprak kümesi
layer('leaves', 2.2, (p) => {
  p.tone.fillStyle = Painter.gray(-0.5);
  p.tone.fillRect(0, 0, S, S);
  p.wash(14, 60, 130, 0.4, 0.4);
  for (let pass = 0; pass < 3; pass++) {
    const n = [130, 120, 80][pass];
    for (let i = 0; i < n; i++) {
      const x = p.r(0, S);
      const y = p.r(0, S);
      const a = p.r(0, 6.28);
      const l = p.r(22, 40);
      const w = l * p.r(0.34, 0.5);
      const v = [-0.25, 0.08, 0.42][pass] + p.r(-0.12, 0.14);
      p.wrap(p.tone, x, y, l, (c) => {
        c.rotate(a);
        c.fillStyle = Painter.gray(v, 0.92);
        c.beginPath();
        c.moveTo(-l / 2, 0);
        c.quadraticCurveTo(0, -w, l / 2, 0);
        c.quadraticCurveTo(0, w, -l / 2, 0);
        c.fill();
        c.strokeStyle = Painter.gray(v - 0.3, 0.7);
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(-l / 2, 0);
        c.lineTo(l / 2, 0);
        c.stroke();
      });
      if (pass > 0 && p.rnd() < 0.55) {
        p.wrap(p.ink, x, y, l, (c) => {
          c.rotate(a);
          c.strokeStyle = 'rgba(255,255,255,0.42)';
          c.lineWidth = 1.7;
          c.beginPath();
          c.moveTo(-l / 2, 0);
          c.quadraticCurveTo(0, w, l / 2, 0);
          c.stroke();
        });
      }
    }
  }
});

// Kar
layer('snow', 4, (p) => {
  p.wash(26, 70, 170, 0.32, 0.36);
  for (let i = 0; i < 26; i++) p.brush(p.r(0, S), p.r(0, S), p.r(-0.25, 0.25), p.r(90, 220), p.r(16, 40), p.r(-0.36, 0.3), 0.22, 0.1);
  for (let i = 0; i < 12; i++) {
    const x = p.r(0, S);
    const y = p.r(0, S);
    p.line([[x, y], [x + 20, y - 5], [x + 44, y - 4], [x + 62, y + 3]], 1.8, 0.26, 0.1);
  }
  p.specks(46, 1.5, 3.5, [0.8], 0.7);
});

// Buz: saydam yüzeyler, beyaz çatlaklar
layer('ice', 3, (p) => {
  p.wash(16, 70, 170, 0.45, 0.4);
  for (let i = 0; i < 13; i++) {
    const c = [];
    const x = p.r(0, S);
    const y = p.r(0, S);
    const r = p.r(50, 110);
    const n = p.i(4, 6);
    for (let k = 0; k < n; k++) c.push([x + Math.cos((k / n) * 6.28 + i) * r * p.r(0.7, 1.2), y + Math.sin((k / n) * 6.28 + i) * r * p.r(0.6, 1.1)]);
    const q = { c, r: 3 };
    p.wrap(p.tone, x, y, r * 1.4, (g) => {
      p.path(g, q, x, y);
      g.fillStyle = Painter.gray(i % 2 ? 0.5 : -0.42, 0.42);
      g.fill();
      g.strokeStyle = Painter.gray(0.95, 0.6);
      g.lineWidth = 2.4;
      g.stroke();
    });
  }
  for (let i = 0; i < 15; i++) p.brush(p.r(0, S), p.r(0, S), -0.8, p.r(70, 200), p.r(6, 22), 1, 0.42, 0.02);
  for (let i = 0; i < 7; i++) p.crack(p.r(0, S), p.r(0, S), p.r(0, 6), p.r(80, 190), 2.2, 0.5);
  for (let i = 0; i < 9; i++) {
    // yıldız parıltısı
    const x = p.r(0, S);
    const y = p.r(0, S);
    p.brush(x, y, 0, 26, 3, 1, 0.8, 0);
    p.brush(x, y, HALF, 26, 3, 1, 0.8, 0);
  }
});

// Kumaş (çadır, kum torbası, kanepe, halı): dokuma + dikiş
layer('fabric', 1.4, (p) => {
  p.wash(14, 70, 150, 0.4, 0.34);
  const t = p.tone;
  for (let i = 0; i < 64; i++) {
    const o = (i / 64) * S;
    t.fillStyle = Painter.gray(i % 2 ? 0.4 : -0.4, 0.16);
    t.fillRect(0, o, S, S / 64);
    t.fillRect(o, 0, S / 64, S);
  }
  for (let i = 0; i < 10; i++) p.brush(p.r(0, S), p.r(0, S), p.r(0.9, 1.5), p.r(140, 260), p.r(16, 34), p.r(-0.5, 0.45), 0.24, 0.12);
  for (const y of [24, S / 2 + 24]) {
    for (let x = 6; x < S; x += 30) p.line([[x, y], [x + 17, y + p.r(-1, 1)]], 2.6, 0.6);
  }
});

// Halı: ilmek noktaları
layer('carpet', 1.6, (p) => {
  p.wash(16, 60, 140, 0.34, 0.34);
  for (let y = 0; y < S; y += 16) for (let x = 0; x < S; x += 16) {
    const v = p.r(-0.34, 0.38);
    p.tone.fillStyle = Painter.gray(v, 0.42);
    p.tone.beginPath();
    p.tone.ellipse(x + 8 + (y % 32 ? 8 : 0), y + 8, 7, 5, 0, 0, 7);
    p.tone.fill();
  }
  p.brushes(20, 0.2, 0.8, 120, 26, 0.3, 0.14);
});

// Saman
layer('hay', 1.6, (p) => {
  p.tone.fillStyle = Painter.gray(-0.4);
  p.tone.fillRect(0, 0, S, S);
  for (let i = 0; i < 620; i++) p.brush(p.r(0, S), p.r(0, S), p.pick([0, 0, 0.3, -0.3, 0.9]) + p.r(-0.2, 0.2), p.r(50, 130), p.r(3, 6), p.pick([-0.45, -0.1, 0.2, 0.45, 0.65]), 0.6, 0.06);
  for (let i = 0; i < 70; i++) {
    const x = p.r(0, S);
    const y = p.r(0, S);
    const a = p.r(-0.4, 0.4);
    const l = p.r(30, 80);
    p.line([[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], 1.8, 0.42, 0.1);
  }
});

// Kaya: kırık yüzeyler
layer('rock', 2.6, (p) => {
  p.wash(16, 60, 160, 0.4, 0.4);
  for (let i = 0; i < 46; i++) {
    const x = ((i % 7) + p.r(0, 1)) * (S / 7);
    const y = (Math.floor(i / 7) + p.r(0, 1)) * (S / 7);
    const r = i < 16 ? p.r(70, 110) : p.r(34, 74);
    const c = [];
    const n = p.i(4, 6);
    for (let k = 0; k < n; k++) c.push([x + Math.cos((k / n) * 6.28 + i) * r * p.r(0.65, 1.2), y + Math.sin((k / n) * 6.28 + i) * r * p.r(0.55, 1.05)]);
    p.chunk({ c, r: 9 }, p.r(-0.28, 0.3), { edge: 6, ink: 0.4, inkW: 2.6, gap: 0.4, fill: 0.5, lit: 0.6 });
  }
  for (let i = 0; i < 5; i++) p.crack(p.r(0, S), p.r(0, S), p.r(0, 6), p.r(60, 140), 2.6, 0.62);
  for (let i = 0; i < 6; i++) p.hatch(p.r(0, S), p.r(0, S), -0.8, 5, 30, 8, 1.7, 0.4);
});

// Bilim kurgu paneli
layer('tech', 3, (p) => {
  p.wash(12, 80, 180, 0.24, 0.3);
  p.brushes(40, 0, 0.1, 200, 20, 0.22, 0.14);
  const cells = [[0, 0, 256, 192], [256, 0, 256, 128], [256, 128, 128, 192], [384, 128, 128, 192], [0, 192, 256, 128], [0, 320, 176, 192], [176, 320, 336, 192]];
  cells.forEach(([x, y, w, h], i) => {
    const q = p.roughRect(x + 5, y + 5, x + w - 5, y + h - 5, 1, 16);
    p.chunk(q, p.r(-0.1, 0.16), { edge: 4.5, ink: 0.72, inkW: 3, gap: 0.03, fill: 0.55 });
    for (const [dx, dy] of [[18, 18], [w - 18, 18], [18, h - 18], [w - 18, h - 18]]) {
      p.ink.fillStyle = 'rgba(255,255,255,0.65)';
      p.ink.beginPath();
      p.ink.arc(x + dx, y + dy, 3.2, 0, 7);
      p.ink.fill();
    }
    if (i === 1 || i === 6) {
      // havalandırma ızgarası
      for (let k = 0; k < 5; k++) {
        const yy = y + h * 0.3 + k * 13;
        p.line([[x + w * 0.3, yy], [x + w * 0.7, yy]], 5, 0.75);
        p.tone.fillStyle = Painter.gray(0.7, 0.5);
        p.tone.fillRect(x + w * 0.3, yy + 4, w * 0.4, 3);
      }
    }
    if (i === 0 || i === 5) p.line([[x + 34, y + h - 40], [x + w * 0.45, y + h - 40], [x + w * 0.6, y + h - 66], [x + w - 34, y + h - 66]], 2.4, 0.5);
  });
});

/** Pencere (yüze oturtulur): kalın çerçeve, bölmeler, camda çapraz yansıma */
function windowPane(p, cols, rows) {
  const t = p.tone;
  const F = 34;
  t.fillStyle = Painter.gray(0.5);
  t.fillRect(0, 0, S, S);
  const w = (S - F * (cols + 1)) / cols;
  const h = (S - F * (rows + 1)) / rows;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = F + c * (w + F);
      const y = F + r * (h + F);
      const g = t.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, Painter.gray(-0.62));
      g.addColorStop(1, Painter.gray(-0.18));
      t.fillStyle = g;
      t.fillRect(x, y, w, h);
      t.save();
      t.beginPath();
      t.rect(x, y, w, h);
      t.clip();
      for (const [o, ww, a] of [[0.1, 0.24, 0.5], [0.46, 0.1, 0.42]]) {
        t.fillStyle = Painter.gray(0.7, a);
        t.beginPath();
        t.moveTo(x + w * (o + 0.3), y);
        t.lineTo(x + w * (o + 0.3 + ww), y);
        t.lineTo(x + w * (o + ww - 0.1), y + h);
        t.lineTo(x + w * (o - 0.1), y + h);
        t.fill();
      }
      t.fillStyle = Painter.gray(-0.95, 0.5);
      t.fillRect(x, y, w, 13);
      t.fillRect(x, y, 10, h);
      t.restore();
      p.line([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 6, 0.95, 0);
    }
  }
  p.brushes(20, 0, 1.6, 90, 8, 0.4, 0.12);
  p.line([[4, 4], [S - 4, 4], [S - 4, S - 4], [4, S - 4], [4, 4]], 9, 1, 0);
}
layer('window', 1, (p) => windowPane(p, 2, 2));
layer('shopwindow', 1, (p) => windowPane(p, 3, 1));

// Kapı (yüze oturtulur)
layer('door', 1, (p) => {
  for (let g = 0; g < 60; g++) p.brush(p.r(0, S), p.r(0, S), HALF, p.r(140, 340), p.r(4, 14), p.r(-0.42, 0.36), 0.28, 0.02);
  const panel = (x0, y0, x1, y1) => {
    p.chunk(p.roughRect(x0, y0, x1, y1, 2, 8), -0.26, { edge: 9, ink: 0.85, inkW: 5, gap: 0.02, lit: -0.7, dark: -0.6, fill: 0.7 });
  };
  panel(70, 50, 236, 220);
  panel(276, 50, 442, 220);
  panel(70, 268, 236, 462);
  panel(276, 268, 442, 462);
  p.ink.fillStyle = 'rgba(255,255,255,1)';
  p.ink.beginPath();
  p.ink.arc(470, 262, 17, 0, 7);
  p.ink.fill();
  p.ink.fillStyle = 'rgba(0,0,0,1)';
  p.ink.beginPath();
  p.ink.arc(470, 262, 11, 0, 7);
  p.ink.fill();
  p.blob(468, 258, 14, 1, 1);
  p.line([[5, 5], [S - 5, 5], [S - 5, S - 5], [5, S - 5], [5, 5]], 11, 1, 0);
});

// Uzak bina cephesi: sıra sıra pencere
layer('facade', 9, (p) => {
  p.wash(14, 70, 160, 0.3, 0.34);
  p.brushes(40, 0, 0.3, 150, 24, 0.24, 0.14);
  const n = 4;
  const c = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const x0 = x * c + 28;
    const y0 = y * c + 24;
    const lit = p.rnd() < 0.25;
    p.tone.fillStyle = Painter.gray(lit ? 0.75 : -0.72);
    p.tone.fillRect(x0, y0, c - 56, c - 46);
    p.tone.fillStyle = Painter.gray(lit ? 0.95 : -0.35, 0.7);
    p.tone.fillRect(x0, y0 + (c - 46) * 0.5, c - 56, (c - 46) * 0.5);
    p.line([[x0, y0], [x0 + c - 56, y0], [x0 + c - 56, y0 + c - 46], [x0, y0 + c - 46], [x0, y0]], 3.4, 0.7, 0.06);
    p.line([[x0 + (c - 56) / 2, y0], [x0 + (c - 56) / 2, y0 + c - 46]], 2.4, 0.6, 0.1);
    p.tone.fillStyle = Painter.gray(0.6, 0.7);
    p.tone.fillRect(x0 - 7, y0 + c - 45, c - 42, 8);
    p.line([[x0 - 7, y0 + c - 36], [x0 + c - 49, y0 + c - 36]], 2.6, 0.6);
    // Işıklı pencerede hayat var: perdeler, kayıt, saksı ya da birinin gölgesi (koyu yerler gece parlamaz)
    if (lit) {
      const w = c - 56;
      const h = c - 46;
      p.tone.fillStyle = Painter.gray(0.67, 0.95); // perde de içeriden aydınlanır, camdan biraz koyu
      for (const s of [0, 1]) {
        p.tone.beginPath();
        p.tone.moveTo(x0 + s * w, y0);
        p.tone.lineTo(x0 + (s ? w - w * 0.32 : w * 0.32), y0);
        p.tone.quadraticCurveTo(x0 + (s ? w - w * 0.3 : w * 0.3), y0 + h * 0.5, x0 + (s ? w - w * 0.1 : w * 0.1), y0 + h * 0.78);
        p.tone.lineTo(x0 + s * w, y0 + h);
        p.tone.fill();
        for (let i = 1; i < 4; i++) p.line([[x0 + (s ? w - i * w * 0.075 : i * w * 0.075), y0 + 2], [x0 + (s ? w - i * w * 0.05 : i * w * 0.05), y0 + h * 0.72]], 1.5, 0.45);
      }
      p.line([[x0, y0 + h * 0.36], [x0 + w, y0 + h * 0.36]], 3.2, 0.8, 0.05);
      p.tone.fillStyle = Painter.gray(-0.5, 0.95);
      if (p.rnd() < 0.5) {
        // pencere önünde biri
        const m = x0 + w * p.r(0.4, 0.6);
        p.tone.beginPath();
        p.tone.arc(m, y0 + h * 0.6, w * 0.1, 0, 7);
        p.tone.fill();
        p.tone.beginPath();
        p.tone.ellipse(m, y0 + h * 1.02, w * 0.2, h * 0.32, 0, Math.PI, 0);
        p.tone.fill();
      } else {
        const m = x0 + w * p.r(0.35, 0.65);
        p.tone.fillRect(m - 8, y0 + h - 17, 16, 17);
        for (let i = -1; i < 2; i++) {
          p.tone.beginPath();
          p.tone.ellipse(m + i * 8, y0 + h - 25, 5, 11, i * 0.5, 0, 7);
          p.tone.fill();
        }
      }
    }
  }
});

// Su: hücre hücre ışık ağı (shader iki kez kaydırıp animasyon yapar)
layer('water', 4, (p) => {
  p.tone.fillStyle = Painter.gray(-0.3);
  p.tone.fillRect(0, 0, S, S);
  // döşenebilir Voronoi kenarları
  const pts = [];
  const n = 5;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) pts.push([((x + p.r(0.12, 0.88)) / n) * S, ((y + p.r(0.12, 0.88)) / n) * S]);
  const img = p.tone.getImageData(0, 0, S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let a = 1e9;
    let b = 1e9;
    for (const [px, py] of pts) {
      let dx = Math.abs(px - x);
      let dy = Math.abs(py - y);
      if (dx > S / 2) dx = S - dx;
      if (dy > S / 2) dy = S - dy;
      const d = dx * dx + dy * dy;
      if (d < a) {
        b = a;
        a = d;
      } else if (d < b) b = d;
    }
    const e = Math.sqrt(b) - Math.sqrt(a);
    const v = Math.max(0, 1 - e / 15);
    const g = 100 + 155 * Math.min(1, v * v * 1.4);
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
  }
  p.tone.putImageData(img, 0, 0);
});

// Kitap sırtı / kâğıt tabakaları (dev oda)
layer('pages', 1.2, (p) => {
  p.wash(10, 80, 160, 0.2, 0.3);
  for (let y = 0; y < S; y += 9) {
    p.tone.fillStyle = Painter.gray(p.r(-0.35, 0.3), 0.4);
    p.tone.fillRect(0, y, S, 5);
    if (p.rnd() < 0.3) p.line([[0, y], [S, y + p.r(-1, 1)]], 1.6, 0.34, 0.3);
  }
});

// Yumuşak gürültü: büyük ölçekli renk dalgalanması ve elle çizilmiş kenar titremesi için
// Çocuk odası duvar kâğıdı: soluk şeritler, yıldızlar, bulutlar
layer('wallpaper', 5, (p) => {
  p.wash(14, 90, 190, 0.2, 0.3);
  for (let i = 0; i < 8; i++) {
    p.tone.fillStyle = Painter.gray(i % 2 ? 0.16 : -0.14, 0.7);
    p.tone.fillRect((i * S) / 8, 0, S / 8, S);
    p.line([[(i * S) / 8, 0], [(i * S) / 8, S]], 1.6, 0.22, 0.1);
  }
  p.brushes(50, HALF, 0.1, 160, 16, 0.24, 0.14);
  const star = (x, y, r, v) => {
    const c = [];
    const a0 = p.r(-0.3, 0.3);
    for (let k = 0; k < 10; k++) {
      const a = a0 - HALF + (k * Math.PI) / 5;
      const q = k % 2 ? r * 0.48 : r;
      c.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
    }
    p.chunk({ c, r: 4 }, v, { edge: 3, ink: 0.42, inkW: 2.4, gap: 0.06, lit: 0.4, dark: 0.3 });
  };
  const cloud = (x, y, r) => {
    const c = [];
    for (let k = 0; k < 22; k++) {
      const a = (k / 22) * Math.PI * 2;
      const b = 1 + 0.16 * Math.cos(a * 6);
      c.push([x + Math.cos(a) * r * 1.5 * b, y + Math.sin(a) * r * 0.8 * b]);
    }
    p.chunk({ c, r: 9 }, 0.62, { edge: 4, ink: 0.4, inkW: 2.4, gap: 0.06, dark: 0.3 });
  };
  for (const [x, y, r, v] of [[64, 70, 30, 0.6], [320, 40, 20, -0.42], [448, 190, 32, 0.6], [190, 250, 22, -0.42], [66, 360, 30, 0.6], [320, 420, 30, 0.6], [450, 450, 18, -0.42]]) star(x, y, r, v);
  for (const [x, y, r] of [[200, 120, 36], [390, 312, 34], [150, 468, 32]]) cloud(x, y, r);
});

// Uzay istasyonu / fabrika duvarı: büyük, sakin paneller; perçin, uyarı şeridi, kapak
layer('panel', 4, (p) => {
  p.wash(14, 90, 190, 0.26, 0.32);
  p.brushes(50, HALF, 0.1, 190, 24, 0.24, 0.13);
  for (const [x, y, w, h, kind] of [[0, 0, 256, 352, 0], [256, 0, 256, 352, 1], [0, 352, 512, 160, 2]]) {
    const q = p.roughRect(x + 6, y + 6, x + w - 6, y + h - 6, 1, 26);
    p.chunk(q, kind === 2 ? -0.24 : p.r(0, 0.12), { edge: 6, ink: 0.72, inkW: 3.2, gap: 0.03, fill: 0.5 });
    for (const [dx, dy] of [[26, 26], [w - 26, 26], [26, h - 26], [w - 26, h - 26]]) {
      p.blob(x + dx, y + dy, 9, 0.7, 0.7);
      p.line([[x + dx - 4, y + dy - 3], [x + dx + 4, y + dy + 3]], 2.4, 0.6);
      p.wrap(p.ink, x + dx, y + dy, 10, (c) => {
        c.strokeStyle = 'rgba(255,255,255,0.55)';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(0, 0, 7, 0, 7);
        c.stroke();
      });
    }
    if (kind === 1) {
      const v = p.roughRect(x + 70, y + 96, x + w - 70, y + 190, 1.5, 14);
      p.chunk(v, -0.3, { edge: 5, ink: 0.7, inkW: 2.8, gap: 0.02 });
      for (let k = 0; k < 5; k++) p.line([[x + 88, y + 112 + k * 15], [x + w - 88, y + 112 + k * 15]], 4, 0.6);
    }
    if (kind === 2) for (let k = 0; k < 16; k++) {
      p.wrap(p.tone, k * 32, y + 80, 60, (c) => {
        c.fillStyle = Painter.gray(k % 2 ? 0.34 : -0.4, 0.55);
        c.beginPath();
        for (const [a, b] of [[-14, 16], [6, -16], [38, -16], [18, 16]]) c.lineTo(a, b);
        c.fill();
      });
    }
  }
  p.hatch(60, 280, -0.8, 6, 34, 8, 1.8, 0.36);
  p.brush(130, 60, 0.05, 150, 10, 0.8, 0.4);
  p.brush(390, 40, 0.05, 130, 9, 0.8, 0.4);
});

layer('noise', 1, (p) => {
  p.wash(70, 40, 120, 1, 0.5);
  p.wash(160, 14, 46, 1, 0.34);
  p.ink.fillStyle = 'rgb(128,128,128)';
  p.ink.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const x = p.r(0, S);
    const y = p.r(0, S);
    const r = p.r(8, 34);
    const v = p.rnd() < 0.5 ? 0 : 255;
    p.wrap(p.ink, x, y, r, (c) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, `rgba(${v},${v},${v},0.5)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      c.fillStyle = g;
      c.fillRect(-r, -r, r * 2, r * 2);
    });
  }
});

export const LAYERS = PAINTERS.length;

let array = null;
const done = new Set();

/** Doku dizisi (ilk çağrıda oluşturulur; katmanlar istendikçe boyanır, bkz. ensureLayers) */
export function paintArray() {
  if (array) return array;
  array = new THREE.DataArrayTexture(new Uint8Array(S * S * 2 * LAYERS).fill(128), S, S, LAYERS);
  array.format = THREE.RGFormat;
  array.type = THREE.UnsignedByteType;
  array.colorSpace = THREE.NoColorSpace;
  array.wrapS = array.wrapT = THREE.RepeatWrapping;
  array.minFilter = THREE.LinearMipmapLinearFilter;
  array.magFilter = THREE.LinearFilter;
  array.generateMipmaps = true;
  array.anisotropy = 4;
  array.unpackAlignment = 1;
  array.needsUpdate = true;
  return array;
}

/** İstenen katmanları boya (boyanmış olanlar atlanır). Açılışı uzatmamak için harita yüklenirken çağrılır. */
export function ensureLayers(names) {
  const tex = paintArray();
  let any = false;
  for (const n of names) {
    const id = typeof n === 'number' ? n : TEX[n];
    if (id === undefined || done.has(id)) continue;
    done.add(id);
    const p = new Painter(id + 1);
    PAINTERS[id](p);
    p.write(tex.image.data, id * S * S * 2);
    any = true;
  }
  if (any) tex.needsUpdate = true;
}

/** Geliştirme: bir katmanı tuvale çiz (dokulara bakmak için) */
export function previewLayer(id, tint = [200, 150, 100]) {
  ensureLayers([id]);
  const n = typeof id === 'number' ? id : TEX[id];
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const d = paintArray().image.data;
  const o = n * S * S * 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const s = o + ((S - 1 - y) * S + x) * 2;
    const t = d[s] / 127.5 - 1;
    const k = d[s + 1] / 255;
    const i = (y * S + x) * 4;
    for (let j = 0; j < 3; j++) {
      let v = tint[j];
      v = t < 0 ? v * (1 + t * [0.62, 0.6, 0.48][j]) : v + (255 - v) * t * [0.55, 0.5, 0.4][j];
      v = v * (1 - k * 0.78);
      img.data[i + j] = v;
    }
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
