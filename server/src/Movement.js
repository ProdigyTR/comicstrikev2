// İnsan oyuncuların hareket denetimi. Hareketi istemci hesaplar (kayma, tırmanma, kanca, ped, itilme dahil);
// burası sadece fizikle açıklanamayan konumları yakalar: çok hızlı gitme, duvardan geçme, havada asılı kalma.
//
// Yol bütçesi: her oyuncunun saniyede `rate` metre dolan bir hakkı vardır ve her paket gittiği yol kadar harcar.
// Ağ takılınca biriken paketler aynı anda gelse de toplam yol geçen süreye uyduğu için geri çekilmez; çok sık paket
// göndermek de fazladan yol kazandırmaz.
import { PLAYER, HOOK, PAD, MANTLE } from '@comic-strike/shared/constants.js';
import { onTrain } from '@comic-strike/shared/train.js';
import { castShot } from './HitScan.js';
import { nearSolids } from './Solids.js';
import { groundBelow } from './Bot.js';

const SPARE = 1.2; // m: bütçede her zaman duran pay
const DECAY = 0.25; // sn: payın üstünde biriken hakkın sönme süresi (duran oyuncu hak biriktirip sıçramasın)
const PACKET = 0.15; // sn: istemci bir pakette en fazla bu kadarlık hareket yollar (kare adımı 0.05 sn ile sınırlı)
const GRACE = 0.9; // sn: havada kalma hesabında tırmanma + gecikme payı
const tmp = [];

/** Doğuşta / ışınlanınca: yeni konumdan temiz başla */
export function resetMove(p) {
  p.budget = SPARE;
  p.air = 0; // kaç saniyedir yere / platforma değmiyor
  p.airY = p.pos[1]; // en son bastığı yükseklik
  p.airV = PLAYER.JUMP_VELOCITY; // oradan en fazla bu hızla yükselmiş olabilir
  p.padUntil = 0;
  p.padV = 0;
  p.padH = 0;
}

/** Ayağın dibindeki zeminin yüksekliği (kenarda duran kapsül için geniş taban); yoksa null */
function footing(solids, x, y, z) {
  let top = null;
  const r = PLAYER.RADIUS + 0.05;
  for (const b of nearSolids(solids, x, z, tmp)) {
    const h = b.max[1];
    if (h < y - 0.6 || h > y + 0.5 || (top !== null && h <= top)) continue;
    if (x + r > b.min[0] && x - r < b.max[0] && z + r > b.min[2] && z - r < b.max[2]) top = h;
  }
  return top;
}

/** Birinin kafasında mı (kayıp inene kadar) */
const onHead = (room, p, [x, y, z]) =>
  [...room.players.values()].some((o) => o !== p && o.alive && Math.hypot(o.pos[0] - x, o.pos[2] - z) < 1 && y - o.pos[1] > 0.8 && y - o.pos[1] < 2.2);

/** p, `to` konumuna gidebilir mi? Gidemezse sebebi döner ('fast' | 'up' | 'wall' | 'fly'); gidebilirse null ve hakkı harcanır */
export function checkMove(room, p, to, now, elapsed) {
  const map = room.map;
  const [x, y, z] = to;
  const horiz = Math.hypot(x - p.pos[0], z - p.pos[2]);
  const up = y - p.pos[1];
  const hooked = now < p.hookUntil;
  // Hareketli zemin (tren, asansör, uçan araba, bant) fazladan yol aldırır
  const riding = !!map.train && (onTrain(map.train, p.pos, now - p.rtt) || onTrain(map.train, to, now));
  const ride = room.gx ? room.gx.rideAllowance(p, to, now) : 0;
  const extra = (riding ? map.train.speed * 1.5 : 0) + ride * 1.6;
  const pad = room.padAt(p.pos) ?? room.padAt(to);
  if (pad) {
    p.padUntil = now + 2500;
    p.padV = pad.v[1];
    p.padH = Math.hypot(pad.v[0], pad.v[2]);
  }
  const flung = now < p.padUntil; // pedden fırlatıldı: yatay hızı koşudan yüksek olabilir (ofis çatı pedleri)
  const base = Math.max(hooked ? HOOK.SPEED : PLAYER.RUN_SPEED, flung ? p.padH : 0) * 1.35;
  const t = Math.min(elapsed, 1);
  p.budget = SPARE + (p.budget - SPARE) * (p.budget > SPARE ? Math.exp(-elapsed / DECAY) : 1) + (base + extra) * t;
  const moving = riding || ride > 0;
  if (horiz > Math.min(p.budget, base * PACKET + 0.5 + (moving ? extra * t + 0.5 : 0))) return 'fast';

  const vUp = hooked ? HOOK.SPEED : flung ? PAD.MAX_VY : PLAYER.JUMP_VELOCITY;
  if (up > vUp * 1.3 * PACKET + 0.5 + (moving ? extra * t + 0.5 : 0)) return 'up';

  // Duvardan geçme: bel hizasındaki düz çizgi sabit bir kutuya giriyorsa (gövde duvara en az yarıçap kadar uzaktır)
  const d = [x - p.pos[0], up, z - p.pos[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  if (len > 0.05) {
    const hit = castShot([p.pos[0], p.pos[1] + 0.6, p.pos[2]], d.map((c) => c / len), room.solids, [], len);
    if (hit.distance > 0 && hit.distance < len - 0.01) return 'wall';
  }

  // Havada asılı kalma: son bastığı yerden zıplama / ped / kanca hızıyla çıkabileceği yüksekliği ve süreyi aşamaz
  const top = hooked || moving ? y : footing(room.solidsAt(now), x, y, z) ?? (onHead(room, p, to) ? y : null);
  if (top !== null) {
    p.air = 0;
    p.airY = top;
    // Pedden yükselirken bir çıkıntının dibinden geçmek hızı kesmez
    p.airV = Math.max(hooked ? HOOK.HOP : PLAYER.JUMP_VELOCITY, flung ? p.padV : 0);
  } else {
    p.air += Math.min(elapsed, 0.25);
    if (pad) p.airV = Math.max(p.airV, pad.v[1]);
    const g = PLAYER.GRAVITY * (map.gravity ?? 1);
    const late = Math.max(0, p.air - p.airV / g - GRACE);
    if (y > p.airY + Math.max((p.airV * p.airV) / (2 * g), MANTLE.TOTAL) + 0.6 - (g * late * late) / 2) return 'fly';
  }
  p.budget -= horiz;
  return null;
}

/** Havada asılı kalan oyuncu altındaki zemine indirilir */
export function dropToGround(room, p, now) {
  const g = groundBelow(room.solidsAt(now), p.pos[0], p.pos[1], p.pos[2]);
  if (Number.isFinite(g)) p.pos = [p.pos[0], g, p.pos[2]];
  p.air = 0;
  p.airY = p.pos[1];
}

/** Kanca noktası gerçekten bir yüzeyde mi (hareketli yüzeyler için gecikme payı) */
export function onSurface(room, [x, y, z], now) {
  const solids = room.solidsAt(now);
  const near = (b, e) => x > b.min[0] - e && x < b.max[0] + e && y > b.min[1] - e && y < b.max[1] + e && z > b.min[2] - e && z < b.max[2] + e;
  return nearSolids(room.solids, x, z).some((b) => near(b, 0.15)) || (solids.dyn ?? []).some((b) => near(b, 1.2));
}
