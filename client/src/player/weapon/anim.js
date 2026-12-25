// ======================================================================
// Silah animasyonları (anahtar kareli)
//
// Klip: { gun, parts, vis, left, right, ev }
//   gun:   silahın duruşa eklenen hareketi      [[t, x, y, z, rx, ry, rz], ...]
//   parts: hareketli takımların hareketi        { mag: [[t, x, y, z, rx, ry, rz], ...] } (dönme noktasına göre)
//   vis:   takımın göründüğü aralıklar          { drop: [[t0, t1], ...] } (yazılmayan takım olduğu gibi kalır)
//   left / right: ellerin tuttuğu yerler        [[t, 'mag', [dx, dy, dz]?], ...] (tutulan parça oynarsa el de oynar)
//   ev:    olaylar                              [[t, ad, [ileri-geri, yukarı, yan yatma, burun]?], ...] (ses + sarsıntı)
// t: klip süresinin oranı (0..1). Ara değerler tepe yapmayan kübik eğriyle bulunur: akıcı ama taşmaz.
// ======================================================================

/** Anahtar listesini örneklenebilir ize çevir (Fritsch–Carlson eğimleri) */
export function track(keys, n = 6) {
  const N = keys.length;
  const t = keys.map((k) => k[0]);
  const v = keys.map((k) => Array.from({ length: n }, (_, i) => k[i + 1] ?? 0));
  const m = v.map(() => new Array(n).fill(0));
  for (let c = 0; c < n; c++)
    for (let i = 1; i < N - 1; i++) {
      const h0 = t[i] - t[i - 1] || 1e-6;
      const h1 = t[i + 1] - t[i] || 1e-6;
      const a = (v[i][c] - v[i - 1][c]) / h0;
      const b = (v[i + 1][c] - v[i][c]) / h1;
      m[i][c] = a * b <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
    }
  return { t, v, m, n };
}

/** İzi t anında oku (out: sayı dizisi) */
export function sample(tr, t, out) {
  const { t: T, v, m, n } = tr;
  const N = T.length;
  if (t <= T[0]) for (let c = 0; c < n; c++) out[c] = v[0][c];
  else if (t >= T[N - 1]) for (let c = 0; c < n; c++) out[c] = v[N - 1][c];
  else {
    let i = 1;
    while (T[i] < t) i++;
    const h = T[i] - T[i - 1] || 1e-6;
    const u = (t - T[i - 1]) / h;
    const u2 = u * u, u3 = u2 * u;
    const a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c1 = -2 * u3 + 3 * u2, d = u3 - u2;
    for (let c = 0; c < n; c++) out[c] = a * v[i - 1][c] + b * h * m[i - 1][c] + c1 * v[i][c] + d * h * m[i][c];
  }
  return out;
}

const compile = (c) => ({
  ...c,
  gun: c.gun && track(c.gun),
  parts: Object.fromEntries(Object.entries(c.parts ?? {}).map(([k, v]) => [k, track(v)])),
  ev: c.ev ?? [],
});

// ---------------- Ortak hareket parçaları ----------------

const Z6 = [0, 0, 0, 0, 0, 0];
const AWAY = [-0.11, -0.29, 0.1, 0.6, 0.25, -0.6]; // şarjör kesede (ekran dışında)
/** Kavisli şarjör öne kıvrılarak, düz şarjör dümdüz çıkar */
const CURVED = { rock: [0, -0.03, -0.024, 0.5, 0, 0], align: [0, -0.036, -0.026, 0.46, 0, 0], near: [-0.045, -0.13, -0.02, 0.62, 0.16, -0.28] };
const STRAIGHT = { rock: [0, -0.075, 0.004, 0.04, 0, 0.02], align: [0, -0.062, 0.002, 0.03, 0, 0], near: [-0.035, -0.15, 0.03, 0.26, 0.12, -0.24] };
/** Boş şarjör kendi ağırlığıyla düşer */
const dropTrack = (t0, len, lean = 0) => [
  [t0, ...Z6],
  [t0 + len * 0.2, -0.004, -0.045, lean ? -0.02 : 0.002, lean * 0.7, 0, 0.05],
  [t0 + len * 0.5, -0.03, -0.17, -0.01, lean + 0.5, 0.1, 0.35],
  [t0 + len, -0.09, -0.62, 0.02, lean + 1.6, 0.3, 1],
];

