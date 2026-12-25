import { MSG } from '@comic-strike/shared/protocol.js';
import {
  ARM, LASER, TURRET, MECH, VEND, GLASS,
  ALARM, alarmWindow,
  gadgetSolids, carryOf, rideSpeed, armState, armCycle, laserOn, inBox, portalAt, mechState, mechFeet, empWindow, MECH_SHAPE,
} from '@comic-strike/shared/gadgets.js';
import { castShot, raySphere } from './HitScan.js';
import { gridFor, findPath, lineOk, hitsBody } from './Bot.js';

const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Harita düzeneklerinin sunucu tarafı (map.gadgets olan haritalarda, ör. NEO-İST Fabrika).
 * Zamana bağlı şeyler shared/gadgets.js'ten hesaplanır; burada hasar, taret, hack, EMP, cam ve otomat yönetilir.
 * Durum değişince herkese MAP_STATE gönderilir.
 */
export class GadgetSystem {
  constructor(room) {
    this.room = room;
    this.reset();
  }

  get g() {
    return this.room.map.gadgets;
  }

  reset() {
    this.broken = new Map(); // cam id -> onarılma anı
    this.brokenSet = new Set();
    this.brokenVer = 0; // cam kırıldıkça / onarıldıkça artar (Room.solidsAt önbelleği)
    this.wakeAt = 0;
    this.emp = { on: false, warn: false, end: 0 };
    this.turret = { hp: TURRET.HP, downUntil: 0, team: null, byId: null, byName: null, until: 0, nextShot: 0, aim: null };
    this.holo = null;
    this.vendNext = new Map();
    this.armHits = new Map(); // `${oyuncu}:${kol}` -> iniş sırası
    this.laserNext = new Map(); // oyuncu id -> bir sonraki lazer hasarı anı
    this.stompStep = -1;
    this.hackers = new Map(); // oyuncu id -> hack başlangıcı
    this.alarm = { on: false, end: 0 };
    this.robots = new Map(); // id -> {id, pos, yaw, hp, path, repathAt, nextShot}
    this.nextRid = 1;
    this.robotSent = 0;
    this.dirty = true;
  }

  /** Maç başı: mech maçın son dakikasında uyanır */
  start() {
    this.reset();
    const r = this.room;
    this.wakeAt = Math.max(r.countdownEnd + 30000, r.matchEnd - MECH.AWAKE_LAST);
    this.broadcast();
  }

  solids(t) {
    return gadgetSolids(this.room.map, t, { broken: this.brokenSet, wakeAt: this.wakeAt });
  }

  state(now = Date.now()) {
    const tu = this.turret;
    return {
      emp: this.emp.on ? Math.max(0, this.emp.end - now) : 0,
      ew: this.emp.warn ? 1 : 0,
      wake: this.wakeAt,
      tur: { hp: tu.hp, down: Math.max(0, tu.downUntil - now), team: tu.team, by: tu.byName, left: Math.max(0, tu.until - now), aim: tu.aim },
      gl: [...this.brokenSet],
      holo: this.holo,
      ns: this.room.countdownEnd, // gece çökmesi başlangıcı
      al: this.alarm.on ? Math.max(0, this.alarm.end - now) : 0,
    };
  }

  send(socket) {
    socket.emit(MSG.MAP_STATE, this.state());
    if (this.robots.size) socket.emit(MSG.ROBOTS, this.robotList());
  }

  broadcast() {
    this.dirty = false;
    this.room.emit(MSG.MAP_STATE, this.state());
  }

  // ---------------- Hareket kontrolü ----------------

  /** Sunucu hareket kontrolüne eklenecek platform / bant hız payı (m/sn) */
  rideAllowance(p, newPos, now) {
    const map = this.room.map;
    return Math.max(rideSpeed(map, p.pos, now - p.rtt), rideSpeed(map, newPos, now), rideSpeed(map, p.pos, now));
  }

  /** Oyuncu bir portala girip çıkış noktasına ışınlandıysa true (sunucu bu sıçramayı kabul eder) */
  portalJump(p, newPos) {
    for (const pt of this.g.portals ?? []) {
      const near = Math.hypot(p.pos[0] - pt.c[0], p.pos[2] - pt.c[2]) < pt.r + 2.2 && Math.abs(p.pos[1] - pt.c[1]) < 2;
      const arrived = Math.hypot(newPos[0] - pt.to[0], newPos[1] - pt.to[1], newPos[2] - pt.to[2]) < 3;
      if (near && arrived) return true;
    }
    return false;
  }

