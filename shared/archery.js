// ======================================================================
// OKÇULAR VADİSİ — sonbaharda bir ortaçağ vadisi. SADECE YAY + BIÇAK (bomba yok).
// Kırmızı takım -Z, mavi takım +Z tarafında; harita Z=0'a göre aynalanır. Çatışma mesafesi 15–40 m.
//  · Üs: ahşap kazıklı arka çit, çadırlar, nişan tahtaları. Önünde üstünde yürünen taş sur (2.8 m): içeriden iki
//    geniş merdiven, üç kemerli kapı, iki uçta açık geçit ve surun üstünden öne atan iki ped. Yani yedi çıkış.
//  · Kuleler: surdan ahşap köprüyle ya da yandaki geniş merdivenle çıkılan alçak (3.6 m) gözcü yerleri.
//    Çatısız ve bel hizası siperli: yerdeki okçu da kuledekini vurabilir, her yandan aşağı atlanır.
//  · Orta yol: saman arabası, yıkık kemer, taş köprü. Her 5–6 m'de bir yarım siper.
//  · Batı yolu (orman): dikilitaşlı tepecik, ağaçlar ve dere adasında dev çınar; gövdesini saran 3 m'lik platform.
//  · Doğu yolu (köy): çatısız harabe ve derenin üstünde değirmen; içinden geçilir, 3.2 m'lik damına çıkılır.
//  · Dere ayak bileğinde: her yerinden geçilir (uzun süre içinde duran az az can kaybeder).
// Hatırlatma: karakter 0.4 m'lik basamağı kendiliğinden çıkar, zıplayınca ~1.5 m'ye tırmanır, çömelince 1.15 m'dir.
// ======================================================================