/**
 * Şarjörlü silahlar. o: { m: CURVED|STRAIGHT, tilt: silahın doldurma duruşu, charge: boşken kurma hareketi fn(t0) }
 * Dolu değişimde el şarjörü çekip keseye götürür; boşta eski şarjör düşer, el doğrudan yenisini getirir.
 */
function magClip(o, empty) {
  const s = empty ? o.emptyScale ?? 0.76 : 1; // boşta son bölüm kurma koluna kalır
  const T = { grab: 0.115 * s, out: 0.19 * s, away: 0.345 * s, near: 0.49 * s, align: 0.61 * s, seat: 0.68 * s, pull: 0.74 * s, slap: 0.785 * s, off: 0.82 * s };
  const { m, tilt: P } = o;
  const mag = [[0, ...Z6], [T.grab + 0.01, ...Z6], [T.out, ...m.rock], [T.away, ...AWAY], [T.away + 0.015, ...AWAY], [T.near, ...m.near], [T.align, ...m.align], [T.seat, ...Z6], [1, ...Z6]];
  const sag = P.map((v, i) => v * (i === 1 ? 0.62 : i === 3 ? 0.7 : 0.9));
  const gun = [[0, ...Z6], [T.grab, ...P], [T.away, ...sag], [T.align, ...P], [T.slap, ...P.map((v, i) => v * (i === 5 ? 1.12 : 1))]];
  const left = [[0, 'rest'], [T.grab, 'mag'], [T.seat, 'mag'], [T.pull, 'mag', [-0.004, -0.05, 0.004]], [T.slap, 'mag', [0, -0.012, 0]]];
  const ev = [[T.grab + 0.012, 'out', [0.02, 0.05, -0.1, 0.12]], [T.seat - 0.004, 'in', [0, 0.16, 0.12, 0.3]], [T.slap, 'slap', [0, 0.2, 0.1, 0.42]]];
  const vis = {};
  const parts = { mag };
  if (empty) {
    // Silahın kısa silkmesiyle eski şarjör düşer; el keseye iner
    const t0 = T.grab * 0.8;
    parts.drop = dropTrack(t0, 0.17, m === CURVED ? 0.4 : 0);
    vis.drop = [[t0, t0 + 0.17]];
    vis.mag = [[-1, t0], [T.away - 0.02, 2]];
    left[1] = [T.away - 0.015, 'mag'];
    ev[0] = [t0, 'out', [0, -0.12, -0.3, 0.55]];
    o.charge({ gun, left, parts, ev, P, t0: T.off });
  } else {
    left.push([0.93, 'rest']);
    gun.push([0.86, ...P.map((v) => v * 0.5)], [1, ...Z6]);
  }
  return compile({ gun, parts, vis, left, ev });
}

/** Kurma kolunu çek-bırak. part: birlikte oynayan takımlar, dz: geri gidiş, pose: o sıradaki silah duruşu */
const pullBolt = (anchor, moves, pose) => ({ gun, left, parts, ev, t0 }) => {
  const a = t0 + (1 - t0) * 0.32, b = t0 + (1 - t0) * 0.5, c = t0 + (1 - t0) * 0.58;
  for (const [n, dz] of Object.entries(moves)) parts[n] = [[0, ...Z6], [a, ...Z6], [b, 0, 0, dz, 0, 0, 0], [b + 0.012, 0, 0, dz, 0, 0, 0], [c, ...Z6], [1, ...Z6]];
  left.push([a, anchor], [b, anchor], [b + 0.014, anchor, [0, 0.004, 0.012]], [0.955, 'rest']);
  gun.push([a, ...pose], [b, ...pose.map((v, i) => (i === 2 ? v + 0.022 : i === 3 ? v + 0.05 : v))], [c, ...pose], [1, ...Z6]);
  ev.push([a + 0.02, 'pull', [0.12, 0, 0.1, 0.12]], [c - 0.006, 'bolt', [-0.16, 0.05, -0.12, -0.3]]);
};

