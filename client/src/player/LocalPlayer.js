import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { PLAYER, FLAG, ADS, PAD, padSteer, HOOK, SLIDE, MANTLE } from "@comic-strike/shared/constants.js";
import { resolvePlayers } from "@comic-strike/shared/collision.js";

const _to = new THREE.Vector3();
const CENTER = PLAYER.HEIGHT / 2; // kapsül merkezi, ayak noktasından yukarı
const HALF = PLAYER.HEIGHT / 2 - PLAYER.RADIUS;
const C_CENTER = PLAYER.CROUCH_HEIGHT / 2;
const C_HALF = PLAYER.CROUCH_HEIGHT / 2 - PLAYER.RADIUS;
const _up = { x: 0, y: 1, z: 0 };
const BASE_SENS = 0.0022;
// Karakter kontrolcüsü sadece haritayla çarpışır; oyuncular shared/collision.js ile çözülür (itme yumuşak olsun)
const MAP_ONLY = ((0xffff << 16) | 0x0001) >>> 0;
const _me = { id: "me", x: 0, y: 0, z: 0, h: PLAYER.HEIGHT };
const _push = { x: 0, z: 0, lift: null, touching: 0 };

/**
 * Yerel oyuncu: Rapier kinematik karakter kontrolcüsü ile hareket.
 * Hareket istemcide anında hesaplanır (client prediction); sunucu kontrol eder ve gerekirse düzeltir.
 */
export class LocalPlayer {
  constructor(physics) {
    this.physics = physics;
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(HALF, PLAYER.RADIUS).setTranslation(0, 50, 0),
    );
    this.kcc = physics.world.createCharacterController(0.02);
    this.kcc.enableAutostep(0.45, 0.2, false);
    this.kcc.enableSnapToGround(0.3);
    this.kcc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.kcc.setSlideEnabled(true);

