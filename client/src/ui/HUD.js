import { TEAM_INFO, WEAPONS, SLOT_OF_CAT, FLAG_STATE, TEAMS, MODES, isSolo, ARROW, KILLSTREAK } from '@comic-strike/shared/constants.js';
import { t } from '../i18n.js';

// Silah resmi yoksa (düşme vb.) gösterilecek metin
const KF_TEXT = {
  strike: '✈ HAVA DESTEĞİ', fall: '⤓ DÜŞTÜ', water: '≈ BOĞULDU', suicide: '✖ PES ETTİ',
  // Yay: süreli hasarla gelen öldürme
  arrow_fire: '🔥 ALEVLİ OK', arrow_poison: '☠ ZEHİRLİ OK',
  // NEO-İST Fabrika düzenekleri
  laser: '⚡ LAZER', arm: '✊ ROBOT KOL', mech: '👣 DEV MECH', turret: '◎ TARET', robot: '⚙ ROBOT',
};
// Seri ödülü simgeleri (tek renk çizim)
const REWARD_ICON = {
  radar: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 18.4 5.6"/><circle cx="15.4" cy="13.6" r="1.1" class="f"/></svg>',
  supply: '<svg viewBox="0 0 24 24"><path d="M4 9.5h16v9.5H4zM4 9.5 6.5 6h11L20 9.5M12 11.6v5.2M9.4 14.2h5.2"/></svg>',
  strike: '<svg viewBox="0 0 24 24"><path d="M12 3.2c1 0 1.5 1.4 1.5 3v3.4l7 4v2l-7-2v4l2 1.6v1.6L12 20l-3.5.8v-1.6l2-1.6v-4l-7 2v-2l7-4V6.2c0-1.6.5-3 1.5-3z"/></svg>',
};
const CHAT_LIFE = 10000; // sohbet satırı bu kadar ms sonra solar

const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Oyun içi arayüz (DOM). Değerler değişmedikçe DOM'a dokunmaz. */
export class HUD {
  constructor() {
    this.hits = []; // hasar yönü yayları
    this.root = $('hud');
    this.cache = {};
    this.icons = {}; // silah id -> resim (dataURL), bkz. weaponIcons.js
  }

  setWeaponIcons(icons) {
    this.icons = icons;
  }

  /** Öldürme akışı için silah resmi (resim yoksa yazı) */
  weaponIcon(id, small = false) {
    const src = this.icons[id];
    if (!src) return el('span', 'kf-icon', KF_TEXT[id] ?? WEAPONS[id]?.NAME ?? '✹');
    const img = document.createElement('img');
    img.className = small ? 'kf-gun small' : 'kf-gun';
    img.src = src;
    img.alt = WEAPONS[id]?.NAME ?? id;
    img.title = img.alt;
    return img;
  }

