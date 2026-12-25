// Sohbet komutları ("/" ile başlar). Çıktı sadece yazan oyuncuya görünür (zar ve /me hariç, onları sunucu yayar).
// DOM'a dokunmaz: hem oyun içi sohbet hem lobi sohbeti aynı işlevleri kullanır, node testleri de doğrudan çağırır.
//
// ctx (çağıran verir):
//   print(parts, cls)  satır yaz. parts: 'yazı' (sözlükten çevrilir) | { raw } (çevrilmez) | { hex } (renk kutusu)
//   look               şu anki görünüm · setLook(patch) · setChar(id) · setName(ad) → Promise {ok, error}
//   settings, applySettings()   · inMatch · ping · emit(olay, veri) · board({ sort, nick }) · clear() · name
import { MSG } from '@comic-strike/shared/protocol.js';
import { CHARACTERS, CHARACTER_IDS, CHAT } from '@comic-strike/shared/constants.js';
import { LOOK_COLORS, HAIR_COLORS, SKIN_TONES, CAMOS, foldTr, findColor } from '@comic-strike/shared/looks.js';

/** Sıralama adları: /top <ad> */
export const BOARD_SORTS = [
  { id: 'xp', tr: 'seviye', en: 'level', alt: ['xp', 'rutbe'] },
  { id: 'kills', tr: 'öldürme', en: 'kills', alt: ['kill', 'k', 'leş'] },
  { id: 'kd', tr: 'kd', en: 'kd', alt: ['k/d', 'oran', 'ratio'] },
  { id: 'headshots', tr: 'kafa', en: 'headshots', alt: ['kafadan', 'hs', 'head'] },
  { id: 'accuracy', tr: 'isabet', en: 'accuracy', alt: ['acc'] },
  { id: 'wins', tr: 'galibiyet', en: 'wins', alt: ['win', 'kazanma'] },
  { id: 'streak', tr: 'seri', en: 'streak', alt: [] },
  { id: 'longest', tr: 'mesafe', en: 'longest', alt: ['uzak', 'uzun', 'distance'] },
];
export const findSort = (text) => {
  const q = foldTr(text);
  return BOARD_SORTS.find((s) => s.id === q || foldTr(s.tr) === q || s.en === q || s.alt.some((a) => foldTr(a) === q))?.id ?? null;
};

const NONE = new Set(['takim', 'team', 'yok', 'none', 'sifirla', 'reset', 'varsayilan', 'default']);
const colorArgs = (list, extra) => (lang) => [...list.map((c) => ({ v: lang === 'en' ? c.en.toLowerCase() : c.tr.toLocaleLowerCase('tr'), hex: c.hex })), ...extra(lang)];

function listColors(ctx, head, list) {
  ctx.print([head]);
  const parts = [];
  for (const c of list) parts.push({ hex: c.hex }, c.tr);
  ctx.print(parts, 'list');
}

