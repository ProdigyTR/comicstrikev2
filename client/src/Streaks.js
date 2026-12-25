import * as THREE from 'three';
import { KILLSTREAK, isSolo } from '@comic-strike/shared/constants.js';
import { MSG } from '@comic-strike/shared/protocol.js';
import { part, bake } from './fx/Toon.js';

const _p = new THREE.Vector3();
const YUP = new THREE.Vector3(0, 1, 0);

/** Pervaneli çizgi film uçağı (+Z ileri) */
function plane() {
  const g = new THREE.Group();
  const add = (geo, color, x, y, z, rx = 0, rz = 0) => {
    const m = part(geo, color, 0.05);
    m.position.set(x, y, z);
    m.rotation.set(rx, 0, rz);
    g.add(m);
    return m;
  };
  add(new THREE.CapsuleGeometry(0.75, 4.2, 6, 14), '#6f8a5e', 0, 0, 0, Math.PI / 2);
  add(new THREE.ConeGeometry(0.42, 0.9, 12), '#d8a63c', 0, 0, 3.3, Math.PI / 2);
  add(new THREE.BoxGeometry(9, 0.16, 1.5), '#7d996a', 0, 0.1, 0.5);
  add(new THREE.BoxGeometry(3.2, 0.12, 0.8), '#7d996a', 0, 0.2, -2.6);
  add(new THREE.BoxGeometry(0.12, 1.3, 0.9), '#b8473b', 0, 0.85, -2.6);
  add(new THREE.SphereGeometry(0.5, 12, 8), '#8fc3d6', 0, 0.62, 0.9);
  const model = bake(g);
  const blade = part(new THREE.BoxGeometry(2.4, 0.14, 0.05), '#3a332c', 0.02);
  blade.position.z = 3.75;
  const out = new THREE.Group();
  out.add(model ?? g, blade);
  out.userData.blade = blade;
  return out;
}

function bomb() {
  const g = new THREE.Group();
  const body = part(new THREE.CapsuleGeometry(0.2, 0.5, 5, 10), '#4d5a45', 0.03);
  const band = part(new THREE.CylinderGeometry(0.215, 0.215, 0.1, 12), '#d8a63c', 0.01);
  band.position.y = 0.18;
  const f1 = part(new THREE.BoxGeometry(0.5, 0.22, 0.03), '#b8473b', 0.01);
  const f2 = part(new THREE.BoxGeometry(0.03, 0.22, 0.5), '#b8473b', 0.01);
  f1.position.y = f2.position.y = 0.5;
  g.add(body, band, f1, f2);
  const out = new THREE.Group();
  out.add(bake(g) ?? g);
  return out;
}

/** Yerdeki hedef halkası: kırmızı kesik çizgiler */
function targetRing() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.strokeStyle = '#fff';
  x.lineCap = 'round';
  x.lineWidth = 8;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    x.beginPath();
    x.arc(64, 64, 52, a + 0.12, a + 0.8);
    x.stroke();
  }
  x.lineWidth = 7;
  for (const s of [1, -1]) {
    x.beginPath();
    x.moveTo(64 - 13, 64 - 13 * s);
    x.lineTo(64 + 13, 64 + 13 * s);
    x.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, color: '#c8402f', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
  );
  m.renderOrder = 3;
  return m;
}

/** Seri ödülleri (istemci): elimdekiler, X ile kullanma, radar süresi, hava desteğinin görüntüsü */
export class Streaks {
  constructor(game) {
    this.game = game;
    this.have = [];
    this.radarUntil = 0; // bizim radarımız
    this.enemyRadarUntil = 0;
    this.strikes = [];
    this.lastUse = -Infinity;
  }

  reset() {
    this.have = [];
    this.radarUntil = this.enemyRadarUntil = 0;
    for (const s of this.strikes) this.drop(s);
    this.strikes.length = 0;
  }

  /** Sunucudan: elimdeki ödüller */
  set(d) {
    this.have = d.r ?? [];
    if (!d.got) return;
    const g = this.game;
    g.sfx.reward();
    g.hud.streak(`${KILLSTREAK[d.got].NAME} HAZIR!`, `X: KULLAN · ${KILLSTREAK[d.got].DESC}`, true);
  }

  /** X: en son kazanılan ödülü kullan */
  use(now) {
    const k = this.have[this.have.length - 1];
    if (!k || now - this.lastUse < 500) return;
    this.lastUse = now;
    const g = this.game;
    if (k !== 'strike') return g.net.emit(MSG.USE_STREAK, { k });
    const at = g.aimPoint(KILLSTREAK.strike.RANGE - 2);
    if (!at) {
      g.sfx.empty();
      return g.hud.flagNotice('HEDEF ÇOK UZAK: YERE YA DA DUVARA BAK', 'bad');
    }
    g.net.emit(MSG.USE_STREAK, { k, p: at });
  }

