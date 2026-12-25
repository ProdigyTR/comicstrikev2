import { MSG } from '@comic-strike/shared/protocol.js';
import { CHARACTER_IDS } from '@comic-strike/shared/constants.js';
import { cleanLook } from '@comic-strike/shared/looks.js';
import { Room } from './Room.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // karışan karakterler (0/O, 1/I) yok

// Oyuncunun yazdığı isim (yoksa ''): görünmez / yön değiştiren karakterler ve HTML işaretleri atılır
export function typedName(name) {
  if (typeof name !== 'string') return '';
  return name.slice(0, 200).normalize('NFC').replace(/[<>&"'`\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
}

/** Sunucunun verdiği varsayılan isim: bununla oynayanın istatistiği tutulmaz */
const DEFAULT_NAME = /^player\d{1,4}$/i;
const statNameOf = (typed) => (typed && !DEFAULT_NAME.test(typed) ? typed : null);

function identity(data) {
  const typed = typedName(data?.name);
  return {
    name: typed || `Player${Math.floor(Math.random() * 900 + 100)}`,
    extra: { look: cleanLook(data?.look), statName: statNameOf(typed) },
  };
}

/** Basit hız sınırı: en çok `burst` olay birikebilir, saniyede `rate` olay yenilenir */
export class Bucket {
  constructor(rate, burst) {
    this.rate = rate;
    this.burst = burst;
    this.n = burst;
    this.t = Date.now();
  }

  take(now = Date.now()) {
    this.n = Math.min(this.burst, this.n + Math.max(0, (now - this.t) / 1000) * this.rate);
    this.t = now;
    if (this.n < 1) return false;
    this.n--;
    return true;
  }
}

// Olay türüne göre sınırlar [saniyede, birikme]. Normal oyunda bunlara yaklaşılmaz; aşan mesajlar yok sayılır.
const LIMIT = {
  enter: [2, 8], // oda aç / katıl / hızlı oyna
  password: [0.2, 6], // yanlış şifre denemesi
  list: [4, 12],
  board: [4, 12],
  look: [3, 8],
  input: [90, 120],
  lobby: [15, 40], // lobi ayarları, bot ekleme vb.
  game: [50, 80], // ateş, silah değiştirme vb. (toplam)
};
const TOO_FAST = { ok: false, error: 'Çok hızlı deniyorsun, biraz bekle.' };

function cleanPassword(p) {
  return typeof p === 'string' ? p.trim().slice(0, 24) : '';
}

function cleanChar(c) {
  return CHARACTER_IDS.includes(c) ? c : CHARACTER_IDS[Math.floor(Math.random() * CHARACTER_IDS.length)];
}

/** Tüm odaları yönetir ve socket olaylarını ilgili odaya yönlendirir. */
export class RoomManager {
  /** stats: kalıcı istatistik deposu (StatsStore) ya da null */
  constructor(io, stats = null) {
    this.stats = stats;
    this.io = io;
    this.rooms = new Map();
    io.on('connection', (socket) => this.onConnection(socket));
  }

  get count() {
    return this.rooms.size;
  }

  newCode() {
    let code;
    do {
      code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }

  createRoom(isPublic, opts = {}) {
    const code = this.newCode();
    const room = new Room(code, this.io, isPublic, () => {
      this.rooms.delete(code);
      console.log(`[room] ${code} kapandı`);
    }, this.stats);
    room.password = opts.password ?? '';
    room.ff = !!opts.ff;
    this.rooms.set(code, room);
    console.log(`[room] ${code} oluşturuldu (${room.password ? 'şifreli' : 'herkese açık'}${room.ff ? ', takım ateşi' : ''})`);
    return room;
  }

  leave(socket) {
    const room = socket.data.room;
    if (room) {
      socket.data.room = null;
      room.removePlayer(socket.id);
    }
  }

  onConnection(socket) {
    console.log(`[+] Bağlandı: ${socket.id}`);
    const reply = (cb) => (typeof cb === 'function' ? cb : () => {});
    const buckets = {};
    const allow = (kind) => (buckets[kind] ??= new Bucket(...LIMIT[kind])).take();

    /**
     * Olay dinleyicisi: bozuk mesajdaki hata sunucuyu düşürmez, hız sınırını aşan mesaj yok sayılır.
     * Veri verilmemişse (ilk argüman ack fonksiyonuysa) data undefined olur.
     */
    const on = (event, kind, fn, busy = undefined) =>
      socket.on(event, (data, cb) => {
        if (typeof data === 'function') [data, cb] = [undefined, data];
        try {
          if (!allow(kind)) return busy !== undefined ? reply(cb)(busy) : undefined;
          fn(data, reply(cb));
        } catch (err) {
          console.error(`[hata] ${event}:`, err);
          if (busy !== undefined) reply(cb)({ ok: false, error: 'Sunucu hatası.' });
        }
      });

    const enter = (room, data) => {
      const { name, extra } = identity(data);
      room.addPlayer(socket, name, cleanChar(data?.char), data?.loadout, extra);
    };

    // Açık oda listesi (ana menünün yanında)
    on(MSG.LIST_ROOMS, 'list', (_data, cb) => cb([...this.rooms.values()].filter((r) => r.size > 0).map((r) => r.listing())));

    on(MSG.CREATE_ROOM, 'enter', (data, cb) => {
      const password = data?.locked ? cleanPassword(data?.password) : '';
      if (data?.locked && !password) return cb({ ok: false, error: 'Şifreli oda için bir şifre yaz.' });
      this.leave(socket);
      // Oluşturulan her oda listede görünür; şifreliyse girerken şifre sorulur
      const room = this.createRoom(!password, { password, ff: !!data?.ff });
      enter(room, data);
      cb({ ok: true, code: room.code });
    }, TOO_FAST);

    on(MSG.JOIN_ROOM, 'enter', (data, cb) => {
      const code = typeof data?.code === 'string' ? data.code.slice(0, 20).trim().toUpperCase() : '';
      const room = this.rooms.get(code);
      if (!room) return cb({ ok: false, error: 'Oda bulunamadı.' });
      if (socket.data.room === room) return cb({ ok: true, code });
      if (!room.canJoin()) return cb({ ok: false, error: 'Oda dolu.' });
      if (room.password) {
        const given = cleanPassword(data?.password);
        // Şifre deneme yanılmayla bulunmasın
        if (given && !allow('password')) return cb({ ...TOO_FAST, needPassword: true });
        if (given !== room.password) return cb({ ok: false, needPassword: true, error: given ? 'Şifre yanlış.' : 'Bu oda şifreli. Şifreyi yaz.' });
      }
      this.leave(socket);
      enter(room, data);
      cb({ ok: true, code });
    }, TOO_FAST);

    on(MSG.QUICK_PLAY, 'enter', (data, cb) => {
      this.leave(socket);
      const room = [...this.rooms.values()].find((r) => r.isPublic && !r.password && r.canJoin()) ?? this.createRoom(true);
      enter(room, data);
      cb({ ok: true, code: room.code });
    }, TOO_FAST);

    on(MSG.LEAVE_ROOM, 'lobby', () => this.leave(socket));

    on(MSG.LEADERBOARD, 'board', (data, cb) => {
      if (!this.stats) return cb({ ok: false, error: 'İstatistik tutulmuyor.' });
      const d = data && typeof data === 'object' ? data : {};
      cb(this.stats.board({ sort: d.sort, limit: d.limit, nick: d.nick, q: d.q }));
    }, TOO_FAST);

    on(MSG.SET_NAME, 'look', (data, cb) => {
      const name = typedName(data?.name);
      if (!name) return cb({ ok: false, error: 'Geçerli bir isim yaz.' });
      cb(socket.data.room?.setName(socket.id, name, statNameOf(name)) ?? { ok: true, name });
    }, TOO_FAST);

    // Oyun içi olaylar → oyuncunun bulunduğu odaya
    const LOBBY = new Set([MSG.SET_TEAM, MSG.SET_READY, MSG.SET_MAP, MSG.SET_MODE, MSG.START_MATCH, MSG.SET_LOADOUT, MSG.ADD_BOT, MSG.REMOVE_BOT, MSG.SET_LIMITS, MSG.SET_FF, MSG.MOVE_BOT, MSG.RESTART_REQUEST, MSG.VOTE, MSG.CHAT, MSG.ROLL, MSG.EMOTE, MSG.SUICIDE]);
    const forward = (event, method) => {
      const kind = event === MSG.INPUT ? 'input' : event === MSG.SET_LOOK ? 'look' : LOBBY.has(event) ? 'lobby' : 'game';
      on(event, kind, (data) => socket.data.room?.[method](socket.id, data));
    };
    forward(MSG.SET_TEAM, 'onSetTeam');
    forward(MSG.SET_READY, 'onSetReady');
    forward(MSG.SET_MAP, 'onSetMap');
    forward(MSG.SET_MODE, 'onSetMode');
    forward(MSG.START_MATCH, 'onStartMatch');
    forward(MSG.INPUT, 'onInput');
    forward(MSG.SHOOT, 'onShoot');
    forward(MSG.RELOAD, 'onReload');
    forward(MSG.SWITCH, 'onSwitch');
    forward(MSG.THROW, 'onThrow');
    forward(MSG.SPRAY, 'onSpray');
    forward(MSG.SET_LOADOUT, 'onSetLoadout');
    forward(MSG.FALL, 'onFall');
    forward(MSG.MARK, 'onMark');
    forward(MSG.ADD_BOT, 'onAddBot');
    forward(MSG.REMOVE_BOT, 'onRemoveBot');
    forward(MSG.SET_LIMITS, 'onSetLimits');
    forward(MSG.SET_FF, 'onSetFF');
    forward(MSG.MOVE_BOT, 'onMoveBot');
    forward(MSG.HOOK, 'onHook');
    forward(MSG.UNHOOK, 'onUnhook');
    forward(MSG.RESTART_REQUEST, 'onRestartRequest');
    forward(MSG.VOTE, 'onVote');
    forward(MSG.CHAT, 'onChat');
    forward(MSG.INTERACT, 'onInteract');
    forward(MSG.LASER, 'onLaser');
    forward(MSG.USE_STREAK, 'onUseStreak');
    forward(MSG.SET_LOOK, 'onSetLook');
    forward(MSG.ROLL, 'onRoll');
    forward(MSG.EMOTE, 'onEmote');
    forward(MSG.SUICIDE, 'onSuicide');

    socket.on('disconnect', () => {
      this.leave(socket);
      console.log(`[-] Ayrıldı: ${socket.id}`);
    });
  }
}
