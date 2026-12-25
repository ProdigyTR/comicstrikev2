import * as THREE from 'three';
import { arrowVelocity, stepArrow } from '@comic-strike/shared/grenade.js';
import { ARROW } from '@comic-strike/shared/constants.js';

const STEPS = 100; // en fazla bu kadar adım (1/60 sn) ileriye bakılır
const DOTS = 7;

/** Elle çizilmiş gibi küçük halka + ortasında nokta */
function ringTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const ring = (w, col) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * 6.4;
      const r = 20 + Math.sin(a * 2 + 0.7) * 0.9;
      g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
    }
    g.stroke();
  };
  ring(9, 'rgba(47,39,33,0.75)');
  ring(4.5, '#fff');
  g.fillStyle = 'rgba(47,39,33,0.75)';
  g.beginPath();
  g.arc(32, 32, 6, 0, 7);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(32, 32, 3.6, 0, 7);
  g.fill();
  return new THREE.CanvasTexture(c);
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(47,39,33,0.6)';
  g.beginPath();
  g.arc(16, 16, 13, 0, 7);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(16, 16, 8.5, 0, 7);
  g.fill();
  return new THREE.CanvasTexture(c);
}

const sprite = (map, size) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false, fog: false }));
  s.scale.setScalar(size);
  s.renderOrder = 998;
  s.frustumCulled = false;
  return s;
};

/** Yay gerilirken okun düşeceği yeri gösteren halka ve yolu gösteren birkaç nokta */
export class ArrowGuide {
  constructor(scene) {
    this.group = new THREE.Group();
    this.ring = sprite(ringTexture(), 0.03);
    const dt = dotTexture();
    this.dots = Array.from({ length: DOTS }, () => sprite(dt, 0.0065));
    this.group.add(this.ring, ...this.dots);
    this.group.visible = false;
    scene.add(this.group);
    this.sim = { p: [0, 0, 0], v: [0, 0, 0] };
    this.path = [];
  }

  hide() {
    this.group.visible = false;
  }

  /** o: okun çıkış noktası, dir: bakış, draw: 0..1, type: ok türü, solids: haritanın kutuları */
  show(o, dir, draw, type, map, solids) {
    const s = this.sim;
    s.p[0] = o[0];
    s.p[1] = o[1];
    s.p[2] = o[2];
    s.v = arrowVelocity(dir, draw, map);
    const path = this.path;
    path.length = 0;
    let hit = false;
    for (let i = 0; i < STEPS && !hit; i++) {
      hit = stepArrow(s, solids);
      path.push(s.p[0], s.p[1], s.p[2]);
    }
    const n = path.length / 3;
    const color = ARROW[ARROW.TYPES[type]].color;
    this.ring.visible = hit;
    this.ring.position.set(s.p[0], s.p[1], s.p[2]);
    this.ring.material.color.set(type ? color : '#fff3d0');
    this.ring.material.opacity = 0.35 + draw * 0.65;
    this.dots.forEach((d, i) => {
      // Noktalar yolun ikinci yarısında: nişangâhın önünü kapatmaz
      const k = Math.floor(n * (0.3 + (i / DOTS) * 0.66));
      d.visible = n > 14;
      d.position.set(path[k * 3], path[k * 3 + 1], path[k * 3 + 2]);
      d.material.opacity = (0.25 + 0.5 * draw) * (0.4 + (0.6 * i) / DOTS);
    });
    this.group.visible = true;
  }
}
