import {
  PLAYER,
  WEAPONS,
  FLAG,
  FLAG_STATE,
  TEAMS,
  isEnemy,
  ARROW,
  COLLIDE,
} from "@comic-strike/shared/constants.js";
import { stepGrenade, throwVelocity, bowSpeed, bowPower } from "@comic-strike/shared/grenade.js";
import { castShot } from "./HitScan.js";
import { nearSolids } from "./Solids.js";
import { contact, yieldSpeed } from "@comic-strike/shared/collision.js";
import { onTrain, trainX } from "@comic-strike/shared/train.js";

// Sunucu tarafında çalışan pratik botları.
// Sunucuda oyuncu fiziği yok; botlar için harita kutularıyla basit bir çarpışmalı hareket burada yapılır:
// gövde kutulara girmez, 0.45 m'ye kadar basamağa çıkar, boşluğa düşer.

const R = PLAYER.RADIUS;
const BODY = PLAYER.HEIGHT;
const STEP = 0.45;
const NAMES = [
  "Bot Bıçkın",
  "Bot Sakar",
  "Bot Uykucu",
  "Bot Kuzen",
  "Bot Fırtına",
  "Bot Pinpon",
  "Bot Turşu",
  "Bot Şaşkın",
];

/** Bot için sahte socket: Room kodu oyuncu socket'i gibi kullanabilsin diye */
export class BotSocket {
  constructor(io, id) {
    this.io = io;
    this.id = id;
    this.data = {};
    this.isBot = true;
  }

  emit() {}

  join() {}

  leave() {}

  /** Botun ateşi vb. odadaki herkese gitsin */
  to(room) {
    return this.io.to(room);
  }

  timeout() {
    return { emit: (_ev, cb) => typeof cb === "function" && cb(null) };
  }
}

export function botName(i) {
  return NAMES[i % NAMES.length];
}

const scratch = []; // nearSolids için geçici dizi (sonuç saklanmaz)

/** Ayak noktası (x,y,z) ile gövde kutuları çakışıyor mu (basamak yüksekliğinin üstü) */
export function hitsBody(solids, x, y, z) {
  const y0 = y + STEP;
  const y1 = y + BODY;
  for (const b of nearSolids(solids, x, z, scratch)) {
    if (
      x + R > b.min[0] &&
      x - R < b.max[0] &&
      z + R > b.min[2] &&
      z - R < b.max[2] &&
      y1 > b.min[1] &&
      y0 < b.max[1]
    )
      return true;
  }
  return false;
}

/** Ayağın altındaki en yüksek zemin (y+STEP'ten alçak kutuların tepesi) */
export function groundBelow(solids, x, y, z) {
  let g = -Infinity;
  const lim = y + STEP;
  for (const b of nearSolids(solids, x, z, scratch)) {
    if (
      x + R * 0.7 > b.min[0] &&
      x - R * 0.7 < b.max[0] &&
      z + R * 0.7 > b.min[2] &&
      z - R * 0.7 < b.max[2] &&
      b.max[1] <= lim + 1e-3 &&
      b.max[1] > g
    )
      g = b.max[1];
  }
  return g;
}

// ---------------- Yol bulma (A*) ----------------
// Her harita için 1 m'lik ızgara: zemin katında bir oyuncunun durabileceği hücreler.
// Havuz gibi çukurlar (zemin < -0.5) yürünmez sayılır, botlar içine düşüp takılmasın.
const CELL = 1;
const grids = new Map();

function hitsBodyR(solids, x, y, z, r) {
  const y0 = y + STEP;
  const y1 = y + BODY;
  for (const b of nearSolids(solids, x, z, scratch)) {
    if (
      x + r > b.min[0] &&
      x - r < b.max[0] &&
      z + r > b.min[2] &&
      z - r < b.max[2] &&
      y1 > b.min[1] &&
      y0 < b.max[1]
    )
      return true;
  }
  return false;
}

export function gridFor(mapId, map, solids) {
  if (grids.has(mapId)) return grids.get(mapId);
  const B = map.bounds;
  const nx = Math.ceil((B.x * 2) / CELL);
  const nz = Math.ceil((B.z * 2) / CELL);
  const ok = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = -B.x + (i + 0.5) * CELL;
      const z = -B.z + (j + 0.5) * CELL;
      const gy = groundBelow(solids, x, 0, z);
      ok[j * nx + i] =
        gy > -0.3 && !hitsBodyR(solids, x, gy, z, R + 0.1) ? 1 : 0; // çukur/tünel girişi yürünmez
    }
  }
  const g = { nx, nz, ok, B };
  grids.set(mapId, g);
  return g;
}

const cellOf = (g, x, z) => [
  Math.max(0, Math.min(g.nx - 1, Math.floor((x + g.B.x) / CELL))),
  Math.max(0, Math.min(g.nz - 1, Math.floor((z + g.B.z) / CELL))),
];
const centerOf = (g, i, j) => [
  -g.B.x + (i + 0.5) * CELL,
  -g.B.z + (j + 0.5) * CELL,
];

/** En yakın yürünebilir hücre */
function nearestOk(g, i, j) {
  if (g.ok[j * g.nx + i]) return [i, j];
  for (let r = 1; r < 8; r++) {
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const a = i + di;
        const b = j + dj;
        if (a >= 0 && b >= 0 && a < g.nx && b < g.nz && g.ok[b * g.nx + a])
          return [a, b];
      }
    }
  }
  return null;
}

/**
 * Yolun başlayacağı hücre. Bot bir engelin dibindeyse kendi hücresi yürünmez sayılabilir; en yakın hücre de engelin
 * öbür yanında kalabilir (oraya düz yürünemez, bot saniyelerce engele sürtünür). Düz yürünebilen en yakın hücre seçilir.
 */
