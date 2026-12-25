import { isSolo, CHAT, CHARACTERS } from '@comic-strike/shared/constants.js';
import { MSG } from '@comic-strike/shared/protocol.js';
import { runCommand, suggest } from './Commands.js';
import { getLang } from '../i18n.js';

const $ = (id) => document.getElementById(id);

/**
 * Yazı kutusuna komut önerisi ekler: "/" yazınca liste açılır, Tab tamamlar, ↑ ↓ seçer, tıklayınca yazılır.
 * list: önerilerin çizileceği boş kutu
 */
class Suggestions {
  constructor(box, list) {
    this.box = box;
    this.list = list;
    this.items = [];
    this.sel = 0;
    this.moved = false; // ok tuşuyla seçim yapıldı mı (Enter o zaman seçileni yazar)
    box.addEventListener('input', () => this.refresh());
    // Odak kutudan çıkmadan tıklanabilsin
    list.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const row = e.target.closest('[data-i]');
      if (row) this.take(Number(row.dataset.i));
    });
  }

  refresh() {
    this.items = this.box.value.startsWith('/') ? suggest(this.box.value, getLang()) : [];
    this.sel = 0;
    this.moved = false;
    this.render();
  }

  close() {
    this.items = [];
    this.render();
  }

  render() {
    this.list.classList.toggle('hidden', !this.items.length);
    this.list.replaceChildren(
      ...this.items.map((s, i) => {
        const row = document.createElement('div');
        row.className = `sug${i === this.sel ? ' active' : ''}${s.opt ? ' opt' : ''}`;
        row.dataset.i = i;
        if (s.hex) {
          const dot = document.createElement('i');
          dot.style.background = s.hex;
          row.append(dot);
        }
        const name = document.createElement('b');
        name.dataset.noI18n = '';
        name.textContent = s.label;
        row.append(name);
        if (s.help) {
          const help = document.createElement('span');
          help.textContent = s.help;
          row.append(help);
        }
        return row;
      }),
    );
    this.list.classList.toggle('opts', !!this.items[0]?.opt);
    this.list.children[this.sel]?.scrollIntoView({ block: 'nearest' });
  }

  take(i) {
    const s = this.items[i];
    if (!s) return;
    this.box.value = s.text;
    this.box.focus();
    this.refresh();
  }

  /** Tuşu kullandıysa true */
  key(e) {
    if (!this.items.length) {
      if (e.key === 'Tab') e.preventDefault(); // odak kutudan kaçmasın
      return e.key === 'Tab';
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      this.take(this.sel);
      return true;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.sel = (this.sel + (e.key === 'ArrowDown' ? 1 : -1) + this.items.length) % this.items.length;
      this.moved = true;
      this.render();
      return true;
    }
    if (e.key === 'Enter' && this.moved && !this.items[this.sel].exact) {
      e.preventDefault();
      this.take(this.sel);
      return true;
    }
    return false;
  }
}

/**
 * Sohbet: maçta Enter herkese, Y sadece takıma, "/" komut. Lobide kendi kutusu vardır.
 * Yazarken oyun tuşları (WASD vb.) oyuna gitmez; fare kilidi korunur. Esc / boş Enter kutuyu kapatır.
 */
export class Chat {
  constructor({ net, input, game, hud }) {
    this.net = net;
    this.input = input;
    this.game = game;
    this.hud = hud;
    this.open = false;
    this.team = false;
    this.box = $('chat-input');
    this.box.maxLength = CHAT.MAX_LEN;
    this.sug = new Suggestions(this.box, $('chat-suggest'));
    game.chat = this;

    // Yakalama aşamasında dinle: açılış tuşu ('y') kutuya harf olarak düşmesin
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.open || e.repeat || !this.canOpen()) return;
        const slash = e.key === '/' || e.code === 'NumpadDivide'; // Türkçe klavyede Shift+7
        if (!slash && e.code !== 'Enter' && e.code !== 'NumpadEnter' && e.code !== 'KeyY') return;
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
        e.preventDefault();
        this.show(!slash && e.code === 'KeyY' && !isSolo(this.game.mode), slash ? '/' : '');
      },
      true,
    );
    this.box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (this.sug.key(e)) return;
      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        this.send();
      } else if (e.code === 'Escape') this.hide();
    });
    this.box.addEventListener('blur', () => this.hide());

    net.on(MSG.CHAT_MSG, (m) => {
      if (this.game.active) this.hud.chatLine(m);
      else this.hud.chatLine(m, $('lobby-log'));
    });
    this.bindLobby();
  }

  /** Lobi sohbeti: aynı komutlar, her zaman açık küçük kutu */
  bindLobby() {
    const box = $('lobby-input');
    box.maxLength = CHAT.MAX_LEN;
    const sug = new Suggestions(box, $('lobby-suggest'));
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (sug.key(e)) return;
      if (e.code === 'Escape') {
        sug.close();
        box.blur();
      }
      if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
      e.preventDefault();
      const t = box.value.trim();
      box.value = '';
      sug.close();
      this.submit(t, false);
    });
    box.addEventListener('blur', () => sug.close());
  }

  /** Sadece maç içindeyken ve fare oyuna kilitliyken açılır (menüdeyken değil) */
  canOpen() {
    return this.game.active && this.input.locked;
  }

  show(team, text = '') {
    this.open = true;
    this.team = team;
    this.input.clear(); // basılı kalan hareket tuşlarını bırak
    this.game.chatting = true;
    this.hud.chatInput(true, team);
    this.box.value = text;
    this.box.focus();
    this.sug.refresh();
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.game.chatting = false;
    this.hud.chatInput(false);
    this.sug.close();
    this.box.blur();
  }

  send() {
    const t = this.box.value.trim();
    const team = this.team;
    this.hide();
    this.submit(t, team);
  }

  /** Komutsa çalıştır, değilse sohbete gönder */
  submit(t, team) {
    if (!t) return;
    if (t.startsWith('/')) return void runCommand(t, this.context());
    this.net.emit(MSG.CHAT, { t: t.slice(0, CHAT.MAX_LEN), team });
  }

  /** Komutların kullandığı ortam (bkz. Commands.js) */
  context() {
    const { game, net } = this;
    const menu = game.menu;
    const log = () => (game.active ? $('chat-log') : $('lobby-log'));
    return {
      lang: getLang(),
      inMatch: game.active,
      settings: menu.settings,
      name: menu.settings.name,
      ping: game.active ? game.myPing : 0,
      get look() {
        return menu.settings.look;
      },
      print: (parts, cls) => this.hud.systemLine(parts, cls, log()),
      clear: () => log().replaceChildren(),
      emit: (event, data) => net.emit(event, data),
      setLook: (patch) => menu.setLook(patch),
      setChar: (id) => CHARACTERS[id] && menu.setChar(id),
      setName: (name) => menu.setName(name),
      applySettings: () => menu.syncSettings(),
      board: (opts) => menu.openBoard(opts),
    };
  }
}
