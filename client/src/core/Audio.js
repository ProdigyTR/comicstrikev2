/**
 * Ses efektleri — hiç ses dosyası yok, hepsi WebAudio ile anlık üretilir.
 * Tarayıcılar sesi ilk kullanıcı tıklamasından sonra açar; ensure() bunu halleder.
 *
 * Zincir: ses → out → master (ses düzeyi) → sıkıştırıcı → hoparlör. Silah sesleri ayrıca kısa bir
 * yankıya (verb) gider. at(nokta) aynı sesleri o yönden gelen (sağ/sol) hoparlöre bağlar.
 */

/** Silah ses profilleri. crack: patlayış tizi, body: gövde, thump: göğüs vuran bas, tail: yankı, mech: mekanizma tıkırtısı */
const GUNS = {
  rifle: { crack: 0.55, crackF: 3000, body: 1.0, bodyF: 1150, bodyD: 0.12, thump: 0.85, from: 165, to: 44, thumpD: 0.12, tail: 0.4, mech: 0.16 },
  carbine: { crack: 0.6, crackF: 3700, body: 0.8, bodyF: 1650, bodyD: 0.09, thump: 0.6, from: 190, to: 58, thumpD: 0.09, tail: 0.32, mech: 0.18 },
  smg: { crack: 0.45, crackF: 4000, body: 0.7, bodyF: 1900, bodyD: 0.065, thump: 0.42, from: 210, to: 75, thumpD: 0.06, tail: 0.2, mech: 0.24 },
  lmg: { crack: 0.5, crackF: 2500, body: 1.05, bodyF: 900, bodyD: 0.14, thump: 1.0, from: 140, to: 38, thumpD: 0.15, tail: 0.45, mech: 0.28 },
  popper: { crack: 0.5, crackF: 4300, body: 0.6, bodyF: 2100, bodyD: 0.07, thump: 0.42, from: 230, to: 80, thumpD: 0.07, tail: 0.2, mech: 0.22 },
  cannon: { crack: 0.65, crackF: 2700, body: 1.1, bodyF: 1000, bodyD: 0.18, thump: 1.05, from: 155, to: 36, thumpD: 0.2, tail: 0.55, mech: 0.2 },
  revolver: { crack: 0.7, crackF: 3000, body: 1.0, bodyF: 1200, bodyD: 0.17, thump: 0.95, from: 175, to: 42, thumpD: 0.17, tail: 0.6, mech: 0.12, ring: 1850 },
  shotgun: { crack: 0.6, crackF: 2100, body: 1.35, bodyF: 720, bodyD: 0.26, thump: 1.15, from: 125, to: 32, thumpD: 0.24, tail: 0.7, mech: 0 },
  awp: { crack: 0.85, crackF: 2400, body: 1.3, bodyF: 820, bodyD: 0.34, thump: 1.15, from: 120, to: 26, thumpD: 0.36, tail: 1, mech: 0 },
};

/** Adım sesi: yüzeyin cinsine göre süzgeç */
const STEPS = {
  stone: [900, 0.9, 0.05], wood: [420, 1.6, 0.08], metal: [1500, 4, 0.09], grass: [2600, 0.5, 0.09], sand: [1900, 0.4, 0.1], snow: [3200, 0.6, 0.11], water: [1200, 0.7, 0.16], carpet: [320, 0.6, 0.06],
};