const TILT = [-0.02, 0.05, -0.012, 0.22, 0.2, -0.5];
const TILT_P = [-0.035, 0.035, 0.02, 0.36, 0.22, -0.42];
const TILT_R = [-0.03, 0.035, 0.0, 0.14, -0.12, 0.42]; // sağ yan görünür: kurma kolu

const pistolCharge = pullBolt('slide', { slide: 0.036 }, [-0.045, 0.03, 0.01, 0.16, 0.12, -0.3]);

const RELOADS = {
  rifle: (d, e) => magClip({ m: CURVED, tilt: TILT, charge: pullBolt('bolt', { bolt: d.boltTravel }, TILT_R) }, e),
  carbine: (d, e) => magClip({ m: STRAIGHT, tilt: TILT, charge: pullBolt('charge', { charge: 0.06, bolt: d.boltTravel }, [-0.05, 0.004, -0.13, 0.12, 0.12, -0.26]) }, e),
  smg: (d, e) => magClip({
    m: STRAIGHT, tilt: TILT,
    // Kurma kolu geride kilitli bekler, avuç içiyle tokatlanınca öne fırlar
    charge: ({ gun, left, parts, ev, t0 }) => {
      const a = t0 + (1 - t0) * 0.36, b = t0 + (1 - t0) * 0.52;
      const P = [-0.03, 0.04, -0.01, 0.14, 0.12, -0.16];
      parts.charge = [[0, ...Z6], [0.05, 0.004, 0.004, 0.045, 0, 0, -0.5], [b - 0.004, 0.004, 0.004, 0.045, 0, 0, -0.5], [b + 0.02, ...Z6], [1, ...Z6]];
      parts.bolt = [[0, 0, 0, d.boltTravel, 0, 0, 0], [b - 0.004, 0, 0, d.boltTravel, 0, 0, 0], [b + 0.02, ...Z6], [1, ...Z6]];
      left.push([a, 'slap', [-0.02, 0.055, 0.03]], [b, 'slap', [0, -0.03, 0.02]], [b + 0.03, 'slap', [0.01, -0.05, 0]], [0.95, 'rest']);
      gun.push([a, ...P], [b, ...P], [1, ...Z6]);
      ev.push([b, 'bolt', [0, -0.26, 0.3, -0.35]]);
    },
  }, e),
  popper: (d, e) => pistolReload(d, e),
  cannon: (d, e) => pistolReload(d, e),
  awp: (d, e) => magClip({
    m: STRAIGHT, tilt: [-0.02, 0.055, 0, 0.2, 0.2, -0.46], emptyScale: 0.68,
    charge: ({ gun, parts, ev, left, t0, P }) => {
      left.push([t0 + (1 - t0) * 0.3, 'rest']);
      gun.push([t0 + (1 - t0) * 0.26, ...P.map((v) => v * 0.2)]);
      boltWork({ gun, parts, ev, k: (x) => t0 + (1 - t0) * (0.24 + x * 0.76) });
      ev.splice(ev.findIndex((v) => v[1] === 'eject'), 1); // boş yataktan kovan çıkmaz
      ev.right = boltRight((x) => t0 + (1 - t0) * (0.24 + x * 0.76));
    },
  }, e),
};

