// Bomba fiziği — istemci ve sunucu aynı kodu, aynı sabit adımla çalıştırır.
// Böylece sunucu yalnızca başlangıç konumu/hızını yollar, herkes aynı yörüngeyi çizer.
import { GRENADE, ARROW, WEAPONS } from './constants.js';

const R = GRENADE.RADIUS;

function overlaps(p, solids) {
  for (const b of solids) {
    if (
      p[0] > b.min[0] - R && p[0] < b.max[0] + R &&
      p[1] > b.min[1] - R && p[1] < b.max[1] + R &&
      p[2] > b.min[2] - R && p[2] < b.max[2] + R
    ) return true;
  }
  return false;
}

/** Basılı tutma oranından (0..1) atış gücü */
export function throwPower(charge) {
  const c = Math.max(0, Math.min(1, Number(charge) || 0));
  return GRENADE.MIN_POWER + (1 - GRENADE.MIN_POWER) * c;
}

/** Atış yönünden başlangıç hızı. dir normalize olmalı, charge 0..1 (basılı tutma). */
export function throwVelocity(dir, charge = 1) {
  const s = GRENADE.THROW_SPEED * throwPower(charge);
  const up = GRENADE.THROW_UP * (0.5 + 0.5 * throwPower(charge));
  return [dir[0] * s, dir[1] * s + up, dir[2] * s];
}

/** Tek sabit adım (GRENADE.STEP). g = { p:[x,y,z], v:[x,y,z] } yerinde güncellenir. Bir yere çarptıysa true döner. */
export function stepGrenade(g, solids) {
  const dt = GRENADE.STEP;
  let hit = false;
  g.v[1] -= GRENADE.GRAVITY * dt;
  // Eksen eksen hareket: çarpışan eksende geri sek
  for (let a = 0; a < 3; a++) {
    const old = g.p[a];
    g.p[a] = old + g.v[a] * dt;
    if (!overlaps(g.p, solids)) continue;
    g.p[a] = old;
    hit = true;
    if (a === 1 && g.v[1] < 0) {
      // Yere çarptı
      if (g.v[1] < -1.5) {
        g.v[1] = -g.v[1] * GRENADE.BOUNCE;
        g.v[0] *= GRENADE.FRICTION;
        g.v[2] *= GRENADE.FRICTION;
      } else {
        g.v[1] = 0;
        g.v[0] *= 0.9; // yuvarlanma sürtünmesi
        g.v[2] *= 0.9;
      }
    } else {
      g.v[a] = -g.v[a] * GRENADE.BOUNCE;
    }
  }
  return hit;
}

