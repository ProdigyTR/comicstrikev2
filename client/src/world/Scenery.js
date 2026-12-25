import * as THREE from 'three';
import { t } from '../i18n.js';
import { sketch, sketchToon } from '../fx/Toon.js';
import { moodOf } from './materials.js';
import { createDressing, surfaces } from './Dressing.js';
import { createClutter } from './Clutter.js';

// ======================================================================
// Sadece görünüm: elle boyanmış gökyüzü, süzülen bulutlar, uzak ufuk siluetleri ve duvar afişleri.
// Hepsi harita yüklenirken canvas'a bir kez boyanır. Oyun sırasında gökyüzü 1, ufuk 2, afişler 1 çizimdir.
// Fiziğe ve isabete etkisi yoktur.
// ======================================================================

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const mix = (a, b, k) => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
};
const texture = (c, repeat = true) => {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
};

/** sky: tepeden ufka renkler · cloud: [ışık, ara, gölge] · layers: uzaktan yakına siluet türleri */
const THEMES = {
  city: { sky: ['#4a8fd6', '#79b9ea', '#bfe3f0', '#f7ecd2'], cloud: ['#fffdf6', '#e9f0fa', '#b9cbe8'], layers: [['towers', '#9db4d3'], ['buildings', '#7c8fb6']] },
  pool: { sky: ['#2f8fdc', '#63bdf0', '#b4e6f5', '#fdf3d3'], cloud: ['#ffffff', '#e6f4fb', '#aed3ea'], layers: [['hills', '#8cc6b4'], ['trees', '#5fa873']] },
  frost: { sky: ['#5f94d3', '#94bfe8', '#cfe5f6', '#fbeef0'], cloud: ['#ffffff', '#edf3fb', '#bccdea'], layers: [['peaks', '#a9bfe2'], ['pines', '#6d92b6']] },
  scrap: { sky: ['#5f9ac9', '#a9c8cf', '#f3d6a0', '#ffb877'], cloud: ['#fff6e2', '#ffdcb0', '#e0a184'], layers: [['mesa', '#d99a77'], ['cranes', '#a8765f']] },
  sniper: { sky: ['#4f92cf', '#8fc3e4', '#dcebdc', '#fbe9bf'], cloud: ['#fffdf3', '#f3eee0', '#c8cfd8'], layers: [['peaks', '#a3b9c9'], ['trees', '#87a06c']] },
  station: { sky: ['#0d0f2e', '#191a4a', '#2d2866', '#4c3b80'], stars: 900, planet: true, nebula: ['#7a4fc0', '#2f7fc4', '#d3629f'], layers: [] },
  neoist: { sky: ['#17123f', '#33206b', '#7a3a93', '#f0719e'], stars: 260, cloud: ['#b56bb8', '#7a4c9c', '#4a3280'], layers: [['towers', '#4a3478', ['#ff7db8', '#ffd166']], ['buildings', '#2f2457', ['#ff6fae', '#4fe3c8', '#ffd166', '#c99bff']]] },
  archery: { sky: ['#4f7fc0', '#a39fca', '#f7b98a', '#ffdf9e'], cloud: ['#fff0d0', '#ffc79a', '#c987a0'], sun: 1.5, layers: [['peaks', '#b58fae'], ['castle', '#8f6a83']] },
  office: { sky: ['#6aa8de', '#9ccbec', '#d6ebf3', '#fbf0d8'], cloud: ['#ffffff', '#edf3f8', '#c3d2e6'], layers: [['towers', '#a9bcd4'], ['buildings', '#8b9bbb']] },
  giant: { sky: ['#7fb9ea', '#a8d3f1', '#dcedf3', '#fdf3df'], cloud: ['#ffffff', '#edf3f8', '#c3d2e6'], layers: [['hills', '#a9ccab'], ['trees', '#86b07f']] },
};
THEMES.other = THEMES.sniper;

// ---------------- Gökyüzü ----------------

const SKY_W = 1536;
const SKY_H = 768;