/** Mekanizma: kolu kaldır → geri çek → ileri it → kapat (sağ el) */
function boltWork({ gun, parts, ev, k, travel = 0.075 }) {
  parts.bolt = [[0, ...Z6], [k(0.2), ...Z6], [k(0.32), 0, 0, 0, 0, 0, 0.95], [k(0.47), 0, 0, travel, 0, 0, 0.95], [k(0.54), 0, 0, travel, 0, 0, 0.95], [k(0.68), 0, 0, 0, 0, 0, 0.95], [k(0.78), ...Z6], [1, ...Z6]];
  gun.push([k(0.2), -0.012, 0.004, 0.012, 0.03, 0.05, 0.14], [k(0.47), -0.016, -0.004, 0.034, 0.1, 0.07, 0.2], [k(0.68), -0.012, 0.002, 0.004, 0.02, 0.05, 0.16], [k(0.8), -0.008, 0, 0.01, 0.02, 0.03, 0.05], [k(1), ...Z6]);
  ev.push([k(0.3), 'open', [0, 0.03, 0.12, 0.05]], [k(0.46), 'eject', [0.18, 0, 0.05, 0.16]], [k(0.68), 'bolt', [-0.16, 0, -0.06, -0.12]], [k(0.77), 'close', [0, -0.05, -0.16, -0.05]]);
}
const boltRight = (k) => [[0, 'rest'], [k(0), 'rest'], [k(0.18), 'bolt'], [k(0.79), 'bolt'], [k(1), 'rest']];

function pistolReload(d, e) {
  const c = magClip({ m: { rock: [0, -0.07, 0.022, 0.02, 0, 0], align: [0, -0.062, 0.02, 0.02, 0, 0], near: [-0.05, -0.13, 0.04, 0.2, 0.1, -0.2] }, tilt: TILT_P, charge: pistolCharge }, e);
  if (e) {
    // Boş: sürgü baştan geride kilitli, çekilip bırakılınca kapanır
    const tr = c.parts.slide;
    tr.v[0][2] = tr.v[1][2] = d.slideTravel;
    tr.v[2][2] = tr.v[3][2] = d.slideTravel + 0.004;
  }
  return c;
}

RELOADS.shotgun = (d, e, n = 6) => {
  // Eksik mermi kadar fişek tek tek itilir; boşsa sonunda pompalanır
  const t0 = 0.12, t1 = e ? 0.8 : 0.9;
  const P = [-0.025, 0.06, -0.01, 0.2, 0.16, -0.62];
  const gun = [[0, ...Z6], [t0, ...P]];
  const left = [[0, 'rest']];
  const shell = [[0, ...AWAY]];
  const vis = { shell: [] };
  const ev = [];
  const step = (t1 - t0) / n;
  for (let i = 0; i < n; i++) {
    const a = t0 + step * i;
    const q = (f) => a + step * f;
    shell.push([q(0.02), -0.09, -0.3, 0.1, 0.5, 0.2, -0.3], [q(0.42), -0.006, -0.038, 0.012, 0.3, 0, 0], [q(0.56), 0, -0.012, 0.006, 0.12, 0, 0], [q(0.78), 0, 0.012, -0.034, 0, 0, 0], [q(0.9), 0, 0.012, -0.036, 0, 0, 0], [q(0.995), -0.09, -0.3, 0.1, 0.5, 0.2, -0.3]);
    vis.shell.push([a - (i ? 0 : 0.02), q(0.78)]);
    gun.push([q(0.5), ...P], [q(0.8), P[0], P[1] + 0.008, P[2] - 0.004, P[3] + 0.035, P[4], P[5] - 0.03]);
    ev.push([q(0.72), 'shell', [-0.03, 0.09, 0.06, 0.16]]);
  }
  left.push([t0 + step * 0.03, 'shell'], [t1 - step * 0.08, 'shell']);
  const parts = { shell };
  if (e) {
    const k = (x) => t1 + (1 - t1) * x;
    left.push([k(0.3), 'pump'], [1, 'pump']);
    parts.pump = [[0, ...Z6], [k(0.32), ...Z6], [k(0.52), 0, 0, d.pumpTravel, 0, 0, 0], [k(0.58), 0, 0, d.pumpTravel, 0, 0, 0], [k(0.76), ...Z6], [1, ...Z6]];
    gun.push([k(0.32), 0, 0.012, 0, 0.1, 0.04, -0.08], [k(0.54), 0, 0.006, 0.02, 0.14, 0.03, 0.02], [k(0.78), 0, 0, -0.006, 0.02, 0, 0], [1, ...Z6]);
    ev.push([k(0.5), 'open', [0.2, 0, 0.1, 0.16]], [k(0.74), 'bolt', [-0.24, 0, -0.08, -0.2]]);
  } else {
    left.push([0.985, 'rest']);
    gun.push([1, ...Z6]);
  }
  return compile({ gun, parts, left, vis, ev });
};

