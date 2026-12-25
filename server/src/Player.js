import { PLAYER, WEAPONS, FLAG, DEFAULT_LOADOUT, ARROW, playerScore } from '@comic-strike/shared/constants.js';
import { cleanLook } from '@comic-strike/shared/looks.js';

/** Sunucu tarafında bir oyuncunun tüm durumu. */
export class Player {
  constructor(socket, name, team, char) {
    this.id = socket.id;
    this.socket = socket;
    this.name = name;
    this.team = team;
    this.char = char;
    this.look = cleanLook(null); // görünüm: bkz. shared/looks.js
    this.statName = null; // kalıcı istatistik nick'i (null: bot ya da isim yazmamış oyuncu, kaydedilmez)
    this.joinedAt = 0; // bu maça katıldığı an (oynama süresi)
    this.loadout = { ...DEFAULT_LOADOUT }; // eldeki silahlar
    this.nextLoadout = null; // yaşarken yapılan seçim: sonraki doğuşta elde olur
    this.spawnedAt = 0;
    this.fired = false; // doğduktan sonra ateş etti mi (silah değiştirme süresi için)
    this.ready = false;
    this.resetStats();
    this.isBot = !!socket.isBot;
    this.bot = null; // BotBrain (botsa)

    this.pos = [0, 0, 0]; // ayak pozisyonu
    this.yaw = 0;
    this.pitch = 0;
    this.flags = 0;
    this.hp = PLAYER.MAX_HP;
    this.alive = false;
    this.life = 0; // her doğuşta artar; eski girdileri ayıklamak için
    this.respawnAt = 0;
    this.protectedUntil = 0;

    this.weapon = 'rifle';
    this.ammo = {};
    this.nades = {};
    this.reserve = {};
    this.arsenal = null; // haritanın sabit silahları (yay haritası: ['bow', 'knife']); null = normal seçim
    this.arrows = null; // yay: [normal, alevli, zehirli] ok sayısı
    this.dots = []; // üstündeki süreli hasarlar (alevli / zehirli ok)
    this.reloadUntil = 0;
    this.lastShot = 0; // bir sonraki atışa izin verilen an
    this.cool = 0; // bıçak çekilince diğer silahın kalan beklemesi burada durur
    this.lastArrow = 0;
    this.lastSpray = 0;
    this.resetLoadout();
    this.resetStatus();

    this.dmgBy = new Map(); // bu canında bana hasar verenler: id -> {t, w} (asist için)
    this.lastInput = 0;
    this.rtt = 80;
    this.history = []; // lag compensation için son ~1 saniyenin pozisyonları
  }

  resetStats() {
    this.kills = 0;
    this.tks = 0; // takım arkadaşı öldürme (takım ateşi açıkken)
    this.assists = 0;
    this.deaths = 0;
    this.hs = 0; // kafadan vuruşla öldürme
    this.caps = 0; // CTF: getirilen bayrak
    this.streak = 0; // ölmeden yapılan öldürme serisi
    this.rewards = []; // kazanılmış, kullanılmamış seri ödülleri (bkz. Streaks.js)
    this.multi = 0; // art arda (kısa arayla) öldürme
    this.lastKill = 0;
    this.revenges = 0; // ezeli düşmandan alınan intikam sayısı
    this.grudge = new Map(); // rakip id -> ben onu öldüremeden onun beni kaç kez öldürdüğü
    this.level = 0; // Silah Yarışı basamağı
    this.gunSet = null; // Silah Yarışı'nda eldeki silahlar (diğer modlarda null)
    this.arrowsShot = 0; // maçta atılan ok (her 10'da bir nara)
    this.humanStreak = 0; // kalıcı istatistik serisi: sadece gerçek oyuncular
    this.botXp = 0; // bu maçta botlardan kazanılan XP (üst sınırı var)
  }

  /** Doğuşta: donma, körlük, kanca durumlarını temizle */
  resetStatus() {
    this.hurtAt = 0; // son hasar anı (can yenileme için)
    this.regen = 0;
    this.frozenAt = 0;
    this.frozenUntil = 0;
    this.blindUntil = 0;
    this.chill = 0;
    this.chillAt = 0;
    this.hookUntil = 0;
    this.nextHook = 0;
    this.dots = [];
  }