function paintSky(theme, mood) {
  const [c, g] = canvas(SKY_W, SKY_H);
  const rnd = seeded(31);
  const stops = theme.sky;
  const at = [0, 0.45, 0.78, 1];
  const grad = g.createLinearGradient(0, 0, 0, SKY_H);
  stops.forEach((s, i) => grad.addColorStop(at[i], s));
  g.fillStyle = grad;
  g.fillRect(0, 0, SKY_W, SKY_H);
  const colorAt = (k) => {
    let i = 0;
    while (i < 2 && k > at[i + 1]) i++;
    return mix(stops[i], stops[i + 1], Math.min(1, Math.max(0, (k - at[i]) / (at[i + 1] - at[i]))));
  };
  const wrap = (x, r, fn) => {
    for (const o of [-SKY_W, 0, SKY_W]) if (x + o + r > 0 && x + o - r < SKY_W) fn(x + o);
  };
  // Fırça izleri: komşu tondan alınmış geniş, yatık darbeler (düz geçiş yerine suluboya bantları)
  g.lineCap = 'round';
  for (let i = 0; i < 620; i++) {
    const y = Math.pow(rnd(), 0.8) * SKY_H;
    const x = rnd() * SKY_W;
    const len = 60 + rnd() * 240;
    const th = 8 + rnd() * 30;
    const col = mix(colorAt(Math.min(1, Math.max(0, y / SKY_H + (rnd() - 0.5) * 0.22))), rnd() > 0.5 ? '#ffffff' : stops[0], rnd() * 0.1);
    g.strokeStyle = rgba(col, 0.1 + rnd() * 0.16);
    g.lineWidth = th;
    const bend = (rnd() - 0.5) * 26;
    wrap(x, len + th, (px) => {
      g.beginPath();
      g.moveTo(px - len / 2, y);
      g.quadraticCurveTo(px, y + bend, px + len / 2, y + (rnd() - 0.5) * 6);
      g.stroke();
    });
  }
  // Güneş / ay: yönü haritanın ışığıyla aynı
  const [dx, dy, dz] = mood.dir;
  const u = (Math.atan2(dz, -dx) / (Math.PI * 2) + 1) % 1;
  const el = Math.atan2(dy, Math.hypot(dx, dz));
  const sx = u * SKY_W;
  const low = theme.sun ? 0.3 : el;
  const sy = (1 - low / (Math.PI / 2)) * SKY_H;
  const night = !!theme.stars;
  if (!theme.planet) {
    const r = (night ? 20 : 26) * (theme.sun ?? 1);
    const st = 1 / Math.max(0.25, Math.cos(low)); // kutba yaklaşınca yatayda gerilir
    wrap(sx, 460 * st, (x) => {
      g.save();
      g.translate(x, sy);
      g.scale(st, 1);
      const halo = g.createRadialGradient(0, 0, r * 0.6, 0, 0, r * (theme.sun ? 15 : 9));
      halo.addColorStop(0, night ? 'rgba(255, 214, 240, 0.5)' : 'rgba(255, 246, 214, 0.85)');
      halo.addColorStop(0.35, night ? 'rgba(255, 160, 215, 0.16)' : 'rgba(255, 226, 160, 0.3)');
      halo.addColorStop(1, 'rgba(255, 226, 160, 0)');
      g.fillStyle = halo;
      g.fillRect(-460, -460, 920, 920);
      for (const [k, a] of [[1.55, 0.35], [1.22, 0.55], [1, 1]]) {
        g.fillStyle = night ? `rgba(255, 236, 244, ${a})` : `rgba(255, 250, 226, ${a})`;
        g.beginPath();
        for (let q = 0; q <= 40; q++) {
          const f = (q / 40) * Math.PI * 2;
          const rr = r * k * (1 + Math.sin(f * 5 + k * 9) * 0.025);
          g.lineTo(Math.cos(f) * rr, Math.sin(f) * rr);
        }
        g.fill();
      }
      g.restore();
    });
  }
  if (theme.nebula) {
    // Uzay bulutsusu: üst üste binen yumuşak boya lekeleri
    for (let i = 0; i < 130; i++) {
      const col = theme.nebula[Math.floor(rnd() * 3)];
      const x = rnd() * SKY_W;
      const y = SKY_H * (0.45 + Math.sin((x / SKY_W) * Math.PI * 4) * 0.16 + (rnd() - 0.5) * 0.26);
      const r = 40 + rnd() * 130;
      wrap(x, r, (px) => {
        const q = g.createRadialGradient(px, y, 0, px, y, r);
        q.addColorStop(0, rgba(col, 0.13));
        q.addColorStop(0.7, rgba(col, 0.07));
        q.addColorStop(1, rgba(col, 0));
        g.fillStyle = q;
        g.fillRect(px - r, y - r, r * 2, r * 2);
      });
    }
  }
  if (theme.stars) {
    for (let i = 0; i < theme.stars; i++) {
      const x = rnd() * SKY_W;
      const y = Math.pow(rnd(), 0.75) * SKY_H * (theme.planet ? 1 : 0.7);
      const r = 0.5 + rnd() * rnd() * 2.2;
      g.fillStyle = rgba(['#ffffff', '#ffe9b8', '#bfe0ff', '#ffc9e6'][Math.floor(rnd() * 4)], 0.55 + rnd() * 0.45);
      g.beginPath();
      if (r > 1.6) {
        for (let q = 0; q < 8; q++) {
          const rr = q % 2 ? r * 0.7 : r * 2.6;
          g.lineTo(x + Math.cos((q * Math.PI) / 4) * rr, y + Math.sin((q * Math.PI) / 4) * rr);
        }
      } else g.arc(x, y, r, 0, 7);
      g.fill();
    }
  }
  if (theme.planet) {
    const px = SKY_W * 0.62;
    const py = SKY_H * 0.62;
    const R = 92;
    const ring = (from, to) => {
      for (const [k, col, w] of [[1.75, '#ffd9a0', 9], [1.55, '#e9a36f', 7], [1.95, '#c98ac0', 5]]) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        g.ellipse(px, py, R * k, R * k * 0.24, -0.28, from, to);
        g.stroke();
      }
    };
    ring(Math.PI, Math.PI * 2);
    g.save();
    g.beginPath();
    g.arc(px, py, R, 0, 7);
    g.clip();
    g.fillStyle = '#6fa9e8';
    g.fillRect(px - R, py - R, R * 2, R * 2);
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = rgba(['#9fd0f5', '#5486cf', '#c7e6fb', '#7f7fd6'][i % 4], 0.6);
      g.lineWidth = 6 + rnd() * 13;
      const y = py - R + (i / 15) * R * 2;
      g.beginPath();
      g.moveTo(px - R * 1.2, y + 24);
      g.quadraticCurveTo(px, y + 26 + rnd() * 16, px + R * 1.2, y - 26);
      g.stroke();
    }
    g.fillStyle = 'rgba(30, 24, 90, 0.42)'; // gölgeli taraf: tek net kavis
    g.beginPath();
    g.arc(px, py, R * 1.02, 0, 7);
    g.arc(px - R * 0.34, py - R * 0.3, R * 1.02, 0, 7, true);
    g.fill('evenodd');
    g.restore();
    ring(0, Math.PI);
  }
  return c;
}

const CLOUD_W = 2048;
const CLOUD_H = 512;

