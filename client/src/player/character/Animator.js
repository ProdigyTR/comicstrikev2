import * as THREE from 'three';
import { B, UPPER, FORE, THIGH, SHIN, ANKLE, ARM_A, EYE, solveIK, restBasis, basis, setLocal } from './rig.js';

// ======================================================================
// Yordamsal animasyon: anahtar kare yoktur, poz her karede hız, bakış ve olaylardan hesaplanır.
//  - Ayaklar adım döngüsünde yere basar, bacaklar ters kinematikle onlara uzanır (her yöne koşu, çömelme aynı kod)
//  - Göğüs hep nişana bakar; kalça gidiş yönüne döner, omurga ikisinin arasını doldurur
//  - Silah nişan çerçevesinde durur, iki el ona uzanır
// Uzay: "karakter uzayı" = gövde grubu; ayaklar y = 0, ileri -Z, sağ +X.
// ======================================================================

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const bell = (t) => Math.sin(Math.PI * clamp(t, 0, 1));

/**
 * Tutuşlar (nişan çerçevesi: iki omzun ortası, bakış yönüne dönük).
 *  p / r: silahın (sağ el kabzası) yeri ve dönüşü   run: hızlı koşarken   yaw: göğüs dönüşü (- : sol omuz önde)
 *  L: sol el silahı tutmuyorsa yeri   kick: geri tepme gücü   sway: koşarken kol sallanması
 */
const HOLDS = {
  long: { p: [0.115, -0.03, -0.25], r: [0, 0.02, 0], yaw: -0.52, run: { p: [0.07, -0.2, -0.24], r: [-0.12, 0.8, 0.3] }, kick: 1, tilt: 0.1 },
  smg: { scale: 1.15, p: [0.11, -0.04, -0.29], r: [0, 0.03, 0], yaw: -0.4, run: { p: [0.1, -0.2, -0.24], r: [0.1, 0.65, 0.3] }, kick: 0.6, tilt: 0.08 },
  heavy: { scale: 1.08, p: [0.17, -0.2, -0.16], r: [0.02, 0.05, 0], yaw: -0.5, run: { p: [0.12, -0.24, -0.18], r: [-0.05, 0.6, 0.2] }, kick: 0.8, tilt: 0.04 },
  shoulder: { scale: 1.1, p: [0.255, 0.0, -0.2], r: [0, 0, 0], yaw: -0.3, run: { p: [0.255, -0.03, -0.18], r: [0.3, 0.06, 0] }, kick: 2, tilt: 0.14 },
  pistol: { scale: 1.28, p: [0.05, 0.0, -0.42], r: [0, 0, 0], yaw: -0.14, run: { p: [0.15, -0.17, -0.27], r: [0.25, 0.25, 0] }, kick: 1.1, two: true, sway: 1 },
  knife: { scale: 1.3, p: [0.21, -0.1, -0.34], r: [0.55, 0.12, 0.1], yaw: -0.3, L: [-0.17, -0.06, -0.25], run: { p: [0.23, -0.2, -0.22], r: [0.5, 0.1, 0] }, kick: 0, sway: 1 },
  nade: { scale: 1.55, p: [0.25, 0.02, -0.2], r: [0.7, 0, 0], yaw: -0.35, L: [-0.1, -0.03, -0.4], run: { p: [0.23, -0.16, -0.24], r: [0.4, 0, 0] }, kick: 0, sway: 1 },
  bow: { scale: 1, p: [0.0, 0.1, -0.6], r: [0, 0, -0.12], yaw: -1.05, bow: true, run: { p: [-0.14, -0.2, -0.32], r: [-0.4, 0.3, 0.7] }, kick: 0.3, tilt: 0.08 },
  none: { p: [0.27, -0.4, -0.06], r: [-1.1, 0, 0], yaw: 0, L: [-0.27, -0.4, -0.06], relaxed: true, run: { p: [0.24, -0.2, -0.24], r: [0.2, 0, 0] }, kick: 0, sway: 1 },
};
HOLDS.spray = { ...HOLDS.heavy, kick: 0.12 }; // püskürtücüler: sürekli ateş, titreme kadar tepme
const HOLD_OF = {
  rifle: 'long', carbine: 'long', awp: 'long', shotgun: 'long', smg: 'smg', lmg: 'heavy', flamer: 'spray', freezer: 'spray', bazooka: 'shoulder',
  popper: 'pistol', cannon: 'pistol', revolver: 'pistol', knife: 'knife', bow: 'bow', none: 'none',
};
export const holdOf = (id) => HOLDS[HOLD_OF[id] ?? 'nade'];

const Y = V(0, 1, 0);
const sA = Math.sin(ARM_A);
const cA = Math.cos(ARM_A);
const REST = {
  armR: restBasis([sA, -cA, 0], [0, 0, 1]), armL: restBasis([-sA, -cA, 0], [0, 0, 1]),
  handR: restBasis([sA, -cA, 0], [0, 0, -1]), handL: restBasis([-sA, -cA, 0], [0, 0, -1]),
  leg: restBasis([0, -1, 0], [0, 0, -1]),
};
// Eller silaha göre: d = bilekten parmaklara, p = baş parmak yönü
const GRIP_R = { d: V(0, -0.28, -1).normalize(), p: V(0, 1, -0.1) };
const GRIP_L = { d: V(0.6, 0.12, -0.8).normalize(), p: V(-0.8, 0.05, -0.6) };
const GRIP_L2 = { d: V(0.42, -0.22, -0.88).normalize(), p: V(0.1, 1, 0) };
const FIST_L = { d: V(0.35, 0.55, -0.75).normalize(), p: V(0.75, 0.3, 0.55) };
const OPEN_L = { d: V(0.1, 0.35, -0.93).normalize(), p: V(0.95, 0.3, 0.1) };
const REST_L = { d: V(0, -1, -0.15).normalize(), p: V(0.1, 0, -1) };
const REST_R = { d: V(0, -1, -0.15).normalize(), p: V(-0.1, 0, -1) };
const DRAW_R = { d: V(-0.55, 0, -0.85).normalize(), p: V(0.1, 1, 0) };
const BOW_L = { d: V(0.1, -0.1, -1).normalize(), p: V(0, 1, 0) };

