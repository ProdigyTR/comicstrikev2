// Rütbeler: XP → seviye → unvan. İstemci ve sunucu ortak kullanır.
// Seviye n için gereken toplam XP = BASE × (n-1)^POW (seviye 2: 250, 10: ~7.500, 50: ~104.000)

export const XP = {
  KILL: 100, // gerçek oyuncuyu öldürme
  HEADSHOT: 25, // kafadan öldürme ek ödülü
  ASSIST: 40,
  CAPTURE: 150, // bayrak getirme
  REVENGE: 25,
  WIN: 250, // karşı tarafta en az bir gerçek oyuncu varken kazanma
  MATCH: 50, // maçı bitirme (yine en az bir gerçek rakip varken)
  BOT_KILL: 10, // bot öldürme
  BOT_MATCH_CAP: 200, // bir maçta botlardan kazanılabilecek en çok XP (bot avlayarak sıralamaya çıkılmaz)
};

const BASE = 250;
const POW = 1.55;
export const MAX_LEVEL = 100;

/** Unvanlar: [en düşük seviye, simge, Türkçe, İngilizce] */
export const RANKS = [
  { lvl: 1, icon: '🐣', tr: 'ÇAYLAK', en: 'ROOKIE' },
  { lvl: 3, icon: '💨', tr: 'MERMİ İSRAFÇISI', en: 'AMMO WASTER' },
  { lvl: 6, icon: '🧱', tr: 'KÖŞE BEKÇİSİ', en: 'CORNER CAMPER' },
  { lvl: 9, icon: '🥊', tr: 'SOKAK KABADAYISI', en: 'STREET TOUGH' },
  { lvl: 13, icon: '🧨', tr: 'MAHALLE BELASI', en: 'LOCAL MENACE' },
  { lvl: 17, icon: '🔫', tr: 'TETİKÇİ', en: 'TRIGGERMAN' },
  { lvl: 22, icon: '🎯', tr: 'KELLE AVCISI', en: 'HEAD HUNTER' },
  { lvl: 28, icon: '💥', tr: 'BARUT KRALI', en: 'GUNPOWDER KING' },
  { lvl: 35, icon: '😎', tr: 'BÜYÜK PATRON', en: 'BIG BOSS' },
  { lvl: 43, icon: '🌪', tr: 'KASIRGA', en: 'HURRICANE' },
  { lvl: 52, icon: '💀', tr: "AZRAİL'İN ÇIRAĞI", en: "REAPER'S APPRENTICE" },
  { lvl: 62, icon: '👹', tr: 'SON BÖLÜM CANAVARI', en: 'FINAL BOSS' },
  { lvl: 74, icon: '🏆', tr: 'YAŞAYAN EFSANE', en: 'LIVING LEGEND' },
  { lvl: 88, icon: '🦸', tr: 'ÇİZGİ ROMAN KAHRAMANI', en: 'COMIC BOOK HERO' },
];

/** Bu seviyeye ulaşmak için gereken toplam XP */
export const xpForLevel = (level) => (level <= 1 ? 0 : Math.round(BASE * (level - 1) ** POW));

export function levelOf(xp) {
  const x = Number(xp);
  if (!(x > 0)) return 1;
  let l = Math.min(MAX_LEVEL, Math.floor((x / BASE) ** (1 / POW)) + 1);
  // Yuvarlama payı
  while (l < MAX_LEVEL && x >= xpForLevel(l + 1)) l++;
  while (l > 1 && x < xpForLevel(l)) l--;
  return l;
}

export function rankOfLevel(level) {
  let r = RANKS[0];
  for (const k of RANKS) if (level >= k.lvl) r = k;
  return r;
}

/** { level, rank, xp, from, to, k } — k: sonraki seviyeye ilerleme 0..1 */
export function rankOf(xp) {
  const x = Math.max(0, Number(xp) || 0);
  const level = levelOf(x);
  const from = xpForLevel(level);
  const to = level >= MAX_LEVEL ? from : xpForLevel(level + 1);
  return { level, rank: rankOfLevel(level), xp: x, from, to, k: to > from ? Math.min(1, (x - from) / (to - from)) : 1 };
}
