// Oyuncu görünümü ("look"): { g, c, h, s, w }
//   g: 'm' | 'f'                erkek / kız karakter
//   c: '#rrggbb' | null         kıyafet vurgu rengi (null = takım rengi)
//   h: '#rrggbb' | null         saç rengi (null = karakterin kendi rengi)
//   s: 0..5                     ten rengi sırası (SKIN_TONES)
//   w: 'altin' | ... | null     silah kamuflajı (CAMOS; null = silahın kendi boyası)
//
// ÖNEMLİ: vurgu rengi takımı GİZLEYEMEZ. Gövde, kollar ve isim etiketi her zaman takım renginde kalır;
// c pantolona ve küçük parçalara (yelek şeridi, kemer, eldiven...) uygulanır. Rakip takımın rengine
// benzeyen bir vurgu rengi istemcide accentFor() ile süzülmelidir.

const COLOR_RE = /^#[0-9a-f]{6}$/;

/** İsimli renkler. id: Türkçe harfsiz ad (arama anahtarı), alt: diğer yazılışlar */
export const LOOK_COLORS = [
  { id: 'kirmizi', tr: 'Kırmızı', en: 'Red', hex: '#d63a3a' },
  { id: 'turuncu', tr: 'Turuncu', en: 'Orange', hex: '#f28a2e' },
  { id: 'sari', tr: 'Sarı', en: 'Yellow', hex: '#f2cc3a' },
  { id: 'yesil', tr: 'Yeşil', en: 'Green', hex: '#4fa84f' },
  { id: 'nane', tr: 'Nane', en: 'Mint', hex: '#7fdcb5', alt: ['su yesili'] },
  { id: 'turkuaz', tr: 'Turkuaz', en: 'Turquoise', hex: '#2fbfc4', alt: ['cyan', 'teal'] },
  { id: 'mavi', tr: 'Mavi', en: 'Blue', hex: '#3d7bd9' },
  { id: 'lacivert', tr: 'Lacivert', en: 'Navy', hex: '#27386b', alt: ['navy blue'] },
  { id: 'mor', tr: 'Mor', en: 'Purple', hex: '#8a4fd0', alt: ['violet', 'eflatun'] },
  { id: 'pembe', tr: 'Pembe', en: 'Pink', hex: '#f27ab0' },
  { id: 'kahverengi', tr: 'Kahverengi', en: 'Brown', hex: '#7a4b2a', alt: ['kahve'] },
  { id: 'altin', tr: 'Altın', en: 'Gold', hex: '#d9a531' },
  { id: 'gri', tr: 'Gri', en: 'Grey', hex: '#8c8f96', alt: ['gray'] },
  { id: 'siyah', tr: 'Siyah', en: 'Black', hex: '#26262b' },
  { id: 'beyaz', tr: 'Beyaz', en: 'White', hex: '#f4f1e8' },
];

export const HAIR_COLORS = [
  { id: 'siyah', tr: 'Siyah', en: 'Black', hex: '#1f1b1a' },
  { id: 'kahverengi', tr: 'Kahverengi', en: 'Brown', hex: '#5b3620', alt: ['kahve', 'kumral'] },
  { id: 'kizil', tr: 'Kızıl', en: 'Ginger', hex: '#b5482a', alt: ['kirmizi', 'red'] },
  { id: 'sari', tr: 'Sarı', en: 'Blonde', hex: '#e6c260', alt: ['blond', 'yellow', 'sarisin'] },
  { id: 'gri', tr: 'Gri', en: 'Grey', hex: '#b9b6b0', alt: ['gray', 'beyaz', 'white'] },
  { id: 'pembe', tr: 'Pembe', en: 'Pink', hex: '#ef7fb4' },
  { id: 'mor', tr: 'Mor', en: 'Purple', hex: '#8450c4' },
  { id: 'mavi', tr: 'Mavi', en: 'Blue', hex: '#3f84d6' },
  { id: 'yesil', tr: 'Yeşil', en: 'Green', hex: '#58a35a' },
];

/** Ten renkleri: açıktan koyuya (look.s bu listenin sırasıdır; komutta 1..6) */
export const SKIN_TONES = ['#f8d9bd', '#f1c27d', '#dea46f', '#b97a4b', '#8a5433', '#5a3825'];

