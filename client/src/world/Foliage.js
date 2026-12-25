import * as THREE from 'three';
import { sketch } from '../fx/Toon.js';
import { materialTable } from './materials.js';

// Çimen tutamları ve küçük çiçekler: tek örneklenmiş mesh (1 çizim). Sadece görünüm, fizik ve isabet yok.
// Rüzgâr köşe shader'ında; oyuncunun yakınındakiler hafifçe yatar.

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Tek tutam: 5 kıvrık yaprak (her biri 3 üçgen) */
function tuftGeometry() {
  const pos = [];
  const k = [];
  const rnd = seeded(5);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rnd() * 0.6;
    const r = 0.03 + rnd() * 0.05;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const h = 0.13 + rnd() * 0.13;
    const lean = 0.05 + rnd() * 0.07;
    const w = 0.015;
    const px = -Math.sin(a) * w;
    const pz = Math.cos(a) * w;
    const mx = bx + Math.cos(a) * lean * 0.4;
    const mz = bz + Math.sin(a) * lean * 0.4;
    const tx = bx + Math.cos(a) * lean;
    const tz = bz + Math.sin(a) * lean;
    const v = [[bx - px, 0, bz - pz, 0], [bx + px, 0, bz + pz, 0], [mx + px * 0.8, h * 0.55, mz + pz * 0.8, 0.55], [mx - px * 0.8, h * 0.55, mz - pz * 0.8, 0.55], [tx, h, tz, 1]];
    for (const q of [0, 1, 2, 0, 2, 3, 3, 2, 4]) {
      pos.push(v[q][0], v[q][1], v[q][2]);
      k.push(v[q][3]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1));
  return g;
}

