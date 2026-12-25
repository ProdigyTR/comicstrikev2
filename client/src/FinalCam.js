import * as THREE from 'three';
import { WEAPONS, WEAPON_ORDER, TEAM_INFO, isSolo } from '@comic-strike/shared/constants.js';
import { RemotePlayer } from './player/RemotePlayer.js';

// ======================================================================
// Son öldürme tekrarı: maç bitince son vuruş, vuranın omzunun üstünden ağır çekimde yeniden oynatılır.
// Ayrıca kayıt istenmez: sunucudan gelen konumlar (snapshot), atışlar ve ölümler birkaç saniye saklanır,
// aynı karakter modelleri bu kayıttan sürülür.
// ======================================================================

const BEFORE = 2500; // vuruştan bu kadar önce başlar (ms, oyun zamanı)
const AFTER = 950; // vuruştan bu kadar sonra biter
const SLOW = { from: -260, to: 380, k: 0.24 }; // ağır çekim aralığı (vuruşa göre) ve hızı
const KEEP = BEFORE + 600; // saklanan geçmiş (ms)
const FRESH = 15000; // son öldürme bundan eskiyse tekrar gösterilmez (ms)
const BLAST = new Set(['he', 'molotov', 'mine', 'strike', 'poison', 'turret', 'arrow_fire', 'arrow_poison']); // vuran o yöne bakmıyor olabilir