/** Silah kamuflajları (çizimleri: client/src/fx/Camo.js). hex: listelerde görünen renk */
export const CAMOS = [
  { id: 'orman', tr: 'Orman', en: 'Woodland', hex: '#54733f', alt: ['forest'] },
  { id: 'col', tr: 'Çöl', en: 'Desert', hex: '#c89c60', alt: ['sand', 'kum'] },
  { id: 'kar', tr: 'Kar', en: 'Snow', hex: '#c2d1e0', alt: ['arctic', 'kis'] },
  { id: 'kaplan', tr: 'Kaplan', en: 'Tiger', hex: '#f39a2f' },
  { id: 'zebra', tr: 'Zebra', en: 'Zebra', hex: '#f8f3e7' },
  { id: 'leopar', tr: 'Leopar', en: 'Leopard', hex: '#eebb62' },
  { id: 'cizgi', tr: 'Çizgi roman', en: 'Comic', hex: '#f0503c', alt: ['cizgi roman', 'cizgiroman', 'pop'] },
  { id: 'gokkusagi', tr: 'Gökkuşağı', en: 'Rainbow', hex: '#63bd59' },
  { id: 'seker', tr: 'Şeker', en: 'Candy', hex: '#ff9fc8' },
  { id: 'ordek', tr: 'Ördek', en: 'Duck', hex: '#ffd23c' },
  { id: 'galaksi', tr: 'Galaksi', en: 'Galaxy', hex: '#7a35a8', alt: ['uzay', 'space'] },
  { id: 'lav', tr: 'Lav', en: 'Lava', hex: '#ff7d22', alt: ['magma'] },
  { id: 'altin', tr: 'Altın', en: 'Gold', hex: '#eeb02c' },
  { id: 'elmas', tr: 'Elmas', en: 'Diamond', hex: '#86d3fb', alt: ['pirlanta'] },
  { id: 'karadelik', tr: 'Kara delik', en: 'Dark matter', hex: '#7b2ff2', alt: ['kara delik', 'black hole'] },
];

export const DEFAULT_LOOK = Object.freeze({ g: 'm', c: null, h: null, s: 1, w: null });

/** Arama için sadeleştir: küçük harf, Türkçe harfler İngilizce karşılığına, fazla boşluklar tek boşluğa */
export function foldTr(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[Iıİ]/g, 'i')
    .toLowerCase()
    .replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** '#abc', 'aabbcc', '#AABBCC' → '#aabbcc'; geçersizse null */
export function cleanHex(v) {
  if (typeof v !== 'string') return null;
  let s = v.trim().toLowerCase();
  if (!s.startsWith('#')) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return COLOR_RE.test(s) ? s : null;
}

/** Renk adı ya da onaltılık kod → { hex, name: renk kaydı | null } ya da null */
export function findColor(text, list = LOOK_COLORS) {
  const q = foldTr(text);
  if (!q) return null;
  for (const c of list) if (c.id === q || foldTr(c.en) === q || c.alt?.includes(q)) return { hex: c.hex, name: c };
  if (q.startsWith('#')) {
    const hex = cleanHex(q);
    return hex && { hex, name: list.find((c) => c.hex === hex) ?? null };
  }
  // Tek renge uyan kısaltma ("lac" → lacivert)
  const starts = q.length >= 3 ? list.filter((c) => c.id.startsWith(q) || foldTr(c.en).startsWith(q)) : [];
  return starts.length === 1 ? { hex: starts[0].hex, name: starts[0] } : null;
}

/** Ağdan / kayıttan gelen görünümü temizle: her zaman geçerli yeni bir nesne döner */
export function cleanLook(l) {
  const o = l !== null && typeof l === 'object' ? l : {};
  const s = typeof o.s === 'number' && Number.isInteger(o.s) && o.s >= 0 && o.s < SKIN_TONES.length ? o.s : DEFAULT_LOOK.s;
  return {
    g: o.g === 'f' ? 'f' : 'm',
    c: typeof o.c === 'string' ? cleanHex(o.c) : null,
    h: typeof o.h === 'string' ? cleanHex(o.h) : null,
    s,
    w: CAMOS.some((c) => c.id === o.w) ? o.w : null,
  };
}

export const sameLook = (a, b) => !!a && !!b && a.g === b.g && a.c === b.c && a.h === b.h && a.s === b.s && a.w === b.w;

function hue(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d < 0.18) return null; // gri tonlar: takım rengiyle karışmaz
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/**
 * Oyuncu modelinde kullanılacak vurgu rengi. Renk RAKİP takımın rengine çok yakınsa (kırmızı takımda mavi vurgu,
 * mavi takımda kırmızı vurgu) null döner: o parça takım renginde kalır, uzaktan yanlış takım sanılmaz.
 */
export function accentFor(look, team) {
  const c = look?.c;
  if (!c || (team !== 'red' && team !== 'blue')) return c ?? null;
  const h = hue(c);
  if (h === null) return c;
  const other = team === 'red' ? 214 : 5; // rakip takım renginin tonu
  const diff = Math.abs(((h - other + 540) % 360) - 180);
  return diff < 24 ? null : c;
}
