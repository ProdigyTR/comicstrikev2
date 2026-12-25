// Sıralama paneli: ana menü, lobi, duraklatma menüsü ve /top · /rank komutlarından açılır.
// Nick'ler her zaman textContent ile yazılır (HTML yorumlanmaz) ve çevrilmez (data-no-i18n).
import { MSG } from '@comic-strike/shared/protocol.js';
import { WEAPONS } from '@comic-strike/shared/constants.js';
import { rankOf, rankOfLevel } from '@comic-strike/shared/ranks.js';
import { getLang } from '../i18n.js';

const $ = (id) => document.getElementById(id);

function el(tag, cls, text, raw = false) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (raw) e.dataset.noI18n = '';
  return e;
}

/** Sekmeler: [sıralama, yazı] */
const TABS = [
  ['xp', 'SEVİYE'], ['kills', 'ÖLDÜRME'], ['kd', 'K/D'], ['headshots', 'KAFA %'], ['accuracy', 'İSABET'], ['wins', 'GALİBİYET'], ['streak', 'SERİ'], ['longest', 'MESAFE'],
];
/** Sütunlar: [başlık, bu sütunu vurgulayan sıralama, değer] */
const COLS = [
  ['K', 'kills', (r) => r.kills],
  ['D', null, (r) => r.deaths],
  ['K/D', 'kd', (r) => r.kd.toFixed(2)],
  ['KAFA', 'headshots', (r) => `${Math.round(r.hs)}%`],
  ['İSABET', 'accuracy', (r) => `${Math.round(r.acc)}%`],
  ['GALİP', 'wins', (r) => r.wins],
  ['SERİ', 'streak', (r) => r.streak],
  ['EN UZUN', 'longest', (r) => `${Math.round(r.longest)} m`],
];
const NOTE = {
  kd: 'K/D sıralaması için en az 10 öldürme gerekir.',
  headshots: 'Kafa yüzdesi sıralaması için en az 10 öldürme gerekir.',
  accuracy: 'İsabet sıralaması için en az 100 atış gerekir.',
};
const MEDAL = ['🥇', '🥈', '🥉'];

const title = (rank) => (getLang() === 'en' ? rank.en : rank.tr);

function duration(sec) {
  const m = Math.floor(sec / 60);
  const h = Math.floor(m / 60);
  return getLang() === 'en' ? (h ? `${h} h ${m % 60} min` : `${m} min`) : h ? `${h} sa ${m % 60} dk` : `${m} dk`;
}

