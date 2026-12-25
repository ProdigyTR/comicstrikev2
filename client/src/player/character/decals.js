import * as THREE from 'three';

// ======================================================================
// Kıyafetin üstüne elle çizilmiş ayrıntılar: kumaş kıvrımları, dikişler, cep çizgileri, tarama gölgeler.
// Tek tuval: sol yarı ÖNDEN (-Z), sağ yarı ARKADAN görünüş; dinlenme pozundaki gövdeye düz izdüşümle basılır.
//   R = ton (128 nötr)   G = mürekkep   B = açık renkli dikiş ipi
// 1024 × 1024 → yarım = 1.1 m × 1.9 m (512 × 1024). Kafa bölgesi: solda yüz çizgileri, sağda kuru kafa çatlakları.
// ======================================================================

export const DECAL_W = 1.1;
export const DECAL_H = 1.9;
const S = 1024;
let tex = null;

export function decalTexture() {
  if (tex) return tex;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.lineCap = g.lineJoin = 'round';
    return g;
  };
  const tone = mk();
  tone.fillStyle = 'rgb(128,128,128)';
  tone.fillRect(0, 0, S, S);
  const ink = mk();
  ink.fillStyle = '#000';
  ink.fillRect(0, 0, S, S);
  const thread = mk();
  thread.fillStyle = '#000';
  thread.fillRect(0, 0, S, S);

  let seed = 5;
  const rnd = (a = 0, b = 1) => {
    seed = (seed * 16807) % 2147483647;
    return a + (seed / 2147483647) * (b - a);
  };
  let side = 0; // 0 ön, 1 arka
  const X = (x) => ((x + DECAL_W / 2) / DECAL_W) * (S / 2) + (side * S) / 2;
  const Yy = (y) => (1 - y / DECAL_H) * S;
  const M = S / DECAL_H; // piksel / metre (düşey; yatay ~aynı: 465 / 539)

  /** Uçları incelen mürekkep çizgisi: a → c → b eğrisi (metre) */
  const stroke = (g, a, c, b, w, alpha = 1, color = '#fff') => {
    const n = 14;
    const L = [];
    const R = [];
    const ax = X(a[0]), ay = Yy(a[1]), cx = X(c[0]), cy = Yy(c[1]), bx = X(b[0]), by = Yy(b[1]);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      const x = u * u * ax + 2 * u * t * cx + t * t * bx;
      const y = u * u * ay + 2 * u * t * cy + t * t * by;
      const dx = 2 * u * (cx - ax) + 2 * t * (bx - cx);
      const dy = 2 * u * (cy - ay) + 2 * t * (by - cy);
      const l = Math.hypot(dx, dy) || 1;
      const h = (w / 2) * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12)) ** 0.8);
      L.push([x - (dy / l) * h, y + (dx / l) * h]);
      R.push([x + (dy / l) * h, y - (dx / l) * h]);
    }
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    [...L, ...R.reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
    g.globalAlpha = 1;
  };
  /** Kıvrım: koyu çizgi + altında ışık, üstünde gölge fırçası */
  const fold = (a, c, b, w = 4.5, k = 0.85) => {
    stroke(ink, a, c, b, w, k);
    const o = 0.012;
    stroke(tone, [a[0], a[1] - o], [c[0], c[1] - o], [b[0], b[1] - o], w * 3.4, 0.5, 'rgb(205,205,205)');
    stroke(tone, [a[0], a[1] + o * 0.9], [c[0], c[1] + o * 0.9], [b[0], b[1] + o * 0.9], w * 3, 0.5, 'rgb(58,58,58)');
  };
  const line = (pts, w = 3, alpha = 0.7) => {
    ink.globalAlpha = alpha;
    ink.strokeStyle = '#fff';
    ink.lineWidth = w;
    ink.beginPath();
    pts.forEach(([x, y], i) => (i ? ink.lineTo(X(x) + rnd(-0.8, 0.8), Yy(y) + rnd(-0.8, 0.8)) : ink.moveTo(X(x), Yy(y))));
    ink.stroke();
    ink.globalAlpha = 1;
  };
  /** Dikiş: açık renkli kesik çizgi */
  const stitch = (pts, w = 2.6, dash = 8, gap = 6) => {
    thread.setLineDash([dash, gap]);
    thread.strokeStyle = '#fff';
    thread.lineWidth = w;
    thread.beginPath();
    pts.forEach(([x, y], i) => (i ? thread.lineTo(X(x), Yy(y)) : thread.moveTo(X(x), Yy(y))));
    thread.stroke();
    thread.setLineDash([]);
  };
  /** Tarama gölgesi: eğik ince çizgiler */
  const hatch = (x, y, w, h, n, slant = 0.03, alpha = 0.42) => {
    for (let i = 0; i < n; i++) {
      const yy = y + (h * (i + rnd(-0.2, 0.2))) / n;
      const l = w * rnd(0.55, 1);
      stroke(ink, [x, yy], [x + l * 0.5, yy + slant * 0.4], [x + l, yy + slant], 2.7, alpha);
    }
  };
  const dab = (x, y, w, h, v, alpha = 0.5) => {
    const gx = X(x), gy = Yy(y);
    const r = tone.createRadialGradient(0, 0, 0, 0, 0, 1);
    r.addColorStop(0, `rgba(${v},${v},${v},${alpha})`);
    r.addColorStop(0.55, `rgba(${v},${v},${v},${alpha * 0.75})`);
    r.addColorStop(1, `rgba(${v},${v},${v},0)`);
    tone.save();
    tone.translate(gx, gy);
    tone.scale(w * M, h * M);
    tone.fillStyle = r;
    tone.fillRect(-1, -1, 2, 2);
    tone.restore();
  };

  for (side = 0; side < 2; side++) {
    const back = side === 1;
    for (const s of [1, -1]) {
      const lx = 0.1 * s;
      // --- Pantolon ---
      dab(lx + 0.012 * s, 0.64, 0.045, 0.12, 215, 0.5);
      dab(lx + 0.012 * s, 0.33, 0.035, 0.08, 212, 0.45);
      dab(0.02 * s, 0.68, 0.035, 0.16, 60, 0.5);
      hatch(s > 0 ? 0.012 : -0.056, 0.56, 0.044, 0.16, 8, 0.016 * s);
      // Kasık ve diz kıvrımları
      fold([0.025 * s, 0.735], [0.07 * s, 0.765], [0.13 * s, 0.79], 5);
      fold([0.03 * s, 0.7], [0.065 * s, 0.72], [0.105 * s, 0.725], 3.6, 0.7);
      for (const [y, l, b] of back ? [[0.49, 0.06, -0.016], [0.455, 0.066, 0.004], [0.42, 0.055, 0.016]] : [[0.535, 0.05, 0.016], [0.365, 0.055, -0.014], [0.345, 0.04, -0.01]])
        fold([lx - l * 0.9, y + rnd(-0.004, 0.004)], [lx, y + b], [lx + l * 0.8, y + rnd(-0.008, 0.008)], 4.4);
      // Postal üstünde yığılan paça
      fold([lx - 0.075, 0.275], [lx - 0.02, 0.255], [lx + 0.05, 0.28], 4.6);
      fold([lx + 0.075, 0.25], [lx + 0.02, 0.238], [lx - 0.04, 0.256], 4);
      fold([lx - 0.07 * s, 0.31], [lx, 0.292], [lx + 0.02 * s, 0.302], 3.4, 0.7);
      // Dikiş yerleri
      line([[lx + 0.062 * s, 0.77], [lx + 0.058 * s, 0.6], [lx + 0.05 * s, 0.5]], 2.6, 0.55);
      stitch([[lx + 0.05 * s, 0.77], [lx + 0.046 * s, 0.6], [lx + 0.04 * s, 0.52]]);
      if (back) {
        // Arka cepler
        const x0 = 0.045 * s, x1 = 0.128 * s;
        line([[x0, 0.79], [x0, 0.72], [(x0 + x1) / 2, 0.7], [x1, 0.72], [x1, 0.79], [x0, 0.79]], 3.4, 0.85);
        stitch([[x0 + 0.008 * s, 0.782], [x0 + 0.008 * s, 0.725], [(x0 + x1) / 2, 0.71], [x1 - 0.008 * s, 0.725], [x1 - 0.008 * s, 0.782]]);
      } else {
        // Yan cep ağzı
        stroke(ink, [0.09 * s, 0.815], [0.115 * s, 0.77], [0.165 * s, 0.755], 4.5, 0.9);
        stitch([[0.083 * s, 0.81], [0.108 * s, 0.762], [0.158 * s, 0.745]]);
      }
      // --- Kollar (dinlenmede dışa açık) ---
      const sa = Math.sin(0.44), ca = Math.cos(0.44);
      const at = (t, o) => [s * (0.24 + sa * t + ca * o), 1.215 - ca * t + sa * o];
      const af = (t, a, b, c, w, k) => fold(at(t, a), at(t + b, 0), at(t + c, a < 0 ? 0.045 : -0.045), w, k);
      af(0.2, -0.055, 0.012, -0.012, 4.4);
      af(0.235, 0.055, -0.012, 0.01, 4.6);
      af(0.275, -0.05, 0.012, 0.0, 4.2);
      af(0.1, -0.06, 0.02, -0.02, 3.6, 0.7);
      af(0.36, 0.05, -0.014, -0.02, 3.8, 0.8);
      af(0.385, -0.05, 0.01, 0.012, 3.6, 0.7);
      dab(...at(0.09, 0.02), 0.035, 0.06, 215, 0.5);
      dab(...at(0.32, 0.015), 0.03, 0.05, 212, 0.4);
      // Omuz dikişi
      line([at(0.035, -0.07), at(0.055, 0), at(0.035, 0.07)], 3, 0.6);
      stitch([at(0.047, -0.07), at(0.067, 0), at(0.047, 0.07)]);
    }
    if (!back) {
      // Fermuar payı, gömlek ve yelek
      line([[0, 0.82], [0.004, 0.74], [-0.004, 0.71]], 3.4, 0.8);
      stitch([[0.016, 0.82], [0.018, 0.75], [0.004, 0.722]]);
      fold([-0.15, 0.905], [-0.05, 0.888], [0.02, 0.9], 4);
      fold([0.15, 0.918], [0.08, 0.895], [0.01, 0.885], 3.8);
      stitch([[-0.2, 0.952], [-0.1, 0.948], [0, 0.946], [0.1, 0.948], [0.2, 0.952]]);
      stitch([[-0.05, 1.2], [-0.052, 1.06]]);
      stitch([[0.05, 1.2], [0.052, 1.06]]);
      line([[0, 1.235], [0.003, 1.05]], 3.4, 0.75);
      for (let y = 1.055; y < 1.23; y += 0.014) line([[-0.007, y], [0.007, y]], 2, 0.55);
      hatch(0.12, 1.05, 0.07, 0.07, 5, 0.012);
      hatch(-0.19, 1.05, 0.07, 0.07, 5, -0.012);
      dab(-0.09, 1.19, 0.05, 0.05, 205, 0.4);
      dab(0.09, 1.19, 0.05, 0.05, 205, 0.4);
      // Yüz: yanakta üç küçük çizgi, çene altı taraması
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) stroke(ink, [s * (0.118 + i * 0.013), 1.438 - i * 0.001], [s * (0.114 + i * 0.013), 1.428], [s * (0.112 + i * 0.013), 1.417], 2.6, 0.4);
      for (const s of [1, -1]) stroke(ink, [s * 0.02, 1.36], [s * 0.012, 1.352], [0, 1.35], 2.6, 0.32);
    } else {
      // Sırt çantası: kenar dikişleri, sarkma kıvrımları
      stitch([[-0.115, 0.98], [-0.118, 1.18], [-0.1, 1.215], [0.1, 1.215], [0.118, 1.18], [0.115, 0.98]]);
      stitch([[-0.085, 1.062], [0.085, 1.062]]);
      line([[-0.088, 1.05], [0.088, 1.05]], 3, 0.75);
      stitch([[-0.09, 1.186], [0.09, 1.186]]);
      fold([-0.12, 1.12], [-0.08, 1.105], [-0.06, 1.12], 3.8);
      fold([0.12, 1.1], [0.085, 1.09], [0.065, 1.1], 3.8);
      fold([-0.16, 0.9], [-0.05, 0.882], [0.03, 0.896], 4);
      fold([0.16, 0.905], [0.07, 0.888], [0.0, 0.88], 3.6);
      hatch(-0.105, 0.985, 0.05, 0.05, 5, 0.01);
      // Kuru kafa: çatlaklar, şakak taraması
      const crack = (p) => {
        for (let i = 0; i < p.length - 1; i++) stroke(ink, p[i], [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2], p[i + 1], 4.6 - i * 0.8, 0.85);
      };
      crack([[0.05, 1.735], [0.066, 1.705], [0.05, 1.685], [0.075, 1.66], [0.068, 1.64]]);
      crack([[0.066, 1.705], [0.095, 1.695], [0.105, 1.675]]);
      crack([[-0.12, 1.42], [-0.105, 1.405], [-0.113, 1.388]]);
      for (const s of [1, -1]) for (let i = 0; i < 4; i++) stroke(ink, [s * (0.128 + i * 0.011), 1.45], [s * (0.122 + i * 0.011), 1.435], [s * (0.112 + i * 0.01), 1.418], 2.8, 0.5);
    }
  }

  const out = tone.getImageData(0, 0, S, S);
  const b = ink.getImageData(0, 0, S, S).data;
  const c = thread.getImageData(0, 0, S, S).data;
  for (let i = 0; i < b.length; i += 4) {
    out.data[i + 1] = b[i];
    out.data[i + 2] = c[i];
    out.data[i + 3] = 255;
  }
  tone.putImageData(out, 0, 0);
  tex = new THREE.CanvasTexture(tone.canvas);
  tex.anisotropy = 4;
  return tex;
}