    this.position = new THREE.Vector3(0, 50, 0); // ayak noktası
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.grounded = false;
    this.moving = false;
    this.running = false;
    this.crouching = false;
    this.crouchT = 0; // 0 ayakta, 1 çömelmiş (göz yüksekliği yumuşak geçiş)
    this.speedMult = 1; // elindeki silaha göre (AWP yavaşlatır)
    this.traction = 1; // haritaya göre zemin tutuşu (buz < 1)
    this.gravity = 1; // haritaya göre yerçekimi çarpanı (uzay istasyonunda düşük)
    this.scoped = false; // AWP dürbünü
    this.aiming = false; // sağ tık nişan (diğer silahlar)
    this.stamina = PLAYER.STAMINA_MAX;
    this.exhausted = false; // stamina bitti: MIN_TO_SPRINT'e kadar koşulamaz
    this.airTime = 0; // kaç saniyedir yere değmiyor (basamak/kaldırım titremesini süzmek için)
    this.pads = []; // haritanın zıplama pedleri
    this.padFlight = false; // pedden fırlatıldı, henüz yere inmedi (düşme hasarı yok)
    this.padAt = 0;
    this.onPad = null; // fırlatılınca çağrılır (ses)
    this.landed = 0; // bu karede yere sert çarptıysa çarpma hızı (m/s), Game okuyup sıfırlar
    this.limit = null; // haritanın iç sınırı {x0, x1, z0, z1} (bkz. setLimit)
    this.hook = null; // kancayla çekiliyorsa {p, until, best, stuck}
    this.hookFlight = false; // kancadan ayrıldı, henüz yere inmedi (düşme hasarı yok)
    this.onHookEnd = null;
    this.others = []; // diğer oyuncular: [{id, x, y, z, h, friend, solid}] (Game.updateBodies doldurur)
    this.frozen = false; // donmuşken başkası beni itemez
    this.noSprint = false; // tetik basılı: koşu kesilir (silah koşarken ateş etmez)
    this.slide = null; // kayma: { t, x, z, v }
    this.slideReady = 0;
    this.crouchHeld = false;
    this.crouchLock = false; // kaymadan zıplandı: tuş basılı kalsa da yere inene kadar çömelinmez
    this.mantle = null; // engele tırmanma: { y, x, z, t }
    this.takeoffY = 0; // yerden en son kesildiği yükseklik
    this.onSlide = null;
    this.onMantle = null;
  }

  /**
   * Oyun mantığı için "yerde mi": fizik motoru basamak, kaldırım ve duvar diplerinde tek tük karelerde
   * yerden kesilmiş sayabiliyor. Bu da nişan dağılmasını ve silah pozunu titretiyordu.
   * Gerçekten havada sayılmak için: zıplama/ped (yukarı hız) ya da 0.15 sn'den uzun yerden kesilme.
   */
  get onGround() {
    return (
      this.grounded ||
      (this.airTime < 0.15 && this.velocity.y < 2 && !this.padFlight)
    );
  }

  get center() {
    return this.crouching ? C_CENTER : CENTER;
  }

  setCrouch(on) {
    if (on === this.crouching) return;
    if (!on) {
      // Kalkmadan önce başın üstünde yer var mı?
      const head = {
        x: this.position.x,
        y: this.position.y + PLAYER.CROUCH_HEIGHT - 0.05,
        z: this.position.z,
      };
      if (
        this.physics.raycast(
          head,
          _up,
          PLAYER.HEIGHT - PLAYER.CROUCH_HEIGHT + 0.1,
          this.collider,
        )
      )
        return;
    }
    this.crouching = on;
    this.collider.setHalfHeight(on ? C_HALF : HALF);
    this.collider.setTranslation({
      x: this.position.x,
      y: this.position.y + this.center,
      z: this.position.z,
    });
  }

  teleport(p, yaw) {
    this.position.set(p[0], p[1], p[2]);
    if (this.crouching) {
      this.crouching = false;
      this.collider.setHalfHeight(HALF);
    }
    this.crouchT = 0;
    this.crouchLock = false;
    this.slide = null;
    this.mantle = null;
    this.hook = null;
    this.takeoffY = p[1];
    this.collider.setTranslation({ x: p[0], y: p[1] + CENTER, z: p[2] });
    this.velocity.set(0, 0, 0);
    this.landed = 0;
    this.padFlight = false;
    this.hookFlight = false;
    if (yaw !== undefined) {
      this.yaw = yaw;
      this.pitch = 0;
    }
  }

  /** Sunucunun küçük konum düzeltmesi: yer değişir, duruş (çömelme) bozulmaz */
  place(p) {
    this.position.set(p[0], p[1], p[2]);
    this.collider.setTranslation({ x: p[0], y: p[1] + this.center, z: p[2] });
    this.velocity.set(0, 0, 0);
    this.slide = this.mantle = null;
    this.takeoffY = p[1];
  }

  /** Maç bitti: olduğu yerde dur (adım sesi, salınım ve kayma sürmesin) */
  halt() {
    this.velocity.set(0, 0, 0);
    this.slide = this.mantle = this.hook = null;
    this.moving = this.running = false;
  }

  /** Hareketli zemin (tren) oyuncuyu dx kadar taşır */
  shift(dx) {
    this.position.x += dx;
    this.collider.setTranslation({ x: this.position.x, y: this.position.y + this.center, z: this.position.z });
  }

  /** Hareketli platform / yürüyen bant oyuncuyu üç eksende taşır */
  shift3(dx, dy, dz) {
    this.position.x += dx;
    this.position.y += dy;
    this.position.z += dz;
    this.collider.setTranslation({ x: this.position.x, y: this.position.y + this.center, z: this.position.z });
  }

  /** Kancayı point noktasına at: oyuncu oraya çekilir */
  startHook(point) {
    this.hook = { p: new THREE.Vector3(point.x, point.y, point.z), until: performance.now() + HOOK.MAX_TIME, best: Infinity, stuck: 0 };
    this.grounded = false;
    this.padFlight = false;
    this.mantle = null;
  }

  /** Kancayı bırak. hop: uca varınca / zıplayarak ayrılınca yukarı sıçra (çatıya çıkabilmek için) */
  endHook(hop = false) {
    if (!this.hook) return;
    const up = this.hook.p.y > this.position.y + 0.8;
    this.hook = null;
    this.hookFlight = true;
    const v = this.velocity;
    const flat = Math.hypot(v.x, v.z);
    if (flat > HOOK.RELEASE_SPEED) {
      v.x *= HOOK.RELEASE_SPEED / flat;
      v.z *= HOOK.RELEASE_SPEED / flat;
    }
    v.y = hop && up ? HOOK.HOP : Math.min(v.y, HOOK.HOP);
    this.onHookEnd?.();
  }

  /** Kanca çekişi: hızı uca doğru çevir; varınca, süre dolunca ya da takılınca bırak */
  updateHook(dt, input, enabled) {
    const h = this.hook;
    const to = _to.set(h.p.x - this.position.x, h.p.y - (this.position.y + this.center), h.p.z - this.position.z);
    const dist = to.length();
    if (dist < h.best - 0.15) {
      h.best = dist;
      h.stuck = 0;
    } else h.stuck += dt;
    const jump = enabled && input.pressed('Space');
    if (jump || dist < HOOK.ARRIVE || h.stuck > 0.3 || performance.now() > h.until) return this.endHook(jump || dist < HOOK.ARRIVE || h.stuck > 0.3);
    to.multiplyScalar(HOOK.SPEED / dist);
    this.velocity.lerp(to, Math.min(1, dt * 12));
  }

  get sliding() {
    return !!this.slide;
  }

  /** Koşarken çömelme tuşu: hızlı kayma. Yana az dönülür; zıplama kaymayı keser ve hızı korur. */
  updateSlide(dt, key, input, enabled) {
    const now = performance.now();
    const v = this.velocity;
    const flat = Math.hypot(v.x, v.z);
    const pressed = key && !this.crouchHeld;
    this.crouchHeld = key;
    if (!this.slide) {
      if (!pressed || !this.running || !this.onGround || flat < 6.4 || now < this.slideReady || this.hook || this.scoped) return;
      this.slide = { t: 0, x: v.x / flat, z: v.z / flat };
      this.stamina = Math.max(0, this.stamina - SLIDE.STAMINA);
      this.onSlide?.();
    }
    const s = this.slide;
    s.t += dt * 1000;
    const jump = enabled && input.pressed("Space");
    if (jump || this.hook || !enabled || s.t > SLIDE.MS || (!key && s.t > SLIDE.MIN_MS) || (s.t > 120 && flat < 2.5)) {
      this.slide = null;
      this.slideReady = now + SLIDE.COOLDOWN;
      if (jump) {
        this.setCrouch(false); // altta zıplama koşulu ayakta olmayı ister
        this.crouchLock = !this.crouching;
      }
      return;
    }
    // Yön: bakışa göre ileri doğru yavaşça döner
    const steer = Math.min(1, SLIDE.STEER * dt);
    s.x += (-Math.sin(this.yaw) - s.x) * steer * 0.6;
    s.z += (-Math.cos(this.yaw) - s.z) * steer * 0.6;
    const l = Math.hypot(s.x, s.z) || 1;
    s.x /= l;
    s.z /= l;
    const k = s.t / SLIDE.MS;
    const top = SLIDE.SPEED * Math.min(1, 0.55 + this.speedMult * 0.45);
    const speed = top + (PLAYER.CROUCH_SPEED * 1.3 - top) * k * k * (3 - 2 * k);
    if (this.onGround) {
      v.x = s.x * speed;
      v.z = s.z * speed;
    }
  }

  /** Önümüzde tırmanılabilir bir kenar var mı: göğüs hizasında duvar, üstünde duracak yer */
  tryMantle() {
    if (this.grounded || this.crouching || this.velocity.y > 5.2 || this.velocity.y < -7) return;
    const { x, y, z } = this.position;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const P = this.physics;
    const reach = PLAYER.RADIUS + MANTLE.REACH * 0.6;
    const wall = P.raycast({ x, y: y + 0.35, z }, { x: fx, y: 0, z: fz }, reach, this.collider);
    if (!wall || Math.abs(wall.normal.y) > 0.5) return;
    const d = wall.distance + 0.22;
    const tx = x + fx * d;
    const tz = z + fz * d;
    const from = MANTLE.MAX + 0.35;
    // Yukarıda boşluk olmalı; sonra yukarıdan aşağı bakıp kenarın üstünü bul
    if (P.raycast({ x, y: y + 1.2, z }, _up, Math.max(0.1, from - 1.2), this.collider)) return;
    if (P.raycast({ x, y: y + from, z }, { x: fx, y: 0, z: fz }, d, this.collider)) return;
    const top = P.raycast({ x: tx, y: y + from, z: tz }, { x: 0, y: -1, z: 0 }, from, this.collider);
    if (!top || top.normal.y < 0.7) return;
    const ty = y + from - top.distance;
    const rise = ty - y;
    if (rise < MANTLE.MIN || rise > MANTLE.MAX || ty - this.takeoffY > MANTLE.TOTAL) return;
    if (P.raycast({ x: tx, y: ty + 0.1, z: tz }, _up, PLAYER.HEIGHT, this.collider)) return; // ayakta sığmaz
    this.mantle = { y: ty + 0.06, x: fx, z: fz, t: 0 };
    this.padFlight = this.hookFlight = false;
    this.onMantle?.();
  }

  updateMantle(dt) {
    const m = this.mantle;
    m.t += dt;
    const left = m.y - this.position.y;
    if (m.t > 0.55 || left < 0.02) {
      this.mantle = null;
      this.velocity.set(m.x * 3.6, Math.min(this.velocity.y, 1.2), m.z * 3.6);
      return;
    }
    this.velocity.set(m.x * (left < 0.35 ? 2.6 : 0.4), MANTLE.SPEED * Math.min(1, 0.45 + left), m.z * (left < 0.35 ? 2.6 : 0.4));
  }

  resetStamina() {
    this.stamina = PLAYER.STAMINA_MAX;
    this.exhausted = false;
  }

  look(dx, dy, sensitivity) {
    const s = BASE_SENS * sensitivity;
    this.yaw -= dx * s;
    this.pitch -= dy * s;
    this.clampPitch();
  }

  clampPitch() {
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
  }

  get flags() {
    return (
      (this.moving ? FLAG.MOVING : 0) |
      (this.running ? FLAG.RUNNING : 0) |
      (this.onGround ? 0 : FLAG.AIR) |
      (this.crouching ? FLAG.CROUCH : 0) |
      (this.scoped || this.aiming ? FLAG.SCOPED : 0)
    );
  }

  update(dt, input, enabled) {
    let fwd = 0;
    let side = 0;
    if (enabled) {
      fwd = (input.down("KeyW") ? 1 : 0) - (input.down("KeyS") ? 1 : 0);
      side = (input.down("KeyD") ? 1 : 0) - (input.down("KeyA") ? 1 : 0);
    }
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // ileri = (-sin, -cos), sağ = (cos, -sin)
    let wx = -sin * fwd + cos * side;
    let wz = -cos * fwd - sin * side;
    const len = Math.hypot(wx, wz);
    if (len > 0) {
      wx /= len;
      wz /= len;
    }

    const crouchKey =
      enabled &&
      (input.down("ControlLeft") ||
        input.down("ControlRight") ||
        input.down("KeyC"));
    this.updateSlide(dt, crouchKey, input, enabled);
    if (!crouchKey) this.crouchLock = false;
    this.setCrouch((crouchKey && !this.crouchLock) || !!this.slide);
    this.crouchT +=
      ((this.crouching ? 1 : 0) - this.crouchT) * Math.min(1, dt * 14);
    // Hızlı koşu (Shift): sadece ileri/yana giderken; nişan alırken veya çömelirken koşulmaz
    const wantRun =
      enabled &&
      fwd >= 0 &&
      len > 0 &&
      !this.crouching &&
      !this.scoped &&
      !this.aiming &&
      !this.noSprint &&
      (input.down("ShiftLeft") || input.down("ShiftRight"));
    this.running = wantRun && !this.exhausted && this.stamina > 0;
    // Stamina: koşarken azalır, dururken hızlı, yürürken yavaş dolar
    if (this.running) {
      this.stamina = Math.max(0, this.stamina - PLAYER.STAMINA_DRAIN * dt);
      if (this.stamina <= 0) this.exhausted = true;
    } else {
      const regen =
        len > 0 ? PLAYER.STAMINA_REGEN_MOVE : PLAYER.STAMINA_REGEN_IDLE;
      this.stamina = Math.min(PLAYER.STAMINA_MAX, this.stamina + regen * dt);
      if (this.stamina >= PLAYER.STAMINA_MIN_TO_SPRINT) this.exhausted = false;
    }
    let speed = this.running ? PLAYER.RUN_SPEED : PLAYER.WALK_SPEED;
    if (this.crouching) speed = PLAYER.CROUCH_SPEED;
    else if (this.scoped) speed *= 0.55;
    else if (this.aiming) speed *= ADS.SPEED_MULT;
    speed *= this.speedMult;

    const ground = this.onGround;
    if (!this.hook && !this.slide && !this.mantle && (ground || len > 0)) {
      if (!ground && this.padFlight) {
        // Pedden uçarken tuşlar hızı kesmez, yalnızca yönü büker (hedefe ulaşsın)
        [this.velocity.x, this.velocity.z] = padSteer(this.velocity.x, this.velocity.z, wx * speed, wz * speed, dt);
      } else {
        // Havada az kontrol
        const k = Math.min(1, (ground ? 14 * this.traction : 2.5) * dt);
        this.velocity.x += (wx * speed - this.velocity.x) * k;
        this.velocity.z += (wz * speed - this.velocity.z) * k;
      }
    }

    // Zıplama pedi: üstüne basınca fırlat
    if (
      !this.hook &&
      enabled &&
      ground &&
      this.pads.length &&
      performance.now() - this.padAt > PAD.COOLDOWN
    ) {
      for (const pad of this.pads) {
        if (
          Math.hypot(this.position.x - pad.c[0], this.position.z - pad.c[2]) <
            pad.r &&
          Math.abs(this.position.y - pad.c[1]) < 0.45
        ) {
          this.velocity.set(pad.v[0], pad.v[1], pad.v[2]);
          this.grounded = false;
          this.padFlight = true;
          this.padAt = performance.now();
          this.onPad?.();
          break;
        }
      }
    }

    if (
      !this.hook &&
      enabled &&
      ground &&
      this.velocity.y <= 0.5 &&
      !this.crouching &&
      !this.mantle &&
      input.pressed("Space")
    ) {
      this.stamina = Math.max(0, this.stamina - PLAYER.STAMINA_JUMP);
      this.velocity.y = PLAYER.JUMP_VELOCITY;
      this.grounded = false;
    }
    if (this.hook) this.updateHook(dt, input, enabled);
    if (enabled && !this.hook && !this.mantle && fwd > 0 && input.down("Space")) this.tryMantle();
    if (this.mantle) this.updateMantle(dt);
    else if (!this.hook) this.velocity.y -= PLAYER.GRAVITY * this.gravity * dt;

    const wasGrounded = this.grounded;
    const fallSpeed = -this.velocity.y;
    // Diğer oyuncular: içeri doğru hız kesilir, iç içeysek yumuşakça dışarı itilir. İtme de haritayla çarpışmadan
    // geçtiği için kimse duvarın içine girmez.
    _me.x = this.position.x;
    _me.y = this.position.y;
    _me.z = this.position.z;
    _me.h = this.crouching ? PLAYER.CROUCH_HEIGHT : PLAYER.HEIGHT;
    resolvePlayers(_me, this.velocity, this.others, dt, _push, this.frozen);
    const desired = {
      x: (this.velocity.x + _push.x) * dt,
      y: this.velocity.y * dt,
      z: (this.velocity.z + _push.z) * dt,
    };
    // Birinin kafasındaysak kubbe boyunca kayarak ineriz (sert sıçrama olmasın diye adım sınırlı)
    if (_push.lift !== null) desired.y = Math.max(desired.y, Math.min(_push.lift - this.position.y, 3 * dt));
    this.kcc.computeColliderMovement(this.collider, desired, undefined, MAP_ONLY);
    const mv = this.kcc.computedMovement();
    const t = this.collider.translation();
    let nx = t.x + mv.x;
    const ny = t.y + mv.y;
    let nz = t.z + mv.z;
    // Kancayla sınır duvarının üstüne çıkılmaz
    const lim = this.limit;
    if (lim && ny > 3) {
      nx = Math.min(lim.x1, Math.max(lim.x0, nx));
      nz = Math.min(lim.z1, Math.max(lim.z0, nz));
    }
    this.collider.setTranslation({ x: nx, y: ny, z: nz });

    this.grounded = this.kcc.computedGrounded();
    if (this.grounded) this.takeoffY = ny - this.center;
    // Yere sert iniş → düşme hasarı için bildir
    if (!wasGrounded && this.grounded && fallSpeed > 0) {
      this.crouchLock = false;
      if (this.padFlight || this.hookFlight)
        this.padFlight = this.hookFlight = false; // pedden / kancadan inişte düşme hasarı yok
      else this.landed = Math.max(this.landed, fallSpeed);
    }
    if (this.grounded && this.velocity.y < 0) this.velocity.y = 0;
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    if (this.velocity.y > 0 && mv.y < desired.y * 0.5) this.velocity.y = 0; // tavana çarptı

    this.position.set(nx, ny - this.center, nz);
    this.moving = Math.hypot(this.velocity.x, this.velocity.z) > 0.6;
  }

  /** Sınır duvarlarının iç yüzü: yukarıdan aşılamaz (y > 3 iken uygulanır) */
  setLimit(map) {
    const B = map.bounds;
    const lim = { x0: -B.x, x1: B.x, z0: -B.z, z1: B.z };
    const R = PLAYER.RADIUS + 0.03;
    for (const b of map.boxes) {
      if (!b.solid || b.max[1] < 3 || b.min[1] > 2) continue;
      for (const [a, k] of [[0, 'x'], [2, 'z']]) {
        const e = B[k];
        // iç yüzü sınırda, kendisi dışarı uzanan duvar
        if (b.min[a] > e - 0.6 && b.min[a] < e + 0.8 && b.max[a] > e + 0.2) lim[`${k}1`] = Math.min(lim[`${k}1`], b.min[a] - R);
        if (b.max[a] < 0.6 - e && b.max[a] > -e - 0.8 && b.min[a] < -e - 0.2) lim[`${k}0`] = Math.max(lim[`${k}0`], b.max[a] + R);
      }
    }
    this.limit = lim;
  }

  eye(target) {
    const eye = PLAYER.EYE + (PLAYER.CROUCH_EYE - PLAYER.EYE) * this.crouchT;
    return target.set(this.position.x, this.position.y + eye, this.position.z);
  }
}