/** Çizgi film bulutları: gölge, ara ton ve ışık olmak üzere üç düz boya; kenarlar yumuşak */
function paintClouds(theme) {
  const [c, g] = canvas(CLOUD_W, CLOUD_H);
  if (!theme.cloud) return c;
  const rnd = seeded(77);
  const [light, mid, dark] = theme.cloud;
  const list = [];
  for (let i = 0; i < 11; i++) {
    const far = i % 3 === 0;
    const w = far ? 90 + rnd() * 90 : 170 + rnd() * 240;
    list.push({ x: ((i + rnd() * 0.7) / 11) * CLOUD_W, y: far ? CLOUD_H * (0.8 + rnd() * 0.12) : CLOUD_H * (0.22 + rnd() * 0.5), w, h: w * (0.26 + rnd() * 0.12) });
  }
  list.sort((a, b) => a.y - b.y);
  for (const { x, y, w, h } of list) {
    const puffs = [];
    const n = 7 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      const arch = Math.sin(k * Math.PI);
      const r = h * (0.24 + arch * 0.42 + rnd() * 0.16);
      puffs.push([-w / 2 + k * w, -r * 0.35 - arch * h * 0.28 * rnd(), r]);
    }
    for (const o of [-CLOUD_W, 0, CLOUD_W]) {
      if (x + o + w < 0 || x + o - w > CLOUD_W) continue;
      const [t2, q] = canvas(Math.ceil(w * 1.6), Math.ceil(h * 2.6));
      q.translate(t2.width / 2, t2.height * 0.66);
      const shape = (ox, oy, s) => {
        q.beginPath();
        for (const [px, py, r] of puffs) {
          q.moveTo(px + ox + r * s, py + oy);
          q.arc(px + ox, py + oy, r * s, 0, 7);
        }
        q.fill();
      };
      q.fillStyle = dark;
      shape(0, 0, 1);
      q.beginPath(); // düz tabanlı alt kenar
      q.ellipse(0, h * 0.04, w * 0.5, h * 0.16, 0, 0, 7);
      q.fill();
      q.globalCompositeOperation = 'source-atop';
      q.fillStyle = mid;
      shape(h * 0.05, -h * 0.13, 0.96);
      q.fillStyle = light;
      shape(h * 0.1, -h * 0.27, 0.84);
      // fırça izleri
      q.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        q.strokeStyle = rgba(rnd() > 0.5 ? light : mid, 0.22);
        q.lineWidth = 3 + rnd() * h * 0.09;
        const px = (rnd() - 0.5) * w;
        const py = -rnd() * h * 0.8;
        q.beginPath();
        q.arc(px, py + h * 0.2, h * (0.15 + rnd() * 0.3), Math.PI * 1.1, Math.PI * 1.7);
        q.stroke();
      }
      g.globalAlpha = y > CLOUD_H * 0.75 ? 0.7 : 0.96;
      g.drawImage(t2, x + o - t2.width / 2, y - t2.height * 0.66);
      g.globalAlpha = 1;
    }
  }
  return c;
}

const DARK = new THREE.Color('#15122b');
/** EMP karartması: gökyüzü ve ufuk da kararır (Renderer.setDark günceller) */
export const skyDark = { value: 0 };