const e = new THREE.Euler(0, 0, 0, 'YXZ');
const v1 = V();
const v2 = V();
const v3 = V();
const v4 = V();
const q1 = Q();
const q2 = Q();
const q3 = Q();
const qUp = Q();
const qLo = Q();
const qHand = Q();
const m1 = new THREE.Matrix4();
const m2 = new THREE.Matrix4();

// Ölüm: yaylı kukla. Kemik → düşerkenki savrulma ve yerdeki duruş (yerel Euler)
const DEAD = [
  ['spine', [-0.25, 0, 0], [0.06, 0, 0.05]], ['chest', [-0.3, 0, 0], [0.05, 0.08, -0.06]], ['head', [0.5, 0, 0], [0.12, 0.35, 0.16]],
  ['armR', [1.2, 0, 1.1], [0.25, 0, 1.0]], ['foreR', [0.7, 0, 0], [0.35, 0, 0.45]], ['armL', [1.4, 0, -1.2], [0.1, 0, -1.25]], ['foreL', [0.6, 0, 0], [0.3, 0, 0.5]],
  ['handR', [0, 0, 0], [0, 0, 0.3]], ['handL', [0, 0, 0], [0, 0, -0.3]],
  ['thighR', [0.9, 0, 0.1], [0.12, 0, 0.3]], ['shinR', [-0.7, 0, 0], [-0.3, 0, 0]], ['thighL', [0.5, 0, -0.1], [0.75, 0, -0.42]], ['shinL', [-0.9, 0, 0], [-1.25, 0, 0]],
  ['footR', [-0.3, 0, 0], [-0.5, -0.3, 0]], ['footL', [-0.3, 0, 0], [-0.4, 0.2, 0]],
];

export class Animator {
  constructor() {
    this.phase = 0;
    this.t = Math.random() * 20;
    this.w = { move: 0, run: 0, air: 0, crouch: 0, hold: 1, slide: 0 };
    this.vf = 0; // ileri hız (yumuşatılmış)
    this.vr = 0; // sağa hız
    this.vy = 0;
    this.hipYaw = 0;
    this.back = false;
    this.twist = 0; // dururken dönünce ayaklar geride kalır, sonra adım atıp yetişir
    this.shuffle = 0;
    this.pitch = 0;
    this.squash = { x: 0, v: 0 };
    this.recoil = { x: 0, v: 0 };
    this.tail = { x: 0, v: 0, z: 0, vz: 0 };
    this.flinch = V();
    this.flinchV = V();
    this.shootT = 9;
    this.hurtT = 9;
    this.reload = null;
    this.melee = null;
    this.throwT = 9;
    this.emote = null;
    this.blinkAt = 1 + Math.random() * 3;
    this.lid = 0;
    this.look = { x: 0, y: 0, at: 0 };
    this.dead = null;
    this.hold = HOLDS.long;
    this.gp = V(...HOLDS.long.p);
    this.gr = V();
    this.chestYaw = -0.5;
    this.hipsP = V();
    this.chestP = V();
    this.q = { hips: Q(), spine: Q(), chest: Q(), neck: Q(), head: Q() };
  }

  /** Yeni gövde (karakter / kız-erkek değişince) */
  bind(rig, bones) {
    this.rig = rig;
    this.bones = bones;
  }

  setHold(id) {
    this.hold = holdOf(id);
    this.reload = null;
    this.melee = null;
  }