export function archeryMap(builder) {
  const { boxes, pads, box, rect, wall, stairs, pad } = builder();
  const C = {
    grass: '#a3b56c',
    grass2: '#93a75f',
    dirt: '#c9a46b',
    dirt2: '#b8925c',
    stone: '#c2b49a',
    stone2: '#a8997f',
    stoneDark: '#7d705d',
    wood: '#8b5a2b',
    wood2: '#a26a36',
    darkWood: '#5b3a22',
    hay: '#e2c06a',
    hay2: '#cfa94f',
    canvas: '#efe2c4',
    canvas2: '#dccba4',
    riverBed: '#7f8f78',
    bank: '#9a8a6a',
    water: '#5fa8c9',
    rock: '#9a958c',
    rock2: '#b3ada2',
    cliff: '#8c8476',
    cliff2: '#9d9484',
    trunk: '#6b4a2f',
    leafA: '#e07a2f',
    leafB: '#d9a43a',
    leafC: '#b8473b',
    leafD: '#c98b2e',
    bush: '#8a9a4e',
    roof: '#7a3f34',
    red: '#c4493d',
    blue: '#3e6c9c',
    white: '#f6efdd',
    ember: '#ff8a1c',
  };
  const BX = 27; // yarı genişlik (X)
  const BZ = 33; // yarı uzunluk (Z)
  const RZ = 3; // derenin yarı genişliği (kıyı basamağı dahil)
  const deco = { solid: false };
  const nm = { mirror: false };
  const dnm = { solid: false, mirror: false };
  const team = (o = {}) => ({ ...o, mirrorColor: C.blue }); // kırmızı taraftaki takım rengi, aynada mavi
  let seed = 41;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---------------- Zemin ve dere ----------------
  rect(-BX - 14, BX + 14, -BZ - 14, -RZ, -1, 1, C.grass); // iki yakadaki çimen (aynalı)
  rect(-BX - 14, BX + 14, -RZ, -RZ + 0.8, -1, 0.86, C.bank); // kıyı basamağı (üstü -0.14)
  rect(-BX - 14, BX + 14, -RZ + 0.8, RZ - 0.8, -1, 0.72, C.riverBed, nm); // dere yatağı (üstü -0.28)
  // Toprak yollar ve çimen lekeleri (görünüm; her katman ayrı yükseklikte)
  for (const [x, z, w, d] of [[-7, -20, 7, 4], [22, -20, 5, 5], [-22, -12, 5, 6], [5, -9, 5, 4], [-3, -31, 9, 3]]) {
    rect(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, 0.01, C.grass2, deco);
  }
  rect(-1.7, 1.7, -28, -RZ, 0, 0.015, C.dirt, deco); // orta yol
  for (const s of [-1, 1]) rect(s * 11.6, s * 13.8, -28.2, -19.6, 0, 0.015, C.dirt, deco); // yan kapı yolları
  rect(-21, 21, -22.8, -21.2, 0, 0.02, C.dirt2, deco); // surun önündeki yol
  rect(16.4, 18.6, -14, -RZ, 0, 0.015, C.dirt, deco); // değirmen yolu

  // ---------------- Sınır: yanlarda kayalıklar, arkada kazıklı çit ----------------
  for (const s of [-1, 1]) {
    let z = -BZ - 1;
    for (let i = 0; z < -0.01; i++) {
      const len = i > 6 ? -z : Math.min(-z, 3.6 + rand() * 2.2);
      const out = 0.1 + rand() * 0.5; // içeri çıkıntı
      const h = 7 + rand() * 2.4;
      const col = i % 2 ? C.cliff : C.cliff2;
      rect(s * (BX - out), s * (BX + 4.5), z, z + len, 0, h, col);
      rect(s * (BX - out - 0.12), s * (BX + 4.6), z + 0.02, z + len - 0.02, h, 0.35, C.grass2); // çimenli tepe
      rect(s * (BX + 2.6 + rand()), s * (BX + 9), z - 0.3, z + len + 0.3, h + 0.3, 2 + rand() * 2.5, i % 2 ? C.cliff2 : C.cliff); // arka kat
      if (i % 2 === 0) {
        // Kayalığın tepesinde ağaç (görünüm)
        const tx = s * (BX + 1.4);
        const tz = z + len / 2;
        rect(tx - 0.2, tx + 0.2, tz - 0.2, tz + 0.2, h + 0.35, 1.5, C.trunk, deco);
        box(tx, tz, 2.2, 2.2, 1.9, [C.leafA, C.leafB, C.leafC, C.leafD][i % 4], { ...deco, y: h + 1.85 });
      }
      z += len;
    }
  }
  const PAL = 5.4;
  rect(-BX, BX, -BZ - 0.6, -BZ, 0, PAL, C.darkWood); // arka çit
  for (let x = -BX + 0.6; x <= BX - 0.5; x += 1.2) rect(x - 0.18, x + 0.18, -BZ - 0.7, -BZ + 0.1, 0, PAL + 0.35 + (Math.round(x * 5) % 3) * 0.15, C.wood); // kazıklar
  rect(-BX, BX, -BZ + 0.1, -BZ + 0.2, 3.6, 0.22, C.wood2, deco); // bağlama kirişi

  // ---------------- Sur: üstünde yürünür, üç kemerli kapı ----------------
  const W0 = -25.4; // iç yüz
  const W1 = -23.4; // dış yüz (düşmana bakan)
  const WH = 2.8;
  const GH = 2.3; // kapı açıklığı
  const WX = 23.5; // surun ucu; kayalıkla arası açık geçit
  const GATES = [[-14.2, -11.2], [-2, 2], [11.2, 14.2]];
  let from = -WX;
  for (const [a, b] of [...GATES, [WX, WX]]) {
    rect(from, a, W0, W1, 0, WH, C.stone);
    if (b > a) {
      rect(a, b, W0, W1, GH, WH - GH, C.stone);
      rect(a - 0.05, b + 0.05, W1, W1 + 0.07, GH, 0.3, C.stoneDark, deco); // kapı kemeri
      for (const x of [a, b]) rect(x - 0.22, x + 0.22, W1, W1 + 0.07, 0, GH, C.stoneDark, deco);
    }
    from = b;
  }
  rect(-WX - 0.12, -14.4, W0 - 0.12, W1 + 0.12, 0, 0.35, C.stone2); // taban taşı
  rect(-11, -2.25, W0 - 0.12, W1 + 0.12, 0, 0.35, C.stone2);
  rect(2.25, 11, W0 - 0.12, W1 + 0.12, 0, 0.35, C.stone2);
  rect(14.4, WX + 0.12, W0 - 0.12, W1 + 0.12, 0, 0.35, C.stone2);
  rect(-WX + 0.05, WX - 0.05, W0 + 0.05, W1 - 0.4, WH, 0.015, C.stone2, deco); // yürüyüş yolu taşı
  // Mazgallı siper (kuleye giden köprünün ağzı boş): alçak kısımdan atılır, dişin arkasına saklanılır
  const TX = 18.5; // kulelerin X'i
  for (const [a, b] of [[-WX, -TX - 1.1], [-TX + 1.1, TX - 1.1], [TX + 1.1, WX]]) {
    rect(a, b, W1 - 0.35, W1, WH, 0.75, C.stone2);
    const n = Math.max(1, Math.round((b - a) / 2.2));
    for (let i = 0; i < n; i++) {
      const x = a + ((i + 0.5) * (b - a)) / n;
      rect(x - 0.45, x + 0.45, W1 - 0.4, W1 + 0.05, WH + 0.75, 0.55, C.stone);
    }
  }
  // Takım sancakları (dış yüzde)
  for (const x of [-6.6, 6.6]) {
    rect(x - 0.7, x + 0.7, W1 + 0.02, W1 + 0.08, 0.75, 1.75, C.red, team(deco));
    rect(x - 0.35, x + 0.35, W1 + 0.08, W1 + 0.1, 1.3, 0.7, C.white, deco);
  }
  // İçeriden sura çıkan geniş merdivenler ve sahanlıkları
  for (const s of [-1, 1]) {
    stairs(s * 4.4, W0 - 1.2, 'x', s, 2.4, 4.2, WH, C.stone2);
    rect(s * 8.6, s * 10.4, W0 - 2.4, W0, 0, WH, C.stone2);
  }

  // ---------------- Gözcü kuleleri: alçak, açık, iki yoldan çıkılır ----------------
  const TP = 3.6; // platform üstü
  const TZ0 = -18.9;
  const TZ1 = -14.1;
  for (const s of [-1, 1]) {
    const x = s * TX;
    const inn = x - s * 2.4; // orta sahaya bakan kenar
    const outr = x + s * 2.4;
    rect(x - 2.4, x + 2.4, TZ0, TZ1, TP - 0.25, 0.25, C.wood2);
    for (const px of [-2.2, 2.2]) for (const z of [TZ0 + 0.2, TZ1 - 0.2]) rect(x + px - 0.2, x + px + 0.2, z - 0.2, z + 0.2, 0, TP - 0.25, C.darkWood);
    for (const z of [TZ0 + 0.2, TZ1 - 0.2]) rect(x - 2.35, x + 2.35, z - 0.08, z + 0.08, TP - 0.6, 0.35, C.wood, deco); // bağlantı kirişleri
    // Siper: önde ve dışta boydan boya, içte merdiven ağzı, arkada köprü ağzı boş
    rect(x - 2.4, x + 2.4, TZ1 - 0.16, TZ1, TP, 0.9, C.wood);
    rect(outr, outr - s * 0.16, TZ0, TZ1 - 0.16, TP, 0.9, C.wood);
    rect(inn, inn + s * 0.16, -16.6, TZ1 - 0.16, TP, 0.9, C.wood);
    rect(outr - s * 0.16, x + s * 1.1, TZ0, TZ0 + 0.16, TP, 0.9, C.wood);
    // Sancak direği (dış ön köşe)
    rect(outr - s * 0.05, outr + s * 0.1, TZ1 - 0.1, TZ1 + 0.05, 0, TP + 4.2, C.darkWood, deco);
    rect(outr + s * 0.02, outr - s * 1.6, TZ1 - 0.04, TZ1, TP + 3, 1.05, C.red, team(deco));
    // Yerden geniş merdiven (orta saha tarafından) — altı dolu, yan kapıdan çıkana siper olur
    stairs(s * 10.7, -17.6, 'x', s, 2, 5.4, TP, C.wood2);
    // Surdan kuleye ahşap köprü: iç yanı açık (aşağı atlanır), dış yanı korkuluklu
    rect(x - 1.1, x + 1.1, W1, TZ0, WH - 0.25, 0.25, C.wood2);
    rect(x - 1.1, x + 1.1, TZ0 - 1, TZ0, WH, 0.4, C.wood2); // kuleye son basamak
    rect(x + s * 1.14, x + s * 0.98, W1, TZ0 - 0.02, WH, 0.9, C.wood);
    for (const z of [-22.2, -20.4]) rect(x - 0.9, x + 0.9, z - 0.12, z + 0.12, WH - 0.5, 0.25, C.darkWood, deco); // köprü kirişleri
    for (const px of [-0.95, 0.95]) rect(x + px - 0.13, x + px + 0.13, -21.45, -21.19, 0, WH - 0.25, C.darkWood); // köprü ayakları
  }

  // ---------------- Kamp (surun arkası) ----------------
  // Çadır: dikdörtgen gövde + iki yana eğimli çatı basamakları, takım rengi şerit
  const tent = (cx, cz, w, d) => {
    rect(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, 0, 1.6, C.canvas);
    for (let i = 0; i < 4; i++) {
      const k = (i + 1) / 5;
      const o = i === 0 ? 0.12 : 0; // saçak
      const hw = (w / 2) * (1 - k) + (i === 0 ? w / 10 : 0) + o;
      if (i % 2) rect(cx - hw, cx + hw, cz - d / 2 - o, cz + d / 2 + o, 1.6 + i * 0.3, 0.3, C.canvas2);
      else rect(cx - hw, cx + hw, cz - d / 2 - o, cz + d / 2 + o, 1.6 + i * 0.3, 0.3, C.red, team());
    }
    rect(cx - 0.5, cx + 0.5, cz + d / 2 - 0.02, cz + d / 2 + 0.03, 0, 1.35, C.darkWood, deco); // kapı
  };
  tent(-20.5, -30, 4, 3.2);
  tent(20.5, -30, 4, 3.2);
  // Kamp ateşi: taş halka + kütükler + kor (yolun kenarında, geçişi kapatmaz)
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    box(-17 + Math.cos(ang) * 0.8, -27.4 + Math.sin(ang) * 0.8, 0.34, 0.34, 0.22, C.rock);
  }
  box(-17, -27.4, 1.1, 0.2, 0.22, C.darkWood, deco);
  box(-17, -27.4, 0.2, 1.1, 0.26, C.trunk, deco);
  box(-17, -27.4, 0.5, 0.5, 0.36, C.ember, deco);
  // Silah sehpası (yaylar dayalı) ve ok fıçıları
  rect(16, 18.4, -27.5, -27.3, 0, 1.4, C.darkWood);
  for (let k = -2; k <= 2; k++) rect(17.2 + k * 0.45 - 0.03, 17.2 + k * 0.45 + 0.03, -27.62, -27.5, 0, 1.6, C.wood2, deco);
  for (const [x, z] of [[19.2, -27.1], [23.95, -31.6]]) {
    box(x, z, 0.7, 0.7, 0.9, C.wood);
    for (let k = 0; k < 5; k++) box(x + (k - 2) * 0.1, z + (k % 2) * 0.12, 0.03, 0.03, 0.45, C.white, { ...deco, y: 0.9 });
  }
  // Nişan yeri (batı köşesi): halkalı tahtalar ve saman kuklalar
  const target = (x, z) => {
    for (const s of [-1, 1]) rect(x - 0.1, x + 0.1, z + s * 0.5 - 0.08, z + s * 0.5 + 0.08, 0, 1.9, C.darkWood);
    rect(x - 0.07, x + 0.07, z - 0.72, z + 0.72, 0.75, 1.44, C.hay);
    [[0.6, C.white], [0.45, C.red], [0.3, C.white], [0.15, C.red]].forEach(([r, col], i) => rect(x + 0.07, x + 0.085 + i * 0.012, z - r, z + r, 1.47 - r, r * 2, col, deco));
  };
  target(-25.6, -31.2);
  target(-25.6, -28.8);
  const dummy = (x, z) => {
    box(x, z, 0.16, 0.16, 0.8, C.darkWood);
    box(x, z, 0.5, 0.4, 0.75, C.hay, { y: 0.7 });
    box(x, z, 1.3, 0.14, 0.14, C.wood, { ...deco, y: 1.2 });
    box(x, z, 0.32, 0.32, 0.34, C.canvas, { y: 1.45 });
  };
  dummy(-24.4, -26.6);
  dummy(24.6, -28);

  // ---------------- Siper parçaları ----------------
  const hay = (x, z, rot = false, y = 0, o = {}) => {
    const [w, d] = rot ? [1.1, 1.9] : [1.9, 1.1];
    box(x, z, w, d, 0.95, C.hay, { ...o, y });
    for (const k of [-0.5, 0.5]) box(x + (rot ? 0 : k), z + (rot ? k : 0), rot ? w + 0.03 : 0.08, rot ? 0.08 : d + 0.03, 0.965, C.hay2, { ...o, solid: false, y: y ? y + 0.01 : 0 }); // bağ ipleri
  };
  const lowWall = (x0, x1, z0, z1) => {
    rect(x0, x1, z0, z1, 0, 1, C.stone);
    rect(x0 - 0.06, x1 + 0.06, z0 - 0.06, z1 + 0.06, 1, 0.12, C.stone2);
  };
  const boulder = (x, z, w, d, h, o = {}) => {
    box(x, z, w, d, h * 0.7, C.rock, o);
    box(x + w * 0.06, z - d * 0.05, w * 0.72, d * 0.72, h * 0.3, C.rock2, { ...o, y: (o.y || 0) + h * 0.7 });
  };
  const barrel = (x, z) => {
    box(x, z, 0.75, 0.75, 1.05, C.wood);
    box(x, z, 0.8, 0.8, 0.1, C.darkWood, { ...deco, y: 0.25 });
    box(x, z, 0.8, 0.8, 0.1, C.darkWood, { ...deco, y: 0.72 });
  };
  /** Ağaç: gövde siper, taç baş hizasının üstünde (altından geçilir, siluetler okunur) */
  const tree = (x, z, col, s = 1) => {
    box(x, z, 0.6, 0.6, 2.7, C.trunk);
    box(x, z, 2.8 * s, 2.8 * s, 1.7 * s, col, { y: 2.6 });
    box(x + 0.15, z - 0.1, 1.8 * s, 1.8 * s, 1.1 * s, col === C.leafC ? C.leafA : C.leafB, { y: 2.6 + 1.7 * s });
  };
  const bush = (x, z, w, d, h = 0.95) => {
    box(x, z, w, d, h, C.bush);
    box(x - w * 0.12, z + d * 0.05, w * 0.6, d * 0.7, 0.22, C.grass2, { y: h });
  };

  // ---------------- Orta yol: saman arabası, yıkık kemer, köprü ----------------
  // Saman arabası: kapıdan kapıya görüşü keser, iki yanından geçilir
  rect(-1.9, 1.9, -18.3, -16.7, 0.45, 0.35, C.wood);
  rect(-1.7, 1.7, -18.15, -16.85, 0.8, 1.35, C.hay);
  rect(-1.2, 1.2, -18, -17, 2.15, 0.3, C.hay2);
  for (const x of [-1.2, 1.2]) for (const z of [-18.42, -16.58]) box(x, z, 0.95, 0.16, 0.95, C.darkWood);
  rect(-0.25, 0.25, -17.7, -17.3, 0, 0.45, C.darkWood); // dingil
  lowWall(-6.4, -3.6, -14.6, -14.1);
  lowWall(3.9, 6.7, -13.2, -12.7);
  // Yıkık kemer: iki ayak, kirişin bir ucu kopmuş
  for (const x of [-2.9, 2.9]) {
    box(x, -9.6, 1, 1, x < 0 ? 4.4 : 3.1, C.stone);
    box(x, -9.6, 1.24, 1.24, 0.4, C.stone2);
  }
  box(-2.9, -9.6, 1.2, 1.2, 0.3, C.stone2, { y: 4.4 });
  rect(-3.4, 0.7, -10.05, -9.15, 4.7, 0.6, C.stone);
  boulder(4.14, -9.5, 1.3, 1.1, 1.05); // düşen kiriş parçası: ayağa yaslı, arada sıkışılacak boşluk yok
  hay(-4.9, -7.2);
  hay(6.4, -6.4, true);
  // Taş köprü: iki basamakla çıkılır, alçak korkuluk yarım siper; ortasında yük balyaları
  rect(-2.6, 2.6, -RZ - 0.6, RZ + 0.6, -0.3, 0.7, C.stone2, nm);
  rect(-2.5, 2.5, -RZ - 1.4, -RZ - 0.6, 0, 0.2, C.stone2);
  rect(-2.3, 2.3, -RZ - 0.5, RZ + 0.5, 0.4, 0.015, C.dirt2, dnm);
  for (const s of [-1, 1]) {
    rect(s * 2.6, s * 2.3, -RZ - 0.6, RZ + 0.6, 0.4, 0.75, C.stone, nm);
    for (const z of [-RZ - 0.45, 0]) rect(s * 2.68, s * 2.22, z - 0.25, z + 0.25, 0, 1.45, C.stoneDark, z ? {} : nm);
  }
  hay(-1.15, -1.7, false, 0.4);
  hay(1.55, 0, true, 0.4, nm);

  // ---------------- Batı yolu: tepecik, orman, dere adasındaki dev çınar ----------------
  const HX = -11.8;
  const HZ = -11.4;
  [[4.2, C.grass2], [3, C.grass], [1.9, C.grass2]].forEach(([r, col], k) => rect(HX - r, HX + r, HZ - r * 0.8, HZ + r * 0.8, k * 0.4, 0.4, col));
  rect(HX - 1.5, HX - 0.5, HZ + 0.2, HZ + 0.8, 1.2, 2.1, C.stone); // dikilitaşlar
  rect(HX + 0.7, HX + 1.4, HZ - 0.6, HZ + 0.4, 1.2, 1.5, C.stone2);
  rect(HX - 3.6, HX - 2.8, HZ - 0.6, HZ + 0.2, 0.4, 1.7, C.stone2);
  for (const [x, z, col, sc] of [[-24.6, -19.6, C.leafA, 1], [-23.8, -10.6, C.leafC, 1.05], [-9.7, -20.6, C.leafD, 0.85], [-7.4, -4.9, C.leafB, 0.9], [-17.4, -7.6, C.leafD, 0.85]]) tree(x, z, col, sc);
  bush(-24.9, -15, 1.8, 1.3);
  bush(-14.6, -20.4, 2.2, 1.1);
  bush(-24.4, -6.2, 1.7, 1.2);
  boulder(-19.6, -11.2, 1.9, 1.6, 1.5);
  // Dere adası ve dev çınar: gövdenin çevresinde platform, iki yakadan merdiven
  const AX = -19;
  rect(AX - 3.9, AX + 3.9, -RZ, RZ, -0.28, 0.28, C.grass, nm);
  rect(AX - 1.15, AX + 1.15, -1.15, 1.15, 0, 9.5, C.trunk, nm);
  for (const s of [-1, 1]) {
    rect(AX + s * 1.15, AX + s * 1.9, -0.45, 0.45, 0, 0.35, C.trunk, nm); // kökler
    rect(AX - 0.4, AX + 0.4, s * 1.15, s * 1.8, 0, 0.35, C.trunk, nm);
  }
  const PT = 3; // platform üstü
  rect(AX - 3.5, AX + 3.5, -3.5, 3.5, PT - 0.25, 0.25, C.wood2, nm);
  for (const x of [-3.3, 3.3]) rect(AX + x - 0.17, AX + x + 0.17, -3.47, -3.13, 0, PT - 0.25, C.darkWood);
  for (const s of [-1, 1]) {
    rect(AX + s * 1.1, AX + s * 3.45, -0.12, 0.12, PT - 0.55, 0.3, C.darkWood, dnm); // taşıyıcı kollar
    rect(AX - 0.12, AX + 0.12, s * 1.1, s * 3.45, PT - 0.55, 0.3, C.darkWood, dnm);
  }
  stairs(AX - 2.3, -3.5 - 4.8, 'z', 1, 2, 4.8, PT, C.wood2);
  rect(AX - 1.1, AX + 1.4, -3.5, -3.35, PT, 0.9, C.wood); // yarım siper; köşe açık (ped oradan atar)
  rect(AX - 3.5, AX - 3.35, -3.35, 3.35, PT, 0.9, C.wood, nm);
  rect(AX + 3.35, AX + 3.5, -0.9, 0.9, PT, 0.9, C.wood, nm);
  // Taç: üst üste yaprak kümeleri (platformun çok üstünde)
  for (const [x, z, w, d, h, y, col] of [
    [0, 0, 8.4, 8.4, 2.4, 7.6, C.leafA], [0.4, 0, 6.2, 6.2, 2, 10, C.leafD], [0, 0, 3.4, 3.4, 1.5, 12, C.leafB],
  ]) box(AX + x, z, w, d, h, col, { ...nm, y });
  box(AX - 3.6, -3.2, 3.2, 3, 1.7, C.leafC, { y: 6.9 });
  box(AX + 3.8, -3, 3, 3.4, 1.8, C.leafB, { y: 7.1 });
  pad(-12.6, -5.7, [-3.75, 13.5, 3.9]); // çınar platformuna

  // ---------------- Doğu yolu: harabe köy ve değirmen ----------------
  // Çatısız harabe: kapılı arka duvar, pencereli yan duvar, öne bakan yıkık alçak duvar
  wall('z', -13.35, 8.6, 13.5, 2.5, [{ a: 10.2, b: 11.9, y0: 0, y1: 2.5 }], C.stone);
  wall('x', 13.35, -13.2, -9.3, 2.5, [{ a: -12.1, b: -10.7, y0: 1, y1: 2 }], C.stone);
  wall('x', 8.75, -13.2, -11.6, 1.7, [], C.stone);
  rect(10.4, 13.2, -9.6, -9.3, 0, 1.05, C.stone);
  rect(8.45, 9.05, -11.6, -10.9, 0, 0.8, C.stone2); // dökülen taşlar
  rect(9.6, 10.3, -9.75, -9.15, 0, 0.6, C.stone2);
  barrel(12.7, -12.6);
  // Değirmen: derenin üstünde taş zemin kat (üç kapı), damı yürünür; ortada yelkenli kule (uzaktan görünen işaret)
  const MX = 19;
  rect(MX - 3.8, MX + 3.8, -4.1, 4.1, -0.3, 0.4, C.stone2, nm);
  wall('z', -3.35, MX - 3.5, MX + 3.5, 2.9, [{ a: MX - 2.5, b: MX - 0.5, y0: 0, y1: 2.35 }], C.stone);
  wall('x', MX - 3.35, -3.2, 3.2, 2.9, [{ a: -1, b: 1, y0: 0, y1: 2.35 }], C.stone, nm);
  wall('x', MX + 3.35, -3.2, 3.2, 2.9, [{ a: -2.5, b: -1.3, y0: 1.1, y1: 2 }, { a: 1.3, b: 2.5, y0: 1.1, y1: 2 }], C.stone, nm);
  box(MX + 0.9, 0, 1.9, 1.9, 0.75, C.stoneDark, { ...nm, y: 0.1 }); // değirmen taşı
  box(MX + 0.9, 0, 1.5, 1.5, 0.25, C.rock2, { ...nm, y: 0.85 });
  const MR = 3.2; // dam üstü
  rect(MX - 3.8, MX + 3.8, -3.8, 3.8, MR - 0.3, 0.3, C.wood2, nm);
  rect(MX - 1.2, MX + 1.1, -3.8, -3.62, MR, 0.85, C.wood); // yarım siper (batı köşesi açık: ped oradan atar)
  rect(MX - 3.8, MX - 3.62, -1.4, 1.4, MR, 0.85, C.wood, nm);
  rect(MX + 3.62, MX + 3.8, -3.8, 3.8, MR, 0.85, C.wood, nm);
  stairs(MX + 2.4, -3.8 - 4.8, 'z', 1, 2, 4.8, MR, C.stone2);
  rect(MX - 1.5, MX + 1.5, -1.5, 1.5, MR, 5.2, C.stone, nm); // yelken kulesi
  rect(MX - 1.62, MX + 1.62, -1.62, 1.62, MR + 1.9, 0.18, C.stone2, dnm);
  [[1.95, 0.5], [1.4, 0.7], [0.8, 0.7]].reduce((y, [r, h]) => (rect(MX - r, MX + r, -r, r, y, h, C.roof, nm), y + h), MR + 5.2);
  // Yelkenler (iki takıma da bakar, dam üstünde duranın başının üstünde)
  const SY = MR + 5;
  rect(MX - 0.3, MX + 0.3, -2, -1.5, SY - 0.3, 0.6, C.darkWood, deco); // göbek
  rect(MX - 0.09, MX + 0.09, -2.1, -1.95, SY - 3.1, 6.2, C.darkWood, deco);
  rect(MX - 3.1, MX + 3.1, -2.08, -1.97, SY - 0.09, 0.18, C.darkWood, deco);
  rect(MX + 0.09, MX + 0.95, -2.05, -2, SY + 0.7, 2.3, C.canvas, deco);
  rect(MX - 0.95, MX - 0.09, -2.05, -2, SY - 3, 2.3, C.canvas, deco);
  rect(MX + 0.7, MX + 3, -2.05, -2, SY - 0.95, 0.86, C.canvas, deco);
  rect(MX - 3, MX - 0.7, -2.05, -2, SY + 0.09, 0.86, C.canvas, deco);
  // Su çarkı (doğu yüzünde)
  rect(MX + 3.85, MX + 4.5, -1.2, 1.2, -0.28, 2.9, C.darkWood, nm);
  rect(MX + 3.9, MX + 4.45, -1.65, 1.65, 0.3, 1.75, C.wood, nm);
  rect(MX + 3.5, MX + 4.7, -0.18, 0.18, 1, 0.36, C.stoneDark, nm);
  pad(12.2, -5.7, [3.8, 13.6, 3.3]); // değirmenin damına
  // Doğu kenarı: ağaç, fıçılar, saman yığını, çit
  tree(24.6, -20.2, C.leafB, 1);
  tree(24.4, -7.2, C.leafA, 0.9);
  hay(24.6, -13.2, true);
  hay(24.9, -13.3, true, 0.95);
  barrel(15.2, -10.6);
  barrel(15.9, -11.2);
  lowWall(18.4, 21.2, -11.6, -11.1);
  hay(7.6, -19.6); // merdivenle arasından rahat geçilir
  boulder(8.6, -4.7, 1.5, 1.2, 1.3);
  // Deredeki kayalar (yarım siper)
  boulder(-8.9, 0, 1.7, 1.4, 1.5, { ...nm, y: -0.28 });
  boulder(8.6, 0.4, 1.5, 1.5, 1.45, { ...nm, y: -0.28 });

  // ---------------- Küçük görünüm parçaları ----------------
  for (let i = 0; i < 44; i++) {
    // düşen yapraklar (yolların ve tepeciğin dışında)
    const x = (rand() * 2 - 1) * 25;
    const z = -4 - rand() * 18;
    if (Math.abs(x) < 3 || (x > HX - 4.6 && x < HX + 4.6 && z > HZ - 3.8 && z < HZ + 3.8) || x > 8 || (x < -9 && z < -15.5)) continue;
    rect(x - 0.18, x + 0.18, z - 0.12, z + 0.12, 0, 0.026, [C.leafA, C.leafB, C.leafC][i % 3], deco);
  }
  for (let x = -25; x <= 25; x += 2.9) {
    // dere kenarı sazlıklar: köprü, ada, değirmen ve ped önleri boş
    if (Math.abs(x) < 4 || (x > AX - 4.6 && x < AX + 4.6) || (x > MX - 4.4 && x < MX + 5) || Math.abs(Math.abs(x) - 12.3) < 1.4) continue;
    box(x, -RZ + 0.25, 0.5, 0.28, 0.6, C.bush, { ...deco, y: -0.14 });
    box(x + 0.3, -RZ + 0.35, 0.12, 0.12, 0.85, C.leafD, { ...deco, y: -0.14 });
  }

  // ---------------- Pedler: kamptan surun üstünden öne ----------------
  for (const s of [-1, 1]) pad(s * 7.4, -30.2, [0, 15.5, 8.6]);

  // ---------------- Doğuş ve bayraklar ----------------
  const list = [[-2.6, -28.6], [2.6, -28.6], [-12.7, -28.8], [12.7, -28.8], [-4.6, -31.4], [4.6, -31.4], [-10.4, -31.4], [10.4, -31.4], [-14.2, -31.8], [14.2, -31.8]];
  const half = [[-25, -22.4], [5.4, -20.4], [-19, -12.8], [-5.6, -11.6], [11, -10.8], [22.6, -15.6], [-12.9, -29.4], [13, -26.8], [0.4, -6.4]];
  const ffa = half.flatMap(([x, z]) => [[x, z], [x, -z]]).map(([x, z]) => [x, 0.1, z, Math.atan2(x, z)]); // ortaya bakar
  return {
    id: 'archery',
    palette: C, // renk adları: istemci hangi yüzeyin hangi doku ile boyanacağını buradan anlar
    name: 'OKÇULAR VADİSİ',
    desc: 'SADECE YAY + BIÇAK · KULELER · DERE',
    arsenal: ['bow', 'knife'], // sabit silahlar: seçim yok, bomba yok; yay sadece bu haritada
    boxes,
    pads,
    spawns: {
      ffa,
      red: list.map(([x, z]) => [x, 0.1, z, Math.PI]),
      blue: list.map(([x, z]) => [x, 0.1, -z, 0]),
    },
    flags: { red: [0, 0.1, -30.6], blue: [0, 0.1, 30.6] },
    bounds: { x: BX - 0.4, z: BZ - 0.4, minY: -5, maxY: 30 },
    sky: '#f0c987',
    water: { min: [-BX - 4, -1, -RZ], max: [BX + 4, -0.1, RZ], color: C.water },
  };
}
