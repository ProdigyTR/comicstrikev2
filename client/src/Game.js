import * as THREE from "three";
import { MSG } from "@comic-strike/shared/protocol.js";
import {
  PLAYER,
  GRENADE,
  WEAPONS,
  WEAPON_ORDER,
  SPRAY,
  CLIENT_SEND_RATE,
  INTERP_DELAY,
  TEAM_INFO,
  ADS,
  FALL,
  FLAG_STATE,
  TEAMS,
  MARK,
  HOOK,
  STREAK,
  playerScore,
  REVENGE,
  GUN_LADDER,
  isSolo,
  COLLIDE,
  ARROW,
  FLAG,
  KILLSTREAK,
} from "@comic-strike/shared/constants.js";
import { XP } from "@comic-strike/shared/ranks.js";
import { solidsOf } from "@comic-strike/shared/maps.js";
import { stepGrenade, stepRocket, steerRocket, stepArrow } from "@comic-strike/shared/grenade.js";
import { trainCarry, trainSolids } from "@comic-strike/shared/train.js";
import { leadBody, bodyDist } from "@comic-strike/shared/collision.js";
import { carryOf, gadgetSolids, portalAt, moverPos, nightLevel, TURRET, PORTAL, NIGHT } from "@comic-strike/shared/gadgets.js";
import { LocalPlayer } from "./player/LocalPlayer.js";
import { RemotePlayer } from "./player/RemotePlayer.js";
import { Weapon } from "./player/Weapon.js";
import { CameraFeel } from "./player/CameraFeel.js";
import { Steps } from "./player/Steps.js";
import { Streaks } from "./Streaks.js";
import { FinalCam } from "./FinalCam.js";
import { Effects } from "./fx/Effects.js";
import { ArrowGuide } from "./fx/ArrowGuide.js";
import { Trajectory } from "./fx/Trajectory.js";
import { Flags } from "./fx/Flags.js";
import { Drops } from "./fx/Drops.js";
import { Marks } from "./fx/Marks.js";
import { Ropes } from "./fx/Ropes.js";
import { LaserDot } from "./fx/LaserDot.js";
import { thrownMesh, arrowMesh } from "./fx/Thrown.js";
import { drawAll, showroom } from "./fx/Warmup.js";
import { Minimap } from "./ui/Minimap.js";

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const KILL_WORDS = ["KAPOW!", "BLAM!", "WHAM!", "ZAP!", "BOOM!", "POW!"];
const SLOT_KEYS = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4 };
const _yAxis = new THREE.Vector3(0, 1, 0);
const MINE_LAMP = new THREE.SphereGeometry(0.035, 8, 6);
const MINE_LAMP_ON = new THREE.MeshBasicMaterial({ color: "#ff2b2b" });
const MINE_LAMP_OFF = new THREE.MeshBasicMaterial({ color: "#4a1010" });

const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _end = new THREE.Vector3();
const _from = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, "YXZ");
const _mat = new THREE.Matrix4();

/**
 * Bir maçın istemci tarafı: yerel oyuncu, diğer oyuncular, silah, efektler, HUD ve ağ olayları.
 * Harita ve renderer maçlar arasında korunur; Game sadece maç durumunu yönetir.
 */
export class Game {
  constructor(ctx) {
    Object.assign(this, ctx); // view, physics, input, sfx, hud, net, settings, world
    this.scene = this.view.scene;
    this.camera = this.view.camera;
    this.local = new LocalPlayer(this.physics);
    this.weapon = new Weapon(this.view.aspect);
    this.view.onResize((a) => this.weapon.setAspect(a));
    // Şarjör animasyonuyla senkron sesler
    this.weapon.onReloadStep = (step) => this.sfx.reloadStep(step);
    // Boş kovan yatağın yanından fırlar, yerde seker
    const CASE = { rifle: 0.6, pistol: 0.5, shell: 1 };
    this.weapon.onEject = (pos, dir, kind) => {
      const at = this.camera.localToWorld(_tmp.copy(pos)).clone();
      const v = dir.clone().transformDirection(this.camera.matrixWorld).multiplyScalar(2 + Math.random());
      this.effects.casing(at, v, CASE[kind], this.local.position.y);
      setTimeout(() => this.active && this.sfx.shell(kind === "shell" ? 1 : 0.6), 380 + Math.random() * 90);
    };
    this.effects = new Effects(this.scene);
    // Kamera hissi (tepme, irkilme, iniş, adım) ve ayak sesleri
    this.feel = new CameraFeel();
    this.steps = new Steps(this);
    this.feel.onStep = (run, crouch) => this.steps.mine(run, crouch);
    this.streaks = new Streaks(this);
    this.local.onSlide = () => {
      this.sfx.slide(0.8);
      this.feel.land(5);
      this.lastRun = -Infinity; // kayarken ateş edilebilir
      this.slideDust = 0;
    };
    this.local.onMantle = () => {
      this.sfx.step("carpet", 0.5, true);
      this.feel.swing(-this.weapon.side, 0.6);
    };
    this.trajectory = new Trajectory(this.scene);
    this.arrowGuide = new ArrowGuide(this.scene);
    this.flags = new Flags(this.scene);
    this.drops = new Drops(this.scene);
    this.marks = new Marks(this.scene);
    this.ropes = new Ropes(this.scene);
    this.laserDot = new LaserDot(this.scene, this.weapon); // bazuka lazer noktası
    this.laser = null; // açıkken lazer noktası [x,y,z]
    this.laserPoint = new THREE.Vector3();
    this.laserSent = 0;
    this.local.onHookEnd = () => {
      this.ropes.remove(this.myId);
      this.net.emit(MSG.UNHOOK);
    };
    this.minimap = new Minimap(document.getElementById("minimap"));
    this.deathLook = new THREE.Vector3();
    this.remotes = new Map();
    this.grenades = new Map();
    this.decoys = new Map(); // sahte kopyalar
    this.raycaster = new THREE.Raycaster();
    this.active = false;
    this.final = new FinalCam(this); // maç sonu: son öldürme tekrarı
    this.reset();
    this.bindNet();
  }

  reset() {
    this.myId = null;
    this.laser = null;
    this.laserDot?.hide();
    this.team = "red";
    this.roster = new Map();
    this.alive = false;
    this.life = 0;
    this.hp = PLAYER.MAX_HP;
    this.state = "countdown";
    this.scores = { red: 0, blue: 0 };
    this.scoreLimit = 30;
    this.timeLeft = 0;
    this.timeStamp = performance.now();
    this.countdownEnd = 0;
    this.lastCount = -1;
    this.fightUntil = 0;
    this.offset = null;
    this.sendAcc = 0;
    this.deathT = 0;
    this.respawnAt = 0;
    this.killedBy = "";
    this.stats = new Map();
    this.myPing = 0;
    this.slideDust = 0;
    this.slideFov = 0;
    this.bowZoom = 0;
    this.quick = null; // V: hızlı bıçak { back, at, hit }
    this.quickNade = null; // G: hızlı bomba { back }
    this.myStreak = 0; // ölmeden yaptığım öldürme
    this.foeAim = false; // nişangâh rakibin üstünde
    this.feel?.reset();
    this.streaks?.reset();
    this.final.reset();
    this.lastSpray = -Infinity;
    this.switchBackAt = 0;
    this.chargeStart = 0; // bomba basılı tutuluyorsa başlangıç anı
    this.drawStart = 0; // yay geriliyorsa (sol tık basılı) başlangıç anı
    this.bowCancel = false; // sağ tıkla germe iptal edildi: sol tık bırakılana kadar yeniden gerilmez
    this.myFlags = 0; // sunucunun bana koyduğu durum bayrakları (yanma, zehir)
    this.statusFxT = 0; // yanan / zehirlenen oyuncuların parçacık zamanlayıcısı
    this.fov = null;
    this.protectedUntil = 0; // doğuş koruması bitiş anı (performance.now)
    this.mode = "tdm";
    this.flagState = null; // CTF: snapshot'taki bayrak durumu
    this.killerId = null; // ölüm kamerası: bizi öldüren
    this.killerHp = 0;
    this.lastMark = 0;
    this.frozenUntil = 0; // donma bitişi (performance.now)
    this.blind = null; // flaş: {until, ms, k}
    this.nextHook = 0;
    this.lastSpraySound = 0;
    this.deathInfo = null; // ölüm ekranı: {w, dist}
    this.chatting = false; // sohbet kutusu açık: hareket / ateş yok
    // Harita düzenekleri (NEO-İST Fabrika)
    this.mapState = null; // sunucudan gelen düzenek durumu (EMP, cam, taret, hack, mech)
    this.mapStateAt = 0;
    this.gadgetT = null;
    this.portalReady = 0;
    this.hackStart = 0;
    this.hackNote = 0;
    this.nearTerminal = false;
    this.termHint = false;
    this.dark = 0;
    this.glide = new THREE.Vector3(); // konum düzeltmesinden kalan kamera kayması
    // Geri tepme ve sapma (ateş ettikçe artar, bırakınca toparlanır)
    this.kickP = 0; // toparlanmayı bekleyen geri tepme (radyan)
    this.kickY = 0;
    this.shotRun = 0; // art arda atılan mermi (tepme deseni)
    this.bloom = 0; // 0..1: ateş ettikçe büyüyen sapmanın oranı
    this.lastFire = -Infinity;
    this.lastRun = -Infinity; // en son koştuğu an (SPRINT_OUT_MS)
    this.scopeAt = -Infinity; // dürbünün açıldığı an (ADS_MS)
    this.clickAt = -Infinity; // koşudan çıkarken bekletilen tık
    this.lunge = null; // bıçak atılması: { until, x, z, heavy }
  }

  // ---------------- Ağ olayları ----------------

  bindNet() {
    const on = (event, fn) =>
      this.net.on(event, (d) => this.active && fn.call(this, d));
    on(MSG.SNAPSHOT, this.onSnapshot);
    on(MSG.RESPAWN, this.onRespawn);
    on(MSG.CORRECTION, this.onCorrection);
    on(MSG.LOOK, this.onLook);
    on(MSG.RELOAD, (d) => this.remotes.get(d.id)?.onReload(d.ms));
    on(MSG.EMOTE, this.onEmote);
    on(MSG.SHOT, this.onShot);
    on(MSG.HIT, this.onHit);
    on(MSG.DAMAGED, this.onDamaged);
    on(MSG.KILL, this.onKill);
    on(MSG.LOADOUT, (d) => {
      // Silah seçimi hemen uygulandıysa yeni silahları eline al
      if (d.now && this.alive) {
        this.weapon.reset(d.ammo, d.nades, d.loadout, d.reserve);
        this.dropActions();
        this.switchBackAt = 0;
        this.sfx.draw();
      }
      this.onLoadout?.(d);
    });
    on(MSG.AMMO, (d) => {
      const w = d.w ?? this.weapon.current;
      this.weapon.ammo[w] = d.ammo;
      if (d.res !== undefined) this.weapon.reserve[w] = d.res;
      if (w === this.weapon.current) this.weapon.reloading = false;
    });
    on(MSG.GRENADE, this.onGrenade);
    on(MSG.ROCKET, this.onRocket);
    on(MSG.BOOM, this.onBoom);
    on(MSG.SPRAYED, this.onSprayed);
    on(MSG.MATCH_END, this.onMatchEnd);
    on(MSG.FLAG, this.onFlag);
    on(MSG.MARKED, this.onMarked);
    on(MSG.DROP, (d) => {
      this.drops.add(d.id, d.p, d.k);
      if (!d.n) return;
      this.sfx.quack();
      this.hud.flagNotice("ALTIN ÖRDEK ÇIKTI! IŞIĞI TAKİP ET");
    });
    on(MSG.MAP_STATE, this.onMapState);
    on(MSG.GADGET_FX, this.onGadgetFx);
    on(MSG.ROBOTS, (d) => this.world.gadgets?.setRobots(d.r));
    on(MSG.PICKUP, this.onPickup);
    on(MSG.REWARD, this.onReward);
    on(MSG.DECOY, this.onDecoy);
    on(MSG.DECOY_END, this.onDecoyEnd);
    on(MSG.GUN, this.onGun);
    on(MSG.ARROWS, (d) => {
      this.weapon.arrows = [...d.a];
      if (d.kill) {
        this.hud.flagNotice(`+${ARROW.KILL_BONUS} OK (HER TÜRDEN)`, "good");
        this.sfx.pickup();
      }
    });
    on(MSG.NOTICE, (text) => this.state !== "lobby" && this.hud.flagNotice(text, "bad"));
    on(MSG.STREAKS, (d) => this.streaks.set(d));
    on(MSG.STREAK, (d) => this.streaks.onUsed(d));
    on(MSG.SHOUT, this.onShout);
    on(MSG.HOOKED, this.onHooked);
    on(MSG.FROZEN, this.onFrozen);
    on(MSG.BLIND, (d) => {
      if (!this.alive) return;
      const now = performance.now();
      // Süren daha güçlü bir körlüğü zayıfı ezmesin
      if (this.blind && this.blind.until > now + d.ms) return;
      this.blind = { until: now + d.ms, ms: d.ms, k: d.k };
      this.sfx.ring(d.ms / 1000, d.k);
    });
  }

  onSnapshot(s) {
    const sample = Date.now() - s.t;
    if (this.offset === null) this.offset = sample;
    else
      this.offset +=
        (sample - this.offset) * (sample < this.offset ? 0.3 : 0.03);

    if (this.state === "countdown" && s.st === "playing")
      this.fightUntil = performance.now() + 900;
    if (this.state !== "ended") this.state = s.st;
    if (s.st === "countdown") this.countdownEnd = performance.now() + s.cd;
    this.scores = { red: s.s[0], blue: s.s[1] };
    if (s.f) {
      this.flagState = s.f;
      this.flags.setState(s.f);
    }
    this.timeLeft = s.tl;
    this.timeStamp = performance.now();
    this.final.frame(s);

    for (const [
      id,
      x,
      y,
      z,
      yaw,
      pitch,
      hp,
      alive,
      flags,
      rtt,
      k,
      d,
      w,
      a,
      rv,
      lv,
    ] of s.p) {
      this.stats.set(id, { k, d, a: a ?? 0, rv: rv ?? 0, lv: lv ?? 0, rtt });
      if (id === this.myId) {
        this.hp = hp;
        this.myPing = rtt;
        this.myFlags = alive ? flags : 0;
        continue;
      }
      const r = this.remotes.get(id);
      if (!r) continue;
      r.push(s.t, x, y, z, yaw, pitch, alive === 1, flags);
      r.setWeapon(WEAPON_ORDER[w]);
    }
  }