  /** Botlar için: bu nokta şu an açık bir lazer kapının içinde mi */
  blocked(pos, now = Date.now()) {
    for (const l of this.g.lasers ?? []) if (laserOn(l, now, this.emp.on) && inBox(l, pos)) return true;
    return false;
  }

  // ---------------- Atış / patlama ----------------

  /**
   * Atış tarete veya otomata çarptı mı. Çarptıysa ilgili etkiyi uygular ve true döner (oyuncuya hasar yok).
   */
  onShot(p, w, origin, dir, hit, now) {
    const g = this.g;
    // Alarm robotları: oyuncudan / duvardan önce çarpan robot hasar alır
    let rb = null;
    let rt = hit.distance - 0.01;
    for (const r of this.robots.values()) {
      const t = raySphere(origin, dir, [r.pos[0], r.pos[1] + 0.75, r.pos[2]], 0.6, rt);
      if (t >= 0 && t < rt) {
        rt = t;
        rb = r;
      }
    }
    if (rb) {
      this.damageRobot(rb, p, w.DAMAGE ?? 20, now);
      return true;
    }
    const tu = this.turret;
    if (g.turret && now >= tu.downUntil) {
      const t = raySphere(origin, dir, g.turret.c, 0.55, hit.distance);
      if (t >= 0 && t < hit.distance - 0.01) {
        this.damageTurret(p, w.DAMAGE ?? 20, now);
        return true;
      }
    }
    if (!hit.player) {
      // Pencere camı (shot: true): mermi çarpınca kırılır
      for (const gl of g.glass ?? []) {
        if (!gl.shot || this.brokenSet.has(gl.id)) continue;
        const pt = hit.point;
        const e = 0.08;
        if (pt[0] >= gl.min[0] - e && pt[0] <= gl.max[0] + e && pt[1] >= gl.min[1] - e && pt[1] <= gl.max[1] + e && pt[2] >= gl.min[2] - e && pt[2] <= gl.max[2] + e) {
          this.brokenSet.add(gl.id);
          this.brokenVer++;
          this.broken.set(gl.id, now + GLASS.RESPAWN);
          this.room.emit(MSG.GADGET_FX, { k: 'glass', id: gl.id });
          this.broadcast();
          return true;
        }
      }
      for (const v of g.vending ?? []) {
        const min = v.min.map((c) => c - 0.08);
        const max = v.max.map((c) => c + 0.08);
        const pt = hit.point;
        if (pt[0] >= min[0] && pt[0] <= max[0] && pt[1] >= min[1] && pt[1] <= max[1] && pt[2] >= min[2] && pt[2] <= max[2]) {
          this.vend(v, now);
          return true;
        }
      }
    }
    return false;
  }

  /** Patlama: yakındaki camları kırar, tarete hasar verir */
  onExplosion(center, radius, attacker, dmg, now) {
    const g = this.g;
    let changed = false;
    for (const gl of g.glass ?? []) {
      if (this.brokenSet.has(gl.id)) continue;
      const cx = Math.max(gl.min[0], Math.min(center[0], gl.max[0]));
      const cy = Math.max(gl.min[1], Math.min(center[1], gl.max[1]));
      const cz = Math.max(gl.min[2], Math.min(center[2], gl.max[2]));
      if (Math.hypot(cx - center[0], cy - center[1], cz - center[2]) < radius * 0.8 + 0.5) {
        this.brokenSet.add(gl.id);
        this.brokenVer++;
        this.broken.set(gl.id, now + GLASS.RESPAWN);
        this.room.emit(MSG.GADGET_FX, { k: 'glass', id: gl.id });
        changed = true;
      }
    }
    for (const r of [...this.robots.values()]) {
      const d = Math.hypot(r.pos[0] - center[0], r.pos[1] + 0.75 - center[1], r.pos[2] - center[2]);
      if (d < radius) this.damageRobot(r, attacker, Math.round(dmg * (1 - d / radius)) + 10, now);
    }
    if (g.turret && now >= this.turret.downUntil) {
      const d = Math.hypot(g.turret.c[0] - center[0], g.turret.c[1] - center[1], g.turret.c[2] - center[2]);
      if (d < radius) this.damageTurret(attacker, Math.round(dmg * (1 - d / radius)) + 20, now);
    }
    if (changed) this.broadcast();
  }

