import * as THREE from 'three';
import { TEAM_INFO, CHARACTERS, FLAG, HITBOX, WEAPONS } from '@comic-strike/shared/constants.js';
import { cleanLook } from '@comic-strike/shared/looks.js';
import { Character } from './character/Character.js';
import { preloadCharacters } from './character/build.js';
import { blobShadow, iceBlock, nameTexture } from './character/extras.js';

// ======================================================================
// Diğer oyuncular: ağdan gelen konumların ara değerlenmesi + çizgi film karakteri (bkz. character/).
// İsabet testi görünen modele değil, sunucudakiyle aynı küre + kutuya yapılır (HITBOX): ucuz ve birebir.
// ======================================================================

const FAR = 45; // bundan uzaktaki karakterin pozu yarı hızda güncellenir (m)
const VERY_FAR = 90;
const LOD = 26; // bundan uzakta parmak, düğme gibi minik parçalar çizilmez (m)
const DEAD_TIME = 2.5; // ceset bu kadar görünür (sn)
const _d = new THREE.Vector3();
const _box = new THREE.Box3();
const _ball = new THREE.Sphere();
const _hit = new THREE.Vector3();
const _white = new THREE.Color('#fff6e4');
let zoom = 1; // dürbün açıkken uzaktaki karakter yakınmış gibi ayrıntılı çizilir
const view = new THREE.Vector3(1e9, 0, 0); // son çizimdeki kamera yeri (uzaklığa göre güncelleme için)

setTimeout(preloadCharacters, 1500); // menü açılırken, tarayıcı boştayken

function lerpAngle(a, b, k) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

/** Diğer oyuncular: stilize karakter + ağdan gelen pozisyonların interpolasyonu. */
export class RemotePlayer {
  constructor(info, scene) {
    this.id = info.id;
    this.scene = scene;
    this.buffer = [];
    this.alive = null;
    this.lastEvent = 0;
    this.deadT = 0;
    this.speed = 0;
    this.pitch = 0;
    this.crouch = 0;
    this.flags = 0;
    this.friendly = true;
    this.weapon = 'rifle';
    this.prev = null;
    this.skip = 0;
    this.acc = 0;
    this.state = { vf: 0, vr: 0, vy: 0, dyaw: 0, pitch: 0, air: false, run: false, crouch: 0 };
    this.build();
    this.setInfo(info);
    scene.add(this.root);
  }

  build() {
    this.root = new THREE.Group();
    this.char3d = new Character();
    // body: ışın testinin hedefi. Altındaki modellerin raycast'i kapalıdır, sonucu bu fonksiyon verir
    this.body = new THREE.Group();
    this.body.raycast = (rc, out) => this.raycast(rc, out);
    this.body.add(this.char3d.outer);
    this.root.add(this.body);
    this.char3d.setWeapon(this.weapon);

    this.shadow = blobShadow();
    this.root.add(this.shadow);
    this.ice = null; // ilk donmada kurulur

    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
    this.tag.scale.set(1.36, 0.34, 1);
    this.tag.position.y = 2.16;
    this.tag.renderOrder = 15;
    this.tag.raycast = () => {};
    this.root.add(this.tag);
  }

  /** Sunucudaki isabet kutusuyla aynı: kafa küresi + dönmeyen gövde kutusu */
  raycast(rc, out) {
    const p = this.root.position;
    const cr = (this.flags & FLAG.CROUCH) !== 0;
    _ball.center.set(p.x, p.y + (cr ? HITBOX.CROUCH_HEAD_Y : HITBOX.HEAD_Y), p.z);
    _ball.radius = HITBOX.HEAD_R;
    const h = HITBOX.BODY_HALF;
    _box.min.set(p.x - h, p.y, p.z - h);
    _box.max.set(p.x + h, p.y + (cr ? HITBOX.CROUCH_BODY_TOP : HITBOX.BODY_TOP), p.z + h);
    let best = null;
    for (const s of [rc.ray.intersectSphere(_ball, _hit) && _hit.clone(), rc.ray.intersectBox(_box, _hit) && _hit.clone()]) {
      if (!s) continue;
      const distance = rc.ray.origin.distanceTo(s);
      if (distance < rc.near || distance > rc.far) continue;
      if (!best || distance < best.distance) best = { distance, point: s, object: this.body };
    }
    if (best) out.push(best);
    return false; // alt parçalara inme
  }

  setInfo(info) {
    this.name = info.name;
    const look = info.look !== undefined ? info.look : this.look;
    const same = this.char === info.char && this.team === info.team && JSON.stringify(cleanLook(look)) === this.lookKey;
    const tag = this.team !== info.team || this.tagName !== info.name;
    this.char = info.char;
    this.team = info.team;
    if (!same) this.applyLook(look);
    if (tag) {
      this.tagName = info.name;
      const t = TEAM_INFO[info.team] ?? TEAM_INFO.ffa;
      const light = `#${new THREE.Color(t.color).lerp(_white, 0.55).getHexString()}`;
      this.tag.material.map?.dispose();
      this.tag.material.map = nameTexture(info.name, t.color, light);
      this.tag.material.needsUpdate = true;
    }
  }

