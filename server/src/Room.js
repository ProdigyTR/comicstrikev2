import {
  PLAYER, WATER, FLAG, FALL, CTF, FFA, isEnemy, SCORE, LIMITS, CHAT, VOTE, DROP, MARK, CHARACTER_IDS, MODE_IDS, DEFAULT_MODE, FLAG_STATE, WEAPONS, WEAPON_ORDER, GRENADE, SPRAY, BUY_TIME, cleanLoadout, FREEZE, HOOK, STREAK, MATCH, REVENGE, GUN_LADDER, isSolo, LOADOUT_OPTIONS, SERVER_TICK_RATE, MAX_PLAYERS, MAX_PER_TEAM, MIN_PLAYERS_TO_START, INTERP_DELAY, TEAMS, ARROW, COLLIDE, REGEN, STRIKE_BOMB, hitDamage, rangeMult, reloadMs,
} from '@comic-strike/shared/constants.js';
import { stepGrenade, throwVelocity, steerRocket, arrowVelocity, bowPower } from '@comic-strike/shared/grenade.js';
import { MSG } from '@comic-strike/shared/protocol.js';
import { MAPS, MAP_IDS, DEFAULT_MAP, solidsOf, flagBases } from '@comic-strike/shared/maps.js';
import { trainSolids, trainCarry, onTrain } from '@comic-strike/shared/train.js';
import { Player } from './Player.js';
import { castShot } from './HitScan.js';
import { nearSolids } from './Solids.js';
import { nickKey } from './StatsStore.js';
import { BotSocket, BotBrain, botName, hitsBody, groundBelow } from './Bot.js';
import { GadgetSystem } from './Gadgets.js';
import { Streaks } from './Streaks.js';
import { onMover, carryOf, VEND } from '@comic-strike/shared/gadgets.js';
import { Duck, duckPlaces } from './Duck.js';
import { checkMove, dropToGround, onSurface, resetMove } from './Movement.js';
import { cleanLook, sameLook, CAMOS } from '@comic-strike/shared/looks.js';
import { XP } from '@comic-strike/shared/ranks.js';

const MIN_PLAYERS = Number(process.env.MIN_PLAYERS) || MIN_PLAYERS_TO_START;

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isVec = (v) => Array.isArray(v) && v.length === 3 && v.every(isNum);
const norm = (v) => {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len < 0.5 ? null : [v[0] / len, v[1] / len, v[2] / len];
};

const INPUT_FLAGS = FLAG.MOVING | FLAG.RUNNING | FLAG.AIR | FLAG.CROUCH | FLAG.SCOPED; // istemcinin bildirebildikleri
const JITTER = 150; // ms: atış paketlerinin gecikme oynaması payı
// Patlayıp alan hasarı veren mermiler
const EXPLOSIVE = new Set(['he', 'mine', 'bazooka', 'strike']);

/** dir etrafında en fazla `spread` radyan sapan rastgele yön (pompalı saçması) */
function coneDir(dir, spread) {
  const up = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const rx = [dir[1] * up[2] - dir[2] * up[1], dir[2] * up[0] - dir[0] * up[2], dir[0] * up[1] - dir[1] * up[0]];
  const rl = Math.hypot(...rx);
  const r = rx.map((c) => c / rl);
  const u = [dir[1] * r[2] - dir[2] * r[1], dir[2] * r[0] - dir[0] * r[2], dir[0] * r[1] - dir[1] * r[0]];
  const a = Math.random() * Math.PI * 2;
  const m = Math.sqrt(Math.random()) * spread;
  return norm([0, 1, 2].map((i) => dir[i] + r[i] * Math.cos(a) * m + u[i] * Math.sin(a) * m));
}

/**
 * Bir oda = bir lobi + bir maç.
 * Durumlar: lobby → countdown → playing → ended → lobby
 * Hasar, ölüm, skor ve atış doğrulaması burada yapılır (server authoritative).
 */
export class Room {
  /** stats: kalıcı istatistik deposu (StatsStore) ya da null */
  constructor(code, io, isPublic, onEmpty, stats = null) {
    this.stats = stats;
    this.code = code;
    this.io = io;
    this.isPublic = isPublic;
    this.onEmpty = onEmpty;
    this.players = new Map();
    this.hostId = null;
    this.state = 'lobby';
    this.scores = { red: 0, blue: 0 };
    this.countdownEnd = 0;
    this.matchEnd = 0;
    this.lastPing = 0;
    this.endTimer = null;
    this.grenades = [];
    this.clouds = []; // aktif zehir bulutları
    this.smokes = []; // aktif sisler: { p, until } (botlar arkasını göremez)
    this.decoys = new Map(); // id -> sahte kopya
    this.drops = new Map(); // yerdeki mermi kutuları: id -> {id, p, until}
    this.nextDropId = 1;
    this.botSeq = 0;
    this.nextGid = 1;
    this.mapId = DEFAULT_MAP;
    this.mode = DEFAULT_MODE;
    this.flags = null; // CTF: { red: {state, pos, carrier, droppedAt}, blue: {...} }
    this.sprays = new Map(); // oyuncu id -> son sticker (sonradan katilanlar da gorsun)
    // Maç sonu sınırları (host lobide seçer): puan / bayrak sayısı / dakika — hangisi önce gelirse
    this.limits = { score: LIMITS.SCORE.DEFAULT, flags: LIMITS.FLAGS.DEFAULT, kills: LIMITS.KILLS.DEFAULT, time: LIMITS.TIME.DEFAULT };
    this.password = ''; // boşsa herkes girer
    this.ff = false; // takım ateşi: takım arkadaşları birbirini vurabilir
    this.streaks = new Streaks(this); // öldürme serisi ödülleri
    this.duck = new Duck(this); // en sakin köşede çıkan altın ördek
    this.vote = null; // maçı baştan başlatma oylaması: { by, until, yes:Set, no:Set }
    this.gx = null; // harita düzenekleri (map.gadgets olan haritalarda, bkz. Gadgets.js)
    this.solidCache = []; // solidsAt önbelleği
    this.nearTmp = [];
    this.now = undefined; // tick sırasında o adımın zamanı (tick dışında undefined: Date.now())
    this.timer = setInterval(() => this.tick(), 1000 / SERVER_TICK_RATE);
  }

  get size() {
    return this.players.size;
  }

  get map() {
    return MAPS[this.mapId];
  }

  get solids() {
    return solidsOf(this.mapId);
  }

  get ctf() {
    return this.mode === 'ctf';
  }

  /** Takımsız mod mu (Herkes Tek ve Silah Yarışı) */
  get ffa() {
    return isSolo(this.mode);
  }

  /** Silah Yarışı */
  get gun() {
    return this.mode === 'gun';
  }

  /** t anındaki bütün katı kutular: harita + (varsa) hareketli tren */
  solidsAt(t = Date.now()) {
    const base = this.solids;
    if (!this.map.train && !this.gx) return base;
    // Aynı an (ve aynı kırık camlar) için bir kez kurulur; son birkaç an saklanır (atışlar geçmiş anlara bakar)
    const ver = this.gx ? this.gx.brokenSet.size * 1e6 + this.gx.brokenVer : 0;
    const wake = this.gx?.wakeAt ?? 0;
    const cache = this.solidCache;
    for (const c of cache) if (c.t === t && c.base === base && c.ver === ver && c.wake === wake) return c.list;
    const dyn = this.map.train ? [...trainSolids(this.map.train, t)] : [];
    if (this.gx) dyn.push(...this.gx.solids(t));
    let list = base;
    if (dyn.length) {
      list = base.concat(dyn);
      list.base = base; // Solids.js: sabitler dizinden, hareketliler tek tek denenir
      list.dyn = dyn;
    }
    if (cache.length >= 6) cache.shift();
    cache.push({ t, base, ver, wake, list });
    return list;
  }

  /** Oyuncu hareketli bir platformun (asansör, uçan araba, drone) üstünde mi */
  onPlatform(pos, t = Date.now()) {
    return (this.map.gadgets?.movers ?? []).some((m) => onMover(m, pos, t));
  }

  onInteract(id, d) {
    const p = this.players.get(id);
    if (p && this.gx && this.state === 'playing') this.gx.onInteract(p, d);
  }

  /** Ölüm Yarışı: takım puanı = takımın öldürme sayısı */
  get killRace() {
    return this.mode === 'kills';
  }

  /** Oyuncunun doğabileceği noktalar (Herkes Tek'te tüm haritaya dağılmış noktalar) */
  spawnPoints(p) {
    const s = this.map.spawns;
    if (this.ffa || p.team === 'ffa') return s.ffa ?? [...s.red, ...s.blue];
    return s[p.team];
  }

  /** Yeni gelen oyuncunun takımı */
  newTeam() {
    if (this.ffa) return 'ffa';
    return this.teamCount('red') <= this.teamCount('blue') ? 'red' : 'blue';
  }

  /** Mod değişince takımları ayarla: Herkes Tek'te herkes 'ffa', diğer modlarda kırmızı/mavi dengeli */
  assignTeams() {
    if (this.ffa) {
      for (const p of this.players.values()) p.team = 'ffa';
      return;
    }
    for (const p of this.players.values()) if (p.team !== 'red' && p.team !== 'blue') p.team = null;
    for (const p of this.players.values()) {
      if (!p.team) p.team = this.teamCount('red') <= this.teamCount('blue') ? 'red' : 'blue';
    }
  }

  get flagBases() {
    return flagBases(this.mapId);
  }

  get humans() {
    let n = 0;
    for (const p of this.players.values()) if (!p.isBot) n++;
    return n;
  }

  /** Bitiş puanı: Takım Savaşı'nda takım puanı, Herkes Tek'te oyuncu puanı, Bayrak Kap'ta bayrak sayısı */
  get scoreLimit() {
    if (this.killRace) return this.limits.kills;
    return this.ctf ? this.limits.flags : this.limits.score;
  }

  get timeLimit() {
    return this.limits.time * 60 * 1000;
  }

  /** a, b'ye hasar verebilir mi: rakipse her zaman, takım arkadaşıysa sadece takım ateşi açıkken */
  canHurt(a, b) {
    return a !== b && (isEnemy(a, b) || this.ff);
  }

  /** Açık oda listesindeki satır */
  listing() {
    const host = this.players.get(this.hostId);
    return {
      code: this.code,
      name: host ? `${host.name} odası` : this.code,
      players: this.size,
      humans: this.humans,
      max: MAX_PLAYERS,
      map: this.mapId,
      mode: this.mode,
      state: this.state,
      locked: !!this.password,
      ff: this.ff,
    };
  }

  get inMatch() {
    return this.state === 'countdown' || this.state === 'playing';
  }

  teamCount(team) {
    let n = 0;
    for (const p of this.players.values()) if (p.team === team) n++;
    return n;
  }

  canJoin() {
    return this.size < MAX_PLAYERS;
  }

  emit(event, data) {
    this.io.to(this.code).emit(event, data);
  }

  // ---------------- Üyelik ----------------

  /** extra: { look: görünüm, statName: oyuncunun yazdığı nick (yazmadıysa null: istatistiği tutulmaz) } */
  addPlayer(socket, name, char, loadout, { look = null, statName = null } = {}) {
    const team = this.newTeam();
    const p = new Player(socket, name, team, char);
    p.loadout = cleanLoadout(loadout);
    p.look = cleanLook(look);
    p.statName = statName;
    p.joinedAt = Date.now();
    this.players.set(p.id, p);
    if (!this.hostId) this.hostId = p.id;
    socket.join(this.code);
    socket.data.room = this;
    console.log(`[room ${this.code}] ${name} katıldı (${team})`);
    this.broadcastRoom();
    if (this.inMatch) {
      socket.emit(MSG.MATCH_START, this.matchInfo());
      for (const s of this.sprays.values()) socket.emit(MSG.SPRAYED, s);
      for (const d of this.drops.values()) socket.emit(MSG.DROP, { id: d.id, p: d.p, k: d.k });
      this.sendActiveHazards(socket);
      this.gx?.send(socket);
      this.spawn(p);
      this.checkVote(); // süren oylamayı yeni gelen de görsün
    }
  }