function skyDome(theme, mood) {
  const geo = new THREE.SphereGeometry(300, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSky: { value: texture(paintSky(theme, mood)) },
      uCloud: { value: texture(paintClouds(theme)) },
      uTime: sketch.uTime,
      uDark: skyDark,
      uNight: { value: DARK },
      uFog: { value: new THREE.Color(mood.fog) },
    },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uSky; uniform sampler2D uCloud; uniform float uTime; uniform float uDark; uniform vec3 uNight; uniform vec3 uFog;
      varying vec2 vU;
      void main() {
        vec3 c = texture2D( uSky, vU ).rgb;
        float cv = ( vU.y - 0.04 ) / 0.56;
        if ( cv > 0.0 && cv < 1.0 ) {
          vec4 k = texture2D( uCloud, vec2( vU.x * 3.0 + uTime * 0.0016, cv ) );
          c = mix( c, k.rgb / pow( max( k.a, 0.02 ), 2.2 ), k.a * smoothstep( 0.0, 0.06, cv ) * ( 1.0 - smoothstep( 0.9, 1.0, cv ) ) );
        }
        c = mix( uFog, c, smoothstep( 0.0, 0.1, vU.y ) );
        gl_FragColor = vec4( mix( c, uNight, uDark * 0.85 ), 1.0 );
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  mat.uniforms.uCloud.value.premultiplyAlpha = true;
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = 4; // en son: yalnızca açık kalan pikseller boyanır
  dome.frustumCulled = false;
  dome.userData.ownMaterial = true;
  dome.userData.textures = [mat.uniforms.uSky.value, mat.uniforms.uCloud.value];
  // Kamera nereye giderse gökyüzü de oraya
  dome.onBeforeRender = (r, s, cam) => {
    dome.position.set(cam.position.x, -2, cam.position.z);
    dome.updateMatrixWorld();
  };
  return dome;
}

// ---------------- Ufuk ----------------

const HOR_W = 2048;
const HOR_H = 384;

const DRAW = {
  hills(g, rnd, col, y0) {
    for (let k = 0; k < 2; k++) {
      const c = mix(col, '#ffffff', 0.16 - k * 0.14);
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(-10, HOR_H);
      for (let x = 0; x <= HOR_W; x += 16) {
        const a = (x / HOR_W) * Math.PI * 2;
        g.lineTo(x, y0 - 40 + k * 46 - Math.sin(a * 3 + k * 2) * 34 - Math.sin(a * 7 + k) * 13);
      }
      g.lineTo(HOR_W + 10, HOR_H);
      g.fill();
    }
  },
  peaks(g, rnd, col, y0, wrap) {
    const n = 11;
    for (let i = 0; i < n; i++) {
      const x = ((i + (rnd() - 0.5) * 0.5) / n) * HOR_W;
      const h = 90 + rnd() * 150;
      const w = h * (0.85 + rnd() * 0.35);
      const jag = Array.from({ length: 6 }, () => (rnd() - 0.5) * 16);
      const top = (rnd() - 0.5) * w * 0.2;
      wrap(x, w, (px) => {
        const L = [px - w, HOR_H];
        const T = [px + top, y0 - h];
        const R = [px + w, HOR_H];
        const edge = (a, b, s) => [0.3, 0.6].map((k, q) => [a[0] + (b[0] - a[0]) * k + jag[q + s], a[1] + (b[1] - a[1]) * k + jag[q + s + 2] * 0.7]);
        g.fillStyle = col;
        g.beginPath();
        for (const p of [L, ...edge(L, T, 0), T, ...edge(T, R, 2), R]) g.lineTo(...p);
        g.fill();
        // Işık alan yüz ve karlı tepe: iki düz boya
        g.fillStyle = mix(col, '#fff4e0', 0.28);
        g.beginPath();
        for (const p of [T, ...edge(T, R, 2), R, [px + w * 0.35, HOR_H], [px + top + 10, y0 - h * 0.4], [px + top - 7, y0 - h * 0.62]]) g.lineTo(...p);
        g.fill();
        g.fillStyle = mix(col, '#ffffff', 0.72);
        g.beginPath();
        const s = 0.3;
        g.moveTo(...T);
        g.lineTo(T[0] + (R[0] - T[0]) * s, T[1] + (HOR_H - T[1]) * s * 0.75);
        g.lineTo(T[0] + w * 0.13, T[1] + h * 0.2);
        g.lineTo(T[0] + w * 0.05, T[1] + h * 0.34);
        g.lineTo(T[0] - w * 0.06, T[1] + h * 0.2);
        g.lineTo(T[0] + (L[0] - T[0]) * s, T[1] + (HOR_H - T[1]) * s * 0.8);
        g.fill();
      });
    }
  },
  mesa(g, rnd, col, y0, wrap) {
    for (let i = 0; i < 9; i++) {
      const x = ((i + rnd() * 0.6) / 9) * HOR_W;
      const w = 60 + rnd() * 120;
      const h = 50 + rnd() * 110;
      wrap(x, w * 1.5, (px) => {
        g.fillStyle = col;
        g.beginPath();
        for (const [a, b] of [[-1.35, 0], [-1, 0.45], [-0.85, 0.55], [-0.8, 1], [0.78, 1], [0.86, 0.6], [1.02, 0.42], [1.4, 0]]) g.lineTo(px + a * w, y0 + 20 - b * h);
        g.lineTo(px + 1.4 * w, HOR_H);
        g.lineTo(px - 1.35 * w, HOR_H);
        g.fill();
        for (let k = 0; k < 4; k++) {
          g.fillStyle = rgba(k % 2 ? '#fff0d0' : '#8a4a50', 0.16);
          g.fillRect(px - w * 0.82, y0 + 20 - h * (0.96 - k * 0.12), w * 1.62, h * 0.055);
        }
      });
    }
  },
  buildings(g, rnd, col, y0, wrap, lights, tall = 1) {
    const n = tall > 1 ? 20 : 26;
    for (let i = 0; i < n; i++) {
      const x = ((i + rnd() * 0.5) / n) * HOR_W;
      const w = (54 + rnd() * 50) * (tall > 1 ? 0.75 : 1);
      const h = (60 + rnd() * 90) * tall;
      const base = mix(col, rnd() > 0.5 ? '#ffffff' : '#ff9f80', rnd() * 0.14);
      const roof = Math.floor(rnd() * 5);
      const lit = Array.from({ length: 80 }, () => rnd());
      wrap(x, w, (px) => {
        const l = px - w / 2;
        const top = y0 + 30 - h;
        g.fillStyle = base;
        g.fillRect(l, top, w, HOR_H - top);
        g.fillStyle = rgba('#fff3dc', lights ? 0.08 : 0.22);
        g.fillRect(l + w * 0.68, top, w * 0.32, HOR_H - top); // güneşli yan yüz
        g.fillStyle = mix(base, '#2b2450', 0.25);
        if (roof === 0) {
          g.beginPath();
          g.moveTo(l - 4, top);
          g.lineTo(px, top - w * 0.4);
          g.lineTo(l + w + 4, top);
          g.fill();
        } else if (roof === 1) {
          g.fillRect(l - 3, top - 5, w + 6, 8);
          g.fillRect(px - 2, top - 34, 4, 32);
        } else if (roof === 2) {
          g.fillRect(l + w * 0.2, top - 16, w * 0.3, 16);
          g.fillRect(l - 3, top - 4, w + 6, 7);
        } else if (roof === 3) {
          g.beginPath();
          g.arc(px, top, w * 0.32, Math.PI, 0);
          g.fill();
        } else g.fillRect(l - 3, top - 5, w + 6, 8);
        let k = 0;
        for (let y = top + 14; y < y0 + 60; y += 19) for (let q = l + 8; q < l + w - 10; q += 15) {
          const v = lit[k++ % 80];
          if (lights) g.fillStyle = v > 0.45 ? lights[Math.floor(v * 97) % lights.length] : rgba('#120d30', 0.4);
          else g.fillStyle = v > 0.8 ? rgba('#ffe9a8', 0.75) : rgba('#4a5b8c', 0.34);
          g.fillRect(q, y, 7, 10);
        }
      });
    }
  },
  towers(g, rnd, col, y0, wrap, lights) {
    DRAW.buildings(g, rnd, col, y0 - 14, wrap, lights, 1.55);
  },
  trees(g, rnd, col, y0, wrap) {
    DRAW.hills(g, rnd, mix(col, '#ffffff', 0.18), y0 + 34);
    for (let i = 0; i < 64; i++) {
      const x = (i / 64) * HOR_W + rnd() * 26;
      const r = 24 + rnd() * 30;
      const y = y0 + 46 - rnd() * 22;
      const c = mix(col, rnd() > 0.5 ? '#dff0a0' : '#2f5f78', rnd() * 0.24);
      const p = Array.from({ length: 5 }, (_, k) => [Math.cos(k * 1.26) * r * 0.55, Math.sin(k * 1.26) * r * 0.42, r * (0.5 + rnd() * 0.25)]);
      wrap(x, r * 1.6, (px) => {
        g.fillStyle = mix(c, '#2b3a50', 0.4);
        g.fillRect(px - 4, y, 8, 80);
        for (const [f, dx, dy, s] of [[mix(c, '#26406a', 0.3), 0, 0, 1.06], [c, 3, -6, 0.96], [mix(c, '#fff6b8', 0.35), 9, -14, 0.55]]) {
          g.fillStyle = f;
          g.beginPath();
          for (const [ax, ay, ar] of p) {
            g.moveTo(px + ax + dx + ar * s, y + ay + dy - r * 0.5);
            g.arc(px + ax + dx, y + ay + dy - r * 0.5, ar * s, 0, 7);
          }
          g.fill();
        }
      });
    }
  },
  pines(g, rnd, col, y0, wrap) {
    DRAW.hills(g, rnd, '#e6eefa', y0 + 44);
    for (let i = 0; i < 58; i++) {
      const x = (i / 58) * HOR_W + rnd() * 24;
      const h = 60 + rnd() * 74;
      const y = y0 + 74 - rnd() * 18;
      const c = mix(col, '#3f6a86', rnd() * 0.5);
      wrap(x, h, (px) => {
        for (let k = 0; k < 4; k++) {
          const w = h * (0.32 - k * 0.062);
          const yy = y - k * h * 0.22;
          g.fillStyle = c;
          g.beginPath();
          g.moveTo(px - w, yy);
          g.quadraticCurveTo(px, yy + 7, px + w, yy);
          g.lineTo(px, yy - h * 0.36);
          g.fill();
          g.fillStyle = 'rgba(246, 250, 255, 0.85)'; // dallarda kar
          g.beginPath();
          g.moveTo(px + w * 0.12, yy - h * 0.34);
          g.lineTo(px + w, yy);
          g.quadraticCurveTo(px + w * 0.5, yy - h * 0.05, px + w * 0.2, yy - h * 0.13);
          g.fill();
        }
      });
    }
  },
  cranes(g, rnd, col, y0, wrap) {
    for (let i = 0; i < 20; i++) {
      const x = ((i + rnd() * 0.5) / 20) * HOR_W;
      const kind = i % 4;
      const h = 70 + rnd() * 70;
      const c = mix(col, rnd() > 0.5 ? '#ffd9a0' : '#6b4a64', rnd() * 0.3);
      const flip = rnd() > 0.5 ? 1 : -1;
      wrap(x, 130, (px) => {
        g.fillStyle = c;
        g.strokeStyle = c;
        g.lineWidth = 6;
        if (kind === 0) {
          // vinç
          g.fillRect(px - 6, y0 - h - 40, 12, HOR_H);
          g.fillRect(px - 40 * (flip > 0 ? 1 : 2.6), y0 - h - 46, 144, 9);
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(px, y0 - h - 78);
          g.lineTo(px + flip * 100, y0 - h - 44);
          g.moveTo(px, y0 - h - 78);
          g.lineTo(px - flip * 38, y0 - h - 44);
          g.moveTo(px, y0 - h - 78);
          g.lineTo(px, y0 - h - 40);
          g.moveTo(px + flip * 72, y0 - h - 40);
          g.lineTo(px + flip * 72, y0 - h + 6);
          g.stroke();
        } else if (kind === 1) {
          // baca + duman
          g.beginPath();
          g.moveTo(px - 24, HOR_H);
          g.lineTo(px - 15, y0 - h);
          g.lineTo(px + 15, y0 - h);
          g.lineTo(px + 24, HOR_H);
          g.fill();
          g.fillStyle = rgba('#e8695a', 0.55);
          g.fillRect(px - 16, y0 - h + 8, 32, 10);
          g.fillStyle = 'rgba(255, 244, 226, 0.6)';
          for (let k = 0; k < 5; k++) {
            g.beginPath();
            g.arc(px + k * 15, y0 - h - 14 - k * 11, 11 + k * 4, 0, 7);
            g.fill();
          }
        } else {
          // hurda yığını / depo
          g.beginPath();
          g.moveTo(px - 100, HOR_H);
          g.quadraticCurveTo(px - 60, y0 + 40 - h * 0.5, px - 20, y0 + 36 - h * 0.55);
          g.quadraticCurveTo(px + 30, y0 + 20 - h * 0.5, px + 110, HOR_H);
          g.fill();
          g.fillStyle = 'rgba(255, 236, 200, 0.22)';
          for (let k = 0; k < 6; k++) g.fillRect(px - 50 + k * 15, y0 + 60 - (k % 3) * 18, 16, 8);
        }
      });
    }
  },
  castle(g, rnd, col, y0, wrap) {
    DRAW.hills(g, rnd, mix(col, '#e8a08a', 0.3), y0 + 12);
    for (const x of [360, 1420]) {
      wrap(x, 200, (px) => {
        const c = mix(col, '#5b3f70', 0.25);
        const tower = (dx, w, h, flag) => {
          g.fillStyle = c;
          g.fillRect(px + dx - w / 2, y0 + 20 - h, w, h + 60);
          for (let k = 0; k < 4; k++) g.fillRect(px + dx - w / 2 - 3 + k * ((w + 6) / 3.6), y0 + 12 - h, (w + 6) / 6, 10);
          g.fillStyle = 'rgba(255, 214, 150, 0.85)';
          g.fillRect(px + dx - 3, y0 + 44 - h, 6, 11);
          if (flag) {
            g.fillStyle = c;
            g.fillRect(px + dx - 1.5, y0 - 28 - h, 3, 44);
            g.fillStyle = flag;
            g.beginPath();
            g.moveTo(px + dx, y0 - 28 - h);
            g.lineTo(px + dx + 26, y0 - 20 - h);
            g.lineTo(px + dx, y0 - 11 - h);
            g.fill();
          }
        };
        tower(-62, 34, 96, '#e0584a');
        tower(0, 48, 134, '#f2b84b');
        tower(60, 32, 86, '#4a7fd0');
        g.fillStyle = c;
        g.fillRect(px - 90, y0 - 26, 180, 110);
      });
    }
    // öndeki sivri ağaçlar
    for (let i = 0; i < 54; i++) {
      const x = (i / 54) * HOR_W + rnd() * 30;
      const h = 44 + rnd() * 58;
      const y = y0 + 88 - rnd() * 14;
      const c = mix('#7a4d6b', '#a8654f', rnd());
      wrap(x, h, (px) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(px, y - h);
        g.quadraticCurveTo(px + h * 0.32, y - h * 0.2, px + h * 0.16, y + 40);
        g.lineTo(px - h * 0.16, y + 40);
        g.quadraticCurveTo(px - h * 0.32, y - h * 0.2, px, y - h);
        g.fill();
        g.fillStyle = 'rgba(255, 190, 130, 0.35)';
        g.beginPath();
        g.moveTo(px + 1, y - h);
        g.quadraticCurveTo(px + h * 0.32, y - h * 0.2, px + h * 0.16, y + 40);
        g.quadraticCurveTo(px + h * 0.12, y - h * 0.3, px + 1, y - h);
        g.fill();
      });
    }
  },
};