  /**
   * s: { vf, vr, vy, dyaw, pitch, air, run, crouch (0..1) }
   * out: { gun: Group (silahın durduğu yer), left: Vector3 | null (silah uzayında sol el), body: Group }
   */
  update(dt, s, out) {
    if (this.dead) return this.updateDead(dt, out);
    const { w, rig, bones, hold } = this;
    this.t += dt;
    const t = this.t;

    // --- Hareket ağırlıkları ---
    this.vf = damp(this.vf, s.vf, 11, dt);
    this.vr = damp(this.vr, s.vr, 11, dt);
    this.vy = damp(this.vy, s.vy, 14, dt);
    const speed = Math.hypot(this.vf, this.vr);
    w.move = damp(w.move, clamp(speed / 1.6, 0, 1), 14, dt);
    w.run = damp(w.run, s.run && speed > 5.5 ? 1 : 0, 9, dt);
    if (w.air > 0.5 && !s.air) this.squash.v -= clamp(1.2 - this.vy * 0.28, 1.2, 3.6); // yere iniş
    if (w.airOn !== s.air) {
      if (s.air && this.vy > 1) this.squash.v += 1.4;
      w.airOn = s.air;
    }
    w.air = damp(w.air, s.air ? 1 : 0, s.air ? 13 : 18, dt);
    w.crouch = s.crouch;
    this.pitch = damp(this.pitch, clamp(s.pitch, -1.35, 1.35), 26, dt);
    spring(this.squash, 0, 210, 17, dt);
    this.squash.x = clamp(this.squash.x, -0.2, 0.08);
    spring(this.recoil, 0, 260, 21, dt);
    this.recoil.x = Math.min(this.recoil.x, 0.17);
    this.shootT += dt;
    this.hurtT += dt;
    this.throwT += dt;
    const cr = w.crouch;
    // Yerde kayma: çömelik ama koşudan hızlı → bir bacak önde uzanır, gövde arkaya yatar
    w.slide = damp(w.slide, cr > 0.35 && speed > 5 && !s.air ? 1 : 0, 13, dt);
    const sl = w.slide;

    // --- Gidiş yönü: kalça döner; geri giderken adım tersine işler ---
    let ang = speed > 0.3 ? Math.atan2(-this.vr, this.vf) : 0; // + : sola
    const abs = Math.abs(ang);
    if (this.back ? abs < 1.35 : abs > 1.85) this.back = !this.back;
    if (speed < 0.3) this.back = false;
    if (this.back) ang -= Math.sign(ang) * Math.PI;
    // Dururken dönüş: ayaklar geride kalır
    this.twist = clamp(this.twist - s.dyaw, -1.1, 1.1);
    if (w.move > 0.3 || Math.abs(this.twist) > 0.75) this.shuffle = 1;
    if (this.shuffle > 0) {
      this.twist = damp(this.twist, 0, 9, dt);
      if (Math.abs(this.twist) < 0.04) this.shuffle = 0;
    }
    const wantHip = clamp(ang, -1.25, 1.25) * 0.72 * w.move + this.twist * (1 - w.move) + this.chestYaw * 0.35 * (1 - w.move);
    this.hipYaw = damp(this.hipYaw, wantHip, 13, dt);

    // --- Adım döngüsü ---
    const run = w.run;
    const cyc = clamp(0.95 + speed * 0.3, 0.9, 3.3) * (1 - cr * 0.12);
    this.phase += dt * cyc * (this.back ? -1 : 1) * (w.move > 0.02 ? 1 : 0);
    const turnStep = this.shuffle * (1 - w.move) * clamp(Math.abs(this.twist) * 2.4, 0, 1);
    if (turnStep > 0.05) this.phase += dt * 2;
    const stance = 0.58 - run * 0.2 - w.move * 0.06;
    const stride = Math.min(1.02, (speed * stance) / cyc) * (1 - cr * 0.22);
    const ph2 = this.phase * Math.PI * 4;
    const ground = 1 - w.air;
    const mv = w.move * ground * (1 - sl);

    // --- Kalça ---
    const breath = Math.sin(t * 1.9);
    const bob = mv * (0.022 + run * 0.028) * Math.cos(ph2 + 0.6);
    const drop = cr * 0.4 + mv * (0.028 + run * 0.03) + (1 - mv) * 0.018;
    const P = this.hipsP.set(
      Math.cos(this.phase * Math.PI * 2) * 0.02 * mv,
      0.79 - drop - sl * 0.1 + bob + this.squash.x * (1 - cr * 0.5) + breath * 0.003,
      cr * 0.085 + sl * 0.12,
    );
    const leanF = clamp(this.vf * 0.021, -0.16, 0.2) * (1 + run * 0.35) * ground - sl * clamp(this.vf * 0.06, -0.3, 0.55);
    const leanR = clamp(this.vr * 0.018, -0.14, 0.14) * ground;
    const airLean = w.air * clamp(this.vy * 0.02, -0.12, 0.12);
    const { q } = this;
    // Kalça yalpası: adım atan tarafın kalçası düşer
    q.hips.setFromEuler(e.set(-leanF * 0.7 - cr * 0.3 + airLean, this.hipYaw + Math.sin(this.phase * Math.PI * 2) * 0.13 * mv, -leanR * 0.8 + Math.sin(this.phase * Math.PI * 2) * 0.05 * mv, 'YXZ'));

    // --- Göğüs, boyun, kafa ---
    const aimK = 1 - this.runPose(run, dt);
    const holdYaw = hold.yaw * (0.35 + 0.65 * aimK);
    this.chestYaw = damp(this.chestYaw, holdYaw, 10, dt);
    const em = this.emotePose(dt, s, speed);
    spring3(this.flinch, this.flinchV, 170, 14, dt);
    const pit = this.pitch;
    q.chest.setFromEuler(e.set(-0.05 - leanF * 1.1 - cr * 0.2 + pit * 0.34 + this.flinch.x + this.recoil.x * 0.5 + breath * 0.012 + em.lean, this.chestYaw + this.flinch.y - Math.sin(this.phase * Math.PI * 2) * 0.07 * mv + em.yaw, -leanR + this.flinch.z + em.roll, 'YXZ'));
    q.spine.slerpQuaternions(q.hips, q.chest, 0.5);
    this.updateLook(dt, s);
    const tilt = (hold.tilt ?? 0) * aimK;
    q.head.setFromEuler(e.set(clamp(pit, -1.0, 0.95) * 0.86 - cr * 0.02 + this.flinch.x * 1.5 + this.recoil.x * 0.35 + breath * 0.008 + em.nod, this.look.x * 0.35 * (1 - w.move) + this.flinch.y * 0.6 + em.turn, -tilt - leanR * 0.35 + em.tilt, 'YXZ'));
    q.neck.slerpQuaternions(q.chest, q.head, 0.55);

    bones[B.hips].position.copy(P);
    bones[B.hips].quaternion.copy(q.hips);
    setLocal(bones[B.spine], q.hips, q.spine);
    setLocal(bones[B.chest], q.spine, q.chest);
    setLocal(bones[B.neck], q.chest, q.neck);
    setLocal(bones[B.head], q.neck, q.head);
    // Zıplayan baş: iniş ve vuruşta boyun yaylanır
    const chestP = this.chestP.copy(bones[B.spine].off).applyQuaternion(q.hips).add(P).add(v2.copy(bones[B.chest].off).applyQuaternion(q.spine));

    // --- Bacaklar ---
    this.legs(P, stance, stride, speed, mv, run, cr, turnStep);

    // --- Silah + kollar ---
    this.arms(dt, chestP, aimK, mv, run, cr, breath, em, out);

    this.updateFace(dt);
    // At kuyruğu / bant uçları: gecikmeli sarkaç
    const tl = this.tail;
    const tw = -this.vf * 0.045 - Math.abs(this.vr) * 0.012 + this.vy * 0.06 - pit * 0.62;
    tl.v += ((tw - tl.x) * 90 - tl.v * 7) * dt;
    tl.x = clamp(tl.x + tl.v * dt, -0.95, 0.5);
    tl.vz += ((this.vr * 0.05 + s.dyaw * 2.5 / Math.max(dt, 0.008) * 0.05 - tl.z) * 80 - tl.vz * 6) * dt;
    tl.z = clamp(tl.z + tl.vz * dt, -0.7, 0.7);
    bones[B.tail].rotation.set(tl.x + mv * 0.09 * Math.sin(ph2 + 1), 0, tl.z);
  }

  /** Hızlı koşuda silah indirilir; ateş edince hemen nişana döner */
  runPose(run, dt) {
    const busy = this.shootT < 0.7 || this.melee || this.throwT < 0.5 || this.reload;
    this.w.hold = damp(this.w.hold, busy ? 0 : run, busy ? 22 : 10, dt);
    return this.w.hold;
  }

