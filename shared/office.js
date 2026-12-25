// ======================================================================
// OFİS — gerçek bir yazılım ofisinden esinli açık ofis (küçültülmüş).
// Doğuda iki takımın açık ofis salonu (kırmızı -Z, mavi +Z): ahşap masa adaları (her sütunda 2 ada),
// beyaz bölme panolar, monitörler, file sandalyeler; tuğla duvarda zebra perdeli pencereler; salonun
// arkasında arşiv odası ve üstünde cam toplantı odası bulunan asma kat (metal merdivenle çıkılır).
// İki salonun ARASINDA ara bölüm: ortada salonları bağlayan geçit, geçidin iki yanında cam duvarlı
// iki toplantı odası. Salonların kapıları ortadaki uzun koridora açılır. Koridorun karşısında tek
// parça MUTFAK (batıda, koridora tek kapı): tezgâh, buzdolabı, langırt, masa tenisi, PS5 bağlı TV'ler ve kanepeler.
// Mutfaktan bahçeye kapı açılır; bahçe binanın çevresini dolanır. Koridor -Z ucunda binadan dışarı
// uzayıp doğuya döner; hol, doğu duvarındaki TEK giriş kapısından girilir (giriş holü, danışma);
// holde boydan boya turnike hattı; kapının önünde, binanın doğusu boyunca geniş beton otopark
// (tek sıra park edilmiş araba, araç yolunun öbür yanında ağaç sırası). Koridorun kapalı (+Z) ucunda kahve ve yiyecek otomatı.
// Mutfağın bahçe kapısının önünde gri tenteli beton veranda; bahçe zemini beton. Bina ve hol tavanlı;
// ofis duvarlarının üst kısmında kırılabilir cam pencereler. Mutfağın iki ucu dış duvar (arkası bahçe).
// Çatıya mutfağın ucundaki dış merdivenle çıkılır (klima üniteleri, su deposu siper). Gece çökmesi ve EMP:
// elektrik kesilince lambalar/monitörler söner, acil durum ışıkları yanar (map.gadgets, shared/gadgets.js).
// Aynalanmayan kısımlar: giriş holü, otopark, arabalar, ağaçlar, otomatlar (+Z ucu kapalı).
// Harita Z=0'a göre aynalanır (otomatlar hariç: onlar sadece bir uçta, iki tane).
// Zemin katmanları farklı yüksekliklerde: üst üste binen yüzeyler titreşmesin (z-fighting).
// ======================================================================