  damageTurret(by, dmg, now) {
    const tu = this.turret;
    tu.hp -= dmg;
    if (tu.hp > 0) {
      by.socket.emit(MSG.HIT, { v: 'turret', d: dmg, h: false, k: false, pt: this.g.turret.c });
      this.dirty = true;
      return;
    }
    tu.hp = TURRET.HP;
    tu.downUntil = now + TURRET.RESPAWN;
    tu.team = null;
    tu.byId = null;
    tu.byName = null;
    tu.until = 0;
    by.socket.emit(MSG.HIT, { v: 'turret', d: dmg, h: false, k: true, pt: this.g.turret.c });
    this.room.emit(MSG.GADGET_FX, { k: 'turret_down', by: by.id, n: by.name });
    this.broadcast();
  }

  vend(v, now) {
    if (now < (this.vendNext.get(v.id) ?? 0)) return;
    this.vendNext.set(v.id, now + VEND.COOLDOWN);
    const r = this.room;
    const d = { id: r.nextDropId++, p: v.out.map(r2), until: now + VEND.LIFE, k: 'hp' };
    r.drops.set(d.id, d);
    r.emit(MSG.DROP, { id: d.id, p: d.p, k: 'hp' });
    r.emit(MSG.GADGET_FX, { k: 'vend', id: v.id });
  }

  // ---------------- Hack terminali ----------------

  onInteract(p, d) {
    const term = this.g.terminal;
    if (!term || !p.alive) return;
    if (d?.on) {
      if (Math.hypot(p.pos[0] - term.c[0], p.pos[2] - term.c[2]) < TURRET.HACK_R + 0.6 && !this.hackers.has(p.id)) this.hackers.set(p.id, Date.now());
    } else this.hackers.delete(p.id);
  }

  updateHack(now) {
    const term = this.g.terminal;
    if (!term) return;
    for (const [id, at] of this.hackers) {
      const p = this.room.players.get(id);
      if (!p || !p.alive || Math.hypot(p.pos[0] - term.c[0], p.pos[2] - term.c[2]) > TURRET.HACK_R + 0.8 || this.emp.on) {
        this.hackers.delete(id);
        continue;
      }
      if (now - at < TURRET.HACK_TIME) continue;
      this.hackers.delete(id);
      const tu = this.turret;
      tu.team = this.room.ffa ? null : p.team;
      tu.byId = p.id;
      tu.byName = p.name;
      tu.until = now + TURRET.HACK_FOR;
      this.holo = p.name;
      this.room.emit(MSG.GADGET_FX, { k: 'hack', by: p.id, n: p.name, team: p.team });
      this.broadcast();
    }
  }

  // ---------------- Döngü ----------------