  legs(P, stance, stride, speed, mv, run, cr, turnStep) {
    const { rig, bones, q } = this;
    const dirX = speed > 0.05 ? this.vr / speed : 0;
    const dirZ = speed > 0.05 ? -this.vf / speed : 0;
    const air = this.w.air;
    const up = clamp(this.vy / 5, -1, 1);
    q1.setFromAxisAngle(Y, this.hipYaw);
    for (const [k, sx] of [['R', 1], ['L', -1]]) {
      let u = (this.phase + (sx < 0 ? 0.5 : 0)) % 1;
      if (u < 0) u += 1;
      let along;
      let lift = 0;
      let roll = 0; // ayak ucu (+: burun yukarı)
      if (u < stance) {
        const f = u / stance;
        along = 0.5 - f;
        roll = f > 0.6 ? -((f - 0.6) / 0.4) * 0.75 : f < 0.2 ? (1 - f / 0.2) * 0.32 : 0;
      } else {
        const f = (u - stance) / (1 - stance);
        along = -0.5 + ss(0, 1, f) * 1.06 - (f > 0.8 ? (f - 0.8) * 0.3 : 0);
        lift = Math.sin(Math.PI * Math.min(1, f * 1.02)) ** 0.9 * (0.1 + run * 0.17 + mv * 0.05) + (f < 0.45 ? run * 0.13 * Math.sin((f / 0.45) * Math.PI) : 0);
        roll = f < 0.5 ? -0.75 - run * 0.5 * Math.sin(f * 2 * Math.PI) + f * 1.2 : (f - 0.5) * 0.64;
      }
      if (this.back) roll *= -0.4;
      // Duruş: ayaklar omuz genişliğinde, sol ayak hafif önde (nişan duruşu); çömelirken belirgin
      const idle = 1 - mv;
      const st = this.hold.relaxed ? 0.3 : 1;
      const foot = v2.set(sx * (rig.hip + 0.018 + idle * 0.035 * st + cr * 0.05), 0, sx * (idle * (0.075 * st + cr * 0.13) + 0.0) + cr * 0.02);
      foot.applyQuaternion(q1);
      foot.x += dirX * along * stride * mv;
      foot.z += dirZ * along * stride * mv;
      const step = turnStep * Math.max(0, Math.sin((u - 0.5) * Math.PI * 2)) * 0.09;
      foot.y = lift * mv + step;
      let pitch = roll * mv * (0.45 + run * 0.55) * (1 - cr * 0.4);
      // Çömelirken arkadaki ayak parmak ucunda
      if (cr > 0.01 && sx > 0) pitch -= cr * idle * 0.55;
      // Havada: çıkarken diz çekik, inerken bacaklar yere uzanır
      if (air > 0.01) {
        const tuck = sx > 0 ? 0.3 + up * 0.16 : 0.12 + up * 0.05;
        v3.set(sx * (rig.hip + 0.05), P.y - 0.67 + tuck, sx > 0 ? -0.2 : 0.16 + up * 0.08).applyQuaternion(q1);
        foot.lerp(v3, air);
        pitch += (-0.55 - (sx < 0 ? 0.35 : 0) - pitch) * air;
      }
      const sl = this.w.slide;
      if (sl > 0.01) {
        // Kayarken: sol bacak öne uzanır (burun yukarı), sağ bacak altta kıvrılır
        const far = sx < 0 ? 0.66 : 0.24;
        v3.set(sx * (rig.hip + (sx > 0 ? 0.17 : 0.02)), sx < 0 ? 0.07 : 0.01, 0).applyQuaternion(q1);
        v3.x += dirX * far;
        v3.z += dirZ * far;
        foot.lerp(v3, sl);
        pitch += ((sx < 0 ? 0.75 : -0.35) - pitch) * sl;
      }
      // Topuk kalkınca bilek yükselir (parmak ucu yerde kalır)
      const heel = Math.max(0, -pitch);
      const footQ = q2.setFromEuler(e.set(pitch, this.hipYaw - sx * (0.12 + idle * 0.14), 0, 'YXZ'));
      const ankle = v3.set(0, ANKLE + Math.sin(heel) * 0.13, -(1 - Math.cos(heel)) * 0.1).applyQuaternion(q1).add(foot);
      const hipJ = v4.copy(bones[B[`thigh${k}`]].off).applyQuaternion(q.hips).add(P);
      const pole = v1.set(sx * (0.16 + cr * 0.35), 0.12, -1).applyQuaternion(q1);
      solveIK(hipJ, ankle, THIGH, SHIN, pole, REST.leg, qUp, qLo);
      setLocal(bones[B[`thigh${k}`]], q.hips, qUp);
      setLocal(bones[B[`shin${k}`]], qUp, qLo);
      setLocal(bones[B[`foot${k}`]], qLo, footQ);
    }
  }