  onRespawn(d) {
    if (d.id === this.myId) {
      this.local.teleport(d.p, d.yaw);
      this.life = d.life;
      this.alive = true;
      this.hp = PLAYER.MAX_HP;
      this.deathT = 0;
      this.weapon.reset(d.ammo, d.nades, d.loadout, d.reserve, d.arrows);
      this.drawStart = 0;
      this.glide.set(0, 0, 0);
      this.kickP = this.kickY = this.bloom = 0;
      this.feel.reset();
      this.dropActions();
      this.myStreak = 0;
      this.myFlags = 0;
      this.local.resetStamina();
      this.weapon.visible = true;
      this.switchBackAt = 0;
      this.clearStatus();
      this.nextHook = 0;
      this.protectedUntil =
        performance.now() + (d.pr ?? PLAYER.SPAWN_PROTECTION);
      const kr = this.killerId ? this.remotes.get(this.killerId) : null;
      if (kr) kr.setFriendly(!isSolo(this.mode) && kr.team === this.team); // etiketi eski haline getir
      this.killerId = null;
      this.hud.respawn(null);
    } else {
      this.remotes.get(d.id)?.respawn(d.p, d.yaw);
    }
  }

  /** Donma, körlük ve kancayı temizle (doğuş / ölüm) */
  clearStatus() {
    this.frozenUntil = 0;
    this.blind = null;
    this.local.hook = null;
    this.ropes.remove(this.myId);
  }

  /**
   * Yarım kalan hamleleri bırak (donma, ölüm, maç sonu, kilit / odak kaybı, sohbet): tutulan bomba, gerilen yay,
   * hızlı bıçak, atılma, bekleyen tık, dürbün. Hızlı bıçak / bomba yarıda kaldıysa kontrol dönünce eski silah gelir.
   */
  dropActions(keepScope = false) {
    const wp = this.weapon;
    if (this.quick || this.quickNade) this.switchBackAt = performance.now();
    this.quick = this.quickNade = this.lunge = null;
    this.chargeStart = this.drawStart = 0;
    this.clickAt = -Infinity;
    wp.charge = wp.draw = 0;
    wp.aiming = false;
    if (!keepScope) wp.scope = wp.resumeScope = 0;
  }

  onFrozen(d) {
    if (!this.alive) return;
    const now = performance.now();
    if (now >= this.frozenUntil) this.sfx.ice(1);
    this.frozenUntil = now + d.ms;
    this.local.endHook();
    this.local.mantle = this.local.slide = null;
    this.dropActions();
    this.weapon.reloading = false;
    this.weapon.endClip();
  }

  /** Birinin kancası: halatı göster / kaldır. Kendi halatımız yerelde çizilir. */
  onHooked(d) {
    if (d.id === this.myId) {
      if (!d.p) this.local.endHook();
      return;
    }
    const r = this.remotes.get(d.id);
    if (!d.p || !r) return this.ropes.remove(d.id);
    this.ropes.add(d.id, d.p, (t) => {
      t.copy(r.root.position).y += 1.2;
      return r.alive !== false && r.visible;
    }, HOOK.MAX_TIME);
    const dist = r.root.position.distanceTo(this.camera.position);
    this.sfx.hook(Math.max(0, 1 - dist / 35));
  }

  /** F: kancayı bakılan yüzeye at (çekilirken tekrar basınca bırak) */
  throwHook(now) {
    if (this.local.hook) return this.local.endHook();
    if (now < this.nextHook) return;
    this.aim();
    const hit = this.physics.raycast(_eye, _fwd, HOOK.RANGE, this.local.collider);
    if (!hit) return; // menzilde tutunacak yer yok: bekleme süresi harcanmaz
    this.nextHook = now + HOOK.COOLDOWN;
    this.protectedUntil = 0;
    const p = [r2(hit.point.x), r2(hit.point.y), r2(hit.point.z)];
    this.local.startHook(hit.point);
    // Halatın bizdeki ucu: boştaki elin altı, ekranın dışında (kesik ucu havada görünmesin)
    this.ropes.add(this.myId, p, (t) => {
      t.set(-0.4 * this.weapon.side, -0.64, -0.45).applyQuaternion(this.camera.quaternion).add(this.camera.position);
    }, HOOK.MAX_TIME + 200);
    this.net.emit(MSG.HOOK, { p });
    this.sfx.hook(1);
  }

  onCorrection(d) {
    if (d.l !== this.life) return;
    // Küçük düzeltmelerde kamera sıçramaz: aradaki fark kısa sürede erir (bkz. updateCamera), çömelen ayağa kalkmaz
    const l = this.local;
    _tmp.set(l.position.x - d.p[0], l.position.y - d.p[1], l.position.z - d.p[2]);
    const v = l.velocity.clone();
    if (_tmp.length() < 2.5) {
      l.place(d.p);
      this.glide.copy(_tmp);
    } else l.teleport(d.p);
    if (d.s) l.velocity.set(v.x * 0.3, v.y, v.z * 0.3); // oyuncu çarpışması: hız tamamen sıfırlanmasın
  }

  /** Birinin görünümü / karakteri değişti (maç ortasında) */
  /** /dans, /selam: rakip karakter oynar, kendi hareketin sohbette yazar */
  onEmote(d) {
    this.remotes.get(d.id)?.emote(d.e);
  }

  onLook(d) {
    const info = this.roster.get(d.id);
    if (!info) return;
    info.look = d.look;
    if (d.char) info.char = d.char;
    if (d.id === this.myId) this.weapon.setLook(d.look, this.team);
    this.remotes.get(d.id)?.setInfo(info);
  }

  onShot(d) {
    const r = this.remotes.get(d.id);
    if (r) r.seenAt = performance.now(); // ateş eden rakip mini haritada kısa süre görünür
    if (r && r.visible) r.muzzleWorld(_from);
    else _from.set(d.o[0], d.o[1] - 0.2, d.o[2]);
    if (r) {
      if (d.w === "knife") r.onMelee(!!d.h);
      else r.onShoot();
    }
    this.final.shot(d.id, d.w, d.w === "knife" ? [] : (d.es ?? [d.e]), !!d.h);
    const dist = _from.distanceTo(this.camera.position);
    if (d.w === "knife") {
      this.sfx.at(_from).knife(Math.max(0, 1 - dist / 15));
      return;
    }
    for (const e of WEAPONS[d.w]?.SPRAY ? [] : (d.es ?? [d.e])) {
      _end.set(e[0], e[1], e[2]);
      this.effects.tracer(_from, _end);
      this.nearMiss(_from, _end, r);
    }
    if (WEAPONS[d.w]?.SPRAY) {
      _end.set(d.e[0], d.e[1], d.e[2]);
      _dir.set(d.e[0] - d.o[0], d.e[1] - d.o[1], d.e[2] - d.o[2]);
      const reach = _dir.length();
      _dir.normalize();
      this.effects.stream(_from, _dir, reach, WEAPONS[d.w].SPRAY === "ice");
      this.spraySound(d.w, Math.max(0, 1 - dist / 35) * 0.8);
      return;
    }
    this.effects.muzzle(_from);
    const loud = d.w === "awp" || d.w === "shotgun";
    const vol = Math.max(0, 1 - dist / (loud ? 140 : 90)) * 0.8;
    this.sfx.at(_from).gun(d.w, vol, dist > 25);
  }

  /** Rakibin mermisi kulağımın dibinden geçtiyse vızıltı */
  nearMiss(from, end, shooter) {
    if (!this.alive || (shooter && !this.isEnemy(shooter))) return;
    const cam = this.camera.position;
    _dir.subVectors(end, from);
    const len = _dir.length();
    if (len < 4) return;
    _dir.divideScalar(len);
    const t = _tmp.subVectors(cam, from).dot(_dir);
    if (t < 3 || t > len + 0.5) return;
    _tmp.copy(from).addScaledVector(_dir, t);
    const d = _tmp.distanceTo(cam);
    if (d < 1.9) this.sfx.at(_tmp).whiz(1 - d / 2.4);
  }

  onHit(d) {
    this.hud.hitmarker(d.k, d.h);
    this.sfx.hit(!!d.h);
    if (d.pt && !this.weapon.def.SPRAY) this.effects.splat(d.pt);
    // Uçuşan hasar sayısı: rakibin başının biraz üstünde
    const r = this.remotes.get(d.v);
    if (r && !this.weapon.def.SPRAY) {
      const c = this.camera.position;
      r.onHurt([r.root.position.x - c.x, 0, r.root.position.z - c.z]);
    }
    if (r && r.visible)
      _tmp.copy(r.root.position).setY(r.root.position.y + 2.0);
    else if (d.pt) _tmp.set(d.pt[0], d.pt[1] + 0.4, d.pt[2]);
    else return;
    const dist = _tmp.distanceTo(this.camera.position);
    this.effects.damageNumber(
      _tmp,
      d.d,
      d.h,
      d.k,
      Math.max(1, Math.min(4, dist * 0.14)),
    );
  }

  /** Takım arkadaşının (veya kendi) işareti */
  onMarked(d) {
    const who = this.roster.get(d.id);
    const name = d.id === this.myId ? "SEN" : (who?.name ?? "?");
    this.marks.add(d.id, d.p, d.e === 1, name, TEAM_INFO[this.team].color);
    this.sfx.mark();
  }

  /** Herkes Tek: öldürme ödülü (+can, +şarjör) ya da şarjör bitmesin diye verilen yedek */
  onReward(d) {
    if (d.reserve) Object.assign(this.weapon.reserve, d.reserve);
    if (d.nades) Object.assign(this.weapon.nades, d.nades);
    if (d.supply) {
      this.hud.flagNotice("CEPHANE GELDİ: CAN VE MERMİ DOLU", "good");
      this.sfx.pickup();
    }
    if (d.hp) this.hp = d.hp;
    if (d.kill) {
      this.hud.flagNotice(d.arrows ? "+25 CAN" : "+25 CAN · +1 ŞARJÖR", "good");
      this.sfx.pickup();
    }
  }

  /** Bu uzak oyuncu bize rakip mi (Herkes Tek'te herkes) */
  isEnemy(rp) {
    return isSolo(this.mode) || rp.team !== this.team;
  }

  onPickup(d) {
    const pos = this.drops.remove(d.id);
    if (d.k === "duck") {
      if (pos) this.effects.dust(pos, 10, "#ffd04a", 0.8);
      this.sfx.quack(3);
      const who = this.roster.get(d.by);
      if (d.by !== this.myId)
        this.hud.flagNotice(
          `${who?.name ?? "?"} ALTIN ÖRDEĞİ KAPTI`,
          !isSolo(this.mode) && who?.team === this.team ? "good" : "bad",
        );
      return;
    }
    if (d.by === this.myId && d.hp !== undefined) {
      this.hp = d.hp;
      this.sfx.pickup();
      this.hud.flagNotice("+ CAN", "good");
    } else if (d.by === this.myId && d.reserve) {
      Object.assign(this.weapon.reserve, d.reserve);
      this.sfx.pickup();
      this.hud.flagNotice("+ MERMİ", "good");
    } else if (pos && d.by && pos.distanceTo(this.camera.position) < 12)
      this.sfx.pickup();
  }

  /** E / orta tık: baktığın yeri takıma işaretle (rakip oyuncuya bakıyorsan "DÜŞMAN!") */
  mark(now) {
    if (isSolo(this.mode) || now - this.lastMark < MARK.COOLDOWN) return; // Herkes Tek'te takım yok
    this.aim();
    const hit = this.physics.raycast(
      _eye,
      _fwd,
      MARK.RANGE,
      this.local.collider,
    );
    const far = hit ? hit.distance : MARK.RANGE;
    this.raycaster.set(_eye, _fwd);
    this.raycaster.far = far;
    const targets = [];
    for (const rp of this.remotes.values())
      if (rp.alive && rp.visible && this.isEnemy(rp)) targets.push(rp.body);
    const ph = targets.length
      ? this.raycaster.intersectObjects(targets, true)[0]
      : null;
    let p;
    let e = 0;
    if (ph) {
      p = ph.point;
      e = 1;
    } else if (hit) p = hit.point;
    else return; // gökyüzü
    this.lastMark = now;
    this.net.emit(MSG.MARK, { p: [r2(p.x), r2(p.y), r2(p.z)], e });
  }

  onDamaged(d) {
    const before = this.hp;
    this.hp = d.hp;
    const soft = d.w === "poison" || d.w === "molotov" || d.w === "water" || d.w === "arrow_fire" || d.w === "arrow_poison" || !!WEAPONS[d.w]?.SPRAY;
    this.sfx.hurt();
    // Hasar yönü: saldırganın dünyadaki yönü (düşme hasarında yok: kaynak kendi konumumuz)
    const dx = d.from[0] - this.local.position.x;
    const dz = d.from[2] - this.local.position.z;
    const bearing = Math.hypot(dx, dz) < 0.3 ? null : Math.atan2(dx, -dz);
    const lost = Math.max(0, before - d.hp);
    this.feel.flinch(bearing === null ? 0 : bearing + this.local.yaw, soft ? 0.12 : Math.min(1, 0.3 + lost / 90));
    this.hud.damage(bearing, this.local.yaw, soft ? 8 : lost);
  }