  /** Kişisel görünüm: { g, c, h, s } (bkz. shared/looks.js). Oyun sırasında da değişebilir */
  setLook(look) {
    if (JSON.stringify(cleanLook(look)) !== this.lookKey) this.applyLook(look);
  }

  applyLook(look) {
    this.look = cleanLook(look);
    this.lookKey = JSON.stringify(this.look);
    this.char3d.setLook(CHARACTERS[this.char] ? this.char : 'max', this.team, this.look);
    // Yarı hızda güncelleme için kamera yeri: çizilirken not edilir
    this.char3d.mesh.onBeforeRender = (_r, scene, cam) => {
      if (scene !== this.scene) return;
      view.setFromMatrixPosition(cam.matrixWorld);
      zoom = Math.max(1, cam.projectionMatrix.elements[5] / 1.35);
    };
    this.fresh = true;
  }

  setFriendly(friendly) {
    this.friendly = friendly;
    this.tag.visible = friendly && this.alive !== false; // ölünün etiketi havada asılı kalmasın
  }

  get visible() {
    return this.root.visible;
  }

  setWeapon(w) {
    if (!w || w === this.weapon || !WEAPONS[w]) return;
    this.weapon = w;
    this.char3d.setWeapon(w);
  }

  push(t, x, y, z, yaw, pitch, alive, flags) {
    if (this.alive === null) {
      this.alive = alive;
      this.root.visible = alive;
    } else if (this.alive !== alive && performance.now() - this.lastEvent > 1000) {
      // Olay kaçırıldıysa snapshot'a uy
      if (alive) this.respawn([x, y, z], yaw);
      else this.die();
    }
    const last = this.buffer[this.buffer.length - 1];
    if (last && t <= last.t) return;
    this.buffer.push({ t, x, y, z, yaw, pitch, flags });
    if (this.buffer.length > 40) this.buffer.shift();
  }

  // ---------------- Olaylar (Game çağırır) ----------------

  /** Ateş etti: geri tepme, çatık kaş, silahı nişana kaldırma */
  onShoot() {
    this.char3d.anim.onShoot();
  }

  /** Vuruldu. dirWorld: merminin gidiş yönü (x, z yeter; isteğe bağlı) */
  onHurt(dirWorld) {
    if (this.alive === false) return;
    this.char3d.anim.onHurt(this.localDir(dirWorld));
    this.char3d.flash();
  }

  onReload(ms = 2000) {
    this.char3d.anim.onReload(ms);
  }

  onMelee(heavy = false) {
    this.char3d.anim.onMelee(heavy);
  }

  onThrow() {
    this.char3d.anim.onThrow();
  }

  /** 'wave' | 'dance' (hareket edince / ateş edince kesilir) */
  emote(id) {
    if (this.alive !== false) this.char3d.anim.startEmote(id);
  }

  /** Dünya yönünü karakter uzayına çevir (yatay, birim). Yön yoksa: sırtüstü */
  localDir(d) {
    const out = new THREE.Vector3(0, 0, 1);
    if (!d) return out;
    const x = Array.isArray(d) ? d[0] : d.x;
    const z = Array.isArray(d) ? d[2] : d.z;
    const l = Math.hypot(x, z);
    if (!(l > 1e-4)) return out;
    const c = Math.cos(this.root.rotation.y);
    const s = Math.sin(this.root.rotation.y);
    return out.set((x * c - z * s) / l, 0, (x * s + z * c) / l);
  }

  /** dir: vuruşun itme yönü (dünya, isteğe bağlı; verilmezse sırtüstü düşer) */
  die(dir) {
    if (this.alive === false) return;
    this.alive = false;
    this.deadT = 0;
    this.lastEvent = performance.now();
    this.char3d.die(this.localDir(dir));
    this.tag.visible = false;
  }

  respawn(p, yaw) {
    this.alive = true;
    this.lastEvent = performance.now();
    this.buffer.length = 0;
    this.root.position.set(p[0], p[1], p[2]);
    this.prev = null;
    this.root.rotation.y = yaw;
    this.char3d.revive();
    // İlk snapshot gelene kadar yerde yatan poz görünmesin
    Object.assign(this.state, { vf: 0, vr: 0, vy: 0, dyaw: 0, pitch: 0, air: false, run: false, crouch: 0 });
    this.char3d.update(1 / 60, this.state);
    this.fresh = true;
    this.root.visible = true;
    this.tag.visible = this.friendly;
  }