  /** Üstünde yanma / zehir var mı (snapshot bayrakları için) */
  get burning() {
    return this.dots.some((d) => d.type === 'fire');
  }

  get poisoned() {
    return this.dots.some((d) => d.type === 'poison');
  }

  get frozen() {
    return Date.now() < this.frozenUntil;
  }

  /** Puan: öldürme +3, asist +1, ölüm -1 */
  get score() {
    return playerScore(this);
  }

  get crouching() {
    return (this.flags & FLAG.CROUCH) !== 0;
  }

  get eyeHeight() {
    return this.crouching ? PLAYER.CROUCH_EYE : PLAYER.EYE;
  }

  /** Doğuşta silah/mermi/bomba sıfırlama */
  resetLoadout() {
    const l = this.loadout;
    if (this.arsenal) {
      // Sabit silahlı harita (yay + bıçak): bomba yok, okların her türü dolu
      this.weapon = this.arsenal[0];
      this.ammo = {};
      this.reserve = {};
      this.nades = {};
      this.arrows = ARROW.TYPES.map((t) => ARROW[t].COUNT);
      this.reloadUntil = 0;
      this.lastShot = this.cool = 0;
      this.fired = false;
      return;
    }
    this.arrows = null;
    if (this.gunSet) {
      // Silah Yarışı: sadece sıradaki silah + bıçak, mermi bitmez
      const [w] = this.gunSet;
      this.weapon = w;
      this.ammo = { [w]: WEAPONS[w].MAG_SIZE };
      this.reserve = { [w]: w === 'knife' ? 0 : 999 };
      this.nades = {};
      this.reloadUntil = 0;
      this.lastShot = this.cool = 0;
      this.fired = false;
      return;
    }
    this.weapon = l.primary;
    this.ammo = { [l.primary]: WEAPONS[l.primary].MAG_SIZE, [l.pistol]: WEAPONS[l.pistol].MAG_SIZE };
    // Yedek mermi: şarjör değiştirince buradan alınır, bitince o silahla ateş edilemez (doğuşta dolar)
    this.reserve = { [l.primary]: WEAPONS[l.primary].RESERVE ?? 0, [l.pistol]: WEAPONS[l.pistol].RESERVE ?? 0 };
    this.nades = { [l.nade]: WEAPONS[l.nade].COUNT };
    this.reloadUntil = 0;
    this.lastShot = this.cool = 0;
    this.fired = false;
  }

  /** Bu oyuncunun elinde olabilecek silahlar */
  owns(w) {
    const l = this.loadout;
    if (this.arsenal) return this.arsenal.includes(w);
    if (this.gunSet) return this.gunSet.includes(w);
    return w === 'knife' || w === l.primary || w === l.pistol || w === l.nade;
  }

  record(now) {
    this.history.push({ t: now, x: this.pos[0], y: this.pos[1], z: this.pos[2], c: this.crouching });
    if (this.history.length > 128) this.history.splice(0, 64); // çok sık girdi gönderen istemci belleği şişirmesin
    while (this.history.length > 2 && this.history[0].t < now - 1000) this.history.shift();
  }

  /** Geçmişteki bir andaki pozisyon (lag compensation) */
  posAt(t) {
    const h = this.history;
    if (h.length === 0) return { pos: this.pos, crouch: this.crouching };
    const last = h[h.length - 1];
    if (t >= last.t) return { pos: [last.x, last.y, last.z], crouch: last.c };
    if (t <= h[0].t) return { pos: [h[0].x, h[0].y, h[0].z], crouch: h[0].c };
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1];
      if (a.t <= t) {
        const b = h[i];
        const k = (t - a.t) / (b.t - a.t || 1);
        return { pos: [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k], crouch: k < 0.5 ? a.c : b.c };
      }
    }
    return { pos: this.pos, crouch: this.crouching };
  }

  info() {
    return {
      id: this.id, name: this.name, team: this.team, char: this.char, look: this.look, ready: this.ready, kills: this.kills, deaths: this.deaths,
      assists: this.assists, tks: this.tks, score: this.score, hs: this.hs, caps: this.caps, revenges: this.revenges, level: this.level, bot: this.isBot,
    };
  }
}
