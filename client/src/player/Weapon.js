import { drawAll } from "../fx/Warmup.js";
import * as THREE from "three";
import {
  WEAPONS,
  DEFAULT_LOADOUT,
  SLOT_OF_CAT,
  reloadMs,
} from "@comic-strike/shared/constants.js";
import { gunMaterial } from "../fx/Toon.js";
import { weaponModel, paintWeapon, isBuilt, mirrorLabels } from "./weapon/build.js";
import { makeHands, paintHands, handQuat, ELBOW } from "./weapon/hands.js";
import { sample, reloadClip, cycleClip, inspectClip, KNIFE } from "./weapon/anim.js";
import { Flash, Puffs } from "./weapon/flash.js";

const DEPLOY_TIME = 260; // ms: silah çekme süresi
const QUICK_DEPLOY = 0.65; // Q ile hızlı geçişte çekme süresi çarpanı
const INSPECT_MS = 2200;
const HIP_ROT = [0.02, 0.05, -0.02]; // kalça duruşunda silah nişangâha doğru hafifçe döner

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (k) => k * k * (3 - 2 * k);
const step = (a, b, t) => ease(clamp((t - a) / (b - a), 0, 1));

/**
 * Silahların ağırlık hissi. kick: atış başına [geri (m), burun yukarı (rad), yana yatma (rad)] tepe değeri
 * w: tepme yayının hızı (ağır silah yavaş toparlanır) · lag: fareye gecikme çarpanı
 */
const FEEL = {
  rifle: { kick: [0.026, 0.042, 0.03], w: 27, lag: 1 },
  carbine: { kick: [0.019, 0.028, 0.022], w: 30, lag: 0.95 },
  smg: { kick: [0.015, 0.022, 0.03], w: 32, lag: 0.75 },
  lmg: { kick: [0.027, 0.032, 0.03], w: 24, lag: 1.5 },
  shotgun: { kick: [0.085, 0.2, 0.06], w: 17, lag: 1.05 },
  awp: { kick: [0.1, 0.17, 0.05], w: 15, lag: 1.35 },
  bazooka: { kick: [0.1, 0.12, 0.05], w: 13, lag: 1.6 },
  flamer: { kick: [0.005, 0.003, 0.006], w: 30, lag: 1.2 },
  freezer: { kick: [0.004, 0.002, 0.005], w: 30, lag: 1.2 },
  popper: { kick: [0.024, 0.13, 0.035], w: 26, lag: 0.6 },
  cannon: { kick: [0.045, 0.3, 0.07], w: 19, lag: 0.8 },
  revolver: { kick: [0.045, 0.32, 0.06], w: 17, lag: 0.75 },
  bow: { kick: [0.02, 0.03, 0.05], w: 18, lag: 0.7 },
};
const LIGHT = { kick: [0, 0, 0], w: 20, lag: 0.6 };

/** Koşu duruşu: silah gövdenin önünde çapraz, tabancada namlu yukarı */
const SPRINT = {
  primary: [-0.035, -0.035, 0.05, -0.12, 0.78, -0.3],
  pistol: [-0.01, -0.03, 0.05, 0.62, 0.16, 0.1],
  melee: [0.0, -0.02, 0.05, 0.35, 0.2, 0.2],
  grenade: [0.01, -0.03, 0.05, 0.2, 0.1, 0.1],
};
const SLIDE = [-0.045, 0.012, 0.02, 0.05, 0.16, 0.34];
const CROUCH = [-0.014, 0.012, 0.014, 0.0, 0.01, -0.07];
const LOWERED = [0.02, -0.26, 0.05, -0.55, 0.12, 0.25];
const POCKET = { left: { p: [-0.18, -0.4, 0.1], palm: [0.4, 0.8, -0.2], thumb: [0.2, 0.3, -1], pose: "open" }, right: { p: [0.12, -0.36, 0.22], palm: [-0.6, 0.5, -0.4], thumb: [0, 0.6, -1], pose: "open" } };

/** Kütle-yay-sönüm: 6 eksen (konum + dönüş) */
class Spring {
  constructor() {
    this.p = new Float64Array(6);
    this.v = new Float64Array(6);
  }
  step(dt, w, z, target) {
    const n = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / n;
    for (let k = 0; k < n; k++)
      for (let i = 0; i < 6; i++) {
        const x = this.p[i] - (target ? target[i] : 0);
        this.v[i] += (-w * w * x - 2 * z * w * this.v[i]) * h;
        this.p[i] += this.v[i] * h;
      }
  }
  /** peak: yayın ulaşacağı tepe sapma */
  hit(i, peak, w) {
    this.v[i] += (peak * w) / 0.53;
  }
  clear() {
    this.p.fill(0);
    this.v.fill(0);
  }
}

/** Dışarı bildirilen doldurma adımları (ses); diğer klip olayları sadece sarsıntı içindir */
const STEPS = new Set(["out", "in", "bolt", "shell", "open", "close"]);

const _o = new Array(6).fill(0);
const _s = new Array(6).fill(0);
const _target = new Array(6).fill(0);
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _inv = new THREE.Matrix4();
const Z = new THREE.Vector3(0, 0, 1);
const A = { p: new THREE.Vector3(), q: new THREE.Quaternion(), pose: "" };
const Bn = { p: new THREE.Vector3(), q: new THREE.Quaternion(), pose: "" };
const add = (o, a, k = 1) => {
  for (let i = 0; i < 6; i++) o[i] += a[i] * k;
};

/**
 * Birinci şahıs silah görünümü (viewmodel) ve silah durumu.
 * Oyuncunun seçtiği ana silah + tabanca + bomba ve herkeste olan bıçak.
 *
 * Modeller weapon/guns.js'te, eller weapon/hands.js'te, anahtar kareler weapon/anim.js'tedir. Burada:
 *  - silah durumu (mermi, şarjör değiştirme, nişan, geçiş),
 *  - hareket: yaylı tepme, fare gecikmesi, yürüyüş, koşu, kayma, zıplama, nişan alma,
 *  - o anki klibin (doldurma, kurma, inceleme) silaha, parçalara ve ellere uygulanması.
 * Duvarların içine girmemesi için ayrı bir sahnede, derinlik temizlenerek çizilir. Sol el: bütün sahne aynalanır.
 */