  /** Biri ödülünü kullandı */
  onUsed(d) {
    const g = this.game;
    const me = d.id === g.myId;
    const who = g.roster.get(d.id);
    const ours = me || (!isSolo(g.mode) && who?.team === g.team);
    const name = me ? 'SEN' : (who?.name ?? '?');
    if (d.k === 'radar') {
      if (ours) this.radarUntil = performance.now() + d.ms;
      else this.enemyRadarUntil = performance.now() + d.ms;
      g.sfx.radar(ours);
      g.hud.flagNotice(ours ? `${name}: RADAR AÇIK` : 'RAKİP RADARI AÇIK!', ours ? 'good' : 'bad');
    } else if (d.k === 'supply') {
      _p.set(d.p[0], d.p[1], d.p[2]);
      g.effects.dust(_p, 8, '#e2b65a', 0.6);
      g.sfx.at(_p).pickup();
    } else if (d.k === 'strike') {
      g.hud.flagNotice(ours ? `${name}: HAVA DESTEĞİ GELİYOR` : 'HAVA SALDIRISI! KAÇ!', ours ? 'good' : 'bad');
      this.startStrike(d);
    }
  }

  /** Uçak, bomba ve hedef halkası (ilk istekte kurulur) */
  get protos() {
    return (this.proto ??= { plane: plane(), bomb: bomb(), ring: targetRing() });
  }

  startStrike(d) {
    const g = this.game;
    const t0 = performance.now();
    const s = { t0, in: d.in, step: d.step, d: d.d, ps: d.ps, bombs: [], rings: [], plane: null, until: t0 + d.in + d.ps.length * d.step + 2600 };
    const mid = d.ps[Math.floor(d.ps.length / 2)];
    const open = !g.physics.raycast({ x: mid[0], y: mid[1] + 0.6, z: mid[2] }, YUP, 40, g.local.collider);
    s.height = open ? 26 : 3;
    for (const p of d.ps) {
      const roof = g.physics.raycast({ x: p[0], y: p[1] + 0.4, z: p[2] }, YUP, s.height, g.local.collider);
      const b = this.protos.bomb.clone();
      b.visible = false;
      const ring = this.protos.ring.clone();
      ring.position.set(p[0], p[1] + 0.03, p[2]);
      ring.scale.setScalar(2.6);
      g.scene.add(b, ring);
      s.bombs.push({ m: b, h: roof ? Math.max(1.5, roof.distance) : s.height });
      s.rings.push(ring);
    }
    if (open) {
      s.plane = this.protos.plane.clone();
      s.plane.rotation.y = Math.atan2(d.d[0], d.d[2]);
      s.blade = s.plane.children[1];
      g.scene.add(s.plane);
    }
    s.mid = new THREE.Vector3(mid[0], mid[1], mid[2]);
    g.sfx.at(s.mid).jet(Math.max(0.35, 1 - s.mid.distanceTo(g.camera.position) / 120));
    this.strikes.push(s);
  }

  drop(s) {
    for (const b of s.bombs) this.game.scene.remove(b.m);
    for (const r of s.rings) this.game.scene.remove(r);
    if (s.plane) this.game.scene.remove(s.plane);
  }

  update() {
    if (!this.strikes.length) return;
    const now = performance.now();
    this.strikes = this.strikes.filter((s) => {
      if (now > s.until) {
        this.drop(s);
        return false;
      }
      const t = now - s.t0;
      const FALL = 620; // düşüş süresi (ms)
      s.bombs.forEach((b, i) => {
        const hit = s.in + i * s.step;
        const k = 1 - (hit - t) / FALL;
        const p = s.ps[i];
        b.m.visible = k > 0 && k < 1;
        if (b.m.visible) b.m.position.set(p[0], p[1] + 0.4 + b.h * (1 - k * k), p[2]);
        s.rings[i].visible = t < hit;
        s.rings[i].scale.setScalar(2.6 + Math.sin(t * 0.014 + i) * 0.18);
        s.rings[i].rotation.y = t * 0.0012;
      });
      if (s.plane) {
        // Bombalar tam ortaya düşerken uçak üstümüzden geçer
        const v = 0.052;
        const center = s.in - FALL + (s.bombs.length * s.step) / 2;
        const off = (t - center) * v;
        s.plane.position.set(s.mid.x + s.d[0] * off, s.mid.y + s.height + 3, s.mid.z + s.d[2] * off);
        s.plane.rotation.z = Math.sin(t * 0.002) * 0.06;
        s.blade.rotation.z = t * 0.05;
      }
      return true;
    });
  }
}