  tick(now, prev) {
    const room = this.room;
    const map = room.map;
    const g = this.g;
    const playing = room.state === 'playing';

    // Botlar: platform / bant taşır, portal ışınlar (gerçek oyuncular kendini istemcide taşır)
    for (const p of room.players.values()) {
      if (!p.bot || !p.alive) continue;
      const c = carryOf(map, p.pos, prev, now);
      if (c) {
        p.pos[0] += c[0];
        p.pos[1] += c[1];
        p.pos[2] += c[2];
      }
      const pt = portalAt(map, p.pos);
      if (pt) {
        p.pos = pt.to.slice();
        p.yaw = pt.yaw;
        p.bot.onSpawn();
        room.emit(MSG.GADGET_FX, { k: 'portal', id: pt.id, by: p.id });
      }
    }

    // EMP
    if (g.emp && playing) {
      const w = empWindow(room.countdownEnd, now);
      if (w.on !== this.emp.on || w.warn !== this.emp.warn) {
        const was = this.emp.on;
        this.emp = { on: w.on, warn: w.warn, end: w.end ?? 0 };
        if (w.on && !was) room.emit(MSG.GADGET_FX, { k: 'emp' });
        this.dirty = true;
      }
    }

    // Üretim hatası alarmı: robotlar çıkar, süre bitince kapanırlar
    if (g.alarm && playing) {
      const w = alarmWindow(room.countdownEnd, now);
      if (w.on && !this.alarm.on) this.startAlarm(now, w.end);
      else if (!w.on && this.alarm.on) this.stopAlarm();
    }

    // Kırık camların onarımı
    for (const [id, at] of this.broken) {
      if (now < at) continue;
      // Camın olduğu yerde oyuncu varsa biraz bekle (içine gömülmesin)
      const gl = g.glass.find((x) => x.id === id);
      const busy = [...room.players.values()].some((p) => p.alive && inBox({ min: [gl.min[0], gl.min[1] - 1.8, gl.min[2]], max: gl.max }, p.pos));
      if (busy) continue;
      this.broken.delete(id);
      this.brokenSet.delete(id);
      this.brokenVer++;
      this.dirty = true;
    }

    // Hack süresi doldu
    const tu = this.turret;
    if (tu.until && now >= tu.until) {
      tu.until = 0;
      tu.team = null;
      tu.byId = null;
      tu.byName = null;
      this.holo = null;
      this.dirty = true;
    }

    if (playing) {
      this.updateHack(now);
      this.updateArms(now);
      if (room.state === 'playing') this.updateLasers(now);
      if (room.state === 'playing') this.updateMech(now);
      if (room.state === 'playing') this.updateTurret(now);
      if (room.state === 'playing') this.updateRobots(now, prev);
    }
    if (this.dirty) this.broadcast();
  }

  /** Ortam hasarı: hasar veren yok (kurban kendine), kill akışında silah adı düzeneğin adı */
  hurt(v, dmg, kind, now, from) {
    if (!v.alive) return;
    this.room.applyDamage(v, v, false, null, now, dmg, kind, from ?? v.pos);
  }

  updateArms(now) {
    for (const a of this.g.arms ?? []) {
      const st = armState(a, now);
      if (!st.slam) continue;
      const cyc = armCycle(a, now);
      for (const p of this.room.players.values()) {
        if (!p.alive || p.isDecoy) continue;
        if (Math.abs(p.pos[0] - a.x) > ARM.R || Math.abs(p.pos[2] - a.z) > ARM.R || p.pos[1] > a.floor + 1.2 || p.pos[1] < a.floor - 0.6) continue;
        const key = `${p.id}:${a.id}`;
        if (this.armHits.get(key) === cyc) continue;
        this.armHits.set(key, cyc);
        this.hurt(p, ARM.DAMAGE, 'arm', now, [a.x, a.top, a.z]);
        if (this.room.state === 'ended') return;
      }
    }
  }

  updateLasers(now) {
    for (const l of this.g.lasers ?? []) {
      if (!laserOn(l, now, this.emp.on)) continue;
      for (const p of this.room.players.values()) {
        if (!p.alive || !inBox(l, p.pos)) continue;
        if (now < (this.laserNext.get(p.id) ?? 0)) continue;
        this.laserNext.set(p.id, now + LASER.TICK);
        this.hurt(p, LASER.DAMAGE, 'laser', now);
        if (this.room.state === 'ended') return;
      }
    }
  }

  updateMech(now) {
    const mech = this.g.mech;
    if (!mech || !this.wakeAt || now < this.wakeAt) return;
    if (!this.mechAwake) {
      this.mechAwake = true;
      this.room.emit(MSG.GADGET_FX, { k: 'mech' });
    }
    const s = mechState(mech, now, this.wakeAt);
    const feet = mechFeet(s);
    // Adım yere indi: inen ayağın çevresindekiler ezilir
    if (s.step !== this.stompStep && s.phase > 0.9) {
      this.stompStep = s.step;
      const swing = s.step % 2 === 0 ? 0 : 1;
      const [fx, fz] = feet[swing];
      this.room.emit(MSG.GADGET_FX, { k: 'stomp', p: [r2(fx), 0, r2(fz)] });
      for (const p of this.room.players.values()) {
        if (!p.alive || p.pos[1] > 1.5) continue;
        const d = Math.hypot(p.pos[0] - fx, p.pos[2] - fz);
        if (d < MECH.STOMP_R) this.hurt(p, d < MECH_SHAPE.LEG_W ? 200 : MECH.STOMP, 'mech', now, [fx, 2, fz]);
        if (this.room.state === 'ended') return;
      }
    }
  }

