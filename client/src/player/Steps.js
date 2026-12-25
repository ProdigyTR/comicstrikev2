import * as THREE from 'three';

// Dokunun ayak sesi türü (bkz. Audio.js step). Listede olmayan doku taş sayılır.
const KIND = {
  grass: 'grass', hedge: 'grass', leaf: 'grass', hay: 'grass', dirt: 'sand', sand: 'sand', soil: 'sand', gravel: 'sand', snow: 'snow', ice: 'snow',
  leaves: 'grass', tech: 'metal', door: 'wood', pages: 'carpet',
  wood: 'wood', planks: 'wood', plank: 'wood', crate: 'wood', bark: 'wood', book: 'wood', metal: 'metal', panel: 'metal', corrugated: 'metal', container: 'metal',
  grate: 'metal', rust: 'metal', hull: 'metal', carpet: 'carpet', fabric: 'carpet', cloth: 'carpet', rug: 'carpet', plush: 'carpet', water: 'water',
};
const UP = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3();
const HEAR = 24; // rakip adımının duyulduğu en uzak mesafe (m)

/** Ayak sesleri: benim adımlarım CameraFeel'den gelir, diğer oyuncularınki aldıkları yola göre çalar. */
export class Steps {
  constructor(game) {
    this.game = game;
  }

  /** p noktasındaki zeminin sesi */
  kindAt(p) {
    const w = this.game.world.map?.water;
    if (w && p.x > w.min[0] && p.x < w.max[0] && p.z > w.min[2] && p.z < w.max[2] && p.y < w.max[1] + 0.05) return 'water';
    const s = this.game.effects.surfaceAt?.(_p.set(p.x, p.y + 0.01, p.z), UP);
    if (!s) return 'stone';
    const tex = String(s.tex ?? '');
    if (KIND[tex]) return KIND[tex];
    for (const k in KIND) if (tex.toLowerCase().includes(k)) return KIND[k];
    return 'stone';
  }

  /** Merminin çarptığı yüzeyin sesi (bkz. Audio.js impact) */
  solidKind(hit) {
    const tex = String(this.game.effects.surfaceAt?.(hit.point, hit.normal)?.tex ?? '');
    const k = KIND[tex];
    if (tex.includes('window')) return 'glass';
    return k === 'metal' || k === 'wood' ? k : k === 'carpet' || k === 'grass' || k === 'snow' || k === 'sand' ? 'soft' : 'stone';
  }

  mine(running, crouching) {
    const l = this.game.local;
    this.game.sfx.step(this.kindAt(l.position), crouching ? 0.1 : running ? 0.42 : 0.26, running);
  }

  land(speed) {
    const l = this.game.local;
    const hard = Math.min(1, Math.max(0, (speed - 3) / 11));
    this.game.sfx.land(this.kindAt(l.position), hard, 0.55);
    if (speed > 8) this.game.effects.dust(l.position, 6, undefined, 0.5);
  }

  /** Diğer oyuncular */
  update(dt) {
    const g = this.game;
    const cam = g.camera.position;
    for (const r of g.remotes.values()) {
      const p = r.root.position;
      const last = (r.stepAt ??= p.clone());
      const dx = p.x - last.x;
      const dz = p.z - last.z;
      const air = Math.abs(p.y - last.y) > 0.12;
      last.copy(p);
      const d = Math.hypot(dx, dz);
      if (!r.alive || !r.visible || d > 2 || d < 1e-4 || air || r.crouch > 0.5) continue;
      const speed = d / Math.max(dt, 1e-3);
      if (speed < 1.5) continue;
      const run = speed > 6.5;
      r.stepD = (r.stepD ?? 0) + d;
      if (r.stepD < (run ? 2.35 : 1.85)) continue;
      r.stepD = 0;
      const dist = p.distanceTo(cam);
      if (dist > HEAR) continue;
      // Rakibin adımı arkadaşınkinden belirgin
      const k = (1 - dist / HEAR) ** 1.4 * (g.isEnemy(r) ? 0.85 : 0.35) * (run ? 1 : 0.6);
      if (k > 0.02) g.sfx.at(p).step(this.kindAt(p), k, run);
    }
  }
}
