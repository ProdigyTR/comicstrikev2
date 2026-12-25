// Oyuncu - oyuncu çarpışması. İstemci (LocalPlayer), sunucu (Room, Bot) ve testler aynı hesabı kullanır.
// Oyuncu dikey bir kapsüldür: { x, y (ayak), z, h (boy) }. Duvar kontrolü burada yoktur; çıkan itme
// istemcide karakter kontrolcüsünden, sunucuda kutu testinden geçirilir (kimse duvarın içine itilmez).
import { PLAYER, COLLIDE } from './constants.js';

const R = PLAYER.RADIUS;

/** Aynı noktada duran iki oyuncu için kararlı ayrılma yönü: iki taraf birbirinin tersine gider */
export function splitDir(idA, idB) {
  const a = String(idA);
  const b = String(idB);
  const [lo, hi] = a < b ? [a, b] : [b, a];
  let h = 7;
  for (const c of lo + hi) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const t = ((h % 360) * Math.PI) / 180;
  const s = a < b ? 1 : -1;
  return [Math.cos(t) * s, Math.sin(t) * s];
}

/**
 * a ile b'nin teması. Yoksa null.
 * { nx, nz: b'den a'ya yatay birim yön, d: yatay uzaklık, pen: yatay iç içelik (m), kind }
 * kind: 'side' yan yana · 'head' a, b'nin kafasında (top: basabileceği en alçak ayak yüksekliği) · 'under' b, a'nın kafasında
 */
export function contact(a, b, margin = 0) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const D = COLLIDE.DIST;
  const d2 = dx * dx + dz * dz;
  if (d2 >= (D + margin) * (D + margin)) return null;
  if (a.y >= b.y + b.h + margin || b.y >= a.y + a.h + margin) return null;
  const d = Math.sqrt(d2);
  let nx = dx / d;
  let nz = dz / d;
  if (d < 1e-3) [nx, nz] = splitDir(a.id ?? 'a', b.id ?? 'b');
  // Kapsülün alt / üst yarım küreleri: a'nın alt küre merkezi b'nin üst küre merkezinden yukarıdaysa kafasındadır
  const over = a.y + R - (b.y + b.h - R);
  const under = b.y + R - (a.y + a.h - R);
  if (over > 0 || under > 0) {
    const c = Math.max(over, under);
    const gap = Math.sqrt(d2 + c * c);
    if (gap >= D + margin) return null;
    if (under > 0) return { nx, nz, d, pen: D - gap, kind: 'under' };
    return { nx, nz, d, pen: D - gap, kind: 'head', top: b.y + b.h - 2 * R + Math.sqrt(Math.max(0, D * D - d2)) };
  }
  return { nx, nz, d, pen: D - d, kind: 'side' };
}

/** Bu oyuncuya en çok bu kadar yaklaşılır: takım arkadaşına biraz sokulunur, donmuş olan tam katıdır */
export const bodyDist = (o) => COLLIDE.DIST - (o.friend && !o.solid ? COLLIDE.TEAM_SOFT : 0);

/**
 * Rakibin çarpışmada sayılacağı yer: ekranda görünen (gecikmeli) yeri değil, şu an olması beklenen yeri.
 * Yoksa birbirine koşan iki oyuncu, ikisi de ötekini 1-1,5 m geride gördüğü için iç içe geçer.
 * buf: sunucudan gelen son konumlar [{t, x, y, z}], now: sunucu saati, extra: ek gecikme (ms), me: ben {x, z}
 * Tahmin bana değdiği noktada (dist) durur, o da orada duracak: kimse görünmez birine itilmez. out: {x, y, z}
 * Takım arkadaşında dist sokulma payı düşülmüş olmalı (bkz. bodyDist), yoksa temas hiç sayılmaz.
 */
export function leadBody(buf, now, extra, me, out, dist = COLLIDE.DIST) {
  const b = buf[buf.length - 1];
  out.x = b.x;
  out.y = b.y;
  out.z = b.z;
  if (buf.length < 3) return out;
  const p = buf[buf.length - 2];
  const a = buf[buf.length - 3]; // iki aralık: girdi paketleri sunucu adımına düzensiz düşer, hız titremesin
  const span = b.t - a.t;
  if (span < 20 || span > 400 || Math.hypot(b.x - p.x, b.z - p.z) < 0.02) return out; // durmuş
  const speed = (Math.hypot(b.x - a.x, b.z - a.z) / span) * 1000;
  if (speed < 0.5 || speed > COLLIDE.LEAD_SPEED) return out;
  const k = Math.min(COLLIDE.LEAD_MAX, Math.max(0, now - b.t) + extra) / span;
  const dx = (b.x - a.x) * k;
  const dz = (b.z - a.z) * k;
  const fx = b.x - me.x;
  const fz = b.z - me.z;
  const A = dx * dx + dz * dz;
  const B = fx * dx + fz * dz;
  const C = fx * fx + fz * fz - dist * dist;
  let u = 1;
  if (C <= 0) u = B > 0 ? 1 : 0; // zaten değiyor: yalnızca uzaklaşıyorsa ilerlet
  else if (B < 0) {
    const q = B * B - A * C;
    if (q > 0) u = Math.min(1, (-B - Math.sqrt(q)) / A);
  }
  out.x += dx * u;
  out.z += dz * u;
  return out;
}