function startCell(g, from, solids) {
  const [ci, cj] = cellOf(g, from[0], from[2]);
  if (g.ok[cj * g.nx + ci]) return [ci, cj];
  const list = [];
  for (let j = Math.max(0, cj - 3); j <= Math.min(g.nz - 1, cj + 3); j++) {
    for (let i = Math.max(0, ci - 3); i <= Math.min(g.nx - 1, ci + 3); i++) {
      if (!g.ok[j * g.nx + i]) continue;
      const [x, z] = centerOf(g, i, j);
      list.push([Math.hypot(x - from[0], z - from[2]), i, j, x, z]);
    }
  }
  list.sort((a, b) => a[0] - b[0]);
  for (const [d, i, j, x, z] of list) {
    const n = Math.ceil(d / 0.25);
    let free = true;
    for (let k = 1; k <= n && free; k++) free = !hitsBody(solids, from[0] + ((x - from[0]) * k) / n, from[1], from[2] + ((z - from[2]) * k) / n);
    if (free) return [i, j];
  }
  return nearestOk(g, ci, cj);
}

/** Vagonun içindeki botun çıkış noktası: önce kapı hizası, sonra hedefin tarafındaki kapının dışı (değilse null) */
function trainExit(train, pos, dest, now) {
  if (!train || !onTrain(train, pos, now)) return null;
  const x = trainX(train, now);
  if (Math.abs(pos[0] - x) > 3.4 || Math.abs(pos[2] - train.z) > 1.2) return null; // dışında, ucuna yaslanmış
  const out = Math.abs(pos[0] - x) < 0.35;
  return [x, 0, train.z + (out ? (dest[2] < train.z ? -2.6 : 2.6) : 0)];
}

/** İki nokta arasındaki düz çizgi tamamen yürünebilir hücrelerden mi geçiyor */
export function lineOk(g, ax, az, bx, bz) {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.01) return true;
  const n = Math.ceil(len / 0.3);
  // gövde genişliği kadar iki yandan da kontrol et
  const px = (-(bz - az) / len) * 0.45;
  const pz = ((bx - ax) / len) * 0.45;
  for (let k = 1; k <= n; k++) {
    const x = ax + ((bx - ax) * k) / n;
    const z = az + ((bz - az) * k) / n;
    for (const o of [0, 1, -1]) {
      const [i, j] = cellOf(g, x + px * o, z + pz * o);
      if (!g.ok[j * g.nx + i]) return false;
    }
  }
  return true;
}

/** A*: hücre merkezlerinden oluşan yol ([x,z] listesi) ya da null */
export function findPath(g, from, to, solids) {
  const own = cellOf(g, from[0], from[2]);
  const s = startCell(g, from, solids);
  const t = nearestOk(g, ...cellOf(g, to[0], to[2]));
  if (!s || !t) return null;
  const N = g.nx * g.nz;
  const start = s[1] * g.nx + s[0];
  const goal = t[1] * g.nx + t[0];
  // Çalışma dizileri harita başına bir kez ayrılır (her aramada yeniden ayırmak çöp üretiyordu)
  const W = (g.work ??= { gScore: new Float32Array(N), came: new Int32Array(N), closed: new Uint8Array(N), hf: [], hi: [] });
  const { gScore, came, closed, hf, hi } = W; // hf / hi: yığındaki [f, hücre] çiftleri
  gScore.fill(Infinity);
  came.fill(-1);
  closed.fill(0);
  hf.length = 0;
  hi.length = 0;
  const swap = (a, b) => {
    const f = hf[a];
    hf[a] = hf[b];
    hf[b] = f;
    const i = hi[a];
    hi[a] = hi[b];
    hi[b] = i;
  };
  const push = (f, idx) => {
    hf.push(f);
    hi.push(idx);
    let k = hf.length - 1;
    while (k > 0) {
      const par = (k - 1) >> 1;
      if (hf[par] <= hf[k]) break;
      swap(par, k);
      k = par;
    }
  };
  const pop = () => {
    const top = hi[0];
    const lf = hf.pop();
    const li = hi.pop();
    const n = hf.length;
    if (n) {
      hf[0] = lf;
      hi[0] = li;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < n && hf[l] < hf[m]) m = l;
        if (r < n && hf[r] < hf[m]) m = r;
        if (m === k) break;
        swap(m, k);
        k = m;
      }
    }
    return top;
  };
  const h = (idx) =>
    Math.hypot((idx % g.nx) - t[0], Math.floor(idx / g.nx) - t[1]);
  gScore[start] = 0;
  push(h(start), start);
  let iter = 0;
  while (hf.length && iter++ < 20000) {
    const cur = pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const ci = cur % g.nx;
    const cj = Math.floor(cur / g.nx);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = ci + di;
        const b = cj + dj;
        if (a < 0 || b < 0 || a >= g.nx || b >= g.nz) continue;
        const n = b * g.nx + a;
        if (!g.ok[n] || closed[n]) continue;
        if (di && dj && (!g.ok[cj * g.nx + a] || !g.ok[b * g.nx + ci]))
          continue; // köşe kesme yok
        const ng = gScore[cur] + (di && dj ? 1.414 : 1);
        if (ng < gScore[n]) {
          gScore[n] = ng;
          came[n] = cur;
          push(ng + h(n), n);
        }
      }
    }
  }
  if (came[goal] === -1 && goal !== start) return null;
  const path = [];
  for (let c = goal; c !== -1 && c !== start; c = came[c])
    path.push(centerOf(g, c % g.nx, Math.floor(c / g.nx)));
  if (s[0] !== own[0] || s[1] !== own[1]) path.push(centerOf(g, s[0], s[1])); // önce yürünebilir hücreye çık
  path.reverse();
  return path;
}