RELOADS.revolver = (d, e) => {
  // Silindir sola açılır, namlu yukarı kalkıp boş kovanlar dökülür, hızlı doldurucu, bilek hareketiyle kapanır
  const OPEN = [-0.036, -0.02, 0, 0, 0, 1.15];
  const UP = [-0.03, 0.075, 0.05, 1.05, 0.12, -0.25];
  const LOAD = [-0.05, 0.045, -0.06, -0.3, 0.22, -0.3];
  const gun = [[0, ...Z6], [0.09, -0.035, 0.04, 0.02, 0.24, 0.12, -0.35], [0.2, ...UP], [0.31, UP[0], UP[1] + 0.012, UP[2], UP[3] + 0.08, UP[4], UP[5]], [0.45, ...LOAD], [0.72, ...LOAD], [0.8, -0.05, 0.05, 0.04, 0.1, 0.2, -0.5], [0.87, -0.02, 0.03, 0.01, 0.12, 0, 0.28], [1, ...Z6]];
  const near = [-0.075, -0.075, 0.085, 0.3, 0.2, 0];
  const parts = {
    cyl: [[0, ...Z6], [0.095, ...Z6], [0.15, ...OPEN], [0.8, ...OPEN], [0.865, ...Z6], [1, ...Z6]],
    loader: [[0, ...AWAY], [0.34, ...AWAY], [0.5, ...near], [0.58, OPEN[0], OPEN[1], 0.052, 0, 0, 0.3], [0.66, OPEN[0], OPEN[1], 0.012, 0, 0, 0.3], [0.7, OPEN[0], OPEN[1], 0.012, 0, 0, 0.75], [0.74, OPEN[0] - 0.01, OPEN[1], 0.05, 0, 0, 0.9], [0.82, ...AWAY], [1, ...AWAY]],
  };
  const left = [[0, 'rest'], [0.085, 'cyl', [0.03, 0.02, 0]], [0.155, 'cyl'], [0.215, 'cyl', [0, 0.01, -0.05]], [0.255, 'cyl', [0, 0.008, -0.02]], [0.4, 'loader'], [0.76, 'loader'], [0.95, 'rest']];
  const ev = [[0.12, 'open', [0, 0, -0.35, 0.12]], [0.255, 'out', [0.12, 0.1, 0, 0.25]], [0.26, 'cases'], [0.655, 'in', [-0.12, 0.08, 0.06, 0.16]], [0.86, 'close', [0, 0.06, 0.5, 0.14]]];
  return compile({ gun, parts, left, ev, vis: { loader: [[0.36, 0.82]] } });
};

