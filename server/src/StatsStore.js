// Kalıcı istatistikler (nick başına). Tek JSON dosyası; yazma ertelenir (debounce) ve atomiktir (geçici dosya + rename).
// Sunucu diski kalıcı değilse kayıtlar Postgres'te tutulur (bkz. StatsDb.js).
// Bozuk dosya .bak olarak saklanır, sunucu temiz başlar. Hesap / şifre yoktur: aynı nick'i yazan aynı kaydı kullanır.
import fs from 'node:fs';
import path from 'node:path';
import { WEAPONS } from '@comic-strike/shared/constants.js';
import { rankOf } from '@comic-strike/shared/ranks.js';

const VERSION = 1;
/** Kayıttaki sayı alanları (hepsi 0'dan başlar) */
export const STAT_FIELDS = [
  'kills', 'deaths', 'assists', 'headshots', 'shots', 'hits', 'damage', 'bestStreak', 'matches', 'wins', 'losses', 'captures', 'revenges',
  'score', 'playTime', 'longestKill', 'meleeKills', 'botKills', 'botDeaths', 'xp', 'ducks', 'firstSeen', 'lastSeen',
];
const FIELD_SET = new Set(STAT_FIELDS);
const MAX_FIELDS = new Set(['bestStreak', 'longestKill']); // toplanmaz, en büyüğü tutulur

/** Sıralama ölçütleri: değer + listeye girme şartı */
export const MIN_KD_KILLS = 10;
export const MIN_ACC_SHOTS = 100;
const SORTS = {
  xp: { v: (r) => r.xp, ok: (r) => r.xp > 0 },
  kills: { v: (r) => r.kills, ok: (r) => r.kills > 0 },
  kd: { v: (r) => r.kills / Math.max(1, r.deaths), ok: (r) => r.kills >= MIN_KD_KILLS },
  headshots: { v: (r) => r.headshots / Math.max(1, r.kills), ok: (r) => r.kills >= MIN_KD_KILLS },
  accuracy: { v: (r) => r.hits / Math.max(1, r.shots), ok: (r) => r.shots >= MIN_ACC_SHOTS },
  wins: { v: (r) => r.wins, ok: (r) => r.wins > 0 },
  streak: { v: (r) => r.bestStreak, ok: (r) => r.bestStreak > 0 },
  longest: { v: (r) => r.longestKill, ok: (r) => r.longestKill > 0 },
};
export const SORT_IDS = Object.keys(SORTS);

/** Kayıt anahtarı: kırpılmış nick, büyük/küçük harf ve I/ı/İ/i farkı gözetmez ("ILGIN" = "ılgın" = "İlgin") */
export function nickKey(name) {
  if (typeof name !== 'string') return '';
  return name.normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[Iıİ]/g, 'i').toLowerCase().slice(0, 32);
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

export class StatsStore {
  /** file: null → sadece bellekte (testler) */
  constructor({ file = null, db = null, max = 5000, delay = 3000, cacheMs = 0, log = console } = {}) {
    this.file = file;
    this.db = db; // StatsDb: verilirse dosya yerine veritabanı
    this.max = max;
    this.delay = delay;
    this.cacheMs = cacheMs; // sıralama en az bu kadar süre yeniden hesaplanmaz
    this.log = log;
    this.recs = new Map(); // nickKey -> kayıt (Map: "__proto__" gibi nick'ler sorun çıkarmaz)
    this.dirty = false;
    this.timer = null;
    this.rev = 0; // her değişiklikte artar (sıralama önbelleği)
    this.cache = new Map();
    if (file) this.load();
  }

  get size() {
    return this.recs.size;
  }

  // ---------------- Dosya ----------------

