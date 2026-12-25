import { detectLang } from '../i18n.js';
import { cleanLook } from '@comic-strike/shared/looks.js';

const KEY = 'comic-strike-settings';
const VERSION = 3; // 3: varsayılan grafik OTOMATİK oldu (kare hızına göre çözünürlük)

export const DEFAULTS = {
  name: '',
  char: 'max',
  look: cleanLook(null), // görünüm: { g, c, h, s } (shared/looks.js)
  hand: 'right', // viewmodel: sağ / sol el
  loadout: { primary: 'rifle', pistol: 'cannon', nade: 'he' },
  sensitivity: 1,
  fov: 80,
  volume: 0.6,
  quality: 'auto', // auto: kare hızı düşerse çözünürlüğü kendisi azaltır
  shake: 1, // kamera hareketi 0..1 (tepme, adım, patlama sarsıntısı)
  scopeMode: 'hold', // dürbün: 'hold' basılı tut | 'toggle' aç-kapat
  autoFullscreen: 'on', // oyuna tıklayınca tam ekrana geç (Ctrl+W koruması da bununla çalışır)
  lang: detectLang(), // 'tr' | 'en' (ilk açılışta tarayıcı dilinden)
};

/** Bozuk kayıt (boş, metin, aralık dışı sayı) nişanı ya da görüşü bozmasın: [en az, en çok] */
const RANGE = { sensitivity: [0.2, 3], fov: [60, 100], volume: [0, 1], shake: [0, 1] };

function clean(s) {
  for (const [k, [min, max]] of Object.entries(RANGE))
    s[k] = typeof s[k] === 'number' && Number.isFinite(s[k]) ? Math.min(max, Math.max(min, s[k])) : DEFAULTS[k];
  s.name = typeof s.name === 'string' ? s.name : '';
  return s;
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? JSON.parse(raw) : {};
    // Eski LOW / HIGH yeni çizim sisteminde anlamını yitirdi: bir kez otomatiğe al
    if ((saved.v ?? 1) < VERSION) {
      saved.quality = 'auto';
      saved.v = VERSION;
    }
    return clean({ ...DEFAULTS, ...saved, look: cleanLook(saved.look), v: VERSION });
  } catch {
    return { ...DEFAULTS, look: cleanLook(null) };
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* gizli sekme vb. — ayarlar sadece bu oturumda kalır */
  }
}