RELOADS.lmg = (d, e) => {
  // Kapak açılır, kutu çıkar, yeni kutu oturur, şerit tablaya serilir, kapak kapanır (boşsa kurma kolu)
  const s = e ? 0.82 : 1;
  const k = (x) => x * s;
  const P = [-0.03, 0.055, 0, 0.2, 0.16, -0.34];
  const F = [-0.03, 0.03, 0.02, -0.1, 0.12, -0.16];
  const BOX = [-0.16, -0.36, 0.14, 0.4, 0.3, -0.5];
  const gun = [[0, ...Z6], [k(0.08), ...F], [k(0.18), ...F], [k(0.28), ...P], [k(0.44), ...P.map((v) => v * 0.8)], [k(0.62), ...P], [k(0.72), ...F], [k(0.9), ...F]];
  const HI = [0, 0, 0, -1.25, 0, 0];
  const parts = {
    cover: [[0, ...Z6], [k(0.09), ...Z6], [k(0.17), ...HI], [k(0.84), ...HI], [k(0.9), ...Z6], [1, ...Z6]],
    mag: [[0, ...Z6], [k(0.27), ...Z6], [k(0.32), -0.03, -0.06, 0, 0, 0, -0.12], [k(0.41), ...BOX], [k(0.45), ...BOX], [k(0.57), -0.06, -0.12, 0.02, 0.1, 0.1, -0.2], [k(0.63), -0.02, -0.035, 0, 0, 0, -0.05], [k(0.66), ...Z6], [1, ...Z6]],
    belt: [[0, ...Z6], [k(0.27), ...Z6], [k(0.32), -0.03, -0.06, 0, 0, 0, -0.12], [k(0.41), ...BOX], [k(0.45), ...BOX], [k(0.57), -0.075, -0.13, 0.02, 0.1, 0.1, 0.3], [k(0.66), -0.03, -0.032, 0, 0, 0, 0.55], [k(0.72), -0.03, -0.03, 0, 0, 0, 0.55], [k(0.79), ...Z6], [1, ...Z6]],
  };
  const left = [[0, 'rest'], [k(0.085), 'cover'], [k(0.17), 'cover'], [k(0.26), 'mag'], [k(0.665), 'mag'], [k(0.72), 'belt'], [k(0.795), 'belt'], [k(0.845), 'cover'], [k(0.9), 'cover']];
  const ev = [[k(0.1), 'open', [0, 0.04, 0, 0.12]], [k(0.17), 'click', [0, 0.02, 0, -0.18]], [k(0.28), 'out', [0, 0.1, -0.12, 0.08]], [k(0.655), 'in', [0, 0.14, 0.2, 0.16]], [k(0.785), 'shell', [0, -0.05, 0.08, -0.04]], [k(0.895), 'close', [0, -0.24, 0, -0.4]]];
  const vis = {};
  if (e) {
    vis.belt = [[k(0.43), 2]];
    pullBolt('bolt', { bolt: d.boltTravel }, TILT_R)({ gun, left, parts, ev, t0: k(0.915) });
  } else {
    left.push([0.985, 'rest']);
    gun.push([1, ...Z6]);
  }
  return compile({ gun, parts, left, ev, vis });
};

RELOADS.bazooka = () => {
  // Tüp öne eğilir, roket önden sürülür, çevrilip kilitlenir
  const P = [0.0, -0.035, -0.02, 0.12, 0.5, -0.3];
  const gun = [[0, ...Z6], [0.14, ...P], [0.4, P[0], P[1] - 0.012, P[2], P[3] - 0.05, P[4], P[5]], [0.62, ...P], [0.8, P[0], P[1] + 0.006, P[2] + 0.02, P[3] + 0.03, P[4], P[5]], [1, ...Z6]];
  const parts = {
    mag: [[0, -0.2, -0.42, 0.05, 0.9, 0.3, 0], [0.2, -0.2, -0.42, 0.05, 0.9, 0.3, 0], [0.42, -0.05, -0.09, -0.24, 0.24, 0.1, 0], [0.52, 0, -0.004, -0.23, 0.02, 0, 0], [0.7, 0, 0, -0.03, 0, 0, 0], [0.76, 0, 0, 0, 0, 0, 0], [0.82, 0, 0, 0, 0, 0, 0.6], [1, 0, 0, 0, 0, 0, 0.6]],
  };
  const left = [[0, 'rest'], [0.18, 'mag', [0, 0, 0]], [0.83, 'mag'], [0.97, 'rest']];
  const ev = [[0.5, 'out', [0.06, 0.03, 0.04, 0.06]], [0.755, 'in', [0.24, 0.05, 0.08, 0.2]], [0.82, 'close', [0, 0.03, -0.2, 0.05]]];
  return compile({ gun, parts, left, ev, vis: { mag: [[0.2, 2]] } });
};