  load() {
    let text;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') this.log.error('[stats] okunamadı:', err.message);
      return;
    }
    try {
      const data = JSON.parse(text);
      if (!data || !Array.isArray(data.players)) throw new Error('beklenmeyen biçim');
      for (const raw of data.players) {
        const r = this.clean(raw);
        if (r) this.recs.set(nickKey(r.name), r);
      }
    } catch (err) {
      const bak = `${this.file}.bak`;
      this.log.error(`[stats] dosya bozuk (${err.message}); ${bak} olarak saklandı, sıfırdan başlanıyor`);
      this.recs.clear();
      try {
        fs.copyFileSync(this.file, bak);
      } catch (e) {
        this.log.error('[stats] yedeklenemedi:', e.message);
      }
    }
  }

  /** Dosyadan gelen kaydı doğrula */
  clean(raw) {
    if (!raw || typeof raw !== 'object' || !nickKey(raw.name)) return null;
    const r = this.blank(raw.name.slice(0, 32), 0);
    for (const f of STAT_FIELDS) r[f] = num(raw[f]);
    const w = raw.weapons;
    if (w && typeof w === 'object') for (const k of Object.keys(w)) if (Object.hasOwn(WEAPONS, k) && num(w[k])) r.weapons[k] = num(w[k]);
    return r;
  }

  blank(name, now) {
    const r = { name };
    for (const f of STAT_FIELDS) r[f] = 0;
    r.weapons = Object.create(null); // silah -> öldürme
    r.firstSeen = now;
    r.lastSeen = now;
    return r;
  }

  touch() {
    this.rev++;
    this.dirty = true;
    this.schedule();
  }

  schedule() {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.delay);
    this.timer.unref?.();
  }

  /** Hemen diske yaz (kapanışta da bu çağrılır). Yazılamazsa kayıt bellekte kalır ve yeniden denenir. */
  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.file || !this.dirty) return true;
    const tmp = `${this.file}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify({ v: VERSION, players: [...this.recs.values()] }));
      fs.renameSync(tmp, this.file);
      this.dirty = false;
      return true;
    } catch (err) {
      this.log.error('[stats] yazılamadı:', err.message);
      try {
        fs.rmSync(tmp, { force: true });
      } catch {}
      this.schedule();
      return false;
    }
  }

  // ---------------- Kayıt ----------------

  get(name) {
    return this.recs.get(nickKey(name)) ?? null;
  }

  /**
   * Nick'in sayılarını artır: { kills: 1, xp: 100, longestKill: 34.2 (en büyüğü kalır), weapon: 'rifle' (öldürme) }.
   * Kayıt ilk gerçek olayda açılır; sadece odaya girip çıkan nick'ler yer kaplamaz.
   */
  add(name, delta, now = Date.now()) {
    const key = nickKey(name);
    if (!key) return null;
    let r = this.recs.get(key);
    if (!r) {
      if (this.recs.size >= this.max) this.evict();
      r = this.blank(name.replace(/\s+/g, ' ').trim(), now);
      this.recs.set(key, r);
    }
    this.apply(r, name, delta, now);
    if (this.db) {
      let p = this.db.pending.get(key);
      if (!p) this.db.pending.set(key, (p = this.blank(name, now)));
      this.apply(p, name, delta, now);
      this.db.schedule();
    }
    this.touch();
    return r;
  }

  /** Artışı bir kayda işle */
  apply(r, name, delta, now) {
    r.name = name.replace(/\s+/g, ' ').trim(); // en son yazılış görünür
    r.lastSeen = now;
    for (const f of Object.keys(delta)) {
      if (!FIELD_SET.has(f) || !num(delta[f])) continue;
      r[f] = MAX_FIELDS.has(f) ? Math.max(r[f], delta[f]) : r[f] + delta[f];
    }
    if (delta.weapon && Object.hasOwn(WEAPONS, delta.weapon)) r.weapons[delta.weapon] = (r.weapons[delta.weapon] ?? 0) + 1;
  }

  /** İki kaydın toplamı (b daha yeni) */
  merge(a, b) {
    const r = this.blank(b.name, 0);
    for (const f of STAT_FIELDS) r[f] = MAX_FIELDS.has(f) || f === 'lastSeen' ? Math.max(a[f], b[f]) : a[f] + b[f];
    r.firstSeen = Math.min(a.firstSeen || b.firstSeen, b.firstSeen || a.firstSeen);
    for (const w of [a.weapons, b.weapons]) for (const k of Object.keys(w)) r.weapons[k] = (r.weapons[k] ?? 0) + w[k];
    return r;
  }

  /** Veritabanından gelen güncel kaydı yerine koy */
  put(key, r) {
    if (!this.recs.has(key) && this.recs.size >= this.max) return;
    this.recs.set(key, r);
    this.rev++;
  }

  /** Yer aç: en düşük XP'li, eşitse en uzun süredir görülmeyen %2 silinir */
  evict() {
    const list = [...this.recs.entries()].sort((a, b) => a[1].xp - b[1].xp || a[1].lastSeen - b[1].lastSeen);
    for (const [k] of list.slice(0, Math.max(1, Math.floor(this.max * 0.02)))) this.recs.delete(k);
  }

  // ---------------- Okuma ----------------

  /** Sıralı kayıt listesi (değişmedikçe önbellekten) */
  sorted(sort) {
    const c = this.cache.get(sort);
    if (c && (c.rev === this.rev || Date.now() - c.at < this.cacheMs)) return c.list;
    const s = SORTS[sort];
    const list = [...this.recs.values()].filter(s.ok).sort((a, b) => s.v(b) - s.v(a) || b.xp - a.xp || a.firstSeen - b.firstSeen);
    this.cache.set(sort, { rev: this.rev, at: Date.now(), list });
    return list;
  }

  /** Tablo satırı */
  row(r, pos) {
    const { level } = rankOf(r.xp);
    return {
      pos, name: r.name, xp: Math.round(r.xp), level, kills: r.kills, deaths: r.deaths, kd: Math.round((r.kills / Math.max(1, r.deaths)) * 100) / 100,
      hs: pct(r.headshots, r.kills), acc: pct(r.hits, r.shots), wins: r.wins, streak: r.bestStreak, longest: Math.round(r.longestKill * 10) / 10,
    };
  }

  /** Oyuncu kartı: satır + bütün sayılar + silah başına öldürme */
  card(name, sort = 'xp') {
    const r = this.get(name);
    if (!r) return null;
    const pos = this.sorted(sort).indexOf(r) + 1;
    return {
      ...this.row(r, pos || null), assists: r.assists, headshots: r.headshots, damage: Math.round(r.damage), matches: r.matches, losses: r.losses,
      captures: r.captures, revenges: r.revenges, ducks: r.ducks, score: r.score, playTime: Math.round(r.playTime), meleeKills: r.meleeKills, botKills: r.botKills,
      firstSeen: r.firstSeen, lastSeen: r.lastSeen,
      weapons: Object.entries(r.weapons).sort((a, b) => b[1] - a[1]),
    };
  }

  /**
   * Sıralama: { sort, limit (1..100), nick (kartı istenen), q (nick'te geçen metin) }
   * → { ok, sort, rows, me, total }
   */
  board({ sort, limit, nick, q } = {}) {
    const by = typeof sort === 'string' && Object.hasOwn(SORTS, sort) ? sort : 'xp';
    const n = Math.max(1, Math.min(100, Math.floor(Number(limit)) || 50));
    const list = this.sorted(by);
    const find = nickKey(q);
    const rows = [];
    for (let i = 0; i < list.length && rows.length < n; i++) if (!find || nickKey(list[i].name).includes(find)) rows.push(this.row(list[i], i + 1));
    return { ok: true, sort: by, rows, me: nickKey(nick) ? this.card(nick, by) : null, total: list.length };
  }
}