// Bot zorluğu: daha yavaş tepki, daha dağınık nişan, daha az kafa vuruşu ve seri atış arası nefes payı
const BOT = {
  REACTION: 650, // hedefi gördükten sonra ateşe başlamadan önce bekleme (ms)
  SKILL_MIN: 0.45, // nişan becerisi aralığı (0..1)
  SKILL_RANGE: 0.3,
  AIM_ERR: 0.038, // temel nişan sapması
  AIM_ERR_MOVING: 0.024, // hareket ederken eklenen sapma
  HEAD_CHANCE: 0.08, // kafaya nişan alma olasılığı
  EXTRA_INTERVAL: 1.25, // otomatik silahlarda atış aralığı çarpanı
  BURST: 5, // en fazla bu kadar mermilik seri, sonra kısa ara
  BURST_PAUSE: [350, 650], // seri arası bekleme (ms)
  TRACK_LAG: 0.2, // hedefin hareketini takip ederken gecikme (s)
  NADE_PAUSE: [9000, 18000], // iki bomba atışı arası (ms)
  NADE_RANGE: [7, 22], // bu uzaklıktaki rakibe bomba atar (m)
};

/** Silaha göre botun durmak istediği uzaklık */
const preferredRange = (w) => (w.kind === "melee" ? 1.2 : w.SPRAY ? 4.5 : w.PELLETS ? 6 : w.kind === "bow" ? 22 : 12);

/**
 * Yay: hedefe düşen eğik atışın yönü ve germe oranı. Önce hedefe rahat yetecek gücü seçer, sonra alçak
 * yörüngenin açısını hesaplar (eğik atış formülü). min: en az bu kadar gerer. { d, c } ya da menzil dışıysa null döner.
 */
function aimArrow(from, target, map, min = 0) {
  const dx = target[0] - from[0];
  const dz = target[2] - from[2];
  const H = target[1] - from[1];
  const D = Math.hypot(dx, dz) || 0.01;
  const g = ARROW.GRAVITY;
  const vmax = bowSpeed(map);
  // Yetmesi için gereken en düşük hız (v² = g(H + √(H²+D²))); biraz fazlası seçilir ki yörünge basık olsun
  const need = Math.sqrt(g * (H + Math.hypot(H, D)));
  let c = min;
  for (; c < 1; c += 0.05) if (vmax * bowPower(c) >= need * 1.25) break;
  c = Math.min(1, c);
  const v = vmax * bowPower(c);
  const v2 = v * v;
  const disc = v2 * v2 - g * (g * D * D + 2 * H * v2);
  if (disc < 0) return null;
  const ang = Math.atan((v2 - Math.sqrt(disc)) / (g * D));
  const ch = Math.cos(ang);
  return { d: [(dx / D) * ch, Math.sin(ang), (dz / D) * ch], c };
}

/**
 * (from)'dan hedefe düşecek atışı birkaç açı ve güç deneyerek bulur.
 * { d, c, miss } döner (miss: tahmini ıska mesafesi).
 */
const nearTmp = [];
function aimThrow(from, target, w, solids) {
  const dx = target[0] - from[0];
  const dz = target[2] - from[2];
  const flat = Math.hypot(dx, dz) || 1;
  const steps = Math.floor((w.FUSE / 1000) * 60);
  let best = null;
  for (const pitch of [-0.15, 0.05, 0.25, 0.45]) {
    for (const c of [0.2, 0.45, 0.7, 1]) {
      const d = [(dx / flat) * Math.cos(pitch), Math.sin(pitch), (dz / flat) * Math.cos(pitch)];
      const g = { p: [...from], v: throwVelocity(d, c) };
      for (let i = 0; i < steps; i++) if (stepGrenade(g, nearSolids(solids, g.p[0], g.p[2], nearTmp)) && w.IMPACT) break;
      const miss = Math.hypot(g.p[0] - target[0], g.p[1] - target[1] - 0.5, g.p[2] - target[2]);
      if (!best || miss < best.miss) best = { d, c, miss };
    }
  }
  return best;
}

const NO_TARGETS = [];
const now = () => Date.now();
const angleTo = (dx, dz) => Math.atan2(-dx, -dz); // istemcideki yaw ile aynı (ileri = -Z)

/** Bir botun beyni. Room.tick içinde her sunucu adımında update çağrılır. */
export class BotBrain {
  constructor(player, room) {
    this.p = player;
    this.room = room;
    this.vy = 0;
    this.goal = null; // geçici hedef (takılınca)
    this.goalUntil = 0;
    this.stuckT = 0;
    this.progAt = 0; // ilerleme kontrolü
    this.progDist = Infinity;
    this.path = null; // A* yolu
    this.pathFor = null; // yolun hedefi
    this.repathAt = 0;
    this.seenAt = 0; // hedefi ilk gördüğü an (tepki süresi)
    this.target = null;
    this.strafe = Math.random() < 0.5 ? 1 : -1;
    this.strafeFlip = 0;
    this.skill = BOT.SKILL_MIN + Math.random() * BOT.SKILL_RANGE; // nişan becerisi
    this.burst = 0; // mevcut seride atılan mermi
    this.aimPos = null; // gecikmeli takip edilen hedef noktası
    this.aimVel = [0, 0]; // hedefin yumuşatılmış yatay hızı (oklar önüne atılır)
    this.roam = null; // gidecek yer kalmayınca dolaşılan nokta
    this.roamUntil = 0;
    this.role = Math.random() < 0.3 ? "defend" : "attack"; // CTF'de
  }

  onSpawn() {
    this.flight = null; // zıplama pedinden uçuş
    this.nextNade = Date.now() + 5000 + Math.random() * 8000;
    this.pitExit = null;
    this.climbing = null;
    this.vy = 0;
    this.goal = null;
    this.target = null;
    this.roam = null;
    this.stuckT = 0;
    this.path = null;
  }