  updateTurret(now) {
    const g = this.g;
    const tu = this.turret;
    if (!g.turret || now < tu.downUntil || this.emp.on || now < tu.nextShot) return;
    const c = g.turret.c;
    const owner = tu.byId ? this.room.players.get(tu.byId) : null;
    let best = null;
    let bd = TURRET.RANGE;
    for (const p of this.room.players.values()) {
      if (!p.alive || !inBox(g.turret.area, p.pos, 1.8, 0.6)) continue;
      if (now < p.protectedUntil) continue;
      if (p === owner || (tu.team && p.team === tu.team)) continue; // hackleyen odadan çıksa da takımına ateş etmez
      const chest = [p.pos[0], p.pos[1] + 1.0, p.pos[2]];
      const dv = [chest[0] - c[0], chest[1] - c[1], chest[2] - c[2]];
      const dist = Math.hypot(...dv);
      if (dist >= bd || dist < 0.1) continue;
      const dir = dv.map((x) => x / dist);
      const los = castShot(c, dir, this.room.solidsAt(now), [], dist);
      if (los.distance < dist - 0.1) continue;
      best = { p, chest, dist };
      bd = dist;
    }
    if (!best) {
      if (tu.aim) {
        tu.aim = null;
      }
      return;
    }
    tu.nextShot = now + TURRET.INTERVAL;
    tu.aim = best.p.id;
    this.room.emit(MSG.SHOT, { id: 'turret', o: c, e: best.chest.map(r2), w: 'turret' });
    const attacker = owner && owner.alive !== undefined && this.room.players.has(owner.id) ? owner : best.p;
    this.room.applyDamage(attacker, best.p, false, best.chest.map(r2), now, TURRET.DAMAGE, 'turret', c);
  }

  // ---------------- Üretim hatası alarmı: robotlar ----------------

  robotList() {
    return { r: [...this.robots.values()].map((r) => [r.id, r2(r.pos[0]), r2(r.pos[2]), Math.round(r.yaw * 100) / 100, r.hp, this.emp.on ? 0 : 1]) };
  }

  startAlarm(now, end) {
    this.alarm = { on: true, end };
    for (const [x, z] of this.g.alarm.spawns) {
      const id = this.nextRid++;
      this.robots.set(id, { id, pos: [x, 0, z], yaw: 0, hp: ALARM.HP, path: null, repathAt: 0, nextShot: now + 1500 + Math.random() * 800 });
    }
    this.room.emit(MSG.GADGET_FX, { k: 'alarm' });
    this.room.emit(MSG.ROBOTS, this.robotList());
    this.dirty = true;
  }

  stopAlarm() {
    this.alarm = { on: false, end: 0 };
    for (const r of this.robots.values()) this.room.emit(MSG.GADGET_FX, { k: 'robot_die', id: r.id, p: r.pos.map(r2), off: 1 });
    this.robots.clear();
    this.room.emit(MSG.ROBOTS, { r: [] });
    this.dirty = true;
  }

  damageRobot(r, by, dmg, now) {
    if (!this.robots.has(r.id)) return;
    r.hp -= dmg;
    const killed = r.hp <= 0;
    by.socket.emit(MSG.HIT, { v: 'robot', d: dmg, h: false, k: killed, pt: [r2(r.pos[0]), 1, r2(r.pos[2])] });
    if (!killed) return;
    this.robots.delete(r.id);
    this.room.emit(MSG.GADGET_FX, { k: 'robot_die', id: r.id, p: r.pos.map(r2), by: by.id, n: by.name });
    // Hurdaya çıkan robot mermi kutusu düşürür
    const room = this.room;
    if (!room.gun) {
      const d = { id: room.nextDropId++, p: [r2(r.pos[0]), 0, r2(r.pos[2])], until: now + 25000 };
      room.drops.set(d.id, d);
      room.emit(MSG.DROP, { id: d.id, p: d.p });
    }
    room.emit(MSG.ROBOTS, this.robotList());
  }