const sprayer = (d, e) => {
  // Vana kapatılır (buhar), tank çıkar, yenisi oturur, vana açılır
  const s = e ? 1 : 1;
  const k = (x) => x * s;
  const P = [-0.025, 0.075, 0.0, 0.24, 0.24, -0.62];
  const gun = [[0, ...Z6], [k(0.1), ...P], [k(0.42), ...P.map((v) => v * 0.82)], [k(0.68), ...P], [k(0.86), ...P], [1, ...Z6]];
  const out = [[k(0.26), -0.012, -0.05, 0.05, 0.06, 0, -0.1], [k(0.38), -0.15, -0.38, 0.14, 0.5, 0.4, -0.7], [k(0.42), -0.15, -0.38, 0.14, 0.5, 0.4, -0.7], [k(0.58), -0.05, -0.13, 0.08, 0.2, 0.1, -0.2], [k(0.65), 0, -0.03, 0.035, 0, 0, 0], [k(0.7), ...Z6], [1, ...Z6]];
  const parts = {
    mag: [[0, ...Z6], [k(0.215), ...Z6], ...out],
    valve: [[0, ...Z6], [k(0.1), ...Z6], [k(0.165), 0, 0, 0, 0, 0, 2.2], [k(0.215), 0, 0, 0, 0, 0, 2.2], [k(0.26), -0.012, -0.05, 0.05, 0.06, 0, 2.1], [k(0.38), -0.15, -0.38, 0.14, 0.5, 0.4, 1.5], [k(0.42), -0.15, -0.38, 0.14, 0.5, 0.4, 1.5], [k(0.58), -0.05, -0.13, 0.08, 0.2, 0.1, 2], [k(0.65), 0, -0.03, 0.035, 0, 0, 2.2], [k(0.7), 0, 0, 0, 0, 0, 2.2], [k(0.8), 0, 0, 0, 0, 0, 2.2], [k(0.865), ...Z6], [1, ...Z6]],
  };
  const left = [[0, 'rest'], [k(0.095), 'valve'], [k(0.17), 'valve'], [k(0.215), 'mag'], [k(0.71), 'mag'], [k(0.785), 'valve'], [k(0.87), 'valve'], [0.985, 'rest']];
  const ev = [[k(0.12), 'open', [0, 0.02, -0.08, 0.04]], [k(0.15), 'puff'], [k(0.225), 'out', [0.05, 0.06, -0.1, 0.1]], [k(0.23), 'puff'], [k(0.695), 'in', [-0.12, 0.16, 0.1, 0.28]], [k(0.83), 'close', [0, 0.02, 0.1, 0.03]], [k(0.85), 'puff']];
  return compile({ gun, parts, left, ev });
};
RELOADS.flamer = RELOADS.freezer = sprayer;

/** Doldurma klibi. empty: şarjör boş, n: itilecek mermi (pompalı) */
export function reloadClip(d, empty, n) {
  const c = RELOADS[d.id]?.(d, empty, n) ?? null;
  if (c?.ev.right) c.right = c.ev.right;
  return c;
}

/** Atıştan sonra elle kurma: AWP mekanizması, pompa */
export function cycleClip(d) {
  if (d.id === 'awp') {
    const gun = [[0, ...Z6]], parts = {}, ev = [];
    const k = (x) => 0.16 + x * 0.8;
    boltWork({ gun, parts, ev, k });
    return compile({ gun, parts, ev, right: boltRight(k) });
  }
  if (d.id === 'shotgun') {
    const T = d.pumpTravel;
    return compile({
      gun: [[0, ...Z6], [0.26, ...Z6], [0.48, -0.008, 0.012, 0.03, 0.15, 0.05, 0.2], [0.72, 0, -0.008, -0.018, -0.03, 0, -0.03], [1, ...Z6]],
      parts: { pump: [[0, ...Z6], [0.27, ...Z6], [0.46, 0, 0, T, 0, 0, 0], [0.52, 0, 0, T, 0, 0, 0], [0.7, ...Z6], [1, ...Z6]] },
      left: [[0, 'pump'], [1, 'pump']],
      ev: [[0.44, 'eject', [0.22, 0, 0.12, 0.2]], [0.69, 'bolt', [-0.26, 0.02, -0.1, -0.22]]],
    });
  }
  return null;
}