  arms(dt, chestP, aimK, mv, run, cr, breath, em, out) {
    const { rig, bones, q, hold } = this;
    // Nişan çerçevesi: omuzların ortası
    const A = v4.set(0, rig.shY - bones[B.chest].rest.y, 0).applyQuaternion(q.chest).add(chestP).clone();
    const pit = this.pitch;
    const rn = 1 - aimK;
    // Tutuş hedefi
    const tp = v1.fromArray(hold.p).lerp(v2.fromArray(hold.run.p), rn);
    const tr = v3.fromArray(hold.r).lerp(v2.fromArray(hold.run.r), rn);
    const ph = this.phase * Math.PI * 2;
    const swing = Math.sin(ph) * mv;
    if (hold.sway) tp.z += swing * 0.13 * rn;
    // Silah salınımı: adımla sekiz çizer
    tp.x += Math.cos(ph) * 0.013 * mv * (1 + rn);
    tp.y += Math.sin(ph * 2) * 0.012 * mv * (1 + rn * 1.4) + breath * 0.004 - this.w.air * clamp(this.vy * 0.006, -0.05, 0.04);
    tr.z += Math.cos(ph) * 0.05 * mv * (1 + rn);
    // Geri tepme
    const rk = this.recoil.x;
    tp.z += rk * 0.32;
    tp.y += rk * 0.09;
    tr.x += rk * (hold.two ? 1.5 : 0.75);
    let curlR = 1.15;
    let curlL = 1.1;
    let gripL = hold.two ? GRIP_L2 : GRIP_L;
    let gripR = GRIP_R;
    let leftFree = null; // sol el silahta değilse nişan çerçevesindeki yeri
    let gunHidden = false;

    if (this.reload) {
      // Şarjör: silah eğilir, sol el kemere inip döner
      const r = this.reload;
      r.t += dt;
      const f = r.t / r.d;
      if (f >= 1) this.reload = null;
      const k = ss(0, 0.14, f) * (1 - ss(0.84, 1, f));
      tr.x += k * 0.38;
      tr.z += k * 0.5;
      tr.y += k * 0.22;
      tp.y -= k * 0.06;
      tp.z += k * 0.05;
      const go = ss(0.12, 0.34, f) * (1 - ss(0.5, 0.7, f));
      r.go = go;
      if (f > 0.74 && f < 0.82) tp.y += 0.02;
    }
    if (this.throwT < 0.55) {
      const f = this.throwT / 0.55;
      const wind = bell(f / 0.36) * (f < 0.36 ? 1 : 0);
      const go = ss(0.2, 0.46, f) * (1 - ss(0.62, 1, f));
      tp.x += wind * 0.05 - go * 0.12;
      tp.y += wind * 0.2 + go * 0.16;
      tp.z += wind * 0.24 - go * 0.36;
      tr.x += wind * 0.9 - go * 0.9;
      gunHidden = f > 0.34;
      if (gunHidden) curlR = 0.35;
    } else if (this.throwT < 0.95 && !hold.two && hold.kick === 0 && !hold.relaxed && hold !== HOLDS.knife) gunHidden = this.throwT < 0.8;
    if (this.melee) {
      const m = this.melee;
      m.t += dt;
      const f = m.t / m.d;
      if (f >= 1) this.melee = null;
      const wind = ss(0, 0.22, f) * (1 - ss(0.22, 0.42, f));
      const cut = ss(0.22, 0.45, f) * (1 - ss(0.6, 1, f));
      if (m.heavy) {
        // Ağır: geriden saplama
        tp.x += wind * 0.08 - cut * 0.14;
        tp.y += wind * 0.14 + cut * 0.08;
        tp.z += wind * 0.24 - cut * 0.26;
        tr.x += -cut * 0.35;
      } else {
        // Hafif: sağdan sola kesik
        const side = m.side;
        tp.x += (wind * 0.16 - cut * 0.36) * side;
        tp.y += wind * 0.12 - cut * 0.02;
        tp.z += -cut * 0.13;
        tr.y += (-wind * 0.7 + cut * 1.25) * side;
        tr.z += cut * 0.7 * side;
      }
    }
    // Konum / dönüş yumuşatması: silah değişince akar
    const sm = this.melee || this.throwT < 0.55 || rk > 0.02 ? 40 : 17;
    this.gp.x = damp(this.gp.x, tp.x, sm, dt);
    this.gp.y = damp(this.gp.y, tp.y, sm, dt);
    this.gp.z = damp(this.gp.z, tp.z, sm, dt);
    this.gr.x = damp(this.gr.x, tr.x, sm, dt);
    this.gr.y = damp(this.gr.y, tr.y, sm, dt);
    this.gr.z = damp(this.gr.z, tr.z, sm, dt);

    const aimPitch = pit * (hold.relaxed ? 0.2 : 1 - rn * 0.75);
    const aimQ = q1.setFromAxisAngle(v2.set(1, 0, 0), aimPitch);
    // Çömelip eğilince silah yüze yaklaşmasın
    const gunP = out.gun.position.copy(this.gp).applyQuaternion(aimQ).add(A);
    const gunQ = out.gun.quaternion.setFromEuler(e.set(this.gr.x, this.gr.y, this.gr.z, 'YXZ')).premultiply(aimQ);
    if (em.hide) gunHidden = true;
    out.gun.visible = !gunHidden;

    // --- Sağ el ---
    const shR = bones[B.armR].off;
    const shL = bones[B.armL].off;
    const S = v2.copy(shR).applyQuaternion(q.chest).add(chestP).clone();
    const targetR = V();
    if (hold.bow) {
      // Yay sol elde; sağ el kirişi yanağa çeker
      gripR = DRAW_R;
      const pull = this.shootT < 0.25 ? 0 : ss(0.45, 1.0, this.shootT) * aimK;
      this.pull = this.shootT < 0.05 ? 0 : pull; // kirişin gerginliği (Character ipi ve oku buna göre çizer)
      targetR.set(0.012, 0.05, 0.06 + pull * 0.42 + (this.shootT < 0.25 ? 0.4 : 0)).applyQuaternion(gunQ).add(gunP);
      curlR = this.shootT < 0.25 ? 0.25 : 1.25;
    } else targetR.copy(gunP);
    if (em.R) {
      targetR.copy(em.R).add(A);
      curlR = em.curl;
      handBasis(em.gR ?? REST_R, null, REST.handR, qHand);
    } else if (hold.relaxed) handBasis(REST_R, aimQ, REST.handR, qHand);
    else handBasis(gripR, gunQ, REST.handR, qHand);
    this.solveArm('R', S, targetR, qHand, hold.bow && !em.R ? v3.set(0.9, 0.25 + rn * -1, 0.8) : v3.set(0.75, -0.9 - pit * 0.2, 0.42), gripR, curlR, em.R || hold.relaxed ? 0 : 1);

    // --- Sol el ---
    S.copy(shL).applyQuaternion(q.chest).add(chestP);
    const targetL = V();
    let bas = gunQ;
    if (hold.bow) {
      gripL = BOW_L;
      targetL.copy(gunP);
      curlL = 1.3;
    } else if (hold.L) {
      leftFree = v1.fromArray(hold.L);
      leftFree.z -= swing * 0.15 * (0.3 + rn);
      leftFree.y -= rn * 0.08;
      if (this.throwT < 0.55) leftFree.z += 0.16 * bell(this.throwT / 0.55);
      gripL = hold.relaxed ? REST_L : hold === HOLDS.nade ? OPEN_L : FIST_L;
      curlL = hold === HOLDS.nade ? 0.35 : hold.relaxed ? 0.7 : 1.5;
      targetL.copy(leftFree).applyQuaternion(aimQ).add(A);
      bas = aimQ;
    } else if (hold.two) {
      if (rn > 0.5) {
        targetL.set(-0.2, -0.2, -0.22 - swing * 0.16).add(A);
        gripL = FIST_L;
        bas = aimQ;
        curlL = 1.4;
      } else targetL.set(-0.034, -0.03, 0.0).applyQuaternion(gunQ).add(gunP);
    } else if (out.left) {
      // Kola uzak geliyorsa kundak boyunca geri kay
      let k = 1;
      for (let i = 0; i < 7; i++) {
        targetL.copy(out.left);
        targetL.z = out.left.z * k;
        targetL.applyQuaternion(gunQ).add(gunP);
        if (targetL.distanceTo(S) < UPPER + FORE + 0.045) break;
        k -= 0.1;
      }
    } else targetL.set(-0.2, -0.25, -0.22).add(A);
    const go = this.reload?.go ?? 0;
    if (go > 0) {
      v1.set(-0.13, -0.4, -0.14).applyQuaternion(q.chest).add(A);
      targetL.lerp(v1, go);
      curlL = 1.1 - bell(go) * 0.4;
    }
    if (em.L) {
      targetL.copy(em.L).add(A);
      gripL = em.gL;
      curlL = em.curl;
      bas = null;
    }
    handBasis(gripL, bas, REST.handL, qHand);
    const under = gripL === GRIP_L ? 1 : gripL === GRIP_L2 ? 0.7 : 0;
    this.solveArm('L', S, targetL, qHand, v3.set(-0.62, -1, 0.12), gripL, curlL, under);
  }