  /** Maç ortasında gelen oyuncuya yerdeki mayınları ve süren zehir/alev alanlarını gönder */
  sendActiveHazards(socket) {
    const now = Date.now();
    for (const d of this.decoys.values()) socket.emit(MSG.DECOY, this.decoyInfo(d, now));
    for (const g of this.grenades) {
      if (g.t !== 'mine') continue;
      // age: mayın ne kadar önce atıldı (kurulma / yanıp sönme zamanı doğru görünsün)
      socket.emit(MSG.GRENADE, { g: g.g, t: g.t, id: g.by.id, o: g.sim.p.map(r2), v: [0, 0, 0], age: now - g.born });
    }
    for (const c of this.clouds) {
      socket.emit(MSG.BOOM, { g: 0, t: c.t, p: c.pos, rem: Math.max(0, c.until - now) });
    }
    for (const s of this.smokes) if (s.until > now + 500) socket.emit(MSG.BOOM, { g: 0, t: 'smoke', p: s.p, rem: s.until - now });
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    p.socket.leave(this.code);
    this.settlePlayTime(p, Date.now()); // maçın ortasında çıkan, kazandıklarını ve süresini korur
    this.dropFlagOf(p, Date.now());
    this.players.delete(id);
    this.sprays.delete(id);
    for (const o of this.players.values()) o.grudge.delete(id);
    for (const d of [...this.decoys.values()]) if (d.owner === p) this.removeDecoy(d);
    // Mayını da söner: aynı odaya geri dönen, kendi eski mayınına basmasın
    for (const g of this.grenades.filter((g) => g.t === 'mine' && g.by === p)) this.fizzle(g);
    console.log(`[room ${this.code}] ${p.name} ayrıldı`);
    // Odada sadece botlar kaldıysa oda kapanır
    if (this.humans === 0) {
      this.players.clear();
      return this.destroy();
    }
    if (this.hostId === id) this.hostId = [...this.players.values()].find((o) => !o.isBot).id;
    this.broadcastRoom();
    this.checkVote(); // çoğunluk değişmiş olabilir
  }

  // ---------------- Pratik botları ----------------

  onAddBot(id) {
    if (id !== this.hostId) return;
    if (!this.canJoin()) return this.notice(this.players.get(id), 'Oda dolu.');
    const team = this.newTeam();
    if (!this.ffa && this.teamCount(team) >= MAX_PER_TEAM) return this.notice(this.players.get(id), 'Takımlar dolu.');
    const n = this.botSeq++;
    const sock = new BotSocket(this.io, `bot-${this.code}-${n}`);
    const p = new Player(sock, botName(n), team, CHARACTER_IDS[n % CHARACTER_IDS.length]);
    p.ready = true;
    p.look = cleanLook({ g: n % 2 ? 'f' : 'm', s: n % 6, w: n % 3 ? null : CAMOS[(n * 7) % CAMOS.length].id });
    p.bot = new BotBrain(p, this);
    // Botlar da farklı silah ve bombalar kullansın
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    p.loadout = cleanLoadout({ primary: pick(LOADOUT_OPTIONS.primary), pistol: pick(LOADOUT_OPTIONS.pistol), nade: pick(['he', 'he', 'molotov', 'frost', 'flash', 'decoy']) });
    this.players.set(p.id, p);
    console.log(`[room ${this.code}] ${p.name} eklendi (${team})`);
    this.broadcastRoom();
    if (this.inMatch) this.spawn(p);
  }

  onRemoveBot(id) {
    if (id !== this.hostId) return;
    const bots = [...this.players.values()].filter((p) => p.isBot);
    if (!bots.length) return;
    // Kalabalık takımdan çıkar
    const big = this.teamCount('red') > this.teamCount('blue') ? 'red' : 'blue';
    const bot = this.ffa ? bots[bots.length - 1] : bots.reverse().find((b) => b.team === big) ?? bots[0];
    this.removePlayer(bot.id);
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    this.grenades.length = 0;
    this.clouds.length = 0;
    this.smokes.length = 0;
    this.decoys.clear();
    this.drops.clear();
    this.sprays.clear();
    this.gx = null;
    clearInterval(this.timer);
    clearTimeout(this.endTimer);
    this.onEmpty();
  }

  roomInfo() {
    return {
      code: this.code,
      hostId: this.hostId,
      state: this.state,
      map: this.mapId,
      mode: this.mode,
      isPublic: this.isPublic,
      scores: this.scores,
      limits: this.limits,
      locked: !!this.password,
      ff: this.ff,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      maxPerTeam: MAX_PER_TEAM,
      players: [...this.players.values()].map((p) => p.info()),
    };
  }

  broadcastRoom() {
    this.emit(MSG.ROOM_STATE, this.roomInfo());
  }

  matchInfo() {
    const now = Date.now();
    return {
      map: this.mapId,
      mode: this.mode,
      flagBases: this.ctf ? flagBases(this.mapId) : null,
      ff: this.ff,
      roster: [...this.players.values()].map((p) => p.info()),
      scores: this.scores,
      scoreLimit: this.scoreLimit,
      timeLeft: Math.min(this.timeLimit, Math.max(0, this.matchEnd - now)),
      countdown: Math.max(0, this.countdownEnd - now),
    };
  }

  notice(p, text) {
    p?.socket.emit(MSG.NOTICE, text);
  }

  // ---------------- Lobi ----------------

  onSetTeam(id, team) {
    const p = this.players.get(id);
    if (!p || this.state !== 'lobby' || this.ffa || !TEAMS.includes(team) || p.team === team) return;
    if (this.teamCount(team) >= MAX_PER_TEAM) return this.notice(p, 'Bu takım dolu.');
    p.team = team;
    p.ready = false;
    this.broadcastRoom();
  }

  onSetReady(id, ready) {
    const p = this.players.get(id);
    if (!p || this.state !== 'lobby') return;
    p.ready = !!ready;
    this.broadcastRoom();
  }

  onSetMap(id, mapId) {
    if (id !== this.hostId || this.state !== 'lobby' || !MAP_IDS.includes(mapId) || mapId === this.mapId) return;
    this.mapId = mapId;
    // Sadece Herkes Tek haritası: mod otomatik Herkes Tek olur
    if (MAPS[mapId].ffaOnly && !this.ffa) {
      this.mode = 'ffa';
      this.assignTeams();
    }
    // Sabit silahlı haritada (yay) Silah Yarışı oynanmaz
    if (MAPS[mapId].arsenal && this.gun) {
      this.mode = DEFAULT_MODE;
      this.assignTeams();
    }
    this.broadcastRoom();
  }

  onSetMode(id, mode) {
    if (id !== this.hostId || this.state !== 'lobby' || !MODE_IDS.includes(mode) || mode === this.mode) return;
    this.mode = mode;
    this.assignTeams();
    // Herkes Tek'e özel harita diğer modlarda oynanmaz
    if (!this.ffa && this.map.ffaOnly) this.mapId = DEFAULT_MAP;
    if (this.gun && this.map.arsenal) this.mapId = DEFAULT_MAP;
    this.broadcastRoom();
  }

  /** Maç sonu sınırları: {score, flags, time} — host, lobide */
  onSetLimits(id, d) {
    if (id !== this.hostId || this.state !== 'lobby' || !d) return;
    const clamp = (v, L, cur) => {
      const n = Math.round(Number(v));
      if (!Number.isFinite(n)) return cur;
      return Math.max(L.MIN, Math.min(L.MAX, Math.round(n / L.STEP) * L.STEP));
    };
    this.limits = {
      score: clamp(d.score ?? this.limits.score, LIMITS.SCORE, this.limits.score),
      flags: clamp(d.flags ?? this.limits.flags, LIMITS.FLAGS, this.limits.flags),
      kills: clamp(d.kills ?? this.limits.kills, LIMITS.KILLS, this.limits.kills),
      time: clamp(d.time ?? this.limits.time, LIMITS.TIME, this.limits.time),
    };
    this.broadcastRoom();
  }

  // ---------------- Baştan başlatma oylaması ----------------

  /** Host maç sırasında "baştan başlat" der: oylama açılır, host otomatik EVET */
  onRestartRequest(id) {
    const host = this.players.get(id);
    if (!host || id !== this.hostId || !this.inMatch || this.vote) return;
    const wait = Math.ceil(((this.nextVote ?? 0) - Date.now()) / 1000);
    if (wait > 0) return this.notice(host, `Oylama reddedildi. ${wait} sn sonra tekrar deneyebilirsin.`);
    this.vote = { by: host.name, until: Date.now() + VOTE.DURATION, yes: new Set([id]), no: new Set() };
    console.log(`[room ${this.code}] baştan başlatma oylaması açıldı`);
    this.checkVote();
  }

  onVote(id, d) {
    const p = this.players.get(id);
    if (!p || p.isBot || !this.vote || !d) return;
    const v = this.vote;
    v.yes.delete(id);
    v.no.delete(id);
    (d.yes ? v.yes : v.no).add(id);
    this.checkVote();
  }

  /** Çoğunluk (botlar hariç oyuncuların yarısından fazlası) EVET → baştan başla; artık olamıyorsa / süre dolduysa → iptal */
  checkVote(now = Date.now()) {
    const v = this.vote;
    if (!v) return;
    const humans = [...this.players.values()].filter((p) => !p.isBot);
    const ids = new Set(humans.map((p) => p.id));
    for (const s of [v.yes, v.no]) for (const id of s) if (!ids.has(id)) s.delete(id); // ayrılanlar sayılmaz
    const total = humans.length;
    const need = Math.floor(total / 2) + 1;
    let result = null;
    if (v.yes.size >= need) result = 'restart';
    else if (total - v.no.size < need || now >= v.until) result = 'rejected';
    const state = {
      active: !result, by: v.by, yes: v.yes.size, no: v.no.size, total, need,
      left: Math.max(0, v.until - now), voters: [...v.yes, ...v.no], result,
    };
    this.emit(MSG.VOTE_STATE, state);
    if (!result) return;
    this.vote = null;
    console.log(`[room ${this.code}] oylama: ${result} (${state.yes}/${total})`);
    if (result === 'restart') this.startMatch();
    else this.nextVote = now + VOTE.COOLDOWN;
  }

  /** Takım ateşi aç / kapat (host, lobide) */
  onSetFF(id, on) {
    if (id !== this.hostId || this.state !== 'lobby') return;
    this.ff = !!on;
    this.broadcastRoom();
  }

  /** Host lobide bir botu diğer takıma sürükledi */
  onMoveBot(id, d) {
    if (id !== this.hostId || this.state !== 'lobby' || this.ffa || !d || !TEAMS.includes(d.team)) return;
    const bot = this.players.get(d.id);
    if (!bot?.isBot || bot.team === d.team) return;
    if (this.teamCount(d.team) >= MAX_PER_TEAM) return this.notice(this.players.get(id), 'Bu takım dolu.');
    bot.team = d.team;
    this.broadcastRoom();
  }