/** Silahı inceleme (2.2 sn): önce sağ yanı, sonra sol yanı gösterir */
export function inspectClip(d, cat) {
  if (cat === 'melee')
    return compile({ gun: [[0, ...Z6], [0.16, -0.07, 0.05, 0.03, 0.5, 0.6, -0.3], [0.4, -0.09, 0.07, 0.04, 0.8, 1.1, -0.9], [0.62, -0.08, 0.06, 0.03, 0.3, 0.4, 1.1], [0.82, -0.05, 0.04, 0.02, 0.4, 0.2, 0.2], [1, ...Z6]] });
  if (cat === 'grenade')
    return compile({ gun: [[0, ...Z6], [0.25, -0.06, 0.04, 0.02, 0.1, 0.8, 0.2], [0.55, -0.07, 0.05, 0.02, -0.2, -1, -0.2], [0.8, -0.03, 0.02, 0, 0.1, -0.2, 0], [1, ...Z6]] });
  const p = cat === 'pistol';
  const R = p ? [-0.06, 0.05, 0.03, 0.25, -1.0, 0.5] : [-0.085, 0.03, -0.02, 0.22, -0.72, 0.42];
  const L = p ? [-0.06, 0.05, 0.04, 0.3, 1.0, -0.5] : [-0.035, 0.03, 0.03, 0.26, 0.72, -0.4];
  const w = (a, k) => a.map((v, i) => v + [0, 0.006, 0, 0.06, 0.08, 0.05][i] * k);
  return compile({ gun: [[0, ...Z6], [0.17, ...R], [0.43, ...w(R, 1)], [0.6, ...L], [0.84, ...w(L, -1)], [1, ...Z6]], ev: [[0.17, 'show', [0, 0.03, 0.05, 0]], [0.6, 'show', [0, 0.03, -0.05, 0]]] });
}

/** Bıçak: iki yönlü kesik (sırayla) ve saplama */
export const KNIFE = {
  a: compile({ gun: [[0, ...Z6], [0.13, 0.05, 0.045, 0.05, 0.1, -0.9, -0.5], [0.36, -0.17, 0.0, -0.16, -0.62, 0.7, 0.75], [0.52, -0.26, -0.05, -0.08, -0.6, 1.25, 1.0], [1, ...Z6]] }),
  b: compile({ gun: [[0, ...Z6], [0.15, -0.2, 0.03, 0.0, -0.25, 0.9, 0.85], [0.38, -0.03, -0.02, -0.15, -0.3, -0.35, 0.1], [0.54, 0.075, -0.05, -0.07, -0.25, -0.95, -0.55], [1, ...Z6]] }),
  stab: compile({ gun: [[0, ...Z6], [0.2, 0.03, 0.05, 0.13, -0.25, -0.2, -0.3], [0.31, -0.1, 0.045, -0.24, -0.52, -0.2, 0.1], [0.4, -0.105, 0.04, -0.25, -0.58, -0.18, -0.15], [0.58, -0.08, 0.02, -0.04, -0.5, -0.2, -0.6], [1, ...Z6]] }),
  lunge: compile({ gun: [[0, ...Z6], [0.14, 0.02, 0.04, 0.08, -0.3, -0.1, -0.3], [0.3, -0.1, 0.045, -0.27, -0.52, -0.2, 0.1], [0.46, -0.1, 0.035, -0.22, -0.56, -0.18, -0.12], [1, ...Z6]] }),
};
