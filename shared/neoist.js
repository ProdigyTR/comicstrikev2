// NEO-İST FABRİKA — 2099 İstanbul'unda neon bir mahalle ve ortasında robot fabrikası.
// İki kat: zemin (sokaklar + fabrika) ve neon çatılar (y = 7.2).
// Kırmızı takım -Z, mavi takım +Z tarafında; harita Z=0'a göre aynalanır.
// Hareketli ve durumlu her şey (platformlar, bant, kollar, lazer, portal, cam, mech, taret, otomat, EMP)
// map.gadgets içinde tanımlıdır; davranışları shared/gadgets.js'te.

const ROOF = 7.2; // tüm çatıların yürünen yüzeyi
const WALL_H = ROOF - 0.4;

const C = {
  asphalt: '#6c6679',
  asphalt2: '#625c70',
  walk: '#9b94a8',
  line: '#e8d27a',
  bound: '#463f5e',
  bound2: '#3b354f',
  bldg: '#5d567a',
  bldg2: '#6d6488',
  roof: '#4c4566',
  roofTop: '#7a7392',
  trim: '#2f2a42',
  fWall: '#8a7d6c',
  fWall2: '#7a6e60',
  fFloor: '#a39684',
  fRoof: '#6a5f52',
  steel: '#77736f',
  steel2: '#5f5b58',
  belt: '#3e3630',
  beltDark: '#2a2420',
  tire: '#26222e',
  hazard: '#e0a52a',
  machine: '#8f8676',
  scrap: '#9a958c',
  scrap2: '#7f7a73',
  eye: '#e2574c',
  pink: '#e3609e',
  teal: '#3fc4ac',
  yellow: '#f2c14e',
  violet: '#8f7ae0',
  glass: '#9fd8e8',
  red: '#b5483c',
  blue: '#4d6b8a',
  car: '#5fb8c9',
  car2: '#d9608f',
  vend: '#c94f6d',
  vend2: '#f2e4c4',
};

