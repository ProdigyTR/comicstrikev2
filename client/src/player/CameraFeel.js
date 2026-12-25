/**
 * Kamera hissi: geri tepme sarsıntısı, vurulma irkilmesi, iniş çökmesi, adım salınımı, yana yatma, patlama sarsıntısı.
 *
 * Mermi her zaman ekranın ortasına (nişangâha) gider: bakışı yukarı / yana kaydıran ekler (aimPitch, aimYaw)
 * atış yönü hesaplanırken de eklenir. Patlama sarsıntısı ve adım salınımı ise yalnızca kamerayı kaydırır ve
 * yatırır; ekranın ortası aynı noktaya bakar.
 *
 *  update(dt, durum) her karede bir kez, apply(camera) kameranın konumu ve bakışı ayarlandıktan sonra çağrılır.
 */

const DEG = Math.PI / 180;

/** Sönümlü yay: k sertlik, c sönüm */
class Spring {
  constructor(k, c) {
    this.k = k;
    this.c = c;
    this.x = 0;
    this.v = 0;
  }

  update(dt, target = 0) {
    // Büyük kare atlamalarında patlamasın diye alt adımlar
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((target - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }

  reset() {
    this.x = this.v = 0;
  }
}

/** Yumuşak gürültü -1..1 (üç sinüs; tekrar etmez gibi görünür) */
const wobble = (t, s) => (Math.sin(t * 1.0 + s) + Math.sin(t * 1.7 + s * 2.3) * 0.7 + Math.sin(t * 2.9 + s * 4.1) * 0.4) / 2.1;

export class CameraFeel {
  constructor() {
    this.scale = 1; // ayarlardan: 0 kapalı .. 1 tam
    this.pitch = new Spring(260, 24);
    this.yaw = new Spring(260, 24);
    this.roll = new Spring(170, 19);
    this.dip = new Spring(190, 20); // iniş çökmesi (m)
    this.lean = new Spring(90, 17); // yana yürürken / kayarken yatma
    this.fovPunch = new Spring(210, 24); // atışta görüş açısı darbesi (derece)
    this.trauma = 0; // 0..1 patlama sarsıntısı
    this.t = Math.random() * 100;
    this.phase = 0; // adım evresi: her tam sayı bir ayak
    this.stride = 0; // salınım gücü 0..1
    this.calm = 1;
    this.onStep = null; // (koşuyor mu) => {} ayak sesi
  }

  /** Atış: up yukarı tepme, side yana (derece), fov kısa görüş darbesi */
  shot(up = 0.5, side = 0, fov = 0) {
    this.pitch.v += up * DEG * 22;
    this.yaw.v += side * DEG * 22;
    this.roll.v += (Math.random() < 0.5 ? -1 : 1) * up * DEG * 9;
    this.fovPunch.v += fov * 24;
  }

  /** Vurulma: rel = vuranın bakışa göre açısı (0 önde, + sağda), k güç 0..1 */
  flinch(rel = 0, k = 0.5) {
    this.pitch.v += (0.6 + Math.cos(rel) * 0.6) * k * DEG * 26;
    this.yaw.v += Math.sin(rel) * k * DEG * 24;
    this.roll.v += Math.sin(rel) * k * DEG * 60;
  }

  /** İniş: hız (m/s) */
  land(speed) {
    const k = Math.min(1, Math.max(0, (speed - 2.5) / 11));
    this.dip.v -= 0.5 + k * 2.2;
    this.pitch.v -= k * DEG * 30;
  }

  /** Patlama / dev adımı: güç 0..1 */
  boom(k) {
    this.trauma = Math.min(1, this.trauma + k);
  }

  /** Bıçak savurma / hamle: kısa yana savrulma */
  swing(dir = 1, k = 1) {
    this.roll.v += dir * k * DEG * 55;
    this.yaw.v += dir * k * DEG * 20;
  }

  reset() {
    for (const s of [this.pitch, this.yaw, this.roll, this.dip, this.lean, this.fovPunch]) s.reset();
    this.trauma = 0;
    this.stride = 0;
  }

  /**
   * s: { speed: yatay hız (m/s), side: sağa doğru hız (m/s), ground, running, crouching, sliding, ads: 0..1 }
   */
  update(dt, s) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const ads = s.ads ?? 0;
    this.calm = 1 - ads * 0.45; // nişan alırken ekler küçülür
    // Adım: hızla orantılı uzunluk
    const walking = s.ground && !s.sliding && s.speed > 0.8;
    this.stride += ((walking ? Math.min(1, s.speed / 6) : 0) - this.stride) * Math.min(1, dt * 9);
    if (walking) {
      const len = s.crouching ? 1.35 : s.running ? 2.35 : 1.85; // adım boyu (m)
      const before = Math.floor(this.phase);
      this.phase += (s.speed / len) * dt;
      if (Math.floor(this.phase) !== before) this.onStep?.(s.running, s.crouching);
    }
    this.pitch.update(dt);
    this.yaw.update(dt);
    this.roll.update(dt);
    this.dip.update(dt);
    this.fovPunch.update(dt);
    this.lean.update(dt, s.sliding ? 0.075 : -Math.max(-1, Math.min(1, (s.side ?? 0) / 7)) * 0.018 * (1 - ads * 0.7));
    this.trauma = Math.max(0, this.trauma - dt * 1.5);

    const bob = this.stride * (1 - ads * 0.85) * (s.running ? 1.35 : 1) * this.scale;
    this.bobY = -Math.abs(Math.sin(this.phase * Math.PI)) * 0.034 * bob + 0.017 * bob;
    this.bobX = Math.sin(this.phase * Math.PI) * 0.018 * bob;
    this.bobRoll = Math.sin(this.phase * Math.PI) * 0.0036 * bob;
  }

  /** Görüş açısına eklenecek derece */
  get fov() {
    return this.fovPunch.x * this.scale;
  }

  /** Bakışa (ve atış yönüne) eklenecek açılar, radyan */
  get aimPitch() {
    return this.pitch.x * this.scale * this.calm;
  }

  get aimYaw() {
    return this.yaw.x * this.scale * this.calm;
  }

  /** Kameranın konumu ve bakışı ayarlandıktan sonra ekleri uygula */
  apply(cam) {
    const k = this.scale;
    const q = this.trauma * this.trauma * k;
    const t = this.t * 26;
    cam.rotation.x += this.aimPitch;
    cam.rotation.y += this.aimYaw;
    cam.rotation.z += (this.roll.x * this.calm + this.lean.x) * k + (this.bobRoll ?? 0) + wobble(t, 13) * q * 0.09;
    cam.position.y += (this.bobY ?? 0) + Math.max(-0.42, this.dip.x) * k + wobble(t, 1) * q * 0.12;
    const yaw = cam.rotation.y;
    const side = (this.bobX ?? 0) + wobble(t, 21) * q * 0.12;
    cam.position.x += Math.cos(yaw) * side;
    cam.position.z -= Math.sin(yaw) * side;
  }
}