  /** target: avucun tuttuğu nokta. under: avuç içi payı (silahı avuçta tut) */
  solveArm(k, S, target, handQ, pole, grip, curl, under) {
    const { bones, q } = this;
    const right = k === 'R';
    // Bilek = hedef - (avuç merkezi); dinlenme uzayında parmak yönü ve avuç normali
    v1.set(right ? sA : -sA, -cA, 0).multiplyScalar(-0.066);
    v2.set(right ? -cA : cA, right ? -sA : sA, 0).multiplyScalar(-0.036 * under);
    v1.add(v2).applyQuaternion(handQ).add(target);
    solveIK(S, v1, UPPER, FORE, pole, right ? REST.armR : REST.armL, qUp, qLo);
    setLocal(bones[B[`arm${k}`]], q.chest, qUp);
    setLocal(bones[B[`fore${k}`]], qUp, qLo);
    setLocal(bones[B[`hand${k}`]], qLo, handQ);
    bones[B[`fing${k}`]].rotation.z = right ? -curl : curl;
  }

  // ---------------- Yüz ----------------

  updateLook(dt, s) {
    // Göz bebekleri: dururken etrafa kaçamak bakışlar, dönerken dönüş yönüne
    this.look.at -= dt;
    if (this.look.at < 0) {
      this.look.at = 0.8 + Math.random() * 2.6;
      const idle = this.w.move < 0.2 && this.shootT > 2;
      this.look.tx = idle && Math.random() < 0.5 ? (Math.random() - 0.5) * 1.5 : 0;
      this.look.ty = idle && Math.random() < 0.3 ? (Math.random() - 0.5) * 0.7 : 0;
    }
    const turn = clamp((s.dyaw / Math.max(dt, 0.008)) * 0.25, -1, 1);
    this.look.x = damp(this.look.x, (this.look.tx ?? 0) + turn, 16, dt);
    this.look.y = damp(this.look.y, this.look.ty ?? 0, 16, dt);
  }

  updateFace(dt) {
    const { bones, look } = this;
    this.blinkAt -= dt;
    if (this.blinkAt < -0.13) this.blinkAt = Math.random() < 0.18 ? 0.12 : 1.6 + Math.random() * 3.4;
    const angry = this.shootT < 1.1 || this.melee ? 1 : 0;
    const hurt = this.hurtT < 0.42 ? 1 : 0;
    const yell = hurt || this.shootT < 0.22 || this.throwT < 0.4 || this.melee || this.emote?.id === 'dance' ? 1 : 0;
    this.fa = damp(this.fa ?? 0, angry, 18, dt);
    this.fh = damp(this.fh ?? 0, hurt, 26, dt);
    this.fy = damp(this.fy ?? 0, yell * (hurt ? 1.1 : 0.85), 24, dt);
    const { fa, fh, fy } = this;
    // Kapak: 0 tam açık … 1 kapalı
    let lid = 0.24 + fa * 0.17 + fh * 0.85; // canı yanınca gözlerini sıkar
    if (this.blinkAt < 0) lid = Math.max(lid, 1);
    this.lid = damp(this.lid, lid, 45, dt);
    this.poseLids(this.lid);
    bones[B.pupils].position.copy(bones[B.pupils].off).add(v1.set(clamp(-look.x, -1, 1) * 0.0135, clamp(look.y + this.pitch * 0.4, -1, 1) * 0.013, 0));
    // İris kapağın altında kalan kadar kısalır; göz kapanınca kaybolur
    const eye = bones[B.pupils];
    const size = 1 - fa * 0.1 - fh * 0.2;
    const half = 0.04 * size;
    const y = eye.position.y - eye.off.y;
    const top = Math.min(y + half, Math.sin(1.02 - this.lid * 1.95) * EYE.r * EYE.sy * 1.05 + 0.002);
    const open = clamp((top - (y - half)) / (2 * half), 0, 1);
    eye.scale.set(open < 0.12 ? 0.0001 : size, Math.max(0.0001, size * open), size);
    eye.position.y = eye.off.y + (top + y - half) / 2;
    for (const [k, sx] of [['browR', 1], ['browL', -1]]) {
      const b = bones[B[k]];
      b.position.copy(b.off);
      b.position.y += -fa * 0.02 + fh * 0.022 + (this.emote ? 0.014 : 0) + look.y * 0.005;
      b.position.x -= sx * fa * 0.007;
      b.rotation.z = sx * (fa * 0.42 - fh * 0.42 - 0.02);
    }
    const mouth = bones[B.mouth];
    // Gülümseme: kızınca düzleşip ters döner, bağırınca yerini açık ağza bırakır
    const sm = 1 - fa * 1.25 - fh * 1.5;
    mouth.scale.set(1 - fy * 0.96, (Math.abs(sm) < 0.25 ? 0.25 * (Math.sign(sm) || 1) : sm) * (1 - fy * 0.96), 1);
    if (this.rig.skullMouth) mouth.scale.set(1 + fa * 0.06, 1 + fy * 0.3, 1);
    const sh = bones[B.shout];
    const jaw = fy > 0.03 && !this.rig.skullMouth ? fy : 0.0001;
    sh.scale.set(Math.min(1, jaw * 1.3) * (0.8 + fh * 0.2), jaw, jaw < 0.01 ? 0.0001 : 1);
    bones[B.dead].scale.setScalar(0.0001);
  }

