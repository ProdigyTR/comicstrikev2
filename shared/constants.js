// COMIC STRIKE WEB — ortak oyun ayarları.
// İstemci ve sunucu bu dosyayı birlikte kullanır; dengeyi buradan ayarlayabilirsin.

export const GAME_NAME = 'COMIC STRIKE WEB';
export const SERVER_PORT = 3000;

// ---- Oda ----
export const MAX_PLAYERS = 8;
export const MAX_PER_TEAM = 4;
// Maçı başlatmak için gereken en az oyuncu.
// Tek başına test edebilmen için 1. Gerçek maçlar için sunucuda MIN_PLAYERS=4 ortam değişkeni ver.
export const MIN_PLAYERS_TO_START = 1;

// ---- Ağ ----
export const SERVER_TICK_RATE = 20; // sunucunun saniyedeki güncelleme sayısı
export const CLIENT_SEND_RATE = 30; // istemcinin saniyede gönderdiği girdi paketi
export const INTERP_DELAY = 100; // diğer oyuncular kaç ms geriden gösterilir

// ---- Takımlar ----
export const TEAMS = ['red', 'blue'];
export const TEAM_INFO = {
  red: { name: 'KIRMIZI', color: '#c4493d', dark: '#6e2a22' },
  blue: { name: 'MAVİ', color: '#3f6fa8', dark: '#22384f' },
  ffa: { name: 'HERKES', color: '#9b5de5', dark: '#3c096c' }, // Herkes Tek: takım yok
};

/** a ve b birbirine rakip mi? (Herkes Tek modunda herkes herkese rakip) */
export function isEnemy(a, b) {
  return a !== b && (a.team === 'ffa' || b.team === 'ffa' || a.team !== b.team);
}

// ---- Oyuncu ----
export const PLAYER = {
  RADIUS: 0.35,
  HEIGHT: 1.7,
  EYE: 1.55,
  WALK_SPEED: 5.2,
  RUN_SPEED: 9.2, // Shift ile hızlı koşu
  JUMP_VELOCITY: 6.6,
  GRAVITY: 20,
  MAX_HP: 100,
  RESPAWN_TIME: 3000,
  SPAWN_PROTECTION: 5000, // doğduktan sonra hasar almama süresi (ateş edince biter)
  // Çömelme (Ctrl / C)
  CROUCH_HEIGHT: 1.15,
  CROUCH_EYE: 1.0,
  CROUCH_SPEED: 2.6,
  // Stamina: hızlı koşu tüketir, dururken hızlı, yürürken yavaş dolar.
  // Tamamen biterse MIN_TO_SPRINT'e kadar dolmadan tekrar koşulamaz.
  STAMINA_MAX: 100,
  STAMINA_DRAIN: 20, // koşarken saniyede (~5 sn koşu)
  STAMINA_REGEN_IDLE: 30, // dururken saniyede
  STAMINA_REGEN_MOVE: 12, // yürürken / çömelirken saniyede
  STAMINA_MIN_TO_SPRINT: 25,
  STAMINA_JUMP: 8, // zıplama da biraz yorar
};

// Kayma: koşarken çömelme tuşu. Hızlı başlar, yavaşlayarak çömelme hızına iner; zıplama kaymayı keser (hız korunur).
export const SLIDE = { SPEED: 11.6, MS: 720, MIN_MS: 220, COOLDOWN: 450, STAMINA: 10, STEER: 2.2 };

// Tırmanma: boş ellerle zıplama tuşu basılıyken önündeki alçak engelin üstüne çıkılır
export const MANTLE = { REACH: 0.75, MIN: 0.5, MAX: 1.45, TOTAL: 1.75, SPEED: 5 };

// Can yenileme: bir süre hasar almayan oyuncu kendiliğinden iyileşir
export const REGEN = { DELAY: 5000, PER_SEC: 22 };

// Sunucudaki isabet kutuları (ayak pozisyonuna göre)
export const HITBOX = {
  HEAD_Y: 1.5,
  HEAD_R: 0.24,
  BODY_TOP: 1.32,
  BODY_HALF: 0.36,
  // çömelmişken
  CROUCH_HEAD_Y: 1.02,
  CROUCH_BODY_TOP: 0.86,
  // Bacak bölgesi: gövde kutusunun bu yüksekliğin altındaki kısmı
  LEG_TOP: 0.8,
  CROUCH_LEG_TOP: 0.45,
  // Göğüs bölgesi: gövde kutusunun bu yüksekliğin üstündeki kısmı (silahın CHEST_MULT çarpanı)
  CHEST_BOTTOM: 1.0,
  CROUCH_CHEST_BOTTOM: 0.62,
};

// Vücut bölgesine göre hasar çarpanı: kafa silahın HEADSHOT_MULT değeri, göğüs CHEST_MULT (yoksa 1), karın 1, bacak LEG
export const DAMAGE_ZONE = { LEG: 0.8 };

// Oyuncu - oyuncu çarpışması (bkz. shared/collision.js). Oyuncular iç içe giremez, birbirinin içinden geçemez.
export const COLLIDE = {
  DIST: 0.7, // iki oyuncunun merkezleri arasındaki en az yatay uzaklık (2 × RADIUS)
  SLOP: 0.03, // bu kadarlık iç içelik düzeltilmez (titreme olmasın)
  TEAM_SOFT: 0.12, // takım arkadaşına bu kadar sokulunabilir: karşı taraf bunu görüp kenara itilir (koridor kilitlenmez)
  YIELD: 0.3, // takım arkadaşı üstüme yürüyorsa temasa bu kadar kala yana / geriye açılırım (gecikmeyi telafi eder)
  YIELD_SPEED: 2.5, // en yüksek açılma hızı (m/sn)
  PUSH: 12, // iç içelik başına itme hızı (1/sn)
  PUSH_MAX: 4.5, // en yüksek itme hızı (m/sn)
  HEAD_SLIDE: 3.5, // birinin kafasına basınca yana kayma hızı (m/sn)
  LEAD: 45, // çarpışmada rakip şu anki tahmini yerinde sayılır: girdi + sunucu adımı gecikmesi (ms, üstüne ping eklenir)
  LEAD_MAX: 300, // en fazla bu kadar ileri tahmin (ms)
  LEAD_SPEED: 14, // bundan hızlı yer değiştirme ışınlanmadır, tahmin yapılmaz (m/sn)
  SERVER_DEEP: 0.35, // sunucu: merkezler bundan yakınken daha da yaklaşan hareket reddedilir
};

