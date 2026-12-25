import * as THREE from 'three';

// ======================================================================
// Işık hacmi: haritanın kaba (yarım metrelik) 3B ışık haritası.
//   A   = ortam ışığı: köşelerde, saçak altlarında, bina ve tünel içinde azalır
//   RGB = lamba, neon ve ekranların çevresine yaydığı renkli ışık
// Harita yüklenirken bir kez hesaplanır; shader yüzey noktasında tek bir doku okuması yapar.
// Karakterler ve eldeki silah da aynı hacimden aydınlanır (tünele giren kararır, neona yaklaşan boyanır).
// ======================================================================

const MAX_CELLS = 1_500_000;

export function buildLightVolume(map, lights) {
  const b = map.bounds;
  const pad = 4;
  let top = 6;
  let low = -1;
  for (const s of map.boxes) {
    const w = s.max[0] - s.min[0];
    if (w > 100) continue;
    if (Math.abs(s.min[0]) > b.x + 3 || Math.abs(s.min[2]) > b.z + 3) continue;
    top = Math.max(top, s.max[1]);
    low = Math.min(low, s.min[1]);
  }
  top = Math.min(top + 2, 34);
  const min = new THREE.Vector3(-b.x - pad, low - 0.5, -b.z - pad);
  const size = new THREE.Vector3((b.x + pad) * 2, top - min.y, (b.z + pad) * 2);
  let cell = 0.5;
  while ((size.x / cell) * (size.y / cell) * (size.z / cell) > MAX_CELLS) cell *= 1.1;
  const nx = Math.ceil(size.x / cell);
  const ny = Math.ceil(size.y / cell);
  const nz = Math.ceil(size.z / cell);
  size.set(nx * cell, ny * cell, nz * cell);
  const N = nx * ny * nz;
  const at = (x, y, z) => x + nx * (y + ny * z);

  // 1) Doluluk: her kutu, hücreleri kapladığı oranda doldurur
  let occ = new Float32Array(N);
  for (const s of map.boxes) {
    if (s.glass) continue;
    if (!s.solid && Math.min(s.max[0] - s.min[0], s.max[1] - s.min[1], s.max[2] - s.min[2]) < 0.12) continue;
    const x0 = Math.max(0, (s.min[0] - min.x) / cell);
    const x1 = Math.min(nx, (s.max[0] - min.x) / cell);
    const y0 = Math.max(0, (s.min[1] - min.y) / cell);
    const y1 = Math.min(ny, (s.max[1] - min.y) / cell);
    const z0 = Math.max(0, (s.min[2] - min.z) / cell);
    const z1 = Math.min(nz, (s.max[2] - min.z) / cell);
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) continue;
    for (let z = Math.floor(z0); z < z1; z++) {
      const cz = Math.min(z1, z + 1) - Math.max(z0, z);
      for (let y = Math.floor(y0); y < y1; y++) {
        const cy = (Math.min(y1, y + 1) - Math.max(y0, y)) * cz;
        let i = at(Math.floor(x0), y, z);
        for (let x = Math.floor(x0); x < x1; x++, i++) {
          const v = occ[i] + (Math.min(x1, x + 1) - Math.max(x0, x)) * cy;
          occ[i] = v > 1 ? 1 : v;
        }
      }
    }
  }

  // 2) Gökyüzü görünürlüğü: yukarıdan aşağı inen ışık; sonra yanlara yayılır (kapıdan içeri süzülür)
  let sky = new Float32Array(N);
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    let t = 1;
    for (let y = ny - 1; y >= 0; y--) {
      const i = at(x, y, z);
      sky[i] = t;
      const o = occ[i];
      if (o > 0) t *= Math.max(0, 1 - o * 1.7);
      if (t < 0.02) t = 0;
    }
  }
  // kapalı haritada (oda) tavan yok sayılır
  let tmp = new Float32Array(N);
  const spread = (src, dst, stride, n, cnt1, st1, cnt2, st2, solid) => {
    // 3'lü yayılma; dolu hücreler ışık geçirmez
    for (let a = 0; a < cnt1; a++) for (let c = 0; c < cnt2; c++) {
      let i = a * st1 + c * st2;
      let prev = src[i];
      for (let k = 0; k < n; k++, i += stride) {
        const cur = src[i];
        const next = k < n - 1 ? src[i + stride] : cur;
        dst[i] = solid && occ[i] > 0.8 ? (prev + next) * 0.5 * 0.7 : cur * 0.4 + (prev + next) * 0.3;
        prev = cur;
      }
    }
  };
  for (let pass = 0; pass < 5; pass++) {
    spread(sky, tmp, 1, nx, ny, nx, nz, nx * ny, true);
    spread(tmp, sky, nx * ny, nz, nx, 1, ny, nx, true);
  }

  // 3) Köşe karartması: doluluğun yumuşatılmış hali
  const box = (src, dst, stride, n, cnt1, st1, cnt2, st2, r) => {
    const w = 1 / (2 * r + 1);
    for (let a = 0; a < cnt1; a++) for (let c = 0; c < cnt2; c++) {
      const s = a * st1 + c * st2;
      let sum = src[s] * (r + 1);
      for (let k = 1; k <= r; k++) sum += src[s + Math.min(k, n - 1) * stride];
      for (let k = 0; k < n; k++) {
        dst[s + k * stride] = sum * w;
        sum += src[s + Math.min(k + r + 1, n - 1) * stride] - src[s + Math.max(k - r, 0) * stride];
      }
    }
  };
  let ao = occ.slice();
  for (const r of [1, 1]) {
    box(ao, tmp, 1, nx, ny, nx, nz, nx * ny, r);
    box(tmp, ao, nx, ny, nx, 1, nz, nx * ny, r);
    box(ao, tmp, nx * ny, nz, nx, 1, ny, nx, r);
    [ao, tmp] = [tmp, ao];
  }

  // 4) Lambalar: yarıçap içinde kare azalan ışık; duvar arkasına kabaca geçmez
  const rgb = new Float32Array(N * 3);
  const col = new THREE.Color();
  for (const L of lights) {
    col.set(L.color);
    const m = Math.max(col.r, col.g, col.b, 0.01);
    const cr = (col.r / m) * L.power;
    const cg = (col.g / m) * L.power;
    const cb = (col.b / m) * L.power;
    const R = L.r / cell;
    const lx = (L.p[0] - min.x) / cell;
    const ly = (L.p[1] - min.y) / cell;
    const lz = (L.p[2] - min.z) / cell;
    for (let z = Math.max(0, Math.floor(lz - R)); z < Math.min(nz, lz + R); z++) {
      for (let y = Math.max(0, Math.floor(ly - R)); y < Math.min(ny, ly + R); y++) {
        for (let x = Math.max(0, Math.floor(lx - R)); x < Math.min(nx, lx + R); x++) {
          const dx = x + 0.5 - lx;
          const dy = y + 0.5 - ly;
          const dz = z + 0.5 - lz;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d >= R) continue;
          let k = 1 - d / R;
          k *= k;
          // kaba görünürlük: ışınla arada dolu hücre var mı
          const n = Math.floor(d / 1.4);
          for (let s = 1; s < n && k > 0.01; s++) {
            const t = s / n;
            const j = at(Math.floor(lx + dx * t), Math.floor(ly + dy * t), Math.floor(lz + dz * t));
            if (occ[j] > 0.55) k *= 0.25;
          }
          if (k < 0.01) continue;
          const i = at(x, y, z) * 3;
          rgb[i] += cr * k;
          rgb[i + 1] += cg * k;
          rgb[i + 2] += cb * k;
        }
      }
    }
  }

  const data = new Uint8Array(N * 4);
  const indoor = !!map.indoor;
  for (let i = 0; i < N; i++) {
    // Düz zeminde yarım hacim zaten doludur: karartma bunun üstünden başlar
    const o = Math.max(0, ao[i] - 0.24) / 0.5;
    const corner = 1 - Math.min(1, o) * 0.75;
    const s = indoor ? 1 : 0.4 + 0.6 * Math.min(1, sky[i] * 1.15);
    data[i * 4] = Math.min(255, rgb[i * 3] * 200);
    data[i * 4 + 1] = Math.min(255, rgb[i * 3 + 1] * 200);
    data[i * 4 + 2] = Math.min(255, rgb[i * 3 + 2] * 200);
    data[i * 4 + 3] = Math.round(255 * corner * s);
  }
  const texture = new THREE.Data3DTexture(data, nx, ny, nz);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.ClampToEdgeWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return {
    texture,
    min,
    size,
    /** Bir noktanın ışığı (CPU tarafı): [r, g, b, a] 0..1 — eldeki silah için */
    sample(x, y, z, out) {
      const ix = Math.max(0, Math.min(nx - 1, Math.floor((x - min.x) / cell)));
      const iy = Math.max(0, Math.min(ny - 1, Math.floor((y - min.y) / cell)));
      const iz = Math.max(0, Math.min(nz - 1, Math.floor((z - min.z) / cell)));
      const i = at(ix, iy, iz) * 4;
      out.x = data[i] / 255;
      out.y = data[i + 1] / 255;
      out.z = data[i + 2] / 255;
      out.w = data[i + 3] / 255;
      return out;
    },
    dispose: () => texture.dispose(),
  };
}