  /** Göz kapağı: basık göz küresi etrafında döner (0 açık, 1 kapalı) */
  poseLids(k) {
    const b = this.bones[B.lids];
    b.matrixAutoUpdate = false;
    m1.makeScale(1, EYE.sy, 1);
    m2.makeRotationX(1.02 - k * 1.95);
    b.matrix.copy(m1).multiply(m2).multiply(m1.makeScale(1, 1 / EYE.sy, 1)).setPosition(b.off);
    b.matrixWorldNeedsUpdate = true;
  }

  // ---------------- Olaylar ----------------

  onShoot() {
    this.shootT = 0;
    this.emote = null;
    this.recoil.v += 2.6 * this.hold.kick;
    this.recoil.x = Math.min(this.recoil.x, 0.12);
  }

  /** dir: karakter uzayında darbenin geldiği → itildiği yön (yatay, birim) */
  onHurt(dir) {
    this.hurtT = 0;
    this.emote = null;
    this.flinchV.x += clamp(dir.z, -1, 1) * 4.2;
    this.flinchV.z += -clamp(dir.x, -1, 1) * 3.6;
    this.flinchV.y += (Math.random() - 0.5) * 3;
    this.squash.v -= 0.7;
  }

  onReload(ms) {
    if (!(ms > 0)) return;
    this.reload = { t: 0, d: ms / 1000, go: 0 };
  }

  onMelee(heavy) {
    this.shootT = 0;
    this.emote = null;
    this.side = -(this.side ?? -1);
    this.melee = { t: 0, d: heavy ? 0.62 : 0.4, heavy: !!heavy, side: this.side };
  }

  onThrow() {
    this.throwT = 0;
    this.shootT = 0.5;
    this.emote = null;
  }

  startEmote(id) {
    this.emote = id === 'wave' || id === 'dance' ? { id, t: 0, d: id === 'wave' ? 2.2 : 5 } : null;
  }

  emotePose(dt, s, speed) {
    const o = this.em ??= { R: null, L: null, gL: null, gR: null, vL: V(), vR: V(), GL: { d: V(), p: V() }, GR: { d: V(), p: V() } };
    o.R = o.L = o.gR = o.gL = null;
    o.lean = o.yaw = o.roll = o.nod = o.turn = o.tilt = 0;
    o.hide = false;
    o.curl = 0.1;
    const em = this.emote;
    if (!em) return o;
    em.t += dt;
    if (em.t > em.d || speed > 2.4 || s.air) {
      this.emote = null;
      return o;
    }
    const k = ss(0, 0.22, em.t) * (1 - ss(em.d - 0.25, em.d, em.t));
    if (em.id === 'wave') {
      const a = Math.sin(em.t * 11) * 0.5;
      o.L = o.vL.set(-0.3 - a * 0.13 - 0.05, 0.36 * k - 0.1, -0.12);
      o.gL = o.GL;
      o.GL.d.set(-0.12 - a * 0.7, 1, -0.1);
      o.GL.p.set(1, 0.1 + a * 0.6, 0.1);
      o.tilt = 0.14 * k;
      o.roll = 0.06 * k;
    } else {
      // Dans: kollar sırayla havada, kalça sallanır
      const b = em.t * 7.2;
      const a = Math.sin(b);
      o.hide = true;
      o.L = o.vL.set(-0.3 + a * 0.06, 0.06 + a * 0.27, -0.2);
      o.R = o.vR.set(0.3 + a * 0.06, 0.06 - a * 0.27, -0.2);
      o.gL = o.GL;
      o.gR = o.GR;
      o.GL.d.set(-0.15, 1, -0.35);
      o.GL.p.set(1, 0.2, 0.2);
      o.GR.d.set(0.15, 1, -0.35);
      o.GR.p.set(-1, 0.2, 0.2);
      o.curl = 1.4;
      o.roll = a * 0.17;
      o.yaw = Math.sin(b * 0.5) * 0.35;
      o.tilt = -a * 0.16;
      o.nod = -Math.abs(Math.cos(b)) * 0.12;
      this.squash.x = -Math.abs(Math.cos(b)) * 0.055;
      this.hipYaw += Math.cos(b * 0.5) * 0.03;
    }
    return o;
  }

  // ---------------- Ölüm ----------------

  /** dir: karakter uzayında itilme yönü (yatay, birim) */
  die(dir) {
    const j = DEAD.map(([name, fly, lie]) => {
      const b = this.bones[B[name]];
      e.setFromQuaternion(b.quaternion, 'XYZ');
      const r = () => (Math.random() - 0.5) * 0.3;
      const back = dir.z >= -0.2 ? 1 : -0.55; // öne düşerken kollar öne savrulur
      return { b, x: [e.x, e.y, e.z], v: [0, 0, 0], fly: [fly[0] * back, fly[1], fly[2]], lie: [lie[0] + r(), lie[1] + r() * 0.5, lie[2] + r()] };
    });
    this.dead = {
      t: 0, j, y: 0, vy: 2.3 + Math.random() * 0.5, slide: 0.9 + Math.random() * 0.4, a: 0, va: 1.5, dir: dir.clone(),
      axis: V(dir.z, 0, -dir.x).normalize(), pos: V(), hips: this.hipsP.clone(), hq: this.q.hips.clone(),
      off: 0.15 + 0.11 * Math.max(0, dir.z) + 0.07 * Math.abs(dir.x),
      gun: { v: V(dir.x * 1.6 + (Math.random() - 0.5), 2.8, dir.z * 1.6 - 0.5), w: V(4 + Math.random() * 5, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 9) },
    };
    const { bones } = this;
    this.poseLids(0.12);
    bones[B.dead].scale.setScalar(1);
    bones[B.pupils].scale.setScalar(0.0001);
    bones[B.mouth].scale.set(0.0001, 0.0001, 0.0001);
    if (!this.rig.skullMouth) bones[B.shout].scale.set(0.75, 0.8, 1);
    else bones[B.mouth].scale.set(1, 1.3, 1);
    for (const [k, sx] of [['browR', 1], ['browL', -1]]) bones[B[k]].rotation.z = -sx * 0.4;
  }