  /** Çevrede min..max metre uzakta yürünebilir rastgele bir nokta (yoksa null) */
  roamSpot(min, max) {
    const p = this.p;
    const g = gridFor(this.room.mapId, this.room.map, this.room.solids);
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = min + Math.random() * (max - min);
      const [i, j] = cellOf(g, p.pos[0] + Math.cos(a) * r, p.pos[2] + Math.sin(a) * r);
      if (!g.ok[j * g.nx + i]) continue;
      const [x, z] = centerOf(g, i, j);
      if (Math.hypot(x - p.pos[0], z - p.pos[2]) > min * 0.6) return [x, 0, z];
    }
    return null;
  }

  /** Hedefe giden yoldaki sıradaki ara nokta */
  waypoint(now, dest) {
    const p = this.p;
    const moved =
      !this.pathFor ||
      Math.hypot(this.pathFor[0] - dest[0], this.pathFor[2] - dest[2]) > 2.5;
    if (!this.path || moved || now > this.repathAt) {
      const g = gridFor(this.room.mapId, this.room.map, this.room.solids);
      this.path = findPath(g, p.pos, dest, this.room.solids);
      this.pathFor = dest;
      this.repathAt = now + 1500 + Math.random() * 500;
    }
    const path = this.path;
    if (!path || !path.length) return dest;
    const g = gridFor(this.room.mapId, this.room.map, this.room.solids);
    // Yaklaşılan nokta, sonrakine düz yol açıksa (ya da tam üstündeyse) geçilmiş sayılır: dar aralıkta önce hizaya girilir
    while (path.length > 1) {
      const d = Math.hypot(path[0][0] - p.pos[0], path[0][1] - p.pos[2]);
      if (d > 0.9 || (d > 0.15 && !lineOk(g, p.pos[0], p.pos[2], path[1][0], path[1][1]))) break;
      path.shift();
    }
    // Yol düz ve yürünebilirse birkaç nokta ileriye kestirme (zigzag azalsın)
    let k = 0;
    for (let i = Math.min(path.length - 1, 5); i > 0; i--) {
      if (lineOk(g, p.pos[0], p.pos[2], path[i][0], path[i][1])) {
        k = i;
        break;
      }
    }
    return [path[k][0], 0, path[k][1]];
  }

  /** Harita + hareketli tren */
  get solids() {
    return this.room.solidsAt(this.room.now);
  }

  eye() {
    const p = this.p;
    return [p.pos[0], p.pos[1] + PLAYER.EYE, p.pos[2]];
  }

  /** Göz hizasından hedefe görüş var mı */
  canSee(o) {
    const e = this.eye();
    const t = [o.pos[0], o.pos[1] + 1.1, o.pos[2]];
    const d = [t[0] - e[0], t[1] - e[1], t[2] - e[2]];
    const len = Math.hypot(d[0], d[1], d[2]);
    if (len > 70 || len < 0.01) return false;
    // Sis bulutunun arkasını göremez (dibindekini görür)
    if (len > 2.5) {
      const now = this.room.now ?? Date.now();
      for (const s of this.room.smokes) {
        if (now > s.until) continue;
        const q = [s.p[0] - e[0], s.p[1] + 1 - e[1], s.p[2] - e[2]];
        const u = Math.max(0, Math.min(1, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (len * len)));
        if (Math.hypot(d[0] * u - q[0], d[1] * u - q[1], d[2] * u - q[2]) < WEAPONS.smoke.RADIUS * 0.8) return false;
      }
    }
    const hit = castShot(e, [d[0] / len, d[1] / len, d[2] / len], this.solids, NO_TARGETS, len);
    return hit.distance >= len - 0.3;
  }

  /** Nereye gitmeli? (mod ve bayrak durumuna göre) */
  destination() {
    const room = this.room;
    const p = this.p;
    // Havuza / tünele düştüyse bulunduğu seviyedeki en yakın merdivenden çık
    const exits = room.map.botExits;
    if (exits && p.pos[1] < -0.3) {
      // Çıkış, çukura düşüldüğü an bir kez seçilir ve yüzeye çıkana kadar değişmez
      let best = this.pitExit ?? exits[0];
      let bd = this.pitExit ? 0 : Infinity;
      for (const ex of this.pitExit ? [] : exits) {
        // zemini botun bulunduğu yerden yukarıda olan çukurda olamaz (ör. tünel merdivenindeyken havuz çıkışı)
        if (ex[2] !== undefined && ex[2] > p.pos[1] + 0.3) continue;
        // başka seviyedeki çıkışlar cezalandırılır
        const d =
          Math.hypot(ex[0][0] - p.pos[0], ex[0][1] - p.pos[2]) +
          (ex[2] !== undefined ? Math.abs(ex[2] - p.pos[1]) * 20 : 0);
        if (d < bd) {
          bd = d;
          best = ex;
        }
      }
      this.pitExit = best;
      // merdiven dibine yaklaşınca (1.2 m) yukarıdaki çıkış noktasına yönel
      const near =
        Math.hypot(best[0][0] - p.pos[0], best[0][1] - p.pos[2]) < 1.2;
      if (near) this.climbing = best;
      const q = this.climbing === best || near ? best[1] : best[0];
      return [q[0], 0, q[1]];
    }
    this.climbing = null;
    this.pitExit = null;
    if (room.flags) {
      const bases = room.flagBases;
      const enemy = TEAMS.find((t) => t !== p.team);
      const mine = room.flags[p.team];
      const theirs = room.flags[enemy];
      if (theirs.carrier === p) return bases[p.team]; // bayrak bende: eve
      if (mine.state === FLAG_STATE.CARRIED) return mine.pos; // bayrağımızı kaçıranı kovala
      if (mine.state === FLAG_STATE.DROPPED) return mine.pos; // düşen bayrağımızı geri al
      if (this.role === "defend") return bases[p.team];
      return theirs.pos;
    }
    const duck = room.duck?.near(p);
    if (duck) return duck;
    // Takım savaşı: en yakın canlı rakibe
    let best = null;
    let bd = Infinity;
    for (const o of room.players.values()) {
      if (!o.alive || !isEnemy(o, p)) continue;
      const d = Math.hypot(o.pos[0] - p.pos[0], o.pos[2] - p.pos[2]);
      if (d < bd) {
        bd = d;
        best = o.pos;
      }
    }
    if (best) {
      // Rakip yüksekteyse yakındaki zıplama pedine git
      if (best[1] - p.pos[1] > 2.5) {
        let pad = null;
        let pd = 30;
        for (const q of room.map.pads ?? []) {
          const d = Math.hypot(q.c[0] - p.pos[0], q.c[2] - p.pos[2]);
          if (Math.abs(q.c[1] - p.pos[1]) < 1 && d < pd) {
            pd = d;
            pad = q;
          }
        }
        if (pad) return [pad.c[0], 0, pad.c[2]];
      }
      return best;
    }
    const pts = room.spawnPoints(p);
    return pts[Math.floor(now() / 8000 + this.skill * 10) % pts.length];
  }

  /**
   * (x, z)'ye gidince başka bir canlı oyuncunun gövdesine girer mi? Zaten iç içeyse (aynı anda doğma)
   * sadece daha da yaklaşmak engellenir, uzaklaşmaya izin verilir.
   */
  bumpsPlayer(x, z) {
    const p = this.p;
    const D = R * 2;
    for (const o of this.room.players.values()) {
      if (o === p || !o.alive || Math.abs(o.pos[1] - p.pos[1]) > BODY) continue;
      const d = Math.hypot(o.pos[0] - x, o.pos[2] - z);
      if (d >= D) continue;
      const now = Math.hypot(o.pos[0] - p.pos[0], o.pos[2] - p.pos[2]);
      if (d < now || now >= D) return true;
    }
    return false;
  }

  /**
   * Başka oyuncularla iç içeyse yavaşça ayrıl (birlikte doğma, takım arkadaşının koridorda itmesi, birinin kafasına düşme).
   * Duvarın içine ya da çukura itilmez.
   */
  separate(dt) {
    const p = this.p;
    const me = { id: p.id, x: p.pos[0], y: p.pos[1], z: p.pos[2], h: BODY };
    let px = 0;
    let pz = 0;
    for (const o of this.room.players.values()) {
      if (o === p || !o.alive || Math.abs(o.pos[0] - me.x) > 1 || Math.abs(o.pos[2] - me.z) > 1) continue;
      const c = contact(me, { id: o.id, x: o.pos[0], y: o.pos[1], z: o.pos[2], h: o.crouching ? PLAYER.CROUCH_HEIGHT : BODY }, COLLIDE.YIELD);
      if (c?.kind === "side" && !o.isBot && !isEnemy(o, p)) {
        // Üstüme yürüyen takım arkadaşına yol ver (dar koridorda kilitlenmesin)
        const [a, b] = o.history.slice(-2);
        const s = b && b.t > a.t ? (((b.x - a.x) * c.nx + (b.z - a.z) * c.nz) * 1000) / (b.t - a.t) : 0;
        const y = yieldSpeed(c.d, s);
        px += c.nx * y;
        pz += c.nz * y;
        if (y > 0) continue;
      }
      if (!c || (c.kind === "head" && c.pen < -0.05) || (c.kind !== "head" && c.pen <= COLLIDE.SLOP)) continue;
      const v = c.kind === "head" ? COLLIDE.HEAD_SLIDE : Math.min(COLLIDE.PUSH_MAX, c.pen * COLLIDE.PUSH + 0.3);
      px += c.nx * v;
      pz += c.nz * v;
    }
    if (!px && !pz) return;
    const s = this.solids;
    const y = p.pos[1];
    const ok = (x, z) => !hitsBody(s, x, y, z) && (y > 1.2 || groundBelow(s, x, y, z) >= y - 0.7);
    const x = me.x + px * dt;
    const z = me.z + pz * dt;
    if (ok(x, z)) {
      p.pos[0] = x;
      p.pos[2] = z;
    } else if (ok(x, me.z)) p.pos[0] = x;
    else if (ok(me.x, z)) p.pos[2] = z;
  }

  /** Belirtilen yöne dt kadar yürümeyi dene; engel varsa yana kaydır (yan bileşen slide'dan büyükse). Hareket ettiyse true */
  tryMove(dx, dz, dist, slide = 0.2) {
    const p = this.p;
    const s = this.solids;
    const nx = p.pos[0] + dx * dist;
    const nz = p.pos[2] + dz * dist;
    const step = (x, z) => {
      if (hitsBody(s, x, p.pos[1], z)) return false;
      if (this.room.gx?.blocked([x, p.pos[1], z])) return false; // açık lazer kapıya girmez
      if (this.bumpsPlayer(x, z)) return false; // oyuncuların içinden geçilmez
      // Çukurdayken daha derine düşme (yerdeyken serbest: çatıdan / kasadan aşağı atlayabilsin)
      if (this.vy === 0 && p.pos[1] < -0.3 && groundBelow(s, x, p.pos[1], z) < p.pos[1] - 0.7)
        return false;
      // Yüzeydeyken tünel girişine / çukura inme
      if (p.pos[1] > -0.3 && groundBelow(s, x, p.pos[1], z) < -0.3)
        return false;
      p.pos[0] = x;
      p.pos[2] = z;
      return true;
    };
    if (step(nx, nz)) return true;
    if (Math.abs(dx) > slide && step(nx, p.pos[2])) return true;
    if (Math.abs(dz) > slide && step(p.pos[0], nz)) return true;
    return false;
  }

  /**
   * Takılınca zıpla: (ux, uz) yönünden başlayıp çevrede alçak engelin (kanepe, kasa, yarım duvar) üstünden
   * aşılabilen, çukura düşürmeyen ilk yöne atlar. Atladıysa true
   */
  hop(ux, uz) {
    const p = this.p;
    if (this.flight || this.vy !== 0) return false;
    const s = this.solids;
    const [x, y, z] = p.pos;
    const free = (dx, dz, r, h) => !hitsBody(s, x + dx * r, y + h, z + dz * r);
    if (!free(0, 0, 0, 0.9)) return false; // tavan alçak
    for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.5, -2.5, 3.1]) {
      const c = Math.cos(a);
      const n = Math.sin(a);
      const dx = ux * c - uz * n;
      const dz = ux * n + uz * c;
      if (free(dx, dz, 0.5, 0) && a !== 0) continue; // o yön zaten yürünebilir
      if (!free(dx, dz, 0.5, 0.75) || !free(dx, dz, 1.1, 1) || !free(dx, dz, 1.7, 0.9)) continue;
      const land = groundBelow(s, x + dx * 2.4, y + 0.6, z + dz * 2.4);
      if (land < y - 0.9 && land < 0) continue;
      this.flight = { x: dx * 3.8, z: dz * 3.8 };
      this.vy = PLAYER.JUMP_VELOCITY;
      this.path = null;
      return true;
    }
    return false;
  }

  /** Zıplama pedinin üstündeyse fırlat */
  checkPad() {
    const p = this.p;
    if (this.flight || this.vy !== 0) return;
    for (const pad of this.room.map.pads ?? []) {
      if (Math.hypot(p.pos[0] - pad.c[0], p.pos[2] - pad.c[2]) < pad.r && Math.abs(p.pos[1] - pad.c[1]) < 0.45) {
        this.flight = { x: pad.v[0], z: pad.v[2] };
        this.vy = pad.v[1];
        return;
      }
    }
  }

  /** Pedden uçuş: yatay hız korunur, yere / bir yüzeye inince biter */
  fly(dt) {
    const p = this.p;
    const s = this.solids;
    this.vy -= PLAYER.GRAVITY * (this.room.map.gravity ?? 1) * dt;
    const x = p.pos[0] + this.flight.x * dt;
    const z = p.pos[2] + this.flight.z * dt;
    const B = this.room.map.bounds;
    if (Math.abs(x) < B.x && Math.abs(z) < B.z && !hitsBody(s, x, p.pos[1], z)) {
      p.pos[0] = x;
      p.pos[2] = z;
    }
    const g = groundBelow(s, p.pos[0], p.pos[1], p.pos[2]);
    const y = p.pos[1] + this.vy * dt;
    if (this.vy <= 0 && y <= g) {
      p.pos[1] = g;
      this.vy = 0;
      this.flight = null;
      this.path = null;
    } else p.pos[1] = y;
  }

  /** Uygun uzaklıktaki rakibe elindeki bombayı at. Attıysa true */
  tryNade(now, enemy, dist) {
    const p = this.p;
    const room = this.room;
    const id = p.loadout.nade;
    if (room.gun || now < this.nextNade || now < p.lastShot || !(p.nades[id] > 0)) return false;
    const [lo, hi] = BOT.NADE_RANGE;
    if (dist < lo || dist > hi) return false;
    const [a, b] = BOT.NADE_PAUSE;
    this.nextNade = now + a + Math.random() * (b - a);
    const w = WEAPONS[id];
    const aim = aimThrow(this.eye(), enemy.pos, w, this.solids);
    // Sahte kopya hedefe tam düşmek zorunda değil; diğerleri ıskalayacaksa atılmaz
    if (id !== "decoy" && aim.miss > 4) return false;
    const gun = p.weapon;
    p.weapon = id;
    room.onThrow(p.id, { d: aim.d, c: aim.c });
    p.weapon = gun;
    p.lastShot = now + 900;
    return true;
  }

  update(now, dt) {
    const p = this.p;
    const room = this.room;
    if (!p.alive) return;
    const playing = room.state === "playing";
    // Donmuş bot kıpırdamaz; flaş yemiş bot kimseyi göremez
    if (p.frozen) {
      p.flags = 0;
      this.target = null;
      p.record(now);
      return;
    }
    const blind = now < p.blindUntil;

    // --- Hedef seçimi: görünen en yakın rakip ---
    let enemy = null;
    let ed = Infinity;
    // Sahte kopyalar da rakip gibi görünür (kendi kopyası hariç)
    for (const list of [room.players, room.decoys]) {
      for (const o of list.values()) {
        if (blind || !o.alive || o.owner === p || !isEnemy(o, p) || now < o.protectedUntil) continue;
        const d = Math.hypot(o.pos[0] - p.pos[0], o.pos[1] - p.pos[1], o.pos[2] - p.pos[2]);
        if (d < ed && this.canSee(o)) {
          ed = d;
          enemy = o;
        }
      }
    }
    if (enemy !== this.target) {
      this.target = enemy;
      this.seenAt = now;
      this.burst = 0;
      this.aimVel = [0, 0];
      this.aimPos = enemy ? [...enemy.pos] : null;
    } else if (enemy) {
      // Nişan hedefi gerçek konumu gecikmeli izler: hareket eden oyuncuyu vurmak zorlaşır
      const k = Math.min(1, dt / BOT.TRACK_LAG);
      // aimPos gerçek konumu TRACK_LAG geriden izler: aradaki fark / gecikme = hedefin hızı
      for (let i = 0; i < 2; i++) this.aimVel[i] = (enemy.pos[i * 2] - this.aimPos[i * 2]) / BOT.TRACK_LAG;
      for (let i = 0; i < 3; i++) this.aimPos[i] += (enemy.pos[i] - this.aimPos[i]) * k;
    }

    // --- Hareket ---
    const carrying =
      room.flags && Object.values(room.flags).some((f) => f.carrier === p);
    const inPit = room.map.botExits && p.pos[1] < -0.3;
    if (enemy || inPit || now > this.roamUntil) this.roam = null;
    let finalDest = this.roam ?? this.destination();
    // Vardı ama kimseyi görmüyor (rakip tam üstteki katta, ya da üssünü bekliyor): dikilip durmaz, çevrede dolaşır
    if (!enemy && !inPit && !carrying && playing && Math.hypot(finalDest[0] - p.pos[0], finalDest[2] - p.pos[2]) <= 1.2) {
      this.roam = room.flags ? this.roamSpot(2, 6) : this.roamSpot(6, 14);
      this.roamUntil = now + (room.flags ? 2500 : 4000);
      finalDest = this.roam ?? finalDest;
    }
    // Yol ızgarası treni bilmez: vagondan kapısından çıkılır, yoksa duvarına sürtünüp durur
    const exit = enemy ? null : trainExit(room.map.train, p.pos, finalDest, now);
    let dest = inPit
      ? finalDest
      : exit ??
        (this.goal && now < this.goalUntil
          ? this.goal
          : this.waypoint(now, finalDest));
    let dx = dest[0] - p.pos[0];
    let dz = dest[2] - p.pos[2];
    let dist = Math.hypot(dx, dz);
    if (dist < 0.05) {
      dx = finalDest[0] - p.pos[0];
      dz = finalDest[2] - p.pos[2];
      dist = Math.hypot(dx, dz) || 1;
    }
    let moving =
      playing &&
      !this.flight &&
      Math.hypot(finalDest[0] - p.pos[0], finalDest[2] - p.pos[2]) >
        (inPit ? 0.2 : 1);
    let speed = PLAYER.WALK_SPEED * 0.95;
    let side0 = null; // çatışmada yana kayma ekseni
    // CTF'de saldıran bot çatışırken de hedefe yürür (ateş ederek); diğerleri yerinde yana kayar
    const objective =
      room.flags &&
      (carrying || this.role === "attack") &&
      Math.random() < 0.97;
    if (enemy && !objective) {
      // Çatışmada: yaklaş ama çok yakına gitme, yanlara kay
      if (now > this.strafeFlip) {
        this.strafe = -this.strafe;
        this.strafeFlip = now + 600 + Math.random() * 900;
      }
      const ex = enemy.pos[0] - p.pos[0];
      const ez = enemy.pos[2] - p.pos[2];
      const el = Math.hypot(ex, ez) || 1;
      const w = WEAPONS[p.weapon];
      const pref = preferredRange(w);
      const toward = ed > pref ? (pref < 8 ? 1.6 : 0.7) : ed < pref * 0.4 ? -0.4 : 0;
      const side = w.kind === "melee" ? this.strafe * 0.3 : this.strafe;
      dx = (ex / el) * toward + (-ez / el) * side;
      dz = (ez / el) * toward + (ex / el) * side;
      dist = Math.hypot(dx, dz) || 1;
      moving = playing && !this.flight;
      speed = PLAYER.WALK_SPEED * 0.8;
      side0 = [-ez / el, ex / el];
    } else if (Math.hypot(finalDest[0] - p.pos[0], finalDest[2] - p.pos[2]) > 8)
      speed = PLAYER.RUN_SPEED * 0.85;

    let moved = false;
    if (moving) {
      const ux = dx / dist;
      const uz = dz / dist;
      const step = Math.min(speed * dt, dist); // yakın noktanın üstünden atlayıp ileri geri salınmasın
      // Çatışmada önü kapalıysa (havuz kenarı, korkuluk) dikilmez: yana kayar, orası da kapalıysa yön değiştirir
      if (side0) {
        const k = this.strafe;
        moved = this.tryMove(ux, uz, step) || this.tryMove(side0[0] * k, side0[1] * k, step);
        if (!moved && this.tryMove(-side0[0] * k, -side0[1] * k, step)) {
          moved = true;
          this.strafe = -k;
          this.strafeFlip = now + 600 + Math.random() * 900;
        }
      }
      // Doğrudan, olmazsa sağa/sola açılı dene (basit engelden kaçınma)
      for (const a of moved ? [] : [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
        const c = Math.cos(a);
        const s = Math.sin(a);
        if (this.tryMove(ux * c - uz * s, ux * s + uz * c, step, a === 0 && dist < 1.3 ? 0.03 : 0.2)) {
          moved = true;
          break;
        }
      }
      // Takıldıysa bir süre rastgele bir noktaya git
      this.stuckT = moved ? Math.max(0, this.stuckT - dt) : this.stuckT + dt;
      if (this.stuckT > 0.8) {
        this.stuckT = 0;
        this.path = null;
        this.hop(ux, uz);
        const B = room.map.bounds;
        this.goal = [
          (Math.random() * 2 - 1) * B.x * 0.8,
          0,
          p.pos[2] + (Math.random() * 2 - 1) * 10,
        ];
        this.goalUntil = now + 2500;
      }
      if (
        this.goal &&
        Math.hypot(this.goal[0] - p.pos[0], this.goal[2] - p.pos[2]) < 1
      )
        this.goal = null;
      // 2 sn'de hedefe 0.7 m bile yaklaşamadıysa takılmıştır: kısa bir yan sapma + yeni yol
      if (!enemy && now > this.progAt) {
        const real = Math.hypot(
          finalDest[0] - p.pos[0],
          finalDest[2] - p.pos[2],
        );
        if (real > 2 && real > this.progDist - 0.7) {
          this.path = null;
          this.hop(ux, uz);
          const a = Math.random() * Math.PI * 2;
          this.goal = [
            p.pos[0] + Math.cos(a) * 3,
            0,
            p.pos[2] + Math.sin(a) * 3,
          ];
          this.goalUntil = now + 800;
        }
        this.progDist = real;
        this.progAt = now + 2000;
      }
    }

    // Yerçekimi ve basamak
    if (playing && !this.flight) this.separate(dt);
    if (playing) this.checkPad();
    const g = groundBelow(this.solids, p.pos[0], p.pos[1], p.pos[2]);
    if (this.flight) this.fly(dt);
    else if (g >= p.pos[1] - 0.05) {
      p.pos[1] = Math.max(p.pos[1], g);
      this.vy = 0;
    } else {
      this.vy -= PLAYER.GRAVITY * (room.map.gravity ?? 1) * dt; // haritaya göre (uzay istasyonunda düşük)
      p.pos[1] = Math.max(g, p.pos[1] + this.vy * dt);
      if (p.pos[1] <= g) this.vy = 0;
    }
    if (p.pos[1] < room.map.bounds.minY) p.pos[1] = room.map.bounds.minY;

    // Bakış
    if (enemy) {
      const ex = enemy.pos[0] - p.pos[0];
      const ey = enemy.pos[1] + 1.1 - (p.pos[1] + PLAYER.EYE);
      const ez = enemy.pos[2] - p.pos[2];
      p.yaw = angleTo(ex, ez);
      p.pitch = Math.atan2(ey, Math.hypot(ex, ez));
    } else if (moved) {
      p.yaw = angleTo(dx, dz);
      p.pitch = 0;
    }
    p.flags =
      (moved ? FLAG.MOVING : 0) |
      (moved && speed > PLAYER.WALK_SPEED ? FLAG.RUNNING : 0) |
      (this.vy !== 0 ? FLAG.AIR : 0);
    p.record(now);

    // --- Ateş ---
    if (!playing) return;
    const w = WEAPONS[p.weapon];
    if (w.kind === "gun" && !(p.ammo[w.id] > 0) && !p.reloadUntil)
      room.onReload(p.id);
    if (!enemy || now - this.seenAt < BOT.REACTION) return;
    if (this.tryNade(now, enemy, ed)) return;
    if (w.kind === "melee") {
      if (ed < w.RANGE && now >= p.lastShot) {
        const e = this.eye();
        const d = [enemy.pos[0] - e[0], enemy.pos[1] + 1 - e[1], enemy.pos[2] - e[2]];
        room.onShoot(p.id, { d });
        p.lastShot = now + w.FIRE_INTERVAL * BOT.EXTRA_INTERVAL * 1.5;
      }
      return;
    }
    // Kısa menzilli silahlarla uzaktan ateş etmez; bazukayla dibine ateş etmez
    if ((w.SPRAY && ed > w.RANGE) || (w.PELLETS && ed > 18) || (w.ROCKET && ed < w.RADIUS + 1)) return;
    if (
      now < p.lastShot ||
      now < (this.pauseUntil ?? 0) ||
      p.reloadUntil
    )
      return;
    if (w.kind === "bow") {
      // Yay: eğik atışla nişan al, ok türünü rastgele seç (elde olanlardan)
      const types = (p.arrows ?? []).map((n, i) => (n > 0 ? i : -1)).filter((i) => i >= 0);
      if (!types.length) return;
      const e = this.eye();
      const a = this.aimPos ?? enemy.pos;
      // Becerisine göre gerer; ok yolda epey kaldığı için hedefin yürüdüğü yönün önüne atar (beceriye göre eksik)
      const draw = 0.4 + this.skill * 0.7;
      const T = (Math.hypot(a[0] - e[0], a[2] - e[2]) / (bowSpeed(room.map) * bowPower(draw)) + BOT.TRACK_LAG) * (0.5 + this.skill * 0.6);
      const aim = aimArrow(e, [a[0] + this.aimVel[0] * T, a[1] + 1.1, a[2] + this.aimVel[1] * T], room.map, draw);
      if (!aim) return;
      const err = (BOT.AIM_ERR + (moved ? BOT.AIM_ERR_MOVING : 0)) * (1.6 - this.skill) * 0.8;
      for (let i = 0; i < 3; i++) aim.d[i] += (Math.random() - 0.5) * 2 * err;
      room.onShoot(p.id, { d: aim.d, c: aim.c, a: types[Math.floor(Math.random() * types.length)] });
      p.lastShot = now + w.FIRE_INTERVAL + aim.c * w.DRAW_TIME + 150 + Math.random() * 500;
      return;
    }
    if (w.kind !== "gun" || !(p.ammo[w.id] > 0)) return;
    const e = this.eye();
    const a = this.aimPos ?? enemy.pos;
    const t = [
      a[0],
      a[1] + (Math.random() < BOT.HEAD_CHANCE ? 1.5 : 1.0),
      a[2],
    ];
    const d = [t[0] - e[0], t[1] - e[1], t[2] - e[2]];
    const len = Math.hypot(d[0], d[1], d[2]);
    // Nişan hatası: uzaklık, hareket ve beceriye göre
    const err =
      (BOT.AIM_ERR + (moved ? BOT.AIM_ERR_MOVING : 0)) * (1.6 - this.skill);
    for (let i = 0; i < 3; i++)
      d[i] = d[i] / len + (Math.random() - 0.5) * 2 * err;
    room.onShoot(p.id, { d });
    // Otomatik silahlarda biraz daha yavaş ateş + kısa seriler halinde
    if (w.AUTO) {
      p.lastShot = now + w.FIRE_INTERVAL * BOT.EXTRA_INTERVAL;
      if (++this.burst >= BOT.BURST) {
        this.burst = 0;
        const [lo, hi] = BOT.BURST_PAUSE;
        this.pauseUntil = now + lo + Math.random() * (hi - lo);
      }
    }
  }
}