export function officeMap(builder) {
  const { boxes, pads, box, rect, wall, stairs, hut, pad } = builder();
  const C = {
    brick: '#a5523b',
    mortar: '#c27a5e',
    white: '#f2efe8',
    white2: '#e4e0d6',
    floor: '#d9b27c',
    plank: '#c99f68',
    tile: '#e6e1d8',
    tile2: '#d9d3c7',
    kitchenFloor: '#cfc6b6',
    desk: '#d08c32',
    deskSide: '#b8772a',
    divider: '#f4f4f2',
    monitor: '#1f1f22',
    chair: '#2a2a2e',
    red: '#b02a2a',
    redWall: '#a8322d',
    steel: '#8d9399',
    steel2: '#6c7278',
    rail: '#b8bcc0',
    cabinet: '#e3d2a8',
    cardboard: '#c9a46b',
    sofa: '#b3261e',
    sofa2: '#4d5a6b',
    carpet: '#7d8a99',
    carpet2: '#8a7d99',
    concrete: '#b5b3ad',
    joint: '#9d9b95',
    ceiling: '#ebe7de',
    paving: '#bdbbb5', // beton yürüyüş yolu
    lot: '#aeaca6', // beton otopark
    fence: '#9c6b3f',
    trunk: '#6b4a2f',
    plant: '#3f7d3a',
    plant2: '#5a9a48',
    pot: '#7d7f80',
    counter: '#f5f5f3',
    countertop: '#4a4a4a',
    wood: '#c98a45',
    darkWood: '#7a4b2a',
    door: '#c7873f',
    duct: '#f7f6f2',
    ac: '#dcdad3',
    lamp: '#fffbe8',
    tv: '#262629',
    glass: '#b9d4de',
    tableTennis: '#2f5d8a',
    felt: '#3f8f4a',
    teamR: '#d64541',
    teamB: '#3d6fd1',
    gardenHedge: '#4d8a45',
    gardenHedge2: '#437d3e',
    snack: ['#e9c46a', '#e8714f', '#2a9d8f', '#f4a261', '#8ab17d', '#9b5de5'],
    carPaint: ['#bf3a2d', '#ecf0f1', '#34495e', '#27ae60', '#2e86de', '#f39c12', '#7f8c8d', '#8e44ad'],
    whiteboard: '#f7f7f7',
    appliance: '#d9d9d9',
    waterBottle: '#9fc9e8',
    vendCoffee: '#3b2a22',
    coffeePanel: '#e8c48f',
    cupPrint: '#6b3e26',
    cupBay: '#1c1410',
    buttons: '#c9c9c9',
    vendSnack: '#b62a22',
    snackPane: '#cfe3ea',
    plasticDark: '#222224',
    tire: '#1c1c1c',
    courtLine: '#ffffff',
    roadPaint: '#f2f2f2',
    plasticBlack: '#111113',
    gameSky: '#2b6cb0',
    solar: '#2f5fa8',
    billboard: '#d8cdb8',
    gameField: '#3f934c',
    gameHero: '#e76f51',
    gameCloud: '#f4f1de',
    plasticWhite: '#f6f6f5',
    plasticDark2: '#1a1a1a',
    sinkSteel: '#9aa3a8',
    turnstileCap: '#2b2b2e',
    ledGreen: '#2ecc71',
    ledRed: '#e74c3c',
    carGlass: '#a9c6d6',
    headlamp: '#fff3c4',
    tailLight: '#c0392b',
    poleHead: '#333333',
    concreteRoofing: '#8e8f8c',
    acMetal: '#cfd2d4',
    metalDark: '#3a3d40',
    acMetal2: '#b9bcbf',
    waterTank: '#5d7a8c',
    ventMetal: '#a9acae',
    awning: '#8a8d91',
    awning2: '#7a7d81',
    grillMetal: '#3a3a3a',
    paint: ['#6d8fc4', '#9cc08a', '#e9d38a', '#d9887a', '#8fb6c9', '#c5a3d1'],
  };
  const BX = 22; // yarı genişlik (X)
  const BZ = 28; // yarı uzunluk (Z)
  const MB = 4; // ara bölümün (toplantı odaları) yarı uzunluğu: z ∈ [-MB, MB]
  const KZ = 16; // mutfağın yarı uzunluğu: z ∈ [-KZ, KZ]
  const GX = BX + 10; // bahçenin doğu sınırı (mutfağın arkası ~9.5 m)
  const GXW = BX + 21; // bahçenin batı sınırı: giriş kapısının önünde geniş otopark (~20.5 m)
  const GZ = BZ + 12; // bahçenin kuzey (+Z) sınırı
  const GZS = BZ + 14; // bahçenin güney (-Z) sınırı (holün önünde ~5.5 m)
  const ED = 2; // koridor ucundaki giriş kapısının yarı genişliği
  const GD = 1.5; // mutfaktan bahçeye açılan kapının yarı genişliği
  const F1 = 0.02; // ana zeminin kalınlığı; oda zeminleri bunun üstünde başlar
  const CW = 3; // koridor yarı genişliği: x ∈ [-CW, CW]
  const OH = 6.5; // dış duvar yüksekliği
  const IH = 4.6; // iç duvar yüksekliği (kapalı tavan yok; loft havası)
  const deco = { solid: false };
  const nm = { mirror: false };
  const RAIL = 1.05;
  const DOOR_H = 2.5;

  // Elektrikli ışıklar: bu renklerle çizilen kutular haritadan çıkarılıp map.gadgets.lights'a taşınır
  // (istemci ışıktan etkilenmeyen parlak malzemeyle çizer). power: EMP'de söner; exit: hep yanar;
  // emergency: sadece EMP'de (elektrik kesikken) yanar.
  const GLOW = { lamp: '#fff7d6', screen: '#9fd4ff', exit: '#2bd96b', emergency: '#ff3b30' };
  const glowOver = (x0, x1, z0, z1, y, h, color, o = deco) => rect(x0 - 0.01, x1 + 0.01, z0 - 0.01, z1 + 0.01, y - 0.01, h + 0.02, color, o);
  // Kırılabilir pencere camları (aynalamadan önceki koordinatlar; map.gadgets.glass'a taşınır)
  const winGlass = [];

  // Saksı (gövde + yaprak kümesi)
  const plant = (x, z, s = 1, o = {}) => {
    box(x, z, 0.6 * s, 0.6 * s, 0.6 * s, C.pot, o);
    box(x, z, 1.1 * s, 1.1 * s, 0.9 * s, C.plant, { ...o, y: 0.6 * s }); // yapraklar katı: içine girilmez
    box(x, z, 0.7 * s, 0.7 * s, 0.6 * s, C.plant2, { ...o, y: 1.5 * s });
  };
  // Çerçeveli tablo (duvara yapışık, görünüm): axis 'x' → X sabit duvarda
  const painting = (axis, at, u, y, w, h, i, dir) => {
    const c1 = C.paint[i % C.paint.length];
    const c2 = C.paint[(i + 3) % C.paint.length];
    if (axis === 'x') {
      rect(at, at + dir * 0.04, u - w / 2 - 0.08, u + w / 2 + 0.08, y - 0.08, h + 0.16, C.white, deco);
      rect(at + dir * 0.04, at + dir * 0.07, u - w / 2, u + w / 2, y + h * 0.35, h * 0.65, c1, deco);
      rect(at + dir * 0.04, at + dir * 0.07, u - w / 2, u + w / 2, y, h * 0.35, c2, deco);
    } else {
      rect(u - w / 2 - 0.08, u + w / 2 + 0.08, at, at + dir * 0.04, y - 0.08, h + 0.16, C.white, deco);
      rect(u - w / 2, u + w / 2, at + dir * 0.04, at + dir * 0.07, y + h * 0.35, h * 0.65, c1, deco);
      rect(u - w / 2, u + w / 2, at + dir * 0.04, at + dir * 0.07, y, h * 0.35, c2, deco);
    }
  };

  // Bina içi (zeminden mutfağa kadar) aşağıda "salonlar batıda, mutfak doğuda" düzeniyle yazıldı ve
  // sonunda X'te aynalanır (flipX): oyunda açık ofis salonları DOĞUDA, mutfak BATIDA (otopark tarafı).
  // Bu bölümdeki "batı/doğu" ifadeleri aynalamadan önceki yönlerdir.
  const flipX = (from) => {
    for (let i = from; i < boxes.length; i++) {
      const b = boxes[i];
      const x0 = b.min[0];
      b.min[0] = -b.max[0];
      b.max[0] = -x0;
    }
  };
  const bldStart = boxes.length;
  // ---------------- Zemin ----------------
  box(0, 0, 200, 200, 1, C.white2, { y: -1, mirror: false });
  // Salon: ahşap laminat
  rect(-BX, -CW, -BZ, 0, 0, F1, C.floor, deco);
  for (let x = -BX + 1.2; x < -CW; x += 1.2) rect(x - 0.025, x + 0.025, -BZ, 0, F1, 0.005, C.plank, deco);
  // Koridor: parlak fayans
  rect(-CW, CW, -BZ, 0, 0, F1, C.tile, deco);
  for (let z = -BZ + 1.5; z < 0; z += 1.5) rect(-CW, CW, z - 0.03, z + 0.03, F1, 0.005, C.tile2, deco);
  rect(-0.03, 0.03, -BZ, 0, F1, 0.005, C.tile2, deco);
  // Mutfak (tek oda)
  rect(CW, BX, -KZ, 0, 0, F1, C.kitchenFloor, deco);

  // ---------------- Dış duvarlar ----------------
  // Batı (salonlar; aynalamadan sonra doğu): tuğla duvar, üst kısımda gerçek cam pencereler (ofis dışarıdan görünür)
  const WZ = [-24.5, -18.5, -12.5, -7, -2]; // pencere merkezleri (z)
  const WHW = 1.5; // pencere yarı genişliği
  const WY0 = 1.5; // pencere alt kotu
  const WY1 = 5.9; // pencere üst kotu
  const wallCols = []; // pencereler arasındaki dolu duvar parçaları (z aralıkları)
  {
    let z = -BZ;
    for (const c of WZ) {
      wallCols.push([z, c - WHW]);
      z = c + WHW;
    }
    wallCols.push([z, 0]);
  }
  rect(-BX - 0.5, -BX + 0.5, -BZ, 0, 0, WY0, C.brick);
  rect(-BX - 0.5, -BX + 0.5, -BZ, 0, WY1, OH - WY1, C.brick);
  for (const [a, b] of wallCols) rect(-BX - 0.5, -BX + 0.5, a, b, WY0, WY1 - WY0, C.brick);
  for (const c of WZ) for (const sz of [1, -1]) winGlass.push({ min: [-BX - 0.05, WY0, sz * c - WHW], max: [-BX + 0.05, WY1, sz * c + WHW] }); // kırılabilir (aynalı)
  // Doğu: mutfaktan bahçeye açılan kapı (z ∈ [-GD, GD])
  rect(BX - 0.5, BX + 0.5, -KZ - 0.35, -GD, 0, OH, C.brick); // mutfak boyunca
  rect(BX - 0.5, BX + 0.5, -GD, 0, DOOR_H, OH - DOOR_H, C.brick);
  for (const x of [BX - 0.56, BX + 0.5]) {
    rect(x, x + 0.06, -GD - 0.12, -GD + 0.01, 0, DOOR_H + 0.1, C.door, deco);
    rect(x, x + 0.06, -GD - 0.12, 0, DOOR_H - 0.01, 0.12, C.door, deco);
  }
  // Uçlar: -Z ucunda koridor binadan dışarı uzar (giriş holüne açılır); +Z ucu kapalı
  const EH = 3; // giriş kapısı / koridor ağzı yüksekliği
  const xnm = { mirror: false };
  rect(-BX - 0.5, -CW, -BZ - 0.5, -BZ + 0.5, 0, OH, C.brick, xnm);
  rect(CW, CW + 0.3, -BZ - 0.5, -BZ + 0.5, 0, OH, C.brick, xnm); // köşe (mutfak tarafındaki boş oda kaldırıldı)
  rect(-CW, CW, -BZ - 0.5, -BZ + 0.5, EH, OH - EH, C.brick, xnm);
  // +Z ucu (kuzey, koridor ve salonlar): salon tarafında asma kat hizasında iki cam pencere
  {
    const NX = [-17, -7.5]; // pencere merkezleri (x, aynalamadan önce)
    const NY0 = 3.3;
    const NY1 = 5.7;
    const NX1 = CW + 0.3; // mutfak tarafı açık (boş odalar kaldırıldı)
    rect(-BX - 0.5, NX1, BZ - 0.5, BZ + 0.5, 0, NY0, C.brick, xnm);
    rect(-BX - 0.5, NX1, BZ - 0.5, BZ + 0.5, NY1, OH - NY1, C.brick, xnm);
    let x = -BX - 0.5;
    for (const c of NX) {
      rect(x, c - WHW, BZ - 0.5, BZ + 0.5, NY0, NY1 - NY0, C.brick, xnm);
      winGlass.push({ min: [c - WHW, NY0, BZ - 0.05], max: [c + WHW, NY1, BZ + 0.05] }); // kırılabilir
      for (const z of [BZ - 0.56, BZ + 0.5]) {
        rect(c - WHW - 0.1, c + WHW + 0.1, z, z + 0.06, NY0 - 0.11, 0.12, C.white2, { ...deco, ...xnm });
        rect(c - WHW - 0.1, c + WHW + 0.1, z, z + 0.06, NY1 - 0.01, 0.12, C.white2, { ...deco, ...xnm });
      }
      x = c + WHW;
    }
    rect(x, NX1, BZ - 0.5, BZ + 0.5, NY0, NY1 - NY0, C.brick, xnm);
  }
  // Tavan: bina kapalı (içeriden gökyüzü görünmesin)
  rect(-BX - 0.5, CW + 0.3, -BZ - 0.5, BZ + 0.5, OH, 0.3, C.ceiling, xnm); // salonlar + koridor
  rect(CW + 0.3, BX + 0.5, -KZ - 0.35, KZ + 0.35, OH, 0.3, C.ceiling, xnm); // mutfak
  // Batı duvarı: iç yüzde derzler (pencerelerin üstünden geçmez) ve pencere çerçeveleri (iki yüzde)
  const face = -BX + 0.52;
  for (let y = 0.5; y < OH; y += 0.5) {
    if (y > WY0 && y < WY1) for (const [a, b] of wallCols) if (y > 3 || a > -BZ) rect(face - 0.01, face + 0.01, a, b, y - 0.02, 0.04, C.mortar, deco);
    else rect(face - 0.01, face + 0.01, -BZ, 0, y - 0.02, 0.04, C.mortar, deco);
  }
  for (const z of WZ) {
    for (const [x0, x1] of [[face - 0.06, face + 0.04], [-BX - 0.56, -BX - 0.46]]) {
      rect(x0, x1, z - WHW - 0.1, z + WHW + 0.1, WY0 - 0.11, 0.12, C.white2, deco); // denizlik (tuğladan 1 cm taşar: titremesin)
      rect(x0, x1, z - WHW - 0.1, z + WHW + 0.1, WY1 - 0.01, 0.12, C.white2, deco); // üst kasa
      rect(x0, x1, z - 0.04, z + 0.04, WY0, WY1 - WY0, C.white2, deco); // orta kayıt
    }
  }

  // ---------------- Salon: duvarlar ----------------
  const SD = [[-9, -7], [-20, -18]]; // salon kapıları (z aralıkları)
  wall('x', -CW - 0.15, -BZ + 0.5, 0, IH, SD.map(([a, b]) => ({ a, b, y0: 0, y1: DOOR_H })), C.white);
  for (const [a, b] of SD) {
    // Ahşap kapı kasası (iki yüzde)
    for (const x of [-CW - 0.33, -CW + 0.03]) {
      // (kasa duvar kesitinden 1 cm taşar: aynı düzlemde titremesin)
      rect(x, x + 0.06, a - 0.12, a + 0.01, 0, DOOR_H + 0.1, C.door, deco);
      rect(x, x + 0.06, b - 0.01, b + 0.12, 0, DOOR_H + 0.1, C.door, deco);
      rect(x, x + 0.06, a - 0.12, b + 0.12, DOOR_H - 0.01, 0.12, C.door, deco);
    }
  }

  // Tavan donanımı (görünüm): havalandırma kanalı, klima panelleri, floresan şeritler
  rect(-14, -11, -22.3, -1, 5.6, 0.9, C.duct); // katı: ara bölümün üstünde duran içine giremez; asma kattaki cam odaya da girmez
  for (let z = -20; z < -2; z += 8) rect(-13.3, -11.7, z - 0.8, z + 0.8, 5.55, 0.06, C.ac, deco);
  for (const x of [-18, -6.5]) {
    rect(x - 0.1, x + 0.1, -BZ + 2, -1.5, 5.2, 0.1, C.lamp, deco);
    glowOver(x - 0.1, x + 0.1, -BZ + 2, -1.5, 5.2, 0.1, GLOW.lamp);
  }
  rect(-1.2, 1.2, -BZ + 1, -1, 4.2, 0.08, C.lamp, deco); // koridor lambası
  glowOver(-1.2, 1.2, -BZ + 1, -1, 4.2, 0.08, GLOW.lamp);
  // Acil durum lambaları (kırmızı, elektrik kesilince yanar): koridor ve salonlar
  for (const z of [-22, -12, -3]) rect(-CW + 0.02, -CW + 0.18, z - 0.15, z + 0.15, 3.9, 0.15, GLOW.emergency, deco);
  for (const z of [-21.5, -9.75]) rect(-BX + 0.52, -BX + 0.68, z - 0.15, z + 0.15, 6.05, 0.15, GLOW.emergency, deco);
  // Çıkış tabelaları (yeşil, hep yanar): salon kapılarının üstünde (koridor yüzü)
  for (const [a, b] of SD) rect(-CW + 0.02, -CW + 0.06, a + 0.55, b - 0.55, DOOR_H + 0.35, 0.3, GLOW.exit, deco);

  // ---------------- Salon: masa adaları (her sütunda 2 ada) ----------------
  const pod = (cx, cz) => {
    const L = 6.4;
    rect(cx - L / 2, cx + L / 2, cz - 0.8, cz + 0.8, 0, 0.72, C.deskSide);
    rect(cx - L / 2 - 0.03, cx + L / 2 + 0.03, cz - 0.83, cz + 0.83, 0.72, 0.05, C.desk);
    rect(cx - L / 2, cx + L / 2, cz - 0.03, cz + 0.03, 0.77, 0.5, C.divider); // bölme pano
    for (const s of [-1, 1]) {
      for (const dx of [-2.4, -0.8, 0.8, 2.4]) {
        const x = cx + dx;
        rect(x - 0.3, x + 0.3, cz + s * 0.25 - 0.02, cz + s * 0.25 + 0.02, 0.92, 0.36, C.monitor, deco);
        rect(x - 0.26, x + 0.26, cz + s * 0.27, cz + s * 0.282, 0.96, 0.28, GLOW.screen, deco); // açık ekran (EMP'de söner)
        rect(x - 0.03, x + 0.03, cz + s * 0.25 - 0.03, cz + s * 0.25 + 0.03, 0.77, 0.15, C.steel2, deco);
        rect(x - 0.28, x + 0.28, cz + s * 1.25 - 0.28, cz + s * 1.25 + 0.28, 0.42, 0.08, C.chair, deco);
        rect(x - 0.04, x + 0.04, cz + s * 1.25 - 0.04, cz + s * 1.25 + 0.04, F1, 0.4, C.steel2, deco); // ayak
        rect(x - 0.24, x + 0.24, cz + s * 1.25 - 0.03, cz + s * 1.25 + 0.03, F1, 0.05, C.steel2, deco);
        rect(x - 0.26, x + 0.26, cz + s * 1.55 - 0.04, cz + s * 1.55 + 0.04, 0.5, 0.65, C.chair, deco);
      }
    }
  };
  for (const z of [-8, -13.3]) for (const x of [-17, -9]) pod(x, z);

  // ---------------- Ara bölüm: iki salon arasında geçit + iki toplantı odası ----------------
  // Geçit x ∈ [WX0, WX1]; batısında büyük, doğusunda (koridor tarafı) küçük cam toplantı odası.
  const WX0 = -12.5;
  const WX1 = -9.5;
  const MD = 0.9; // toplantı odası kapısının yarı genişliği (z = 0 ortalı)
  // Salonlarla ara bölüm arasındaki duvar (z = ±MB): geçit ağzı kapı
  wall('z', -MB, -BX + 0.5, -CW - 0.15, IH, [{ a: WX0 + 0.3, b: WX1 - 0.3, y0: 0, y1: DOOR_H }], C.white);
  for (const z of [-MB - 0.21, -MB + 0.15]) {
    rect(WX0 + 0.18, WX0 + 0.31, z, z + 0.06, 0, DOOR_H + 0.1, C.door, deco);
    rect(WX1 - 0.31, WX1 - 0.18, z, z + 0.06, 0, DOOR_H + 0.1, C.door, deco);
    rect(WX0 + 0.18, WX1 - 0.18, z, z + 0.06, DOOR_H - 0.01, 0.12, C.door, deco);
  }
  // Geçide bakan cam duvarlar (alt 1 m dolu, 1.0–2.4 m arası cam), ortada kapı
  for (const x of [WX0, WX1]) {
    wall('x', x, -MB + 0.15, 0, IH, [
      { a: -MB + 0.5, b: -MD - 0.4, y0: 1.0, y1: 2.4 },
      { a: -MD, b: 0, y0: 0, y1: DOOR_H },
    ], C.white);
    rect(x - 0.04, x + 0.04, -MB + 0.5, -MD - 0.4, 1.0, 1.4, C.glass, { glass: true });
    for (const fx of [x - 0.18, x + 0.12]) {
      rect(fx, fx + 0.06, -MD - 0.12, -MD + 0.01, 0, DOOR_H + 0.1, C.door, deco);
      rect(fx, fx + 0.06, -MD - 0.12, 0, DOOR_H - 0.01, 0.12, C.door, deco);
    }
  }
  // Toplantı odası zeminleri: halı (ana zeminin üstünde, çakışmasın)
  rect(-BX + 0.5, WX0 - 0.15, -MB + 0.15, 0, F1, 0.01, C.carpet, deco);
  rect(WX1 + 0.15, -CW - 0.3, -MB + 0.15, 0, F1, 0.01, C.carpet2, deco);
  // Büyük toplantı odası (batı): uzun masa, sandalyeler, beyaz tahta, sunum ekranı
  rect(-19.6, -14.4, -0.7, 0.7, 0, 0.76, C.wood, nm);
  for (const x of [-19, -17.7, -16.3, -15]) box(x, -1.3, 0.5, 0.5, 0.5, C.chair, deco);
  rect(-20, -15, -MB + 0.15, -MB + 0.2, 1.0, 1.4, C.whiteboard, { ...deco, ...nm }); // beyaz tahta
  rect(-19.8, -15.2, -MB + 0.2, -MB + 0.24, 1.0, 0.04, C.steel, { ...deco, ...nm });
  rect(-19, -15.5, MB - 0.2, MB - 0.15, 1.4, 1.3, C.tv, { ...deco, ...nm }); // sunum ekranı
  // Küçük toplantı odası (doğu): yuvarlak masa havası, dört sandalye, duvarda ekran
  rect(-7.6, -5, -0.6, 0.6, 0, 0.76, C.wood, nm);
  for (const x of [-7, -5.6]) box(x, -1.2, 0.5, 0.5, 0.5, C.chair, deco);
  rect(-CW - 0.35, -CW - 0.3, -1.4, 1.4, 1.3, 1.1, C.tv, { ...deco, ...nm });
  // Ara bölüm duvarlarında (salon yüzü) tablolar
  painting('z', -MB - 0.15, -17, 1.7, 1.6, 1.1, 1, -1);
  painting('z', -MB - 0.15, -6.5, 1.7, 1.6, 1.1, 2, -1);

  // ---------------- Salon sonu: arşiv odası + asma kat cam toplantı odası ----------------
  const KH = 2.7;
  const MZ = KH + 0.3; // asma kat zemini
  hut(-16.75, -24.75, 9.5, 5.5, KH, C.white, {
    doors: [{ side: 'n', at: 2.5, w: 1.5 }],
    windows: [{ side: 'n', at: -2, w: 2.2, y0: 1.0, y1: 1.9 }],
    roof: C.steel2,
  });
  rect(-21.3, -12.2, -27.3, -22.2, F1, 0.01, C.white2, deco); // arşiv zemini (laminatın üstünde)
  // Arşiv: raflar ve koliler, yazıcı
  rect(-21.2, -19, -27.4, -26.9, 0, 2.1, C.cabinet);
  rect(-21.1, -19.1, -27.3, -27, 2.1, 0.5, C.cardboard, deco);
  rect(-14, -12.8, -27.3, -26.6, 0, 1.0, C.appliance);
  // Asma kat platformu (arşivin çatısı + merdiven üstüne uzanan kısım)
  rect(-BX + 0.5, -9.8, -BZ + 0.5, -22, KH, 0.3, C.steel2);
  rect(-10.1, -9.8, -22.3, -22, 0, KH, C.steel); // taşıyıcı dikme
  // Cam toplantı odası (asma katta)
  const GH = 2.6;
  rect(-21.3, -12.6, -22.6, -22.5, MZ, GH, C.glass, { glass: true });
  rect(-12.7, -12.6, -BZ + 0.5, -25.4, MZ, GH, C.glass, { glass: true });
  rect(-12.7, -12.6, -23.8, -22.5, MZ, GH, C.glass, { glass: true });
  for (const [x, z] of [[-21.3, -22.55], [-12.65, -22.55], [-12.65, -25.4], [-12.65, -23.8]]) rect(x - 0.06, x + 0.06, z - 0.06, z + 0.06, MZ, GH, C.steel);
  rect(-21.3, -12.6, -BZ + 0.55, -22.5, MZ + GH, 0.12, C.steel, deco);
  box(-17, -25, 3.2, 1.3, 0.76, C.wood, { y: MZ });
  for (const dx of [-1, 0, 1]) for (const s of [-1, 1]) box(-17 + dx, -25 + s * 1.0, 0.45, 0.45, 0.45, C.chair, { ...deco, y: MZ });
  // Korkuluk: platformun salon kenarı (merdiven ağzı boş) ve doğu ucu
  rect(-BX + 0.5, -11.6, -22.12, -22, MZ, RAIL, C.rail);
  rect(-9.92, -9.8, -BZ + 0.5, -22, MZ, RAIL, C.rail);
  for (let x = -21; x < -11.6; x += 1.1) rect(x - 0.03, x + 0.03, -22.15, -21.97, MZ, RAIL - 0.03, C.steel, deco);
  // Metal merdiven: salondan asma kata
  stairs(-10.75, -16.6, 'z', -1, 1.5, 5.4, MZ, C.steel);
  rect(-10.04, -9.98, -22, -16.6, 0, MZ + RAIL, C.glass, { glass: true }); // merdiven yanı: katı cam korkuluk
  rect(-10.06, -9.96, -22, -16.6, MZ + RAIL, 0.06, C.rail, deco); // tutamak
  // Salon arka köşesi: kırmızı kanepe, dolap + koliler, TV, saksı
  rect(-8, -4.6, -BZ + 0.5, -BZ + 1.5, 0, 0.45, C.sofa);
  rect(-8, -4.6, -BZ + 0.5, -BZ + 0.8, 0.45, 0.5, C.sofa, deco);
  rect(-6.9, -5.7, -BZ + 0.52, -BZ + 0.6, 1.8, 0.95, C.tv, deco);
  plant(-3.9, -BZ + 1.1);
  rect(-21.5, -20.2, -21, -17.4, 0, 2.2, C.cabinet);
  rect(-21.4, -20.3, -20.8, -19.3, 2.2, 0.55, C.cardboard, deco);
  rect(-21.4, -20.3, -19, -17.6, 2.2, 0.45, C.cardboard, deco);
  // Doğuş alanı (takım rengi, görünüm) — laminat çizgilerinin üstünde
  rect(-9, -3.6, -26.5, -20.5, F1 + 0.01, 0.01, C.teamR, { ...deco, mirrorColor: C.teamB });

  // ---------------- Koridor ----------------
  // Mutfak tarafı: kırmızı duvar, mutfağa tek kapı
  const RX = CW + 0.15;
  wall('x', RX, -BZ + 0.5, 0, IH, [{ a: -1, b: 0, y0: 0, y1: DOOR_H }], C.redWall); // z ∈ [-1, 1]: aynayla tek kapı
  rect(CW, CW + 0.3, -BZ + 0.5, -KZ - 0.35, IH, OH - IH, C.brick); // mutfağın dışında koridor duvarı tavana kadar (dış duvar)
  // Kapı kasaları (koridor yüzü)
  for (const x of [CW - 0.03, CW + 0.3]) {
    rect(x, x + 0.03, -1.12, -1, 0, DOOR_H + 0.1, C.door, deco);
    rect(x, x + 0.03, -1.12, 0, DOOR_H, 0.12, C.door, deco);
  }
  // Kırmızı duvarda tablolar
  painting('x', CW - 0.01, -4.5, 1.4, 1.1, 1.3, 0, -1);
  painting('x', CW - 0.01, -14, 2.8, 1.0, 0.8, 4, -1);
  painting('x', CW - 0.01, -21, 1.6, 1.2, 1.0, 3, -1);
  // Koridorda siper: bank
  rect(-2.75, -2.2, -14.5, -12.1, 0, 0.45, C.darkWood);
  // Su sebili (+Z tarafında, duvar dibinde)
  rect(CW - 0.4, CW, BZ - 4.3, BZ - 3.7, 0, 1.0, C.counter, nm);
  rect(CW - 0.35, CW - 0.05, BZ - 4.25, BZ - 3.75, 1.0, 0.45, C.waterBottle, { ...deco, ...nm });

  // ---------------- Koridor sonu (+Z, kapalı uç): kahve ve yiyecek otomatları ----------------
  // Koridorun kapalı ucundaki duvara dayalı iki otomat yan yana; önleri koridora (-Z) bakar.
  const vz0 = BZ - 0.5; // uç duvarın iç yüzü
  const vz1 = vz0 - 0.9; // otomatların ön yüzü
  // fr: ön yüzde görünüm parçası — d: ön yüzden koridora doğru uzaklık
  const fr = (xa, xb, d0, d1, y, h, col) => rect(xa, xb, vz1 - d1, vz1 - d0, y, h, col, { ...deco, ...nm });
  // Kahve otomatı (koyu kahverengi gövde, ışıklı ön panel, fincan bölmesi)
  rect(0.6, 2.6, vz1, vz0, 0, 2.0, C.vendCoffee, nm);
  fr(0.75, 2.45, 0, 0.02, 1.15, 0.7, C.coffeePanel); // ışıklı panel
  fr(1.25, 1.95, 0.02, 0.03, 1.3, 0.4, C.cupPrint); // fincan görseli
  fr(1.25, 1.95, 0, 0.05, 0.55, 0.35, C.cupBay); // fincan bölmesi
  for (let i = 0; i < 4; i++) fr(0.82, 0.95, 0, 0.03, 0.95 + i * 0.09, 0.05, C.buttons); // düğmeler
  // Yiyecek otomatı (kırmızı gövde, cam önde renkli raflar)
  rect(-2.6, -0.6, vz1, vz0, 0, 2.0, C.vendSnack, nm);
  fr(-2.0, -0.75, 0, 0.02, 0.6, 1.25, C.snackPane); // cam
  const snack = C.snack;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) fr(-1.93 + c * 0.29, -1.75 + c * 0.29, 0.02, 0.04, 0.68 + r * 0.29, 0.16, snack[(r * 4 + c) % snack.length]);
    fr(-2.0, -0.75, 0.02, 0.035, 0.64 + r * 0.29, 0.02, C.steel);
  }
  fr(-2.45, -2.1, 0, 0.03, 1.2, 0.45, C.plasticDark); // tuş takımı
  fr(-2.0, -0.75, 0, 0.04, 0.12, 0.3, C.tire); // alma bölmesi

  // ---------------- Mutfak (koridorun karşısı, tek oda, iki takıma ortak) ----------------
  // Mutfağın uç duvarları (z = ±KZ); arkası bahçe
  rect(CW + 0.3, BX + 0.5, -KZ - 0.35, -KZ + 0.15, 0, OH, C.brick); // mutfağın uç duvarları artık dış duvar (arkası bahçe)
  // Masa tenisi (ortada)
  rect(10.63, 13.37, -0.76, 0.76, 0, 0.74, C.tableTennis, nm);
  rect(10.63, 13.37, -0.02, 0.02, 0.74, 0.01, C.courtLine, { ...deco, ...nm }); // orta çizgi
  rect(10.63, 13.37, -0.76, -0.72, 0.74, 0.01, C.courtLine, { ...deco, ...nm });
  rect(10.63, 13.37, 0.72, 0.76, 0.74, 0.01, C.courtLine, { ...deco, ...nm });
  rect(11.98, 12.02, -0.9, 0.9, 0.74, 0.16, C.roadPaint, { ...deco, ...nm }); // file
  rect(10.75, 10.9, 0.2, 0.36, 0.745, 0.02, C.teamR, { ...deco, ...nm }); // raket
  rect(13.1, 13.25, -0.36, -0.2, 0.745, 0.02, C.plasticDark, { ...deco, ...nm });
  // Langırt (aynalı): ahşap kasa, yeşil saha, çubuklar ve kırmızı/mavi oyuncular
  {
    const x0 = 7.9;
    const x1 = 9.3;
    const z0 = -8.6;
    const z1 = -7.4;
    rect(x0, x1, z0, z1, 0, 0.88, C.darkWood);
    rect(x0 + 0.08, x1 - 0.08, z0 + 0.08, z1 - 0.08, 0.88, 0.01, C.felt, deco);
    for (let i = 0; i < 8; i++) {
      const x = x0 + 0.17 + i * 0.152;
      rect(x - 0.012, x + 0.012, z0 - 0.25, z1 + 0.25, 0.96, 0.024, C.steel, deco);
      const col = [0, 1, 3, 5].includes(i) ? C.teamB : C.teamR;
      const n = [1, 2, 5, 3, 3, 5, 2, 1][i];
      for (let k = 0; k < n; k++) {
        const z = z0 + ((k + 1) * (z1 - z0)) / (n + 1);
        rect(x - 0.03, x + 0.03, z - 0.025, z + 0.025, 0.89, 0.13, col, deco);
      }
    }
    rect(x0 - 0.06, x0, z0 + 0.45, z1 - 0.45, 0.6, 0.2, C.plasticBlack, deco); // kale ağzı
    rect(x1, x1 + 0.06, z0 + 0.45, z1 - 0.45, 0.6, 0.2, C.plasticBlack, deco);
  }
  // TV köşeleri (aynalı, bahçe kapısının iki yanında): duvarda büyük TV (PS5 oyunu açık), sehpa, PS5, kanepe
  const TVX = BX - 0.5;
  const TZ = -6.5;
  rect(TVX - 0.1, TVX, TZ - 1.7, TZ + 1.7, 1.2, 1.9, C.tv);
  rect(TVX - 0.12, TVX - 0.1, TZ - 1.55, TZ + 1.55, 1.3, 1.7, C.gameSky, deco); // ekran: gökyüzü
  rect(TVX - 0.125, TVX - 0.12, TZ - 1.55, TZ + 1.55, 1.3, 0.55, C.gameField, deco); // çimen
  rect(TVX - 0.13, TVX - 0.125, TZ - 0.35, TZ + 0.05, 1.7, 0.55, C.gameHero, deco); // oyun karakteri
  rect(TVX - 0.13, TVX - 0.125, TZ + 0.6, TZ + 1.2, 2.55, 0.25, C.gameCloud, deco); // bulut
  rect(TVX - 0.8, TVX, TZ - 2, TZ + 2, 0, 0.5, C.wood); // TV sehpası
  rect(TVX - 0.45, TVX - 0.33, TZ + 1.2, TZ + 1.48, 0.5, 0.42, C.plasticWhite); // PS5 (dik): beyaz kapaklar
  rect(TVX - 0.455, TVX - 0.325, TZ + 1.31, TZ + 1.37, 0.52, 0.38, C.plasticBlack, deco); // siyah orta gövde
  rect(TVX - 0.6, TVX - 0.2, TZ - 1.5, TZ - 0.9, 0.5, 0.06, C.plasticDark2, deco); // oyun kutuları
  // Kanepe (TV'ye bakar) + iki berjer + sehpa ve kollar
  rect(15.6, 16.6, TZ - 2.6, TZ + 2.6, 0, 0.45, C.sofa2);
  rect(15.3, 15.6, TZ - 2.6, TZ + 2.6, 0, 1.0, C.sofa2);
  rect(15.3, 16.6, TZ - 2.9, TZ - 2.6, 0, 0.7, C.sofa2);
  rect(15.3, 16.6, TZ + 2.6, TZ + 2.9, 0, 0.7, C.sofa2);
  rect(18.2, 19.4, TZ - 0.8, TZ + 0.8, 0, 0.42, C.wood);
  rect(18.4, 18.6, TZ - 0.3, TZ - 0.1, 0.42, 0.05, C.plasticWhite, deco); // kollar (DualSense)
  rect(18.9, 19.1, TZ + 0.15, TZ + 0.35, 0.42, 0.05, C.plasticDark2, deco);
  for (const s of [-1, 1]) {
    rect(18, 19.2, TZ + s * 2.9, TZ + s * 3.8, 0, 0.45, C.sofa2); // berjer
    rect(18, 19.2, TZ + s * 3.8, TZ + s * 4.1, 0, 0.95, C.sofa2);
  }
  // Tezgâh: uç duvar boyunca dolaplar, üstte tezgâh, evye, kahve makinesi, mikrodalga; köşede buzdolabı
  const KW = -KZ + 0.15; // uç duvarın iç yüzü
  rect(12, 20.6, KW, KW + 0.65, 0, 0.9, C.counter);
  rect(11.95, 20.65, KW, KW + 0.7, 0.9, 0.05, C.countertop, deco);
  rect(14, 15, KW + 0.1, KW + 0.55, 0.93, 0.03, C.sinkSteel, deco); // evye
  rect(16.2, 16.6, KW + 0.05, KW + 0.4, 0.95, 0.45, C.plasticDark, deco); // kahve makinesi
  rect(17.4, 18.1, KW + 0.05, KW + 0.5, 0.95, 0.4, C.appliance, deco); // mikrodalga
  rect(12, 20.6, KW, KW + 0.35, 1.7, 0.75, C.counter, deco); // üst dolaplar
  rect(20.6, 21.5, KW, KW + 0.8, 0, 2.0, C.appliance); // buzdolabı
  // Bar masası + tabureler
  rect(12.6, 14.6, -11, -10.2, 0, 1.05, C.wood);
  for (const x of [12.9, 13.6, 14.3]) {
    rect(x - 0.18, x + 0.18, -9.6, -9.25, 0.7, 0.06, C.chair, deco);
    rect(x - 0.03, x + 0.03, -9.45, -9.4, 0, 0.7, C.steel, deco);
  }
  plant(4.1, KW + 0.95);
  // Mutfak lambaları, acil durum lambaları ve koridor kapısının üstünde çıkış tabelası
  for (const z of [-11, -4.5]) {
    rect(8, 19, z - 0.1, z + 0.1, 5.2, 0.1, C.lamp, deco);
    glowOver(8, 19, z - 0.1, z + 0.1, 5.2, 0.1, GLOW.lamp);
  }
  rect(BX - 0.7, BX - 0.5, -12.15, -11.85, 3.9, 0.15, GLOW.emergency, deco);
  rect(CW + 0.3, CW + 0.46, -10.15, -9.85, 3.9, 0.15, GLOW.emergency, deco);
  rect(CW - 0.06, CW - 0.02, -0.45, 0, DOOR_H + 0.35, 0.3, GLOW.exit, deco); // aynayla kapının ortasında
  plant(21, -12.3, 1.1);
  painting('z', KW, 10.5, 1.8, 1.4, 1.0, 5, 1);
  flipX(bldStart); // salonlar doğuya, mutfak batıya

  // Dış alan (bahçe zemini, giriş holü, otopark, çit, ağaçlar) da "geniş taraf batıda" düzeniyle yazıldı ve
  // X'te aynalanır: oyunda giriş holü, giriş kapısı ve geniş otopark DOĞUDA (ofis tarafı). Veranda mutfakla batıda.
  const outStart = boxes.length;
  // ---------------- Bahçe: binanın çevresi ----------------
  // Katmanlar ayrı yüksekliklerde (titreşme olmasın): zemin betonu < yol/otopark betonu < giriş holü zemini.
  // Bahçe simetrik değil: batıda (giriş tarafı) geniş otopark, diğer kenarlar dar.
  const EX = BX + 0.5; // binanın dış yüzü (X)
  const EZ = BZ + 0.5; // binanın dış yüzü (Z)
  const PW = 1.2; // bina çevresindeki yürüyüş yolu genişliği
  const F2 = F1 + 0.01; // yol ve otopark yüzeyi
  const gnm = { solid: false, mirror: false };
  rect(-GXW, -EX, -GZS, GZ, 0, F1, C.concrete, gnm); // batı: beton
  rect(EX, GX, -GZS, GZ, 0, F1, C.concrete, gnm); // doğu
  rect(-EX, EX, EZ, GZ, 0, F1, C.concrete, gnm); // kuzey
  rect(-EX, EX, -GZS, -EZ, 0, F1, C.concrete, gnm); // güney
  // Beton derzleri (3 m'de bir)
  for (let z = -EZ; z < GZ; z += 3) {
    for (const [x0, x1] of [[-GXW, -EX - PW], [EX + PW, GX]]) rect(x0, x1, z - 0.03, z + 0.03, F1, 0.004, C.joint, gnm);
  }
  for (let x = -GXW + 3; x < GX; x += 3) rect(x - 0.03, x + 0.03, EZ + PW, GZ, F1, 0.004, C.joint, gnm);
  rect(CW + 0.3, EX, -EZ, -KZ - 0.35, 0, F1, C.concrete, deco); // mutfağın uçlarındaki eski boş odaların yeri (aynalı)
  // Yürüyüş yolu (beton): binanın çevresinde
  rect(-EX - PW, -EX, -EZ, EZ, F1, 0.01, C.paving, gnm);
  rect(EX, EX + PW, -EZ, EZ, F1, 0.01, C.paving, gnm);
  rect(-EX - PW, EX + PW, EZ, EZ + PW, F1, 0.01, C.paving, gnm);
  rect(-EX - PW, EX + PW, -EZ - PW, -EZ, F1, 0.01, C.paving, gnm);

  // ---------------- Giriş holü (koridorun uzantısı, tek giriş) ----------------
  // Koridor binanın -Z ucundan dışarı uzar ve BATIYA döner; tek giriş kapısı holün batı duvarında,
  // otoparka bakar (mutfağın bahçe kapısı dışında başka giriş yok).
  const AX0 = -EX - 0.5; // holün batı ucu (giriş kapısının olduğu duvar)
  const AX1 = CW; // holün doğu ucu (koridorun doğu duvarı hizası)
  const AZ0 = -EZ - 7.5; // holün güney duvarı (hol derinliği 7.5 m)
  const AZ1 = -EZ; // binanın güney dış yüzü
  const AT = 0.5; // hol duvar kalınlığı
  const ADZ = [AZ0 + 1, AZ0 + 4.5]; // giriş kapısı: batı duvarında, güney ucuna yakın (z aralığı, 3.5 m)
  const AF = F2 + 0.01; // hol zemini (bahçe yolunun üstünde)
  const anm = { mirror: false };
  const adeco = { solid: false, mirror: false };
  rect(AX0, AX1, AZ0, AZ1, AF, 0.01, C.tile, adeco);
  for (let x = AX0 + 1.5; x < AX1; x += 1.5) rect(x - 0.03, x + 0.03, AZ0, AZ1, AF + 0.01, 0.005, C.tile2, adeco);
  rect(AX0 - AT, AX1 + AT, AZ0 - AT, AZ1, IH, 0.3, C.ceiling, anm); // hol tavanı
  rect(AX0 - AT, AX1 + AT, AZ0 - AT, AZ0, 0, IH, C.brick, anm); // güney duvarı
  rect(AX1, AX1 + AT, AZ0, AZ1, 0, IH, C.brick, anm); // doğu duvarı
  rect(AX0 - AT, -EX, AZ1, AZ1 + 0.5, 0, IH, C.brick, anm); // binadan taşan kısmın kuzey duvarı
  // Batı duvarı + giriş kapısı
  rect(AX0 - AT, AX0, AZ0, ADZ[0], 0, IH, C.brick, anm);
  rect(AX0 - AT, AX0, ADZ[1], AZ1 + 0.5, 0, IH, C.brick, anm);
  rect(AX0 - AT, AX0, ADZ[0], ADZ[1], EH, IH - EH, C.brick, anm);
  for (const x of [AX0 - AT - 0.06, AX0]) {
    rect(x, x + 0.06, ADZ[0] - 0.15, ADZ[0], 0, EH + 0.15, C.steel2, adeco);
    rect(x, x + 0.06, ADZ[1], ADZ[1] + 0.15, 0, EH + 0.15, C.steel2, adeco);
    rect(x, x + 0.06, ADZ[0] - 0.15, ADZ[1] + 0.15, EH, 0.15, C.steel2, adeco);
  }
  rect(AX0 - AT - 1.2, AX0 - AT, ADZ[0] - 0.6, ADZ[1] + 0.6, EH + 0.2, 0.15, C.steel2, adeco); // giriş saçağı
  rect(AX0 - AT - 0.03, AX0 - AT, ADZ[0] + 0.3, ADZ[1] - 0.3, EH + 0.45, 0.5, C.white, adeco); // tabela
  // Turnike hattı: kapının hemen içinde, holü boydan boya keser (7 gövde, aralarında 6 geçiş)
  const TX = AX0 + 4; // turnikelerin X'i
  const TL = 1.4; // gövde uzunluğu (geçiş yönünde)
  const TW = 0.3; // gövde kalınlığı
  const TG = (AZ1 - AZ0 - 7 * TW) / 6; // geçiş genişliği (~0.9 m)
  for (let i = 0; i < 7; i++) {
    const z0 = AZ0 + i * (TW + TG);
    rect(TX - TL / 2, TX + TL / 2, z0, z0 + TW, 0, 1.0, C.steel, anm); // gövde
    rect(TX - TL / 2, TX + TL / 2, z0 - 0.02, z0 + TW + 0.02, 1.0, 0.04, C.turnstileCap, adeco); // üst kapak
    rect(TX - 0.45, TX - 0.3, z0 + 0.08, z0 + TW - 0.08, 1.04, 0.02, i % 2 ? C.ledGreen : C.ledRed, adeco); // ışık
    if (i < 6) rect(TX - 0.04, TX + 0.04, z0 + TW, z0 + TW + TG, 0.85, 0.07, C.rail, anm); // kol: katı, yürüyerek geçilmez (üstünden atlanır)
  }
  // Hol içi: tavan lambası
  rect(AX0 + 1, AX1 - 1, (AZ0 + AZ1) / 2 - 0.1, (AZ0 + AZ1) / 2 + 0.1, 4.2, 0.08, C.lamp, adeco);
  glowOver(AX0 + 1, AX1 - 1, (AZ0 + AZ1) / 2 - 0.1, (AZ0 + AZ1) / 2 + 0.1, 4.2, 0.08, GLOW.lamp, adeco);
  rect(AX0 + 0.02, AX0 + 0.06, ADZ[0] + 1.2, ADZ[1] - 1.2, EH + 0.25, 0.3, GLOW.exit, adeco); // giriş kapısının üstünde çıkış tabelası
  rect(-10.15, -9.85, AZ0, AZ0 + 0.16, 3.6, 0.15, GLOW.emergency, adeco);

  // ---------------- Otopark: giriş kapısından çıkınca, binanın batısı boyunca geniş beton saha ----------------
  // Tek sıra dik park yeri (binaya paralel), önünde araç yolu, yolun öbür yanında ağaçlar. Kapının önü boş.
  const LX0 = -EX - PW; // binanın yanındaki yürüyüş yolunun dış kenarı
  const R1 = LX0 - 0.4; // 1. sıranın binaya yakın kenarı
  const BD = 5; // park yeri derinliği
  const R2 = R1 - BD - 6.5; // 2. sıranın binaya yakın kenarı (arada 6.5 m araç yolu)
  const LZA = AZ1 + 0.5; // otoparkın güney ucu (holün kuzey duvarı hizası)
  const LZB = EZ; // kuzey ucu (binanın kuzey yüzü)
  rect(-GXW, LX0, LZA, LZB, F1, 0.01, C.lot, gnm);
  rect(R1 - 0.06, R1 + 0.06, LZA, LZB, F2, 0.004, C.roadPaint, gnm); // kaldırım çizgisi
  // car: uzunluk ekseni 'x' ya da 'z'; burun +eksen yönünde
  const car = (x, z, axis, col) => {
    const R = (u0, u1, w0, w1, y, h, c, o) => (axis === 'z' ? rect(x + w0, x + w1, z + u0, z + u1, y, h, c, o) : rect(x + u0, x + u1, z + w0, z + w1, y, h, c, o));
    R(-2.1, 2.1, -0.9, 0.9, 0.25, 0.75, col, anm); // gövde
    R(-1.3, 0.8, -0.8, 0.8, 1.0, 0.55, C.carGlass, { glass: true, mirror: false }); // camlı kabin
    R(-1.3, 0.8, -0.8, 0.8, 1.55, 0.06, col, adeco); // tavan
    for (const s of [-1, 1]) {
      for (const u of [-1.35, 1.35]) R(u - 0.33, u + 0.33, s * 0.92 - 0.12, s * 0.92 + 0.12, 0, 0.6, C.tire, adeco); // tekerlek
      R(2.1, 2.13, s * 0.6 - 0.18, s * 0.6 + 0.18, 0.62, 0.15, C.headlamp, adeco); // far
      R(-2.13, -2.1, s * 0.6 - 0.18, s * 0.6 + 0.18, 0.66, 0.12, C.tailLight, adeco); // stop
    }
    R(-2.14, -2.1, -0.35, 0.35, 0.35, 0.12, C.plasticWhite, adeco); // plaka
  };
  const carCols = C.carPaint;
  const BW = 2.8; // park yeri genişliği
  const nb = Math.floor((LZB - LZA) / BW);
  // Tek sıra araba (binaya yakın sıra); araç yolunun öbür yanında, eski 2. sıranın yerinde ağaçlar
  for (let k = 0; k <= nb; k++) rect(R1 - BD, R1, LZA + k * BW - 0.06, LZA + k * BW + 0.06, F2, 0.004, C.roadPaint, gnm);
  for (let k = 0; k < nb; k++) {
    if ((k * 7) % 5 === 0) continue; // birkaç yer boş
    car(R1 - BD / 2, LZA + (k + 0.5) * BW, 'x', carCols[(k * 3) % carCols.length]); // burun binaya
  }
  for (let k = 0; k < nb; k++) {
    if ((k * 7 + 3) % 5 === 0) continue; // eski 2. sırada boş olan yerler
    const x = R2 - BD / 2;
    const z = LZA + (k + 0.5) * BW;
    rect(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0, 1.0, C.trunk, anm); // taç yere yakın: altına/içine girilmez
    box(x, z, 2.4, 2.4, 1.9, C.plant, { y: 0.95, mirror: false });
    box(x, z, 1.5, 1.5, 0.9, C.plant2, { y: 2.85, mirror: false });
  }

  // ---------------- Otopark aydınlatması: gece ışık konisi veren direkler (araç yolu kenarında) ----------------
  const lampZ = [-25, -16, -7];
  const LPX = R2 + 0.3; // direklerin X'i (ağaç sırasının önü)
  for (const z of lampZ) {
    rect(LPX - 0.09, LPX + 0.09, z - 0.09, z + 0.09, 0, 5.0, C.steel2);
    rect(LPX, LPX + 1.15, z - 0.05, z + 0.05, 4.9, 0.1, C.steel2, deco);
    rect(LPX + 0.8, LPX + 1.35, z - 0.2, z + 0.2, 4.75, 0.15, C.poleHead, deco);
  }

  // ---------------- Çatı: korkuluklu düz çatı, klima üniteleri ve su deposu (siper), mutfak ucundan merdiven ----------------
  const RY = OH + 0.3; // çatı yüzeyi
  const PH = 1.0; // korkuluk (parapet) yüksekliği
  // Çatı kaplaması (tavan kutusunun üstünde, ayrı yükseklik)
  rect(-BX - 0.2, CW + 0.3, -BZ - 0.2, 0, RY, 0.01, C.concreteRoofing, deco);
  rect(CW + 0.3, BX + 0.2, -KZ - 0.05, 0, RY, 0.01, C.concreteRoofing, deco);
  // Parapet: binanın çatı kenarları (aynalı); mutfak ucunda merdiven ağzı boş
  const STX = [6.2, 8.0]; // merdiven ağzı (x)
  rect(-BX - 0.5, -BX - 0.2, -BZ - 0.5, 0, RY, PH, C.brick); // salon tarafı
  rect(-BX - 0.5, CW + 0.3, -BZ - 0.5, -BZ - 0.2, RY, PH, C.brick); // uç
  rect(CW, CW + 0.3, -BZ - 0.5, -KZ - 0.35, RY, PH, C.brick); // koridor dış kenarı
  rect(CW + 0.3, STX[0], -KZ - 0.35, -KZ - 0.05, RY, PH, C.brick); // mutfak ucu
  rect(STX[1], BX + 0.5, -KZ - 0.35, -KZ - 0.05, RY, PH, C.brick);
  rect(BX + 0.2, BX + 0.5, -KZ - 0.35, 0, RY, PH, C.brick); // mutfak dış kenarı
  // Klima üniteleri (siper)
  const acUnit = (x, z) => {
    rect(x - 1.2, x + 1.2, z - 0.7, z + 0.7, RY, 1.25, C.acMetal);
    rect(x - 0.55, x + 0.55, z - 0.55, z + 0.55, RY + 1.25, 0.02, C.metalDark, deco); // fan
    rect(x - 1.2, x + 1.2, z - 0.72, z - 0.7, RY + 0.2, 0.85, C.acMetal2, deco); // panjur
  };
  for (const [x, z] of [[-18, -20], [-9, -24], [-15, -11], [-6.5, -15], [-19, -4], [-9, -6]]) acUnit(x, z);
  // Su deposu (mutfak çatısında, ayaklar üstünde) ve havalandırma bacaları
  rect(12, 14.6, -10.3, -7.7, RY, 0.5, C.steel2);
  rect(12.1, 14.5, -10.2, -7.8, RY + 0.5, 2.0, C.waterTank);
  for (const [x, z] of [[17, -13], [9, -3], [-0.5, -20], [-0.5, -9]]) rect(x - 0.3, x + 0.3, z - 0.3, z + 0.3, RY, 1.1, C.ventMetal);
  // Çatıda hayat: güneş panelleri, saksı bahçesi, helikopter pisti ve dev pano (siper ve görüş kesici)
  for (const x of [-4.6, -10.6, -16.6]) for (const z of [-17.4]) rect(x - 1.5, x + 1.5, z - 0.7, z + 0.7, RY, 1.2, C.solar);
  for (const [x, z] of [[-3.4, -22.4], [-13.2, -26.2], [-19.4, -14]]) {
    rect(x - 1.3, x + 1.3, z - 0.5, z + 0.5, RY, 0.7, C.darkWood);
    rect(x - 1.15, x + 1.15, z - 0.4, z + 0.4, RY + 0.7, 0.6, C.plant2);
  }
  rect(3.2, 3.5, -4.2, 4.2, RY + 0.9, 3.1, C.billboard, anm); // pano: altından ayaklar görünür
  for (const z of [-3.6, 0, 3.6]) rect(3.28, 3.42, z - 0.09, z + 0.09, RY, 0.9, C.steel2, anm);
  // Piknik masası (mutfak kanadı)
  rect(8.4, 10.2, -13.2, -12.2, RY, 0.75, C.darkWood);
  for (const z of [-13.9, -11.5]) rect(8.4, 10.2, z - 0.2, z + 0.2, RY, 0.45, C.darkWood);

  // Çatıya merdiven: mutfağın uç duvarının dışında (bahçeden), duvar boyunca çıkar; üstte sahanlık
  stairs(21.5, -17.35, 'x', -1, 1.6, 13.5, RY, C.steel2);
  rect(STX[0], STX[1], -18.15, -KZ - 0.35, RY - 0.3, 0.3, C.steel2); // sahanlık

  flipX(outStart); // giriş holü, otopark ve çatı doğuya

  // ---------------- Veranda: mutfağın bahçe kapısının önünde, gri tenteli beton teras ----------------
  // Doğu tarafı için yazıldı, mutfakla birlikte X'te aynalanır (batıda, otoparka bakar).
  const verStart = boxes.length;
  // Kapı ortada (z ∈ [-GD, GD]); zemin bahçeyle aynı seviyede (basamak/tümsek yok), korkuluk yok.
  const VX0 = EX; // binanın doğu dış yüzü
  const VX1 = EX + 5.5;
  const VZ = 7.5; // yarı uzunluk
  const VY = 3.1; // tente yüksekliği
  rect(VX0 + PW, VX1, -VZ, 0, F1, 0.01, C.paving, deco); // beton plaklar (yürüyüş yoluyla aynı)
  for (let z = -VZ + 1.5; z < 0; z += 1.5) rect(VX0, VX1, z - 0.03, z + 0.03, F2, 0.004, C.joint, deco);
  for (let x = VX0 + 1.5; x < VX1; x += 1.5) rect(x - 0.03, x + 0.03, -VZ, 0, F2, 0.004, C.joint, deco);
  // Tente: gri kumaş, metal dikmeler ve taşıyıcı
  for (const z of [-VZ + 0.1, -2.2]) rect(VX1 - 0.18, VX1 - 0.06, z - 0.06, z + 0.06, 0, VY, C.steel2);
  rect(VX1 - 0.2, VX1, -VZ, 0, VY - 0.12, 0.12, C.steel2, deco);
  rect(VX0, VX1 + 0.3, -VZ, 0, VY, 0.08, C.awning, deco); // tente bezi
  rect(VX1 + 0.22, VX1 + 0.3, -VZ, 0, VY - 0.35, 0.35, C.awning2, deco); // sarkan saçak
  // Masa takımı ve mangal
  rect(VX0 + 2.2, VX0 + 3.4, -5.4, -4.2, 0, 0.75, C.darkWood);
  for (const [x, z] of [[VX0 + 1.6, -4.8], [VX0 + 4.0, -4.8]]) rect(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0, 0.45, C.chair, deco);
  rect(VX0 + 0.3, VX0 + 1.3, -VZ + 0.3, -VZ + 1.1, 0, 0.9, C.grillMetal); // mangal

  flipX(verStart);

  const outStart2 = boxes.length;
  // Bahçe çiti (ahşap): haritanın sınırı
  rect(-GXW - 0.1, -GXW + 0.1, -GZS, GZ, 0, 1.1, C.fence, anm);
  rect(GX - 0.1, GX + 0.1, -GZS, GZ, 0, 1.1, C.fence, anm);
  rect(-GXW, GX, GZ - 0.1, GZ + 0.1, 0, 1.1, C.fence, anm);
  rect(-GXW, GX, -GZS - 0.1, -GZS + 0.1, 0, 1.1, C.fence, anm);
  // Çitin arkasında yüksek bahçe çiti (servi sırası): 1.1 m'lik ahşap çitin üstünden harita dışına atlanıyordu.
  // Boyu en yakın çatıdan (salon / hol çatısı) koşup zıplayanı da tutar.
  const HEDGE = 6.2;
  const hedge = (x0, x1, z0, z1, i) => rect(x0, x1, z0, z1, 0, HEDGE + (i % 3) * 0.35, i % 2 ? C.gardenHedge : C.gardenHedge2, anm);
  {
    const nz = 20;
    const dz = (GZ + GZS) / nz;
    for (let i = 0; i < nz; i++) {
      const z = -GZS + i * dz;
      const d = (i % 2) * 0.12;
      hedge(-GXW - 1.4, -GXW - 0.1 + d, z, z + dz, i);
      hedge(GX + 0.1 - d, GX + 1.4, z, z + dz, i + 1);
    }
    const nx = 18;
    const dx = (GX + GXW + 0.3) / nx;
    for (let i = 0; i < nx; i++) {
      const x = -GXW - 0.15 + i * dx;
      const d = (i % 2) * 0.12;
      hedge(x, x + dx, GZ + 0.1 - d, GZ + 1.4, i);
      hedge(x, x + dx, -GZS - 1.4, -GZS - 0.1 + d, i + 1);
    }
    // Köşeler: iki çit sırası arasında gökyüzü görünmesin
    for (const x of [-GXW - 1.47, GX + 0.16]) for (const z of [-GZS - 1.47, GZ]) rect(x, x + 1.31, z, z + 1.47, 0, HEDGE + 0.52, C.gardenHedge, anm);
  }
  for (let z = -GZS; z <= GZ; z += 2) {
    for (const x of [-GXW, GX]) rect(x - 0.13, x + 0.13, z - 0.08, z + 0.08, 0, 1.3, C.darkWood, adeco);
  }
  for (let x = -GXW + 2; x < GX; x += 2) {
    for (const z of [-GZS, GZ]) rect(x - 0.08, x + 0.08, z - 0.13, z + 0.13, 0, 1.3, C.darkWood, adeco);
  }

  // Ağaçlar (bahçede siper) ve banklar
  const tree = (x, z) => {
    rect(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0, 1.0, C.trunk, anm); // taç yere yakın: altına/içine girilmez
    box(x, z, 2.4, 2.4, 1.9, C.plant, { y: 0.95, mirror: false });
    box(x, z, 1.5, 1.5, 0.9, C.plant2, { y: 2.85, mirror: false });
  };
  for (const [x, z] of [[-18, 33.5], [18, 33.5], [-8, 33.5], [8, 33.5], [12, -35], [24, -35], [16, -22], [16, 22]]) tree(x, z);
  for (const z of [-24, -16, 16, 24]) tree(27.6, z);
  for (const [x, z] of [[28.2, -11.5], [28.2, 11.5]]) {
    rect(x - 0.3, x + 0.3, z - 1.1, z + 1.1, 0, 0.45, C.darkWood, anm); // bank
    rect(x - 0.3, x + 0.3, z - 1.2, z - 1.1, 0, 0.6, C.steel2, adeco);
    rect(x - 0.3, x + 0.3, z + 1.1, z + 1.2, 0, 0.6, C.steel2, adeco);
  }

  flipX(outStart2); // çit ve ağaçlar da (geniş taraf doğuda)

  // Çit dibindeki uzun yürüyüş yolundan çatıya fırlatan pedler: ağaç sırasının iki boşluğunda
  pad(41.2, 4.2, [-13.5, 20, -1], { mirror: false });
  pad(41.2, -9.8, [-13.5, 20, 0], { mirror: false });

  // ---------------- Doğuş ve bayraklar ----------------
  const list = [[-8, -25.5], [-6.5, -25.5], [-5, -25.5], [-8, -23.5], [-6.5, -23.5], [-5, -23.5], [-7.2, -21.5], [-5.3, -21.5]];
  const ffa = [
    [-6.5, -25], [-6.5, 25], [-15.5, -19], [-15.5, 19], [-19.5, -10.65], [-19.5, 10.65], [0, -22], [0, 22],
    [-17, -2.6], [-6.3, 2.4], [-11, 0], [11, -12], [11, 12], [13, 4], [6, -3], [0, -6], [0, 6],
    [30, -14], [30, 14], [-32.3, -11], [-32.3, 11], [-32.3, 0], [-42.3, 20], [-42.3, -20], [-16, -33], [-27, -33], [29.5, -33], [18, -38.5], [-10, -38.5], [16, 33], [0, 36], [9, -22], [9, 22],
  ]
    .map(([x, z]) => [-x, z]) // bina içi ve dış alan aynalandı (veranda tarafındaki noktalar da uyar)
    .map(([x, z]) => [x, 0.1, z, Math.atan2(x, z)]);
  // ---------------- Düzenekler: gece çökmesi, EMP (elektrik kesintisi), kırılabilir camlar, ışıklar ----------------
  const glowSet = new Set(Object.values(GLOW));
  const lights = [];
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    if (!glowSet.has(b.color)) continue;
    boxes.splice(i, 1);
    lights.push({ min: b.min, max: b.max, color: b.color, kind: b.color === GLOW.exit ? 'exit' : b.color === GLOW.emergency ? 'emergency' : 'power' });
  }
  const gadgets = {
    night: true, // maç ilerledikçe hava kararır (son dakikada tam gece)
    emp: true, // ara ara elektrik kesilir: lambalar ve monitörler söner, acil durum ışıkları yanar
    lights,
    // Pencere camları: mermi ya da patlamayla kırılır, bir süre sonra yenilenir (shot: mermiyle de kırılır)
    glass: winGlass.map((gl, id) => ({ id, min: [-gl.max[0], gl.min[1], gl.min[2]], max: [-gl.min[0], gl.max[1], gl.max[2]], color: C.glass, shot: true })),
    // Otopark direklerinin gece ışık konileri: [x, z, baş kayması] (aynalamadan sonraki koordinatlar)
    lamps: lampZ.flatMap((z) => [[-LPX, z, -1.07], [-LPX, -z, -1.07]]),
  };

  return {
    id: 'office',
    palette: C, // renk adları: istemci hangi yüzeyin hangi doku ile boyanacağını buradan anlar
    name: 'OFİS',
    desc: 'AÇIK OFİS · MUTFAK · BAHÇE · OTOPARK',
    indoor: false, // bahçe açık hava: gökyüzü ve bulutlar
    gadgets,
    boxes,
    pads,
    spawns: {
      ffa,
      red: list.map(([x, z]) => [-x, 0.1, z, Math.PI]),
      blue: list.map(([x, z]) => [-x, 0.1, -z, 0]),
    },
    flags: { red: [6.5, 0.1, -19.2], blue: [6.5, 0.1, 19.2] },
    bounds: { x: GXW - 0.6, z: GZS - 0.6, minY: -5, maxY: 22 },
    sky: '#f2efe8',
  };
}