export function neoFactory(builder) {
  const { boxes, pads, box, rect, wall, stairs, pad, finish } = builder();
  const BX = 38;
  const BZ = 50;

  // ---------------- Zemin, sokaklar, sınır binaları ----------------
  box(0, 0, 400, 400, 1, C.asphalt, { y: -1, mirror: false });
  // Sınır: yüksek bina cepheleri (neon tabelalı)
  box(0, -BZ - 0.3, BX * 2 + 1.2, 0.6, 14, C.bound);
  box(-BX - 0.3, 0, 0.6, BZ * 2, 14, C.bound2, { mirror: false });
  box(BX + 0.3, 0, 0.6, BZ * 2, 14, C.bound2, { mirror: false });
  // Cephe pencereleri ve neon şeritler (görünüm)
  for (let x = -34; x <= 34; x += 6) {
    for (const y of [3, 6.5, 10]) box(x, -BZ + 0.02, 3.2, 0.06, 1.6, (x / 6) % 2 ? C.trim : C.roof, { y, solid: false });
  }
  for (const z of [-42, -30, -18, -6]) {
    for (const sx of [-1, 1]) {
      for (const y of [3, 6.5, 10]) box(sx * (BX - 0.02), z, 0.06, 3.2, 1.6, C.trim, { y, solid: false });
    }
  }
  box(-BX + 0.05, 0, 0.1, BZ * 2, 0.2, C.pink, { y: 12.5, solid: false, mirror: false });
  box(BX - 0.05, 0, 0.1, BZ * 2, 0.2, C.teal, { y: 12.5, solid: false, mirror: false });
  box(0, -BZ + 0.05, BX * 2 - 0.2, 0.1, 0.2, C.violet, { y: 12.5, solid: false });

  // Kaldırımlar ve yol çizgileri (görünüm)
  for (const sx of [-1, 1]) {
    box(sx * 17.2, -25, 1.6, 50, 0.04, C.walk, { solid: false });
    for (let z = -46; z < -2; z += 5) if (z !== -36) box(sx * 23.5, z, 0.25, 2.4, 0.03, C.line, { solid: false });
  }
  box(0, -20, 26, 1.4, 0.04, C.walk, { solid: false });

  // ---------------- Robot fabrikası (orta, iki takıma ortak) ----------------
  const FX = 15;
  const FZ = 13;
  // Ön / arka cephe (takım tarafına bakar): büyük kapı + iki küçük kapı + pencereler
  wall('z', -FZ, -FX, FX, WALL_H, [
    { a: -3, b: 3, y0: 0, y1: 4.4 },
    { a: -11, b: -9, y0: 0, y1: 2.6 },
    { a: 9, b: 11, y0: 0, y1: 2.6 },
    { a: -7, b: -5, y0: 1.2, y1: 2.6 },
    { a: 5, b: 7, y0: 1.2, y1: 2.6 },
  ], C.fWall);
  // Yan cepheler: ortada kargo kapısı (drone buradan kalkar), asma kata pencere
  for (const sx of [-1, 1]) {
    wall('x', sx * FX, -FZ, FZ, WALL_H, [
      { a: -2, b: 2, y0: 0, y1: 3.2 },
      { a: -8, b: -6, y0: 4.4, y1: 5.6 },
      { a: 6, b: 8, y0: 4.4, y1: 5.6 },
    ], C.fWall2, { mirror: false });
  }
  // Kapı üstü sarı-siyah şeritler
  box(0, -FZ - 0.2, 6.4, 0.12, 0.35, C.hazard, { y: 4.4, solid: false });
  box(-10, -FZ - 0.2, 2.4, 0.12, 0.3, C.hazard, { y: 2.6, solid: false });
  box(10, -FZ - 0.2, 2.4, 0.12, 0.3, C.hazard, { y: 2.6, solid: false });
  for (const sx of [-1, 1]) box(sx * (FX + 0.2), 0, 0.12, 4.4, 0.3, C.hazard, { y: 3.2, solid: false, mirror: false });
  // Çatı: ortada mech'in üstünde açık tavan penceresi (içeriye atlanabilir / aşağı ateş edilir)
  rect(-FX - 0.2, FX + 0.2, -FZ - 0.2, -5, WALL_H, 0.4, C.fRoof);
  rect(-FX - 0.2, -5, -5, 5, WALL_H, 0.4, C.fRoof, { mirror: false });
  rect(5, FX + 0.2, -5, 5, WALL_H, 0.4, C.fRoof, { mirror: false });
  box(0, -5.1, 10.2, 0.2, 0.5, C.hazard, { y: ROOF }); // tavan penceresi kenarı (alçak, üstünden atlanır)
  for (const sx of [-1, 1]) box(sx * 5.1, 0, 0.2, 10, 0.5, C.hazard, { y: ROOF, mirror: false });
  // Çatıda havalandırma kutuları ve siperler
  for (const [x, z, m] of [[-10, -9, true], [10, -9, true], [-8.5, 3, false], [8.5, -3, false]]) {
    box(x, z, 2.2, 2.2, 1.3, C.steel, { y: ROOF, mirror: m });
    box(x, z, 1.6, 1.6, 0.25, C.steel2, { y: ROOF + 1.3, solid: false, mirror: m });
  }
  box(-6, -10.5, 3, 0.6, 1.0, C.trim, { y: ROOF });
  box(6, -10.5, 3, 0.6, 1.0, C.trim, { y: ROOF });

  // İç zemin ve sarı yürüme şeritleri (görünüm)
  box(0, 0, FX * 2 - 0.4, FZ * 2 - 0.4, 0.02, C.fFloor, { solid: false, mirror: false });
  box(0, -7.3, 26, 0.18, 0.025, C.hazard, { solid: false });
  box(0, -11.6, 26, 0.18, 0.025, C.hazard, { solid: false });
  // Mech'in yattığı platform işareti
  box(0, 0, 6, 6, 0.03, C.steel2, { solid: false, mirror: false });

  // Yürüyen bantlar (taşıyan kısım map.gadgets.belts'te): z = ±9.5, kırmızı tarafta +X, mavide -X yönüne
  rect(-12, 12, -10.6, -8.4, 0, 0.35, C.belt);
  rect(-12, 12, -10.7, -10.6, 0, 0.5, C.hazard);
  rect(-12, 12, -8.4, -8.3, 0, 0.5, C.hazard);
  for (let x = -11; x <= 11; x += 2) box(x, -9.5, 0.12, 2.1, 0.02, C.beltDark, { y: 0.35, solid: false });
  // Bant uçlarında makineler (girdi / çıktı)
  for (const sx of [-1, 1]) {
    box(sx * 13.4, -9.5, 2.6, 3.4, 2.6, C.machine);
    box(sx * 13.4, -9.5, 2.2, 3, 0.3, C.steel2, { y: 2.6 });
    box(sx * 12.05, -9.5, 0.1, 2, 1.2, C.beltDark, { y: 0.4, solid: false }); // ağız
    box(sx * 12.05, -8.2, 0.12, 0.3, 0.3, sx < 0 ? C.teal : C.eye, { y: 2.1, solid: false });
  }
  // Robot kolların taşıyıcı kirişi (görünüm, kafaların üstünde)
  box(0, -9.5, 26, 0.5, 0.5, C.steel2, { y: 5.4, solid: false });
  for (const x of [-12.6, 12.6]) box(x, -9.5, 0.5, 0.5, 2.8, C.steel2, { y: 2.6, solid: false });

  // Asma katlar (iki yan duvar boyunca), merdivenler ve korkuluklar
  const MZ = 3.6;
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -FX + 0.15 : 11;
    const x1 = sx < 0 ? -11 : FX - 0.15;
    rect(x0, x1, -7, 7, MZ - 0.25, 0.25, C.steel, { mirror: false });
    const inner = sx < 0 ? x1 : x0;
    // Korkuluk: ortada aşağı atlama boşluğu, uçlarda merdiven ağzı
    rect(inner - 0.08, inner + 0.08, -5.3, -1.2, MZ, 1.0, C.hazard, { mirror: false });
    rect(inner - 0.08, inner + 0.08, 1.2, 5.3, MZ, 1.0, C.hazard, { mirror: false });
    for (const z of [-5.3, 5.3]) box(inner, z, 0.3, 0.3, MZ - 0.25, C.steel2, { mirror: false });
    // Merdiven: asma katın uçlarından fabrika ortasına doğru iner (z = ±6.2, aynalı)
    stairs(sx * 7.8, -6.2, 'x', sx, 1.6, 3.2, MZ, C.steel2);
  }
  // Hack terminali (batı duvarı, asma katın altında)
  box(-14.35, 0, 0.6, 1.4, 1.2, C.trim, { mirror: false });
  box(-14.0, 0, 0.08, 1.1, 0.6, C.teal, { y: 1.25, solid: false, mirror: false });
  box(-14.1, 0, 0.3, 1.5, 0.08, C.yellow, { y: 1.2, solid: false, mirror: false });

  // Hurda robot yığınları (siper)
  const scrapBot = (x, z, rot = 0, o = {}) => {
    const w = rot ? 0.9 : 1.3;
    const d = rot ? 1.3 : 0.9;
    box(x, z, w, d, 1.0, C.scrap, o);
    box(x + (rot ? 0 : 0.2), z + (rot ? 0.2 : 0), 0.7, 0.7, 0.6, C.scrap2, { ...o, y: 1.0 });
    box(x + (rot ? 0.36 : 0.2), z + (rot ? 0.2 : -0.36), rot ? 0.04 : 0.4, rot ? 0.4 : 0.04, 0.12, C.eye, { ...o, y: 1.25, solid: false });
  };
  scrapBot(-8.5, -3.2);
  scrapBot(8.5, -2.6, 1);
  scrapBot(-3.5, -7.6, 1);
  scrapBot(4, -6.8);
  box(-9.2, -5.6, 1.4, 1.4, 0.5, C.scrap2); // yedek kafa yığını
  box(-9.2, -5.6, 0.9, 0.9, 0.5, C.scrap, { y: 0.5 });
  box(9.6, -5.2, 1.6, 1.0, 0.7, C.scrap2);
  box(12.9, 4.4, 1.6, 1.6, 1.4, C.machine, { mirror: false }); // asma kat altındaki dolaplar
  box(-12.9, -4.4, 1.6, 1.6, 1.4, C.machine, { mirror: false });

  // Holografik reklam panolarının çerçeveleri (pano yazısı istemcide çizilir)
  box(0, -FZ - 0.25, 9.4, 0.14, 0.18, C.trim, { y: 4.65, solid: false });
  box(0, -FZ - 0.25, 9.4, 0.14, 0.18, C.trim, { y: 6.75, solid: false });

  // ---------------- Takım kuleleri (asansörlü, çatısı "Kırmızı / Mavi çatı") ----------------
  const TZ = 31; // kule merkezi
  wall('z', -TZ + 4, -7, 7, WALL_H, [{ a: -2.5, b: 0.5, y0: 0, y1: 2.8 }, { a: 3, b: 6, y0: 0, y1: 2.8 }, { a: -6, b: -4, y0: 1.2, y1: 2.6 }], C.bldg);
  wall('z', -TZ - 4, -7, 7, WALL_H, [{ a: -1.5, b: 1.5, y0: 0, y1: 2.8 }], C.bldg);
  for (const sx of [-1, 1]) {
    wall('x', sx * 7, -TZ - 4, -TZ + 4, WALL_H, [{ a: -TZ - 1, b: -TZ + 1, y0: 0, y1: 2.8 }, { a: -TZ + 2, b: -TZ + 3.4, y0: 1.2, y1: 2.6 }], C.bldg2);
  }
  // Çatı (asansör boşluğu x 3.1..5.9, z -32.4..-29.6)
  rect(-7.2, 7.2, -TZ - 4.2, -TZ - 1.4, WALL_H, 0.4, C.roof);
  rect(-7.2, 7.2, -TZ + 1.4, -TZ + 4.2, WALL_H, 0.4, C.roof);
  rect(-7.2, 3.1, -TZ - 1.4, -TZ + 1.4, WALL_H, 0.4, C.roof);
  rect(5.9, 7.2, -TZ - 1.4, -TZ + 1.4, WALL_H, 0.4, C.roof);
  // Çatı kenarı siperi (köprü tarafında boşluk) + takım renginde neon
  rect(-7.2, -1.8, -TZ + 3.9, -TZ + 4.2, ROOF, 1.0, C.trim);
  rect(1.8, 7.2, -TZ + 3.9, -TZ + 4.2, ROOF, 1.0, C.trim);
  rect(-7.2, 7.2, -TZ - 4.2, -TZ - 3.9, ROOF, 1.0, C.trim);
  rect(-7.2, -1.8, -TZ + 4.2, -TZ + 4.3, ROOF + 0.85, 0.15, C.red, { mirrorColor: C.blue, solid: false });
  rect(1.8, 7.2, -TZ + 4.2, -TZ + 4.3, ROOF + 0.85, 0.15, C.red, { mirrorColor: C.blue, solid: false });
  // Çatı neon tabelası ("NEO" kutusu) ve siper kutuları
  box(-4.5, -TZ - 3, 3.2, 0.5, 1.8, C.trim, { y: ROOF });
  box(-4.5, -TZ - 2.72, 2.8, 0.06, 1.2, C.red, { y: ROOF + 0.3, mirrorColor: C.blue, solid: false });
  box(-5.6, -TZ + 2.4, 1.4, 1.4, 1.1, C.steel, { y: ROOF });
  // Asansör boşluğu çevresi (içeride, üç yan korkuluk; giriş batıdan)
  rect(3.0, 6.0, -TZ - 1.5, -TZ - 1.4, 0, 1.0, C.yellow);
  rect(3.0, 6.0, -TZ + 1.4, -TZ + 1.5, 0, 1.0, C.yellow);
  rect(5.9, 6.0, -TZ - 1.5, -TZ + 1.5, 0, 1.0, C.yellow);
  rect(5.9, 6.05, -TZ - 1.5, -TZ + 1.5, 1.0, WALL_H - 1.0, C.trim); // kuyunun arka duvarı (katı: eskiden içinden geçiliyordu)
  // Kule içi: tezgâh, dolaplar
  box(-4.5, -TZ + 2.2, 3.6, 1.0, 1.0, C.trim);
  box(-5.8, -TZ - 2.6, 1.2, 2.2, 2.0, C.bldg2);
  // Cam köprü korkulukları (cam map.gadgets.glass'ta: kırılınca korkuluk iskelet olarak kalır)
  for (const sx of [-1, 1]) {
    rect(sx * 1.5, sx * 1.62, -TZ + 4.2, -FZ - 0.2, ROOF, 0.9, C.trim);
    rect(sx * 1.4, sx * 1.75, -TZ + 4.2, -FZ - 0.2, ROOF - 0.35, 0.3, C.steel2);
  }
  for (const z of [-22, -17]) {
    for (const sx of [-1, 1]) box(sx * 1.56, z, 0.25, 0.25, ROOF - 0.35, C.steel2);
  }

  // ---------------- Köşe binaları (uçan araba durakları) ----------------
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -33 : 21;
    const x1 = sx < 0 ? -21 : 33;
    const cx = sx * 27;
    // Duvarlar (kapalı blok, içine girilmez) + araba yuvası bırakılmış çatı
    rect(x0, x1, -40, -32, 0, WALL_H, C.bldg2);
    rect(x0, cx - 1.75, -40, -32, WALL_H, 0.4, C.roof);
    rect(cx + 1.75, x1, -40, -32, WALL_H, 0.4, C.roof);
    rect(cx - 1.75, cx + 1.75, -40, -37.6, WALL_H, 0.4, C.roof);
    rect(cx - 1.75, cx + 1.75, -37.6, -32.05, WALL_H - 0.6, 0.2, C.trim); // yuva tabanı (arabanın altı)
    // Yuvanın kenarında neon ışıklar
    for (const s of [-1, 1]) box(cx + s * 1.8, -34.8, 0.08, 5, 0.06, C.pink, { y: ROOF, solid: false });
    // Siper ve tabela
    rect(x0, x1, -40.2, -40, ROOF, 1.0, C.trim);
    box(sx * 23.5, -38, 1.6, 1.6, 1.1, C.steel, { y: ROOF });
    box(sx * 31, -38.6, 2.4, 1.2, 1.1, C.trim, { y: ROOF });
    // Vitrin camları ve neon şeritler (görünüm)
    for (let x = x0 + 1.5; x < x1 - 1; x += 3) box(x, -31.98, 2, 0.06, 1.6, C.glass, { y: 1.2, solid: false });
    box((x0 + x1) / 2, -31.95, x1 - x0, 0.08, 0.18, sx < 0 ? C.pink : C.teal, { y: 3.4, solid: false });
    // Çatıya fırlatan zıplama pedi
    pad(sx * 31, -26.5, [0, 17.6, -7.6]);
  }
  // Kulelerin yanında çatıya fırlatan pedler
  for (const sx of [-1, 1]) pad(sx * 11.5, -TZ - 2.5, [-sx * 5.6, 17.6, 0]);

  // ---------------- Sokak eşyaları: park etmiş arabalar, sokak lambaları, siperler ----------------
  const parked = (x, z, color, alongZ = true) => {
    const w = alongZ ? 2.0 : 4.2;
    const d = alongZ ? 4.2 : 2.0;
    box(x, z, w, d, 0.9, color, { y: 0.25 });
    box(x, z, alongZ ? 1.7 : 2.4, alongZ ? 2.4 : 1.7, 0.6, C.trim, { y: 1.15 });
    box(x, z, w + 0.1, d + 0.1, 0.06, C.teal, { y: 0.19, solid: false }); // neon alt ışık
    for (const s of [-1, 1]) for (const e of [-1, 1]) box(x + s * (alongZ ? 0.86 : 1.35), z + e * (alongZ ? 1.35 : 0.86), alongZ ? 0.32 : 0.7, alongZ ? 0.7 : 0.32, 0.62, C.tire); // tekerlekler
  };
  parked(-21, -22, C.car);
  parked(22.5, -7, C.car2);
  parked(-24, -6.5, C.car2);
  parked(14, -44, C.car, false);
  for (const [x, z] of [[-17.5, -15], [17.5, -26], [-17.5, -36], [17.5, -43]]) {
    box(x, z, 0.25, 0.25, 5, C.trim);
    box(x + (x < 0 ? 0.6 : -0.6), z, 1.4, 0.4, 0.2, C.yellow, { y: 5, solid: false });
  }
  // Alçak beton bariyerler (yarım siper)
  for (const [x, z, w, d] of [[-9, -19, 3, 0.7], [9, -19, 3, 0.7], [-29, -14, 0.7, 3], [29, -14, 0.7, 3], [-12, -38, 0.7, 3], [12, -38, 0.7, 3], [0, -24.5, 2.2, 0.7]]) {
    box(x, z, w, d, 1.05, C.walk);
    box(x, z, w + 0.04, d + 0.04, 0.14, C.hazard, { y: 0.5, solid: false });
  }
  // Orta sokakta (Z=0) iki yanda hurda robot siperleri
  scrapBot(-27, 0, 1, { mirror: false });
  scrapBot(27, 0.8, 0, { mirror: false });
  box(-30, 4, 2.4, 1.2, 1.3, C.scrap2, { mirror: false });
  box(30, -4, 2.4, 1.2, 1.3, C.scrap2, { mirror: false });
  box(-21.5, 6, 1.4, 3, 1.2, C.trim, { mirror: false });
  box(21.5, -6, 1.4, 3, 1.2, C.trim, { mirror: false });
  // Otomatlar (vurulunca can kutusu düşürür): gövde katı kutu
  box(21.6, -17, 0.9, 1.4, 2.2, C.vend);
  box(21.12, -17, 0.06, 1.0, 1.1, C.vend2, { y: 0.9, solid: false });
  box(21.12, -17, 0.07, 1.1, 0.25, C.teal, { y: 2.0, solid: false });

  // ---------------- Doğuş bölgesi (arka sokak) ----------------
  box(0, -45, 30, 8, 0.03, C.asphalt2, { solid: false });
  box(0, -41.2, 29.6, 0.2, 0.04, C.red, { solid: false, mirrorColor: C.blue });
  for (const sx of [-1, 1]) {
    box(sx * 10, -41, 3.2, 0.8, 1.1, C.walk);
    box(sx * 10, -41, 3.24, 0.84, 0.14, sx < 0 ? C.pink : C.teal, { y: 0.5, solid: false });
  }
  // Takım renginde neon kapı kemeri (spawn çıkışı)
  for (const sx of [-1, 1]) box(sx * 16.5, -40.5, 0.6, 0.6, 4.2, C.trim);
  box(0, -40.5, 33.6, 0.6, 0.5, C.trim, { y: 4.2 });
  box(0, -40.18, 33, 0.06, 0.2, C.red, { y: 4.35, solid: false, mirrorColor: C.blue });

  // ---------------- Fabrika içi: portal kaideleri, taret kirişi ----------------
  for (const sx of [-1, 1]) {
    box(sx * 9.5, 0, 2.2, 2.2, 0.06, C.trim, { solid: false, mirror: false });
    box(sx * 9.5, 0, 2.3, 0.1, 0.07, sx < 0 ? C.pink : C.teal, { solid: false, mirror: false });
  }
  box(-10, 0, 0.6, 0.6, 0.5, C.steel2, { y: WALL_H - 0.5, solid: false, mirror: false }); // taret askısı
  // Lazer kapı direkleri büyük kapının iki yanında (ışınlar istemcide çizilir)

  finish();

  // ---------------- Düzenekler ----------------
  const elevator = (z) => ({
    id: `lift${z < 0 ? 'R' : 'B'}`,
    kind: 'lift',
    path: [[4.5, 0.3, z], [4.5, ROOF, z]],
    speed: 2.2,
    dwell: 3,
    phase: 0,
    deck: { x0: -1.3, x1: 1.3, z0: -1.3, z1: 1.3, y: 0 },
    parts: [
      { min: [-1.3, -0.3, -1.3], max: [1.3, 0, 1.3], color: C.steel },
      { min: [-1.36, -0.34, -1.36], max: [1.36, -0.26, 1.36], color: C.yellow, deco: true },
      { min: [-1.2, 0, 1.15], max: [1.2, 0.08, 1.25], color: C.hazard, deco: true },
    ],
  });
  const car = (x, phase, color) => ({
    id: `car${x < 0 ? 'W' : 'E'}`,
    kind: 'car',
    path: [[x, ROOF, -34.8], [x, ROOF, 34.8]],
    speed: 6,
    dwell: 4,
    phase,
    deck: { x0: -1.6, x1: 1.6, z0: -2.5, z1: 2.5, y: 0 },
    parts: [
      { min: [-1.6, -0.45, -2.5], max: [1.6, 0, 2.5], color },
      { min: [-1.6, 0, -2.5], max: [-1.42, 0.6, 2.5], color: C.trim },
      { min: [1.42, 0, -2.5], max: [1.6, 0.6, 2.5], color: C.trim },
      { min: [-1.42, 0, -2.5], max: [1.42, 0.25, -2.2], color: C.trim },
      { min: [-1.42, 0, 2.2], max: [1.42, 0.25, 2.5], color: C.trim },
      { min: [-1.7, -0.6, -2.6], max: [1.7, -0.45, 2.6], color: C.pink, deco: true },
      { min: [-1.5, 0.6, -0.15], max: [1.5, 0.75, 0.15], color: C.yellow, deco: true },
      { min: [-1.55, -0.4, -2.55], max: [-1.0, -0.15, -2.5], color: '#fff3b0', deco: true },
      { min: [1.0, -0.4, -2.55], max: [1.55, -0.15, -2.5], color: '#fff3b0', deco: true },
      { min: [-1.55, -0.4, 2.5], max: [-1.0, -0.15, 2.55], color: C.eye, deco: true },
      { min: [1.0, -0.4, 2.5], max: [1.55, -0.15, 2.55], color: C.eye, deco: true },
    ],
  });
  const drone = (x, phase) => {
    const s = Math.sign(x);
    return {
      id: `drone${x < 0 ? 'W' : 'E'}`,
      kind: 'drone',
      path: [[x, 0.3, 0], [x, ROOF + 0.25, 0], [x - s * 6.5, ROOF + 0.25, 0]],
      speed: 2.5,
      dwell: 3,
      phase,
      deck: { x0: -1.3, x1: 1.3, z0: -1.3, z1: 1.3, y: 0 },
      parts: [
        { min: [-1.3, -0.25, -1.3], max: [1.3, 0, 1.3], color: C.steel2 },
        { min: [-1.2, 0, 0.35], max: [-0.35, 0.8, 1.2], color: C.hazard }, // kargo kutusu (siper)
        { min: [-1.35, -0.3, -1.35], max: [1.35, -0.25, 1.35], color: C.teal, deco: true },
        // Pervane kolları ve gövde (yukarıda, görünüm)
        { min: [-0.12, 0, -0.12], max: [0.12, 2.4, 0.12], color: C.trim, deco: true },
        { min: [-1.8, 2.4, -0.1], max: [1.8, 2.55, 0.1], color: C.trim, deco: true },
        { min: [-0.1, 2.4, -1.8], max: [0.1, 2.55, 1.8], color: C.trim, deco: true },
        { min: [-0.6, 2.2, -0.6], max: [0.6, 2.9, 0.6], color: C.yellow, deco: true },
      ],
    };
  };
  const carLeg = 4 + 69.6 / 6;
  const droneLeg = 3 + (ROOF - 0.05 + 6.5) / 2.5;

  const arms = [];
  [-7, 0, 7].forEach((x, i) => {
    arms.push({ id: `armR${i}`, x, z: -9.5, top: 4.7, floor: 0.35, phase: i * 1400 });
    arms.push({ id: `armB${i}`, x, z: 9.5, top: 4.7, floor: 0.35, phase: i * 1400 + 700 });
  });

  const gadgets = {
    neon: true, // spreyler neon renkte parlar
    emp: true,
    night: true, // gece çökmesi: maç ilerledikçe hava kararır, neonlar öne çıkar
    // Üretim hatası alarmı: bant makinelerinin yanından robotlar çıkar
    alarm: { spawns: [[-11.5, -7.3], [11.5, -7.3], [-11.5, 7.3], [11.5, 7.3]] },
    // Sokak lambaları (gece ışık konisi): [x, z, kafa x kayması]
    lamps: [[-17.5, -15, 0.6], [17.5, -26, -0.6], [-17.5, -36, 0.6], [17.5, -43, -0.6], [-17.5, 15, 0.6], [17.5, 26, -0.6], [-17.5, 36, 0.6], [17.5, 43, -0.6]],
    // Alarm lambaları (fabrika duvarlarında, iç ve dış)
    beacons: [[-14.6, 4.6, -6], [14.6, 4.6, 6], [0, 6.3, -12.6], [0, 6.3, 12.6], [-15.4, 5.5, 0], [15.4, 5.5, 0], [-6, 6.9, -13.4], [6, 6.9, 13.4]],
    movers: [elevator(-TZ), elevator(TZ), car(27, 0, C.car), car(-27, carLeg, C.car2), drone(19, 0), drone(-19, droneLeg)],
    belts: [
      { min: [-12, 0, -10.6], max: [12, 0.35, -8.4], v: [2.4, 0] },
      { min: [-12, 0, 8.4], max: [12, 0.35, 10.6], v: [-2.4, 0] },
    ],
    arms,
    // Fabrikanın büyük kapılarında lazer kapılar (yan kapılar her zaman açık)
    lasers: [
      { id: 'laserR', min: [-3, 0, -FZ - 0.12], max: [3, 4.4, -FZ + 0.12], phase: 0 },
      { id: 'laserB', min: [-3, 0, FZ - 0.12], max: [3, 4.4, FZ + 0.12], phase: 2500 },
    ],
    // Fabrikanın içinde iki portal: girenler takım kulesinin çatısına ışınlanır
    portals: [
      { id: 'pW', c: [-9.5, 0, 0], r: 0.95, to: [-3, ROOF + 0.05, -TZ], yaw: Math.PI, color: C.pink, label: 'KIRMIZI ÇATI' },
      { id: 'pE', c: [9.5, 0, 0], r: 0.95, to: [-3, ROOF + 0.05, TZ], yaw: 0, color: C.teal, label: 'MAVİ ÇATI' },
    ],
    glass: [
      { id: 0, min: [-1.5, ROOF - 0.25, -TZ + 4.2], max: [1.5, ROOF, -FZ - 0.2], color: C.glass },
      { id: 1, min: [-1.5, ROOF - 0.25, FZ + 0.2], max: [1.5, ROOF, TZ - 4.2], color: C.glass },
    ],
    mech: { sleep: [0, 0, Math.PI / 2], loop: [[-6, -4], [6, -4], [6, 4], [-6, 4]] },
    // Taret fabrika tavanında (terminalin yakınında): içerideki herkese ateş eder, hacklenince sahibini korur
    turret: { c: [-10, WALL_H - 0.75, 0], area: { min: [-FX, -0.5, -FZ], max: [FX, WALL_H, FZ] } },
    terminal: { c: [-14.0, 0, 0] },
    vending: [
      { id: 0, min: [21.15, 0, -17.7], max: [22.05, 2.2, -16.3], out: [20.3, 0.05, -17] },
      { id: 1, min: [21.15, 0, 16.3], max: [22.05, 2.2, 17.7], out: [20.3, 0.05, 17] },
    ],
    holo: [
      { c: [0, 5.7, -FZ - 0.3], w: 9, h: 1.9, face: -1 },
      { c: [0, 5.7, FZ + 0.3], w: 9, h: 1.9, face: 1 },
    ],
  };

  const list = [[-12, -46], [-6, -47.5], [2.2, -48.2], [6, -47.5], [12, -46], [-9, -43.5], [9, -43.5], [-3, -44.4]];
  const ffa = [
    [-12, -46], [12, -46], [-12, 46], [12, 46], [-30, -22], [30, -22], [-30, 22], [30, 22],
    [-27, -45], [27, 45], [5, -23], [-5, 23], [-19, -10], [19, 10],
  ].map(([x, z]) => [x, 0.1, z, Math.atan2(-x, -z)]);
  return {
    id: 'neoist',
    palette: C, // renk adları: istemci hangi yüzeyin hangi doku ile boyanacağını buradan anlar
    name: 'NEO-İST FABRİKA',
    desc: 'ROBOT FABRİKASI · NEON ÇATILAR · 2 KAT',
    boxes,
    pads,
    gadgets,
    spawns: {
      ffa,
      red: list.map(([x, z]) => [x, 0.1, z, Math.PI]),
      blue: list.map(([x, z]) => [x, 0.1, -z, 0]),
    },
    flags: { red: [0, 0.1, -41.8], blue: [0, 0.1, 41.8] },
    bounds: { x: BX - 0.6, z: BZ - 0.6, minY: -5, maxY: 24 },
    sky: '#3c3489',
  };
}