  updateRobots(now, prev) {
    if (!this.robots.size) return;
    const room = this.room;
    const dt = Math.min(0.1, (now - prev) / 1000);
    const solids = room.solidsAt(now);
    const grid = gridFor(room.mapId, room.map, room.solids);
    for (const r of this.robots.values()) {
      if (this.emp.on) continue; // EMP: robotlar donar
      // Hedef: en yakın canlı oyuncu (takım fark etmez)
      let best = null;
      let bd = Infinity;
      for (const p of room.players.values()) {
        if (!p.alive || p.pos[1] > 3 || now < p.protectedUntil) continue;
        const d = Math.hypot(p.pos[0] - r.pos[0], p.pos[2] - r.pos[2]);
        if (d < bd && d < ALARM.SIGHT * 2) {
          bd = d;
          best = p;
        }
      }
      if (!best) continue;
      const eye = [r.pos[0], 1.0, r.pos[2]];
      const chest = [best.pos[0], best.pos[1] + 1.0, best.pos[2]];
      const dv = [chest[0] - eye[0], chest[1] - eye[1], chest[2] - eye[2]];
      const dist = Math.hypot(...dv);
      const dir = dv.map((x) => x / (dist || 1));
      const see = dist < ALARM.SIGHT && castShot(eye, dir, solids, [], dist).distance >= dist - 0.2;
      // Ateş
      if (see && dist < ALARM.RANGE && now >= r.nextShot) {
        r.nextShot = now + ALARM.INTERVAL;
        const hitIt = Math.random() < ALARM.ACCURACY;
        const end = hitIt ? chest : [chest[0] + (Math.random() - 0.5) * 2, chest[1] + Math.random(), chest[2] + (Math.random() - 0.5) * 2];
        room.emit(MSG.SHOT, { id: 'robot', o: eye.map(r2), e: end.map(r2), w: 'robot' });
        if (hitIt) room.applyDamage(best, best, false, chest.map(r2), now, ALARM.DAMAGE, 'robot', eye);
        if (room.state === 'ended') return;
      }
      // Hareket: görüyorsa ve yakınsa durup ateş eder, değilse yol bulup yaklaşır
      r.yaw = Math.atan2(best.pos[0] - r.pos[0], best.pos[2] - r.pos[2]);
      if (see && dist < 7) continue;
      if (!r.path || now > r.repathAt) {
        r.path = findPath(grid, r.pos, best.pos, room.solids);
        r.repathAt = now + 1200 + Math.random() * 400;
      }
      let tx = best.pos[0];
      let tz = best.pos[2];
      if (r.path && r.path.length) {
        while (r.path.length > 1 && Math.hypot(r.path[0][0] - r.pos[0], r.path[0][1] - r.pos[2]) < 0.8) r.path.shift();
        let k = 0;
        for (let i = Math.min(r.path.length - 1, 4); i > 0; i--) {
          if (lineOk(grid, r.pos[0], r.pos[2], r.path[i][0], r.path[i][1])) {
            k = i;
            break;
          }
        }
        [tx, tz] = r.path[k];
      }
      const mx = tx - r.pos[0];
      const mz = tz - r.pos[2];
      const ml = Math.hypot(mx, mz);
      if (ml < 0.05) continue;
      const step = Math.min(ml, ALARM.SPEED * dt);
      const nx = r.pos[0] + (mx / ml) * step;
      const nz = r.pos[2] + (mz / ml) * step;
      const free = (x, z) => !hitsBody(solids, x, 0, z) && ![...this.robots.values()].some((o) => o !== r && Math.hypot(o.pos[0] - x, o.pos[2] - z) < ALARM.R * 2);
      if (free(nx, nz)) {
        r.pos[0] = nx;
        r.pos[2] = nz;
      } else if (free(nx, r.pos[2])) r.pos[0] = nx;
      else if (free(r.pos[0], nz)) r.pos[2] = nz;
      r.yaw = Math.atan2(mx, mz);
    }
    if (now - this.robotSent >= 100) {
      this.robotSent = now;
      room.emit(MSG.ROBOTS, this.robotList());
    }
  }
}