// Girdi bayrakları (input.f ve snapshot flags)
export const FLAG = { MOVING: 1, RUNNING: 2, AIR: 4, CROUCH: 8, SCOPED: 16, PROTECTED: 32, FROZEN: 64, BURNING: 128, POISONED: 256 };

// Düşme hasarı: yere bu hızdan (m/s) hızlı çarparsan az miktarda can gider.
// ~3 m'den yüksek düşüşler: ev çatısından ~5, apartman çatısından ~9-10 can.
export const FALL = { SAFE_SPEED: 11, DAMAGE_PER_SPEED: 1.4, MAX_DAMAGE: 20 };

// Havuz suyu: suyun içindeki oyuncu her TICK ms'de DAMAGE can kaybeder (ilk TICK hasarsız)
export const WATER = { DAMAGE: 3, TICK: 1000 };

// Sağ tık nişan (AWP dışındaki ateşli silahlar). Nişandayken sapma silahın ADS_SPREAD değerinden gelir;
// SPREAD_MULT sadece ADS_SPREAD'i olmayan silahlar içindir.
export const ADS = { FOV_MULT: 0.78, SPREAD_MULT: 0.35, SPEED_MULT: 0.72 };

// ---- Silahlar ----
// Her oyuncu bir ana silah, bir tabanca ve bir bomba seçer (B tuşu / maç başı). Bıçak herkeste var.
// Tuşlar: 1 ana silah · 2 tabanca · 3 bıçak · 4 bomba (fare tekeri / Q ile de değişir)
// cat: primary | pistol | melee | grenade
//
// Denge (100 can). Sayıları değiştirince: node tools/denge.mjs → docs/BALANCE.md tablosu yeniden üretilir.
//   RANGE_FALL [a, b, m]: a metreye kadar tam hasar, b metreden sonra hasarın m katı (arada doğrusal)
//   BEST [a, b]: silahın en iyi olduğu mesafe (arayüzde gösterilir) · ROLE: rol yazısı
//   HEADSHOT_MULT kafa · CHEST_MULT göğüs (yoksa 1) · DAMAGE_ZONE.LEG bacak çarpanı
//   RECOIL (derece / atış): up yukarı, side yana, pattern yana sapmanın sırası (-1..1), recover toparlanma (derece/sn)
//   ADS_MS nişan alma süresi · SPRINT_OUT_MS koşudan ateşe geçiş · MOVE_MULT yürüme hızı çarpanı
//   RELOAD_MS şarjörde mermi varken, RELOAD_EMPTY_MS şarjör boşken doldurma süresi (sunucu da bunları kullanır)
//   HIP_SPREAD / ADS_SPREAD (radyan): base durarak, move yürürken, run koşarken, air havada; grow atış başına
//   eklenen, max en fazla eklenen sapma · SPREAD_RECOVER (radyan/sn) ateş kesilince toparlanma
//   Eski adlar (SPEED_MULT, RELOAD_TIME, SPREAD_BASE, SPREAD_MOVE, SPREAD_RUN, SPREAD_AIR, FALLOFF, MIN_FALLOFF)
//   aşağıda bu değerlerden türetilir.
export const WEAPONS = {
  rifle: {
    id: 'rifle', cat: 'primary', NAME: 'INK-47', kind: 'gun', DESC: 'Güçlü otomatik tüfek', ROLE: 'TAARRUZ', BEST: [12, 35],
    DAMAGE: 26, HEADSHOT_MULT: 1.7, RANGE_FALL: [30, 70, 0.7], FIRE_INTERVAL: 112, MAG_SIZE: 30, RESERVE: 90, RANGE: 150,
    RELOAD_MS: 1900, RELOAD_EMPTY_MS: 2400, ADS_MS: 240, SPRINT_OUT_MS: 200, MOVE_MULT: 0.97,
    HIP_SPREAD: { base: 0.02, move: 0.028, run: 0.04, air: 0.07, grow: 0.0022, max: 0.022 },
    ADS_SPREAD: { base: 0.0012, move: 0.0035, grow: 0.0005, max: 0.004 }, SPREAD_RECOVER: 0.09,
    RECOIL: { up: 0.52, side: 0.2, pattern: [0, 0.2, -0.2, 0.3, 0.7, 1, 0.8, 0.3, -0.4, -1, -1, -0.6, 0, 0.6, 1, 0.5], recover: 13 },
    AUTO: true,
  },
  awp: {
    id: 'awp', cat: 'primary', NAME: 'AWP', kind: 'gun', DESC: 'Dürbünlü keskin nişancı, kafaya ve göğse tek atış', ROLE: 'KESKİN NİŞANCI', BEST: [30, 150],
    // Kafa (180) ve göğüs (104) tek atış; karına 90, bacağa 72 → iki atış. Yavaş: ıskalarsan ceza büyük.
    DAMAGE: 90, HEADSHOT_MULT: 2, CHEST_MULT: 1.16, RANGE_FALL: [200, 300, 0.9], FIRE_INTERVAL: 1450, MAG_SIZE: 5, RESERVE: 20, RANGE: 300,
    RELOAD_MS: 2600, RELOAD_EMPTY_MS: 3300, ADS_MS: 420, SPRINT_OUT_MS: 280, MOVE_MULT: 0.86,
    // Dürbünsüz çok dağınık, dürbünle durunca neredeyse tam isabet
    HIP_SPREAD: { base: 0.07, move: 0.1, run: 0.14, air: 0.2, grow: 0, max: 0 },
    // Dürbünle durarak sapma yok (mermi tam nişangâha gider); yürürken çok az
    SPREAD_SCOPED: 0, SPREAD_SCOPED_MOVE: 0.004, RECOIL: { up: 1.6, side: 0.2, recover: 6 },
    AUTO: false,
    ZOOM_FOV: [40, 15], // dürbün seviyeleri (sağ tık)
  },
  knife: {
    id: 'knife', cat: 'melee', NAME: 'SHIV', kind: 'melee', ROLE: 'YAKIN DÖVÜŞ', BEST: [0, 2],
    // Sol tık 50 (iki vuruş), sağ tık 75 ağır; arkadan (BACKSTAB) tek vuruş.
    // LUNGE: nişangâhın ucundaki rakip RANGE'den uzakta ama LUNGE.RANGE içindeyse ona doğru atılırsın, vuruş MS sonra iner
    DAMAGE: 50, HEAVY_DAMAGE: 75, HEADSHOT_MULT: 1.2, BACKSTAB: 2.2, FIRE_INTERVAL: 450, HEAVY_INTERVAL: 1000, RANGE: 2.1,
    LUNGE: { RANGE: 3.1, SPEED: 10, MS: 110, CONE: 0.3 },
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: { up: 0, side: 0, recover: 0 },
    SPRINT_OUT_MS: 0, MOVE_MULT: 1.12, AUTO: true, MAG_SIZE: 0,
  },
  he: {
    id: 'he', cat: 'grenade', NAME: 'KABOOM', kind: 'grenade', DESC: 'Patlayıcı bomba',
    DAMAGE: 112, RADIUS: 7, FUSE: 1600, FIRE_INTERVAL: 900, COUNT: 1, SPEED_MULT: 1, MAG_SIZE: 0,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
  },
  poison: {
    id: 'poison', cat: 'grenade', NAME: 'STINKY', kind: 'grenade', DESC: 'Zehir bombası: içindekilerin canı azalır',
    // Patlayınca DURATION boyunca zehirli bulut; içindeki rakipler TICK ms'de bir DAMAGE_TICK can kaybeder
    RADIUS: 4, FUSE: 1800, DURATION: 10000, DAMAGE_TICK: 5, TICK: 500, FIRE_INTERVAL: 900, COUNT: 1, SPEED_MULT: 1, MAG_SIZE: 0,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
  },
  mine: {
    id: 'mine', cat: 'grenade', NAME: 'TIK-TAK', kind: 'grenade', DESC: 'Mayın: atılır, yere oturunca kurulur, rakip basınca patlar',
    // ARM ms sonra kurulur; rakip TRIGGER metreye girince patlar (RADIUS içinde hasar). LIFETIME sonra söner.
    // Bir oyuncunun aynı anda en fazla MAX_ACTIVE mayını olur (fazlası en eskisini söndürür).
    DAMAGE: 140, RADIUS: 4.5, TRIGGER: 1.6, ARM: 1500, LIFETIME: 90000, MAX_ACTIVE: 2, FUSE: 90000,
    FIRE_INTERVAL: 900, COUNT: 2, SPEED_MULT: 1, MAG_SIZE: 0,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
  },
  smoke: {
    id: 'smoke', cat: 'grenade', NAME: 'PUFF', kind: 'grenade', DESC: 'Sis bombası',
    RADIUS: 4.2, FUSE: 1800, DURATION: 16000, FIRE_INTERVAL: 900, COUNT: 1, SPEED_MULT: 1, MAG_SIZE: 0,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
  },
};
Object.assign(WEAPONS, {
  carbine: {
    id: 'carbine', cat: 'primary', NAME: 'STREAK-4', kind: 'gun', DESC: 'İsabetli, hızlı karabina', ROLE: 'TAARRUZ', BEST: [12, 32],
    DAMAGE: 23, HEADSHOT_MULT: 1.6, RANGE_FALL: [26, 62, 0.7], FIRE_INTERVAL: 82, MAG_SIZE: 30, RESERVE: 90, RANGE: 160,
    RELOAD_MS: 1800, RELOAD_EMPTY_MS: 2300, ADS_MS: 220, SPRINT_OUT_MS: 180, MOVE_MULT: 0.98,
    HIP_SPREAD: { base: 0.018, move: 0.025, run: 0.036, air: 0.065, grow: 0.0018, max: 0.018 },
    ADS_SPREAD: { base: 0.0008, move: 0.003, grow: 0.0004, max: 0.003 }, SPREAD_RECOVER: 0.09,
    RECOIL: { up: 0.36, side: 0.13, pattern: [0, -0.2, 0.2, -0.3, -0.7, -1, -0.6, 0, 0.6, 1, 1, 0.5, 0, -0.5], recover: 13 },
    AUTO: true,
  },
  smg: {
    id: 'smg', cat: 'primary', NAME: 'BUZZ-5', kind: 'gun', DESC: 'Çok hızlı, hafif hafif makineli', ROLE: 'YAKIN MESAFE', BEST: [0, 12],
    DAMAGE: 22, HEADSHOT_MULT: 1.5, RANGE_FALL: [10, 26, 0.55], FIRE_INTERVAL: 70, MAG_SIZE: 32, RESERVE: 128, RANGE: 90,
    RELOAD_MS: 1600, RELOAD_EMPTY_MS: 2050, ADS_MS: 190, SPRINT_OUT_MS: 130, MOVE_MULT: 1.06,
    HIP_SPREAD: { base: 0.014, move: 0.018, run: 0.026, air: 0.05, grow: 0.0013, max: 0.013 },
    ADS_SPREAD: { base: 0.003, move: 0.0055, grow: 0.0006, max: 0.006 }, SPREAD_RECOVER: 0.1,
    RECOIL: { up: 0.32, side: 0.17, pattern: [0, 0.4, -0.4, 0.6, -0.2, -0.8, 0.5, 1, -0.6, -1, 0.3, 0.8], recover: 14 },
    AUTO: true,
  },
  lmg: {
    id: 'lmg', cat: 'primary', NAME: 'THUNDER', kind: 'gun', DESC: '100 mermilik ağır makineli', ROLE: 'BASTIRMA', BEST: [30, 60],
    DAMAGE: 24, HEADSHOT_MULT: 1.5, RANGE_FALL: [48, 90, 0.8], FIRE_INTERVAL: 94, MAG_SIZE: 100, RESERVE: 200, RANGE: 150,
    RELOAD_MS: 4200, RELOAD_EMPTY_MS: 5200, ADS_MS: 390, SPRINT_OUT_MS: 310, MOVE_MULT: 0.82,
    HIP_SPREAD: { base: 0.034, move: 0.046, run: 0.06, air: 0.1, grow: 0.0014, max: 0.02 },
    ADS_SPREAD: { base: 0.0016, move: 0.006, grow: 0.0003, max: 0.003 }, SPREAD_RECOVER: 0.06,
    RECOIL: { up: 0.44, side: 0.26, pattern: [0, 0.5, 1, 0.4, -0.5, -1, -0.4, 0.6, 1, 0, -1, -0.6], recover: 10 },
    AUTO: true,
  },
  popper: {
    id: 'popper', cat: 'pistol', NAME: 'POPGUN', kind: 'gun', DESC: 'Hafif, isabetli tabanca', ROLE: 'YEDEK SİLAH', BEST: [0, 14],
    DAMAGE: 24, HEADSHOT_MULT: 1.75, RANGE_FALL: [12, 34, 0.6], FIRE_INTERVAL: 130, MAG_SIZE: 14, RESERVE: 42, RANGE: 120,
    RELOAD_MS: 1300, RELOAD_EMPTY_MS: 1700, ADS_MS: 150, SPRINT_OUT_MS: 110, MOVE_MULT: 1.05,
    HIP_SPREAD: { base: 0.012, move: 0.018, run: 0.028, air: 0.055, grow: 0.004, max: 0.016 },
    ADS_SPREAD: { base: 0.0015, move: 0.004, grow: 0.0012, max: 0.005 }, SPREAD_RECOVER: 0.07,
    RECOIL: { up: 0.75, side: 0.2, pattern: [0.3, -0.5, 0.6, -0.3, 0.2, -0.6], recover: 12 },
    AUTO: false,
  },
  cannon: {
    id: 'cannon', cat: 'pistol', NAME: 'HAND CANNON', kind: 'gun', DESC: '.50 ağır tabanca, yakında kafaya tek atış', ROLE: 'YEDEK SİLAH', BEST: [0, 13],
    DAMAGE: 42, HEADSHOT_MULT: 2.4, RANGE_FALL: [13, 38, 0.6], FIRE_INTERVAL: 260, MAG_SIZE: 7, RESERVE: 21, RANGE: 140,
    RELOAD_MS: 1700, RELOAD_EMPTY_MS: 2200, ADS_MS: 190, SPRINT_OUT_MS: 140, MOVE_MULT: 1.02,
    HIP_SPREAD: { base: 0.02, move: 0.03, run: 0.045, air: 0.09, grow: 0.012, max: 0.03 },
    ADS_SPREAD: { base: 0.0015, move: 0.005, grow: 0.004, max: 0.012 }, SPREAD_RECOVER: 0.06,
    RECOIL: { up: 2.1, side: 0.5, pattern: [0.4, -0.6, 0.8, -0.3, 0.5, -1], recover: 11 },
    AUTO: false,
    TWIRL: true, DEPLOY: 750, // çekilirken parmakta döner
  },
  revolver: {
    id: 'revolver', cat: 'pistol', NAME: 'SIXER', kind: 'gun', DESC: 'Kovboy tabancası: 6 mermi, göğse iki atış yeter', ROLE: 'YEDEK SİLAH', BEST: [0, 22],
    DAMAGE: 46, HEADSHOT_MULT: 2.2, CHEST_MULT: 1.1, RANGE_FALL: [22, 50, 0.65], FIRE_INTERVAL: 380, MAG_SIZE: 6, RESERVE: 30, RANGE: 140,
    RELOAD_MS: 2300, RELOAD_EMPTY_MS: 2600, ADS_MS: 200, SPRINT_OUT_MS: 150, MOVE_MULT: 1.03,
    HIP_SPREAD: { base: 0.018, move: 0.028, run: 0.042, air: 0.08, grow: 0.01, max: 0.025 },
    ADS_SPREAD: { base: 0.0008, move: 0.004, grow: 0.003, max: 0.008 }, SPREAD_RECOVER: 0.05,
    RECOIL: { up: 1.9, side: 0.35, pattern: [0.3, -0.5, 0.6, -0.8, 0.4, -0.2], recover: 9 },
    AUTO: false, KICK: 1.8,
    TWIRL: true, DEPLOY: 750,
  },
  shotgun: {
    id: 'shotgun', cat: 'primary', NAME: 'KA-CHUNK', kind: 'gun', DESC: 'Pompalı: dibinde tek atış, uzakta etkisiz', ROLE: 'BASKIN', BEST: [0, 5],
    // Bir atışta PELLETS saçma, her biri DAMAGE. Tek atış sadece bütün saçmalar gövdeye gelince (≈5 m)
    DAMAGE: 13, PELLETS: 9, PELLET_SPREAD: 0.07, RANGE_FALL: [4.5, 16, 0.15],
    HEADSHOT_MULT: 1.3, FIRE_INTERVAL: 850, MAG_SIZE: 6, RESERVE: 24, RANGE: 40,
    RELOAD_MS: 2500, RELOAD_EMPTY_MS: 2900, ADS_MS: 230, SPRINT_OUT_MS: 190, MOVE_MULT: 0.98,
    HIP_SPREAD: { base: 0.006, move: 0.012, run: 0.02, air: 0.04, grow: 0, max: 0 },
    ADS_SPREAD: { base: 0.002, move: 0.005, grow: 0, max: 0 }, SPREAD_RECOVER: 0.05,
    RECOIL: { up: 2.6, side: 0.5, pattern: [0.4, -0.4], recover: 8 },
    AUTO: false, KICK: 2,
  },
  bazooka: {
    id: 'bazooka', cat: 'primary', NAME: 'BAZOOKA', kind: 'gun', DESC: 'Lazer güdümlü roketatar: sağ tıkla hedefle, roket kırmızı noktaya gider', ROLE: 'PATLAYICI', BEST: [10, 40],
    // Roket SPEED m/s ile gider, ilk çarptığı yerde RADIUS içinde patlar (doğrudan isabet: DAMAGE, çevresi: SPLASH × uzaklık)
    // Half-Life RPG gibi: sağ tık basılıyken kırmızı lazer noktası çıkar; uçuştaki roket her an o noktaya
    // döner (en fazla TURN_RATE rad/s). Lazer kapalıysa roket dümdüz gider.
    ROCKET: true, DAMAGE: 130, SPLASH: 95, RADIUS: 4.5, SPEED: 32, LIFETIME: 7000, HEADSHOT_MULT: 1,
    GUIDED: true, TURN_RATE: 3.2, LASER_RANGE: 200, LASER_TIMEOUT: 400,
    FIRE_INTERVAL: 1200, MAG_SIZE: 1, RESERVE: 3, RANGE: 200,
    RELOAD_MS: 3000, RELOAD_EMPTY_MS: 3000, ADS_MS: 400, SPRINT_OUT_MS: 320, MOVE_MULT: 0.8,
    HIP_SPREAD: { base: 0.01, move: 0.025, run: 0.04, air: 0.06, grow: 0, max: 0 },
    ADS_SPREAD: { base: 0.002, move: 0.006, grow: 0, max: 0 }, SPREAD_RECOVER: 0.05,
    RECOIL: { up: 3, side: 0.6, recover: 7 },
    AUTO: false, KICK: 2.2,
  },
  molotov: {
    id: 'molotov', cat: 'grenade', NAME: 'MOLOTOF', kind: 'grenade', DESC: 'Çarptığı yerde alev halısı: içinden geçen yanar',
    // İlk çarptığı yerde kırılır (en geç FUSE). DURATION boyunca RADIUS içindekiler TICK ms'de bir DAMAGE_TICK yanar
    IMPACT: true, RADIUS: 3.2, CLOUD_H: 1.4, FUSE: 2500, DURATION: 7000, DAMAGE_TICK: 6, TICK: 400,
    FIRE_INTERVAL: 900, COUNT: 1, SPEED_MULT: 1, MAG_SIZE: 0,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
  },
});
Object.assign(WEAPONS, {
  flamer: {
    id: 'flamer', cat: 'primary', NAME: 'DRAGON', kind: 'gun', DESC: 'Alev silahı: yakındakini yakar', ROLE: 'ALAN KONTROLÜ', BEST: [0, 5],
    // SPRAY: mermi yerine püskürtme. RANGE metre içinde, bakış yönünden CONE radyana kadar olan herkese
    // her atışta DAMAGE hasar (duvar arkası etkilenmez)
    SPRAY: 'fire', CONE: 0.2, DAMAGE: 13, HEADSHOT_MULT: 1, RANGE_FALL: [4.5, 8, 0.5], FIRE_INTERVAL: 100, MAG_SIZE: 60, RESERVE: 120, RANGE: 8,
    RELOAD_MS: 2600, RELOAD_EMPTY_MS: 2900, ADS_MS: 260, SPRINT_OUT_MS: 220, MOVE_MULT: 0.92,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: { up: 0.05, side: 0.03, recover: 6 },
    AUTO: true, KICK: 0.25,
  },
  freezer: {
    id: 'freezer', cat: 'primary', NAME: 'BRRR-9', kind: 'gun', DESC: 'Dondurucu: yeterince püskürtürsen rakip donar', ROLE: 'ALAN KONTROLÜ', BEST: [0, 6],
    // CHILL: bu kadar isabet (FREEZE.CHILL_WINDOW arayla) rakibi FREEZE_MS dondurur
    SPRAY: 'ice', CONE: 0.17, DAMAGE: 5, CHILL: 8, FREEZE_MS: 2200, HEADSHOT_MULT: 1, RANGE_FALL: [6, 9, 0.6], FIRE_INTERVAL: 100, MAG_SIZE: 50, RESERVE: 100, RANGE: 9,
    RELOAD_MS: 2600, RELOAD_EMPTY_MS: 2900, ADS_MS: 260, SPRINT_OUT_MS: 220, MOVE_MULT: 0.95,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: { up: 0.04, side: 0.02, recover: 6 },
    AUTO: true, KICK: 0.2,
  },
  flash: {
    id: 'flash', cat: 'grenade', NAME: 'FLASH', kind: 'grenade', DESC: 'Flaş bombası: gören herkesin gözü kamaşır',
    // Patlamayı gören herkes (atan dahil) kör olur: bakıyorsa BLIND ms'ye kadar, arkası dönükse çok daha kısa
    RADIUS: 18, FUSE: 1500, BLIND: 3500, FIRE_INTERVAL: 900, COUNT: 2, SPEED_MULT: 1, MAG_SIZE: 0,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
  },
  frost: {
    id: 'frost', cat: 'grenade', NAME: 'BUZ KÜPÜ', kind: 'grenade', DESC: 'Dondurma bombası: alandaki herkesi dondurur',
    // Alandaki herkes (rakip, takım arkadaşı ve atan) FREEZE_MS boyunca donar. Hasar vermez.
    RADIUS: 4.5, FUSE: 1600, FREEZE_MS: 3000, FIRE_INTERVAL: 900, COUNT: 1, SPEED_MULT: 1, MAG_SIZE: 0,
    SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
  },
});