export class Leaderboard {
  /** icons: () => silah id → resim (HUD.icons) */
  constructor({ net, settings, icons }) {
    this.net = net;
    this.settings = settings;
    this.icons = icons;
    this.sort = 'xp';
    this.query = '';
    this.nick = null; // kartı gösterilen oyuncu
    this.seq = 0; // geç gelen eski cevaplar yok sayılır
    for (const [id, text] of TABS) {
      const b = el('button', 'preset', text);
      b.type = 'button';
      b.dataset.sort = id;
      b.addEventListener('click', () => {
        this.sort = id;
        this.load();
      });
      $('lb-tabs').append(b);
    }
    const inp = $('lb-search');
    inp.addEventListener('input', () => {
      this.query = inp.value;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.load(), 250);
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.stopPropagation(); // Enter aramayı bitirir, paneli kapatmaz
      const first = this.rows?.[0];
      if (this.query.trim() && first) this.show(first.name);
      inp.blur();
    });
  }

  /** opts: { sort, nick: kartı açılacak oyuncu } */
  open({ sort = 'xp', nick = null } = {}) {
    this.sort = sort;
    this.query = '';
    $('lb-search').value = '';
    this.nick = nick || this.settings.name || null;
    this.asked = !!nick;
    this.load();
  }

  /** Oyuncu kartını göster */
  show(nick) {
    this.nick = nick;
    this.asked = true;
    this.load();
  }

  async load() {
    const seq = ++this.seq;
    for (const b of $('lb-tabs').children) b.classList.toggle('active', b.dataset.sort === this.sort);
    const res = await this.net.request(MSG.LEADERBOARD, { sort: this.sort, limit: 50, nick: this.nick, q: this.query });
    if (seq !== this.seq) return;
    if (!res?.ok) {
      this.rows = [];
      $('lb-table').replaceChildren(el('p', 'lb-empty', res?.error ?? 'Sıralama alınamadı.'));
      $('lb-card').replaceChildren();
      return;
    }
    this.rows = res.rows;
    this.renderTable(res);
    this.renderCard(res.me);
    $('lb-note').textContent = NOTE[this.sort] ?? 'Bot öldürmek az XP verir, sıralamaya sayılmaz.';
  }

  renderTable({ rows, sort }) {
    const box = $('lb-table');
    if (!rows.length) {
      return box.replaceChildren(el('p', 'lb-empty', this.query.trim() ? 'Bu isimde kimse yok.' : 'Henüz kimse yok. İlk sen ol!'));
    }
    const t = el('table', '');
    const head = el('tr', '');
    head.append(el('th', 'pos', '#'), el('th', 'who', 'OYUNCU'));
    for (const [name, by] of COLS) head.append(el('th', by === sort ? 'on' : '', name));
    const thead = el('thead', '');
    thead.append(head);
    const body = el('tbody', '');
    const mine = this.settings.name?.trim().toLocaleLowerCase('tr');
    for (const r of rows) {
      const tr = el('tr', '');
      if (mine && r.name.toLocaleLowerCase('tr') === mine) tr.classList.add('me');
      if (r.name === this.nick) tr.classList.add('picked');
      const cell = el('td', 'who');
      const who = el('div', 'lb-who');
      cell.append(who);
      const rank = rankOfLevel(r.level);
      const names = el('div', 'names');
      names.append(el('b', '', r.name, true), el('small', '', `${getLang() === 'en' ? 'LV' : 'SV'} ${r.level} · ${title(rank)}`, true));
      who.append(el('i', 'lb-icon', rank.icon, true), names);
      tr.append(el('td', 'pos', MEDAL[r.pos - 1] ?? String(r.pos), true), cell);
      for (const [, by, val] of COLS) tr.append(el('td', by === sort ? 'on' : '', String(val(r)), true));
      tr.addEventListener('click', () => this.show(r.name));
      body.append(tr);
    }
    t.append(thead, body);
    box.replaceChildren(t);
  }

  renderCard(me) {
    const box = $('lb-card');
    if (!me) {
      const msg = !this.nick ? 'İsmini yaz, istatistiklerin burada birikir.' : this.asked ? 'Bu oyuncunun kaydı yok:' : 'Henüz kaydın yok. Bir maç oyna!';
      const p = el('p', 'lb-empty', msg);
      box.replaceChildren(p);
      if (this.nick && this.asked) p.append(el('b', '', ` ${this.nick}`, true));
      return;
    }
    const r = rankOf(me.xp);
    const top = el('div', 'lc-top');
    const names = el('div', 'names');
    names.append(el('b', '', me.name, true), el('span', '', title(r.rank), true));
    top.append(el('i', 'lb-icon', r.rank.icon, true), names, el('em', '', String(r.level), true));
    const bar = el('div', 'lc-bar');
    const fill = el('div', '');
    fill.style.width = `${Math.round(r.k * 100)}%`;
    bar.append(fill, el('span', '', r.to > r.from ? `${me.xp} / ${r.to} XP` : `${me.xp} XP`, true));
    const grid = el('div', 'lc-grid');
    const add = (label, value) => {
      const c = el('div', '');
      c.append(el('small', '', label), el('b', '', String(value), true));
      grid.append(c);
    };
    add('ÖLDÜRME', me.kills);
    add('ÖLÜM', me.deaths);
    add('K/D', me.kd.toFixed(2));
    add('ASİST', me.assists);
    add('KAFADAN', `${me.headshots} (${Math.round(me.hs)}%)`);
    add('İSABET', `${me.acc}%`);
    add('G / M', `${me.wins} / ${me.losses}`);
    add('EN İYİ SERİ', me.streak);
    add('EN UZUN', `${me.longest} m`);
    add('BIÇAK', me.meleeKills);
    add('BAYRAK', me.captures);
    add('İNTİKAM', me.revenges);
    add('ÖRDEK', me.ducks ?? 0);
    add('BOT', me.botKills);
    add('MAÇ', me.matches);
    add('SÜRE', duration(me.playTime));
    const guns = el('div', 'lc-guns');
    const max = me.weapons[0]?.[1] ?? 1;
    for (const [id, n] of me.weapons.slice(0, 6)) {
      const row = el('div', 'lc-gun');
      const src = this.icons()[id];
      let pic;
      if (src) {
        pic = document.createElement('img');
        pic.src = src;
        pic.alt = '';
      } else pic = el('span', '');
      const track = el('div', 'track');
      const f = el('div', '');
      f.style.width = `${Math.max(6, (n / max) * 100)}%`;
      track.append(f, el('span', '', WEAPONS[id]?.NAME ?? id, true));
      row.append(pic, track, el('b', '', String(n), true));
      guns.append(row);
    }
    box.replaceChildren(top, bar, grid);
    if (me.weapons.length) box.append(el('h3', '', 'SİLAHLARI'), guns);
  }
}