export class Weapon {
  constructor(aspect) {
    this.scene = new THREE.Scene();
    this.hemi = new THREE.HemisphereLight("#fff4dc", "#6a6f92", 1.75);
    this.scene.add(this.hemi);
    const light = new THREE.DirectionalLight("#fff6e6", 2.1);
    light.position.set(0.7, 2, 1.1);
    this.scene.add(light);
    this.light = light;

    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.01, 10);
    this.mirror = new THREE.Group(); // sol el: x ekseninde ayna
    this.root = new THREE.Group();
    this.root.rotation.order = "YXZ";
    this.scene.add(this.mirror);
    this.mirror.add(this.root);

    this.models = {}; // id → model (ilk kullanımda kurulur, bkz. ensure)
    this.hands = makeHands(this.root);
    this.look = null;
    this.team = "red";
    paintHands(this.hands.geos, null, "red");
    this.flash = new Flash(this.root);
    this.puffs = new Puffs(this.root);
    this.hand = 1; // 1 sağ el, -1 sol el

    this.visible = false;
    this.loadout = { ...DEFAULT_LOADOUT };
    this.current = this.loadout.primary;
    this.previous = "knife";
    this.history = []; // son seçilen silahlar (en yeni başta): Q bu ikisi arasında geçiş yapar
    this.onReloadStep = null; // 'out' | 'in' | 'bolt' | 'shell' | 'open' | 'close': doldurma / kurma anları (ses)
    this.onEject = null; // (konum: Vector3, yön: Vector3, tür: 'rifle'|'pistol'|'shell') kamera uzayında kovan çıkışı
    this.ammo = {};
    this.reserve = {}; // yedek mermi (şarjör değiştirince buradan alınır)
    this.nades = {};
    this._reloading = false;
    this.reloadStart = 0;
    this.hideForLaser = false; // bazuka: doldururken sağ tık → silah modeli gizli
    this.lastShot = 0;
    this.nextFire = 0;
    this.drawStart = 0;
    this.heavy = false;
    this.throwT = 0;
    this.charge = 0; // bomba basılı tutma (0..1): kol geriye çekilir
    this.arrows = [0, 0, 0]; // yay: [normal, alevli, zehirli] ok sayısı
    this.arrowType = 0; // seçili ok türü (E ile değişir)
    this.draw = 0; // yay gerginliği 0..1 (Game ayarlar)
    this.scope = 0; // 0 kapalı, 1-2 dürbün seviyesi
    this.resumeScope = 0;
    this.sprint = 0;
    this.aiming = false; // sağ tık nişan (AWP dışı ateşli silahlar)
    this.adsT = 0; // nişan geçişi 0..1