// ---- Donma ----
// CHILL_WINDOW: dondurucu isabetleri arasında bundan uzun boşluk olursa sayaç sıfırlanır
// IMMUNE: çözüldükten sonra bu süre tekrar donmazsın (sürekli kilitlenmesin)
export const FREEZE = { CHILL_WINDOW: 700, IMMUNE: 1500 };

// ---- Kanca (F) ----
// RANGE metre içindeki bir yüzeye atılır, oyuncuyu SPEED m/s ile oraya çeker. COOLDOWN ms'de bir kullanılır.
export const HOOK = { RANGE: 28, SPEED: 19, MAX_TIME: 1800, COOLDOWN: 5000, ARRIVE: 1.4, HOP: 8, RELEASE_SPEED: 8 };

// ---- Seri öldürme duyuruları ----
// MULTI_WINDOW içinde art arda öldürme (ikili, üçlü...) ve ölmeden yapılan seri
export const STREAK = {
  MULTI_WINDOW: 4000,
  MULTI: { 2: 'İKİLİ ÖLDÜRME!', 3: 'ÜÇLÜ ÖLDÜRME!', 4: 'DÖRTLÜ ÖLDÜRME!', 5: 'KATLİAM!' }, // 5 ve üstü
  ROW: { 3: 'ISINIYOR!', 5: 'DURDURULAMIYOR!', 7: 'ÖLÜM MAKİNESİ!', 10: 'EFSANE!' },
  ENDED: 5, // bu kadarlık seriyi bitiren de duyurulur
};