/**
 * Yol verme: duran birine takım arkadaşı yürüyerek yaklaşıyorsa duranın açılma hızı (m/sn, yoksa 0).
 * d: merkezler arası uzaklık, approach: arkadaşın bana doğru hızı (m/sn)
 */
export function yieldSpeed(d, approach) {
  const near = COLLIDE.DIST + COLLIDE.YIELD - d;
  return approach > 0.3 && near > 0 ? Math.min(COLLIDE.YIELD_SPEED, near * 10) : 0;
}

/**
 * Yerel oyuncunun bu adımdaki hızını diğer oyunculara göre düzeltir.
 * me: {id,x,y,z,h}, vel: {x,y,z} (yerinde değişir: içeri doğru hız kesilir), others: [{id,x,y,z,h,friend,solid?,vx?,vz?}]
 * out: { x, z: itme hızı (m/sn), lift: null | ayak en az bu yükseklikte olmalı } — çağıran verir, her adımda çöp oluşmaz
 * fixed: kendim itilemem (donmuşum)
 */
export function resolvePlayers(me, vel, others, dt, out, fixed = false) {
  out.x = 0;
  out.z = 0;
  out.lift = null;
  out.touching = 0;
  const speed = Math.hypot(vel.x, vel.z);
  const near = Math.max(0.05, speed * dt + 0.02);
  const idle = speed < 1;
  for (const o of others) {
    const c = contact(me, o, o.friend && idle ? Math.max(near, COLLIDE.YIELD) : near);
    if (!c) continue;
    if (c.kind === 'under') {
      // Kafamda biri var: o yana kayar; ben zıplayıp onu itemem
      if (vel.y > 0) vel.y = 0;
      continue;
    }
    if (c.kind === 'head') {
      if (c.pen < -0.02 && vel.y > 0) continue;
      // Kafaya basılmaz: düşüş kesilir, dışa doğru kayılır
      const v = vel.x * c.nx + vel.z * c.nz;
      if (v < 0) {
        vel.x -= v * c.nx;
        vel.z -= v * c.nz;
      }
      if (vel.y < 0 && c.pen > -0.05) vel.y = Math.max(vel.y, -1.5);
      out.x += c.nx * COLLIDE.HEAD_SLIDE;
      out.z += c.nz * COLLIDE.HEAD_SLIDE;
      // Dışa kaydıkça kubbe alçalır: bir sonraki konumdaki yükseklik
      const nd = c.d + COLLIDE.HEAD_SLIDE * dt;
      const D = COLLIDE.DIST;
      if (nd < D) out.lift = Math.max(out.lift ?? -Infinity, o.y + o.h - 2 * R + Math.sqrt(D * D - nd * nd));
      out.touching++;
      continue;
    }
    // Yan temas: rakibe karşı tam katı; takım arkadaşına TEAM_SOFT kadar sokulunur (karşı taraf bunu görüp açılır)
    const soft = o.friend && !o.solid ? COLLIDE.TEAM_SOFT : 0;
    const gap = c.d - (COLLIDE.DIST - soft);
    const v = vel.x * c.nx + vel.z * c.nz;
    const allow = -Math.max(0, gap) / dt; // bu adımda en fazla temas noktasına kadar yaklaş
    if (v < allow) {
      const k = v - allow;
      vel.x -= k * c.nx;
      vel.z -= k * c.nz;
    }
    if (c.pen > 0) out.touching++;
    if (soft && idle && !fixed) {
      const y = yieldSpeed(c.d, (o.vx ?? 0) * c.nx + (o.vz ?? 0) * c.nz);
      if (y > 0) {
        out.x += c.nx * y;
        out.z += c.nz * y;
        continue;
      }
    }
    if (!fixed && c.pen > COLLIDE.SLOP) {
      // Kendim arkadaşa sokuluyorsam (ona doğru yürüyorsam) geri itilmem; o açılır
      if (soft && v < -0.5 && c.pen <= soft + COLLIDE.SLOP) continue;
      const push = Math.min(COLLIDE.PUSH_MAX, (c.pen - COLLIDE.SLOP) * COLLIDE.PUSH + 0.15);
      out.x += c.nx * push;
      out.z += c.nz * push;
    }
  }
  const len = Math.hypot(out.x, out.z);
  if (len > COLLIDE.PUSH_MAX) {
    out.x *= COLLIDE.PUSH_MAX / len;
    out.z *= COLLIDE.PUSH_MAX / len;
  }
  return out;
}