    // Hareket durumu
    this.clip = null; // { c: klip, start, dur, i: sıradaki olay, kind }
    this.recoil = new Spring();
    this.motion = new Spring();
    this.adsK = 0; // doğrusal nişan ilerlemesi (adsT bunun yumuşatılmışı)
    this.sprintK = 0;
    this.slideK = 0;
    this.crouchK = 0;
    this.scopeOut = 0; // dürbünden çıkınca silah göz hizasından iner
    this.bobT = 0;
    this.bobA = 0;
    this.breath = 0;
    this.airV = 0;
    this.wasGround = true;
    this.shots = 0; // tabanca silindiri kaç adım döndü
    this.pinT = 0;
    this.nockT = 1;
    this.shownArrow = 0;
    this.slash = 0;
    this.shown = null;
    this.outgoing = null; // indirilen eski silah
    this.reset();
  }

  // ---------------- Modeller ----------------

  /** Silah modelini gerekirse kur ve sahneye ekle */
  ensure(id) {
    if (this.models[id]) return this.models[id];
    const m = weaponModel(id);
    paintWeapon(m, this.look?.w);
    m.group.visible = false;
    m.muzzle = new THREE.Vector3(...m.def.muzzle);
    for (const side of ["left", "right"]) if (m.def[side]) m.def[side].on ??= side === "left" && m.parts.pump ? "pump" : null;
    this.root.add(m.group);
    this.models[id] = m;
    return m;
  }

  /** Eldeki silahların shader'larını ve modellerini hazırla (ilk silah değişiminde takılma olmasın) */
  warmup(renderer) {
    for (const id of this.owned) this.ensure(id);
    const vis = Object.values(this.models).map((m) => m.group.visible);
    for (const m of Object.values(this.models)) m.group.visible = true;
    this.flash.group.visible = true;
    this.puffs.group.visible = true;
    // Kamuflajlı gölgelendirici de derlensin: maç ortasında /kamo yazınca takılmasın
    const body = Object.values(this.models)[0]?.parts.body.spin.children[0];
    const probe = new THREE.Mesh(body?.geometry, gunMaterial("view", "orman"));
    this.scene.add(probe);
    drawAll(renderer, this.scene, this.camera);
    this.scene.remove(probe);
    Object.values(this.models).forEach((m, i) => (m.group.visible = vis[i]));
    this.flash.group.visible = false;
    this.puffs.group.visible = false;
    this.prebuild();
  }

  /** Kalan silahları boş zamanlarda teker teker kur (Silah Yarışı, yerden alınan silahlar) */
  prebuild() {
    if (this.prebuilding || typeof requestIdleCallback !== "function") return;
    this.prebuilding = true;
    const next = (deadline) => {
      const id = Object.keys(WEAPONS).find((w) => !this.models[w]);
      if (!id) return;
      if (deadline.timeRemaining() > 6 || deadline.didTimeout) this.ensure(id);
      requestIdleCallback(next, { timeout: 4000 });
    };
    requestIdleCallback(next, { timeout: 4000 });
  }

  show(id) {
    if (this.shown === id && this.models[id]) return;
    this.ensure(id);
    for (const [k, m] of Object.entries(this.models)) m.group.visible = k === id;
    this.shown = id;
    this.restParts(this.models[id]);
    this.flash.attach(this.models[id]);
  }

  /** Bütün takımları yerine koy */
  restParts(m) {
    for (const p of Object.values(m.parts)) {
      p.g.position.copy(p.pivot);
      p.g.rotation.set(0, 0, 0);
      p.spin.rotation.set(0, 0, 0);
      p.g.visible = !p.g.userData.spare;
    }
    m.group.position.set(0, 0, 0);
    m.group.rotation.set(0, 0, 0);
  }

  setTeam(team) {
    if (team === this.team) return;
    this.team = team;
    paintHands(this.hands.geos, this.look, team);
  }

  /** Oyuncunun görünümü (shared/looks.js): ten, eldiven rengi; kol takım renginde */
  setLook(look, team = this.team) {
    const camo = this.look?.w ?? null;
    this.look = look ?? null;
    if ((this.look?.w ?? null) !== camo) for (const m of Object.values(this.models)) paintWeapon(m, this.look?.w);
    this.team = team;
    paintHands(this.hands.geos, this.look, team);
  }

  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  setHand(h) {
    this.hand = h === "left" ? -1 : 1;
    this.mirror.scale.x = this.hand;
    mirrorLabels(this.hand < 0);
  }

  /** Namlu ucunun kamera uzayındaki yeri (iz ve alev başlangıcı) */
  muzzlePos(out = new THREE.Vector3()) {
    const m = this.models[this.current];
    if (!m) return out.set(0.1 * this.hand, -0.1, -0.6);
    this.scene.updateMatrixWorld();
    return m.group.localToWorld(out.copy(m.muzzle));
  }

  /** Namlu ucunun dünyadaki yeri: ana kamerada aynı ekran noktasına denk gelir */
  muzzleWorld(camera, out = new THREE.Vector3()) {
    this.muzzlePos(out);
    const k = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((this.camera.fov * Math.PI) / 360);
    out.x *= k;
    out.y *= k;
    return camera.localToWorld(out);
  }

  // ---------------- Durum ----------------

  get def() {
    return WEAPONS[this.current];
  }

  /** Eldeki silahlar, yuva sırasıyla */
  get owned() {
    const l = this.loadout;
    return l.only ?? [l.primary, l.pistol, "knife", l.nade]; // only: Silah Yarışı
  }

  slotWeapon(slot) {
    return this.owned.find((id) => SLOT_OF_CAT[WEAPONS[id].cat] === slot);
  }

  /** Şarjör değiştiriliyor mu. Dışarıdan false yapılırsa (sunucu mermiyi verdi, donma) animasyon biter. */
  get reloading() {
    return this._reloading;
  }
  set reloading(v) {
    this._reloading = v;
    if (!v && this.clip?.kind === "reload") this.endClip();
  }

  /** HUD için: elindeki silahın yedek mermisi (silah değilse null) */
  get reserveCount() {
    return this.def.kind === "gun" ? (this.reserve[this.current] ?? 0) : null;
  }

  /** Elindeki silahın hem şarjörü hem yedeği bitti mi */
  get dry() {
    return (
      this.def.kind === "gun" &&
      !(this.ammo[this.current] > 0) &&
      !(this.reserve[this.current] > 0)
    );
  }

  /** HUD için: elindeki silahın mermisi / bomba sayısı (bıçakta null) */
  get count() {
    if (this.def.kind === "bow") return this.arrows[this.arrowType] ?? 0;
    if (this.def.kind === "gun") return this.ammo[this.current];
    if (this.def.kind === "grenade") return this.nades[this.current];
    return null;
  }

  has(id) {
    if (!WEAPONS[id] || !this.owned.includes(id)) return false;
    return WEAPONS[id].kind !== "grenade" || this.nades[id] > 0;
  }

  /** Doğuşta / silah seçimi uygulanınca: sunucunun verdiği mermi ve bombalarla */
  reset(ammo, nades, loadout, reserve, arrows) {
    if (loadout) this.loadout = { ...loadout };
    if (arrows) this.arrows = [...arrows];
    this.draw = 0;
    const l = this.loadout;
    // Silah Yarışı'nda sadece verilen silahlar vardır
    const [first, second] = l.only ? [l.only[0], l.only[1] ?? l.only[0]] : [l.primary, l.pistol];
    this.ammo = {
      [l.primary]: ammo?.[l.primary] ?? WEAPONS[l.primary].MAG_SIZE,
      [l.pistol]: ammo?.[l.pistol] ?? WEAPONS[l.pistol].MAG_SIZE,
    };
    this.reserve = {
      [l.primary]: reserve?.[l.primary] ?? WEAPONS[l.primary].RESERVE ?? 0,
      [l.pistol]: reserve?.[l.pistol] ?? WEAPONS[l.pistol].RESERVE ?? 0,
    };
    this.nades = { [l.nade]: nades?.[l.nade] ?? WEAPONS[l.nade].COUNT };
    this._reloading = false;
    this.clip = null;
    // Yarıda kalan klip (kurma, doldurma, inceleme) parçaları kaymış bırakmasın: aynı silahla doğunca model yeniden kurulmaz
    if (this.models[this.shown]) this.restParts(this.models[this.shown]);
    this.spinning = false;
    this.charge = 0;
    this.throwT = 0;
    this.lastShot = 0;
    this.nextFire = 0;
    this.scope = 0;
    this.resumeScope = 0;
    this.scopeOut = 0;
    this.aiming = false;
    this.adsT = this.adsK = 0;
    this.pinT = 0;
    this.nockT = 1;
    this.recoil.clear();
    this.motion.clear();
    if (l.only) {
      this.ammo = { [first]: ammo?.[first] ?? WEAPONS[first].MAG_SIZE };
      this.reserve = { [first]: reserve?.[first] ?? 0 };
      this.nades = {};
    }
    this.current = first;
    this.previous = second;
    this.history = [...new Set([first, second])];
    this.deployTime = null;
    this.outgoing = null;
    this.drawStart = performance.now();
    // Menüde (ilk kurulumda) model kurulmaz: açılış hızlı kalsın, warmup hazırlar
    if (ammo || this.shown) this.show(this.current);
  }

  /** Silah değiştir. Değiştiyse true döner. */
  switchTo(id, now, quick = false) {
    if (id === this.current || !WEAPONS[id] || !this.has(id)) return false;
    // Eski silah iner, yenisi kalkar. Elden çıkmış bomba indirilmez.
    const gone = this.def.kind === "grenade" && !(this.nades[this.current] > 0);
    this.outgoing = gone || !this.visible ? null : this.shown;
    this.previous = this.current;
    this.current = id;
    // Son seçilen silahlar: en yeni başta, tekrarsız
    this.history = [id, ...this.history.filter((w) => w !== id)].slice(0, 4);
    this._reloading = false;
    this.endClip();
    this.spinning = false;
    this.scope = 0;
    this.resumeScope = 0;
    this.aiming = false;
    this.throwT = 0;
    this.pinT = 0;
    this.nockT = 1;
    this.shownArrow = this.arrowType;
    const deploy = (WEAPONS[id].DEPLOY ?? DEPLOY_TIME) * (quick ? QUICK_DEPLOY : 1);
    this.drawStart = now;
    this.deployTime = deploy;
    this.nextFire = Math.max(this.nextFire, now + deploy);
    this.ensure(id);
    if (!this.outgoing) this.show(id);
    return true;
  }

  /**
   * Q: son seçilen iki silah arasında geçiş. Elindekinden önce seçtiğin ve hâlâ kullanılabilir olan
   * silahı döner (bombası bittiyse bir öncekine bakar; hiçbiri yoksa sıradaki silah).
   */
  get quickSwitchTarget() {
    for (const id of this.history) if (id !== this.current && this.has(id)) return id;
    for (const id of this.owned) if (id !== this.current && this.has(id)) return id;
    return null;
  }

  /** Tekerlek ile sıradaki/önceki silah */
  cycle(dir) {
    const list = this.owned;
    let i = list.indexOf(this.current);
    for (let n = 0; n < list.length; n++) {
      i = (i + dir + list.length) % list.length;
      if (this.has(list[i])) return list[i];
    }
    return this.current;
  }

  canFire(now) {
    if (!this.visible || this.reloading || now < this.nextFire) return false;
    const d = this.def;
    if (d.kind === "gun") return this.ammo[this.current] > 0;
    if (d.kind === "grenade") return this.nades[this.current] > 0;
    if (d.kind === "bow") return this.arrows[this.arrowType] > 0;
    return true;
  }

  /** Bu silahın viewmodel'inde sağ/sol (ateş izi başlangıcı için) */
  get side() {
    return this.hand;
  }

  fire(now, heavy = false, lunge = false) {
    const d = this.def;
    this.lastShot = now;
    this.nextFire = now + (heavy ? d.HEAVY_INTERVAL : d.FIRE_INTERVAL);
    this.endClip();
    if (d.kind === "melee") {
      this.heavy = heavy;
      this.slash = 1 - this.slash;
      if (lunge) this.play(KNIFE.lunge, now, 620, "slash");
      else if (heavy) this.play(KNIFE.stab, now, 760, "slash");
      else this.play(this.slash ? KNIFE.a : KNIFE.b, now, 430, "slash");
      return;
    }
    const f = FEEL[this.current] ?? LIGHT;
    const R = this.recoil;
    const rnd = () => Math.random() - 0.5;
    R.hit(2, f.kick[0], f.w);
    R.hit(3, f.kick[1] * (0.9 + Math.random() * 0.2), f.w);
    R.hit(5, f.kick[2] * 2.2 * rnd(), f.w);
    R.hit(4, f.kick[1] * 0.5 * rnd(), f.w);
    R.hit(0, f.kick[0] * 0.16 * rnd(), f.w);
    R.hit(1, f.kick[0] * 0.12, f.w);
    if (d.kind === "bow") {
      this.arrows[this.arrowType] = Math.max(0, this.arrows[this.arrowType] - 1);
      this.draw = 0;
      this.nockT = 0;
      return;
    }
    this.ammo[this.current]--;
    if (d.SPRAY) return; // püskürtmede namlu patlaması yok (parçacıkları Effects çizer)
    this.shots++;
    if (this.current === "awp" && this.scope > 0) {
      // Atıştan sonra dürbün kapanır, kurma bitince geri açılır
      this.resumeScope = this.ammo.awp > 0 ? this.scope : 0;
      this.scope = 0;
      this.scopeOut = 1;
    }
    const m = this.ensure(this.current);
    if (m.def.flash) this.flash.fire(now, m.def.flash, this.adsT);
    if (m.def.back) this.puffs.burst(m.def.back, 7, 0.09, [0, 0, 1.4]);
    // Elle kurulan silah: mekanizma / pompa klibi (son mermide doldurma klibi kurar)
    const cyc = this.ammo[this.current] > 0 ? (m.cycle ??= cycleClip(m.def)) : null;
    if (cyc) this.play(cyc, now, d.FIRE_INTERVAL * 0.94, "cycle");
    else if (m.def.eject && this.current !== "awp" && this.current !== "shotgun") this.eject();
  }

  /** Kovan çıkışı: kamera uzayında konum ve yön */
  eject(n = 1) {
    const m = this.models[this.current];
    if (!this.onEject || !m || !this.root.visible) return;
    const cat = this.current === "shotgun" ? "shell" : this.def.cat === "pistol" ? "pistol" : "rifle";
    this.scene.updateMatrixWorld();
    for (let i = 0; i < n; i++) {
      if (this.current === "revolver") {
        // Açık silindirden geriye dökülür
        _v.set(0, 0.0515, 0).add(m.parts.cyl.g.position).sub(m.parts.cyl.pivot);
        _v2.set((Math.random() - 0.5) * 0.5, -0.3, 1);
      } else {
        _v.set(...m.def.eject);
        _v2.set(1, 0.55 + Math.random() * 0.35, 0.25 + Math.random() * 0.3);
      }
      const p = m.group.localToWorld(_v.clone());
      const q = m.group.localToWorld(_v.clone().add(_v2)).sub(p).normalize();
      this.onEject(p, q, cat);
    }
  }

  throwNade(now) {
    this.nades[this.current]--;
    this.lastShot = now;
    this.nextFire = now + this.def.FIRE_INTERVAL;
    this.throwT = 1;
    this.endClip();
  }

  /** Bu silahla sağ tık nişan alınabilir mi (AWP'nin kendi dürbünü var) */
  get canAim() {
    return this.def.kind === "gun" && this.current !== "awp";
  }

  /** Dürbün seviyesini değiştir (sadece AWP) */
  toggleScope() {
    if (this.current !== "awp" || this.reloading) return;
    if (this.clip?.kind === "inspect") this.endClip();
    this.resumeScope = 0;
    this.scope = (this.scope + 1) % (this.def.ZOOM_FOV.length + 1);
    if (!this.scope) this.scopeOut = 1;
  }

  startReload(now) {
    const d = this.def;
    if (
      d.kind !== "gun" ||
      this.reloading ||
      this.ammo[this.current] >= d.MAG_SIZE ||
      !(this.reserve[this.current] > 0)
    )
      return false;
    this.reloadStart = now;
    const ammo = this.ammo[this.current];
    this.reloadTime = reloadMs(d, ammo); // şarjörde mermi varsa kısa (taktik), boşsa kurma kolu da çekilir
    const m = this.ensure(this.current);
    const need = Math.min(d.MAG_SIZE - ammo, this.reserve[this.current]);
    const key = `${ammo > 0 ? "t" : "e"}${this.current === "shotgun" ? need : ""}`;
    const c = ((m.reloads ??= {})[key] ??= reloadClip(m.def, !(ammo > 0), need));
    if (c) this.play(c, now, this.reloadTime, "reload");
    this._reloading = true;
    this.scope = 0;
    this.resumeScope = 0;
    return true;
  }

  /** Silahı incele (ateş, doldurma, nişan ve silah değişimi keser) */
  inspect(now) {
    if (this.reloading || this.clip || this.aiming || this.scope || now < this.nextFire || this.throwT > 0 || this.draw > 0) return false;
    const m = this.ensure(this.current);
    m.inspect ??= inspectClip(m.def, this.def.cat);
    this.play(m.inspect, now, INSPECT_MS, "inspect");
    return true;
  }

  play(c, start, dur, kind) {
    this.endClip();
    this.clip = { c, start, dur, i: 0, kind };
  }

  /** Klibi bitir: parçalar yerine döner (silahın kendisi yayla toparlanır) */
  endClip() {
    const k = this.clip;
    if (!k) return;
    this.clip = null;
    // Yarıda kesildiyse sıçramasın: kalan sapma yaya aktarılır, yumuşakça söner
    if (k.c.gun && k.last) for (let i = 0; i < 6; i++) this.motion.p[i] += k.last[i];
    const m = this.models[this.shown];
    if (m) this.restParts(m);
  }

  // ---------------- Kare güncellemesi ----------------

  update(dt, now, player, look) {
    const d = this.def;
    if (this.reloading && now - this.reloadStart >= this.reloadTime) {
      // Tahmin: yedekten şarjöre aktar (sunucunun AMMO mesajı kesin değeri getirir)
      const take = Math.max(
        0,
        Math.min(
          d.MAG_SIZE - this.ammo[this.current],
          this.reserve[this.current] ?? 0,
        ),
      );
      this.ammo[this.current] += take;
      this.reserve[this.current] = (this.reserve[this.current] ?? 0) - take;
      this.reloading = false;
    }
    if (this.resumeScope && now >= this.nextFire) {
      this.scope = this.resumeScope;
      this.resumeScope = 0;
    }
    if (!this.visible) return;

    // Silah değişimi: önce eski iner, sonra yenisi kalkar
    const deploy = this.deployTime ?? d.DEPLOY ?? DEPLOY_TIME;
    const drawK = clamp((now - this.drawStart) / deploy, 0, 1);
    const lowT = d.TWIRL ? 0.16 : 0.36;
    const low = this.outgoing && drawK < lowT;
    this.show(low ? this.outgoing : this.current);
    if (!low) this.outgoing = null;
    const m = this.models[this.shown];
    const sd = WEAPONS[this.shown];
    const f = FEEL[this.shown] ?? LIGHT;

    this.updateState(dt, now, player, d);
    // Dürbün açıkken silah görünmez (ekranda dürbün maskesi var).
    // Bazukada şarjör değiştirirken sağ tık basılıysa animasyon gizlenir, sadece lazer noktası kalır
    // (doldurma arkada sürer; görüş kapanmasın diye).
    this.root.visible = this.scope === 0 && !this.hideForLaser;

    const a = Math.max(this.adsT, ease(this.scopeOut) * 0.92);
    const calm = 1 - 0.86 * a;
    const o = _o.fill(0);

    // Duruş: koşu, kayma, çömelme
    const sp = ease(this.sprintK);
    const sl = ease(this.slideK);
    if (sp > 0) add(o, SPRINT[sd.cat], sp * (1 - sl));
    if (sl > 0) add(o, SLIDE, sl * (1 - a));
    add(o, CROUCH, ease(this.crouchK) * (1 - a) * (1 - sl));

    // Yürüyüş: sekiz çizen salınım; koşuda büyür. Dururken nefes
    const run = 1 + sp * 1.9;
    const amp = this.bobA * calm * run * (sd.cat === "pistol" ? 0.9 : 1);
    const s1 = Math.sin(this.bobT), s2 = Math.sin(this.bobT * 2);
    o[0] += s1 * 0.0062 * amp;
    o[1] += (s2 * 0.0042 - Math.abs(s1) * 0.002) * amp;
    o[2] += s2 * 0.0018 * amp;
    o[3] += s2 * 0.0075 * amp;
    o[4] += s1 * (0.007 + sp * 0.016) * amp;
    o[5] += s1 * 0.013 * amp;
    this.breath += dt;
    const br = (1 - this.bobA) * (1 - 0.8 * a);
    o[1] += Math.sin(this.breath * 1.7) * 0.0014 * br;
    o[3] += Math.sin(this.breath * 1.7 + 0.6) * 0.004 * br;
    o[5] += Math.sin(this.breath * 0.9) * 0.003 * br;

    // Fare gecikmesi + yana gidişte yatma + havada kalma: yaylı hedef
    const r = clamp(1 / 60 / Math.max(dt, 1e-3), 0.3, 3);
    const lx = clamp(look.dx * r * 0.0011, -0.05, 0.05) * f.lag;
    const ly = clamp(look.dy * r * 0.0011, -0.05, 0.05) * f.lag;
    const v = player.velocity;
    const yaw = player.yaw ?? 0;
    const strafe = v ? clamp(v.x * Math.cos(yaw) - v.z * Math.sin(yaw), -9, 9) : 0;
    const air = player.onGround ? 0 : clamp(-(v?.y ?? 0) * 0.0032, -0.02, 0.026);
    const T = _target;
    T[0] = (-lx * 0.34 - strafe * 0.0007) * this.hand;
    T[1] = ly * 0.3 + air;
    T[2] = 0;
    T[3] = ly * 0.9 + air * 1.6;
    T[4] = lx * 1.15 * this.hand;
    T[5] = (lx * 0.9 - strafe * 0.0085) * this.hand;
    this.motion.step(dt, 13 - f.lag * 2, 0.62, T);
    this.recoil.step(dt, f.w, 0.52);
    add(o, this.motion.p, 1 - 0.8 * a);
    const R = this.recoil.p;
    const k = 1 - a;
    o[0] += R[0] * (0.3 + 0.7 * k);
    o[1] += R[1] * k;
    o[2] += R[2] * (0.55 + 0.45 * k);
    o[3] += R[3] * (0.2 + 0.8 * k);
    o[4] += R[4] * (0.2 + 0.8 * k);
    o[5] += R[5] * (0.45 + 0.55 * k);

    // Klip: doldurma, kurma, inceleme, bıçak
    this.updateClip(m, now, o, a);

    // Çekme / indirme
    if (low) add(o, LOWERED, ease(drawK / lowT));
    else if (drawK < 1) {
      const u = (drawK - (this.previousLow ? lowT : 0)) / (1 - (this.previousLow ? lowT : 0));
      if (d.TWIRL) {
        // Tetik halkasında bir tam tur (yavaşlayarak durur)
        const e = 1 - (1 - clamp(u * 1.12, 0, 1)) ** 3;
        add(o, LOWERED, (1 - step(0, 0.3, u)) * 0.7);
        this.twirl(m, -Math.PI * 2 * e);
        o[1] += Math.sin(Math.min(1, u * 1.1) * Math.PI) * 0.03;
        o[3] += Math.sin(clamp(u, 0, 1) * Math.PI) * 0.12;
      } else add(o, LOWERED, (1 - clamp(u, 0, 1)) ** 2.2);
    } else if (d.TWIRL && !this.clip) m.group.rotation.x = 0;
    this.previousLow = low || (this.previousLow && drawK < 1);
    if (drawK >= 1 && d.TWIRL && m.group.position.lengthSq() > 0 && !low) this.twirl(m, 0);

    if (sd.kind === "grenade") this.updateNade(m, dt, now, o);
    else if (sd.kind === "bow") this.updateBow(m, dt, now, o);
    else {
      this.updateAction(m, now, sd);
      m.group.visible = true;
    }

    // Kalça → nişan: gez ve arpacık tam ekran ortasına gelir
    const hip = m.def.hip;
    const root = this.root;
    const st = m.def.sight;
    const px = hip[0], py = hip[1], pz = hip[2];
    if (st) {
      const arc = Math.sin(a * Math.PI) * 0.012; // geçişte hafif yay çizer
      root.position.set(px + (0 - px) * a + o[0], py + (-st[0] - py) * a + o[1] - arc, pz + (-st[2] - st[1] - pz) * a + o[2]);
    } else root.position.set(px + o[0], py + o[1], pz + o[2]);
    const hr = 1 - a;
    const b = m.def.rot ?? HIP_ROT;
    root.rotation.set(b[0] * hr + o[3], b[1] * hr + o[4], b[2] * hr + o[5] - Math.sin(a * Math.PI) * 0.05);

    this.updateHands(m, dt, now);
    this.flash.update(now, this.root.rotation.z, this);
    this.puffs.update(dt);
  }

  /** Nişan, koşu, çömelme... geçiş sayaçları */
  updateState(dt, now, player, d) {
    const busy = this.reloading || this.clip?.kind === "cycle";
    const aim = this.aiming && !this.reloading;
    if ((aim || this.draw > 0 || this.charge > 0) && this.clip?.kind === "inspect") this.endClip();
    const ms = d.ADS_MS || 220;
    this.adsK = clamp(this.adsK + ((aim ? 1 : -1.15) * dt * 1000) / ms, 0, 1);
    this.adsT = ease(this.adsK);
    if (this.scope > 0) this.scopeOut = 1;
    else this.scopeOut = Math.max(0, this.scopeOut - (dt * 1000) / 300);
    const sprint = player.running && !busy && !aim && !player.sliding && now - this.lastShot > 120 && this.throwT <= 0 && !(this.charge > 0);
    if (sprint && this.clip?.kind === "inspect") this.endClip();
    this.sprintK = clamp(this.sprintK + (sprint ? dt / 0.24 : (-dt * 1000) / Math.max(90, d.SPRINT_OUT_MS || 140)), 0, 1);
    this.sprint = this.sprintK;
    this.slideK = clamp(this.slideK + (player.sliding ? dt / 0.16 : -dt / 0.2), 0, 1);
    this.crouchK = clamp(this.crouchK + (player.crouching ? dt / 0.18 : -dt / 0.18), 0, 1);
    const moving = player.moving && player.onGround && !player.sliding;
    this.bobA += ((moving ? (player.crouching ? 0.55 : 1) : 0) - this.bobA) * Math.min(1, dt * 9);
    if (this.bobA > 0.01) this.bobT += dt * (player.running ? 9.6 : player.crouching ? 5 : 7.4);
    // Zıplama ve iniş: yaya darbe
    const vy = player.velocity?.y ?? 0;
    if (player.onGround && !this.wasGround) {
      const hit = clamp(-this.airV / 11, 0.12, 1.4);
      this.motion.hit(1, -0.034 * hit, 11);
      this.motion.hit(3, -0.11 * hit, 11);
      this.motion.hit(5, 0.04 * hit * (Math.random() < 0.5 ? 1 : -1), 11);
    } else if (!player.onGround && this.wasGround && vy > 2) {
      this.motion.hit(1, -0.014, 11);
      this.motion.hit(3, 0.05, 11);
    }
    this.wasGround = player.onGround;
    this.airV = vy;
  }

  /** Klibi ilerlet: silah sapması, takımlar, olaylar */
  updateClip(m, now, o, ads) {
    const k = this.clip;
    if (!k || this.shown !== this.current) return;
    const t = (now - k.start) / k.dur;
    if (t >= 1) {
      k.last = null;
      if (k.kind !== "reload") this.endClip(); // doldurma, süresi dolunca update() içinde biter
      if (k.kind !== "reload") return;
    }
    const u = clamp(t, 0, 1);
    k.t = u;
    const c = k.c;
    if (c.gun) {
      sample(c.gun, u, _s);
      k.last ??= new Array(6);
      for (let i = 0; i < 6; i++) k.last[i] = _s[i];
      add(o, _s, k.kind === "cycle" ? 1 - ads * 0.75 : 1);
    }
    for (const [name, tr] of Object.entries(c.parts)) {
      const p = m.parts[name];
      if (!p) continue;
      sample(tr, u, _s);
      p.g.position.set(p.pivot.x + _s[0], p.pivot.y + _s[1], p.pivot.z + _s[2]);
      p.g.rotation.set(_s[3], _s[4], _s[5]);
    }
    if (c.vis)
      for (const [name, list] of Object.entries(c.vis)) if (m.parts[name]) m.parts[name].g.visible = list.some(([t0, t1]) => u >= t0 && u < t1);
    while (k.i < c.ev.length && c.ev[k.i][0] <= u) {
      const [, name, imp] = c.ev[k.i++];
      if (imp) {
        const M = this.motion;
        M.hit(2, imp[0] * 0.1, 11);
        M.hit(1, imp[1] * 0.1, 11);
        M.hit(5, imp[2] * 0.22, 11);
        M.hit(3, imp[3] * 0.22, 11);
      }
      if (name === "eject") this.eject();
      else if (name === "cases") this.eject(6);
      else if (name === "puff") this.puffs.burst(m.def.grab.valve.p, 5, 0.035, [-0.25, 0.25, 0.1]);
      if (k.kind !== "slash" && STEPS.has(name)) this.onReloadStep?.(name);
    }
  }

  /** Atışla kendiliğinden oynayan parçalar: mekanizma, sürgü, horoz, silindir */
  updateAction(m, now, sd) {
    const P = m.parts;
    const inClip = this.clip?.c.parts ?? {};
    const own = this.shown === this.current;
    const empty = own && sd.kind === "gun" && !(this.ammo[this.shown] > 0);
    const since = own && this.lastShot ? now - this.lastShot : 1e9;
    const len = Math.min(92, (sd.FIRE_INTERVAL ?? 200) * 0.92);
    const back = since < len ? (since < len * 0.3 ? since / (len * 0.3) : 1 - ease((since - len * 0.3) / (len * 0.7))) : 0;
    const slide = P.slide ?? (this.shown !== "awp" ? P.bolt : null);
    const name = P.slide ? "slide" : "bolt";
    if (slide && !inClip[name]) {
      const locked = empty && !this.reloading && (P.slide || this.shown === "carbine");
      slide.g.position.z = slide.pivot.z + (m.def.slideTravel ?? m.def.boltTravel) * (locked ? 1 : back);
    }
    if (P.hammer) {
      if (this.shown === "revolver") {
        // Tek hareketli: horoz düşer, sonra başparmakla yeniden kurulur; silindir o sırada bir adım döner
        const c = step(150, 300, since);
        P.hammer.g.rotation.x = since < 40 ? 0 : 0.05 + 0.6 * c;
        if (!this.reloading) P.cyl.spin.rotation.z = -((this.shots - 1 + c) * Math.PI) / 3;
      } else P.hammer.g.rotation.x = since < 25 ? 0 : 0.45 + 0.4 * back;
    }
    if (this.shown === "bazooka" && !inClip.mag) P.mag.g.visible = !empty;
    if (this.shown === "lmg" && !inClip.belt) P.belt.g.visible = !empty;
    if (P.belt && since < 90 && !inClip.belt) P.belt.g.position.y = P.belt.pivot.y + Math.sin((since / 90) * Math.PI) * 0.006;
  }

  /** Tabancayı tetik halkası etrafında döndür */
  twirl(m, ang) {
    const y = 0.006, z = -0.028;
    m.group.rotation.x = ang;
    const c = Math.cos(ang), s = Math.sin(ang);
    m.group.position.set(0, y - (y * c - z * s), z - (y * s + z * c));
    this.spinning = ang !== 0 && ang > -Math.PI * 2 + 0.25;
  }

  /** Bomba: basılı tutunca pim çekilir ve kol geriye gerilir, bırakınca fırlatılır */
  updateNade(m, dt, now, o) {
    const P = m.parts;
    this.throwT = Math.max(0, this.throwT - dt * 3);
    const c = this.charge;
    const left = this.nades[this.shown] > 0;
    const own = this.shown === this.current;
    if (c > 0) this.pinT = Math.min(1, this.pinT + dt / 0.42);
    else if (this.throwT <= 0) this.pinT = 0;
    const u = 1 - this.throwT; // atış ilerlemesi
    const thrown = own && this.throwT > 0;
    const since = now - this.lastShot;
    let away = 0;
    if (thrown) {
      const w = 1 - step(0, 0.22, u);
      add(o, [0.05, 0.05, 0.13, 0.75, 0, -0.35], w);
      add(o, [-0.1, 0.075, -0.2, -0.75, 0.25, 0.35], step(0.02, 0.32, u) * (1 - step(0.45, 1, u)));
      away = step(0.45, 1, u);
    } else if (own && this.lastShot && since < 860 && since > 0) away = left ? 1 - step(480, 820, since) : 1;
    if (c > 0) add(o, [0.05, 0.05, 0.13, 0.75, 0, -0.35], step(0.1, 0.55, this.pinT) * (0.35 + 0.65 * ease(c)));
    if (away) add(o, [0.02, -0.3, 0.04, -0.3, 0, 0], away);
    // Bomba elden çıktıktan sonra görünmez; kalan varsa yenisi aşağıdan gelir
    m.group.visible = own ? (thrown ? u < 0.3 : left && !(this.lastShot && since < 400)) : left;
    this.released = thrown && u >= 0.26;
    this.empty = own && !left && !thrown;
    if (P.pin) {
      const k = this.pinT;
      P.pin.g.visible = k < 0.75;
      P.pin.g.position.copy(P.pin.pivot);
      const pull = step(0.38, 0.62, k);
      P.pin.g.position.x -= pull * 0.1;
      P.pin.g.position.y -= pull * 0.03;
      P.pin.g.rotation.z = pull * 0.8;
    }
    if (P.flame) {
      const w = now * 0.013;
      P.flame.g.scale.set(1 + Math.sin(w * 1.7) * 0.12, 1 + Math.sin(w) * 0.16 + Math.sin(w * 2.3) * 0.08, 1);
      P.flame.g.rotation.z = Math.sin(w * 0.7) * 0.14;
    }
  }

  /** Yay: kollar bükülür, ip çeken ele gerilir; atıştan sonra sadaktan yeni ok alınıp takılır */
  updateBow(m, dt, now, o) {
    const P = m.parts;
    const own = this.shown === this.current;
    if (own && this.arrowType !== this.shownArrow && this.nockT >= 1) this.nockT = 0.12; // tür değişti: ok değişir
    this.nockT = Math.min(1, this.nockT + dt / 0.52);
    const n = this.nockT;
    if (n > 0.4) this.shownArrow = this.arrowType;
    const dr = n >= 1 ? ease(this.draw) : 0;
    // Atıştan hemen sonra ip titrer
    const since = now - this.lastShot;
    const twang = this.lastShot && since < 260 ? Math.sin(since * 0.09) * 0.012 * (1 - since / 260) : 0;
    const nz = m.def.nock[2] + 0.235 * dr + twang;
    const ny = m.def.nock[1];
    add(o, [0.05, -0.05, -0.2, 0.06, 0.1, -0.2], dr); // gererken sağ alta çekilir: hedefin önü açık kalır, ok nişangâhı gösterir
    if (dr > 0.85) {
      const w = (dr - 0.85) * 6;
      o[0] += Math.sin(now * 0.021) * 0.0007 * w;
      o[1] += Math.cos(now * 0.026) * 0.0007 * w;
    }
    const flex = 0.24 * dr + twang * 1.5;
    P.limbU.g.rotation.x = flex;
    P.limbD.g.rotation.x = -flex;
    [P.limbU, P.limbD].forEach((l, i) => {
      _v.set(...m.def.tips[i]).sub(l.pivot).applyQuaternion(l.g.quaternion).add(l.pivot);
      _v2.set(0, ny, nz).sub(_v);
      const s = P[`string${i}`].g;
      const len = _v2.length();
      s.visible = true;
      s.position.copy(_v).addScaledVector(_v2, 0.5);
      s.quaternion.setFromUnitVectors(Z, _v2.divideScalar(len));
      s.scale.z = len;
    });
    // Ok: takılıyken çentikte, tazelenirken elde
    const has = this.arrows[this.shownArrow] > 0 || !own;
    const bring = step(0.45, 0.95, n);
    const show = has && (n >= 1 || n > 0.45);
    for (const name of ["arrow", "head0", "head1", "head2"]) {
      const g = P[name].g;
      g.visible = show && (name === "arrow" || name === `head${this.shownArrow}`);
      g.position.set(P[name].pivot.x + (1 - bring) * 0.16, ny - (1 - bring) * 0.34, nz + (1 - bring) * 0.16);
      g.rotation.set((1 - bring) * 0.9, -(1 - bring) * 0.4, 0);
    }
    this.nockAt = [nz, bring, n];
  }

  // ---------------- Eller ----------------

  /** Tutma yerinin o anki konumu (silah kökünde). name: 'rest' | def.grab anahtarı | 'pocket' */
  anchor(m, side, name, ofs, out) {
    const s = side === "left" ? -1 : 1;
    const a = name === "rest" ? m.def[side] : name === "pocket" ? POCKET[side] : (m.def.grab?.[name] ?? m.def[side]);
    if (!a) return null;
    if (!a.q) a.q = handQuat(a.palm, a.thumb, s, new THREE.Quaternion());
    out.p.set(...a.p);
    if (ofs) out.p.add(_v.set(...ofs));
    out.q.copy(a.q);
    const part = m.parts[a.on ?? name];
    if (part && name !== "pocket") {
      out.p.sub(part.pivot).applyQuaternion(part.g.quaternion).add(part.g.position);
      if (!a.still) out.q.premultiply(part.g.quaternion); // still: el parçayla döner gibi yapmaz, sadece izler
    }
    out.pose = a.pose;
    return out;
  }

  placeHand(m, side, keys, t) {
    const h = this.hands[side];
    let pose;
    if (!keys) {
      if (!this.anchor(m, side, "rest", null, A)) {
        h.visible = false;
        return;
      }
      pose = A.pose;
    } else {
      let i = 0;
      while (i < keys.length - 1 && keys[i + 1][0] <= t) i++;
      const [t0, n0, o0] = keys[i];
      const nx = keys[Math.min(i + 1, keys.length - 1)];
      this.anchor(m, side, n0, o0, A);
      const u = nx[0] > t0 ? clamp((t - t0) / (nx[0] - t0), 0, 1) : 0;
      pose = A.pose;
      if (u > 0) {
        this.anchor(m, side, nx[1], nx[2], Bn);
        const e = ease(u);
        const far = n0 !== nx[1];
        if (far) pose = u < 0.12 ? A.pose : u < 0.72 ? "open" : Bn.pose;
        A.p.lerp(Bn.p, e);
        if (far) {
          // Düz çizgide gitmez: dışa ve aşağı kavis
          const k = Math.sin(e * Math.PI) * Math.min(0.035, A.p.distanceTo(Bn.p) * 0.4 + 0.01);
          A.p.y -= k;
          A.p.x += side === "left" ? -k : k;
        }
        A.q.slerp(Bn.q, e);
      }
    }
    h.visible = true;
    h.group.position.copy(A.p);
    h.group.quaternion.copy(A.q);
    h.setPose(pose, keys ? 80 : 130);
  }

  updateHands(m, dt, now) {
    const { left, right } = this.hands;
    const kind = WEAPONS[this.shown].kind;
    const c = this.clip && this.shown === this.current ? this.clip : null;
    if (kind === "bow") {
      // Bir el kabzada, diğeri ipte
      const [nz, bring, n] = this.nockAt;
      const grip = m.def.right;
      left.visible = right.visible = true;
      left.group.position.set(...grip.p);
      handQuat([1, 0, 0], [0, 0.97, -0.2], -1, left.group.quaternion);
      left.setPose("grip");
      const away = n < 0.45 ? step(0, 0.35, n) : 1 - bring;
      right.group.position.set(0.004 + away * 0.16, m.def.nock[1] - 0.008 - away * 0.34, nz + 0.034 + away * 0.16);
      handQuat([-1, -0.12, 0.1], [0.1, 0.95, 0.15], 1, right.group.quaternion);
      right.setPose(n < 0.1 ? "open" : "hook");
    } else if (kind === "grenade") {
      this.placeHand(m, "right", null, 0);
      if (this.released) right.setPose("open", 50);
      right.visible = !this.empty;
      const k = this.pinT;
      left.visible = false;
      if (m.parts.pin && k > 0 && k < 1) {
        const g = m.def.grab.pin;
        left.visible = true;
        const come = step(0, 0.36, k);
        const go = step(0.62, 1, k);
        const pull = step(0.38, 0.62, k);
        const y = m.parts.pin.pivot.y;
        left.group.position.set(-0.02 - (1 - come) * 0.14 - pull * 0.1 - go * 0.12, y - 0.012 - (1 - come) * 0.2 - pull * 0.03 - go * 0.26, 0.012 + (1 - come) * 0.06);
        handQuat(g.palm, g.thumb, -1, left.group.quaternion);
        left.setPose("pinch");
      }
    } else {
      this.placeHand(m, "left", c?.c.left ?? null, c?.t ?? 0);
      this.placeHand(m, "right", c?.c.right ?? null, c?.t ?? 0);
      if (!c?.c.right) {
        if (this.spinning) right.setPose("open", 60);
        else if (now - this.lastShot < 70 && this.shown === this.current && kind === "gun") right.setPose("pull", 30);
      }
      // Tabanca çevrilirken destek eli kenarda bekler
      if (this.spinning) left.visible = false;
    }
    right.elbow.copy(ELBOW[kind === "bow" ? "bow" : kind === "melee" ? "knife" : "right"]);
    left.update(dt);
    right.update(dt);
    this.root.updateMatrix();
    _inv.copy(this.root.matrix).invert();
    if (left.visible) left.aim(_inv);
    if (right.visible) right.aim(_inv);
  }
}