// Seri ödülleri: ölmeden NEED kişi öldüren kazanır, X ile kullanır (Silah Yarışı'nda yok)
export const KILLSTREAK = {
  ORDER: ['radar', 'supply', 'strike'],
  radar: { NEED: 3, NAME: 'RADAR', DESC: 'Rakipler 20 sn mini haritada', MS: 20000 },
  supply: { NEED: 5, NAME: 'CEPHANE', DESC: 'Can, mermi ve bombalar dolar' },
  strike: { NEED: 7, NAME: 'HAVA DESTEĞİ', DESC: 'Baktığın yere bomba sırası', RANGE: 90, BOMBS: 6, GAP: 3.2, DELAY: 1900, STEP: 130 },
};
// Hava desteğinin bombası (elde taşınmaz)
export const STRIKE_BOMB = { DAMAGE: 130, RADIUS: 5.2 };

// Sahte Kopya: düştüğü yerde atanın karton kopyası dikilir; rakipler (ve botlar) ona ateş eder
WEAPONS.decoy = {
  id: 'decoy', cat: 'grenade', NAME: 'SAHTE KOPYA', kind: 'grenade', DESC: 'Düştüğü yerde senin kopyan dikilir, rakibi kandırır',
  FUSE: 1500, DURATION: 20000, HP: 40, MAX_ACTIVE: 2, FIRE_INTERVAL: 900, COUNT: 2, SPEED_MULT: 1, MAG_SIZE: 0,
  SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
};