function horizon(map, theme, mood) {
  const out = new THREE.Group();
  const base = Math.hypot(map.bounds.x, map.bounds.z) + 16;
  theme.layers.forEach(([kind, col, lights], i) => {
    const near = i === theme.layers.length - 1;
    const [c, g] = canvas(HOR_W, HOR_H);
    const rnd = seeded(17 + i * 40);
    const wrap = (x, r, fn) => {
      for (const o of [-HOR_W, 0, HOR_W]) if (x + o + r > 0 && x + o - r < HOR_W) fn(x + o);
    };
    // Hava perspektifi: uzak katman sise karışır
    DRAW[kind](g, rnd, mix(col, mood.fog, near ? 0.12 : 0.34), HOR_H * 0.72, wrap, lights);
    // Fırça dokusu + dipte sis
    g.globalCompositeOperation = 'source-atop';
    g.lineCap = 'round';
    for (let k = 0; k < 260; k++) {
      g.strokeStyle = rnd() > 0.5 ? 'rgba(255, 250, 235, 0.07)' : 'rgba(50, 40, 90, 0.05)';
      g.lineWidth = 5 + rnd() * 16;
      const x = rnd() * HOR_W;
      const y = rnd() * HOR_H;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 30 + rnd() * 60, y - 10 + rnd() * 20);
      g.stroke();
    }
    const haze = g.createLinearGradient(0, HOR_H * 0.35, 0, HOR_H);
    haze.addColorStop(0, rgba(mood.fog, 0));
    haze.addColorStop(1, rgba(mood.fog, near ? 0.75 : 0.95));
    g.fillStyle = haze;
    g.fillRect(0, 0, HOR_W, HOR_H);
    const R = near ? base + 14 : base + 40;
    const rep = near ? 3 : 3;
    const H = ((Math.PI * 2 * R) / rep / HOR_W) * HOR_H * (near ? 0.8 : 0.95);
    const tex = texture(c);
    tex.premultiplyAlpha = true;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: tex }, uRep: { value: rep }, uDark: skyDark, uNight: { value: DARK } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uRep; uniform float uDark; uniform vec3 uNight; varying vec2 vU;
        void main() {
          vec4 c = texture2D( uMap, vec2( vU.x * uRep, vU.y ) );
          if ( c.a < 0.01 ) discard;
          gl_FragColor = vec4( mix( c.rgb / pow( c.a, 2.2 ), uNight, uDark * 0.8 ), c.a );
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 64, 1, true), mat);
    ring.position.y = H * 0.5 - H * 0.2 - 0.5;
    ring.renderOrder = near ? -1 : -2;
    ring.userData.ownMaterial = true;
    ring.userData.textures = [tex];
    out.add(ring);
  });
  return out;
}