  onKill(d) {
    this.scores = d.s;
    this.final.kill(d);
    const killer = this.roster.get(d.k) ?? { name: "?", team: "red" };
    const victim = this.roster.get(d.v) ?? { name: "?", team: "blue" };
    // Asist yapanlar: ölene son 5 sn içinde hasar veren diğer rakipler (silahlarıyla)
    const assists = (d.a ?? [])
      .map(([id, w]) => ({ p: this.roster.get(id), w }))
      .filter((x) => x.p);
    this.hud.killfeed(killer, victim, d.h, d.w, assists, d.tk === 1);
    if (assists.some((x) => x.p.id === this.myId)) this.hud.score(XP.ASSIST, "ASİST");

    const word = d.h
      ? "HEADSHOT!"
      : d.w === "knife"
        ? "SHANKED!"
        : d.w === "he"
          ? "KABOOM!"
          : d.w === "mine"
            ? "TIK-TAK-BOOM!"
          : d.w === "strike"
            ? "BOMBALANDI!"
        : d.w === "fall"
            ? "SPLAT!"
            : d.w === "water"
              ? "GLUB GLUB!"
            : d.w === "poison"
              ? "TOXIC!"
              : d.w === "molotov"
                ? "YANDI!"
                : d.w === "bazooka"
                  ? "KA-BOOM!"
                  : d.w === "shotgun"
                    ? "KA-CHUNK!"
                    : d.w === "flamer"
                      ? "KIZARDI!"
                      : d.w === "freezer"
                        ? "BUZ GİBİ!"
                        : d.w === "bow"
                          ? "THUNK!"
                          : d.w === "arrow_fire"
                            ? "CIZZZ!"
                            : d.w === "arrow_poison"
                              ? "ZEHİRLENDİ!"
              : KILL_WORDS[Math.floor(Math.random() * KILL_WORDS.length)];
    const r = this.remotes.get(d.v);
    if (r) {
      const src = d.k === this.myId ? this.local.position : this.remotes.get(d.k)?.root.position;
      r.die(src && [r.root.position.x - src.x, 0, r.root.position.z - src.z]); // vuranın tersine devrilir
      this.effects.poof(r.root.position);
      _tmp.copy(r.root.position).y += 2;
      this.effects.word(_tmp, word);
    }
    // İntikam / ezeli düşman duyurusu seri duyurusundan önceliklidir (aynı yazı alanı)
    if (!this.announceRevenge(d, killer, victim))
      this.announceStreak(d, killer, victim);
    this.ropes.remove(d.v);
    if (d.v === this.myId) {
      this.clearStatus();
      const from = this.remotes.get(d.k);
      this.deathInfo = d.k !== d.v && from ? { w: d.w, dist: Math.round(from.root.position.distanceTo(this.local.position)) } : null;
      this.alive = false;
      this.myStreak = 0;
      this.dropActions();
      this.weapon.visible = false;
      this.protectedUntil = 0;
      this.trajectory.hide();
      this.killedBy = d.k === d.v ? "" : killer.name;
      this.killerId = d.k === d.v ? null : d.k;
      // Ölüm kamerasında katilin isim etiketi görünsün
      const kr = this.killerId ? this.remotes.get(this.killerId) : null;
      if (kr) kr.tag.visible = true;
      this.killerHp = d.kh ?? 0;
      this.camera.getWorldDirection(_dir);
      this.deathLook.copy(this.camera.position).addScaledVector(_dir, 5);
      this.respawnAt = performance.now() + PLAYER.RESPAWN_TIME;
    }
    if (d.k === this.myId && d.v !== this.myId) {
      this.hud.pop(word);
      this.sfx.kill(!!d.h);
      if (d.tk) this.hud.score(0, "TAKIM ARKADAŞI!", "head");
      else {
        this.myStreak = d.sr ?? 0;
        this.hud.score(XP.KILL, "ÖLDÜRME");
        if (d.h) this.hud.score(XP.HEADSHOT, "KAFADAN", "head");
        if (d.rv) this.hud.score(XP.REVENGE, "İNTİKAM");
        const far = r ? r.root.position.distanceTo(this.local.position) : 0;
        if (far > 45 && WEAPONS[d.w]?.kind === "gun") this.hud.score(0, `UZUN ATIŞ · ${Math.round(far)} m`);
      }
    }
  }

  /** İntikam (herkese) ve ezeli düşman (sadece ilgili iki oyuncuya). Duyuru yapıldıysa true döner */
  announceRevenge(d, killer, victim) {
    const iKilled = d.k === this.myId;
    const iDied = d.v === this.myId;
    if (d.nm && iDied) this.nemeses.add(d.k);
    if (d.rv) {
      if (iKilled) this.nemeses.delete(d.v);
      const who = iKilled ? "SEN" : killer.name;
      this.hud.streak(
        "İNTİKAM!",
        `${who} ➜ ${victim.name} · +${REVENGE.BONUS} PUAN`,
        iKilled,
      );
      if (iKilled) this.sfx.streak(3);
      return true;
    }
    if (!d.nm || (!iKilled && !iDied)) return false;
    this.hud.streak(
      "EZELİ DÜŞMAN!",
      iDied
        ? `${killer.name} seni ${REVENGE.KILLS} kez vurdu · intikamını al!`
        : `${victim.name} artık intikam peşinde!`,
      true,
    );
    return true;
  }

  /** Seri öldürme duyurusu: art arda (ikili, üçlü...), ölmeden seri ve biten seri */
  announceStreak(d, killer, victim) {
    const multi = d.mk >= 2 ? STREAK.MULTI[Math.min(d.mk, 5)] : null;
    const row = STREAK.ROW[d.sr] ?? (d.sr > 10 && d.sr % 5 === 0 ? STREAK.ROW[10] : null);
    const mine = d.k === this.myId;
    const who = mine ? "SEN" : killer.name;
    let title = multi ?? row;
    let sub = multi && row ? `${who} · ${row} (${d.sr} SERİ)` : multi ? who : `${who} · ${d.sr} ÖLDÜRME SERİSİ`;
    if (!title && d.se >= STREAK.ENDED && d.k !== d.v) {
      title = "SERİ BİTTİ!";
      sub = `${who} ➜ ${victim.name} (${d.se} SERİ)`;
    }
    if (!title) return;
    this.hud.streak(title, sub, mine);
    if (mine) this.sfx.streak(Math.max(d.mk, Math.ceil(d.sr / 2)));
  }

  spraySound(id, volume) {
    const now = performance.now();
    // Her atışta ses üst üste binmesin
    if (now - this.lastSpraySound < 90) return;
    this.lastSpraySound = now;
    this.sfx[id === "freezer" ? "frost" : "flame"](volume);
  }

  onGrenade(d) {
    const by = d.age ? null : this.remotes.get(d.id); // age: sonradan girene gönderilen, zaten havada
    if (by) {
      if (d.t === "bow" || WEAPONS[d.t]?.ROCKET) by.onShoot();
      else by.onThrow();
    }
    if (d.t === "bow") return this.onArrow(d);
    const mesh = thrownMesh(d.t);
    mesh.position.set(d.o[0], d.o[1], d.o[2]);
    const rocket = !!WEAPONS[d.t]?.ROCKET;
    if (rocket) {
      // Roketin burnu uçuş yönüne bakar
      _tmp.set(d.v[0], d.v[1], d.v[2]).normalize();
      mesh.quaternion.setFromUnitVectors(_yAxis, _tmp);
    }
    let lamp = null;
    if (d.t === "mine") {
      // Kurulunca yanıp sönen kırmızı lamba (benim mayınımsa daha belirgin)
      lamp = new THREE.Mesh(MINE_LAMP, MINE_LAMP_OFF);
      lamp.position.set(0, 0.05, 0);
      mesh.add(lamp);
    }
    this.scene.add(mesh);
    this.grenades.set(d.g, {
      lamp,
      mine: d.t === "mine",
      mesh,
      sim: { p: [...d.o], v: [...d.v] },
      // age: maç ortasında katılınca sunucu yerdeki mayının yaşını yollar
      born: performance.now() - (d.age ?? 0),
      steps: Math.floor((d.age ?? 0) / 1000 / (1 / 60)),
      rocket,
      own: d.id === this.myId, // kendi roketim: lazerime göre yerelde de yönlendir
      t: d.t,
      lastVy: d.v[1],
    });
    if (d.id !== this.myId && !d.age) {
      const dist = mesh.position.distanceTo(this.camera.position);
      if (rocket) this.sfx.rocket(Math.max(0, 1 - dist / 80));
      else if (dist < 20) this.sfx.throw();
    }
  }

  onArrow(d) {
    this.final.shot(d.id, "bow");
    const mesh = arrowMesh(d.a | 0);
    mesh.position.set(d.o[0], d.o[1], d.o[2]);
    _tmp.set(d.v[0], d.v[1], d.v[2]).normalize();
    mesh.quaternion.setFromUnitVectors(_yAxis, _tmp);
    this.scene.add(mesh);
    this.grenades.set(d.g, {
      mesh,
      sim: { p: [...d.o], v: [...d.v] },
      born: performance.now(),
      steps: 0,
      arrow: true,
      a: d.a | 0,
      t: d.t,
      stuckUntil: 0,
    });
    if (d.id !== this.myId) {
      const dist = mesh.position.distanceTo(this.camera.position);
      this.sfx.at(mesh.position).bowShot(Math.max(0, 1 - dist / 45), 0.6);
    }
  }

  /** "YA HAK!" narası: atanın tepesinde büyük yazı (duvar arkasından da görünür) + davul + ses */
  onShout(d) {
    const me = d.id === this.myId;
    const r = me ? null : this.remotes.get(d.id);
    if (me) _tmp.copy(this.local.position);
    else if (r && r.visible) _tmp.copy(r.root.position);
    else _tmp.set(d.p[0], d.p[1] - PLAYER.EYE, d.p[2]);
    const dist = me ? 0 : _tmp.distanceTo(this.camera.position);
    _tmp.y += 2.6;
    if (!me) this.effects.bigWord(_tmp, "YA HAK!", "#c0392b", Math.max(1, Math.min(2.6, dist / 18)));
    this.sfx.shout(Math.max(0.25, 1 - dist / 90));
    this.speak("Ya Hak!", Math.max(0.3, 1 - dist / 90));
    const name = me ? "SEN" : (this.roster.get(d.id)?.name ?? "?");
    this.hud.flagNotice(`${name}: "YA HAK!" (${d.n}. OK)`, me ? "good" : "bad");
  }