  revive() {
    this.dead = null;
    this.squash.x = this.squash.v = 0;
    this.recoil.x = this.recoil.v = 0;
    this.flinch.set(0, 0, 0);
    this.flinchV.set(0, 0, 0);
    this.melee = this.reload = this.emote = null;
    this.twist = 0;
    this.shootT = this.hurtT = this.throwT = 9;
    const b = this.bones;
    for (const n of ['pupils', 'mouth', 'shout']) b[B[n]].scale.setScalar(1);
    for (const n of ['fingR', 'fingL', 'tail']) b[B[n]].rotation.set(0, 0, 0);
  }

  updateDead(dt, out) {
    const D = this.dead;
    const n = Math.max(1, Math.ceil(dt / 0.02));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.stepDead(h, out);
    const { body } = out;
    body.quaternion.setFromAxisAngle(D.axis, D.a);
    body.position.copy(D.pos);
    // Sırt / karın kalınlığı: yatarken zemine gömülmesin
    body.position.y += D.y + D.off * Math.sin(Math.min(D.a, Math.PI / 2));
    // Sonunda pat diye söner (Game ölümde ayrıca duman çıkarır)
    const p = clamp((D.t - 2.18) / 0.32, 0, 1);
    const sc = p < 0.35 ? 1 + p * 0.5 : Math.max(0.001, 1.175 * (1 - ((p - 0.35) / 0.65) ** 2));
    body.scale.setScalar(D.t > 2.18 ? sc : 1);
    if (D.t > 2.18) body.position.addScaledVector(v1.set(0, 0.75, 0).applyQuaternion(body.quaternion), 1 - sc);
  }

  stepDead(h, out) {
    const D = this.dead;
    D.t += h;
    // Gövde: hafif havalanır, itilme yönüne devrilir, yerde bir kez seker
    D.vy -= 17 * h;
    D.y += D.vy * h;
    if (D.y < 0) {
      D.y = 0;
      D.vy = D.vy < -1.6 ? -D.vy * 0.32 : 0;
    }
    D.slide *= Math.exp(-h * (D.y > 0.01 ? 1.2 : 5.5));
    D.pos.addScaledVector(D.dir, D.slide * h);
    const end = Math.PI / 2 - 0.03;
    if (D.a < end) D.va += (5 + 15 * Math.sin(D.a)) * h;
    D.a += D.va * h;
    if (D.a > end) {
      D.a = end;
      if (D.va > 1.5) {
        D.vy += D.va * 0.24;
        D.va *= -0.2;
        this.jolt = 1;
      } else D.va = 0;
    }
    const down = ss(0.75, 1.45, D.a);
    // Kalça düzleşir
    const hp = this.bones[B.hips];
    hp.position.lerpVectors(D.hips, v1.set(0, 0.78, 0), ss(0, 0.35, D.t));
    hp.quaternion.slerpQuaternions(D.hq, q3.identity(), ss(0, 0.4, D.t));
    for (const j of D.j) {
      for (let i = 0; i < 3; i++) {
        const to = j.fly[i] + (j.lie[i] - j.fly[i]) * down;
        j.v[i] += ((to - j.x[i]) * (down > 0.5 ? 150 : 95) - j.v[i] * 10.5) * h;
        if (this.jolt) j.v[i] += (Math.random() - 0.5) * 7;
        j.x[i] += j.v[i] * h;
      }
      j.b.rotation.set(j.x[0], j.x[1], j.x[2], 'XYZ');
    }
    this.jolt = 0;
    this.bones[B.fingR].rotation.z = -0.4;
    this.bones[B.fingL].rotation.z = 0.4;
    // Silah elden fırlar (gövdeyle dönmesin diye dış gruptadır, bkz. Character)
    const g = D.gun;
    g.v.y -= 15 * h;
    const gun = out.gun;
    gun.position.addScaledVector(g.v, h);
    if (gun.position.y < 0.05) {
      gun.position.y = 0.05;
      g.v.y = g.v.y < -1.2 ? -g.v.y * 0.35 : 0;
      g.v.x *= 0.6;
      g.v.z *= 0.6;
      g.w.multiplyScalar(0.45);
      if (g.v.y === 0) {
        g.w.set(0, 0, 0);
        // Yan yatmış dur
        e.setFromQuaternion(gun.quaternion, 'YXZ');
        e.x *= 0.8;
        e.z += (Math.PI / 2 - e.z) * 0.2;
        gun.quaternion.setFromEuler(e);
      }
    }
    if (g.w.lengthSq() > 0.01) {
      const l = g.w.length();
      gun.quaternion.premultiply(q3.setFromAxisAngle(v1.copy(g.w).divideScalar(l), l * h));
    }
    if (D.t > 2.18) gun.scale.setScalar(Math.max(0.001, 1 - (D.t - 2.18) / 0.3));
  }
}

function handBasis(grip, q, rest, out) {
  basis(grip.d, grip.p, out).multiply(rest.inv);
  if (q) out.premultiply(q);
  return out;
}

function spring(s, to, k, c, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.02));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += ((to - s.x) * k - s.v * c) * h;
    s.x += s.v * h;
  }
}

function spring3(x, v, k, c, dt) {
  const h = Math.min(dt, 0.033);
  v.addScaledVector(x, -k * h).multiplyScalar(Math.max(0, 1 - c * h));
  x.addScaledVector(v, h);
}