// Omuz kamerası adayları: [sağ, yukarı, geri]. Arkası duvarsa daha açık olanı seçilir
const SHOULDERS = [[0.95, 0.34, 2.1], [-0.95, 0.34, 2.1], [0.45, 1.25, 1.7]];
const BOOM = new Set(['he', 'mine', 'strike', 'bazooka']);

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class FinalCam {
  /** game: Game */
  constructor(game) {
    this.game = game;
    this.onKey = (e) => {
      if (e.type === 'keydown' && e.repeat) return;
      if (performance.now() - this.startedAt > 400) this.finish(); // herhangi bir tuş / tık: geç
    };
    this.reset();
  }

  /** Yeni maç: kayıtları ve sahnedeki geçici karakteri bırak */
  reset() {
    this.close();
    this.encore = false; // tekrar bitti, sahne maç sonu ekranının arkasında sürüyor
    this.actors = this.killer = this.victim = null;
    this.frames = []; // { t, p } — snapshot'lar (paylaşılan dizi, kopyalanmaz)
    this.shots = []; // { t, id, e: [[x,y,z]...], w, h }
    this.kills = []; // { t, k, v, w, h }
    this.clip = null;
  }

  /** Kamerayı ve karakterleri bu sınıf mı yönetiyor */
  get running() {
    return this.active || this.encore;
  }

  get now() {
    return Date.now() - (this.game.offset ?? 0);
  }

  // ---------------- Kayıt ----------------

  frame(s) {
    if (this.active) return;
    const f = { t: s.t, p: s.p, g: [] };
    // Havadaki ok, bomba ve roketlerin o anki yeri
    for (const [id, x] of this.game.grenades) f.g.push({ id, m: x.mesh, p: x.mesh.position.clone(), q: x.mesh.quaternion.clone() });
    this.frames.push(f);
    const old = s.t - KEEP;
    while (this.frames.length && this.frames[0].t < old) this.frames.shift();
    while (this.shots.length && this.shots[0].t < old) this.shots.shift();
    while (this.kills.length && this.kills[0].t < old) this.kills.shift();
    if (this.clip && s.t < this.clip.t + AFTER) this.clip.frames.push(f);
  }

  /** ends: mermilerin vardığı noktalar (ok, bıçak ve bombada boş) */
  shot(id, w, ends = [], heavy = false) {
    if (this.active || WEAPONS[w]?.SPRAY) return;
    const t = this.now;
    const last = this.shots[this.shots.length - 1];
    // Pompalının saçmaları tek atıştır
    if (last && last.id === id && last.w === w && t - last.t < 12) return void last.e.push(...ends);
    const s = { t, id, w, e: [...ends], h: heavy };
    this.shots.push(s);
    if (this.clip && s.t < this.clip.t + AFTER) this.clip.shots.push(s);
  }

  kill(d) {
    if (this.active) return;
    const k = { t: this.now, k: d.k, v: d.v, w: d.w, h: !!d.h };
    this.kills.push(k);
    if (this.clip && k.t < this.clip.t + AFTER) this.clip.kills.push(k);
    if (d.k === d.v || d.tk || !this.game.roster.has(d.k)) return;
    this.clip = { t: k.t, kill: k, frames: [...this.frames], shots: [...this.shots], kills: [...this.kills] };
  }

  // ---------------- Oynatma ----------------

  /** Maç bitti. Gösterilecek bir vuruş varsa oynatır ve true döner; bitince onDone çağrılır */
  play(onDone) {
    const c = this.clip;
    const g = this.game;
    if (!c || c.frames.length < 12 || this.now - c.t > FRESH) return false;
    if (!g.roster.has(c.kill.k) || !g.roster.has(c.kill.v)) return false;
    this.actors = this.cast(c);
    const killer = this.actors.get(c.kill.k);
    const victim = this.actors.get(c.kill.v);
    if (!killer || !victim) {
      this.actors = null;
      this.dropDouble();
      return false;
    }
    this.killer = killer;
    this.victim = victim;
    this.onDone = onDone;
    this.t = Math.max(c.frames[0].t + 60, c.t - BEFORE);
    this.end = c.t + AFTER;
    this.rate = 1;
    this.focus = 0;
    this.seat = 0;
    this.si = c.shots.findIndex((s) => s.t >= this.t);
    if (this.si < 0) this.si = c.shots.length;
    this.ki = c.kills.findIndex((k) => k.t >= this.t);
    if (this.ki < 0) this.ki = c.kills.length;
    this.active = true;
    this.cut = true;
    this.slowed = false;
    this.startedAt = performance.now();
    g.local.halt();
    for (const a of this.actors.values()) this.place(a, true);
    this.side = BLAST.has(c.kill.w) || this.blocked(c.kill);
    this.air = this.flights(c);
    for (const x of g.grenades.values()) x.mesh.visible = false;
    this.banner(c.kill);
    addEventListener('keydown', this.onKey);
    addEventListener('mousedown', this.onKey);
    return true;
  }

  /** Kayıttaki herkes için karakter + canlı olduğu zaman dilimleri. Kendi karakterim geçici kurulur */
  cast(c) {
    const g = this.game;
    const out = new Map();
    for (const f of c.frames) {
      for (const p of f.p) {
        let a = out.get(p[0]);
        if (!a) {
          if (!g.roster.has(p[0])) continue;
          let r = g.remotes.get(p[0]);
          if (!r && p[0] === g.myId) {
            r = this.double = new RemotePlayer(g.roster.get(g.myId), g.scene);
          }
          if (!r) continue;
          a = { id: p[0], r, lives: [], life: null, guns: [] };
          out.set(p[0], a);
        }
        const on = p[7] === 1;
        let life = a.lives[a.lives.length - 1];
        if (on && (!life || life.over)) a.lives.push((life = { from: f.t, over: false, buf: [] }));
        else if (!on && life) life.over = true;
        if (on) life.buf.push({ t: f.t, x: p[1], y: p[2], z: p[3], yaw: p[4], pitch: p[5], flags: p[8] });
        const w = p[12];
        if (a.guns[a.guns.length - 1]?.w !== w) a.guns.push({ t: f.t, w });
      }
    }
    return out;
  }

  /** Kayıttaki ok / bomba / roketlerin yolları */
  flights(c) {
    const out = new Map();
    for (const f of c.frames) {
      for (const x of f.g) {
        let a = out.get(x.id);
        if (!a) {
          const mesh = x.m.clone();
          mesh.visible = false;
          this.game.scene.add(mesh);
          out.set(x.id, (a = { mesh, path: [] }));
        }
        a.path.push({ t: f.t, p: x.p, q: x.q });
      }
    }
    return [...out.values()];
  }

  fly() {
    for (const { mesh, path } of this.air) {
      let i = -1;
      while (i + 1 < path.length && path[i + 1].t <= this.t) i++;
      const a = path[i];
      const b = path[i + 1] ?? a;
      mesh.visible = !!a && this.t - path[path.length - 1].t < 45;
      if (!mesh.visible) continue;
      const k = b === a ? 0 : (this.t - a.t) / (b.t - a.t);
      mesh.position.lerpVectors(a.p, b.p, k);
      mesh.quaternion.slerpQuaternions(a.q, b.q, k);
    }
  }

  /** Oyuncuyu this.t anındaki hayatına oturt (doğuş anında yeniden canlanır) */
  place(a, first = false) {
    let life = null;
    for (const l of a.lives) if (l.from <= this.t) life = l;
    if (life !== a.life || first) {
      a.life = life;
      if (!life) a.r.root.visible = false;
      else {
        const s = life.buf.find((q) => q.t >= this.t) ?? life.buf[life.buf.length - 1];
        a.r.respawn([s.x, s.y, s.z], s.yaw);
        a.r.buffer = [...life.buf];
        a.r.tag.visible = false;
        // Kayıt başlamadan az önce ölmüş: ayakta belirmesin
        if (first && life.over && life.buf[life.buf.length - 1].t < this.t - 120) a.r.root.visible = false;
      }
    }
    let gun = null;
    for (const q of a.guns) if (q.t <= this.t || !gun) gun = q;
    if (gun) a.r.setWeapon(WEAPON_ORDER[gun.w]);
  }

  /** Vuruş anında vuranla vurulan arasında duvar var mı (varsa vurulanı göster) */
  blocked(k) {
    const at = (a, h) => {
      const l = a.lives.filter((q) => q.from <= k.t).pop();
      const s = l?.buf[l.buf.length - 1];
      return s && new THREE.Vector3(s.x, s.y + h, s.z);
    };
    const near = (a, h) => {
      const l = a.lives.filter((q) => q.from <= k.t).pop();
      const s = l && (l.buf.find((q) => q.t >= k.t - 40) ?? l.buf[l.buf.length - 1]);
      return s && new THREE.Vector3(s.x, s.y + h, s.z);
    };
    const from = near(this.killer, 1.6);
    const to = at(this.victim, 1.3);
    if (!from || !to) return true;
    const dir = to.clone().sub(from);
    const len = dir.length();
    if (len < 0.5) return false;
    const hit = this.game.physics.raycast(from, dir.divideScalar(len), len - 0.4, this.game.local.collider);
    return !!hit;
  }

  /** dt: gerçek süre (sn). carry: hareketli zemin düzeltmesi (bkz. Game.update). Dönen: sahne süresi */
  update(dt, carry) {
    if (!this.active) {
      const team = this.game.roster.get(this.clip.kill.k)?.team;
      for (const [id, a] of this.actors) {
        if (a.life) a.r.update(this.t, dt, carry);
        a.r.tag.visible = false;
        // Kazananla birlikte ayakta kalan takım arkadaşları da dans eder (herkes biraz farklı başlar)
        const anim = a.r.char3d.anim;
        if (anim.emote || !a.life || a.r.alive === false) continue;
        if (a === this.killer || (team && !isSolo(this.game.mode) && this.game.roster.get(id)?.team === team)) {
          a.r.emote('dance');
          if (anim.emote && a !== this.killer) anim.emote.t = Math.random() * 0.8;
        }
      }
      return dt;
    }
    const c = this.clip;
    const g = this.game;
    const rel = this.t - c.t;
    const slow = rel > SLOW.from && rel < SLOW.to;
    if (slow && !this.slowed) {
      this.slowed = true;
      g.sfx.whiz(0.9);
    }
    this.rate += ((slow ? SLOW.k : 1) - this.rate) * Math.min(1, dt * 14);
    const step = dt * this.rate;
    this.t += step * 1000;

    for (const a of this.actors.values()) {
      this.place(a);
      if (a.life) a.r.update(this.t, step, carry);
      a.r.tag.visible = false; // isimler alttaki şeritte yazıyor
    }
    this.fly();
    while (this.si < c.shots.length && c.shots[this.si].t <= this.t) this.fire(c.shots[this.si++]);
    while (this.ki < c.kills.length && c.kills[this.ki].t <= this.t) this.drop(c.kills[this.ki++]);
    if (this.t >= this.end) this.finish();
    return step;
  }

  fire(s) {
    const g = this.game;
    const a = this.actors.get(s.id);
    if (!a?.life) return;
    a.r.muzzleWorld(_a);
    const vol = Math.max(0, 1 - _a.distanceTo(g.camera.position) / 90) * 0.7;
    if (s.w === 'knife') {
      a.r.onMelee(s.h);
      g.sfx.at(_a).knife(vol);
      return;
    }
    a.r.onShoot();
    if (s.w === 'bow') return g.sfx.at(_a).bowShot(vol, 0.6);
    if (!s.e.length) return;
    for (const e of s.e) g.effects.tracer(_a, _b.set(e[0], e[1], e[2]));
    g.effects.muzzle(_a);
    g.sfx.at(_a).gun(s.w, vol, false);
  }

  drop(k) {
    const g = this.game;
    const v = this.actors.get(k.v);
    if (!v?.life) return;
    const s = this.actors.get(k.k);
    const p = v.r.root.position;
    v.r.die(s && s !== v ? [p.x - s.r.root.position.x, 0, p.z - s.r.root.position.z] : null);
    if (BOOM.has(k.w)) g.effects.explosion(_a.copy(p).setY(p.y + 0.4));
    if (k !== this.clip.kill) return g.effects.poof(p); // son vuruşta düşüşü toz örtmesin
    g.sfx.kill(k.h);
    g.effects.word(_a.copy(p).setY(p.y + 2.1), k.h ? 'HEADSHOT!' : 'KAPOW!');
  }

  /** Kamera: vuranın omzu, vuruşa yaklaşırken hedefe döner ve yakınlaşır. Arada duvar varsa vurulanın yanı */
  camera(dt) {
    const g = this.game;
    const cam = g.camera;
    if (!this.active) return this.salute(dt, cam);
    const rel = this.t - this.clip.t;
    const aim = THREE.MathUtils.smoothstep(rel, -900, -200);
    this.focus += (aim - this.focus) * Math.min(1, dt * 9);
    const v = this.victim.r;
    const k = this.killer.r;
    const chest = _b.copy(v.root.position);
    chest.y += (v.alive === false ? 0.55 : 1.2) - 0.35 * v.crouch;
    let fov;
    if (this.side) {
      // Vurulanın çevresinde yavaşça dönen kamera
      _d.copy(k.root.position).sub(v.root.position).setY(0);
      const base = _d.lengthSq() > 0.01 ? Math.atan2(_d.x, _d.z) : 0;
      this.orbit ??= base + 0.9;
      this.orbit += dt * 0.16;
      _d.set(Math.sin(this.orbit), 0.42, Math.cos(this.orbit)).normalize();
      this.reach(chest, _d, 4.6, _a);
      fov = 62 - 12 * this.focus;
    } else {
      const yaw = k.root.rotation.y;
      const cp = Math.cos(k.pitch);
      _d.set(-Math.sin(yaw) * cp, Math.sin(k.pitch), -Math.cos(yaw) * cp); // baktığı yön
      const head = _c.copy(k.root.position);
      head.y += 1.62 - 0.5 * k.crouch;
      const look = head.clone().addScaledVector(_d, 14);
      const seat = (i) => {
        const [x, y, z] = SHOULDERS[i];
        const o = new THREE.Vector3(Math.cos(yaw) * x, y, -Math.sin(yaw) * x).addScaledVector(_d, -z);
        const len = o.length();
        const at = this.reach(head, o.divideScalar(len), len, new THREE.Vector3());
        return { at, len: at.distanceTo(head), full: len };
      };
      let s = seat(this.seat);
      if (s.len < s.full - 0.6) {
        // Bu omuzda duvar var: diğerlerine bak
        for (let i = 0; i < SHOULDERS.length; i++) {
          const q = i === this.seat ? s : seat(i);
          if (q.len > s.len + 0.4) {
            s = q;
            this.seat = i;
          }
        }
      }
      _a.copy(s.at);
      k.body.visible = s.len > 0.9; // köşeye sıkıştıysa kafasının içini göstermesin
      chest.lerpVectors(look, chest, this.focus);
      const far = Math.max(2, _a.distanceTo(v.root.position));
      const tight = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(2.1 / far)), 13, 58);
      fov = THREE.MathUtils.lerp(66, tight, this.focus * 0.9);
    }
    const ease = this.cut ? 1 : Math.min(1, dt * 12);
    cam.position.lerp(_a, ease);
    _q.setFromRotationMatrix(_m.lookAt(cam.position, chest, UP));
    cam.quaternion.slerp(_q, this.cut ? 1 : Math.min(1, dt * 10));
    cam.fov = this.cut ? fov : cam.fov + (fov - cam.fov) * Math.min(1, dt * 9);
    cam.updateProjectionMatrix();
    g.fov = cam.fov;
    this.cut = false;
  }

  /** Maç sonu ekranının arkasında: son vuruşu yapan dans eder, kamera çevresinde döner */
  salute(dt, cam) {
    const p = this.killer.r.root.position;
    _b.copy(p).setY(p.y + 1.05);
    if (this.orbit === undefined) {
      // Yüzünü gören, önü en açık açı; kamera orada hafifçe sağa sola salınır
      const face = this.killer.r.root.rotation.y + Math.PI;
      let best = -1;
      for (const o of [0, 0.5, -0.5, 1, -1, 1.7, -1.7]) {
        _d.set(Math.sin(face + o), 0.16, Math.cos(face + o)).normalize();
        const free = this.reach(_b, _d, 4.3, _a).distanceTo(_b);
        if (free > best + 0.3) {
          best = free;
          this.front = face + o;
        }
      }
      this.sway = 0;
    }
    this.sway += dt;
    this.orbit = this.front + Math.sin(this.sway * 0.45) * 0.55;
    _d.set(Math.sin(this.orbit), 0.16, Math.cos(this.orbit)).normalize();
    this.reach(_b, _d, 4.3, _a);
    const k = Math.min(1, dt * 4);
    cam.position.lerp(_a, k);
    _q.setFromRotationMatrix(_m.lookAt(cam.position, _b, UP));
    cam.quaternion.slerp(_q, k);
    cam.fov += (58 - cam.fov) * k;
    cam.updateProjectionMatrix();
    this.game.fov = cam.fov;
  }

  /** from noktasından dir yönünde len kadar uzağa; duvar varsa önünde dur */
  reach(from, dir, len, out) {
    const wall = this.game.physics.raycast(from, dir, len + 0.2, this.game.local.collider);
    return out.copy(from).addScaledVector(dir, wall ? Math.max(0.35, wall.distance - 0.2) : len);
  }

  // ---------------- Ekran ----------------

  banner(k) {
    const g = this.game;
    const name = (id) => {
      const p = g.roster.get(id);
      const e = document.createElement('b');
      e.textContent = p?.name ?? '?';
      e.style.color = (TEAM_INFO[p?.team] ?? TEAM_INFO.ffa).color;
      e.setAttribute('data-no-i18n', '');
      return e;
    };
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    this.dom ??= document.body.appendChild(el('div'));
    this.dom.id = 'final-cam';
    const line = el('p', 'fc-names');
    line.append(name(k.k), el('span', '', '➜'), name(k.v));
    const top = el('div', 'fc-bar top');
    top.append(el('h2', '', 'SON ÖLDÜRME'));
    const low = el('div', 'fc-bar low');
    low.append(line, el('small', '', 'Geçmek için bir tuşa bas'));
    this.dom.replaceChildren(top, low);
    this.dom.className = 'on';
    document.body.classList.add('final');
  }

  /** Tekrarı bitir (süre doldu ya da geçildi) */
  finish() {
    if (!this.active) return;
    const done = this.onDone;
    this.close(true);
    if (this.killer.r.alive !== false) {
      this.encore = true;
      this.killer.r.emote('dance');
    } else this.dropDouble(); // kamera kendi gözüme döner: kendi modelimin içinde kalmasın
    done?.();
  }

  dropDouble() {
    this.double?.dispose();
    this.double = null;
  }

  /** keep: karakterler son hâliyle sahnede kalsın (maç sonu ekranının arkası) */
  close(keep = false) {
    if (!this.active) return this.dropDouble();
    this.active = false;
    this.onDone = null;
    this.orbit = undefined;
    removeEventListener('keydown', this.onKey);
    removeEventListener('mousedown', this.onKey);
    this.dom?.classList.remove('on');
    document.body.classList.remove('final');
    for (const a of this.air ?? []) this.game.scene.remove(a.mesh);
    this.air = null;
    if (this.killer) this.killer.r.body.visible = true;
    if (!keep) this.dropDouble();
  }
}