  /** Tarayıcının konuşma sentezi (varsa) ile kısa bir nara */
  speak(text, volume = 1) {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "tr-TR";
      const voice = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith("tr"));
      if (voice) u.voice = voice;
      u.volume = Math.max(0, Math.min(1, volume * this.sfx.volume * 1.4));
      u.pitch = 0.6;
      u.rate = 0.85;
      synth.cancel();
      synth.speak(u);
    } catch {
      // konuşma sentezi yoksa sadece davul ve yazı
    }
  }

  /** Güdümlü roketin sunucudaki güncel konumu / hızı */
  onRocket(d) {
    const g = this.grenades.get(d.g);
    if (!g || !g.rocket) return;
    g.sim.p = [...d.p];
    g.sim.v = [...d.v];
  }

  onBoom(d) {
    if (d.t === "bow") return this.onArrowEnd(d);
    const g = this.grenades.get(d.g);
    if (g) {
      this.scene.remove(g.mesh);
      this.grenades.delete(d.g);
    }
    _tmp.set(d.p[0], d.p[1], d.p[2]);
    const dist = _tmp.distanceTo(this.camera.position);
    if (d.fz) {
      // Mayın söndü (süresi doldu / yeni mayın kuruldu): hasarsız küçük duman
      this.effects.poof(_tmp);
    } else if (d.t === "decoy") {
      this.effects.poof(_tmp);
    } else if (d.t === "flash") {
      this.effects.flashBurst(_tmp);
      this.sfx.at(_tmp).flashbang(Math.max(0.05, 1 - dist / 60));
    } else if (d.t === "frost") {
      this.effects.frostBurst(_tmp, WEAPONS.frost.RADIUS);
      this.sfx.at(_tmp).ice(Math.max(0.05, 1 - dist / 45));
    } else if (d.t === "molotov") {
      // Alev halısı (d.rem: maç ortasında katılana kalan süre)
      const w = WEAPONS.molotov;
      this.effects.fire(_tmp, w.RADIUS, (d.rem ?? w.DURATION) / 1000);
      if (!d.rem) this.sfx.at(_tmp).fireBurst(Math.max(0.05, 1 - dist / 50));
    } else if (d.t === "he" || d.t === "mine" || d.t === "bazooka" || d.t === "strike") {
      this.effects.explosion(_tmp);
      this.sfx.at(_tmp).explosion(Math.max(0.05, 1 - dist / 70));
      if (dist < 20) this.feel.boom(0.85 * (1 - dist / 20));
    } else {
      const w = WEAPONS[d.t] ?? WEAPONS.smoke;
      this.effects.smoke(_tmp, w.RADIUS, (d.rem ?? w.DURATION) / 1000, d.t === "poison");
      if (!d.rem) this.sfx.at(_tmp).smokePop(Math.max(0.05, 1 - dist / 50));
    }
  }

  /** Ok bir oyuncuya çarptı (kaybolur) ya da duvara saplandı (bir süre kalır) */
  onArrowEnd(d) {
    const g = this.grenades.get(d.g);
    _tmp.set(d.p[0], d.p[1], d.p[2]);
    const dist = _tmp.distanceTo(this.camera.position);
    this.sfx.at(_tmp).arrowHit(Math.max(0, 1 - dist / 35));
    this.effects.arrowImpact(_tmp, d.a | 0);
    if (!g) return;
    if (d.hit) {
      this.scene.remove(g.mesh);
      this.grenades.delete(d.g);
      return;
    }
    // Duvara saplandı: sunucunun noktasına otur, ucu biraz gömülsün
    g.sim.p = [...d.p];
    g.sim.v = [0, 0, 0];
    g.mesh.position.copy(_tmp);
    g.stuckUntil = performance.now() + ARROW.STICK;
  }

  // ---------------- Sahte Kopya ----------------

  onDecoy(d) {
    const friend = d.o === this.myId || (!isSolo(this.mode) && d.tm === this.team);
    // Rakipler gerçek oyuncudan ayırt edemesin; atan ve takımı "(KOPYA)" yazısını görür
    const r = new RemotePlayer(
      { id: `decoy-${d.id}`, name: friend ? `${d.n} (KOPYA)` : d.n, char: d.c, team: d.tm, look: d.look },
      this.scene,
    );
    r.setWeapon(d.w);
    r.push(0, d.p[0], d.p[1], d.p[2], d.yaw, 0, true, 0);
    r.setFriendly(friend);
    r.owner = d.o;
    this.decoys.set(d.id, r);
  }

  onDecoyEnd(d) {
    const r = this.decoys.get(d.id);
    if (!r) return;
    this.decoys.delete(d.id);
    this.effects.poof(r.root.position);
    if (d.by) {
      _tmp.copy(r.root.position).y += 2;
      this.effects.word(_tmp, "KANDIN!");
    }
    if (d.by === this.myId) this.hud.flagNotice("SAHTE KOPYAYMIŞ!", "bad");
    else if (d.by && r.owner === this.myId) this.hud.flagNotice("KOPYAN BİRİNİ KANDIRDI!", "good");
    r.dispose();
  }

  clearDecoys() {
    for (const r of this.decoys?.values() ?? []) r.dispose();
    this.decoys = new Map();
  }

  // ---------------- Silah Yarışı ----------------

  onGun(d) {
    if (!this.alive) return;
    this.weapon.reset(d.ammo, d.nades, d.loadout, d.reserve);
    this.dropActions();
    this.switchBackAt = 0;
    this.sfx.draw();
    const w = GUN_LADDER[d.level];
    this.hud.flagNotice(
      w === "knife" ? "SON SEVİYE: BIÇAKLA BİTİR!" : `SEVİYE ${d.level + 1} · ${WEAPONS[w].NAME}`,
      "good",
    );
  }

  // ---------------- Tren ----------------

  /** Sunucu saati tahmini (tren bu saate göre hareket eder) */
  get serverNow() {
    return Date.now() - (this.offset ?? 0);
  }

  /** Harita + (varsa) hareketli trenin şu anki kutuları: bomba / roket yörüngesi için */
  get liveSolids() {
    const t = this.world.map.train;
    let s = t ? this.solids.concat(trainSolids(t, this.serverNow)) : this.solids;
    if (this.world.map.gadgets) s = s.concat(gadgetSolids(this.world.map, this.serverNow, this.gadgetSt));
    return s;
  }

  // ---------------- Harita düzenekleri (asansör, araba, drone, bant, portal, EMP, hack...) ----------------

  /** gadgetSolids için durum: kırık camlar + mech uyanma anı */
  get gadgetSt() {
    const s = this.mapState;
    return { broken: new Set(s?.gl ?? []), wakeAt: s?.wake ?? 0 };
  }

  onMapState(d) {
    const prev = this.mapState;
    this.mapState = d;
    this.mapStateAt = performance.now();
    this.world.gadgets?.setState(d);
    if (d.ew && !prev?.ew && this.state === "playing") this.hud.flagNotice("⚡ EMP GELİYOR! IŞIKLAR SÖNECEK", "bad");
    if (prev?.emp > 0 && !d.emp) this.hud.flagNotice("ELEKTRİKLER GERİ GELDİ", "good");
  }

  /** Düzenek olayı: ses, yazı, duyuru */
  onGadgetFx(d) {
    const map = this.world.map;
    const g = map.gadgets;
    if (!g) return;
    const near = (p, r) => {
      _tmp.set(p[0], p[1], p[2]);
      const dist = _tmp.distanceTo(this.camera.position);
      return Math.max(0, 1 - dist / r);
    };
    switch (d.k) {
      case "glass": {
        const gl = g.glass.find((x) => x.id === d.id);
        this.world.gadgets?.breakGlass(d.id);
        if (gl) {
          const c = [(gl.min[0] + gl.max[0]) / 2, gl.max[1], (gl.min[2] + gl.max[2]) / 2];
          this.sfx.shatter(near(c, 60));
          _tmp.set(c[0], c[1] + 1, c[2]);
          this.effects.word(_tmp, "ŞANGIR!", "#3fc4ac");
        }
        break;
      }
      case "vend": {
        const v = g.vending.find((x) => x.id === d.id);
        if (v) {
          this.sfx.beep(true);
          _tmp.set(v.out[0], 2.4, v.out[2]);
          this.effects.word(_tmp, "TAK-TAK!", "#e3609e");
        }
        break;
      }
      case "hack": {
        const me = d.by === this.myId;
        const friend = me || (!isSolo(this.mode) && d.team === this.team);
        this.sfx.beep(friend);
        this.hud.flagNotice(me ? "TARET ARTIK SENİN! (25 SN)" : `${d.n} TARETİ HACKLEDİ!`, friend ? "good" : "bad");
        break;
      }
      case "emp":
        this.sfx.emp();
        this.hud.flagNotice("⚡ EMP! ELEKTRİKLER KESİLDİ · MİNİ HARİTA YOK", "bad");
        this.hud.pop("ZZZT!");
        break;
      case "mech":
        this.sfx.stomp(1);
        this.hud.flagNotice("DEV MECH UYANDI! AYAKLARINDAN UZAK DUR!", "bad");
        this.feel.boom(0.6);
        break;
      case "stomp": {
        const k = near(d.p, 45);
        this.sfx.stomp(k);
        if (k > 0.5) this.feel.boom(0.5 * k);
        if (k > 0.3) {
          _tmp.set(d.p[0], 1.5, d.p[2]);
          this.effects.word(_tmp, "GÜM!", "#2f2a42");
        }
        break;
      }
      case "portal": {
        const pt = g.portals.find((x) => x.id === d.id);
        if (pt) this.sfx.zap(near(pt.c, 25));
        break;
      }
      case "alarm":
        this.sfx.siren(1);
        this.hud.flagNotice("⚠ ÜRETİM HATASI! FABRİKADAN ROBOTLAR ÇIKIYOR", "bad");
        this.hud.pop("ALARM!");
        break;
      case "robot_die": {
        const pos = this.world.gadgets?.removeRobot(d.id);
        _tmp.set(d.p[0], 1, d.p[2]);
        if (pos || !d.off) {
          this.effects.poof(_tmp);
          _tmp.y += 1;
          this.effects.word(_tmp, d.off ? "BZZT..." : "KRZZT!", "#9a958c");
        }
        if (!d.off) this.sfx.explosion(near(d.p, 30) * 0.5);
        if (d.by === this.myId) this.hud.flagNotice("ROBOT HURDAYA ÇIKTI · + MERMİ KUTUSU", "good");
        break;
      }
      case "turret_down": {
        const c = g.turret.c;
        _tmp.set(c[0], c[1], c[2]);
        this.effects.explosion(_tmp);
        this.sfx.explosion(near(c, 40));
        this.hud.flagNotice(d.by === this.myId ? "TARETİ PATLATTIN!" : `${d.n} TARETİ PATLATTI`, d.by === this.myId ? "good" : "");
        break;
      }
      default:
    }
  }

  /** Düzenekleri güncel zamana getir; yerel oyuncuyu platform / bantla taşı, portaldan geçir, hack */
  updateGadgets(dt, controls) {
    const gx = this.world.gadgets;
    const map = this.world.map;
    if (!gx || !map.gadgets) {
      this.nearTerminal = false;
      return;
    }
    const g = map.gadgets;
    const t = this.serverNow;
    const now = performance.now();
    const st = this.mapState;
    if (this.alive && this.state !== "ended" && this.gadgetT !== null) {
      const pos = this.local.position.toArray();
      const c = carryOf(map, pos, this.gadgetT, t);
      if (c) this.local.shift3(c[0], c[1], c[2]);
      // Platform tepeden üstüne indiyse (asansör boşluğunda kalan, yuvaya düşen) platformun üstüne çık
      for (const m of g.movers ?? []) {
        const [mx, my, mz] = moverPos(m, t);
        const d = m.deck;
        const top = my + d.y;
        const u = pos[0] - mx;
        const v = pos[2] - mz;
        if (u > d.x0 - 0.25 && u < d.x1 + 0.25 && v > d.z0 - 0.25 && v < d.z1 + 0.25 && pos[1] < top - 0.05 && pos[1] > top - 2.0) {
          this.local.shift3(0, top + 0.02 - pos[1], 0);
          this.local.velocity.y = Math.max(0, this.local.velocity.y);
        }
      }
      // Portal: girince çatıya ışınlan
      if (now > this.portalReady) {
        const pt = portalAt(map, this.local.position.toArray());
        if (pt) {
          this.effects.poof(this.local.position);
          this.local.teleport(pt.to, pt.yaw);
          this.ropes.remove(this.myId);
          this.portalReady = now + PORTAL.COOLDOWN;
          this.sfx.warp();
          this.hud.flagNotice(`IŞINLANDIN → ${pt.label}`, "good");
        }
      }
    }
    this.gadgetT = t;
    gx.update(t, dt, (id) => (id === this.myId ? this.local.position : this.remotes.get(id)?.root.position));
    for (const ev of gx.events.splice(0)) {
      if (ev.k === "slam") {
        _tmp.set(ev.p[0], ev.p[1], ev.p[2]);
        const dist = _tmp.distanceTo(this.camera.position);
        if (dist < 30) this.sfx.clank(Math.max(0, 1 - dist / 30) * 0.8);
        if (dist < 7) {
          _tmp.y += 1.2;
          this.effects.word(_tmp, "KLANK!", "#e0a52a");
        }
      }
    }
    // EMP: ışıklar söner, mini harita kapanır
    const emp = st?.emp > 0 && this.state !== "ended";
    this.dark += ((emp ? 1 : 0) - this.dark) * Math.min(1, dt * (emp ? 4 : 1.5));
    // Gece çökmesi: maç ilerledikçe kararır, mech uyanınca tam gece
    const night = g.night && st ? nightLevel(st.ns, st.wake, t) : 0;
    gx.night = night;
    const nightDark = night >= 1 ? NIGHT.FULL : night * NIGHT.MAX;
    const dark = Math.max(this.dark, nightDark);
    this.view.setDark(dark < 0.002 ? 0 : dark);
    // Alarm sireni (fabrikaya yakınken daha yüksek)
    if (st?.al > 0 && !emp && now - (this.sirenAt ?? 0) > 1100) {
      this.sirenAt = now;
      const dist = this.camera.position.length();
      this.sfx.siren(Math.max(0.15, 1 - dist / 45) * 0.7);
    }
    document.getElementById("minimap").style.visibility = emp ? "hidden" : "";

    // Hack terminali: yanında E basılı tut
    const term = g.terminal;
    const p = this.local.position;
    this.nearTerminal = !!term && this.alive && Math.hypot(p.x - term.c[0], p.z - term.c[2]) < TURRET.HACK_R && Math.abs(p.y - term.c[1]) < 1.5;
    if (this.nearTerminal && !this.termHint && !this.hackStart) {
      this.termHint = true;
      this.hud.flagNotice("E BASILI TUT → TARETİ HACKLE", "good");
    }
    if (!this.nearTerminal) this.termHint = false;
    const holding = this.nearTerminal && controls && this.input.down("KeyE") && !emp;
    if (holding && !this.hackStart) {
      this.hackStart = now;
      this.net.emit(MSG.INTERACT, { on: true });
    } else if (!holding && this.hackStart) {
      this.hackStart = 0;
      this.net.emit(MSG.INTERACT, { on: false });
    }
    if (this.hackStart && now - this.hackNote > 250) {
      this.hackNote = now;
      const pct = Math.min(100, Math.round(((now - this.hackStart) / TURRET.HACK_TIME) * 100));
      if (pct < 100) this.hud.flagNotice(`HACKLENİYOR… %${pct}`, "good");
    }
    this.physics.step(); // çarpışma sorguları platformların yeni yerini görsün
  }

  /** Treni güncel yerine getir; yerel oyuncu trendeyse onu da taşı */
  updateTrain() {
    const train = this.world.map.train;
    if (!train || !this.world.train) return;
    const t = this.serverNow;
    if (this.alive && this.state !== "ended" && this.trainT !== null) {
      const dx = trainCarry(train, this.local.position.toArray(), this.trainT, t);
      if (dx) this.local.shift(dx);
    }
    this.trainT = t;
    // Giderken bacası tüter
    const g = this.world.train.group.position;
    const was = g.x;
    this.world.train.update(t);
    if (Math.abs(g.x - was) > 0.004 && t - (this.puffAt ?? 0) > 260) {
      this.puffAt = t;
      this.effects.steam(g.x + 5.55, 2.5, g.z);
    }
    this.physics.step(); // çarpışma sorguları trenin yeni yerini görsün
  }

  onSprayed(d) {
    const from =
      d.id === this.myId
        ? this.local.position
        : this.remotes.get(d.id)?.root.position;
    this.effects.spray(d.id, d.c, d.p, d.n, from, !!this.world.map.gadgets?.neon);
    if (d.id !== this.myId) {
      _tmp.set(d.p[0], d.p[1], d.p[2]);
      if (_tmp.distanceTo(this.camera.position) < 12) this.sfx.spray();
    }
  }

  /** Bayrak olayı (CTF): duyuru + ses */
  onFlag(d) {
    if (d.s) this.scores = d.s;
    const mine = d.team === this.team; // olay bizim bayrağımızla mı ilgili
    const who = d.by ? (this.roster.get(d.by)?.name ?? "?") : "";
    const me = d.by === this.myId;
    const enemyName = TEAM_INFO[d.team].name;
    let text = "";
    let good = !mine;
    switch (d.ev) {
      case "take":
        text = me
          ? "BAYRAĞI KAPTIN! ÜSSÜNE GÖTÜR!"
          : mine
            ? `${who} BAYRAĞIMIZI ÇALDI!`
            : `${who} ${enemyName} BAYRAĞINI KAPTI!`;
        break;
      case "drop":
        text = mine
          ? "BAYRAĞIMIZ DÜŞTÜ — GERİ AL!"
          : `${enemyName} BAYRAĞI YERE DÜŞTÜ!`;
        good = !mine;
        break;
      case "return":
        text = mine
          ? "BAYRAĞIMIZ ÜSSE DÖNDÜ"
          : `${enemyName} BAYRAĞI ÜSSÜNE DÖNDÜ`;
        good = mine;
        break;
      case "capture": {
        // Bayrağı getiren takım, bayrağın sahibinin rakibidir
        text = mine
          ? "RAKİP SAYI ALDI!"
          : me
            ? "SAYI! BAYRAĞI GETİRDİN!"
            : `${who} SAYIYI GETİRDİ!`;
        this.sfx.capture(!mine);
        this.hud.flagNotice(text, mine ? "bad" : "good");
        if (!mine) this.hud.pop("CAPTURE!");
        return;
      }
      default:
        return;
    }
    this.sfx.flag(good);
    this.hud.flagNotice(text, good ? "good" : "bad");
  }

  onMatchEnd(d) {
    this.state = "ended";
    this.clearStatus();
    this.dropActions();
    this.local.halt();
    const wp = this.weapon;
    wp.visible = false;
    wp.adsK = wp.adsT = wp.sprintK = wp.sprint = wp.scopeOut = 0; // silah artık güncellenmez: görüş yakınlaşmış kalmasın
    // Son durum mesajı maç bitmeden önceydi: üst çubuk bitiş puanını göstersin
    this.scores = d.scores ?? this.scores;
    for (const p of d.players) this.stats.set(p.id, { ...this.stats.get(p.id), k: p.kills, d: p.deaths, a: p.assists ?? 0, rv: p.revenges ?? 0, lv: p.level ?? 0 });
    const names = new Map([...this.roster.values()].map((p) => [p.id, p.name]));
    this.input.unlock();
    const end = () => this.active && this.hud.end(d, this.team, names, this.myId);
    if (!this.final.play(end)) end();
  }

  // ---------------- Maç yaşam döngüsü ----------------

  start(info, myId) {
    if (this.active) {
      // Maç baştan başlıyor (oylama): sahnede kalan efektleri, bombaları ve kutuları temizle
      for (const g of this.grenades.values()) this.scene.remove(g.mesh);
      this.grenades.clear();
      this.effects.clear();
      this.trajectory.hide();
      this.drops.clear();
      this.marks.clear();
      this.ropes.clear();
      this.local.hook = null;
      for (const r of this.remotes.values()) r.die();
    }
    this.chat?.hide();
    this.reset();
    document.getElementById("minimap").style.visibility = ""; // EMP sürerken baştan başladıysa
    this.nemeses = new Set(); // ezeli düşmanlarım (id)
    this.clearDecoys();
    this.trainT = null;
    this.gadgetT = null;
    this.world.load(info.map);
    this.world.gadgets?.setState({ emp: 0, wake: 0, tur: null, gl: [], holo: null });
    this.world.gadgets?.clearRobots();
    this.solids = solidsOf(this.world.id);
    this.local.traction = this.world.map.traction ?? 1;
    this.local.gravity = this.world.map.gravity ?? 1;
    this.local.pads = this.world.map.pads ?? [];
    this.local.setLimit(this.world.map);
    this.local.onPad = () => this.sfx.boing();
    this.active = true;
    this.input.gameActive = true;
    this.myId = myId;
    this.mode = info.mode ?? "tdm";
    this.ff = !!info.ff; // takım ateşi
    this.minimap.setMap(this.world.map);
    this.syncRoster(info.roster);
    this.scores = info.scores;
    this.scoreLimit = info.scoreLimit;
    this.timeLeft = info.timeLeft;
    this.state = info.countdown > 0 ? "countdown" : "playing";
    this.mode = info.mode ?? "tdm";
    this.flags.setup(this.mode === "ctf" ? info.flagBases : null);
    this.hud.setMode(this.mode);
    this.countdownEnd = performance.now() + info.countdown;
    this.weapon.visible = false;
    this.applySettings();
    this.hud.show();
    // Geri sayım sırasında shader'ları derle (maç ortasında ilk atış / ilk patlama takılmasın)
    if (!this.warmed) {
      this.warmed = true;
      const { plane, bomb, ring } = this.streaks.protos;
      const show = showroom([plane, bomb, ring]);
      this.scene.add(show);
      this.effects.warmup(this.view.renderer, this.camera, () => drawAll(this.view.renderer, this.scene, this.camera));
      this.scene.remove(show);
      this.weapon.warmup(this.view.renderer);
    }
  }

  stop() {
    this.active = false;
    this.input.gameActive = false;
    this.chat?.hide();
    this.vote?.clear();
    this.dropActions();
    this.laser = null;
    this.laserDot.hide();
    for (const r of this.remotes.values()) this.removeRemote(r);
    this.remotes.clear();
    for (const g of this.grenades.values()) this.scene.remove(g.mesh);
    this.grenades.clear();
    this.clearDecoys();
    this.effects.clear();
    this.trajectory.hide();
    this.arrowGuide.hide();
    this.streaks.reset();
    this.final.reset();
    this.flags.setup(null);
    this.drops.clear();
    this.marks.clear();
    this.ropes.clear();
    this.local.hook = null;
    this.frozenUntil = 0;
    this.blind = null;
    this.weapon.visible = false;
    this.hud.hide();
    this.view.setDark(0);
    this.dark = 0;
    this.world.gadgets?.clearRobots();
    document.getElementById("minimap").style.visibility = "";
    this.local.teleport([0, 50, 0]);
    this.applySettings();
  }

  syncRoster(players) {
    this.roster = new Map(players.map((p) => [p.id, p]));
    const me = this.roster.get(this.myId);
    if (me) this.team = me.team;
    this.weapon.setLook(me?.look, this.team);
    for (const p of players) {
      if (p.id === this.myId) continue;
      let r = this.remotes.get(p.id);
      if (!r) {
        r = new RemotePlayer(p, this.scene);
        this.remotes.set(p.id, r);
      } else r.setInfo(p);
      r.setFriendly(!isSolo(this.mode) && p.team === this.team);
    }
    // Son öldürme tekrarının oyuncusu odadan çıksa da sahne bitene kadar kalır (sonraki maçta temizlenir)
    const { killer, victim } = this.final.running ? this.final : {};
    for (const [id, r] of this.remotes) {
      if (!this.roster.has(id) && r !== killer?.r && r !== victim?.r) {
        this.removeRemote(r);
        this.remotes.delete(id);
      }
    }
  }

  applySettings() {
    this.fov = null; // updateCamera FOV'u yeniden uygular
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.weapon.setHand(this.settings.hand);
  }

  // ---------------- Atış ----------------

  /** O anki mermi sapması (radyan): duruş, nişan ve art arda atışa göre (HIP_SPREAD / ADS_SPREAD) */
  spread() {
    const l = this.local;
    const wp = this.weapon;
    const w = wp.def;
    const ground = l.onGround;
    const hipT = w.HIP_SPREAD;
    let hip;
    if (!ground) hip = w.SPREAD_AIR;
    else if (l.running) hip = w.SPREAD_RUN;
    else if (l.moving) hip = w.SPREAD_MOVE;
    else hip = w.SPREAD_BASE;
    if (hipT) hip += hipT.max * this.bloom;
    let s = hip;
    if (ground && wp.scope > 0) {
      // Dürbün: açıldıktan ADS_MS sonra tam isabet (hızlı açıp ateş etmek dağınık)
      const k = Math.max(0, 1 - (performance.now() - this.scopeAt) / w.ADS_MS);
      s = (l.moving ? w.SPREAD_SCOPED_MOVE : w.SPREAD_SCOPED) + w.SPREAD_BASE * k * k;
    } else if (ground && wp.aiming) {
      const t = w.ADS_SPREAD;
      const ads = t ? (l.moving ? t.move : t.base) + t.max * this.bloom : hip * ADS.SPREAD_MULT;
      s = hip + (ads - hip) * Math.min(1, (wp.adsT ?? 1) * 1.08);
    }
    if (l.crouching && ground) s *= 0.7;
    return s;
  }

  /** Atıştan sonra namlu kalkar (RECOIL: derece); desen art arda atışın sırasına göre yana çeker */
  recoil(w, now) {
    const R = w.RECOIL;
    const l = this.local;
    // Kısa ara verilince desen ve sapma baştan başlar
    if (now - this.lastFire > w.FIRE_INTERVAL + 180) this.shotRun = 0;
    this.lastFire = now;
    const rad = Math.PI / 180;
    const k = (this.weapon.aiming ? 0.85 : 1) * (l.crouching ? 0.85 : 1);
    const pat = R.pattern;
    const side = pat ? pat[this.shotRun % pat.length] * 0.8 + (Math.random() - 0.5) * 0.5 : (Math.random() - 0.5) * 2;
    const up = R.up * rad * k * (this.shotRun ? 0.85 + Math.random() * 0.3 : 1.15);
    const yaw = R.side * rad * k * side;
    this.shotRun++;
    const before = l.pitch;
    l.pitch += up;
    l.clampPitch();
    l.yaw += yaw;
    this.kickP += l.pitch - before;
    this.kickY += yaw;
    const S = w.HIP_SPREAD;
    if (S?.max) this.bloom = Math.min(1, this.bloom + S.grow / S.max);
    // Kameranın kısa sarsılması (nişangâh ve mermi birlikte oynar, bkz. aim)
    const a = this.weapon.aiming || this.weapon.scope > 0;
    this.feel.shot(Math.min(1.5, R.up * 0.55) * k, R.side * side * 0.35, Math.min(2.6, 0.35 + R.up * 0.55) * (a ? 0.7 : 1));
  }

  /** Ateş kesilince nişan kendiliğinden toparlanır. Oyuncu fareyle zaten aşağı çektiyse o kadarı düşülür. */
  settleRecoil(dt, now, lookedPitch) {
    const w = this.weapon.def;
    if (lookedPitch < 0) this.kickP = Math.max(0, this.kickP + lookedPitch);
    if (now - this.lastFire < w.FIRE_INTERVAL * 1.2) return;
    const S = w.HIP_SPREAD;
    if (this.bloom > 0) this.bloom = Math.max(0, this.bloom - (S?.max ? (w.SPREAD_RECOVER ?? 0.08) / S.max : 5) * dt);
    if (this.kickP <= 0 && !this.kickY) return;
    const step = ((w.RECOIL.recover || 10) * Math.PI) / 180 * dt;
    const p = Math.min(this.kickP, step);
    const y = Math.sign(this.kickY) * Math.min(Math.abs(this.kickY), step * 0.5);
    this.local.pitch -= p;
    this.local.yaw -= y;
    this.kickP -= p;
    this.kickY -= y;
    this.local.clampPitch();
  }

  /**
   * Bıçak atılması: nişangâhın ucundaki rakip kol mesafesinin az dışındaysa ona doğru kısa bir hamle.
   * Vuruş MS sonra iner; isabeti yine sunucu hesaplar. Atıldıysa true.
   */
  startLunge(now, heavy) {
    const w = this.weapon.def;
    const L = w.LUNGE;
    if (!L || !this.local.onGround) return false;
    this.aim();
    let best = null;
    let bd = L.RANGE;
    for (const r of this.remotes.values()) {
      if (!r.alive || !r.visible || !this.isEnemy(r)) continue;
      const p = r.root.position;
      _tmp.set(p.x - _eye.x, 0, p.z - _eye.z);
      const d = _tmp.length();
      if (d >= bd || d < w.RANGE - 0.35 || Math.abs(p.y - this.local.position.y) > 1) continue;
      _dir.set(_fwd.x, 0, _fwd.z).normalize();
      if (_tmp.dot(_dir) / d < Math.cos(L.CONE)) continue;
      _tmp.set(p.x - _eye.x, p.y + 1 - _eye.y, p.z - _eye.z);
      const len = _tmp.length();
      if (this.physics.raycast(_eye, _tmp.divideScalar(len), len - 0.3, this.local.collider)) continue; // arada duvar var
      bd = d;
      best = { x: (p.x - _eye.x) / d, z: (p.z - _eye.z) / d };
    }
    if (!best) return false;
    this.lunge = { until: now + L.MS, x: best.x * L.SPEED, z: best.z * L.SPEED, heavy };
    this.weapon.fire(now, heavy, true);
    this.protectedUntil = 0;
    this.sfx.knife(1);
    this.feel.swing(this.weapon.side, heavy ? 1.2 : 0.8);
    return true;
  }

  /** Süren atılma: hız verilir, süre dolunca vuruş gönderilir */
  updateLunge(now) {
    const g = this.lunge;
    if (!g) return;
    if (this.weapon.def.kind !== "melee" || !this.alive) {
      this.lunge = null;
      return;
    }
    if (now < g.until) {
      this.local.velocity.x = g.x;
      this.local.velocity.z = g.z;
      return;
    }
    this.lunge = null;
    this.local.velocity.x *= 0.35;
    this.local.velocity.z *= 0.35;
    const w = this.weapon.def;
    // Sunucu vuruşu şimdi sayar: sonraki vuruş aralığı da şimdiden başlar (yoksa bir sonraki boşa gider)
    this.weapon.nextFire = Math.max(this.weapon.nextFire, now + (g.heavy ? w.HEAVY_INTERVAL : w.FIRE_INTERVAL));
    this.meleeHit(w, g.heavy);
  }

  /** Bıçak vuruşu: duvar görseli + sunucuya bildir */
  meleeHit(w, heavy) {
    this.aim();
    _dir.copy(_fwd);
    const hit = this.physics.raycast(_eye, _dir, w.RANGE, this.local.collider);
    if (hit) {
      this.effects.impact(hit.point, hit.normal);
      this.sfx.stab();
    }
    this.final.shot(this.myId, "knife", [], heavy);
    this.net.emit(MSG.SHOOT, { d: [r3(_dir.x), r3(_dir.y), r3(_dir.z)], h: heavy ? 1 : 0 });
  }

  /** Bakış yönü eksenleri (_right, _up, _fwd) ve göz konumu (_eye) */
  aim() {
    const l = this.local;
    l.eye(_eye);
    // Kamera tepmesi atış yönüne de eklenir: mermi her zaman nişangâhın gösterdiği yere gider
    _euler.set(l.pitch + this.feel.aimPitch, l.yaw + this.feel.aimYaw, 0);
    _mat.makeRotationFromEuler(_euler);
    _right.setFromMatrixColumn(_mat, 0);
    _up.setFromMatrixColumn(_mat, 1);
    _fwd.setFromMatrixColumn(_mat, 2).negate();
  }

  fire(now, heavy = false) {
    const w = this.weapon.def;
    this.protectedUntil = 0; // ateş eden doğuş korumasını kaybeder (sunucuyla aynı)
    if (w.kind === "melee") {
      if (this.startLunge(now, heavy)) return;
      this.weapon.fire(now, heavy);
      this.sfx.knife(1);
      this.feel.swing(this.weapon.side, heavy ? 1 : 0.6);
      return this.meleeHit(w, heavy);
    }
    // Sapma, ateşten ÖNCEKİ duruma göre hesaplanmalı: AWP ateş edince dürbün kapanıyor,
    // sonra hesaplanınca dürbünlü atış dürbünsüz sapmayla gidiyordu.
    const spread = this.spread();
    this.weapon.fire(now, heavy);
    this.aim();

    if (w.SPRAY) return this.fireSpray(w);

    if (w.ROCKET) this.sfx.rocket(1);
    else this.sfx.gun(w.id, 1);
    const recoil = () => this.recoil(w, now);

    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * spread;
    _dir
      .copy(_fwd)
      .addScaledVector(_right, Math.cos(a) * r)
      .addScaledVector(_up, Math.sin(a) * r)
      .normalize();

    if (w.ROCKET) {
      // Lazer açıksa noktayı atıştan hemen önce bildir: roket ilk adımdan itibaren ona dönsün
      if (w.GUIDED && this.laser) {
        this.net.emit(MSG.LASER, { p: this.laser });
        this.laserSent = now;
      }
      // Roketi sunucu oluşturur ve herkese (bize de) yollar
      this.net.emit(MSG.SHOOT, { d: [r3(_dir.x), r3(_dir.y), r3(_dir.z)] });
      return recoil();
    }
    if (w.PELLETS) {
      // Pompalı: saçma yönlerini biz üretip yollarız; sunucu kontrol eder
      const ds = [];
      const base = _dir.clone();
      const right = new THREE.Vector3().crossVectors(base, _yAxis);
      if (right.lengthSq() < 1e-4) right.copy(_right); // tam yukarı / aşağı bakarken
      right.normalize();
      const up = new THREE.Vector3().crossVectors(right, base).normalize();
      for (let i = 0; i < w.PELLETS; i++) {
        const pa = Math.random() * Math.PI * 2;
        const pr = Math.sqrt(Math.random()) * w.PELLET_SPREAD;
        _dir.copy(base).addScaledVector(right, Math.cos(pa) * pr).addScaledVector(up, Math.sin(pa) * pr).normalize();
        ds.push([r3(_dir.x), r3(_dir.y), r3(_dir.z)]);
        this.shotVisual(w, i < 5);
      }
      this.net.emit(MSG.SHOOT, { d: [r3(base.x), r3(base.y), r3(base.z)], ds });
      return recoil();
    }
    this.shotVisual(w, true);
    this.net.emit(MSG.SHOOT, { d: [r3(_dir.x), r3(_dir.y), r3(_dir.z)] });
    recoil();
  }

  /** Alev / dondurucu: parçacık demeti (kimin etkilendiğini sunucu hesaplar) */
  fireSpray(w) {
    const hit = this.physics.raycast(_eye, _fwd, w.RANGE, this.local.collider);
    this.weapon.muzzleWorld(this.camera, _from);
    this.effects.stream(_from, _fwd, hit ? hit.distance : w.RANGE, w.SPRAY === "ice");
    this.spraySound(w.id, 0.8);
    this.recoil(w, performance.now());
    this.net.emit(MSG.SHOOT, { d: [r3(_fwd.x), r3(_fwd.y), r3(_fwd.z)] });
  }

  /** Yerel atış görseli (_dir yönünde): duvar isabeti + iz. Oyuncu isabetini sunucu söyler. */
  shotVisual(w, tracer) {
    // Yerel görsel: duvar isabeti (oyuncu isabetini sunucu söyler)
    const hit = this.physics.raycast(_eye, _dir, w.RANGE, this.local.collider);
    let dist = hit ? hit.distance : w.RANGE;
    this.raycaster.set(_eye, _dir);
    this.raycaster.far = dist;
    const targets = [];
    for (const rp of this.remotes.values())
      if (rp.alive && rp.visible && (this.ff || this.isEnemy(rp))) targets.push(rp.body); // takım ateşinde arkadaşlar da
    for (const rp of this.decoys.values())
      if (rp.owner !== this.myId && (this.ff || this.isEnemy(rp))) targets.push(rp.body);
    const ph = targets.length
      ? this.raycaster.intersectObjects(targets, true)[0]
      : null;
    if (ph) dist = ph.distance;
    else if (hit) {
      this.effects.impact(hit.point, hit.normal);
      if (tracer) this.sfx.at(hit.point).impact(this.steps.solidKind(hit), Math.max(0, 1 - dist / 40) * 0.7);
    }

    _end.copy(_eye).addScaledVector(_dir, dist);
    this.weapon.muzzleWorld(this.camera, _from);
    if (tracer) this.effects.tracer(_from, _end);
    this.final.shot(this.myId, w.id, [_end.toArray()]);
  }

  get charge() {
    return this.chargeStart
      ? Math.min(
          1,
          (performance.now() - this.chargeStart) / GRENADE.CHARGE_TIME,
        )
      : 0;
  }

  throwGrenade(now) {
    const id = this.weapon.current;
    const c = r2(this.charge);
    this.chargeStart = 0;
    this.weapon.charge = 0;
    this.protectedUntil = 0;
    this.weapon.throwNade(now);
    this.sfx.throw();
    this.aim();
    this.net.emit(MSG.THROW, { d: [r3(_fwd.x), r3(_fwd.y), r3(_fwd.z)], c });
    // Bu bombadan kalmadıysa elindeki önceki silaha dön
    if (this.weapon.nades[id] <= 0) this.switchBackAt = now + 450;
  }

  spray(now) {
    if (now - this.lastSpray < SPRAY.COOLDOWN) return;
    this.aim();
    const hit = this.physics.raycast(
      _eye,
      _fwd,
      SPRAY.RANGE,
      this.local.collider,
    );
    if (!hit) return;
    this.lastSpray = now;
    this.sfx.spray();
    const n = hit.normal;
    this.net.emit(MSG.SPRAY, {
      p: [r3(hit.point.x), r3(hit.point.y), r3(hit.point.z)],
      n: [r3(n.x), r3(n.y), r3(n.z)],
    });
  }

  switchWeapon(id, now, quick = false) {
    if (this.weapon.switchTo(id, now, quick)) {
      this.chargeStart = this.drawStart = 0; // gerili yay / tutulan bomba silah değişince bırakılır
      this.weapon.charge = this.weapon.draw = 0;
      this.clickAt = -Infinity;
      this.net.emit(MSG.SWITCH, id);
      this.sfx.draw();
      this.switchBackAt = 0;
    }
  }

  reload(now) {
    if (this.weapon.startReload(now)) {
      this.net.emit(MSG.RELOAD);
      this.sfx.reload(); // başlangıç sesi; şarjör çıkma/takılma sesleri animasyondan gelir
    }
  }

  handleWeaponInput(now) {
    const input = this.input;
    const wp = this.weapon;

    if (input.pressed("KeyX")) this.streaks.use(now);
    if (this.updateQuick(now)) return;
    // Dürbündeyken teker yakınlaştırır, silah değiştirmez
    if (input.wheel && wp.scope > 0) {
      wp.scope = input.wheel < 0 ? wp.def.ZOOM_FOV.length : 1;
      input.wheel = 0;
    }

    // Silah seçimi: 1 ana · 2 tabanca · 3 bıçak · 4 bomba, fare tekeri, Q (son silah)
    for (const [key, slot] of Object.entries(SLOT_KEYS)) {
      if (input.pressed(key)) {
        const id = wp.slotWeapon(slot);
        if (id) this.switchWeapon(id, now);
      }
    }
    // Q: son seçilen iki silah arasında hızlı geçiş (daha kısa çekme süresiyle)
    if (input.pressed("KeyQ")) {
      const target = wp.quickSwitchTarget;
      if (target) this.switchWeapon(target, now, true);
    }
    if (input.wheel) this.switchWeapon(wp.cycle(input.wheel > 0 ? 1 : -1), now);
    if (this.switchBackAt && now >= this.switchBackAt) {
      this.switchBackAt = 0;
      const back = wp.quickSwitchTarget ?? wp.loadout.primary;
      this.switchWeapon(back, now);
    }

    // V: elindekini bırakmadan bıçak · G: basılı tut, bırakınca bomba; ikisi de sonra silaha döner
    if (input.pressed("KeyV") && wp.def.kind !== "melee" && wp.has("knife") && !this.chargeStart) {
      const back = this.quickNade?.back ?? wp.current;
      const ready = wp.nextFire; // eldeki silahın kendi atış arası: bıçakla kısaltılamaz (sunucu da saymaz)
      this.quickNade = null;
      this.switchWeapon("knife", now, true);
      wp.nextFire = Math.min(wp.nextFire, now + 130);
      this.quick = { back, ready, hit: 0 };
      return;
    }
    if (input.pressed("KeyG") && wp.def.kind !== "grenade") {
      const id = wp.slotWeapon(4);
      if (id && wp.nades[id] > 0) {
        this.quickNade = { back: wp.current };
        this.switchWeapon(id, now, true);
      } else if (id) this.sfx.empty();
    }
    if (input.pressed("KeyH")) wp.inspect?.(now);
    if (input.pressed("KeyF")) this.throwHook(now);
    if (input.pressed("KeyT")) this.spray(now);
    const w = wp.def;
    if ((input.pressed("KeyE") && !this.nearTerminal && w.kind !== "bow") || input.middleClicked) this.mark(now);
    if (input.pressed("KeyR")) this.reload(now);

    // Sağ tık: AWP'de dürbün, bıçakta ağır saldırı
    if (w.id === "awp") this.handleScope(now);
    if (
      w.kind === "melee" &&
      input.rightDown &&
      !input.mouseDown &&
      wp.canFire(now)
    )
      this.fire(now, true);
    // Sağ tık basılı: nişan al (AWP dışındaki ateşli silahlar)
    const aiming = wp.canAim && input.rightDown && !wp.reloading;
    if (aiming !== wp.aiming) this.sfx.ads(aiming);
    wp.aiming = aiming;

    if (w.kind === "bow") return this.handleBow(now);
    if (w.kind === "grenade") {
      // Basılı tut: güç dolar; bırakınca at. Sağ tık iptal eder.
      const Q = this.quickNade;
      const held = input.mouseDown || (Q && input.down("KeyG"));
      if (!this.chargeStart && !this.switchBackAt && (input.mouseClicked || Q) && wp.canFire(now))
        this.chargeStart = now;
      if (this.chargeStart) {
        if (input.rightClicked) {
          this.chargeStart = 0;
          if (Q) this.switchWeapon(Q.back, now, true);
          this.quickNade = null;
        } else if (!held) {
          this.throwGrenade(now);
          if (Q) this.switchBackAt = now + 380;
          this.quickNade = null;
        }
      }
      wp.charge = this.charge;
      return;
    }
    this.chargeStart = 0;
    this.quickNade = null;
    wp.charge = 0;

    // Koşarken ateş edilmez: tetik koşuyu keser, silah SPRINT_OUT_MS sonra hazır olur. O sırada yapılan tık unutulmaz.
    const ready = now - this.lastRun >= w.SPRINT_OUT_MS;
    if (!ready && input.mouseClicked) this.clickAt = now;
    const pending = now - this.clickAt < w.SPRINT_OUT_MS + 80;
    const trigger = (w.AUTO ? input.mouseDown : input.mouseClicked) || pending;
    if (trigger && ready) {
      this.clickAt = -Infinity;
      if (wp.canFire(now)) this.fire(now);
      else if (
        input.mouseClicked &&
        w.kind === "gun" &&
        wp.ammo[w.id] === 0 &&
        !wp.reloading
      ) {
        this.sfx.empty();
        this.reload(now);
      }
    }
    if (
      w.kind === "gun" &&
      wp.ammo[w.id] === 0 &&
      !wp.reloading &&
      now - wp.lastShot > 300
    )
      this.reload(now);
  }

  /** Dürbün: sağ tık basılıyken açık (ayarda "aç-kapat" seçiliyse her tıkta değişir) */
  handleScope(now) {
    const wp = this.weapon;
    const { rightDown, rightClicked } = this.input;
    if (this.settings.scopeMode === "toggle") {
      if (!rightClicked || wp.reloading) return;
      wp.toggleScope();
      this.sfx.scope();
      return;
    }
    if (rightDown && !wp.reloading) {
      if (wp.scope === 0 && !wp.resumeScope && now >= wp.nextFire) {
        wp.toggleScope();
        this.sfx.scope();
      }
    } else if (wp.scope > 0 || wp.resumeScope) {
      if (wp.scope > 0) wp.scopeOut = 1;
      wp.scope = 0;
      wp.resumeScope = 0;
    }
  }

  /** Hızlı bıçak sürüyor mu: vur, sonra eski silaha dön */
  updateQuick(now) {
    const q = this.quick;
    if (!q) return false;
    const wp = this.weapon;
    if (wp.current !== "knife") this.quick = null;
    else if (!q.hit) {
      if (wp.canFire(now)) {
        this.fire(now);
        q.hit = now;
      }
    } else if (now - q.hit > 340 && !this.lunge) {
      this.quick = null;
      // Dönülecek bomba bittiyse bir önceki silaha
      this.switchWeapon(wp.has(q.back) ? q.back : wp.quickSwitchTarget, now, true);
      wp.nextFire = Math.max(wp.nextFire, q.ready);
    }
    return !!this.quick;
  }

  /** Baktığım nokta [x,y,z] (en fazla range metre; yoksa null) */
  aimPoint(range) {
    this.aim();
    const hit = this.physics.raycast(_eye, _fwd, range, this.local.collider);
    return hit ? [r2(hit.point.x), r2(hit.point.y), r2(hit.point.z)] : null;
  }

  /** Nişangâh bir rakibin (ya da sahte kopyanın) üstünde mi: nişangâh kırmızı olur. Sisin arkası gösterilmez. */
  checkFoe(now) {
    if (now < (this.foeNext ?? 0)) return;
    this.foeNext = now + 60;
    this.foeAim = false;
    if (!this.alive || this.state === "ended") return;
    this.aim();
    const reach = Math.min(this.weapon.def.RANGE || 60, 120);
    for (const list of [this.remotes, this.decoys]) {
      for (const r of list.values()) {
        if (r.alive === false || !r.visible || r.owner === this.myId || !this.isEnemy(r)) continue;
        const p = r.root.position;
        const h = r.crouch > 0.5 ? PLAYER.CROUCH_HEIGHT : PLAYER.HEIGHT;
        _tmp.set(p.x - _eye.x, 0, p.z - _eye.z);
        const t = _tmp.length();
        if (t > reach || t < 0.3) continue;
        // Bakış ışınının oyuncunun eksenine en yakın noktası
        const flat = Math.hypot(_fwd.x, _fwd.z) || 1e-3;
        const side = Math.abs(_tmp.x * _fwd.z - _tmp.z * _fwd.x) / flat;
        if (side > 0.34 || _tmp.x * _fwd.x + _tmp.z * _fwd.z <= 0) continue;
        const y = _eye.y + (_fwd.y / flat) * t;
        if (y < p.y || y > p.y + h) continue;
        const dist = t / flat;
        if (this.physics.raycast(_eye, _fwd, dist - 0.3, this.local.collider)) continue;
        _end.copy(_eye).addScaledVector(_fwd, dist * 0.5);
        if (this.effects.smokeDensity(_end) > 0.25 || this.effects.smokeDensity(p) > 0.25) continue;
        this.foeAim = true;
        return;
      }
    }
  }

  // ---------------- Yay ----------------

  /** Yay gerginliği 0..1 (sol tık basılı tutuldukça artar) */
  get bowDraw() {
    return this.drawStart ? Math.min(1, (performance.now() - this.drawStart) / WEAPONS.bow.DRAW_TIME) : 0;
  }

  /**
   * Sol tık basılı tut: yay gerilir · bırak: ok atılır (ne kadar gerildiyse o kadar uzağa; kısa tıkta zayıf atış)
   * Sağ tık basılı: yakınlaş · R: germeyi iptal (sol tık bırakılana kadar yeniden gerilmez) · E: sıradaki ok türü
   */
  handleBow(now) {
    const input = this.input;
    const wp = this.weapon;
    if (input.pressed("KeyE")) this.nextArrowType(true);
    // Seçili türden ok kalmadıysa kalan türe geç
    if (!(wp.arrows[wp.arrowType] > 0)) this.nextArrowType(false);
    if (!input.mouseDown && !input.mouseClicked) this.bowCancel = false;
    if (input.pressed("KeyR") && this.drawStart) {
      this.drawStart = 0;
      this.bowCancel = true;
    }
    const ready = now >= wp.nextFire && wp.arrows[wp.arrowType] > 0;
    if (input.mouseDown && ready && !this.drawStart && !this.bowCancel) {
      this.drawStart = now;
      this.sfx.bowDraw(0.8);
    }
    wp.draw = this.bowDraw;
    if (this.drawStart && !input.mouseDown) {
      // Sol tık bırakıldı: oku at
      if (wp.canFire(now)) this.shootArrow(now);
      else this.drawStart = 0;
      this.arrowGuide.hide();
    } else if (!this.drawStart && input.mouseClicked && !input.mouseDown && !this.bowCancel && wp.canFire(now)) {
      this.shootArrow(now); // aynı karede basılıp bırakılan kısa tık: zayıf atış
    }
  }

  /** Sıradaki ok türü (bitmiş türler atlanır). manual: E ile değiştirildi (ses + bilgi) */
  nextArrowType(manual) {
    const wp = this.weapon;
    const n = ARROW.TYPES.length;
    for (let k = 1; k <= n; k++) {
      const i = (wp.arrowType + k) % n;
      if (wp.arrows[i] > 0 || (k === n && manual)) {
        if (i === wp.arrowType) return;
        wp.arrowType = i;
        this.drawStart = 0;
        if (manual) {
          this.sfx.draw();
          this.hud.flagNotice(ARROW[ARROW.TYPES[i]].NAME, "good");
        }
        return;
      }
    }
  }

  shootArrow(now) {
    const wp = this.weapon;
    const draw = this.bowDraw;
    this.protectedUntil = 0;
    this.aim();
    const type = wp.arrowType;
    wp.fire(now);
    this.drawStart = 0;
    this.sfx.bowShot(1, draw);
    this.feel.shot(0.25 + draw * 0.5, 0.15, 0.6 + draw);
    this.net.emit(MSG.SHOOT, { d: [r3(_fwd.x), r3(_fwd.y), r3(_fwd.z)], c: r2(draw), a: type });
  }

  // ---------------- Kare güncellemesi ----------------

  update(dt) {
    const now = performance.now();
    const input = this.input;
    const playing = this.state === "playing";
    const frozen = this.alive && performance.now() < this.frozenUntil;
    const controls = input.locked && this.alive && playing && !this.chatting && !frozen && !input.cleared;
    if (frozen) this.local.velocity.x = this.local.velocity.z = 0;

    this.updateTrain();
    this.updateGadgets(dt, controls);

    const look = input.locked
      ? input.consumeMouse()
      : (input.consumeMouse(), { dx: 0, dy: 0 });
    if (this.alive && this.state !== "ended") {
      // Dürbünde hassasiyet yakınlaştırmaya göre düşer
      const zoom = Math.min(1, this.camera.fov / this.settings.fov);
      const pitch0 = this.local.pitch;
      this.local.look(look.dx, look.dy, this.settings.sensitivity * zoom);
      this.settleRecoil(dt, now, this.local.pitch - pitch0);
      // Yay gerilirken yavaş yürünür
      this.local.speedMult = this.weapon.def.SPEED_MULT * (this.weapon.def.kind === "bow" ? 1 - WEAPONS.bow.DRAW_SLOW * this.weapon.draw : 1);
      this.local.scoped = this.weapon.scope > 0;
      this.local.aiming = this.weapon.aiming;
      this.local.frozen = frozen;
      const wd = this.weapon.def;
      this.local.noSprint = controls && wd.kind === "gun" && (input.mouseDown || input.mouseClicked || now - this.clickAt < wd.SPRINT_OUT_MS + 80);
      this.updateLunge(now);
      this.local.update(dt, input, controls);
      if (this.local.running) this.lastRun = now;
      if (this.weapon.scope > 0 && !this.wasScoped) this.scopeAt = this.scopeResume ? -Infinity : now;
      this.wasScoped = this.weapon.scope > 0;
      this.scopeResume = this.weapon.resumeScope > 0; // atıştan sonra kendiliğinden açılan dürbün beklemez
      // Yere sert iniş: düşme hasarını sunucu hesaplar
      if (this.local.landed > FALL.SAFE_SPEED && playing) this.net.emit(MSG.FALL, { v: r2(this.local.landed) });
      if (this.local.landed > 3) {
        this.feel.land(this.local.landed);
        this.steps.land(this.local.landed);
      }
      if (this.local.sliding && this.local.onGround && (this.slideDust -= dt) < 0) {
        this.slideDust = 0.07;
        this.effects.dust(this.local.position, 2, undefined, 0.45);
      }
      this.local.landed = 0;
    }

    if (controls) this.handleWeaponInput(now);
    else this.dropActions(this.settings.scopeMode === "toggle");
    this.updateLaser(now, controls);
    this.updateTrajectory(controls);
    this.updateArrowGuide(controls);
    if (input.locked && this.state !== "ended" && this.mode !== "gun" && !this.world.map.arsenal && input.pressed("KeyB"))
      this.onBuyMenu?.();
    this.weapon.update(dt, now, this.local, look);

    // Girdiyi sunucuya gönder (saniyede CLIENT_SEND_RATE)
    if (this.alive && this.state !== "ended") {
      this.sendAcc += dt;
      if (this.sendAcc >= 1 / CLIENT_SEND_RATE) {
        // Artan süre atılmaz: 60 karede tam CLIENT_SEND_RATE paket gider
        this.sendAcc = Math.min(this.sendAcc - 1 / CLIENT_SEND_RATE, 1 / CLIENT_SEND_RATE);
        const p = this.local.position;
        this.net.emit(MSG.INPUT, {
          l: this.life,
          p: [r2(p.x), r2(p.y), r2(p.z)],
          y: r3(this.local.yaw),
          pi: r3(this.local.pitch),
          f: this.local.flags,
        });
      }
    }

    this.updateGrenades(now);
    this.updateCamera(dt);
    if (this.laser) this.laserDot.show(this.laserPoint, now, this.camera);

    const renderT = Date.now() - (this.offset ?? 0) - INTERP_DELAY;
    const train = this.world.map.train;
    const gmap = this.world.map.gadgets ? this.world.map : null;
    const carry =
      (train || gmap) &&
      ((p, at) => {
        const dx = train ? trainCarry(train, [p.x, p.y, p.z], at, this.serverNow) : 0;
        const c = gmap ? carryOf(gmap, [p.x, p.y, p.z], at, this.serverNow) : null;
        return c ? [c[0] + dx, c[1], c[2]] : dx;
      });
    let fxDt = dt;
    if (this.final.running) fxDt = this.final.update(dt, carry); // tekrar: karakterleri kayıttan sürer (ağır çekimde efektler de yavaşlar)
    else for (const r of this.remotes.values()) r.update(renderT, dt, carry);
    // Alevli / zehirli okla vurulanların üstünde alev / yeşil duman
    this.statusFxT += dt;
    if (this.statusFxT > 0.08) {
      this.statusFxT = 0;
      for (const r of this.remotes.values()) {
        const f = r.flags ?? 0;
        if (r.alive !== false && r.visible && f & (FLAG.BURNING | FLAG.POISONED))
          this.effects.statusFx(r.root.position, (f & FLAG.BURNING) !== 0, (f & FLAG.POISONED) !== 0);
      }
    }
    for (const r of this.decoys.values()) {
      r.update(renderT, dt);
      // Kopya üstüme düştüyse (duvardan sekince olur) kameranın içini kaplamasın
      const c = this.camera.position;
      const q = r.root.position;
      r.body.visible = Math.hypot(q.x - c.x, q.z - c.z) > 0.6 || c.y - q.y > 2.4 || c.y < q.y;
    }
    this.steps.update(dt);
    this.streaks.update();
    this.updateBodies(dt);
    this.flags.update(
      dt,
      (id) => this.remotes.get(id)?.root ?? null,
      this.myId,
    );
    this.drops.update(dt);
    this.marks.update(this.camera);
    this.ropes.update();
    this.effects.update(fxDt);
    this.updateHud(now);
    this.minimap.update(now, this);
  }

  removeRemote(r) {
    this.ropes.remove(r.id);
    r.dispose();
  }

  /**
   * Diğer oyuncuların ekrandaki konumlarını çarpışma için LocalPlayer'a ver. Oyuncular her zaman katıdır:
   * iç içe kalınırsa (birlikte doğma, gecikme) shared/collision.js yumuşakça ayırır, kapsül hiç kapatılmaz.
   */
  updateBodies(dt) {
    const list = this.local.others;
    let n = 0;
    if (this.alive && this.state !== "ended") {
      for (const r of this.remotes.values()) {
        if (!r.alive || !r.root.visible) continue;
        const p = r.root.position;
        const o = (list[n] ??= {});
        n++;
        // Yaklaşma hızı (arkadaşa yol verme için); aynı oyuncunun önceki karesinden, yumuşatılmış
        const same = o.id === r.id && dt > 0;
        const k = Math.min(1, dt * 15);
        o.vx = same ? (o.vx ?? 0) + ((p.x - o.rx) / dt - (o.vx ?? 0)) * k : 0;
        o.vz = same ? (o.vz ?? 0) + ((p.z - o.rz) / dt - (o.vz ?? 0)) * k : 0;
        o.id = r.id;
        o.x = p.x;
        o.y = p.y;
        o.z = p.z;
        o.rx = p.x;
        o.rz = p.z;
        o.h = r.crouch > 0.5 ? PLAYER.CROUCH_HEIGHT : PLAYER.HEIGHT;
        o.friend = !isSolo(this.mode) && r.team === this.team;
        o.solid = ((r.flags ?? 0) & FLAG.FROZEN) !== 0; // donmuş arkadaş kenara çekilemez: tam katı
        // Ekrandaki yeri gecikmelidir: çarpışmada şu an olması beklenen yeri sayılır (taşınan oyuncu hariç)
        if (!r.carried && r.buffer.length) leadBody(r.buffer, this.serverNow, COLLIDE.LEAD + Math.min(150, this.myPing || 0), this.local.position, o, bodyDist(o));
      }
    }
    list.length = n;
  }

  /** Yay gerilirken okun düşeceği yer */
  updateArrowGuide(controls) {
    if (!controls || !this.drawStart || this.weapon.def.kind !== "bow") return this.arrowGuide.hide();
    this.aim();
    const wall = this.physics.raycast(_eye, _fwd, 0.7, this.local.collider);
    const ahead = Math.max(0, Math.min(0.5, (wall ? wall.distance : 0.7) - 0.1)); // sunucudaki çıkış noktasıyla aynı
    this.arrowGuide.show(
      [_eye.x + _fwd.x * ahead, _eye.y + _fwd.y * ahead - 0.05, _eye.z + _fwd.z * ahead],
      [_fwd.x, _fwd.y, _fwd.z],
      this.bowDraw,
      this.weapon.arrowType,
      this.world.map,
      this.liveSolids,
    );
  }

  /** Elinde bomba varken nereye düşeceğini göster */
  updateTrajectory(controls) {
    const wp = this.weapon;
    if (
      !controls ||
      wp.def.kind !== "grenade" ||
      !(wp.nades[wp.current] > 0) ||
      wp.throwT > 0
    ) {
      this.trajectory.hide();
      return;
    }
    this.aim();
    // Sunucudaki başlangıç noktasıyla aynı: gözden biraz ileride, duvarın dibindeysen gözden
    const wall = this.physics.raycast(_eye, _fwd, 0.6, this.local.collider);
    const ahead = Math.max(
      0,
      Math.min(0.5, (wall ? wall.distance : 0.6) - 0.15),
    );
    const o = [
      _eye.x + _fwd.x * ahead,
      _eye.y + _fwd.y * ahead - 0.1,
      _eye.z + _fwd.z * ahead,
    ];
    const d = [r3(_fwd.x), r3(_fwd.y), r3(_fwd.z)];
    this.trajectory.show(
      o,
      d,
      r2(this.charge),
      wp.current,
      this.liveSolids,
      !!this.chargeStart,
    );
  }

  /**
   * Bazuka lazeri (Half-Life RPG): sağ tık basılıyken bakılan yerde kırmızı nokta çıkar ve nokta
   * sunucuya bildirilir; uçuştaki roket bu noktaya döner. Bırakınca lazer kapanır, roket dümdüz gider.
   */
  updateLaser(now, controls) {
    const w = this.weapon.def;
    const on = controls && this.alive && !!w.GUIDED && this.input.rightDown;
    // Atıştan sonraki doldurma animasyonu ekranın yarısını kapatıyor: sağ tık basılıyken
    // animasyonu gizle, sadece kırmızı nokta görünsün (doldurma arkada devam eder)
    this.weapon.hideForLaser = on && this.weapon.reloading;
    if (!on) {
      if (this.laser) {
        this.laser = null;
        this.laserDot.hide();
        this.net.emit(MSG.LASER, { p: null });
      }
      return;
    }
    this.aim();
    const range = w.LASER_RANGE;
    const hit = this.physics.raycast(_eye, _fwd, range, this.local.collider);
    if (hit) _end.set(hit.point.x, hit.point.y, hit.point.z);
    else _end.copy(_eye).addScaledVector(_fwd, range);
    this.laser = [r2(_end.x), r2(_end.y), r2(_end.z)];
    this.laserPoint.copy(_end); // nokta, kamera bu karede güncellendikten sonra çizilir (bkz. update)
    if (now - this.laserSent >= 50) {
      this.laserSent = now;
      this.net.emit(MSG.LASER, { p: this.laser });
    }
  }

  /** Sunucuyla aynı sabit adımlı fizikle bombaları ilerlet */
  updateGrenades(now) {
    const solids = this.liveSolids;
    for (const [gid, g] of this.grenades) {
      if (g.arrow) {
        this.updateArrow(gid, g, now, solids);
        continue;
      }
      const target = Math.floor((now - g.born) / 1000 / (1 / 60));
      let n = 0;
      while (g.steps < target && n++ < 600) {
        g.steps++;
        if (g.rocket) {
          if (g.own && this.laser && WEAPONS[g.t].GUIDED) steerRocket(g.sim, this.laser, WEAPONS[g.t].TURN_RATE);
          stepRocket(g.sim, solids);
          continue;
        }
        stepGrenade(g.sim, g.mine ? this.solids : solids);
        // Sekme sesi: dikey hız yön değiştirdiyse
        if (g.lastVy < -2 && g.sim.v[1] > 0) {
          _tmp.set(g.sim.p[0], g.sim.p[1], g.sim.p[2]);
          this.sfx.bounce(
            Math.max(0, 1 - _tmp.distanceTo(this.camera.position) / 25),
          );
        }
        g.lastVy = g.sim.v[1];
      }
      g.mesh.position.set(g.sim.p[0], g.sim.p[1], g.sim.p[2]);
      if (g.rocket) {
        // Roket arkasında duman izi bırakır; burnu uçuş yönüne bakar (güdümlüyken döner)
        if (g.sim.v[0] || g.sim.v[1] || g.sim.v[2]) {
          this.effects.trail(g.mesh.position);
          _tmp.set(g.sim.v[0], g.sim.v[1], g.sim.v[2]).normalize();
          g.mesh.quaternion.setFromUnitVectors(_yAxis, _tmp);
        }
      } else if (g.mine) {
        // Mayın yere düz oturur; kurulduktan sonra lamba yanıp söner
        g.mesh.position.y -= 0.05;
        const armed = now - g.born > WEAPONS.mine.ARM;
        g.lamp.material = armed && Math.floor(now / 450) % 2 === 0 ? MINE_LAMP_ON : MINE_LAMP_OFF;
      } else g.mesh.rotation.x += Math.hypot(g.sim.v[0], g.sim.v[2]) * 0.05;
      // Sunucudan BOOM gelmezse (kopma vb.) temizle
      if (now - g.born > (g.mine ? WEAPONS.mine.LIFETIME + 3000 : g.rocket ? WEAPONS.bazooka.LIFETIME + 1000 : 6000)) {
        this.scene.remove(g.mesh);
        this.grenades.delete(gid);
      }
    }
  }

  /** Ok: sunucuyla aynı yer çekimli adımlar; uçarken iz bırakır, saplanınca bir süre kalır */
  updateArrow(gid, g, now, solids) {
    if (g.stuckUntil) {
      if (now > g.stuckUntil) {
        this.scene.remove(g.mesh);
        this.grenades.delete(gid);
      }
      return;
    }
    const target = Math.floor((now - g.born) / 1000 / (1 / 60));
    let n = 0;
    let stopped = false;
    while (g.steps < target && n++ < 600 && !stopped) {
      g.steps++;
      stopped = stepArrow(g.sim, solids);
    }
    g.mesh.position.set(g.sim.p[0], g.sim.p[1], g.sim.p[2]);
    const v = g.sim.v;
    if (v[0] || v[1] || v[2]) {
      _tmp.set(v[0], v[1], v[2]).normalize();
      g.mesh.quaternion.setFromUnitVectors(_yAxis, _tmp);
      this.effects.arrowTrail(g.mesh.position, g.a);
    } else if (stopped && !g.stuckUntil) {
      // Yerelde duvara değdi; sunucunun BOOM'u gelene kadar orada beklesin
      g.stuckUntil = now + ARROW.STICK;
    }
    if (now - g.born > ARROW.LIFETIME + 1500 && !g.stuckUntil) {
      this.scene.remove(g.mesh);
      this.grenades.delete(gid);
    }
  }

  updateCamera(dt) {
    if (this.final.running) return this.final.camera(dt);
    const l = this.local;
    const cam = this.camera;
    if (this.alive) {
      l.eye(cam.position);
      if (this.glide.lengthSq() > 1e-5) {
        cam.position.add(this.glide);
        this.glide.multiplyScalar(Math.exp(-dt * 12));
      }
      cam.rotation.set(l.pitch, l.yaw, 0);
      const v = l.velocity;
      this.feel.scale = this.settings.shake ?? 1;
      this.feel.update(dt, {
        speed: l.moving || l.sliding ? Math.hypot(v.x, v.z) : 0,
        side: v.x * Math.cos(l.yaw) - v.z * Math.sin(l.yaw),
        ground: l.onGround,
        running: l.running,
        crouching: l.crouching,
        sliding: l.sliding,
        ads: Math.max(this.weapon.adsT ?? 0, this.weapon.scope > 0 ? 1 : 0),
      });
      this.feel.apply(cam);
    } else {
      // Ölüm kamerası: önce yere düş, sonra seni vuran oyuncuya dön
      this.deathT += dt;
      const k = Math.min(1, this.deathT / 0.5);
      cam.position.set(
        l.position.x,
        l.position.y + PLAYER.EYE - k * 1.2,
        l.position.z,
      );
      const killer = this.killerId ? this.remotes.get(this.killerId) : null;
      if (
        killer &&
        killer.visible &&
        this.deathT > 0.55 &&
        this.state !== "ended"
      ) {
        const m = Math.min(1, (this.deathT - 0.55) / 1.1);
        const ease = m * m * (3 - 2 * m);
        // Katilin omzunun arkasına uç ve onu takip et (araya duvar girerse yaklaş)
        const yaw = killer.root.rotation.y;
        _tmp.copy(killer.root.position);
        _tmp.y += 1.5;
        _dir.set(Math.sin(yaw) * 3 + Math.cos(yaw) * 0.7, 0.9, Math.cos(yaw) * 3 - Math.sin(yaw) * 0.7);
        let back = _dir.length();
        _dir.divideScalar(back);
        const wall = this.physics.raycast(_tmp, _dir, back, this.local.collider);
        if (wall) back = Math.max(0.4, wall.distance - 0.25);
        _end.copy(_tmp).addScaledVector(_dir, back);
        cam.position.lerp(_end, ease);
        // Katilin baktığı yöne doğru: ne gördüğü anlaşılsın
        _tmp.x -= Math.sin(yaw) * 2 * ease;
        _tmp.z -= Math.cos(yaw) * 2 * ease;
        this.deathLook.lerp(_tmp, Math.min(1, dt * (2 + ease * 8)));
        cam.lookAt(this.deathLook);
        cam.rotation.z = 0.6 * (1 - ease);
      } else cam.rotation.set(l.pitch * (1 - k) + k * 0.3, l.yaw, k * 0.6);
    }

    // Dürbün / nişan yakınlaştırması, hızlı koşuda hafif FOV açılması
    const wp = this.weapon;
    const scope = this.alive ? wp.scope : 0;
    let fov;
    if (scope > 0) fov = WEAPONS.awp.ZOOM_FOV[scope - 1];
    else {
      const ads = this.alive ? wp.adsT : 0;
      const sprint = this.alive ? wp.sprint : 0;
      const draw = this.alive && wp.def.kind === "bow" ? wp.draw : 0;
      fov =
        this.settings.fov *
        (1 - (1 - ADS.FOV_MULT) * ads) *
        (1 + 0.08 * sprint) *
        (1 - 0.1 * draw); // yay gerildikçe hafif yakınlaşma
      // Yay: sağ tık basılıyken yakınlaşma
      const zoom = this.alive && wp.def.kind === "bow" && this.input.rightDown && this.input.locked ? 1 : 0;
      this.bowZoom += (zoom - this.bowZoom) * Math.min(1, dt * 14);
      fov /= 1 + (WEAPONS.bow.ZOOM - 1) * this.bowZoom;
      this.slideFov += ((this.alive && l.sliding ? 1 : 0) - this.slideFov) * Math.min(1, dt * 10);
      fov *= 1 + 0.07 * this.slideFov;
    }
    if (this.alive) fov += this.feel.fov * (fov / this.settings.fov);
    if (this.fov === null || Math.abs(fov - this.fov) > 0.01) {
      this.fov = fov;
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  updateHud(now) {
    const hud = this.hud;
    const wp = this.weapon;
    hud.setHealth(this.alive ? this.hp : 0);
    hud.setAmmo(wp.def, wp.count, wp.reloading && this.alive, wp.reserveCount);
    hud.setStamina(
      this.alive && this.state !== "ended"
        ? this.local.stamina / PLAYER.STAMINA_MAX
        : null,
      this.local.exhausted,
    );
    const poisonedMe = this.alive && (this.myFlags & FLAG.POISONED) !== 0;
    hud.setPoison(
      this.alive ? Math.max(this.effects.poisonDensity(this.camera.position), poisonedMe ? 0.55 : 0) : 0,
    );
    hud.setBurning(this.alive && (this.myFlags & FLAG.BURNING) !== 0);
    hud.setArrows(this.alive && wp.def.kind === "bow" && this.state !== "ended" ? wp.arrows : null, wp.arrowType);
    hud.setWeapons(
      wp.current,
      wp.owned,
      wp.nades,
      this.alive && this.state !== "ended",
    );
    if (this.mode === "gun") {
      const level = (id) => this.stats.get(id)?.lv ?? 0;
      let lead = null;
      for (const p of this.roster.values()) {
        if (p.id === this.myId) continue;
        if (!lead || level(p.id) > lead.lv) lead = { name: p.name, lv: level(p.id) };
      }
      const next = GUN_LADDER[level(this.myId) + 1];
      hud.setGunScores(level(this.myId) + 1, (lead?.lv ?? 0) + 1, lead?.name ?? "-", GUN_LADDER.length, next ? WEAPONS[next].NAME : "ZAFER");
    } else if (this.mode === "ffa") {
      // Herkes Tek: solda benim puanım, sağda en yüksek puanlı rakip
      const score = (id) => {
        const st = this.stats.get(id);
        return st
          ? playerScore({ kills: st.k, assists: st.a, deaths: st.d, revenges: st.rv })
          : 0;
      };
      let lead = null;
      for (const p of this.roster.values()) {
        if (p.id === this.myId) continue;
        const sc = score(p.id);
        if (!lead || sc > lead.sc) lead = { name: p.name, sc };
      }
      hud.setFfaScores(score(this.myId), lead?.sc ?? 0, lead?.name ?? "-", this.scoreLimit);
    } else
      hud.setScores(
        this.scores.red,
        this.scores.blue,
        this.scoreLimit,
        this.mode,
      );
    if (this.mode === "ctf" && this.flagState) {
      const st = TEAMS.map((t, i) => this.flagState[i][0]);
      const carrying = this.flagState.some(
        (f) => f[0] === FLAG_STATE.CARRIED && f[1] === this.myId,
      );
      const ownHome = st[TEAMS.indexOf(this.team)] === FLAG_STATE.BASE;
      hud.setFlags(st, this.alive && carrying, ownHome);
    } else hud.setFlags(null);
    hud.setPing(this.myPing);
    const elapsed = this.state === "playing" ? now - this.timeStamp : 0;
    hud.setTime(this.timeLeft - elapsed);
    const scoped = this.alive && wp.scope > 0;
    hud.setScope(scoped);
    hud.setCharge(this.alive ? (this.chargeStart ? this.charge : wp.def.kind === "bow" ? wp.draw : 0) : 0);
    const b = this.blind;
    // Flaş: önce tam beyaz, sürenin son yarısında yavaşça açılır
    hud.setBlind(this.alive && b && now < b.until ? b.k * Math.min(1, (b.until - now) / (b.ms * 0.55)) : 0);
    hud.setFrozen(this.alive && now < this.frozenUntil ? Math.ceil((this.frozenUntil - now) / 1000) : null);
    hud.setHook(this.alive && this.state !== "ended" ? Math.max(0, Math.ceil((this.nextHook - now) / 1000)) : null);
    hud.setLowHealth(
      this.alive &&
        this.state !== "ended" &&
        this.hp > 0 &&
        this.hp < PLAYER.MAX_HP * 0.15,
    );
    hud.setSmoke(this.effects.smokeDensity(this.camera.position));
    // Nişangah açıklığı yumuşak değişsin (yürü/koş/dur geçişlerinde zıplamasın)
    const gap = wp.def.kind === "gun" ? 5 + this.spread() * 500 : 3;
    this.chGap =
      this.chGap === undefined
        ? gap
        : this.chGap +
          (gap - this.chGap) *
            Math.min(1, ((now - (this.chAt ?? now)) / 1000) * 14);
    this.chAt = now;
    hud.setCrosshair(this.chGap);
    this.checkFoe(now);
    hud.setCrosshairStyle((wp.adsT ?? 0) > 0.6 && wp.def.kind === "gun", this.foeAim);
    hud.turn(this.local.yaw);
    hud.setRewards(this.mode === "gun" || !this.alive || this.state === "ended" ? null : this.streaks.have, this.myStreak);
    // AWP'de dürbünsüz nişangah yok (CS gibi); dürbünün kendi çizgileri var.
    // Bazuka lazeri açıkken nişangahın yerini kırmızı nokta alır (Half-Life RPG gibi).
    hud.setCrosshairVisible(
      this.alive && this.state !== "ended" && wp.current !== "awp" && !this.laser,
    );

    if (this.state === "countdown") {
      const n = Math.max(1, Math.ceil((this.countdownEnd - now) / 1000));
      if (n !== this.lastCount) {
        this.lastCount = n;
        this.sfx.countdown(false);
      }
      hud.center(String(n), "count");
    } else if (now < this.fightUntil) {
      if (this.lastCount !== 0) {
        this.lastCount = 0;
        this.sfx.countdown(true);
      }
      hud.center("FIGHT!", "fight");
    } else hud.center("");

    // Doğuş koruması geri sayımı
    const prot =
      this.alive && this.state === "playing" && now < this.protectedUntil;
    hud.setProtection(
      prot ? Math.ceil((this.protectedUntil - now) / 1000) : null,
    );

    if (!this.alive && this.state === "playing") {
      hud.respawn(
        Math.max(0, Math.ceil((this.respawnAt - now) / 1000)),
        this.killedBy,
        this.killerHp,
        this.deathInfo,
      );
    } else hud.respawn(null);

    const showBoard = this.input.down("Tab") && this.state !== "ended";
    if (showBoard) {
      const rows = [...this.roster.values()].map((p) => {
        const s = this.stats.get(p.id) ?? { k: 0, d: 0, a: 0, rtt: 0 };
        return {
          id: p.id,
          name: p.name,
          team: p.team,
          k: s.k,
          a: s.a,
          d: s.d,
          score:
            this.mode === "gun"
              ? (s.lv ?? 0) + 1
              : playerScore({
                  kills: s.k,
                  assists: s.a,
                  deaths: s.d,
                  revenges: s.rv,
                }),
          nemesis: this.nemeses.has(p.id),
          rtt: s.rtt,
          bot: p.bot,
        };
      });
      hud.scoreboard(true, rows, this.myId, this.scores, this.mode);
    } else hud.scoreboard(false);
  }

  get teamColor() {
    return TEAM_INFO[this.team].color;
  }
}