function number(text, min, max) {
  const n = Number(String(text).replace(',', '.'));
  return text !== '' && Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function setGender(ctx, g) {
  if (ctx.look.g === g) return ctx.print([g === 'f' ? 'Zaten kız karaktersin.' : 'Zaten erkek karaktersin.']);
  ctx.setLook({ g });
  ctx.print([g === 'f' ? 'Artık kız karaktersin.' : 'Artık erkek karaktersin.'], 'good');
}

function emote(ctx, e, text) {
  if (!ctx.inMatch) return ctx.print(['Bu komut sadece maçta çalışır.'], 'bad');
  ctx.emit(MSG.EMOTE, { e });
  ctx.print([text], 'good');
}

/**
 * Komutlar. tr / en: önerilerde gösterilen ad, alt: diğer yazılışlar (Türkçe harfsiz karşılaştırılır),
 * args: kullanım yazısı, need: argüman zorunlu, opts(lang): argüman önerileri
 */
export const COMMANDS = [
  { id: 'help', tr: 'yardım', en: 'help', alt: ['komutlar', 'commands', '?'], help: 'Komut listesi', run: (ctx) => {
    ctx.print(['KOMUTLAR (sadece sen görürsün):'], 'head');
    for (const c of COMMANDS) ctx.print([{ raw: `/${ctx.lang === 'en' ? c.en : c.tr}${usage(c, ctx.lang)}` }, c.help], 'cmd');
  } },
  { id: 'girl', tr: 'kız', en: 'girl', alt: ['kadın', 'woman', 'female', 'bayan'], help: 'Kız karakter ol', run: (ctx) => setGender(ctx, 'f') },
  { id: 'boy', tr: 'erkek', en: 'boy', alt: ['adam', 'man', 'male', 'bay'], help: 'Erkek karakter ol', run: (ctx) => setGender(ctx, 'm') },
  {
    id: 'gender', tr: 'cinsiyet', en: 'gender', alt: ['sex'], args: ['kız | erkek', 'girl | boy'], help: 'Kız ya da erkek karakter seç',
    opts: (l) => (l === 'en' ? ['girl', 'boy'] : ['kız', 'erkek']).map((v) => ({ v })),
    run: (ctx, arg) => {
      const c = arg ? findCommand(arg) : null; // /kız ve /erkek'in bütün yazılışları geçerli
      if (c?.id !== 'girl' && c?.id !== 'boy') return ctx.print(['Kız ya da erkek yaz. Örnek:', { raw: ctx.lang === 'en' ? '/gender girl' : '/cinsiyet kız' }], arg ? 'bad' : '');
      c.run(ctx, '');
    },
  },
  {
    id: 'color', tr: 'renk', en: 'color', alt: ['colour', 'kıyafet', 'outfit'], args: ['ad | #kod', 'name | #hex'], help: 'Kıyafet rengi ("takım": takım rengi)',
    opts: colorArgs(LOOK_COLORS, (l) => [{ v: l === 'en' ? 'team' : 'takım' }]),
    run: (ctx, arg) => {
      if (!arg) return listColors(ctx, 'Renkler: /renk <ad> ya da /renk #ff8800', LOOK_COLORS);
      if (NONE.has(foldTr(arg))) {
        ctx.setLook({ c: null });
        return ctx.print(['Kıyafetin takım renginde.'], 'good');
      }
      const c = findColor(arg, LOOK_COLORS);
      if (!c) return ctx.print(['Böyle bir renk yok. Liste için: /renk'], 'bad');
      ctx.setLook({ c: c.hex });
      ctx.print(['Kıyafet rengin:', { hex: c.hex }, c.name ? c.name.tr : { raw: c.hex }], 'good');
    },
  },
  {
    id: 'hair', tr: 'saç', en: 'hair', alt: [], args: ['ad | #kod', 'name | #hex'], help: 'Saç rengi',
    opts: colorArgs(HAIR_COLORS, (l) => [{ v: l === 'en' ? 'default' : 'varsayılan' }]),
    run: (ctx, arg) => {
      if (!arg) return listColors(ctx, 'Saç renkleri: /saç <ad> ya da /saç #ff8800', HAIR_COLORS);
      if (NONE.has(foldTr(arg))) {
        ctx.setLook({ h: null });
        return ctx.print(['Saçın karakterin kendi renginde.'], 'good');
      }
      const c = findColor(arg, HAIR_COLORS);
      if (!c) return ctx.print(['Böyle bir saç rengi yok. Liste için: /saç'], 'bad');
      ctx.setLook({ h: c.hex });
      ctx.print(['Saç rengin:', { hex: c.hex }, c.name ? c.name.tr : { raw: c.hex }], 'good');
    },
  },
  {
    id: 'skin', tr: 'ten', en: 'skin', alt: [], args: ['1-6', '1-6'], help: 'Ten rengi (1 açık, 6 koyu)',
    opts: () => SKIN_TONES.map((hex, i) => ({ v: String(i + 1), hex })),
    run: (ctx, arg) => {
      const n = number(arg, 1, SKIN_TONES.length);
      if (n === null || !Number.isInteger(n)) return ctx.print(['1 ile 6 arasında bir sayı yaz. Örnek: /ten 3'], 'bad');
      ctx.setLook({ s: n - 1 });
      ctx.print(['Ten rengin:', { hex: SKIN_TONES[n - 1] }, { raw: String(n) }], 'good');
    },
  },
  {
    id: 'camo', tr: 'kamo', en: 'camo', alt: ['desen', 'kamuflaj', 'camouflage', 'silahdeseni'], args: ['ad', 'name'], help: 'Silah kamuflajı ("yok": düz boya)',
    opts: colorArgs(CAMOS, (l) => [{ v: l === 'en' ? 'none' : 'yok' }]),
    run: (ctx, arg) => {
      if (!arg) return listColors(ctx, 'Kamuflajlar: /kamo <ad>', CAMOS);
      if (NONE.has(foldTr(arg))) {
        ctx.setLook({ w: null });
        return ctx.print(['Silahın kendi boyasında.'], 'good');
      }
      const c = findColor(arg, CAMOS)?.name;
      if (!c) return ctx.print(['Böyle bir kamuflaj yok. Liste için: /kamo'], 'bad');
      ctx.setLook({ w: c.id });
      ctx.print(['Silah kamuflajın:', { hex: c.hex }, c.tr], 'good');
    },
  },
  {
    id: 'char', tr: 'karakter', en: 'character', alt: ['char', 'kahraman'], args: ['isim', 'name'], help: 'Karakterini değiştir',
    opts: () => CHARACTER_IDS.map((id) => ({ v: id })),
    run: (ctx, arg) => {
      const q = foldTr(arg);
      const id = q && (CHARACTER_IDS.find((c) => c === q || foldTr(CHARACTERS[c].name) === q) ?? CHARACTER_IDS.find((c) => c.startsWith(q)));
      if (!id) return ctx.print(['Karakterler:', { raw: CHARACTER_IDS.map((c) => CHARACTERS[c].name).join(', ') }], q ? 'bad' : '');
      ctx.setChar(id);
      ctx.print(['Karakterin:', { raw: CHARACTERS[id].name }], 'good');
    },
  },
  { id: 'rank', tr: 'rank', en: 'rank', alt: ['rütbe', 'kart', 'stats', 'istatistik', 'profil'], args: ['nick', 'nick'], optional: true, help: 'İstatistik kartın (ya da başkasının)', run: (ctx, arg) => {
    const nick = arg || ctx.name;
    if (!nick) { // isimsiz oyuncunun kartı yok: uyar, sıralamayı yine de göster
      ctx.print(['İstatistik için önce bir isim yaz (ana menü).'], 'bad');
      return ctx.board({ sort: 'xp' });
    }
    ctx.board({ nick, card: true });
  } },
  {
    id: 'top', tr: 'top', en: 'top', alt: ['leaderboard', 'sıralama', 'sıra', 'lb'], args: ['sıralama', 'sort'], optional: true, help: 'Sıralama tablosunu aç',
    opts: (l) => BOARD_SORTS.map((s) => ({ v: l === 'en' ? s.en : s.tr })),
    run: (ctx, arg) => {
      const sort = arg ? findSort(arg) : 'xp';
      if (!sort) return ctx.print(['Sıralamalar:', { raw: BOARD_SORTS.map((s) => (ctx.lang === 'en' ? s.en : s.tr)).join(', ') }], 'bad');
      ctx.board({ sort });
    },
  },
  { id: 'ping', tr: 'ping', en: 'ping', alt: ['gecikme'], help: 'Gecikmeni göster', run: (ctx) => ctx.print(ctx.ping > 0 ? [`Gecikme: ${Math.round(ctx.ping)} ms`] : ['Gecikme sadece maçta ölçülür.']) },
  { id: 'fov', tr: 'fov', en: 'fov', alt: ['görüş'], args: ['60-100', '60-100'], help: 'Görüş açısı', run: (ctx, arg) => {
    if (!arg) return ctx.print([`Görüş açısı: ${ctx.settings.fov}`]);
    const n = number(arg, 60, 100);
    if (n === null) return ctx.print(['60 ile 100 arasında bir sayı yaz. Örnek: /fov 90'], 'bad');
    ctx.settings.fov = Math.round(n);
    ctx.applySettings();
    ctx.print([`Görüş açısı: ${ctx.settings.fov}`], 'good');
  } },
  { id: 'sens', tr: 'hassasiyet', en: 'sensitivity', alt: ['sens', 'hassas'], args: ['0.2-3', '0.2-3'], help: 'Fare hassasiyeti', run: (ctx, arg) => {
    if (!arg) return ctx.print([`Fare hassasiyeti: ${ctx.settings.sensitivity}`]);
    const n = number(arg, 0.2, 3);
    if (n === null) return ctx.print(['0.2 ile 3 arasında bir sayı yaz. Örnek: /hassasiyet 1.2'], 'bad');
    ctx.settings.sensitivity = Math.round(n * 100) / 100;
    ctx.applySettings();
    ctx.print([`Fare hassasiyeti: ${ctx.settings.sensitivity}`], 'good');
  } },
  { id: 'name', tr: 'isim', en: 'name', alt: ['nick', 'ad'], args: ['yeni isim', 'new name'], help: 'İsmini değiştir (maç dışında)', run: async (ctx, arg) => {
    if (ctx.inMatch) return ctx.print(['İsim maç sırasında değiştirilemez.'], 'bad');
    if (!arg) return ctx.print(['Yeni ismini de yaz. Örnek: /isim Kaptan'], 'bad');
    const res = await ctx.setName(arg);
    if (!res?.ok) return ctx.print([res?.error ?? 'Bir hata oluştu.'], 'bad');
    ctx.print(['Yeni ismin:', { raw: res.name }], 'good');
  } },
  { id: 'wave', tr: 'selam', en: 'wave', alt: ['merhaba', 'hello', 'hi'], help: 'El salla (diğerleri görür)', run: (ctx) => emote(ctx, 'wave', 'El salladın.') },
  { id: 'dance', tr: 'dans', en: 'dance', alt: ['oyna'], help: 'Dans et (diğerleri görür)', run: (ctx) => emote(ctx, 'dance', 'Dans ediyorsun!') },
  { id: 'roll', tr: 'zar', en: 'roll', alt: ['dice', 'zar at'], help: '1-100 zar at (herkes görür)', run: (ctx) => ctx.emit(MSG.ROLL) },
  { id: 'me', tr: 'me', en: 'me', alt: ['ben'], args: ['eylem', 'action'], help: 'Eylem yaz: "* Kaptan dans ediyor"', run: (ctx, arg) => {
    if (!arg) return ctx.print(['Ne yaptığını da yaz. Örnek: /me dans ediyor'], 'bad');
    ctx.emit(MSG.CHAT, { t: arg.slice(0, CHAT.MAX_LEN), team: false, me: 1 });
  } },
  { id: 'suicide', tr: 'intihar', en: 'suicide', alt: ['kill', 'öl'], help: 'Kendini yeniden doğur (ölüm sayılır)', run: (ctx) => {
    if (!ctx.inMatch) return ctx.print(['Bu komut sadece maçta çalışır.'], 'bad');
    ctx.emit(MSG.SUICIDE);
  } },
  { id: 'clear', tr: 'temizle', en: 'clear', alt: ['cls', 'sil'], help: 'Sohbeti temizle', run: (ctx) => ctx.clear() },
];

const namesOf = (c) => [c.tr, c.en, ...c.alt];
export const usage = (c, lang) => (c.args ? ` ${c.optional ? '[' : '<'}${c.args[lang === 'en' ? 1 : 0]}${c.optional ? ']' : '>'}` : '');

/** Tam ada (Türkçe harf farkı gözetmeden) uyan komut ya da null */
export function findCommand(name) {
  const q = foldTr(name);
  return q ? COMMANDS.find((c) => namesOf(c).some((n) => foldTr(n) === q)) ?? null : null;
}

/** "/renk  Kırmızı " → { name: 'renk', arg: 'Kırmızı', cmd }; "/" ile başlamıyorsa null */
export function parseCommand(text) {
  const m = /^\s*\/\s*(\S*)\s*([\s\S]*)$/.exec(String(text ?? ''));
  if (!m) return null;
  return { name: m[1], arg: m[2].replace(/\s+/g, ' ').trim(), cmd: findCommand(m[1]) };
}

/** İki kısa sözcük arasındaki düzeltme uzaklığı ("yanlış yazdın" önerisi için) */
function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Bilinmeyen komuta en yakın komut adı (yoksa null) */
export function closest(name, lang = 'tr') {
  const q = foldTr(name);
  let best = null;
  let bd = 3;
  for (const c of COMMANDS) {
    for (const n of namesOf(c)) {
      const f = foldTr(n);
      const d = f.startsWith(q) && q.length > 1 ? 0.5 : distance(q, f);
      if (d < bd && d < Math.max(2, f.length * 0.5)) {
        bd = d;
        best = lang === 'en' ? c.en : c.tr;
      }
    }
  }
  return best;
}

/**
 * Yazılana göre öneriler: [{ text: tamamlanınca kutuya yazılacak, label, help?, hex? }]
 * Komut adı yazılırken komutlar, boşluktan sonra o komutun seçenekleri önerilir.
 */
export function suggest(text, lang = 'tr', max = 8) {
  const m = /^\s*\/(\S*)(\s+)?([\s\S]*)$/.exec(String(text ?? ''));
  if (!m) return [];
  if (m[2] === undefined) {
    const q = foldTr(m[1]);
    const out = [];
    for (const c of COMMANDS) {
      const main = lang === 'en' ? c.en : c.tr;
      // Dilin kendi adı uyuyorsa o, yoksa uyan başka yazılış gösterilir
      const hit = foldTr(main).startsWith(q) ? main : namesOf(c).find((n) => foldTr(n).startsWith(q));
      if (hit) out.push({ text: `/${hit}${c.args ? ' ' : ''}`, label: `/${hit}${usage(c, lang)}`, help: c.help, exact: foldTr(hit) === q, own: hit === main });
    }
    // önce tam yazılan, sonra bu dilin kendi adları, sonra diğer yazılışlar
    return out.sort((a, b) => b.exact - a.exact || b.own - a.own).slice(0, q ? max : 99);
  }
  const cmd = findCommand(m[1]);
  if (!cmd?.opts) return [];
  const q = foldTr(m[3]);
  const opts = cmd.opts(lang).filter((o) => foldTr(o.v).startsWith(q));
  if (opts.length === 1 && foldTr(opts[0].v) === q) return [];
  return opts.slice(0, 16).map((o) => ({ text: `/${m[1]} ${o.v}`, label: o.v, hex: o.hex, opt: true }));
}

/** Yazılan komutu çalıştır. Komut değilse false. */
export function runCommand(text, ctx) {
  const p = parseCommand(text);
  if (!p) return false;
  if (!p.name) COMMANDS[0].run(ctx, '');
  else if (!p.cmd) {
    const near = closest(p.name, ctx.lang);
    if (near) ctx.print(['Böyle bir komut yok:', { raw: `/${p.name.slice(0, 24)}` }, 'Bunu mu demek istedin:', { raw: `/${near}` }], 'bad');
    else ctx.print(['Böyle bir komut yok:', { raw: `/${p.name.slice(0, 24)}` }, 'Liste için: /yardım'], 'bad');
  } else p.cmd.run(ctx, p.arg);
  return true;
}