/** Işın - kutu kesişimi: mesafe ya da -1 (dir normalize) */
function rayBox(o, d, min, max, maxT) {
  let tmin = 0;
  let tmax = maxT;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < min[i] || o[i] > max[i]) return -1;
    } else {
      let t1 = (min[i] - o[i]) / d[i];
      let t2 = (max[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

/**
 * Roket: yerçekimsiz, dümdüz bir sabit adım. Duvara çarparsa çarpma noktasında durur (v sıfırlanır) ve true döner.
 * (Sunucu oyunculara çarpmayı ayrıca kontrol eder; istemci sadece görüntü için kullanır.)
 */
export function stepRocket(g, solids) {
  const speed = Math.hypot(g.v[0], g.v[1], g.v[2]);
  if (speed < 1e-6) return false;
  const d = [g.v[0] / speed, g.v[1] / speed, g.v[2] / speed];
  const len = speed * GRENADE.STEP;
  let best = len;
  for (const b of solids) {
    const t = rayBox(g.p, d, b.min, b.max, best);
    if (t >= 0 && t < best) best = t;
  }
  const go = best < len ? Math.max(0, best - 0.08) : len;
  for (let i = 0; i < 3; i++) g.p[i] += d[i] * go;
  if (best < len) {
    g.v = [0, 0, 0];
    return true;
  }
  return false;
}

/**
 * Güdümlü roket (Half-Life RPG): hız yönünü hedef noktaya doğru en fazla turnRate * STEP radyan çevirir,
 * hız büyüklüğü aynı kalır. Döndüyse true. (Sunucu ve istemci aynı hesabı kullanır.)
 */
export function steerRocket(g, target, turnRate) {
  const v = g.v;
  const p = g.p;
  const speed = Math.hypot(v[0], v[1], v[2]);
  const to = [target[0] - p[0], target[1] - p[1], target[2] - p[2]];
  const dist = Math.hypot(to[0], to[1], to[2]);
  if (speed < 1e-6 || dist < 0.05) return false;
  const a = [v[0] / speed, v[1] / speed, v[2] / speed];
  const b = [to[0] / dist, to[1] / dist, to[2] / dist];
  const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const ang = Math.acos(cos);
  if (ang < 1e-4) return false;
  const maxTurn = turnRate * GRENADE.STEP;
  let dir;
  if (ang <= maxTurn) dir = b;
  else {
    const s = Math.sin(ang);
    if (s < 1e-6) {
      // Tam ters yön: yukarı doğru dönmeye başla
      dir = [a[0], a[1] + maxTurn, a[2]];
    } else {
      // a'dan b'ye küresel ara değer (slerp): maxTurn kadar dön
      const k = maxTurn / ang;
      const ka = Math.sin((1 - k) * ang) / s;
      const kb = Math.sin(k * ang) / s;
      dir = [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
    }
    const n = Math.hypot(dir[0], dir[1], dir[2]);
    dir = [dir[0] / n, dir[1] / n, dir[2] / n];
  }
  g.v = [dir[0] * speed, dir[1] * speed, dir[2] * speed];
  return true;
}

/** Başlangıçtan itibaren ms kadar ilerletilmiş konum (yeni nesne döner). */
export function simulateGrenade(o, v, ms, solids) {
  const g = { p: [...o], v: [...v] };
  const steps = Math.floor(ms / 1000 / GRENADE.STEP);
  for (let i = 0; i < steps; i++) stepGrenade(g, solids);
  return g;
}

// ---------------- Yay okları ----------------

/** Tam gerilmiş okun hızı (m/s): her haritada aynı */
export function bowSpeed() {
  return ARROW.SPEED;
}

/** Germe oranından (0..1) okun güç çarpanı (en az MIN_POWER) */
export function bowPower(draw) {
  const d = Math.max(0, Math.min(1, Number(draw) || 0));
  const min = WEAPONS.bow.MIN_POWER;
  return min + (1 - min) * d;
}

/** Atış yönü (normalize) ve germe oranından okun başlangıç hızı */
export function arrowVelocity(dir, draw, map) {
  const s = bowSpeed(map) * bowPower(draw);
  return [dir[0] * s, dir[1] * s, dir[2] * s];
}

/**
 * Ok: yer çekimli tek sabit adım. Duvara çarparsa çarptığı noktada durur (v sıfırlanır, g.dir son uçuş yönü)
 * ve true döner. (Oyunculara çarpmayı sunucu ayrıca kontrol eder; istemci sadece görüntü için kullanır.)
 */
export function stepArrow(g, solids) {
  const dt = GRENADE.STEP;
  g.v[1] -= ARROW.GRAVITY * dt;
  const speed = Math.hypot(g.v[0], g.v[1], g.v[2]);
  if (speed < 1e-6) return false;
  const d = [g.v[0] / speed, g.v[1] / speed, g.v[2] / speed];
  const len = speed * dt;
  let best = len;
  for (const b of solids) {
    const t = rayBox(g.p, d, b.min, b.max, best);
    if (t >= 0 && t < best) best = t;
  }
  const go = best < len ? Math.max(0, best - 0.02) : len;
  for (let i = 0; i < 3; i++) g.p[i] += d[i] * go;
  if (best < len) {
    g.dir = d;
    g.v = [0, 0, 0];
    return true;
  }
  return false;
}