/** B: MapBuilder'ın Builder'ı (ızgara + çimen kutuları) */
export function addGrass(group, map, B) {
  if (!B.grass.length) return null;
  const spec = materialTable(map);
  const bx = map.bounds.x + 1;
  const bz = map.bounds.z + 1;
  const rnd = seeded(77);
  const spots = [];
  // Alan ağırlıklı dağıtım
  let area = 0;
  const tops = B.grass.map((it) => {
    const x0 = Math.max(-bx, it.b.min[0]);
    const x1 = Math.min(bx, it.b.max[0]);
    const z0 = Math.max(-bz, it.b.min[2]);
    const z1 = Math.min(bz, it.b.max[2]);
    // Kumda ve toprakta tek tük kuru ot
    const dry = it.spec.tex !== 'grass';
    const s = Math.max(0, x1 - x0) * Math.max(0, z1 - z0) * (dry ? 0.09 : 1);
    area += s;
    return { x0, x1, z0, z1, y: it.b.max[1], s, it, dry };
  });
  const total = Math.min(6500, Math.round(area * 1.7));
  const free = (x, y, z, self) => {
    for (const o of B.near(x, z)) {
      if (o === self) continue;
      const q = o.b;
      const m = 0.12;
      if (x < q.min[0] - m || x > q.max[0] + m || z < q.min[2] - m || z > q.max[2] + m) continue;
      if (q.max[1] > y + 0.004 && q.min[1] < y + 0.5) return false; // üstünde eşya, yol ya da çizgi var
    }
    return true;
  };
  for (const t of tops) {
    const n = Math.round((total * t.s) / (area || 1));
    for (let i = 0; i < n; i++) {
      // kümeler halinde: rastgele nokta + çevresinde birkaç tutam
      const cx = t.x0 + rnd() * (t.x1 - t.x0);
      const cz = t.z0 + rnd() * (t.z1 - t.z0);
      const m = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < m; k++, i++) {
        const x = cx + (rnd() - 0.5) * 0.9;
        const z = cz + (rnd() - 0.5) * 0.9;
        if (x < t.x0 + 0.1 || x > t.x1 - 0.1 || z < t.z0 + 0.1 || z > t.z1 - 0.1) continue;
        if (free(x, t.y, z, t.it)) spots.push([x, t.y, z, t.dry ? '#c2a052' : t.it.b.color]);
      }
    }
  }
  if (!spots.length) return null;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsLib.fog,
      uTime: sketch.uTime,
      uVol: sketch.uVol,
      uVolMin: sketch.uVolMin,
      uVolInv: sketch.uVolInv,
      uLit: { value: new THREE.Color(1, 1, 1) },
      uMe: { value: new THREE.Vector3(0, -99, 0) },
    },
    fog: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aK; attribute vec4 aSpot; attribute vec4 aTint;
      uniform float uTime; uniform vec3 uMe;
      varying float vK; varying vec4 vT; varying vec3 vW;
      #include <fog_pars_vertex>
      void main() {
        float c = cos( aSpot.w ), s = sin( aSpot.w );
        vec3 p = position;
        p.xz = mat2( c, -s, s, c ) * p.xz;
        float dist = distance( cameraPosition, aSpot.xyz );
        // uzakta küçülerek kaybolur (birden belirmez)
        float sc = aTint.w * ( 1.0 - smoothstep( 26.0, 40.0, dist ) );
        p *= sc;
        float g = sin( uTime * 1.7 + aSpot.x * 0.6 + aSpot.z * 0.45 ) * 0.5 + sin( uTime * 3.1 + aSpot.x * 1.9 ) * 0.2;
        p.x += g * 0.07 * aK * aK * sc;
        vec2 away = aSpot.xz - uMe.xz;
        float d = length( away );
        float push = ( 1.0 - smoothstep( 0.2, 0.95, d ) ) * step( abs( aSpot.y - uMe.y ), 0.6 );
        p.xz += ( away / max( d, 0.05 ) ) * push * 0.22 * aK;
        p.y *= 1.0 - push * 0.6;
        vec4 w = vec4( aSpot.xyz + p, 1.0 );
        vK = aK; vT = aTint; vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = sc < 0.02 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform highp sampler3D uVol; uniform vec3 uVolMin; uniform vec3 uVolInv; uniform vec3 uLit;
      varying float vK; varying vec4 vT; varying vec3 vW;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 vol = texture( uVol, ( vW + vec3( 0.0, 0.4, 0.0 ) - uVolMin ) * uVolInv );
        vec3 c = vT.rgb * mix( 0.62, 1.28, vK );
        c *= uLit * mix( 0.5, 1.0, vol.a );
        c += vT.rgb * vol.rgb;
        gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.fogColor = { value: new THREE.Color() };
  mat.uniforms.fogNear = { value: 1 };
  mat.uniforms.fogFar = { value: 100 };
  const src = tuftGeometry();
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', src.attributes.position);
  geo.setAttribute('aK', src.attributes.aK);
  const spot = new Float32Array(spots.length * 4);
  const tint = new Float32Array(spots.length * 4);
  const c = new THREE.Color();
  const flower = ['#fff3c9', '#ffd76b', '#ffb3c7', '#f4f7ff'];
  spots.forEach(([x, y, z, color], i) => {
    spot.set([x, y, z, rnd() * 6.28], i * 4);
    const s = spec(color);
    c.set(s.color ?? color);
    const v = 0.9 + rnd() * 0.28;
    c.multiplyScalar(v);
    if (rnd() < 0.04) c.set(flower[Math.floor(rnd() * flower.length)]);
    tint.set([c.r, c.g, c.b, 0.75 + rnd() * 0.85], i * 4);
  });
  geo.setAttribute('aSpot', new THREE.InstancedBufferAttribute(spot, 4));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4));
  geo.instanceCount = spots.length;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.ownMaterial = true;
  group.add(mesh);
  return {
    mesh,
    count: spots.length,
    setLit: (col) => mat.uniforms.uLit.value.copy(col),
    follow: (p) => mat.uniforms.uMe.value.copy(p),
  };
}