// ---------------- Afişler ----------------

const POSTERS = [
  { title: 'ARANIYOR', sub: 'BOT SAKAR', bg: '#f0dcae', ink: '#7a3b2e', art: 'bot' },
  { title: 'BAM!', bg: '#ffcf4d', ink: '#d9423a', art: 'burst' },
  { title: 'KAPOW!', bg: '#78c0ea', ink: '#ffffff', art: 'burst' },
  { title: 'COMIC STRIKE', sub: 'SAYI #1', bg: '#e0503f', ink: '#fff6dc', art: 'hero' },
  { title: 'EĞİL!', sub: 'KAFANA DİKKAT', bg: '#a6cf83', ink: '#2c4424', art: 'duck' },
  { title: 'ZIPLA!', sub: 'AMA DÜŞME', bg: '#efa5cb', ink: '#5a234a', art: 'jump' },
  { title: 'RÖVANŞ', sub: 'BU AKŞAM', bg: '#7d6fd6', ink: '#ffe58a', art: 'fight' },
  { title: 'ISINMA', sub: 'BOL BOL', bg: '#ffa25e', ink: '#4d2436', art: 'target' },
];
const PW = 256;
const PH = 320;

function drawArt(g, art, rnd) {
  const ink = '#3a2a35';
  const blob = (x, y, rx, ry, fill, lw = 5) => {
    g.fillStyle = fill;
    g.strokeStyle = ink;
    g.lineWidth = lw;
    g.beginPath();
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const k = 1 + Math.sin(a * 3 + rx) * 0.02;
      g.lineTo(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k);
    }
    g.closePath();
    g.fill();
    g.stroke();
  };
  const eyes = (x, y, s = 1) => {
    for (const d of [-1, 1]) {
      blob(x + d * 13 * s, y, 8 * s, 11 * s, '#ffffff', 3);
      g.fillStyle = ink;
      g.beginPath();
      g.arc(x + d * 13 * s + 2, y + 2, 4.5 * s, 0, 7);
      g.fill();
    }
  };
  const line = (pts, w = 12, col = ink) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    pts.forEach((p) => g.lineTo(...p));
    g.stroke();
  };
  if (art === 'bot') {
    blob(128, 178, 52, 46, '#b9c3cf');
    blob(128, 128, 40, 34, '#d3dbe4');
    line([[128, 94], [128, 76]], 5);
    blob(128, 72, 8, 8, '#f0584a', 4);
    eyes(128, 126, 1.1);
    line([[112, 148], [122, 143], [134, 149], [146, 143]], 5);
  } else if (art === 'hero') {
    blob(128, 196, 44, 50, '#4a86d8');
    blob(128, 132, 34, 36, '#ffd3a6');
    g.fillStyle = '#ffcf4d';
    g.strokeStyle = ink;
    g.lineWidth = 5;
    g.beginPath();
    for (const p of [[92, 126], [98, 92], [120, 100], [134, 84], [146, 100], [166, 98], [162, 128], [128, 112]]) g.lineTo(...p);
    g.closePath();
    g.fill();
    g.stroke();
    eyes(128, 136);
    line([[116, 154], [128, 160], [142, 153]], 4);
    line([[88, 188], [58, 160], [70, 130]], 16, '#4a86d8');
  } else if (art === 'duck') {
    blob(128, 206, 50, 34, '#ffcf4d');
    blob(128, 168, 32, 30, '#ffdb70');
    eyes(128, 160);
    blob(128, 180, 16, 7, '#ff8f4a', 4);
    line([[40, 108], [216, 108]], 7, '#d9423a');
    line([[196, 96], [216, 108], [196, 120]], 7, '#d9423a');
  } else if (art === 'jump') {
    blob(128, 146, 30, 28, '#ffd3a6');
    line([[128, 176], [122, 204]], 26, '#5a234a');
    line([[122, 206], [98, 222], [104, 240]], 12);
    line([[126, 206], [150, 216], [168, 206]], 12);
    line([[118, 180], [88, 158]], 11);
    line([[138, 180], [170, 156]], 11);
    eyes(128, 146, 0.85);
    for (const x of [84, 128, 172]) line([[x, 262], [x, 250]], 6, '#ffffff');
  } else if (art === 'fight') {
    blob(82, 164, 34, 34, '#e0503f');
    blob(174, 164, 34, 34, '#4a86d8');
    eyes(82, 162, 0.9);
    eyes(174, 162, 0.9);
    line([[66, 146], [94, 154]], 6);
    line([[190, 146], [162, 154]], 6);
    line([[128, 120], [116, 160], [138, 160], [124, 206]], 8, '#ffe58a');
  } else if (art === 'target') {
    for (const [r, c] of [[62, '#ffffff'], [46, '#e0503f'], [30, '#ffffff'], [14, '#e0503f']]) blob(128, 168, r, r, c, 4);
    line([[128, 168], [196, 104]], 6, '#7a4a2c');
    line([[196, 104], [204, 86], [214, 108], [196, 104]], 6, '#4a86d8');
  } else {
    g.fillStyle = '#ffffff';
    g.strokeStyle = ink;
    g.lineWidth = 6;
    g.beginPath();
    for (let i = 0; i < 24; i++) {
      const r = (i % 2 ? 74 : 112) * (0.9 + rnd() * 0.2);
      const a = (i / 24) * Math.PI * 2;
      g.lineTo(128 + Math.cos(a) * r, 160 + Math.sin(a) * r * 0.85);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }
}

