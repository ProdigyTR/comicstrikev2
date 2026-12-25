import * as THREE from 'three';

const INK = '#4a2433';

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

/** Elle çizilmiş sivri uçlu patlama: her uç farklı boyda, iki kat renk, titrek mürekkep */
function burst(seed, points) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tips = Array.from({ length: points }, (_, i) => [((i + (rnd() - 0.5) * 0.5) / points) * Math.PI * 2, 0.62 + rnd() * 0.38 * (i % 2 ? 0.7 : 1)]);
  return canvas(256, 256, (g, S) => {
    const path = (k, inner) => {
      g.beginPath();
      tips.forEach(([a, r], i) => {
        const next = tips[(i + 1) % points][0] + (i === points - 1 ? Math.PI * 2 : 0);
        const mid = (a + next) / 2;
        const R = S * 0.47 * k;
        const px = S / 2 + Math.cos(a) * R * r, py = S / 2 + Math.sin(a) * R * r;
        const qx = S / 2 + Math.cos(mid) * R * inner, qy = S / 2 + Math.sin(mid) * R * inner;
        if (!i) g.moveTo(px, py);
        else g.lineTo(px, py);
        g.quadraticCurveTo(S / 2 + Math.cos(mid) * R * inner * 0.6, S / 2 + Math.sin(mid) * R * inner * 0.6, qx, qy);
        g.lineTo(qx, qy);
      });
      g.closePath();
    };
    g.lineJoin = 'round';
    path(1, 0.36);
    g.fillStyle = '#ff8a1f';
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 7;
    g.stroke();
    path(0.74, 0.38);
    g.fillStyle = '#ffd23f';
    g.fill();
    path(0.46, 0.46);
    g.fillStyle = '#fffbe6';
    g.fill();
  });
}

/** Yan alev: ortadan iki yana uzayan damla */
const flare = () =>
  canvas(256, 96, (g, W, H) => {
    const drop = (k, c, ink) => {
      g.beginPath();
      for (const s of [-1, 1]) {
        g.moveTo(W / 2, H / 2 - H * 0.2 * k);
        g.quadraticCurveTo(W / 2 + s * W * 0.2, H / 2 - H * 0.4 * k, W / 2 + s * W * 0.47 * k, H / 2 - H * 0.1);
        g.quadraticCurveTo(W / 2 + s * W * 0.22, H / 2 + H * 0.3 * k, W / 2, H / 2 + H * 0.2 * k);
      }
      g.closePath();
      if (ink) {
        g.strokeStyle = INK;
        g.lineWidth = 7;
        g.lineJoin = 'round';
        g.stroke();
      }
      g.fillStyle = c;
      g.fill();
    };
    drop(1, '#ff9a2e', true);
    drop(0.62, '#ffe066');
  });

let tex = null;
const textures = () => (tex ??= { stars: [burst(7, 9), burst(31, 7), burst(77, 11)], flare: flare() });

const sprite = (map) => new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));

/** Namlu alevi: yıldız + yan alevler, 1-3 kare görünür; o an silah da aydınlanır */
export class Flash {
  constructor(parent) {
    const t = textures();
    this.group = new THREE.Group();
    this.star = sprite(t.stars[0]);
    this.side = sprite(t.flare);
    this.star.renderOrder = 3;
    this.side.renderOrder = 2;
    this.group.add(this.side, this.star);
    this.group.visible = false;
    parent.add(this.group);
    this.until = 0;
    this.size = 1;
  }
  attach(m) {
    this.group.position.set(...m.def.muzzle);
    this.group.position.z -= 0.012;
  }
  fire(now, size, ads) {
    this.until = now + 42 + size * 8;
    this.start = now;
    this.size = size;
    this.ads = ads;
    this.star.material.map = textures().stars[Math.floor(Math.random() * 3)];
    this.roll = Math.random() * Math.PI * 2;
    this.rnd = 0.85 + Math.random() * 0.35;
  }
  update(now, roll, w) {
    const on = now < this.until && w.shown === w.current;
    this.group.visible = on;
    w.hemi.intensity = on ? 3.1 : 1.75;
    if (!on) return;
    const k = 1 - 0.35 * clamp01((now - this.start) / 50);
    const s = this.size * this.rnd * k * (1 - 0.55 * this.ads);
    this.star.scale.setScalar(0.2 * s);
    this.star.material.rotation = this.roll;
    this.side.scale.set(0.31 * s, 0.095 * s, 1);
    this.side.material.rotation = roll;
    this.star.material.opacity = 1 - 0.35 * this.ads;
  }
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Küçük çizgi film dumanı (vana, bazuka arkası) */
export class Puffs {
  constructor(parent, n = 12) {
    const map = canvas(128, 128, (g, S) => {
      const blobs = [[0.38, 0.56, 0.24], [0.6, 0.6, 0.25], [0.5, 0.4, 0.26], [0.3, 0.42, 0.16], [0.7, 0.42, 0.17]];
      for (const [pass, c] of [[7, INK], [0, '#fff8e8']]) for (const [x, y, r] of blobs) {
        g.fillStyle = c;
        g.beginPath();
        g.arc(x * S, y * S, r * S + pass / 2, 0, 7);
        g.fill();
      }
      g.fillStyle = 'rgba(160,150,190,0.4)';
      g.beginPath();
      g.arc(0.52 * S, 0.7 * S, 0.17 * S, 0, 7);
      g.fill();
    });
    this.group = new THREE.Group();
    this.list = Array.from({ length: n }, () => {
      const s = sprite(map);
      s.visible = false;
      this.group.add(s);
      return { s, t: 1, v: new THREE.Vector3(), r: 0, size: 0.03 };
    });
    this.i = 0;
    this.group.visible = false;
    parent.add(this.group);
  }
  burst(p, n, size, v) {
    this.group.visible = true;
    for (let k = 0; k < n; k++) {
      const e = this.list[this.i++ % this.list.length];
      const r = () => Math.random() - 0.5;
      e.s.position.set(p[0] + r() * size * 0.5, p[1] + r() * size * 0.5, p[2] + r() * size * 0.5);
      e.v.set(v[0] + r() * 0.3, v[1] + r() * 0.3 + 0.12, v[2] + r() * 0.3);
      e.t = -k * 0.03;
      e.size = size * (0.7 + Math.random() * 0.6);
      e.r = Math.random() * 6;
    }
  }
  update(dt) {
    if (!this.group.visible) return;
    let live = false;
    for (const e of this.list) {
      e.t += dt / 0.55;
      const on = e.t >= 0 && e.t < 1;
      e.s.visible = on;
      if (e.t < 1) live = true;
      if (!on) continue;
      e.s.position.addScaledVector(e.v, dt * (1 - e.t * 0.7));
      e.s.scale.setScalar(e.size * (0.5 + e.t * 1.3));
      e.s.material.rotation = e.r + e.t;
      e.s.material.opacity = 1 - e.t * e.t;
    }
    this.group.visible = live;
  }
}