  /** Sohbet: team=true ise sadece takım arkadaşlarına (Herkes Tek'te takım yok, herkese gider) */
  onChat(id, d) {
    const p = this.players.get(id);
    if (!p || !d || typeof d.t !== 'string') return;
    // Kontrol, yön değiştirme ve görünmez karakterler atılır
    const t = d.t.slice(0, 1000).replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, CHAT.MAX_LEN);
    if (!t) return;
    const now = Date.now();
    if (now - (p.lastChat ?? 0) < CHAT.COOLDOWN) return;
    p.lastChat = now;
    const team = !!d.team && !this.ffa;
    const msg = { id: p.id, n: p.name, tm: p.team, t, team, dead: this.inMatch && !p.alive };
    if (d.me) msg.me = 1; // /me: eylem satırı
    if (!team) return this.emit(MSG.CHAT_MSG, msg);
    for (const o of this.players.values()) if (o.team === p.team) o.socket.emit(MSG.CHAT_MSG, msg);
  }

  /** /zar: sunucu 1-100 atar, herkes görür (sohbetle aynı bekleme süresi) */
  onRoll(id) {
    const p = this.players.get(id);
    if (!p) return;
    const now = Date.now();
    if (now - (p.lastChat ?? 0) < CHAT.COOLDOWN) return;
    p.lastChat = now;
    this.emit(MSG.CHAT_MSG, { id: p.id, n: p.name, tm: p.team, t: '', team: false, dead: this.inMatch && !p.alive, roll: 1 + Math.floor(Math.random() * 100) });
  }

  /** /dans, /selam: karakter hareketi (maçta, yaşarken) */
  onEmote(id, d) {
    const p = this.players.get(id);
    const e = d?.e;
    if (!p || !this.inMatch || !p.alive || (e !== 'wave' && e !== 'dance')) return;
    const now = Date.now();
    if (now - (p.lastEmote ?? 0) < 1500) return;
    p.lastEmote = now;
    p.socket.to(this.code).emit(MSG.EMOTE, { id: p.id, e });
  }

  /** /intihar: oyuncu kendini öldürür (5 sn'de bir) */
  onSuicide(id) {
    const p = this.players.get(id);
    const now = Date.now();
    if (!p || !p.alive || this.state !== 'playing' || now - (p.lastSuicide ?? 0) < 5000) return;
    p.lastSuicide = now;
    p.protectedUntil = 0;
    this.applyDamage(p, p, false, null, now, p.hp, 'suicide');
  }

  /** Görünüm (ve istenirse karakter) değişti: lobide oda bilgisiyle, maçta LOOK ile yayılır */
  onSetLook(id, d) {
    const p = this.players.get(id);
    if (!p || !d || typeof d !== 'object') return;
    const look = cleanLook(d);
    const char = CHARACTER_IDS.includes(d.char) ? d.char : p.char;
    if (sameLook(look, p.look) && char === p.char) return;
    p.look = look;
    p.char = char;
    if (this.state === 'lobby') this.broadcastRoom();
    else this.emit(MSG.LOOK, { id: p.id, look, char });
  }

  /** /isim: sadece lobide. Dönen: { ok, name } | { ok: false, error } */
  setName(id, name, statName = name) {
    const p = this.players.get(id);
    if (!p) return { ok: false, error: 'Odada değilsin.' };
    if (this.state !== 'lobby') return { ok: false, error: 'İsim maç sırasında değiştirilemez.' };
    p.name = name;
    p.statName = statName;
    this.broadcastRoom();
    return { ok: true, name };
  }

  onStartMatch(id) {
    const host = this.players.get(id);
    if (!host || id !== this.hostId || this.state !== 'lobby') return;
    const list = [...this.players.values()];
    if (list.length < MIN_PLAYERS) return this.notice(host, `En az ${MIN_PLAYERS} oyuncu gerekli.`);
    if (list.some((p) => p.id !== this.hostId && !p.ready)) return this.notice(host, 'Herkes hazır değil.');
    this.startMatch();
  }

  startMatch() {
    const now = Date.now();
    clearTimeout(this.endTimer);
    // Oylamayla baştan başlarken eski maçın süresi yazılır, eski konumlar yeni doğuş noktalarını dolu göstermesin
    for (const p of this.players.values()) {
      this.settlePlayTime(p, now);
      p.alive = false;
      p.joinedAt = now;
    }
    this.state = 'countdown';
    this.lastTick = now; // lobide geçen süre ilk adımda tren / platform kayması sayılmasın
    this.countdownEnd = now + MATCH.COUNTDOWN;
    this.matchEnd = this.countdownEnd + this.timeLimit;
    this.scores = { red: 0, blue: 0 };
    this.grenades.length = 0;
    this.clouds.length = 0;
    this.smokes.length = 0;
    this.decoys.clear();
    this.gunWinner = null;
    this.drops.clear();
    this.sprays.clear();
    this.streaks.bombs.length = 0;
    this.duck.reset(this.countdownEnd);
    this.resetFlags();
    this.gx = this.map.gadgets ? new GadgetSystem(this) : null;
    for (const p of this.players.values()) p.resetStats();
    console.log(`[room ${this.code}] maç başladı (${this.size} oyuncu)`);
    this.emit(MSG.MATCH_START, this.matchInfo());
    const index = { red: 0, blue: 0, ffa: 0 };
    for (const p of this.players.values()) this.spawn(p, index[p.team]++);
    this.gx?.start();
    this.broadcastRoom();
    // Botların yol ızgarası ve ördeğin yerleri geri sayımda hazırlansın (haritanın ilk maçında ~0,1 sn sürer; oyun sırasında takılmasın)
    const id = this.mapId;
    setImmediate(() => duckPlaces(id, MAPS[id], solidsOf(id)));
  }

  // ---------------- Doğma ----------------

  pickSpawn(p) {
    const points = this.spawnPoints(p);
    const enemies = [...this.players.values()].filter((o) => o.alive && isEnemy(o, p));
    const others = [...this.players.values()].filter((o) => o.alive && o !== p);
    // Doluluk: üstünde / dibinde başka oyuncu olan doğuş noktası (oyuncular iç içe doğmasın)
    const busy = (sp) => others.some((o) => Math.hypot(o.pos[0] - sp[0], o.pos[2] - sp[2]) < 1.2);
    let best = points[0];
    let bestScore = -Infinity;
    for (const sp of points) {
      let nearest = 60;
      for (const e of enemies) nearest = Math.min(nearest, Math.hypot(e.pos[0] - sp[0], e.pos[2] - sp[2]));
      const score = nearest + Math.random() * 4 - (busy(sp) ? 1000 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = sp;
      }
    }
    return best;
  }

  /** Bu noktada (ya da hemen dibinde) başka bir canlı oyuncu var mı */
  occupied(pos, p, r = COLLIDE.DIST + 0.05) {
    for (const o of this.players.values()) {
      if (o !== p && o.alive && Math.abs(o.pos[1] - pos[1]) < PLAYER.HEIGHT && Math.hypot(o.pos[0] - pos[0], o.pos[2] - pos[2]) < r) return true;
    }
    return false;
  }

  /** Doğuş noktası doluysa çevresindeki en yakın boş, düz ve duvarsız yer (yoksa noktanın kendisi) */
  freeSpot(sp, p) {
    const at = [sp[0], sp[1], sp[2]];
    if (!this.occupied(at, p)) return at;
    const s = this.solidsAt();
    for (const r of [0.8, 1.3, 1.8, 2.4]) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const q = [sp[0] + Math.cos(a) * r, sp[1], sp[2] + Math.sin(a) * r];
        if (castShot([sp[0], sp[1] + 1, sp[2]], [Math.cos(a), 0, Math.sin(a)], s, [], r).distance < r) continue; // arada duvar var
        if (this.occupied(q, p) || hitsBody(s, q[0], q[1], q[2]) || Math.abs(groundBelow(s, q[0], q[1], q[2]) - sp[1]) > 0.3) continue;
        return q;
      }
    }
    return at;
  }

  spawn(p, index) {
    const now = Date.now();
    const points = this.spawnPoints(p);
    let sp = index !== undefined ? points[index % points.length] : this.pickSpawn(p);
    if (index !== undefined && this.occupied(sp, p)) sp = this.pickSpawn(p);
    p.pos = this.freeSpot(sp, p);
    p.yaw = sp[3];
    p.pitch = 0;
    p.hp = PLAYER.MAX_HP;
    p.alive = true;
    p.resetStatus();
    p.life++;
    p.dmgBy.clear();
    p.arsenal = this.map.arsenal ?? null;
    p.gunSet = this.gun && !p.arsenal ? this.gunSetFor(p.level) : null;
    if (p.nextLoadout) p.loadout = p.nextLoadout;
    p.nextLoadout = null;
    // Bot kendi silahını hatırlar: haritanın zorunlu silahı sonraki haritaya taşınmasın (insanlarınkini istemci yeniden yollar)
    if (p.isBot) p.loadout = { ...(p.ownLoadout ??= p.loadout), ...this.map.forceLoadout };
    else if (this.map.forceLoadout) p.loadout = { ...p.loadout, ...this.map.forceLoadout };
    p.resetLoadout();
    if (p.isBot) {
      // Botlar mermi derdine düşmesin
      for (const k of Object.keys(p.reserve)) if (k !== 'knife') p.reserve[k] = 999;
      if (p.arrows) p.arrows = p.arrows.map(() => 999);
      p.bot.onSpawn();
    }
    p.spawnedAt = now;
    p.respawnAt = 0;
    // Koruma, maç başındaki geri sayımda boşa gitmesin: sayım bitince başlar
    const protFrom = this.state === 'countdown' ? Math.max(now, this.countdownEnd) : now;
    p.protectedUntil = protFrom + PLAYER.SPAWN_PROTECTION;
    p.history.length = 0;
    p.lastInput = now;
    resetMove(p);
    p.record(now);
    this.emit(MSG.RESPAWN, {
      id: p.id, p: p.pos, yaw: p.yaw, life: p.life, ammo: p.ammo, reserve: p.reserve, nades: p.nades, loadout: this.loadoutFor(p), pr: p.protectedUntil - now, arrows: p.arrows,
    });
  }

  // ---------------- Oyun içi girdiler ----------------

  onInput(id, d) {
    const p = this.players.get(id);
    if (!p || !p.alive || !this.inMatch || !d || d.l !== p.life) return;
    if (!Array.isArray(d.p) || d.p.length !== 3 || !d.p.every(isNum) || !isNum(d.y) || !isNum(d.pi)) return;

    p.yaw = Math.abs(d.y) > 1e4 ? d.y % (Math.PI * 2) : d.y;
    p.pitch = Math.max(-1.6, Math.min(1.6, d.pi));
    p.flags = (d.f | 0) & INPUT_FLAGS; // korumalı / donmuş / yanıyor bayraklarını sadece sunucu koyar
    if (this.state !== 'playing') return; // geri sayımda sadece bakış açısı

    const now = Date.now();
    const elapsed = Math.max(0, now - p.lastInput) / 1000;
    p.lastInput = now;
    const [x, y, z] = d.p;
    const B = this.map.bounds;
    if (Math.abs(x) > B.x + 0.5 || Math.abs(z) > B.z + 0.5 || y < B.minY || y > B.maxY) return this.correct(p, now);
    // Donmuş oyuncu yürüyemez (sadece düşebilir). Haber ona ulaşana kadar gecikme payı tanınır.
    if (now < p.frozenUntil && now > p.frozenAt + p.rtt + 200) {
      const riding = !!this.map.train && (onTrain(this.map.train, p.pos, now - p.rtt) || onTrain(this.map.train, d.p, now));
      const lim = this.map.gadgets?.movers ? 0.6 : 0.3; // uçan arabanın üstünde donan, arabayla taşınır
      if ((!riding && Math.hypot(x - p.pos[0], z - p.pos[2]) > lim) || y - p.pos[1] > 0.3) return this.correct(p, now);
    }
    // Portaldan geçen oyuncu çıkış noktasına sıçrar
    const portal = this.gx?.portalJump(p, d.p);
    if (!portal) {
      // Şüpheli hareket: sunucudaki son geçerli konuma geri çek (bkz. Movement.js)
      const bad = checkMove(this, p, d.p, now, elapsed);
      if (bad === 'fly') dropToGround(this, p, now);
      if (bad) return this.correct(p, now);
    }
    if (!portal && this.pushedInto(p, d.p, now)) return;
    p.pos = [x, y, z];
    if (portal) resetMove(p);
    p.record(now);
  }

  /** Konum düzeltmesi gönder; art arda gelen hatalı girdiler düzeltme yağmuruna dönmesin */
  correct(p, now, soft = false) {
    if (now - (p.lastCorrection ?? 0) < (soft ? 300 : 80)) return;
    p.lastCorrection = now;
    const d = { p: p.pos, l: p.life };
    if (soft) d.s = 1;
    p.socket.emit(MSG.CORRECTION, d);
  }

  /**
   * Oyuncu başka bir oyuncunun içine mi yürüyor? İstemci zaten engeller; burası gecikmeyi hoş gören son savunma:
   * hareket ancak rakip hem ŞU ANKİ yerinde hem de oyuncunun ekranda GÖRDÜĞÜ yerde (geçmişte) derin iç içeyse ve
   * daha da yaklaşıyorsa reddedilir. Sonuç kısa süreli bekleme; sürerse yumuşak düzeltme (CORRECTION s:1).
   */
  pushedInto(p, to, now) {
    const deep = COLLIDE.SERVER_DEEP;
    const seen = now - Math.min(p.rtt + INTERP_DELAY, 400);
    for (const o of this.players.values()) {
      if (o === p || !o.alive) continue;
      const d = Math.hypot(to[0] - o.pos[0], to[2] - o.pos[2]);
      if (d >= deep || Math.abs(to[1] - o.pos[1]) > PLAYER.CROUCH_HEIGHT) continue;
      const was = Math.hypot(p.pos[0] - o.pos[0], p.pos[2] - o.pos[2]);
      if (d >= was) continue; // uzaklaşıyor: serbest
      const past = o.posAt(seen).pos;
      if (Math.hypot(to[0] - past[0], to[2] - past[2]) >= deep) continue; // ekranda orada değildi
      // Eski yer de iç içeyse (birlikte doğma vb.) boş bir yere al
      if (was < deep) p.pos = this.freeSpot(p.pos, p);
      if (!p.blockedAt || now - p.blockedAt > 1000) p.blockedAt = now;
      else if (now - p.blockedAt > 200) this.correct(p, now, true);
      return true;
    }
    p.blockedAt = 0;
    return false;
  }

  /** Konumun üstünde / yanında olduğu zıplama pedi (sunucu hareket kontrolü için) */
  padAt(pos) {
    return (this.map.pads ?? []).find((pad) => Math.hypot(pos[0] - pad.c[0], pos[2] - pad.c[2]) < pad.r + 1.2 && Math.abs(pos[1] - pad.c[1]) < 1.5);
  }

  /** Havuz: suyun içindeki oyuncular az az can kaybeder */
  updateWater(now) {
    const w = this.map.water;
    for (const p of this.players.values()) {
      const [x, y, z] = p.pos;
      const inside = p.alive && x > w.min[0] && x < w.max[0] && z > w.min[2] && z < w.max[2] && y < w.max[1] + 0.05;
      if (!inside) {
        p.wetNext = 0;
        continue;
      }
      if (!p.wetNext) p.wetNext = now + WATER.TICK; // suya girer girmez değil, bir süre sonra başlar
      if (now < p.wetNext) continue;
      p.wetNext += WATER.TICK;
      this.applyDamage(p, p, false, null, now, WATER.DAMAGE, 'water', p.pos.map(r2));
      if (this.state === 'ended') return;
    }
  }

  /** Düşme hasarı: istemci yere çarpma hızını bildirir, hasarı sunucu hesaplar (üst sınırlı) */
  onFall(id, d) {
    const p = this.players.get(id);
    if (!p || !p.alive || this.state !== 'playing' || !d || !isNum(d.v)) return;
    const now = Date.now();
    if (now - (p.lastFall ?? 0) < 400) return;
    p.lastFall = now;
    const v = Math.min(30, Math.abs(d.v));
    if (v <= FALL.SAFE_SPEED) return;
    const dmg = Math.min(FALL.MAX_DAMAGE, Math.round((v - FALL.SAFE_SPEED) * FALL.DAMAGE_PER_SPEED));
    if (dmg > 0) this.applyDamage(p, p, false, p.pos.map(r2), now, dmg, 'fall');
  }

  onReload(id) {
    const p = this.players.get(id);
    if (!p || !p.alive || p.reloadUntil || p.frozen) return;
    const w = WEAPONS[p.weapon];
    if (w.kind !== 'gun' || !(p.ammo[w.id] < w.MAG_SIZE) || !(p.reserve[w.id] > 0)) return;
    p.reloadUntil = Date.now() + reloadMs(w, p.ammo[w.id]); // şarjörde mermi varsa taktik (kısa) doldurma
    p.socket.to(this.code).emit(MSG.RELOAD, { id: p.id, ms: p.reloadUntil - Date.now() }); // rakiplerin ekranında da doldursun
  }

  onSwitch(id, w) {
    const p = this.players.get(id);
    if (!p || !p.alive || typeof w !== 'string' || !Object.hasOwn(WEAPONS, w) || p.weapon === w || !p.owns(w)) return;
    // Donma haberi ona ulaşmadan bastığı tuş geçerlidir; yoksa ekrandaki silahla sunucudaki ayrı düşerdi
    if (p.frozen && Date.now() > p.frozenAt + p.rtt + 200) return;
    // Bıçak diğer silahların beklemesinden etkilenmez (V: hızlı bıçak), ama bıçak çekmek de o beklemeyi silmez
    if (w === 'knife') p.cool = p.lastShot;
    const wait = w === 'knife' ? 0 : p.weapon === 'knife' ? Math.max(p.cool, p.lastShot) : p.lastShot;
    p.weapon = w;
    p.reloadUntil = 0; // silah değişince şarjör değiştirme iptal
    p.lastShot = Math.max(wait, Date.now() + 100); // silah çekilmeden ateş edilemez (gecikme payıyla)
  }

  onShoot(id, d) {
    const p = this.players.get(id);
    if (!p || !p.alive || p.frozen || this.state !== 'playing' || !d || !isVec(d.d)) return;
    const w = WEAPONS[p.weapon];
    if (w.kind === 'grenade') return;
    const now = Date.now();
    const heavy = w.kind === 'melee' && d.h === 1;
    if (now < p.lastShot) return; // ateş hızı kontrolü (lastShot = bir sonraki izinli an)
    const dir = norm(d.d);
    if (!dir) return;
    if (w.kind === 'bow') return this.fireArrow(p, w, dir, d, now);
    if (w.kind === 'gun') {
      if (p.reloadUntil || !(p.ammo[w.id] > 0)) return;
      p.ammo[w.id]--;
      this.ammoFloor(p, w.id);
    }

    // Ağda sıkışıp art arda gelen atışlar düşmesin: JITTER ms'ye kadar erken gelen kabul edilir, ortalama hız aşılamaz
    p.lastShot = Math.max(p.lastShot, now - JITTER) + (heavy ? w.HEAVY_INTERVAL : w.FIRE_INTERVAL) * 0.97;
    p.protectedUntil = 0; // ateş eden spawn korumasını kaybeder
    p.fired = true;
    if (w.ROCKET) return this.fireRocket(p, w, dir, now);
    const aimed = w.kind === 'gun' && !w.SPRAY; // isabet oranına giren silahlar
    if (aimed) this.stat(p, { shots: 1 }, now);

    // Lag compensation: hedefleri, atış yapanın gördüğü ana geri sar
    const rewind = now - Math.min(p.rtt + INTERP_DELAY, 400);
    const origin = [p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2]];
    // Atış yapanın ekranında tren bu andaki yerindeydi
    const viewT = now - Math.min(p.rtt, 400);
    const train = this.map.train;
    const targets = [];
    for (const o of this.players.values()) {
      if (o.alive && this.canHurt(p, o)) {
        const past = o.posAt(rewind);
        let pos = past.pos;
        // Trendeki hedef ekranda trenle birlikte çizilir
        if (train) pos = [pos[0] + trainCarry(train, pos, rewind, viewT), pos[1], pos[2]];
        // Asansör / araba / bant üstündeki hedef de ekranda platformla birlikte çizilir
        const gc = this.gx ? carryOf(this.map, pos, rewind, viewT) : null;
        if (gc) pos = [pos[0] + gc[0], pos[1] + gc[1], pos[2] + gc[2]];
        targets.push({ player: o, pos, crouch: past.crouch });
      }
    }
    targets.push(...this.decoyTargets(p));
    const solids = this.solidsAt(viewT);
    if (w.SPRAY) return this.fireSpray(p, w, dir, origin, targets, now, solids);
    if (w.PELLETS) return this.firePellets(p, w, dir, d.ds, origin, targets, now, solids);
    const hit = castShot(origin, dir, solids, targets, w.RANGE);
    const end = hit.point.map(r2);

    p.socket.to(this.code).emit(MSG.SHOT, { id: p.id, o: origin.map(r2), e: end, w: w.id, ...(heavy && { h: 1 }) });
    if (this.gx?.onShot(p, w, origin, dir, hit, now)) return; // taret / otomat
    if (!hit.player) return;
    if (aimed && !hit.player.isDecoy) this.stat(p, { hits: 1 }, now);
    let base = heavy ? w.HEAVY_DAMAGE : w.DAMAGE;
    if (w.BACKSTAB && !hit.player.isDecoy) {
      // Arkadan bıçaklama: kurbanın bakış yönüyle vuruş yönü aynıysa
      const yaw = hit.player.yaw;
      const flat = Math.hypot(dir[0], dir[2]) || 1;
      if ((-Math.sin(yaw) * dir[0] - Math.cos(yaw) * dir[2]) / flat > 0.6) base *= w.BACKSTAB;
    }
    // Hasar = taban × bölge × mesafe düşüşü (RANGE_FALL)
    const dmg = Math.round(hitDamage(w, hit.distance, hit.zone, base));
    this.applyDamage(p, hit.player, hit.head, end, now, dmg, w.id);
  }

  /** Alev / dondurucu: bakış yönündeki koninin içinde, menzilde ve görünürde olan herkes etkilenir */
  fireSpray(p, w, dir, origin, targets, now, solids = this.solidsAt(now)) {
    const wall = castShot(origin, dir, solids, [], w.RANGE);
    p.socket.to(this.code).emit(MSG.SHOT, { id: p.id, o: origin.map(r2), e: wall.point.map(r2), w: w.id });
    this.gx?.onShot(p, w, origin, dir, wall, now); // taret / robot / cam
    for (const { player: v, pos, crouch } of targets) {
      // Gövdenin birkaç noktasından biri koninin içinde ve görünürse isabet
      const heights = crouch ? [0.3, 0.65, 1.0] : [0.4, 0.95, 1.45];
      let reach = Infinity;
      const touched = heights.some((h) => {
        const to = [pos[0] - origin[0], pos[1] + h - origin[1], pos[2] - origin[2]];
        const dist = Math.hypot(...to);
        if (dist > w.RANGE || dist < 0.01) return false;
        const u = to.map((c) => c / dist);
        const angle = Math.acos(Math.max(-1, Math.min(1, u[0] * dir[0] + u[1] * dir[1] + u[2] * dir[2])));
        // Yakındaki oyuncu ekranda büyük yer kaplar: gövde yarıçapı kadar pay ver
        if (angle > w.CONE + Math.atan2(PLAYER.RADIUS, dist)) return false;
        if (castShot(origin, u, solids, [], dist).distance < dist - 0.05) return false;
        reach = dist;
        return true;
      });
      if (!touched || now < v.protectedUntil) continue;
      this.applyDamage(p, v, false, [r2(pos[0]), r2(pos[1] + 1), r2(pos[2])], now, Math.max(1, Math.round(w.DAMAGE * rangeMult(w, reach))), w.id);
      if (this.state === 'ended') return;
      if (w.CHILL && v.alive) this.chill(v, w, now);
    }
  }

  /** Dondurucu isabeti: yeterince üst üste gelirse dondur */
  chill(v, w, now) {
    if (v.isDecoy || v.frozen || now < v.frozenUntil + FREEZE.IMMUNE) return;
    if (now - v.chillAt > FREEZE.CHILL_WINDOW) v.chill = 0;
    v.chillAt = now;
    if (++v.chill >= w.CHILL) this.freeze(v, w.FREEZE_MS, now);
  }

  /** Oyuncuyu ms boyunca dondur: yürüyemez, ateş edemez */
  freeze(v, ms, now) {
    if (!v.alive || now < v.protectedUntil) return;
    if (!v.frozen) v.frozenAt = now;
    v.frozenUntil = Math.max(v.frozenUntil, now + ms);
    v.chill = 0;
    v.reloadUntil = 0;
    v.hookUntil = 0;
    this.emit(MSG.HOOKED, { id: v.id, p: null });
    v.socket.emit(MSG.FROZEN, { ms: v.frozenUntil - now });
  }

  /** Kanca: noktayı doğrula, bir süre hızlı harekete izin ver, halatı herkese göster */
  onHook(id, d) {
    const p = this.players.get(id);
    if (!p || !p.alive || p.frozen || this.state !== 'playing' || !d || !isVec(d.p)) return;
    const now = Date.now();
    if (now < p.nextHook) return;
    const eye = [p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2]];
    if (Math.hypot(d.p[0] - eye[0], d.p[1] - eye[1], d.p[2] - eye[2]) > HOOK.RANGE + 2 || !onSurface(this, d.p, now)) return;
    p.nextHook = now + HOOK.COOLDOWN * 0.8;
    p.hookUntil = now + HOOK.MAX_TIME + 1200; // bırakınca kalan hız için pay
    p.protectedUntil = Math.min(p.protectedUntil, now); // kancayla saldırıya geçen korumasını kaybeder
    this.emit(MSG.HOOKED, { id: p.id, p: d.p.map(r2) });
  }

  onUnhook(id) {
    const p = this.players.get(id);
    if (!p || !p.hookUntil) return;
    p.hookUntil = Math.min(p.hookUntil, Date.now() + 1200);
    this.emit(MSG.HOOKED, { id: p.id, p: null });
  }

  /** Patlama noktasından oyuncunun göğsü ya da gözü görünüyor mu */
  exposed(center, v) {
    return [v.eyeHeight, 0.8].some((h) => {
      const to = [v.pos[0] - center[0], v.pos[1] + h - center[1], v.pos[2] - center[2]];
      const dist = Math.hypot(...to);
      if (dist < 0.05) return true;
      return castShot(center, to.map((c) => c / dist), this.solidsAt(this.now), [], dist).distance >= dist - 0.05;
    });
  }

  /** Flaş: patlamayı gören herkesin gözü kamaşır (takım fark etmez) */
  flashBang(center, now) {
    const w = WEAPONS.flash;
    for (const v of this.players.values()) {
      if (!v.alive || now < v.protectedUntil) continue;
      const to = [center[0] - v.pos[0], center[1] - v.pos[1] - v.eyeHeight, center[2] - v.pos[2]];
      const dist = Math.hypot(...to);
      if (dist >= w.RADIUS || !this.exposed(center, v)) continue;
      // Bakış yönü (istemciyle aynı: ileri = -Z)
      const cp = Math.cos(v.pitch);
      const look = [-Math.sin(v.yaw) * cp, Math.sin(v.pitch), -Math.cos(v.yaw) * cp];
      const dot = dist < 0.1 ? 1 : (look[0] * to[0] + look[1] * to[1] + look[2] * to[2]) / dist;
      const facing = dot > 0.5 ? 1 : dot > -0.2 ? 0.55 : 0.2;
      const near = Math.min(1, (1 - dist / w.RADIUS) * 1.6);
      const k = facing * near;
      const ms = Math.round(w.BLIND * k);
      if (ms < 250) continue;
      v.blindUntil = Math.max(v.blindUntil, now + ms);
      v.socket.emit(MSG.BLIND, { ms, k: r2(Math.min(1, k * 1.3)) });
    }
  }

  /** Dondurma bombası: alandaki herkes donar (atan ve takım arkadaşları dahil) */
  frostBomb(center, now) {
    const w = WEAPONS.frost;
    for (const v of this.players.values()) {
      if (!v.alive) continue;
      const dist = Math.hypot(v.pos[0] - center[0], v.pos[1] + 0.9 - center[1], v.pos[2] - center[2]);
      if (dist < w.RADIUS && this.exposed(center, v)) this.freeze(v, w.FREEZE_MS, now);
    }
  }

  /**
   * Pompalı: istemcinin gönderdiği saçma yönleri (ds) ana yönden çok sapmıyorsa kullanılır, eksikler sunucuda üretilir.
   * Her kurbana tek seferde toplam hasar verilir (bir saçma kafaya geldiyse kafadan sayılır).
   */
  firePellets(p, w, dir, ds, origin, targets, now, solids = this.solidsAt(now)) {
    const cosMax = Math.cos(w.PELLET_SPREAD * 1.6 + 0.03);
    const dirs = [];
    if (Array.isArray(ds)) {
      for (const x of ds.slice(0, w.PELLETS)) {
        const n = isVec(x) ? norm(x) : null;
        if (n && n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] >= cosMax) dirs.push(n);
      }
    }
    while (dirs.length < w.PELLETS) dirs.push(coneDir(dir, w.PELLET_SPREAD));
    const per = new Map();
    const ends = [];
    for (const pd of dirs) {
      const hit = castShot(origin, pd, solids, targets, w.RANGE);
      ends.push(hit.point.map(r2));
      if (this.gx?.onShot(p, w, origin, pd, hit, now) || !hit.player) continue; // taret / robot / cam
      const r = per.get(hit.player) ?? { dmg: 0, head: false, point: hit.point.map(r2) };
      r.dmg += hitDamage(w, hit.distance, hit.zone);
      r.head ||= hit.head;
      per.set(hit.player, r);
    }
    p.socket.to(this.code).emit(MSG.SHOT, { id: p.id, o: origin.map(r2), e: ends[0], es: ends, w: w.id });
    if ([...per.keys()].some((v) => !v.isDecoy)) this.stat(p, { hits: 1 }, now); // bir atış = en fazla bir isabet
    for (const [v, r] of per) {
      if (!v.alive) continue;
      this.applyDamage(p, v, r.head, r.point, now, Math.round(r.dmg), w.id);
      if (this.state === 'ended') return;
    }
  }

  /** Bazuka: roket mermisi oluştur (bomba listesinde, kendi adımıyla ilerler) */
  fireRocket(p, w, dir, now) {
    const eye = [p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2]];
    const wall = castShot(eye, dir, this.solidsAt(now), [], 0.8);
    const ahead = Math.max(0, Math.min(0.6, wall.distance - 0.15));
    const o = [eye[0] + dir[0] * ahead, eye[1] + dir[1] * ahead - 0.08, eye[2] + dir[2] * ahead].map(r2);
    const v = dir.map((c) => r2(c * w.SPEED));
    const g = { g: this.nextGid++, t: w.id, by: p, sim: { p: [...o], v: [...v] }, born: now, steps: 0, direct: null };
    this.grenades.push(g);
    this.emit(MSG.GRENADE, { g: g.g, t: g.t, id: p.id, o, v });
  }

  /** Bazuka lazeri: oyuncunun kırmızı noktası (null = kapalı). Uçuştaki roketleri bu noktaya yönlendirir. */
  onLaser(id, d) {
    const p = this.players.get(id);
    if (!p) return;
    if (!p.alive || !d || !isVec(d.p) || !WEAPONS[p.weapon]?.GUIDED) {
      p.laser = null;
      return;
    }
    p.laser = { p: d.p, t: Date.now() };
  }

  /** Roketi atanın lazeri açık ve tazeyse lazer noktası, değilse null */
  laserOf(g) {
    const w = WEAPONS[g.t];
    const by = g.by;
    const l = by?.laser;
    if (!w.GUIDED || !l || !by.alive || by.weapon !== g.t || !this.players.has(by.id)) return null;
    if (Date.now() - l.t > w.LASER_TIMEOUT) return null;
    return l.p;
  }

  /** Güdümlü roket: atanın lazeri açıksa hızını o noktaya doğru çevir. Döndüyse true. */
  steerRocket(g) {
    const target = this.laserOf(g);
    return !!target && steerRocket(g.sim, target, WEAPONS[g.t].TURN_RATE);
  }

  /** Roketi bir adım ilerlet: duvara ya da rakibe çarparsa true */
  stepRocket(g) {
    if (this.steerRocket(g)) g.steered = true;
    const v = g.sim.v;
    const speed = Math.hypot(v[0], v[1], v[2]);
    const len = speed * GRENADE.STEP;
    const dir = [v[0] / speed, v[1] / speed, v[2] / speed];
    const targets = [];
    for (const o of this.players.values()) {
      if (o.alive && o !== g.by && this.canHurt(g.by, o)) targets.push({ player: o, pos: o.pos, crouch: o.crouching });
    }
    targets.push(...this.decoyTargets(g.by));
    const hit = castShot(g.sim.p, dir, this.solidsAt(this.now), targets, len);
    if (hit.distance < len) {
      const back = Math.min(0.1, hit.distance);
      g.sim.p = [hit.point[0] - dir[0] * back, hit.point[1] - dir[1] * back, hit.point[2] - dir[2] * back];
      g.direct = hit.player;
      return true;
    }
    for (let i = 0; i < 3; i++) g.sim.p[i] += v[i] * GRENADE.STEP;
    return g.sim.p[1] < this.map.bounds.minY;
  }

  // ---------------- Yay ----------------

  /** Ok at: d.a ok türü (0 normal, 1 alevli, 2 zehirli), d.c germe oranı (0..1). Ok bomba listesinde uçar. */
  fireArrow(p, w, dir, d, now) {
    const type = Math.max(0, Math.min(ARROW.TYPES.length - 1, d.a | 0));
    if (!p.arrows || !(p.arrows[type] > 0)) return;
    p.arrows[type]--;
    const draw = Math.min(isNum(d.c) ? d.c : 0, (now - p.lastArrow - w.FIRE_INTERVAL + 200) / w.DRAW_TIME); // iki ok arasında gerilebileceğinden fazlası sayılmaz
    p.lastArrow = now;
    p.lastShot = now + w.FIRE_INTERVAL * 0.8;
    p.protectedUntil = 0;
    p.fired = true;
    const eye = [p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2]];
    const wall = castShot(eye, dir, this.solidsAt(now), [], 0.7);
    const ahead = Math.max(0, Math.min(0.5, wall.distance - 0.1));
    const o = [eye[0] + dir[0] * ahead, eye[1] + dir[1] * ahead - 0.05, eye[2] + dir[2] * ahead].map(r3);
    const v = arrowVelocity(dir, draw, this.map).map(r3);
    const g = { g: this.nextGid++, t: 'bow', a: type, pow: bowPower(draw), by: p, sim: { p: [...o], v: [...v] }, born: now, steps: 0, direct: null, from: eye.map(r2) };
    this.grenades.push(g);
    this.emit(MSG.GRENADE, { g: g.g, t: 'bow', id: p.id, o, v, a: type });
    // Her 10. okta nara: herkes atanın yerini görür
    p.arrowsShot++;
    if (p.arrowsShot % ARROW.SHOUT_EVERY === 0) this.emit(MSG.SHOUT, { id: p.id, p: eye.map(r2), n: p.arrowsShot });
  }

  /** Oku yer çekimiyle bir adım ilerlet: duvara ya da rakibe çarparsa true */
  stepArrow(g) {
    const v = g.sim.v;
    v[1] -= ARROW.GRAVITY * GRENADE.STEP;
    const speed = Math.hypot(v[0], v[1], v[2]);
    if (speed < 1e-6) return true;
    const len = speed * GRENADE.STEP;
    const dir = [v[0] / speed, v[1] / speed, v[2] / speed];
    const targets = [];
    for (const o of this.players.values()) {
      if (o.alive && o !== g.by && this.canHurt(g.by, o)) targets.push({ player: o, pos: o.pos, crouch: o.crouching });
    }
    targets.push(...this.decoyTargets(g.by));
    const hit = castShot(g.sim.p, dir, this.solidsAt(this.now), targets, len);
    if (hit.distance < len) {
      const back = Math.min(0.02, hit.distance);
      g.sim.p = [hit.point[0] - dir[0] * back, hit.point[1] - dir[1] * back, hit.point[2] - dir[2] * back];
      g.direct = hit.player;
      g.head = hit.head;
      g.leg = hit.leg;
      return true;
    }
    for (let i = 0; i < 3; i++) g.sim.p[i] += v[i] * GRENADE.STEP;
    return g.sim.p[1] < this.map.bounds.minY;
  }

  /** Ok bir yere çarptı (ya da süresi doldu): herkese bildir, vurduysa hasar / süreli hasar */
  arrowHit(g, now) {
    const at = g.sim.p.map(r3);
    const v = g.direct;
    this.emit(MSG.BOOM, { g: g.g, t: 'bow', p: at, a: g.a, hit: v ? 1 : 0 });
    if (!v || this.state !== 'playing' || !this.players.has(g.by.id)) return;
    const type = ARROW.TYPES[g.a];
    const A = ARROW[type];
    if (v.isDecoy) return this.applyDamage(g.by, v, false, at.map(r2), now, ARROW.normal.DAMAGE, 'bow', g.from);
    // Az gerilmiş ok gövdede daha az acıtır; kafa isabeti (tam gerilmişse) normal okla tek atıştır
    const k = Math.min(1, 0.45 + 0.6 * (g.pow ?? 1));
    this.applyDamage(g.by, v, !!g.head, at.map(r2), now, Math.round((g.head ? A.HEAD_DAMAGE : A.DAMAGE) * k), 'bow', g.from);
    if (type !== 'normal' && v.alive) this.addDot(g.by, v, type, now); // alev / zehir ayrıca sürer
  }

  /**
   * Alevli / zehirli ok: kurbana bir süreli hasar ekler. Her ok kendi sayacını taşır (TICKS vuruş, TICK ms arayla,
   * ilki hemen) ve bitince düşer; aynı anda birkaç ok varsa vuruşları toplanır.
   */
  addDot(attacker, victim, type, now) {
    if (!victim.alive || now < victim.protectedUntil) return;
    const A = ARROW[type];
    victim.dots.push({ type, by: attacker, dmg: A.DOT, left: A.TICKS, next: now });
    this.tickDots(victim, now);
  }

  /** Kurbanın vakti gelen süreli hasar vuruşlarını sırayla uygula (en erken vakitli önce) */
  tickDots(v, now) {
    while (v.alive && v.dots.length && this.state === 'playing') {
      let e = null;
      for (const d of v.dots) if (d.next <= now && (!e || d.next < e.next)) e = d;
      if (!e) break;
      e.next += ARROW[e.type].TICK;
      if (--e.left <= 0) v.dots.splice(v.dots.indexOf(e), 1);
      if (!this.players.has(e.by.id)) continue; // atan odadan çıktıysa hasar yok
      this.applyDamage(e.by, v, false, null, now, e.dmg, e.type === 'fire' ? 'arrow_fire' : 'arrow_poison', v.pos);
    }
    if (!v.alive) v.dots.length = 0;
  }

  /** Bir süre hasar almayan oyuncunun canı kendiliğinden dolar */
  updateRegen(now, ms) {
    for (const p of this.players.values()) {
      if (!p.alive || p.hp >= PLAYER.MAX_HP || p.dots.length || now - p.hurtAt < REGEN.DELAY) continue;
      p.regen += (REGEN.PER_SEC * Math.min(ms, 200)) / 1000;
      const n = Math.floor(p.regen);
      p.regen -= n;
      p.hp = Math.min(PLAYER.MAX_HP, p.hp + n);
    }
  }

  onUseStreak(id, d) {
    const p = this.players.get(id);
    if (p) this.streaks.use(p, d, Date.now());
  }

  updateDots(now) {
    for (const v of this.players.values()) {
      if (!v.dots.length) continue;
      this.tickDots(v, now);
      if (this.state === 'ended') return;
    }
  }

  onThrow(id, d) {
    const p = this.players.get(id);
    if (!p || !p.alive || p.frozen || this.state !== 'playing' || !d || !isVec(d.d)) return;
    const w = WEAPONS[p.weapon];
    const now = Date.now();
    if (w.kind !== 'grenade' || !(p.nades[w.id] > 0) || now < p.lastShot) return;
    const dir = norm(d.d);
    if (!dir) return;
    p.nades[w.id]--;
    p.lastShot = now + w.FIRE_INTERVAL * 0.8;
    p.protectedUntil = 0;
    p.fired = true;

    const eye = [p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2]];
    // Elden biraz ileride başlasın; duvarın dibindeysen gözden başla
    const wall = castShot(eye, dir, this.solidsAt(now), [], 0.6);
    const ahead = Math.max(0, Math.min(0.5, wall.distance - 0.15));
    const o = [eye[0] + dir[0] * ahead, eye[1] + dir[1] * ahead - 0.1, eye[2] + dir[2] * ahead].map(r2);
    const v = throwVelocity(dir, isNum(d.c) ? d.c : 1).map(r2);
    const g = { g: this.nextGid++, t: w.id, by: p, sim: { p: [...o], v: [...v] }, born: now, steps: 0 };
    if (w.id === 'mine') {
      // En fazla MAX_ACTIVE mayın: fazlası en eskisini söndürür
      const mine = this.grenades.filter((x) => x.t === 'mine' && x.by === p);
      while (mine.length >= w.MAX_ACTIVE) this.fizzle(mine.shift());
    }
    this.grenades.push(g);
    this.emit(MSG.GRENADE, { g: g.g, t: g.t, id: p.id, o, v });
  }

  /** Silah seçimi: doğduktan sonra BUY_TIME içinde ve ateş etmeden hemen, yoksa sonraki doğuşta uygulanır */
  onSetLoadout(id, d) {
    const p = this.players.get(id);
    if (!p || !d || this.gun || this.map.arsenal) return;
    const want = { ...cleanLoadout(d), ...(this.map.forceLoadout ?? {}) };
    const now = Date.now();
    const canNow = p.alive && this.inMatch && !p.fired && (this.state === 'countdown' || now - p.spawnedAt < BUY_TIME);
    // Hemen uygulanamıyorsa eldeki silahlar aynen kalır (yoksa kendi silahları arasında geçiş yapamazdı)
    p.nextLoadout = p.alive && !canNow ? want : null;
    if (!p.nextLoadout) p.loadout = want;
    if (canNow) p.resetLoadout();
    p.socket.emit(MSG.LOADOUT, { loadout: want, ammo: p.ammo, reserve: p.reserve, nades: p.nades, now: canNow });
  }

  onSpray(id, d) {
    const p = this.players.get(id);
    if (!p || !p.alive || !this.inMatch || !d || !isVec(d.p) || !isVec(d.n)) return;
    const now = Date.now();
    if (now - p.lastSpray < SPRAY.COOLDOWN * 0.8) return;
    const n = norm(d.n);
    if (!n) return;
    const eye = [p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2]];
    if (Math.hypot(d.p[0] - eye[0], d.p[1] - eye[1], d.p[2] - eye[2]) > SPRAY.RANGE + 1.5) return;
    if (this.map.train && onTrain(this.map.train, d.p, now - p.rtt)) return; // hareketli trene sticker yapışmaz
    p.lastSpray = now;
    const s = { id: p.id, c: p.char, p: d.p.map(r3), n: n.map(r3) };
    this.sprays.set(p.id, s);
    this.emit(MSG.SPRAYED, s);
  }

  updateGrenades(now) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      const target = Math.floor((now - g.born) / 1000 / GRENADE.STEP);
      const w = WEAPONS[g.t];
      let impact = false;
      if (w.kind === 'bow') {
        while (g.steps < target && !impact) {
          impact = this.stepArrow(g);
          g.steps++;
        }
        if (!impact && now - g.born < ARROW.LIFETIME) continue;
        this.grenades.splice(i, 1);
        this.arrowHit(g, now);
        if (this.state === 'ended') return;
        continue;
      }
      // Mayın ve kopya hareketli trene takılmaz (üstünde asılı kalmasın)
      const solids = g.t === 'mine' || g.t === 'decoy' ? this.solids : this.solidsAt(now);
      while (g.steps < target && !impact) {
        impact = w.ROCKET ? this.stepRocket(g) : stepGrenade(g.sim, nearSolids(solids, g.sim.p[0], g.sim.p[2], this.nearTmp)) && !!w.IMPACT;
        g.steps++;
      }
      if (w.ROCKET || w.IMPACT) {
        // Güdümlü roket yön değiştirdiyse herkes görsün (en sık 20 Hz)
        if (w.GUIDED && g.steered && !impact && now - (g.lastSync ?? 0) >= 50) {
          g.steered = false;
          g.lastSync = now;
          this.emit(MSG.ROCKET, { g: g.g, p: g.sim.p.map(r3), v: g.sim.v.map(r3) });
        }
        // Roket / molotof: çarpınca (ya da süresi dolunca) patlar
        if (!impact && now - g.born < (w.LIFETIME ?? w.FUSE)) continue;
        this.grenades.splice(i, 1);
        this.explode(g, now);
        if (this.state === 'ended') return;
        continue;
      }
      if (g.t === 'mine') {
        if (this.updateMine(g, now)) {
          this.grenades.splice(i, 1);
          this.explode(g, now);
          if (this.state === 'ended') return;
        }
        continue;
      }
      if (now - g.born < WEAPONS[g.t].FUSE) continue;
      this.grenades.splice(i, 1);
      this.explode(g, now);
      if (this.state === 'ended') return;
    }
  }

  /** Mayın: kurulduysa yakınına rakip geldi mi (true = patlat). Süresi dolan / sahibi çıkan mayın söner. */
  updateMine(g, now) {
    const w = WEAPONS.mine;
    if (now - g.born > w.LIFETIME || !this.players.has(g.by.id)) {
      this.fizzle(g);
      return false;
    }
    if (now - g.born < w.ARM || this.state !== 'playing') return false;
    const m = g.sim.p;
    for (const v of this.players.values()) {
      if (!v.alive || v === g.by || !this.canHurt(g.by, v) || now < v.protectedUntil) continue;
      const dy = m[1] - v.pos[1];
      if (dy < -0.6 || dy > 1.2) continue; // ayak hizasında olmalı
      if (Math.hypot(v.pos[0] - m[0], v.pos[2] - m[2]) < w.TRIGGER + 0.35) return true;
    }
    return false;
  }

  /** Mayını hasarsız söndür (listeden çıkar, herkese bildir) */
  fizzle(g) {
    const i = this.grenades.indexOf(g);
    if (i >= 0) this.grenades.splice(i, 1);
    this.emit(MSG.BOOM, { g: g.g, t: g.t, p: g.sim.p.map(r2), fz: 1 });
  }

  explode(g, now) {
    // Molotof duvarda kırılsa da alevi altındaki zemine yayılır
    const at = (g.t === 'molotov' ? this.onGround(g.sim.p) : g.sim.p).map(r2);
    this.emit(MSG.BOOM, { g: g.g, t: g.t, p: at });
    if (g.t === 'decoy') return this.placeDecoy(g, now);
    if (g.t === 'poison' || g.t === 'molotov') {
      // Zehir bulutu / alev halısı: süre boyunca içindekilere hasar
      const w = WEAPONS[g.t];
      this.clouds.push({ t: g.t, by: g.by, pos: at, until: now + w.DURATION, next: now + w.TICK });
      return;
    }
    if (this.state === 'playing' && (g.t === 'flash' || g.t === 'frost')) {
      const above = [at[0], at[1] + 0.3, at[2]];
      return g.t === 'flash' ? this.flashBang(above, now) : this.frostBomb(above, now);
    }
    if (g.t === 'smoke') {
      this.smokes = this.smokes.filter((s) => s.until > now);
      this.smokes.push({ p: at.map(r2), until: now + WEAPONS.smoke.DURATION });
    }
    if (!EXPLOSIVE.has(g.t) || this.state !== 'playing') return;
    const w = g.t === 'strike' ? STRIKE_BOMB : WEAPONS[g.t];
    const attacker = g.by;
    if (!this.players.has(attacker.id)) return; // atan oyuncu odadan çıktı
    const center = [at[0], at[1] + 0.2, at[2]];
    this.gx?.onExplosion(center, w.RADIUS, attacker, w.DAMAGE, now); // cam köprü kırılır, taret hasar alır
    for (const d of [...this.decoys.values()]) {
      if (d === g.direct || Math.hypot(d.pos[0] - at[0], d.pos[1] + 0.9 - center[1], d.pos[2] - at[2]) < w.RADIUS) {
        if (d.owner !== attacker && this.canHurt(attacker, d)) this.removeDecoy(d, attacker);
      }
    }
    for (const v of this.players.values()) {
      if (!v.alive || (v !== attacker && !this.canHurt(attacker, v))) continue;
      const chest = [v.pos[0], v.pos[1] + (v.crouching ? 0.6 : 0.95), v.pos[2]];
      const dx = chest[0] - center[0];
      const dy = chest[1] - center[1];
      const dz = chest[2] - center[2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist >= w.RADIUS && v !== g.direct) continue;
      // Duvar arkasındakiler etkilenmez
      if (dist > 0.05 && v !== g.direct) {
        const los = castShot(center, [dx / dist, dy / dist, dz / dist], this.solidsAt(now), [], dist);
        if (los.distance < dist - 0.05) continue;
      }
      // Roketin doğrudan çarptığı oyuncu tam hasar alır
      const dmg = v === g.direct ? w.DAMAGE : Math.round((w.SPLASH ?? w.DAMAGE) * (1 - dist / w.RADIUS));
      if (dmg > 0) this.applyDamage(attacker, v, false, chest.map(r2), now, dmg, g.t, at);
      if (this.state === 'ended') return;
    }
  }

  /** Zehir bulutları: içindeki rakiplere (ve atana) belirli aralıklarla hasar */
  updateClouds(now) {
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      const w = WEAPONS[c.t];
      if (now >= c.until) {
        this.clouds.splice(i, 1);
        continue;
      }
      if (now < c.next) continue;
      c.next += w.TICK;
      if (this.state !== 'playing' || !this.players.has(c.by.id)) continue;
      for (const v of this.players.values()) {
        if (!v.alive || (v !== c.by && !this.canHurt(c.by, v))) continue;
        const dx = v.pos[0] - c.pos[0];
        const dz = v.pos[2] - c.pos[2];
        const dy = v.pos[1] - c.pos[1];
        if (Math.hypot(dx, dz) > w.RADIUS || dy < -1.2 || dy > (w.CLOUD_H ?? w.RADIUS * 0.8)) continue;
        this.applyDamage(c.by, v, false, null, now, w.DAMAGE_TICK, c.t, c.pos);
        if (this.state === 'ended') return;
      }
    }
  }

  applyDamage(attacker, victim, head, point, now, dmg, weapon, from = attacker.pos) {
    if (victim.isDecoy) return this.hitDecoy(victim, attacker, dmg);
    if (now < victim.protectedUntil) return;
    if (!victim.alive || !(dmg > 0)) return;
    const before = victim.hp;
    victim.hp = Math.max(0, victim.hp - dmg);
    victim.hurtAt = now;
    victim.regen = 0;
    const killed = victim.hp <= 0;
    const self = attacker === victim;
    // Kalıcı hasar istatistiği: sadece gerçek rakiplere, taşan hasar sayılmaz
    if (!self && !victim.isBot && isEnemy(attacker, victim)) this.stat(attacker, { damage: before - victim.hp }, now);
    if (!self) victim.dmgBy.set(attacker.id, { t: now, w: weapon }); // asist için kim, ne zaman, hangi silahla
    if (!self) attacker.socket.emit(MSG.HIT, { v: victim.id, d: dmg, h: head, k: killed, pt: point });
    victim.socket.emit(MSG.DAMAGED, { hp: victim.hp, from, w: weapon });
    if (!killed) return;

    victim.alive = false;
    victim.dots.length = 0;
    victim.deaths++;
    victim.respawnAt = now + PLAYER.RESPAWN_TIME;
    victim.frozenUntil = 0;
    victim.blindUntil = 0;
    victim.hookUntil = 0;
    this.emit(MSG.HOOKED, { id: victim.id, p: null });
    const ended = victim.streak; // kurbanın bitirilen serisi
    victim.streak = 0;
    victim.multi = 0;
    // Asist: son ASSIST_WINDOW içinde bu oyuncuya hasar veren diğer rakipler
    const assists = [];
    for (const [aid, rec] of victim.dmgBy) {
      if (aid === attacker.id || now - rec.t > SCORE.ASSIST_WINDOW) continue;
      const ap = this.players.get(aid);
      if (!ap || !isEnemy(ap, victim)) continue;
      ap.assists++;
      assists.push(ap);
    }
    const assistList = assists.map((ap) => [ap.id, victim.dmgBy.get(ap.id).w]);
    victim.dmgBy.clear();
    const teamKill = !self && !isEnemy(attacker, victim); // takım ateşiyle arkadaşını öldürdü
    this.killStats(attacker, victim, { head, weapon, self, teamKill, assists, now });
    let revenge = false; // katil, ezeli düşmanını öldürdü
    let nemesis = false; // bu ölümle katil, kurbanın ezeli düşmanı oldu
    if (teamKill) attacker.tks++;
    else if (!self) {
      revenge = (attacker.grudge.get(victim.id) ?? 0) >= REVENGE.KILLS;
      if (revenge) {
        attacker.revenges++;
        if (!victim.isBot) this.stat(attacker, { revenges: 1, xp: XP.REVENGE }, now);
      }
      attacker.grudge.delete(victim.id);
      const grudge = (victim.grudge.get(attacker.id) ?? 0) + 1;
      victim.grudge.set(attacker.id, grudge);
      nemesis = grudge === REVENGE.KILLS;
      attacker.kills++;
      if (head) attacker.hs++;
      attacker.multi = now - attacker.lastKill <= STREAK.MULTI_WINDOW ? attacker.multi + 1 : 1;
      attacker.lastKill = now;
      // Öldükten sonra patlayan bomba seriyi büyütmez
      if (attacker.alive) attacker.streak++;
      if (this.mode === 'ffa') this.killReward(attacker, weapon);
      if (this.gun) this.gunKill(attacker, victim, weapon);
      // Yay haritası: öldüren her ok türünden ARROW.KILL_BONUS kazanır
      if (attacker.arrows && attacker.alive) {
        attacker.arrows = attacker.arrows.map((n) => n + ARROW.KILL_BONUS);
        attacker.socket.emit(MSG.ARROWS, { a: attacker.arrows, kill: 1 });
      }
    }
    // Takım Savaşı: takım puanı = öldürme +3, asist +1, ölüm -1, arkadaş öldürme -3 (Bayrak Kap'ta puan sadece bayrakla gelir)
    if (this.killRace) {
      // Ölüm Yarışı: sadece rakip öldürmek sayılır (arkadaş öldürmek takımdan 1 öldürme düşer)
      if (teamKill) this.scores[attacker.team] = Math.max(0, this.scores[attacker.team] - 1);
      else if (!self) this.scores[attacker.team] += 1;
    } else if (!this.ctf && !this.ffa) {
      if (teamKill) this.scores[attacker.team] += SCORE.TEAMKILL;
      else if (!self) this.scores[attacker.team] += SCORE.KILL;
      if (revenge) this.scores[attacker.team] += REVENGE.BONUS;
      for (const ap of assists) this.scores[ap.team] += SCORE.ASSIST;
      this.scores[victim.team] += SCORE.DEATH;
    }
    if (!self && !teamKill) this.streaks.onKill(attacker);
    this.dropFlagOf(victim, now);
    this.dropAmmo(victim, now);
    // kh: katilin kalan canı (ölüm kamerası için) · a: asist yapanlar [[id, silah], ...]
    // sr: katilin ölmeden yaptığı seri · mk: art arda öldürme sayısı · se: biten kurban serisi
    this.emit(MSG.KILL, {
      k: attacker.id, v: victim.id, h: head, w: weapon, a: assistList, tk: teamKill ? 1 : 0, s: this.scores, kh: attacker.alive ? attacker.hp : 0,
      sr: !self && !teamKill && attacker.alive ? attacker.streak : 0, mk: !self && !teamKill ? attacker.multi : 0, se: ended,
      rv: revenge ? 1 : 0, nm: nemesis ? 1 : 0,
    });
    this.checkScoreLimit();
  }

  // ---------------- Kalıcı istatistikler ----------------

  /** p'nin kalıcı kaydına ekle (bot ya da isim yazmamış oyuncuysa hiçbir şey yapmaz) */
  stat(p, delta, now = Date.now()) {
    if (p.statName && this.stats) this.stats.add(p.statName, delta, now);
  }

  /** İkisi de gerçek ve farklı nick'li mi (kendi nick'iyle ikinci sekme açıp kendini öldürmek sayılmaz) */
  countsFor(a, b) {
    return !a.isBot && !b.isBot && !(a.statName && b.statName && nickKey(a.statName) === nickKey(b.statName));
  }

  killStats(attacker, victim, { head, weapon, self, teamKill, assists, now }) {
    // Ölüm: rakip gerçek oyuncu ya da kendisi / çevre → deaths, bot öldürdüyse botDeaths
    this.stat(victim, !self && attacker.isBot ? { botDeaths: 1 } : { deaths: 1 }, now);
    victim.humanStreak = 0;
    for (const ap of assists) if (this.countsFor(ap, victim)) this.stat(ap, { assists: 1, xp: XP.ASSIST }, now);
    if (self || teamKill) return;
    if (victim.isBot) {
      const xp = Math.max(0, Math.min(XP.BOT_KILL, XP.BOT_MATCH_CAP - attacker.botXp));
      attacker.botXp += xp;
      return this.stat(attacker, { botKills: 1, xp }, now);
    }
    if (!this.countsFor(attacker, victim)) return;
    if (attacker.alive) attacker.humanStreak++;
    const w = weapon.startsWith('arrow_') ? 'bow' : weapon;
    const kind = Object.hasOwn(WEAPONS, w) ? WEAPONS[w].kind : null;
    const far = kind === 'gun' || kind === 'bow' ? Math.hypot(attacker.pos[0] - victim.pos[0], attacker.pos[1] - victim.pos[1], attacker.pos[2] - victim.pos[2]) : 0;
    this.stat(attacker, {
      kills: 1, headshots: head ? 1 : 0, meleeKills: kind === 'melee' ? 1 : 0, longestKill: r2(far), bestStreak: attacker.humanStreak,
      xp: XP.KILL + (head ? XP.HEADSHOT : 0), weapon: w,
    }, now);
  }

  /** Oynama süresini (sn) kayda geçir; maçta değilse bir şey yapmaz */
  settlePlayTime(p, now) {
    const from = Math.max(p.joinedAt, this.countdownEnd);
    if (this.inMatch && p.joinedAt && now > from) this.stat(p, { playTime: (now - from) / 1000 }, now);
    p.joinedAt = now;
  }

  /** Maç sonu: maç / galibiyet / yenilgi. Karşıda gerçek oyuncu yoksa (bot maçı) sadece maç sayısı artar. */
  matchStats(winner, winnerId, now) {
    for (const p of this.players.values()) {
      if (p.isBot) continue;
      const played = now - Math.max(p.joinedAt, this.countdownEnd);
      this.settlePlayTime(p, now);
      const d = { score: Math.max(0, p.score) };
      if (played >= Math.min(30000, this.timeLimit / 2) || p.kills + p.deaths + p.assists > 0) {
        d.matches = 1;
        const real = [...this.players.values()].some((o) => isEnemy(o, p) && this.countsFor(o, p));
        if (real) {
          const won = winner === 'ffa' ? winnerId === p.id : winner === p.team;
          d.xp = XP.MATCH + (won ? XP.WIN : 0);
          if (won) d.wins = 1;
          else if (winner !== 'draw') d.losses = 1;
        }
      }
      this.stat(p, d, now);
    }
  }

  /** Puan sınırına ulaşıldı mı (Takım Savaşı: takım puanı, Herkes Tek: oyuncu puanı) */
  checkScoreLimit() {
    if (this.ctf || this.state === 'ended') return;
    if (this.gun) {
      if (this.gunWinner) this.endMatch();
      return;
    }
    const limit = this.scoreLimit;
    if (this.ffa) {
      for (const p of this.players.values()) if (p.score >= limit) return this.endMatch();
      return;
    }
    if (this.scores.red >= limit || this.scores.blue >= limit) this.endMatch();
  }

  // ---------------- Sahte Kopya ----------------

  /** Bombanın düştüğü yerin altındaki zemine atanın kopyasını dik */
  placeDecoy(g, now) {
    const owner = g.by;
    if (this.state !== 'playing' || !this.players.has(owner.id)) return;
    const [x, y, z] = g.sim.p;
    let ground = null;
    for (const b of this.solids) {
      if (x > b.min[0] - 0.1 && x < b.max[0] + 0.1 && z > b.min[2] - 0.1 && z < b.max[2] + 0.1 && b.max[1] <= y + 0.3 && (ground === null || b.max[1] > ground)) ground = b.max[1];
    }
    if (ground === null) return;
    const mine = [...this.decoys.values()].filter((d) => d.owner === owner);
    while (mine.length >= WEAPONS.decoy.MAX_ACTIVE) this.removeDecoy(mine.shift());
    const d = {
      id: g.g, owner, team: owner.team, pos: [r2(x), r2(ground), r2(z)], yaw: owner.yaw, weapon: owner.loadout.primary,
      hp: WEAPONS.decoy.HP, until: now + WEAPONS.decoy.DURATION, isDecoy: true, alive: true, crouching: false,
    };
    this.decoys.set(d.id, d);
    this.emit(MSG.DECOY, this.decoyInfo(d, now));
  }

  decoyInfo(d, now) {
    return { id: d.id, o: d.owner.id, n: d.owner.name, c: d.owner.char, look: d.owner.look, tm: d.team, p: d.pos, yaw: d.yaw, w: d.weapon, rem: d.until - now };
  }

  /** p'nin vurabileceği kopyalar (isabet hedefi olarak) */
  decoyTargets(p) {
    return [...this.decoys.values()].filter((d) => d.owner !== p && this.canHurt(p, d)).map((d) => ({ player: d, pos: d.pos, crouch: false }));
  }

  hitDecoy(d, attacker, dmg) {
    d.hp -= dmg;
    if (d.hp <= 0) this.removeDecoy(d, attacker);
  }

  removeDecoy(d, by = null) {
    if (this.decoys.delete(d.id)) this.emit(MSG.DECOY_END, { id: d.id, by: by?.id ?? null });
  }

  // ---------------- Silah Yarışı ----------------

  gunSetFor(level) {
    const w = GUN_LADDER[Math.min(level, GUN_LADDER.length - 1)];
    return w === 'knife' ? ['knife'] : [w, 'knife'];
  }

  loadoutFor(p) {
    if (p.arsenal) return { ...p.loadout, only: p.arsenal };
    return p.gunSet ? { ...p.loadout, only: p.gunSet } : p.loadout;
  }

  /** Sıradaki silahla (ya da bıçakla) öldüren bir basamak çıkar; bıçaklanan bir basamak iner */
  gunKill(attacker, victim, weapon) {
    const last = GUN_LADDER.length - 1;
    // Önceki silahtan geç gelen isabet (roket vb.) basamak atlatmaz
    if (weapon !== 'knife' && weapon !== GUN_LADDER[attacker.level]) return;
    if (attacker.level >= last) {
      if (weapon === 'knife') this.gunWinner = attacker;
      return;
    }
    if (weapon === 'knife') victim.level = Math.max(0, victim.level - 1);
    attacker.level++;
    if (!attacker.alive) return; // yeniden doğunca yeni silah
    attacker.gunSet = this.gunSetFor(attacker.level);
    attacker.resetLoadout();
    if (attacker.isBot) for (const k of Object.keys(attacker.reserve)) if (k !== 'knife') attacker.reserve[k] = 999;
    attacker.socket.emit(MSG.GUN, { loadout: this.loadoutFor(attacker), ammo: attacker.ammo, reserve: attacker.reserve, nades: attacker.nades, level: attacker.level });
  }

  // ---------------- Herkes Tek: öldürme ödülü ----------------

  /** +25 can (en fazla MAX_HP) ve öldürdüğü silaha +1 şarjör (bıçak/bombaysa ana silaha) */
  killReward(p, weapon) {
    if (!p.alive) return;
    p.hp = Math.min(PLAYER.MAX_HP, p.hp + FFA.KILL_HP);
    if (p.arsenal) return p.socket.emit(MSG.REWARD, { hp: p.hp, kill: 1, arrows: 1 }); // oklar ayrıca (ARROWS)
    const w = WEAPONS[weapon]?.kind === 'gun' && p.owns(weapon) ? weapon : p.loadout.primary;
    const mag = WEAPONS[w].MAG_SIZE;
    p.reserve[w] = Math.min(mag * FFA.MAX_MAGS, (p.reserve[w] ?? 0) + mag * FFA.KILL_MAGS);
    p.socket.emit(MSG.REWARD, { hp: p.hp, reserve: p.reserve, w, kill: 1 });
  }

  /** Herkes Tek'te şarjör hiç tamamen bitmez: şarjör ve yedek boşalınca bir şarjör yedek verilir */
  ammoFloor(p, w) {
    if (!this.ffa || p.ammo[w] > 0 || p.reserve[w] > 0) return;
    p.reserve[w] = WEAPONS[w].MAG_SIZE;
    p.socket.emit(MSG.REWARD, { reserve: p.reserve, w });
  }

  // ---------------- Mermi kutuları ----------------

  /** Havada ölenin bıraktığı şey (kutu, bayrak) altındaki zemine düşer; altı boşluksa olduğu yerde kalır */
  onGround([x, y, z]) {
    const g = groundBelow(this.solids, x, y, z);
    return [x, Number.isFinite(g) ? g : y, z];
  }

  dropAmmo(victim, now) {
    if (this.gun || this.map.arsenal) return;
    if (this.map.train && onTrain(this.map.train, victim.pos, now)) return; // trende kutu havada kalırdı
    if (this.onPlatform(victim.pos, now)) return; // asansör / araba / drone üstünde de
    if (victim.pos[1] < this.map.bounds.minY + 1) return;
    const d = { id: this.nextDropId++, p: this.onGround(victim.pos).map(r2), until: now + DROP.LIFETIME };
    this.drops.set(d.id, d);
    this.emit(MSG.DROP, { id: d.id, p: d.p });
  }

  /** Kutunun üstünden geçen, yedek mermisi eksik olan oyuncu alır */
  updateDrops(now) {
    for (const d of this.drops.values()) {
      if (now > d.until) {
        this.drops.delete(d.id);
        this.emit(MSG.PICKUP, { id: d.id, by: null });
        continue;
      }
      for (const p of this.players.values()) {
        if (!p.alive || Math.hypot(p.pos[0] - d.p[0], p.pos[2] - d.p[2]) > DROP.RADIUS || Math.abs(p.pos[1] - d.p[1]) > 1.8) continue;
        if (d.k === 'duck') {
          this.drops.delete(d.id);
          this.emit(MSG.PICKUP, { id: d.id, by: p.id, k: 'duck' });
          this.duck.take(p, now);
          break;
        }
        if (d.k === 'hp') {
          // Otomattan düşen can kutusu: canı eksik olan alır
          if (p.hp >= PLAYER.MAX_HP) continue;
          p.hp = Math.min(PLAYER.MAX_HP, p.hp + VEND.HEAL);
          this.drops.delete(d.id);
          this.emit(MSG.PICKUP, { id: d.id, by: p.id });
          p.socket.emit(MSG.PICKUP, { id: d.id, by: p.id, hp: p.hp });
          break;
        }
        const guns = [p.loadout.primary, p.loadout.pistol];
        if (!guns.some((g) => p.reserve[g] < WEAPONS[g].RESERVE)) continue; // mermisi zaten tam
        for (const g of guns) p.reserve[g] = Math.max(p.reserve[g] ?? 0, Math.min(WEAPONS[g].RESERVE, (p.reserve[g] ?? 0) + WEAPONS[g].MAG_SIZE * DROP.MAGS)); // öldürerek biriken fazlası silinmez
        this.drops.delete(d.id);
        this.emit(MSG.PICKUP, { id: d.id, by: p.id });
        p.socket.emit(MSG.PICKUP, { id: d.id, by: p.id, reserve: p.reserve });
        break;
      }
    }
  }

  // ---------------- Takıma işaret ----------------

  onMark(id, d) {
    const p = this.players.get(id);
    if (!p || !p.alive || !this.inMatch || this.ffa || !d || !isVec(d.p)) return;
    const now = Date.now();
    if (now - (p.lastMark ?? 0) < MARK.COOLDOWN * 0.8) return;
    const eye = [p.pos[0], p.pos[1] + p.eyeHeight, p.pos[2]];
    if (Math.hypot(d.p[0] - eye[0], d.p[1] - eye[1], d.p[2] - eye[2]) > MARK.RANGE + 5) return;
    p.lastMark = now;
    const msg = { id: p.id, p: d.p.map(r2), e: d.e ? 1 : 0 };
    for (const o of this.players.values()) if (o.team === p.team) o.socket.emit(MSG.MARKED, msg);
  }

  // ---------------- Bayrak kapmaca (CTF) ----------------

  resetFlags() {
    if (!this.ctf) {
      this.flags = null;
      return;
    }
    const bases = flagBases(this.mapId);
    this.flags = {};
    for (const t of TEAMS) this.flags[t] = { state: FLAG_STATE.BASE, pos: [...bases[t]], carrier: null, droppedAt: 0 };
  }

  flagEvent(team, ev, by) {
    this.emit(MSG.FLAG, { team, ev, by: by?.id ?? null, s: this.scores });
  }

  returnFlag(team, by = null) {
    const f = this.flags[team];
    f.state = FLAG_STATE.BASE;
    f.pos = [...flagBases(this.mapId)[team]];
    f.carrier = null;
    this.flagEvent(team, 'return', by);
  }

  /** Taşıyıcı öldü / çıktı: bayrak olduğu yere düşer */
  dropFlagOf(p, now) {
    if (!this.flags) return;
    for (const t of TEAMS) {
      const f = this.flags[t];
      if (f.state !== FLAG_STATE.CARRIED || f.carrier !== p) continue;
      f.carrier = null;
      if (p.pos[1] < this.map.bounds.minY + 1) {
        this.returnFlag(t);
        continue;
      }
      f.state = FLAG_STATE.DROPPED;
      f.pos = this.onGround(p.pos);
      f.droppedAt = now;
      this.flagEvent(t, 'drop', p);
    }
  }

  updateFlags(now) {
    if (!this.flags || this.state !== 'playing') return;
    const bases = flagBases(this.mapId);
    for (const t of TEAMS) {
      const f = this.flags[t];
      if (f.state === FLAG_STATE.CARRIED) {
        const c = f.carrier;
        if (!c || !c.alive || !this.players.has(c.id)) {
          this.dropFlagOf(c, now);
          continue;
        }
        f.pos = [c.pos[0], c.pos[1], c.pos[2]];
        // Sayı: taşıyıcı kendi üssünde ve kendi bayrağı yerinde
        const home = bases[c.team];
        const own = this.flags[c.team];
        if (own.state === FLAG_STATE.BASE && Math.hypot(c.pos[0] - home[0], c.pos[2] - home[2]) < CTF.CAPTURE_RADIUS
          && Math.abs(c.pos[1] - home[1]) < 2.5) {
          this.scores[c.team]++;
          c.caps = (c.caps ?? 0) + 1;
          const real = [...this.players.values()].some((o) => isEnemy(o, c) && this.countsFor(o, c));
          this.stat(c, { captures: 1, xp: real ? XP.CAPTURE : 0 }, now);
          f.state = FLAG_STATE.BASE;
          f.pos = [...bases[t]];
          f.carrier = null;
          this.flagEvent(t, 'capture', c);
          if (this.scores[c.team] >= this.limits.flags) return this.endMatch();
        }
        continue;
      }
      if (f.state === FLAG_STATE.DROPPED && now - f.droppedAt > CTF.RETURN_TIME) {
        this.returnFlag(t);
        continue;
      }
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        if (Math.hypot(p.pos[0] - f.pos[0], p.pos[2] - f.pos[2]) > CTF.PICKUP_RADIUS || Math.abs(p.pos[1] - f.pos[1]) > 2) continue;
        if (p.team !== t) {
          // Rakip bayrağını kaptı (koruması biter)
          if (Object.values(this.flags).some((o) => o.carrier === p)) continue;
          f.state = FLAG_STATE.CARRIED;
          f.carrier = p;
          p.protectedUntil = 0;
          this.flagEvent(t, 'take', p);
          break;
        }
        if (f.state === FLAG_STATE.DROPPED) {
          // Kendi bayrağına dokundu: üssüne geri gönder
          this.returnFlag(t, p);
          break;
        }
      }
    }
  }

  flagSnapshot() {
    return TEAMS.map((t) => {
      const f = this.flags[t];
      return [f.state, f.carrier?.id ?? '', r2(f.pos[0]), r2(f.pos[1]), r2(f.pos[2])];
    });
  }

  // ---------------- Döngü ----------------

  tick() {
    this.now = Date.now();
    try {
      this.step(this.now);
    } catch (err) {
      // Bir adımdaki hata bütün sunucuyu (diğer odaları) düşürmesin
      console.error(`[room ${this.code}] adım hatası:`, err);
    } finally {
      this.now = undefined;
    }
  }

  step(now) {

    if (now - this.lastPing > 2000) {
      this.lastPing = now;
      for (const p of this.players.values()) {
        const sent = Date.now();
        p.socket.timeout(2000).emit(MSG.SPING, (err) => {
          if (!err) p.rtt = Math.min(500, Date.now() - sent);
        });
      }
    }

    if (this.vote && now >= this.vote.until) this.checkVote(now);
    if (!this.inMatch) return;
    if (this.state === 'countdown' && now >= this.countdownEnd) this.state = 'playing';

    for (const p of this.players.values()) {
      if (p.reloadUntil && now >= p.reloadUntil) {
        p.reloadUntil = 0;
        const w = WEAPONS[p.weapon];
        if (w.kind === 'gun') {
          // Yedekten şarjöre aktar
          const take = Math.max(0, Math.min(w.MAG_SIZE - p.ammo[w.id], p.reserve[w.id] ?? 0));
          p.ammo[w.id] += take;
          p.reserve[w.id] = (p.reserve[w.id] ?? 0) - take;
          p.socket.emit(MSG.AMMO, { w: w.id, ammo: p.ammo[w.id], res: p.reserve[w.id] });
        }
      }
      if (!p.alive && this.state === 'playing' && (p.respawnAt === 0 || now >= p.respawnAt)) this.spawn(p);
    }
    const train = this.map.train;
    const prevTick = this.lastTick ?? now;
    this.lastTick = now;
    for (const p of this.players.values()) {
      if (!p.bot || !p.alive) continue;
      // Trendeki (ya da trenin çarptığı) bot trenle birlikte kayar
      if (train) p.pos[0] += trainCarry(train, p.pos, prevTick, now);
      p.bot.update(now, 1 / SERVER_TICK_RATE);
    }
    for (const d of [...this.decoys.values()]) if (now >= d.until) this.removeDecoy(d);
    if (this.state === 'playing') {
      this.updateDrops(now);
      this.duck.tick(now);
    }
    if (this.gx) this.gx.tick(now, prevTick);
    if (this.state === 'ended') return; // düzenek maçı bitirmiş olabilir
    if (this.state === 'playing' && this.map.water) this.updateWater(now);

    this.updateGrenades(now);
    if (this.state === 'playing') this.streaks.tick(now);
    if (this.state === 'ended') return;
    if (this.state === 'playing') this.updateDots(now);
    this.updateRegen(now, now - prevTick);
    if (this.state !== 'ended') this.updateClouds(now);
    if (this.state !== 'ended') this.updateFlags(now);
    if (this.state === 'ended') return; // bomba maçı bitirmiş olabilir
    if (this.state === 'playing' && now >= this.matchEnd) return this.endMatch();

    this.emit(MSG.SNAPSHOT, {
      t: now,
      st: this.state,
      tl: Math.min(this.timeLimit, Math.max(0, this.matchEnd - now)),
      cd: Math.max(0, this.countdownEnd - now),
      s: [this.scores.red, this.scores.blue],
      f: this.flags ? this.flagSnapshot() : undefined,
      p: [...this.players.values()].map((p) => [
        p.id, r2(p.pos[0]), r2(p.pos[1]), r2(p.pos[2]), r3(p.yaw), r3(p.pitch),
        p.hp, p.alive ? 1 : 0, p.flags | (p.alive && now < p.protectedUntil ? FLAG.PROTECTED : 0) | (p.alive && p.frozen ? FLAG.FROZEN : 0) | (p.alive && p.burning ? FLAG.BURNING : 0) | (p.alive && p.poisoned ? FLAG.POISONED : 0), p.rtt, p.kills, p.deaths, WEAPON_ORDER.indexOf(p.weapon), p.assists, p.revenges, p.level,
      ]),
    });
  }

  /** Maç sonu ödülleri: [{key, title, desc, id, name, value}] */
  awards() {
    const list = [...this.players.values()];
    const best = (key, tie = (a, b) => a.deaths - b.deaths) => {
      const c = list.filter((p) => p[key] > 0).sort((a, b) => b[key] - a[key] || tie(a, b))[0];
      return c ? { id: c.id, name: c.name, value: c[key] } : null;
    };
    const out = [];
    const add = (key, title, desc, w) => w && out.push({ key, title, desc, ...w });
    add('score', 'MAÇIN YILDIZI', 'En yüksek puan', best('score'));
    add('kills', 'TERMİNATÖR', 'En çok öldüren', best('kills'));
    add('assists', 'TAKIM OYUNCUSU', 'En çok asist', best('assists'));
    add('hs', 'KESKİN NİŞANCI', 'En çok kafadan vuruş', best('hs'));
    add('revenges', 'İNTİKAMCI', 'En çok intikam alan', best('revenges'));
    if (this.ctf) add('caps', 'BAYRAK USTASI', 'En çok bayrak getiren', best('caps'));
    add('deaths', 'KURŞUN MIKNATISI', 'En çok ölen · mermiler onu çok seviyor', best('deaths', (a, b) => a.kills - b.kills));
    return out;
  }

  endMatch() {
    if (this.state === 'ended') return;
    const now = Date.now();
    if (this.vote) {
      this.vote = null;
      this.emit(MSG.VOTE_STATE, { active: false, result: 'rejected' });
    }
    this.grenades.length = 0;
    this.clouds.length = 0;
    this.smokes.length = 0;
    this.decoys.clear();
    const { red, blue } = this.scores;
    let winner = red > blue ? 'red' : blue > red ? 'blue' : 'draw';
    let winnerId = null;
    if (this.gun) {
      // Silah Yarışı: bitiren, süre dolduysa en yüksek basamaktaki kazanır
      const top = [...this.players.values()].sort((a, b) => b.level - a.level || b.kills - a.kills);
      const tie = top[1] && top[1].level === top[0].level && top[1].kills === top[0].kills;
      const win = this.gunWinner ?? (top[0]?.level > 0 && !tie ? top[0] : null);
      winner = win ? 'ffa' : 'draw';
      winnerId = win?.id ?? null;
    } else if (this.ffa) {
      // Herkes Tek: en yüksek puan kazanır (eşitlikte çok öldüren)
      const top = [...this.players.values()].sort((a, b) => b.score - a.score || b.kills - a.kills);
      winner = top[0] && top[0].kills > 0 && !(top[1] && top[1].score === top[0].score && top[1].kills === top[0].kills) ? 'ffa' : 'draw';
      winnerId = winner === 'ffa' ? top[0].id : null;
    }
    this.matchStats(winner, winnerId, now); // durum 'ended' olmadan önce: oynama süresi maçtayken yazılır
    this.state = 'ended';
    console.log(`[room ${this.code}] maç bitti: ${winner} (${red}-${blue})`);
    this.drops.clear();
    this.emit(MSG.MATCH_END, {
      winner, winnerId, mode: this.mode, scores: this.scores, players: [...this.players.values()].map((p) => p.info()), awards: this.awards(),
    });
    for (const p of this.players.values()) {
      p.alive = false;
      p.ready = p.isBot; // botlar hep hazır
    }
    this.broadcastRoom();
    this.endTimer = setTimeout(() => {
      this.state = 'lobby';
      this.broadcastRoom();
    }, MATCH.END_SCREEN);
  }
}