function posterAtlas() {
  const [c, g] = canvas(PW * 4, PH * 2);
  const rnd = seeded(5);
  POSTERS.forEach((p, i) => {
    g.save();
    g.translate((i % 4) * PW, Math.floor(i / 4) * PH);
    g.beginPath();
    g.rect(0, 0, PW, PH);
    g.clip();
    g.fillStyle = p.bg;
    g.fillRect(0, 0, PW, PH);
    g.fillStyle = 'rgba(255, 255, 255, 0.24)';
    for (let k = 0; k < 12; k++) {
      g.beginPath();
      g.moveTo(128, 165);
      g.arc(128, 165, 260, (k / 12) * Math.PI * 2, ((k + 0.45) / 12) * Math.PI * 2);
      g.fill();
    }
    // Baskı noktaları (çizgi roman) + eskimiş kâğıt
    g.fillStyle = 'rgba(60, 40, 60, 0.07)';
    for (let y = 0; y < PH; y += 11) for (let x = (y % 22) / 2; x < PW; x += 11) {
      g.beginPath();
      g.arc(x, y, 1 + 2.4 * (y / PH), 0, 7);
      g.fill();
    }
    drawArt(g, p.art, rnd);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const put = (text, y, size) => {
      g.font = `${size}px Bangers, Impact, sans-serif`;
      // Koyu harfin çevresi krem, açık harfin çevresi koyu olsun ki yazı seçilsin
      const dark = parseInt(p.ink.slice(1, 3), 16) * 0.3 + parseInt(p.ink.slice(3, 5), 16) * 0.59 + parseInt(p.ink.slice(5, 7), 16) * 0.11 < 95;
      g.strokeStyle = dark ? '#fff4d8' : '#3a2a35';
      g.lineWidth = size * 0.2;
      g.strokeText(t(text), 128, y, 214);
      g.fillStyle = p.ink;
      g.fillText(t(text), 128, y, 214);
    };
    if (p.art === 'burst') put(p.title, 164, 78);
    else {
      put(p.title, 52, 56);
      if (p.sub) put(p.sub, 280, 34);
    }
    g.strokeStyle = '#fff8e6';
    g.lineWidth = 12;
    g.strokeRect(6, 6, PW - 12, PH - 12);
    g.strokeStyle = 'rgba(58, 42, 53, 0.8)';
    g.lineWidth = 3;
    g.strokeRect(12.5, 12.5, PW - 25, PH - 25);
    // kırışıklar ve bant
    g.strokeStyle = 'rgba(80, 50, 60, 0.16)';
    g.lineWidth = 2;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      const y = rnd() * PH;
      g.moveTo(0, y);
      g.quadraticCurveTo(PW / 2, y + rnd() * 40 - 20, PW, y + rnd() * 40 - 20);
      g.stroke();
    }
    g.fillStyle = 'rgba(255, 244, 200, 0.75)';
    g.fillRect(98, 0, 60, 15);
    g.restore();
  });
  return texture(c, false);
}