  set(key, value, apply) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    apply(value);
  }

  show() {
    this.root.classList.remove('hidden');
    this.cache = {};
    $('killfeed').replaceChildren();
    $('chat-log').replaceChildren();
    $('score-feed').replaceChildren();
    $('damage-dirs').replaceChildren();
    this.hits = [];
    // Önceki maçın son duyurusu / isabeti: gizli panel yeniden görününce animasyonu baştan oynamasın
    for (const e of this.root.querySelectorAll('.show')) e.classList.remove('show');
    this.hideEnd();
    this.respawn(null);
    this.setProtection(null);
    this.setFlags(null);
    this.center('');
  }

  hide() {
    this.root.classList.add('hidden');
    this.scoreboard(false);
  }

  setHealth(hp) {
    this.set('hp', hp, () => {
      $('hp-val').textContent = hp;
      $('hp-bar').style.width = `${hp}%`;
      $('health').classList.toggle('low', hp <= 30);
    });
  }

  /** def: silah tanımı, count: şarjördeki mermi / bomba sayısı (bıçakta null), reserve: yedek mermi */
  setAmmo(def, count, reloading, reserve = null) {
    this.set('ammo', `${def.id}|${count}|${reloading}|${reserve}`, () => {
      const gun = def.kind === 'gun';
      const dry = gun && count <= 0 && !(reserve > 0);
      $('weapon-name').textContent = def.NAME;
      $('ammo-val').textContent = count === null ? '∞' : count;
      $('ammo-max').textContent = gun ? `/ ${reserve ?? 0}` : def.kind === 'grenade' ? 'ADET' : def.kind === 'bow' ? 'OK' : '';
      $('ammo').classList.toggle('low', gun && count <= Math.max(1, Math.floor(def.MAG_SIZE / 6)));
      $('ammo').classList.toggle('dry', dry);
      $('reload-msg').classList.toggle('hidden', !reloading);
      $('noammo-msg').classList.toggle('hidden', !dry);
    });
  }

  /** k: 0..1 stamina (null: gizle), tired: tamamen bitti, dolması bekleniyor */
  setStamina(k, tired) {
    const v = k === null ? null : Math.round(k * 50) / 50;
    this.set('stam', `${v}|${tired}`, () => {
      $('stamina').classList.toggle('hidden', v === null);
      $('stamina').classList.toggle('tired', !!tired);
      if (v !== null) $('stam-bar').style.width = `${v * 100}%`;
    });
  }

  /** Yay: ok türleri listesi (arrows: [normal, alevli, zehirli] sayıları, type: seçili). null: gizle */
  setArrows(arrows, type) {
    this.set('arrows', arrows ? `${arrows.join()}|${type}` : null, () => {
      const box = $('arrows');
      box.classList.toggle('hidden', !arrows);
      if (!arrows) return;
      box.replaceChildren();
      ARROW.TYPES.forEach((tp, i) => {
        const row = el('div', `arw${i === type ? ' active' : ''}${arrows[i] > 0 ? '' : ' empty'}`);
        const dot = el('i', '');
        dot.style.background = ARROW[tp].color;
        row.append(dot, el('span', '', ARROW[tp].NAME), el('b', '', String(arrows[i])));
        box.append(row);
      });
      box.append(el('div', 'hint', 'SOL TIK: GER, BIRAK · SAĞ TIK: YAKINLAŞ · E: OK · R: İPTAL'));
    });
  }

  /** Yanma (alevli ok) ekran kenarı */
  setBurning(on) {
    this.set('burn', on, () => {
      $('burn-veil').style.opacity = on ? 1 : 0;
      $('burn-veil').classList.toggle('on', on);
    });
  }

  setPoison(density) {
    const d = Math.round(density * 20) / 20;
    this.set('poison', d, () => {
      $('poison-veil').style.opacity = d;
    });
  }

  /** Alttaki silah yuvaları (1-5) */
  setWeapons(current, owned, nades, visible) {
    this.set('weapons', `${current}|${owned.join()}|${JSON.stringify(nades)}|${visible}`, () => {
      const box = $('weapons');
      box.classList.toggle('hidden', !visible);
      box.replaceChildren();
      for (const id of owned) {
        const w = WEAPONS[id];
        const empty = w.kind === 'grenade' && !(nades[id] > 0);
        const slot = el('div', `slot${id === current ? ' active' : ''}${empty ? ' empty' : ''}`);
        slot.append(el('b', '', String(SLOT_OF_CAT[w.cat])), el('span', '', w.NAME));
        if (w.kind === 'grenade') slot.append(el('i', '', `×${nades[id] ?? 0}`));
        box.append(slot);
      }
    });
  }

  setCharge(k) {
    const v = Math.round(k * 50) / 50;
    this.set('charge', v, () => {
      $('charge').classList.toggle('hidden', v <= 0);
      $('charge').style.setProperty('--k', v);
      $('charge').classList.toggle('full', v >= 1);
    });
  }

  /** Can %15'in altında: ekran kenarlarında hafif kırmızılık */
  setLowHealth(on) {
    this.set('lowhp', on, () => $('low-hp').classList.toggle('show', on));
  }

  setScope(on) {
    this.set('scope', on, () => $('scope').classList.toggle('hidden', !on));
  }

  setSmoke(density) {
    const d = Math.round(density * 20) / 20;
    this.set('smoke', d, () => {
      $('smoke-veil').style.opacity = d;
    });
  }

  setScores(red, blue, limit, mode = 'tdm') {
    this.set('scores', `${red}|${blue}|${limit}|${mode}`, () => {
      $('score-red').textContent = red;
      $('score-blue').textContent = blue;
      $('score-limit').textContent =
        mode === 'ctf' ? `${limit} BAYRAK KAZANIR` : mode === 'kills' ? `${limit} ÖLDÜRMEYE ULAŞAN KAZANIR` : `${limit} PUANDA BİTER`;
    });
  }

  /** Herkes Tek skor çubuğu: benim puanım / en iyi rakibin puanı */
  setFfaScores(mine, best, bestName, limit) {
    this.set('scores', `ffa|${mine}|${best}|${bestName}|${limit}`, () => {
      $('score-red').textContent = mine;
      $('score-blue').textContent = best;
      $('score-limit').textContent = `SEN · ${limit} PUANDA BİTER · ${bestName}`;
    });
  }

  /** Silah Yarışı skor çubuğu: benim seviyem / en iyi rakibin seviyesi */
  setGunScores(mine, best, bestName, total, next) {
    this.set('scores', `gun|${mine}|${best}|${bestName}|${next}`, () => {
      $('score-red').textContent = mine;
      $('score-blue').textContent = best;
      $('score-limit').textContent = `SEVİYE / ${total} · SIRADA: ${next} · ${bestName}`;
    });
  }

  setMode(mode) {
    $('topbar').classList.toggle('ffa', isSolo(mode));
    $('flagbar').classList.toggle('hidden', mode !== 'ctf');
    if (mode !== 'ctf') $('flag-carry').classList.add('hidden');
  }

  /** states: [red, blue] FLAG_STATE (null: gizle), carrying: bayrak bende, ownHome: kendi bayrağımız üste mi */
  setFlags(states, carrying = false, ownHome = true) {
    const key = states ? `${states.join()}|${carrying}|${ownHome}` : 'none';
    this.set('flags', key, () => {
      $('flagbar').classList.toggle('hidden', !states);
      $('flag-carry').classList.toggle('hidden', !states || !carrying);
      if (!states) return;
      const label = ['ÜSTE', 'ALINDI!', 'YERDE'];
      TEAMS.forEach((t, i) => {
        const chip = $(`flag-${t}`);
        chip.textContent = `🚩 ${TEAM_INFO[t].name}: ${label[states[i]]}`;
        chip.classList.toggle('taken', states[i] === FLAG_STATE.CARRIED);
        chip.classList.toggle('dropped', states[i] === FLAG_STATE.DROPPED);
      });
      $('flag-carry-hint').textContent = ownHome ? 'Kendi üssündeki halkaya gir' : 'Sayı için önce kendi bayrağınız üsse dönmeli!';
    });
  }

  flagNotice(text, cls = '') {
    const m = $('flag-msg');
    m.textContent = text;
    m.classList.remove('good', 'bad');
    if (cls) m.classList.add(cls);
    this.restart(m, 'show');
  }

  setTime(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    this.set('time', s, () => {
      $('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      $('timer').classList.toggle('low', s <= 30);
    });
  }

  setPing(ms) {
    this.set('ping', ms, () => {
      $('ping').textContent = `${ms} ms`;
    });
  }

  setCrosshair(gap) {
    const g = Math.round(gap);
    this.set('ch', g, () => $('crosshair').style.setProperty('--gap', `${g}px`));
  }

  /** Nişan alırken çizgiler çekilir, ortada küçük bir nokta kalır; hedefin üstündeyken kırmızı */
  setCrosshairStyle(ads, foe) {
    this.set('chs', `${ads}|${foe}`, () => {
      $('crosshair').classList.toggle('ads', ads);
      $('crosshair').classList.toggle('foe', foe);
    });
  }

  setCrosshairVisible(v) {
    this.set('chv', v, () => $('crosshair').classList.toggle('hidden', !v));
  }

  /**
   * Öldüren [silahı] + asist yapan(lar) [silahı] → ölen.
   * assists: [{ p: oyuncu, w: silah }] — 5 sn içinde ölene hasar verip öldüremeyenler
   */
  killfeed(killer, victim, head, weapon, assists = [], teamKill = false) {
    const row = el('div', 'kf-row');
    const self = killer === victim || killer.id === victim.id;
    if (!self) row.append(el('span', `kf-name ${killer.team}`, killer.name));
    row.append(this.weaponIcon(weapon));
    if (head) row.append(el('span', 'kf-hs', '⌖'));
    // Dar ekranda satır uzamasın: tek asist adıyla, fazlası sayıyla
    if (assists.length === 1) row.append(el('span', 'kf-plus', '+'), el('span', `kf-name kf-assist ${assists[0].p.team}`, assists[0].p.name));
    else if (assists.length > 1) row.append(el('span', 'kf-plus', `+${assists.length}`));
    if (teamKill) row.append(el('span', 'kf-tk', 'TAKIM ATEŞİ'));
    row.append(el('span', 'kf-arrow', '➜'), el('span', `kf-name ${victim.team}`, victim.name));
    const feed = $('killfeed');
    feed.prepend(row);
    while (feed.children.length > 4) feed.lastChild.remove();
    setTimeout(() => row.classList.add('fade'), 4500);
    setTimeout(() => row.remove(), 5200);
  }

  restart(node, cls) {
    node.classList.remove(cls);
    void node.offsetWidth; // animasyonu yeniden başlat
    node.classList.add(cls);
  }

  /** İsabet işareti: kafaya isabette sarı, öldürmede kırmızı ve büyük */
  hitmarker(kill, head = false) {
    const h = $('hitmarker');
    h.classList.toggle('kill', !!kill);
    h.classList.toggle('head', !!head && !kill);
    this.restart(h, 'show');
  }

  /** Nişangâhın yanında kısa puan satırı: "+100 ÖLDÜRME" */
  score(points, label, cls = '') {
    const feed = $('score-feed');
    const row = el('div', `sf-row ${cls}`);
    if (points) row.append(el('b', '', `+${points}`));
    const one = t(`puan:${label}`); // "KILL", tabloda "KILLS"
    row.append(el('span', '', one.startsWith('puan:') ? label : one));
    feed.prepend(row);
    while (feed.children.length > 4) feed.lastChild.remove();
    setTimeout(() => row.classList.add('fade'), 1700);
    setTimeout(() => row.remove(), 2150);
  }

  /** Seri ödülleri: have = elimdekiler, streak = şu anki seri. null: gizle */
  setRewards(have, total = 0) {
    const last = KILLSTREAK[KILLSTREAK.ORDER.at(-1)].NEED;
    const streak = total ? ((total - 1) % last) + 1 : 0; // son ödülden sonra sıra baştan başlar
    this.set('rewards', have ? `${have.join()}|${streak}` : null, () => {
      const box = $('rewards');
      box.classList.toggle('hidden', !have);
      if (!have) return;
      box.replaceChildren();
      const next = have[have.length - 1];
      for (const k of KILLSTREAK.ORDER) {
        const need = KILLSTREAK[k].NEED;
        const ready = have.includes(k);
        const row = el('div', `rw${ready ? ' ready' : ''}`);
        row.style.setProperty('--k', ready ? 1 : Math.min(1, streak / need));
        const icon = el('i', '');
        icon.innerHTML = REWARD_ICON[k];
        row.append(icon, el('span', '', ready ? (k === next ? 'X' : '✓') : `${Math.min(streak, need)}/${need}`));
        row.title = KILLSTREAK[k].NAME;
        box.append(row);
      }
    });
  }

  /** bearing: vuranın dünyadaki yönü (null: yönsüz hasar). Yay, oyuncu döndükçe vuranı göstermeyi sürdürür. */
  damage(bearing, yaw = 0, amount = 20) {
    const f = $('damage-flash');
    f.style.setProperty('--k', Math.min(1, 0.35 + amount / 60).toFixed(2));
    this.restart(f, 'show');
    if (bearing === null) return; // düşme vb.
    // Aynı yönden gelen art arda hasar yeni yay açmaz, eskisini tazeler
    let h = this.hits.find((x) => Math.abs(Math.atan2(Math.sin(x.b - bearing), Math.cos(x.b - bearing))) < 0.35);
    if (!h) {
      if (this.hits.length >= 4) this.hits.shift().node.remove();
      h = { node: el('div', 'dmg-arc') };
      $('damage-dirs').append(h.node);
      this.hits.push(h);
    }
    h.b = bearing;
    h.until = performance.now() + 1300;
    this.restart(h.node, 'show');
    this.turn(yaw);
  }

  /** Her karede: hasar yaylarını bakış yönüne göre döndür */
  turn(yaw) {
    if (!this.hits.length) return;
    const now = performance.now();
    this.hits = this.hits.filter((h) => {
      if (now > h.until) {
        h.node.remove();
        return false;
      }
      h.node.style.transform = `rotate(${(h.b + yaw).toFixed(3)}rad)`;
      return true;
    });
  }

  pop(text) {
    const p = $('comic-pop');
    p.textContent = text;
    p.style.setProperty('--rot', `${(Math.random() - 0.5) * 16}deg`);
    this.restart(p, 'show');
  }

  center(text, cls = '') {
    this.set('center', text + cls, () => {
      const c = $('center-msg');
      c.textContent = text;
      c.className = cls;
    });
  }

  /** Doğuş koruması geri sayımı (null: gizle) */
  setProtection(seconds) {
    this.set('protect', seconds, () => {
      const p = $('protect');
      p.classList.toggle('hidden', seconds === null);
      if (seconds === null) return;
      $('protect-time').textContent = seconds;
      this.restart(p, 'tick');
    });
  }

  /** Seri öldürme duyurusu (ekranın üst ortasında) */
  streak(title, sub, mine) {
    $('streak-title').textContent = title;
    $('streak-sub').textContent = sub;
    const s = $('streak');
    s.classList.toggle('mine', mine);
    this.restart(s, 'show');
  }

  /** Flaş körlüğü: 0..1 beyazlık */
  setBlind(k) {
    this.set('blind', Math.round(k * 50), (v) => ($('flash-veil').style.opacity = v / 50));
  }

  /** Donma: kalan saniye (null: donuk değil) */
  setFrozen(seconds) {
    this.set('frozen', seconds, () => {
      $('frost-veil').classList.toggle('hidden', seconds === null);
      if (seconds !== null) $('frost-time').textContent = seconds;
    });
  }

  /** Kanca durumu: 0 hazır, >0 kalan saniye, null gizle */
  setHook(seconds) {
    this.set('hook', seconds, () => {
      const h = $('hook');
      h.classList.toggle('hidden', seconds === null);
      h.classList.toggle('wait', seconds > 0);
      h.textContent = seconds > 0 ? `F · KANCA ${seconds}` : 'F · KANCA HAZIR';
    });
  }

  respawn(seconds, killer, killerHp = 0, info = null) {
    const r = $('respawn');
    if (seconds === null) {
      this.set('respawn', null, () => r.classList.add('hidden'));
      return;
    }
    this.set('respawn', `${seconds}|${killer}|${killerHp}|${info?.w}`, () => {
      r.classList.remove('hidden');
      // Ölüm kamerası bilgisi: hangi silah, kaç metreden
      const cam = $('respawn-cam');
      cam.replaceChildren();
      if (killer && info) cam.append(el('span', '', '🎥 ÖLÜM KAMERASI ·'), this.weaponIcon(info.w), el('span', '', `${WEAPONS[info.w]?.NAME ?? ''} · ${info.dist} m`));
      $('respawn-by').textContent = killer ? `${killer} SENİ VURDU!` : 'ÖLDÜN!';
      $('respawn-hp').textContent = killer ? (killerHp > 0 ? `Canı kaldı: ${killerHp}` : 'O da öldü!') : '';
      $('respawn-time').textContent = seconds > 0 ? `${seconds}` : '...';
    });
  }

  /** rows: [{id, name, team, k, d, rtt}] */
  scoreboard(visible, rows = [], myId = null, scores = null, mode = 'tdm') {
    const sb = $('scoreboard');
    sb.classList.toggle('hidden', !visible);
    if (!visible) return;
    const key = JSON.stringify(rows) + JSON.stringify(scores) + mode;
    this.set('sb', key, () => {
      sb.replaceChildren();
      for (const team of isSolo(mode) ? ['ffa'] : ['red', 'blue']) {
        const box = el('div', `sb-team ${team}`);
        box.append(el('h3', '', team === 'ffa' ? MODES[mode].name : `${TEAM_INFO[team].name} — ${scores ? scores[team] : 0}`));
        const table = el('table');
        const head = el('tr');
        for (const h of ['İSİM', 'K', 'A', 'D', mode === 'gun' ? 'SEVİYE' : 'PUAN', 'PING']) head.append(el('th', '', h));
        table.append(head);
        for (const r of rows.filter((x) => x.team === team).sort((a, b) => b.score - a.score || b.k - a.k)) {
          const tr = el('tr', r.id === myId ? 'me' : '');
          tr.append(
            el('td', '', (r.nemesis ? '☠ ' : '') + (r.bot ? '🤖 ' : r.id === myId ? '★ ' : '') + r.name),
            el('td', '', r.k),
            el('td', '', r.a),
            el('td', '', r.d),
            el('td', 'sb-score', r.score),
            el('td', '', r.bot ? 'BOT' : r.rtt),
          );
          table.append(tr);
        }
        box.append(table);
        sb.append(box);
      }
      sb.append(el('p', 'sb-note', 'Öldürme +3 · Asist +1 · Ölüm −1 · İntikam +2 · ☠ ezeli düşmanın (asist: 5 sn içinde vurduğun rakibi başkası öldürdü)'));
    });
  }

  // ---------------- Sohbet ----------------

  /** Gelen sohbet satırı. m: {n, tm, t, team, dead} */
  chatLine(m, log = $('chat-log')) {
    const row = el('div', 'chat-row');
    if (m.team) row.append(el('span', 'chat-tag', '[TAKIM]'));
    if (m.dead) row.append(el('span', 'chat-dead', '*ÖLÜ*'));
    // Zar ve /me satırlarında iki nokta yok: "* Kaptan dans ediyor", "🎲 Kaptan zar attı: 42"
    const action = m.me || m.roll;
    const name = el('span', `chat-name ${m.tm}`, action ? m.n : `${m.n}:`);
    const text = el('span', 'chat-text', m.t);
    name.dataset.noI18n = text.dataset.noI18n = ''; // oyuncunun yazdığı çevrilmez
    if (action) row.classList.add('action');
    if (m.roll) row.append(el('span', 'chat-ico', '🎲'), name, el('span', 'chat-text', 'zar attı:'), el('b', 'chat-roll', String(m.roll)));
    else if (m.me) row.append(el('span', 'chat-ico', '*'), name, text);
    else row.append(name, text);
    this.pushChat(row, log, 8);
  }

  pushChat(row, log, max) {
    log.append(row);
    while (log.children.length > max) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    setTimeout(() => row.classList.add('old'), CHAT_LIFE);
  }

  /**
   * Sadece bu oyuncunun gördüğü satır (komut çıktısı). parts: 'yazı' (çevrilir) | { raw } (çevrilmez) | { hex } (renk kutusu)
   * cls: 'good' | 'bad' | 'head' | 'cmd' | 'list'
   */
  systemLine(parts, cls = '', log = $('chat-log')) {
    const row = el('div', `chat-row sys ${cls}`);
    for (const p of parts) {
      if (typeof p === 'string') row.append(el('span', '', p));
      else if (p.hex) {
        const dot = el('i', 'swatch');
        dot.style.background = p.hex;
        row.append(dot);
      } else {
        const raw = el('b', '', p.raw);
        raw.dataset.noI18n = '';
        row.append(raw);
      }
    }
    this.pushChat(row, log, 26); // /yardım listesi sığsın
  }

  /** Sohbet yazma kutusu: team=true takım içi */
  chatInput(open, team = false) {
    $('chat').classList.toggle('open', open);
    $('chat-input-row').classList.toggle('hidden', !open);
    $('chat-mode').textContent = team ? 'TAKIM:' : 'HERKES:';
    $('chat-input-row').classList.toggle('team', team);
  }

  end(data, myTeam, names, myId = null) {
    const e = $('end-screen');
    document.body.classList.add('ended'); // can, mermi, harita gizlenir; ortada kazanan dans eder
    const line = (...kids) => {
      const d = el('div', 'end-line');
      d.append(...kids);
      return d;
    };
    if (isSolo(data.mode)) {
      // Herkes Tek: kazanan oyuncu
      const w = data.players.find((p) => p.id === data.winnerId);
      const me = data.winnerId && data.winnerId === myId;
      const wName = w ? names.get(w.id) ?? w.name : '';
      e.replaceChildren(
        el('h1', `end-title ${w ? 'ffa' : 'draw'}`, !w ? 'BERABERE!' : me ? 'KAZANDIN!' : `${wName} KAZANDI!`),
        line(
          el('p', 'end-sub', !w ? 'Kimse öne geçemedi.' : me ? 'HERKESİ ALT ETTİN!' : 'Bir dahaki sefere...'),
          el('p', 'end-score', w ? `${data.mode === 'gun' ? `seviye ${w.level + 1}` : `${w.score ?? 0} puan`} · ${w.kills} öldürme` : ''),
        ),
      );
    } else {
      const title = data.winner === 'draw' ? 'BERABERE!' : `${TEAM_INFO[data.winner].name} KAZANDI!`;
      const won = data.winner === myTeam;
      e.replaceChildren(
        el('h1', `end-title ${data.winner}`, title),
        line(
          el('p', 'end-sub', data.winner === 'draw' ? 'Kimse kazanamadı.' : won ? 'TAKIMIN KAZANDI!' : 'TAKIMIN KAYBETTİ!'),
          el('p', 'end-score', `${data.scores.red} — ${data.scores.blue}`),
        ),
      );
    }
    // Maç sonu ödülleri
    const ICON = { score: '⭐', kills: '💀', assists: '🤝', hs: '🎯', caps: '🚩', deaths: '🧲', revenges: '😈' };
    const UNIT = { score: 'puan', kills: 'öldürme', assists: 'asist', hs: 'kafadan', caps: 'bayrak', deaths: 'ölüm', revenges: 'intikam' };
    if (data.awards?.length) {
      const row = el('div', 'awards');
      data.awards.forEach((a, i) => {
        const team = data.players.find((p) => p.id === a.id)?.team ?? 'red';
        const card = el('div', `award ${a.key} ${team}`);
        card.style.animationDelay = `${0.3 + i * 0.25}s`;
        card.append(
          el('span', 'award-icon', ICON[a.key] ?? '★'),
          el('b', 'award-title', a.title),
          el('span', 'award-name', names.get(a.id) ?? a.name),
          el('span', 'award-val', `${a.value} ${UNIT[a.key] ?? ''}`),
          el('small', 'award-desc', a.desc),
        );
        row.append(card);
      });
      e.append(row);
    }
    e.append(el('p', 'end-note', 'Lobiye dönülüyor...'));
    e.classList.remove('hidden');
  }

  hideEnd() {
    document.body.classList.remove('ended');
    $('end-screen').classList.add('hidden');
  }
}