export class Sfx {
  constructor() {
    this.ctx = null;
    this.volume = 0.6;
    this.ears = null; // kamera: main.js / Game bağlar
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const c = (this.ctx = new AC());
      this.master = c.createGain();
      this.master.gain.value = this.volume;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 5;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;
      this.master.connect(comp).connect(c.destination);
      this.out = this.master;
      const len = c.sampleRate;
      this.noise = c.createBuffer(1, len, len);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      // Kısa, koyulaşan açık alan yankısı (silah kuyruğu)
      const n = Math.floor(len * 0.9);
      const ir = c.createBuffer(2, n, len);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < n; i++) {
          const k = i / n;
          lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.42 * k);
          d[i] = lp * (1 - k) ** 3 * (i < len * 0.03 ? 0.3 : 1);
        }
        for (const [at, g] of [[0.045, 0.5], [0.083, 0.35], [0.142, 0.25]]) d[Math.floor(len * (at + ch * 0.011))] += g;
      }
      this.verb = c.createConvolver();
      this.verb.buffer = ir;
      const wet = c.createGain();
      wet.gain.value = 0.55;
      this.verb.connect(wet).connect(this.master);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  get ready() {
    return this.ctx && this.ctx.state === 'running';
  }

  /** Aynı sesler, ama p noktasının yönünden (sağ / sol; arkadan gelen biraz boğuk): sfx.at(p).explosion(1) */
  at(p) {
    if (!this.ready || !p || !this.ears) return this;
    const m = this.ears.matrixWorld.elements;
    const x = (p.x ?? p[0]) - m[12];
    const y = (p.y ?? p[1]) - m[13];
    const z = (p.z ?? p[2]) - m[14];
    const len = Math.hypot(x, y, z);
    if (len < 0.8) return this;
    const side = (x * m[0] + y * m[1] + z * m[2]) / len;
    const back = (x * m[8] + y * m[9] + z * m[10]) / len; // kameranın +Z'si arkasıdır
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.max(-0.85, Math.min(0.85, side * 0.85));
    const s = Object.create(this);
    if (back > 0.25) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 9000 - back * 5500;
      lp.connect(pan);
      s.out = lp;
    } else s.out = pan;
    pan.connect(this.master);
    return s;
  }

  env(gainNode, t, peak, decay) {
    gainNode.gain.setValueAtTime(peak, t);
    gainNode.gain.exponentialRampToValueAtTime(0.001, t + decay);
  }

  noiseBurst({ gain = 1, decay = 0.12, freq = 1200, to = 0, q = 0.8, type = 'bandpass', delay = 0, verb = 0 }) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + decay);
    f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, gain, decay);
    src.connect(f).connect(g).connect(this.out);
    if (verb > 0) {
      const w = c.createGain();
      w.gain.value = verb;
      g.connect(w).connect(this.verb);
    }
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.05);
  }

  tone({ type = 'sine', from = 440, to = from, gain = 0.4, decay = 0.1, delay = 0 }) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + decay);
    const g = c.createGain();
    this.env(g, t, gain, decay);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  /** Metalik tık (mekanizma, şarjör) */
  click(gain = 0.3, freq = 2600, delay = 0) {
    this.noiseBurst({ gain, decay: 0.035, freq, q: 3, delay });
    this.tone({ type: 'triangle', from: freq * 0.55, to: freq * 0.4, gain: gain * 0.3, decay: 0.03, delay });
  }

  /**
   * Silah sesi: patlayış + gövde + bas + mekanizma + yankı kuyruğu.
   * far: uzaktan atış (tiz kısım kaybolur, kuyruk uzar)
   */
  gun(id, volume = 1, far = false) {
    if (!this.ready || volume <= 0.01) return;
    const p = GUNS[id] ?? GUNS.rifle;
    const v = volume * (0.94 + Math.random() * 0.12);
    const k = 0.95 + Math.random() * 0.1; // her atış bir tık farklı
    if (!far) this.noiseBurst({ gain: p.crack * v, decay: 0.028, freq: p.crackF * k, type: 'highpass', q: 0.4 });
    this.noiseBurst({ gain: p.body * v, decay: far ? p.bodyD * 1.7 : p.bodyD, freq: (far ? p.bodyF * 0.5 : p.bodyF) * k, to: p.bodyF * 0.35, q: 0.55, verb: p.tail * (far ? 1.5 : 1) });
    this.tone({ type: 'sine', from: p.from * k, to: p.to, gain: p.thump * v, decay: p.thumpD });
    if (p.ring && !far) this.tone({ type: 'triangle', from: p.ring, to: p.ring * 0.9, gain: 0.05 * v, decay: 0.25 });
    if (p.mech && !far) this.click(p.mech * v, 3400 * k, 0.035);
  }

  shot(volume = 1, far = false) {
    this.gun('rifle', volume, far);
  }

  awp(volume = 1, far = false) {
    this.gun('awp', volume, far);
  }

  shotgun(volume = 1, far = false) {
    this.gun('shotgun', volume, far);
  }

  revolver(volume = 1, far = false) {
    this.gun('revolver', volume, far);
  }

  /** Yere düşen kovan şıngırtısı */
  shell(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    const f = 3300 + Math.random() * 1500;
    this.tone({ type: 'triangle', from: f, to: f * 0.96, gain: 0.05 * volume, decay: 0.07 });
    this.tone({ type: 'triangle', from: f * 1.2, to: f * 1.15, gain: 0.03 * volume, decay: 0.05, delay: 0.09 });
  }

  /** Adım. kind: STEPS yüzeyi, run: koşu daha gür */
  step(kind = 'stone', volume = 1, run = false) {
    if (!this.ready || volume <= 0.01) return;
    const [freq, q, decay] = STEPS[kind] ?? STEPS.stone;
    const v = volume * (run ? 1 : 0.65);
    this.noiseBurst({ gain: 0.34 * v, decay, freq: freq * (0.88 + Math.random() * 0.24), q });
    this.tone({ type: 'sine', from: 95 + Math.random() * 20, to: 48, gain: 0.26 * v, decay: 0.06 });
  }

  /** Yere iniş (hard 0..1) */
  land(kind = 'stone', hard = 0.5, volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.step(kind, volume * (0.8 + hard), true);
    this.tone({ type: 'sine', from: 110, to: 36, gain: 0.5 * hard * volume, decay: 0.14 });
  }

  /** Kayma */
  slide(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.34 * volume, decay: 0.55, freq: 1500, to: 480, q: 0.6 });
  }

  /** Mermi yüzeye çarptı */
  impact(kind = 'stone', volume = 1) {
    if (!this.ready || volume <= 0.02) return;
    if (kind === 'metal') {
      const f = 1500 + Math.random() * 1400;
      this.tone({ type: 'triangle', from: f, to: f * 0.8, gain: 0.12 * volume, decay: 0.12 });
      this.noiseBurst({ gain: 0.2 * volume, decay: 0.03, freq: 4200, q: 1 });
    } else if (kind === 'glass') this.noiseBurst({ gain: 0.2 * volume, decay: 0.09, freq: 6200, type: 'highpass' });
    else this.noiseBurst({ gain: 0.24 * volume, decay: 0.05, freq: kind === 'wood' ? 620 : kind === 'soft' ? 380 : 1100, q: kind === 'wood' ? 2 : 0.8 });
  }

  /** Yanından geçen mermi */
  whiz(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.32 * volume, decay: 0.11, freq: 3600, to: 1300, q: 4 });
  }

  /** Nişana geçme / bırakma */
  ads(on = true) {
    if (!this.ready) return;
    this.noiseBurst({ gain: 0.09, decay: 0.07, freq: on ? 1500 : 1000, to: on ? 2300 : 700, q: 0.8 });
  }

  /** Roket ateşleme: vınlayan ıslık */
  rocket(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.9 * volume, decay: 0.5, freq: 600, q: 0.5 });
    this.tone({ type: 'sawtooth', from: 220, to: 90, gain: 0.18 * volume, decay: 0.45 });
  }

  /** Molotof kırılıp tutuşunca */
  fireBurst(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.5 * volume, decay: 0.08, freq: 3500, type: 'highpass' }); // cam kırılması
    this.noiseBurst({ gain: 0.9 * volume, decay: 1.2, freq: 500, q: 0.3, type: 'lowpass', delay: 0.05 });
  }

  /** Alev silahı: kısa uğultu (sürekli ateşte üst üste biner) */
  flame(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.55 * volume, decay: 0.22, freq: 650, q: 0.4, type: 'lowpass' });
  }

  /** Dondurucu: tıslama */
  frost(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.22 * volume, decay: 0.18, freq: 5200, q: 0.8, type: 'highpass' });
  }

  flashbang(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 1.2 * volume, decay: 0.18, freq: 2600, q: 0.4 });
    this.tone({ type: 'square', from: 300, to: 60, gain: 0.35 * volume, decay: 0.15 });
  }

  /** Flaş yiyince kulak çınlaması */
  ring(seconds, strength = 1) {
    if (!this.ready) return;
    this.tone({ type: 'sine', from: 3900, to: 3600, gain: 0.09 * strength, decay: seconds });
  }

  /** Buz çatırtısı (dondurma bombası / donma) */
  ice(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    for (let i = 0; i < 5; i++) this.tone({ type: 'triangle', from: 1500 + i * 420, to: 900 + i * 300, gain: 0.14 * volume, decay: 0.12, delay: i * 0.045 });
    this.noiseBurst({ gain: 0.4 * volume, decay: 0.3, freq: 4200, type: 'highpass' });
  }

  hook(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.3 * volume, decay: 0.2, freq: 2400, q: 2 });
    this.tone({ type: 'square', from: 900, to: 220, gain: 0.12 * volume, decay: 0.14 });
  }

  /** Seri duyurusu: yükselen üç nota (level arttıkça daha tiz) */
  streak(level = 2) {
    if (!this.ready) return;
    const base = 330 + Math.min(level, 6) * 45;
    [1, 1.26, 1.5].forEach((k, i) => this.tone({ type: 'square', from: base * k, gain: 0.13, decay: 0.16, delay: i * 0.09 }));
  }

  /** Yay gerilirken ip gıcırtısı */
  bowDraw(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.tone({ type: 'sawtooth', from: 120, to: 210, gain: 0.05 * volume, decay: 0.55 });
    this.noiseBurst({ gain: 0.08 * volume, decay: 0.5, freq: 900, q: 6 });
  }

  /** Ok bırakıldı: ip "tınnn" + hışırtı (power: germe oranı) */
  bowShot(volume = 1, power = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.tone({ type: 'triangle', from: 220 + power * 120, to: 90, gain: 0.35 * volume, decay: 0.22 });
    this.noiseBurst({ gain: 0.35 * volume, decay: 0.18, freq: 2600, q: 1.2, delay: 0.01 });
  }

  /** Ok bir yere saplandı */
  arrowHit(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.5 * volume, decay: 0.07, freq: 700, q: 1.5 });
    this.tone({ type: 'square', from: 180, to: 70, gain: 0.15 * volume, decay: 0.09 });
  }

  /** "YA HAK!" narasının altındaki savaş davulu */
  shout(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.tone({ type: 'sine', from: 110, to: 40, gain: 0.9 * volume, decay: 0.45 });
    this.tone({ type: 'sine', from: 95, to: 38, gain: 0.7 * volume, decay: 0.4, delay: 0.18 });
    this.noiseBurst({ gain: 0.3 * volume, decay: 0.3, freq: 400, q: 0.6 });
  }

  knife(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.35 * volume, decay: 0.12, freq: 3200, q: 1.5 });
  }

  stab() {
    if (!this.ready) return;
    this.tone({ type: 'square', from: 220, to: 90, gain: 0.25, decay: 0.08 });
  }

  explosion(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.8 * volume, decay: 0.05, freq: 2200, type: 'highpass' });
    this.noiseBurst({ gain: 1.5 * volume, decay: 1.0, freq: 900, to: 90, q: 0.4, type: 'lowpass', verb: 0.9 });
    this.tone({ type: 'sine', from: 105, to: 24, gain: 1.15 * volume, decay: 0.8 });
    for (let i = 0; i < 4; i++) this.noiseBurst({ gain: 0.14 * volume, decay: 0.05, freq: 1200 + Math.random() * 1500, q: 2, delay: 0.35 + i * 0.11 + Math.random() * 0.06 });
  }

  // ---------------- Harita düzenekleri (NEO-İST Fabrika) ----------------

  /** Robot kol yere çarptı */
  clank(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.tone({ type: 'square', from: 180, to: 60, gain: 0.35 * volume, decay: 0.25 });
    this.noiseBurst({ gain: 0.7 * volume, decay: 0.2, freq: 600, q: 0.6 });
  }

  /** Lazer / portal vızıltısı */
  zap(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.tone({ type: 'sawtooth', from: 1400, to: 300, gain: 0.18 * volume, decay: 0.22 });
  }

  /** Portaldan geçiş */
  warp() {
    if (!this.ready) return;
    this.tone({ type: 'sine', from: 200, to: 1600, gain: 0.3, decay: 0.35 });
    this.tone({ type: 'triangle', from: 300, to: 2200, gain: 0.15, decay: 0.3, delay: 0.05 });
  }

  /** EMP: elektrik kesildi */
  emp() {
    if (!this.ready) return;
    this.tone({ type: 'sawtooth', from: 900, to: 30, gain: 0.45, decay: 1.4 });
    this.noiseBurst({ gain: 0.5, decay: 0.6, freq: 2500, q: 0.5 });
  }

  /** Dev mech adımı */
  stomp(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.tone({ type: 'sine', from: 70, to: 25, gain: 1.0 * volume, decay: 0.5 });
    this.noiseBurst({ gain: 0.6 * volume, decay: 0.35, freq: 250, q: 0.5, type: 'lowpass' });
  }

  /** Üretim hatası sireni (bir dalga) */
  siren(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.tone({ type: 'square', from: 520, to: 880, gain: 0.12 * volume, decay: 0.45 });
    this.tone({ type: 'square', from: 880, to: 520, gain: 0.12 * volume, decay: 0.45, delay: 0.5 });
  }

  /** Cam kırıldı */
  shatter(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.8 * volume, decay: 0.6, freq: 6000, type: 'highpass' });
    for (let i = 0; i < 4; i++) this.tone({ type: 'triangle', from: 2500 + Math.random() * 2500, gain: 0.08 * volume, decay: 0.08, delay: i * 0.05 });
  }

  /** Hack tamamlandı / otomat */
  beep(good = true) {
    if (!this.ready) return;
    this.tone({ type: 'square', from: good ? 880 : 440, gain: 0.15, decay: 0.08 });
    this.tone({ type: 'square', from: good ? 1320 : 330, gain: 0.15, decay: 0.12, delay: 0.09 });
  }

  smokePop(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.6 * volume, decay: 1.4, freq: 900, q: 0.3 });
  }

  throw() {
    if (!this.ready) return;
    this.noiseBurst({ gain: 0.3, decay: 0.15, freq: 1200, q: 1 });
  }

  bounce(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.tone({ type: 'triangle', from: 900, to: 600, gain: 0.15 * volume, decay: 0.05 });
  }

  spray() {
    if (!this.ready) return;
    this.noiseBurst({ gain: 0.4, decay: 0.5, freq: 5000, type: 'highpass' });
  }

  scope() {
    if (!this.ready) return;
    this.tone({ type: 'square', from: 1400, gain: 0.05, decay: 0.03 });
  }

  draw() {
    if (!this.ready) return;
    this.noiseBurst({ gain: 0.2, decay: 0.04, freq: 3000, type: 'highpass' });
  }

  /** İsabet tıkı; kafaya isabette çınlayan ikinci ses */
  hit(head = false) {
    if (!this.ready) return;
    this.noiseBurst({ gain: 0.3, decay: 0.022, freq: 3800, q: 1.2 });
    this.tone({ type: 'triangle', from: 1750, to: 1250, gain: 0.26, decay: 0.045 });
    if (head) {
      this.tone({ type: 'triangle', from: 2900, to: 2750, gain: 0.2, decay: 0.16, delay: 0.012 });
      this.tone({ type: 'sine', from: 4350, to: 4200, gain: 0.08, decay: 0.2, delay: 0.012 });
    }
  }

  /** Öldürme onayı: tok vuruş + iki nota */
  kill(head = false) {
    if (!this.ready) return;
    this.tone({ type: 'sine', from: 210, to: 60, gain: 0.55, decay: 0.12 });
    this.noiseBurst({ gain: 0.35, decay: 0.05, freq: 1500, q: 0.8 });
    this.tone({ type: 'triangle', from: head ? 990 : 740, gain: 0.2, decay: 0.09, delay: 0.03 });
    this.tone({ type: 'triangle', from: head ? 1480 : 1110, gain: 0.2, decay: 0.2, delay: 0.1 });
  }

  hurt() {
    if (!this.ready) return;
    this.tone({ type: 'sawtooth', from: 200, to: 80, gain: 0.25, decay: 0.18 });
  }

  empty() {
    if (!this.ready) return;
    this.noiseBurst({ gain: 0.3, decay: 0.03, freq: 3500, type: 'highpass' });
  }

  /** Reload başlangıcı: kumaş / tutuş sesi */
  reload() {
    if (!this.ready) return;
    this.noiseBurst({ gain: 0.18, decay: 0.08, freq: 900, q: 0.6 });
  }

  /**
   * Doldurma animasyonu adımları: 'out' şarjör çıktı, 'in' takıldı, 'bolt' mekanizma çekilip bırakıldı,
   * 'shell' tek fişek sürüldü, 'open' / 'close' kapak ya da silindir
   */
  reloadStep(step) {
    if (!this.ready) return;
    if (step === 'out') {
      this.click(0.34, 2300);
      this.noiseBurst({ gain: 0.2, decay: 0.09, freq: 1500, to: 900, q: 1, delay: 0.03 });
    } else if (step === 'in') {
      this.noiseBurst({ gain: 0.16, decay: 0.06, freq: 1100, q: 1 });
      this.click(0.5, 1900, 0.05);
      this.tone({ type: 'square', from: 210, to: 110, gain: 0.13, decay: 0.05, delay: 0.05 });
    } else if (step === 'bolt') {
      this.click(0.4, 2700);
      this.noiseBurst({ gain: 0.18, decay: 0.07, freq: 2000, to: 3000, q: 1.5, delay: 0.02 });
      this.click(0.55, 1700, 0.13);
      this.tone({ type: 'square', from: 180, to: 90, gain: 0.1, decay: 0.05, delay: 0.13 });
    } else if (step === 'shell') {
      this.click(0.3, 1500 + Math.random() * 300);
      this.click(0.36, 2400, 0.06);
    } else if (step === 'open') {
      this.click(0.4, 2100);
      this.tone({ type: 'triangle', from: 1500, to: 1300, gain: 0.05, decay: 0.12 });
    } else if (step === 'close') {
      this.click(0.55, 1600);
      this.tone({ type: 'square', from: 200, to: 95, gain: 0.12, decay: 0.05 });
    }
  }

  /** Hava desteği: yaklaşıp geçen uçak */
  jet(volume = 1) {
    if (!this.ready || volume <= 0.01) return;
    this.noiseBurst({ gain: 0.32 * volume, decay: 2.6, freq: 240, to: 700, q: 0.7, verb: 0.4 });
    this.tone({ type: 'sawtooth', from: 92, to: 128, gain: 0.11 * volume, decay: 1.5 });
    this.tone({ type: 'sawtooth', from: 128, to: 70, gain: 0.12 * volume, decay: 1.6, delay: 1.2 });
    this.tone({ type: 'sine', from: 1500, to: 520, gain: 0.07 * volume, decay: 0.9, delay: 1.2 }); // düşen bomba ıslığı
  }

  /** Radar: iki bip (rakibinki pes) */
  radar(ours = true) {
    if (!this.ready) return;
    const f = ours ? 1240 : 520;
    this.tone({ type: 'sine', from: f, gain: 0.2, decay: 0.12, verb: 0.3 });
    this.tone({ type: 'sine', from: f * 1.33, gain: 0.2, decay: 0.3, delay: 0.14 });
  }

  /** Seri ödülü kazanıldı */
  reward() {
    if (!this.ready) return;
    [523, 784, 1047].forEach((f, i) => this.tone({ type: 'triangle', from: f, gain: 0.2, decay: 0.16, delay: i * 0.07 }));
  }

  /** Zıplama pedi */
  boing() {
    if (!this.ready) return;
    this.tone({ type: 'sine', from: 180, to: 880, gain: 0.3, decay: 0.32 });
    this.tone({ type: 'triangle', from: 360, to: 1300, gain: 0.12, decay: 0.25, delay: 0.05 });
  }

  /** Mermi kutusu alındı */
  pickup() {
    if (!this.ready) return;
    this.tone({ type: 'square', from: 660, to: 990, gain: 0.12, decay: 0.12 });
    this.tone({ type: 'square', from: 990, gain: 0.1, decay: 0.1, delay: 0.08 });
  }

  /** Altın ördek: "vak vak" */
  quack(n = 2) {
    if (!this.ready) return;
    for (let i = 0; i < n; i++) {
      this.tone({ type: 'sawtooth', from: 520, to: 300, gain: 0.13, decay: 0.13, delay: i * 0.17 });
      this.tone({ type: 'square', from: 780, to: 440, gain: 0.05, decay: 0.12, delay: i * 0.17 });
    }
  }

  /** Takım işareti */
  mark() {
    if (!this.ready) return;
    this.tone({ type: 'sine', from: 1200, to: 900, gain: 0.2, decay: 0.18 });
    this.tone({ type: 'sine', from: 1500, gain: 0.12, decay: 0.15, delay: 0.1 });
  }

  /** Bayrak olayları: good=true bizim lehimize (yükselen), false aleyhimize (alçalan) */
  flag(good = true) {
    if (!this.ready) return;
    const notes = good ? [523, 659, 784] : [523, 415, 330];
    notes.forEach((f, i) => this.tone({ type: 'triangle', from: f, gain: 0.18, decay: 0.16, delay: i * 0.09 }));
  }

  /** Sayı! kısa fanfar */
  capture(good = true) {
    if (!this.ready) return;
    const notes = good ? [523, 659, 784, 1047, 784, 1047] : [392, 370, 349, 262];
    notes.forEach((f, i) => this.tone({ type: 'square', from: f, gain: 0.12, decay: 0.18, delay: i * 0.11 }));
  }

  countdown(final = false) {
    if (!this.ready) return;
    this.tone({ type: 'square', from: final ? 880 : 440, gain: 0.12, decay: final ? 0.4 : 0.15 });
  }
}