// ---- Yay ve oklar ----
// Yay HİÇBİR silah seçim listesinde yok: sadece cephaneliği (map.arsenal) yay içeren haritada elde olur.
// Sol tık basılı: yay gerilir (DRAW_TIME'da tam gerilir), bırakınca ok atılır · sağ tık basılı: yakınlaş · R: germeyi iptal · E: ok türü.
// Ok yer çekimiyle eğik gider; tam gerilmiş okun hızı ARROW.SPEED (her haritada aynı, el alışkanlığı bozulmaz).
WEAPONS.bow = {
  id: 'bow', cat: 'primary', NAME: 'YAY', kind: 'bow', DESC: 'Gerdikçe uzağa giden ok: normal, alevli, zehirli',
  DAMAGE: 55, HEADSHOT_MULT: 1, FIRE_INTERVAL: 420, DRAW_TIME: 620, MIN_POWER: 0.4, RANGE: 200,
  SPREAD_BASE: 0, SPREAD_MOVE: 0, SPREAD_RUN: 0, SPREAD_AIR: 0, RECOIL: 0,
  AUTO: false, MOVE_MULT: 1, DRAW_SLOW: 0.22, ZOOM: 1.9, MAG_SIZE: 0,
};
// Ok türleri. Gövdeye DAMAGE (az gerilmiş okta azalır), kafaya HEAD_DAMAGE (normal: 100 = tek atış).
// fire / poison ayrıca TICKS kez, TICK ms arayla DOT hasar verir (ilk vuruş çarptığı an).
// Her ok kendi sayacını taşır: art arda gelen oklar üst üste biner (2 alevli ok → saniyede 20).
export const ARROW = {
  TYPES: ['normal', 'fire', 'poison'],
  normal: { NAME: 'NORMAL OK', COUNT: 30, DAMAGE: 55, HEAD_DAMAGE: 100, color: '#d9d9d9' },
  fire: { NAME: 'ALEVLİ OK', COUNT: 15, DAMAGE: 22, HEAD_DAMAGE: 60, DOT: 8, TICKS: 4, TICK: 700, color: '#ff7b1c' }, // 22 + 32: iki ok öldürür
  poison: { NAME: 'ZEHİRLİ OK', COUNT: 15, DAMAGE: 12, HEAD_DAMAGE: 50, DOT: 6, TICKS: 9, TICK: 700, color: '#7cd23a' }, // 12 + 54: yavaş ama en çok hasar
  KILL_BONUS: 10, // rakip öldürünce her ok türünden bu kadar
  SHOUT_EVERY: 10, // her 10. okta "YA HAK!" narası (yerin belli olur)
  GRAVITY: 14,
  SPEED: 62, // tam gerilmiş ok (m/sn)
  LIFETIME: 9000, // havada en fazla bu kadar uçar
  STICK: 12000, // duvara saplanan ok bu kadar görünür kalır
};