/** Düz ve önü açık duvar yüzlerine afiş yerleştir (her haritada aynı yerlere), tek mesh */
function posters(map, taken) {
  const rand = seeded(23);
  const grid = new Map();
  for (const b of map.boxes) {
    if (b.max[0] - b.min[0] > 100) continue;
    for (let x = Math.floor((b.min[0] - 0.2) / 4); x <= Math.floor((b.max[0] + 0.2) / 4); x++) {
      for (let z = Math.floor((b.min[2] - 0.2) / 4); z <= Math.floor((b.max[2] + 0.2) / 4); z++) {
        const k = x * 4096 + z;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
    }
  }
  const inside = (x, y, z) => (grid.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)) ?? []).some((b) => x > b.min[0] && x < b.max[0] && y > b.min[1] && y < b.max[1] && z > b.min[2] && z < b.max[2]);
  const big = map.indoor && map.bounds.x > 20 && map.id === 'giant' ? 2.2 : 1; // dev odada afişler de dev
  const W = 1.2 * big;
  const H = 1.5 * big;
  const spots = [];
  for (const b of map.boxes) {
    if (b.glass || !b.solid || b.max[0] - b.min[0] > 100 || b.max[1] - b.min[1] < H + 0.8 || b.min[1] > 0.5) continue;
    for (const axis of [0, 2]) {
      const other = 2 - axis;
      const len = b.max[other] - b.min[other];
      if (len < W + 0.6) continue;
      for (const dir of [-1, 1]) {
        const face = (dir > 0 ? b.max[axis] : b.min[axis]) + dir * 0.02;
        for (let u = b.min[other] + W / 2 + 0.3; u <= b.max[other] - W / 2 - 0.3; u += 6) {
          const y = b.min[1] + (big > 1 ? 3.6 : 1.7);
          const at = (du, dy, out_ = 0) => {
            const p = [0, y + dy, 0];
            p[axis] = face + dir * out_;
            p[other] = u + du;
            return p;
          };
          // Afişin önü boş, arkası duvar olmalı
          let ok = true;
          for (const du of [-W / 2, 0, W / 2]) {
            for (const dy of [-H / 2, 0, H / 2]) {
              if (inside(...at(du, dy, 0.12)) || !inside(...at(du, dy, -0.06))) ok = false;
            }
          }
          const p = at(0, 0);
          if (ok && Math.abs(p[0]) < map.bounds.x && Math.abs(p[2]) < map.bounds.z) spots.push({ p, axis, dir, k: rand() });
        }
      }
    }
  }
  spots.sort((a, b) => a.k - b.k);
  const used = [];
  const pos = [];
  const nor = [];
  const uv = [];
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  for (const s of spots) {
    if (used.length >= 18) break;
    if (used.some((o) => Math.hypot(o[0] - s.p[0], o[2] - s.p[2]) < 7 * big)) continue;
    if (taken.some((o) => Math.hypot(o.p[0] - s.p[0], o.p[2] - s.p[2]) < o.r + W * 0.6 && Math.abs(o.p[1] - s.p[1]) < 2.4)) continue; // duvar resminin üstüne gelme
    const i = used.length % POSTERS.length;
    used.push(s.p);
    e.set(0, s.axis === 0 ? (s.dir * Math.PI) / 2 : s.dir > 0 ? 0 : Math.PI, (rand() - 0.5) * 0.08);
    m.makeRotationFromEuler(e).setPosition(...s.p);
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      v.set((a - 0.5) * W, (b - 0.5) * H, 0).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      nor.push(s.axis === 0 ? s.dir : 0, 0, s.axis === 0 ? 0 : s.dir);
      uv.push(((i % 4) + 0.006 + a * 0.988) / 4, 1 - (Math.floor(i / 4) + 1 - (0.006 + b * 0.988)) / 2);
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const tex = posterAtlas();
  const mesh = new THREE.Mesh(geo, sketchToon({ map: tex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
  mesh.receiveShadow = true;
  mesh.userData.ownMaterial = true;
  mesh.userData.textures = [tex];
  return mesh;
}

export function addScenery(group, map, made) {
  const taken = [];
  const S = surfaces(map, made);
  const dress = createDressing(map, S, taken);
  if (dress) group.add(dress);
  const clutter = createClutter(map, S);
  if (clutter) group.add(clutter);
  const p = posters(map, taken);
  if (p) group.add(p);
  const theme = THEMES[map.id] ?? THEMES.other;
  const mood = moodOf(map);
  group.add(skyDome(theme, mood));
  if (!map.indoor && theme.layers.length) group.add(horizon(map, theme, mood));
}