  /** carry(konum, an): o anda trendeki oyuncunun ekranda ne kadar kaydırılacağı */
  update(renderT, dt, carry) {
    if (this.alive === false) {
      this.deadT += dt;
      if (this.ice) this.ice.visible = false;
      this.shadow.visible = false;
      if (this.root.visible) {
        this.char3d.tint(dt, 0, 0, 0, 0);
        this.char3d.update(dt, this.state);
        if (this.deadT > DEAD_TIME) this.root.visible = false;
      }
      return;
    }
    this.shadow.visible = true;

    const buf = this.buffer;
    if (buf.length === 0) return;
    let a = buf[0];
    let b = buf[0];
    let k = 0;
    if (renderT >= buf[buf.length - 1].t) {
      a = b = buf[buf.length - 1];
    } else if (renderT > buf[0].t) {
      for (let i = 0; i < buf.length - 1; i++) {
        if (buf[i].t <= renderT && buf[i + 1].t >= renderT) {
          a = buf[i];
          b = buf[i + 1];
          k = (renderT - a.t) / (b.t - a.t || 1);
          break;
        }
      }
    }
    while (buf.length > 2 && buf[1].t < renderT - 250) buf.shift();

    const pos = this.root.position;
    pos.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
    const bare = _d.copy(pos); // taşıma payı olmadan: yürüme hızı bundan ölçülür
    // Tren güncel yerinde çizilir, oyuncular ise biraz geriden: trendekini trenle aynı hizaya getir
    // carry sayı (trende X kayması) ya da [dx, dy, dz] (asansör, uçan araba, bant) döner
    const c = carry ? carry(pos, renderT) : 0;
    if (typeof c === 'number') pos.x += c;
    else {
      pos.x += c[0];
      pos.y += c[1];
      pos.z += c[2];
    }
    this.carried = pos.distanceToSquared(bare) > 1e-6; // trende, asansörde, bantta
    const yaw = lerpAngle(a.yaw, b.yaw, k);
    this.root.rotation.y = yaw;
    this.pitch = a.pitch + (b.pitch - a.pitch) * k;
    this.flags = b.flags; // yanma / zehir gibi durum efektleri için (Game okur)
    const f = b.flags;

    // Hız: yürüme animasyonu trenin hareketini saymaz
    if (!this.prev) this.prev = { p: bare.clone(), yaw };
    const inv = dt > 0 ? 1 / dt : 0;
    let vx = (bare.x - this.prev.p.x) * inv;
    let vy = (bare.y - this.prev.p.y) * inv;
    let vz = (bare.z - this.prev.p.z) * inv;
    if (vx * vx + vz * vz > 900) vx = vy = vz = 0; // ışınlanma
    let dyaw = yaw - this.prev.yaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    this.prev.p.copy(bare);
    this.prev.yaw = yaw;
    this.speed += (Math.hypot(vx, vz) - this.speed) * Math.min(1, dt * 10);
    this.crouch += ((f & FLAG.CROUCH ? 1 : 0) - this.crouch) * Math.min(1, dt * 12);

    // Poz: uzakta yarı hızda (konum her karede akar, sadece eklemler seyrek hesaplanır)
    const far = pos.distanceTo(view) / zoom;
    this.char3d.setFar(far > (this.char3d.far ? LOD - 2 : LOD));
    this.acc += dt;
    this.accYaw = (this.accYaw ?? 0) + dyaw;
    const every = far > VERY_FAR ? 3 : far > FAR ? 2 : 1;
    if (this.fresh || ++this.skip >= every) {
      const s = this.state;
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      s.vf = -vx * sin - vz * cos;
      s.vr = vx * cos - vz * sin;
      s.vy = vy;
      s.dyaw = this.accYaw;
      s.pitch = this.pitch;
      s.air = (f & FLAG.AIR) !== 0;
      s.run = (f & FLAG.RUNNING) !== 0;
      s.crouch = this.crouch;
      // Donunca poz da donar
      if (!(f & FLAG.FROZEN) || this.fresh) this.char3d.update(Math.min(this.acc, 0.1), s);
      this.char3d.tint(this.acc, f & FLAG.FROZEN, f & FLAG.BURNING, f & FLAG.POISONED, f & FLAG.PROTECTED);
      this.acc = 0;
      this.accYaw = 0;
      this.skip = 0;
      this.fresh = false;
    }

    this.tag.position.y = 2.16 - 0.44 * this.crouch;
    // Etiket uzakta okunur kalsın: hafifçe büyür
    const ts = 1 + Math.min(1.5, Math.max(0, far - 9) * 0.035);
    this.tag.scale.set(1.36 * ts, 0.34 * ts, 1);
    const air = f & FLAG.AIR;
    this.shadow.scale.setScalar(air ? 0.75 : 1);

    const frozen = (f & FLAG.FROZEN) !== 0;
    if (frozen && !this.ice) {
      this.ice = iceBlock();
      this.root.add(this.ice);
    }
    if (this.ice) {
      if (frozen && !this.ice.visible) this.iceT = 0;
      this.ice.visible = frozen;
      if (frozen) {
        // Buz zıplayarak büyür
        this.iceT += dt;
        const g = this.iceT < 0.3 ? 1 - Math.exp(-this.iceT * 16) * Math.cos(this.iceT * 26) : 1;
        this.ice.scale.set(0.8 * g + 0.2, (1 - 0.3 * this.crouch) * g, 0.8 * g + 0.2);
      }
    }
  }

  /** Namlunun ucu (dünya) */
  muzzleWorld(target) {
    return this.char3d.tip.getWorldPosition(target);
  }

  dispose() {
    this.scene.remove(this.root);
    this.tag.material.map?.dispose();
    this.tag.material.dispose();
    this.char3d.dispose();
  }
}