WEAPONS.awp.KICK = 1.6;
WEAPONS.cannon.KICK = 1.8;

// Eski adları yeni değerlerden türet; eksik alanlara varsayılan ver
for (const w of Object.values(WEAPONS)) {
  w.MOVE_MULT ??= w.SPEED_MULT ?? 1;
  w.SPEED_MULT = w.MOVE_MULT;
  if (typeof w.RECOIL !== 'object') w.RECOIL = { up: 0, side: 0, recover: 0 };
  w.SPRINT_OUT_MS ??= 0;
  w.ADS_MS ??= 220;
  if (w.RELOAD_EMPTY_MS) w.RELOAD_TIME = w.RELOAD_EMPTY_MS;
  if (w.HIP_SPREAD) {
    w.SPREAD_BASE = w.HIP_SPREAD.base;
    w.SPREAD_MOVE = w.HIP_SPREAD.move;
    w.SPREAD_RUN = w.HIP_SPREAD.run;
    w.SPREAD_AIR = w.HIP_SPREAD.air;
  }
  if (w.PELLETS) {
    w.FALLOFF = [w.RANGE_FALL[0], w.RANGE_FALL[1]];
    w.MIN_FALLOFF = w.RANGE_FALL[2];
  }
}

/** Uzaklığa göre hasar çarpanı (RANGE_FALL yoksa 1) */
export function rangeMult(w, dist) {
  const f = w.RANGE_FALL;
  if (!f || !(dist > f[0])) return 1;
  if (dist >= f[1]) return f[2];
  return 1 - ((dist - f[0]) / (f[1] - f[0])) * (1 - f[2]);
}

/** Vücut bölgesinin hasar çarpanı. zone: 'head' | 'chest' | 'body' | 'leg' */
export function zoneMult(w, zone) {
  if (zone === 'head') return w.HEADSHOT_MULT ?? 1;
  if (zone === 'chest') return w.CHEST_MULT ?? 1;
  return zone === 'leg' ? DAMAGE_ZONE.LEG : 1;
}

/** Tek merminin (pompalıda tek saçmanın) hasarı: taban × bölge × uzaklık, yuvarlanmamış */
export const hitDamage = (w, dist, zone = 'body', base = w.DAMAGE) => base * zoneMult(w, zone) * rangeMult(w, dist);

/** Şarjör değiştirme süresi: şarjörde mermi varsa kısa (taktik), boşsa uzun */
export const reloadMs = (w, ammo) => (ammo > 0 ? w.RELOAD_MS : w.RELOAD_EMPTY_MS) ?? w.RELOAD_TIME ?? 0;

/** Bütün mermiler isabet ederse öldürme süresi (ms) ve gereken atış: { shots, ms } */
export function timeToKill(w, dist, zone = 'body', hp = PLAYER.MAX_HP) {
  const dmg = Math.round(hitDamage(w, dist, zone) * (w.PELLETS ?? 1));
  if (!(dmg > 0) || dist > w.RANGE) return { shots: Infinity, ms: Infinity, dmg: 0 };
  const shots = Math.ceil(hp / dmg);
  return { shots, ms: (shots - 1) * w.FIRE_INTERVAL, dmg };
}

// Snapshot'ta silah sırası (indeks). Yeni silahlar sona eklenir.
export const WEAPON_ORDER = ['rifle', 'awp', 'knife', 'he', 'smoke', 'carbine', 'smg', 'lmg', 'popper', 'cannon', 'poison', 'mine', 'revolver', 'shotgun', 'bazooka', 'molotov', 'flamer', 'freezer', 'flash', 'frost', 'decoy', 'bow'];

// Seçilebilir silahlar (yay burada YOK: sadece yay haritasında)
export const LOADOUT_OPTIONS = {
  primary: ['rifle', 'carbine', 'smg', 'lmg', 'shotgun', 'bazooka', 'awp', 'flamer', 'freezer'],
  pistol: ['cannon', 'popper', 'revolver'],
  nade: ['he', 'smoke', 'poison', 'mine', 'molotov', 'flash', 'frost', 'decoy'],
};
export const DEFAULT_LOADOUT = { primary: 'rifle', pistol: 'cannon', nade: 'he' };
export const BUY_TIME = 10000; // doğduktan sonra ateş etmeden bu süre içinde silah değiştirilebilir

/** Geçersiz değerleri varsayılana çeker */
export function cleanLoadout(l) {
  const out = { ...DEFAULT_LOADOUT };
  for (const k of Object.keys(LOADOUT_OPTIONS)) if (l && LOADOUT_OPTIONS[k].includes(l[k])) out[k] = l[k];
  return out;
}

/** Yuva tuşu: 1 ana · 2 tabanca · 3 bıçak · 4 bomba */
export const SLOT_OF_CAT = { primary: 1, pistol: 2, melee: 3, grenade: 4 };

// Eski kodla uyumluluk (botlar vb.)
export const WEAPON = WEAPONS.rifle;

// ---- Bomba fiziği ----
export const GRENADE = {
  THROW_SPEED: 15,
  THROW_UP: 2.5,
  GRAVITY: 18,
  RADIUS: 0.09,
  BOUNCE: 0.4,
  FRICTION: 0.7,
  STEP: 1 / 60,
  // Basılı tutma: kısa basış yakına, CHARGE_TIME kadar tutunca en uzağa
  MIN_POWER: 0.3,
  CHARGE_TIME: 1000,
};

// ---- Karakterler ----
// Her karakterin kendine özel duvar sticker'ı var (T tuşu).
export const CHARACTERS = {
  max: { id: 'max', name: 'CAPTAIN MAX', color: '#ffd23f', accent: '#e63946', tag: 'MAX!' },
  ziggy: { id: 'ziggy', name: 'ZIGGY ZAP', color: '#4cc9f0', accent: '#ffd23f', tag: 'ZAP!' },
  roxy: { id: 'roxy', name: 'ROXY', color: '#ff70a6', accent: '#ffffff', tag: 'XOXO' },
  bones: { id: 'bones', name: 'MR. BONES', color: '#f1faee', accent: '#141414', tag: 'R.I.P.' },
};
export const CHARACTER_IDS = Object.keys(CHARACTERS);
export const SPRAY = { RANGE: 4, SIZE: 1.2, COOLDOWN: 4000 };

// ---- Oyun modları ----
// tdm: takım ölüm maçı (öldürme = puan) · ctf: bayrak kapmaca (rakip bayrağını kendi üssüne getirmek = puan)
export const MODES = {
  tdm: { id: 'tdm', name: 'TAKIM SAVAŞI', desc: 'Öldüren takım puan alır' },
  ctf: { id: 'ctf', name: 'BAYRAK KAP', desc: 'Rakip bayrağını kendi üssüne getir' },
  ffa: { id: 'ffa', name: 'HERKES TEK', desc: 'Takım yok, herkes herkese rakip' },
  kills: { id: 'kills', name: 'ÖLÜM YARIŞI', desc: 'Belirlenen öldürme sayısına ilk ulaşan takım kazanır' },
  gun: { id: 'gun', name: 'SİLAH YARIŞI', desc: 'Her öldürmede silahın değişir, son öldürme bıçakla' },
};
/** Takımsız modlar: herkes herkese rakip */
export const isSolo = (mode) => mode === 'ffa' || mode === 'gun';
// Silah Yarışı sırası. Son basamak bıçak; bıçaklanan (son basamağa kadar) bir seviye geri düşer.
export const GUN_LADDER = ['rifle', 'carbine', 'smg', 'lmg', 'shotgun', 'bazooka', 'awp', 'flamer', 'revolver', 'cannon', 'popper', 'knife'];
// Herkes Tek (FFA): öldürme ödülü ve kazanma şartı
export const FFA = {
  KILL_LIMIT: 20, // bu kadar öldüren kazanır
  KILL_HP: 25, // öldürünce kazanılan can (en fazla MAX_HP)
  KILL_MAGS: 1, // öldürünce kazanılan şarjör (öldürdüğün silaha)
  MAX_MAGS: 10, // yedekte en fazla bu kadar şarjör birikir
};
// Zıplama pedi: üstüne basınca pedin hızıyla fırlatır (harita verisinde pads: [{c:[x,y,z], r, v:[vx,vy,vz]}])
export const PAD = { COOLDOWN: 600, MAX_VY: 20 };

/**
 * Pedden uçarken yön verme: hız korunur, yalnızca yön bükülür. Geriye basan yine yavaşlar.
 * (x, z): şimdiki yatay hız, (tx, tz): tuşların istediği hız. Dönen: yeni [x, z]
 */
export function padSteer(x, z, tx, tz, dt) {
  const L = Math.hypot(x, z);
  const T = Math.hypot(tx, tz);
  const back = L >= 0.5 && tx * x + tz * z < -0.4 * T * L;
  const k = Math.min(1, (L < 0.5 || back ? 1.2 : 0.6) * dt);
  let nx = x + (tx - x) * k;
  let nz = z + (tz - z) * k;
  if (L < 0.5 || back) return [nx, nz];
  const lost = L - (nx * x + nz * z) / L;
  if (lost > 0) {
    nx += (x / L) * lost;
    nz += (z / L) * lost;
  }
  const f = Math.max(L, T) / Math.max(1e-6, Math.hypot(nx, nz));
  return f < 1 ? [nx * f, nz * f] : [nx, nz];
}
export const MODE_IDS = Object.keys(MODES);
export const DEFAULT_MODE = 'tdm';
export const CTF = {
  CAPTURE_LIMIT: 3, // bu kadar bayrak getiren takım kazanır
  PICKUP_RADIUS: 1.4, // bayrağa bu kadar yaklaşınca alınır
  CAPTURE_RADIUS: 2.4, // taşıyıcı kendi üssüne bu kadar yaklaşınca sayı olur
  RETURN_TIME: 20000, // yere düşen bayrak bu süre sonra kendiliğinden üssüne döner
};
// Ölenin düşürdüğü mermi kutusu: üstünden geçen her iki silahına bu kadar şarjör yedek mermi alır
// Altın ördek: maç başladıktan FIRST ms sonra, sonra alındıkça EVERY ms'de bir en sakin köşede çıkar.
// CLEAR: çıkarken en yakın oyuncuya en az bu kadar uzak; FAIR: takımlara uzaklık farkının cezası; BOT: botun ilgisini çeken uzaklık; STRIKE: hava desteği çıkma olasılığı
export const DUCK = { FIRST: 25000, EVERY: 40000, CLEAR: 11, FAIR: 0.25, BOT: 18, STRIKE: 0.3 };
export const DROP = { LIFETIME: 25000, RADIUS: 1.3, MAGS: 1 };
// Takıma işaret (E tuşu / orta tık)
export const MARK = { RANGE: 150, COOLDOWN: 800, LIFETIME: 5000 };

// Puanlama: öldürme +3, asist +1, ölüm -1. Asist: rakibi vurdun, ASSIST_WINDOW içinde başkası öldürdü.
// Takım ateşi açıkken takım arkadaşını öldürmek: TEAMKILL puan (öldürme sayılmaz)
export const SCORE = { KILL: 3, ASSIST: 1, DEATH: -1, TEAMKILL: -3, ASSIST_WINDOW: 5000 };
// İntikam: bir rakip seni (sen onu hiç öldüremeden) KILLS kez öldürürse "ezeli düşman" olur; onu öldürünce BONUS puan
export const REVENGE = { KILLS: 3, BONUS: 2 };
/** Oyuncu puanı */
export const playerScore = (p) =>
  (p.kills ?? 0) * SCORE.KILL + (p.assists ?? 0) * SCORE.ASSIST + (p.deaths ?? 0) * SCORE.DEATH + (p.tks ?? 0) * SCORE.TEAMKILL + (p.revenges ?? 0) * REVENGE.BONUS;

// Lobide host'un seçebileceği maç sonu sınırları (hangisine önce ulaşılırsa maç biter)
export const LIMITS = {
  SCORE: { MIN: 10, MAX: 500, STEP: 10, DEFAULT: 100 },
  FLAGS: { MIN: 1, MAX: 10, STEP: 1, DEFAULT: 3 },
  KILLS: { MIN: 10, MAX: 100, STEP: 5, DEFAULT: 30 }, // Ölüm Yarışı: takımın toplam öldürmesi (varsayılan 30)
  TIME: { MIN: 2, MAX: 30, STEP: 1, DEFAULT: 8 }, // dakika
};

// Maçı baştan başlatma oylaması: host açar, oyuncuların (botlar hariç) yarısından fazlası EVET derse başlar
export const VOTE = { DURATION: 20000, COOLDOWN: 45000 }; // reddedilen oylama COOLDOWN geçmeden tekrar açılamaz

// Sohbet (Enter: herkese, Y: takıma)
export const CHAT = { MAX_LEN: 120, COOLDOWN: 600 };

// Snapshot'taki bayrak durumu kodları
export const FLAG_STATE = { BASE: 0, CARRIED: 1, DROPPED: 2 };

// ---- Maç ----
export const MATCH = {
  SCORE_LIMIT: 100, // varsayılan bitiş puanı (takım puanı; Herkes Tek'te oyuncu puanı)
  TIME_LIMIT: 8 * 60 * 1000, // varsayılan süre
  COUNTDOWN: 3000,
  END_SCREEN: 17500, // maç sonu: son öldürme tekrarı (~5,5 sn) + ödül ekranı
};
