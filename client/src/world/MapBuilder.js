import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildModel, mapMaterial, sketch, setLightVolume } from '../fx/Toon.js';
import { TEX, TEX_SCALE, ensureLayers } from '../fx/Textures.js';
import { createMotion } from './Motion.js';
import { special, redrawnGlass } from './Shapes.js';
import { materialTable, moodOf } from './materials.js';
import { buildLightVolume } from './LightVolume.js';
import { addGrass } from './Foliage.js';
import { createTrain } from './Train.js';
import { createGadgets } from './Gadgets.js';
import { addScenery } from './Scenery.js';

// ======================================================================
// Harita verisinden (kutu listesi) görsel ve fizik dünyası oluşturur.
//
//  - Fizik: her katı kutu bir Rapier kutusudur (değişmez).
//  - Görünüm: kutunun renk adına göre doku ve biçim seçilir (bkz. materials.js). Görünmeyen yüzler atılır,
//    aynı renkte birleşen kutuların arasına çizgi çekilmez (duvar tek parça görünür).
//  - Harita 24 m'lik parçalara bölünür: ekranda olmayan parça hiç çizilmez, yakındaki önce çizilir.
//  - Yerdeki ince süsler (yol, çizgi, leke) çıkartma olarak, kenarları elle boyanmış gibi çizilir.
// ======================================================================

const CHUNK = 24;
const CEILING = { name: 'ceiling', tex: 'concrete', color: '#8a8d9c' }; // tünel tavanı
const SEAM = 60; // birleşen kenar: uzaklığa eklenir, çizgi çizilmez

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** Konumdan sabit rastgele sayı 0..1 */
const hash = (x, y, z) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/** Büyüyen köşe tamponu */
class Sink {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.uvl = [];
    this.edge = [];
    this.idx = [];
  }
  get n() {
    return this.pos.length / 3;
  }
  vert(x, y, z, nx, ny, nz, c, u, v, layer, kind, e0, e1, e2, e3) {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(c.r, c.g, c.b);
    this.uvl.push(u, v, layer, kind);
    this.edge.push(e0, e1, e2, e3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aUvl', new THREE.Float32BufferAttribute(this.uvl, 4));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(this.edge, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    // Ham diziler bırakılır: Builder maç boyunca yaşar (surfaceAt), büyük haritada yüzlerce MB tutuyordu
    this.pos = this.nor = this.col = this.uvl = this.edge = this.idx = [];
    return g;
  }
}

// Yüz eksenleri: normal ekseni a için (u, v) dünya eksenleri. v duvarlarda yukarıdır.
const UV_AXES = [[2, 1], [0, 2], [0, 1]];
const _c = new THREE.Color();
const _hsl = {};

class Builder {
  constructor(map) {
    this.map = map;
    this.spec = materialTable(map);
    this.grid = new Map();
    this.items = [];
    this.chunks = new Map();
    this.decals = [];
    this.lights = [];
    this.extraTex = new Set();
    this.made = new Set(); // yerini elle kurulmuş biçimin aldığı kutular (düz yüzü kalmadı)
    this.grass = [];
    map.boxes.forEach((b, i) => {
      let spec = this.spec(b.color);
      // Doğuş alanının yerdeki takım şeridi: düz boya yerine solgun, dokuma bir kilim
      if (!b.solid && b.max[1] - b.min[1] < 0.06 && b.min[1] < 0.5 && (spec.name === 'red' || spec.name === 'blue') && (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]) > 20) {
        spec = { ...spec, tex: 'carpet', color: spec.name === 'red' ? '#a8584f' : '#54769f' };
      }
      const w = b.max[0] - b.min[0];
      const h = b.max[1] - b.min[1];
      const d = b.max[2] - b.min[2];
      const cabin = b.glass && carCabin(spec); // araba camı: saydam kutu değil, çizilmiş kabin
      // Dev odanın oyuncak kalesi: uzun duvarlar oyuncak tuğladan örülmüş
      if (map.id === 'giant' && /^(red|blue|yellow|green)$/.test(spec.name) && h > 2 && Math.max(w, d) > 4 && Math.min(w, d) < 1) spec = { ...spec, tex: 'brick', scale: 9, shape: undefined };
      const it = { b, i, spec, w, h, d, huge: w > 100 || d > 100 };
      it.glass = b.glass && !cabin;
      it.decal = !b.solid && !b.glass && h < 0.07 && w > 0.1 && d > 0.1 && !spec.emit && w < 100;
      it.boxy = !b.glass && !it.decal && (!spec.shape || spec.shape === 'box');
      this.items.push(it);
      if (it.glass) return;
      // Uzamsal ızgara: komşu aramaları hızlı olsun (dev zemin ayrı listede)
      if (it.huge) {
        (this.big ??= []).push(it);
        return;
      }
      for (let x = Math.floor(b.min[0] / 4); x <= Math.floor(b.max[0] / 4); x++) {
        for (let z = Math.floor(b.min[2] / 4); z <= Math.floor(b.max[2] / 4); z++) {
          const k = x * 4096 + z;
          let l = this.grid.get(k);
          if (!l) this.grid.set(k, (l = []));
          l.push(it);
        }
      }
    });
  }

  /** Arabanın üstünde duran kutu: kabin (camlı) olarak çizilir */
  findCabins() {
    for (const it of this.items) {
      if (it.spec.shape !== 'car') continue;
      const { min, max } = it.b;
      for (const o of this.near((min[0] + max[0]) / 2, (min[2] + max[2]) / 2)) {
        const q = o.b;
        if (o !== it && !o.glass && o.h > 0.35 && o.h < 0.9 && Math.abs(q.min[1] - max[1]) < 0.02 && q.min[0] >= min[0] - 0.01 && q.max[0] <= max[0] + 0.01 && q.min[2] >= min[2] - 0.01 && q.max[2] <= max[2] + 0.01 && Math.min(o.w, o.d) > 1.4) {
          o.cabin = `#${this.color(it).getHexString()}`;
          o.boxy = false;
        }
      }
    }
  }

  near(x, z) {
    return this.grid.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)) ?? [];
  }

  chunk(it) {
    const x = Math.floor((it.b.min[0] + it.b.max[0]) / 2 / CHUNK);
    const z = Math.floor((it.b.min[2] + it.b.max[2]) / 2 / CHUNK);
    const k = it.huge ? 'huge' : `${x},${z}`;
    let s = this.chunks.get(k);
    if (!s) this.chunks.set(k, (s = new Sink()));
    return s;
  }

  /** Yüz tamamen başka bir kutunun içinde / arkasında mı (görünmez) */
  hidden(it, a, dir, plane) {
    const { b } = it;
    const [u, v] = UV_AXES[a];
    const eps = 0.0015;
    const seen = new Set();
    const pts = it.huge ? [] : [[b.min[0] + 0.01, b.min[2] + 0.01]];
    const lists = pts.map(([x, z]) => this.near(x, z));
    if (this.big) lists.push(this.big);
    for (const l of lists) for (const o of l) {
      if (o === it || seen.has(o) || !o.boxy) continue;
      seen.add(o);
      const q = o.b;
      if (q.min[u] > b.min[u] + eps || q.max[u] < b.max[u] - eps || q.min[v] > b.min[v] + eps || q.max[v] < b.max[v] - eps) continue;
      const face = dir > 0 ? q.max[a] : q.min[a];
      if (dir > 0 ? q.max[a] > plane + 0.004 && q.min[a] <= plane + 0.002 : q.min[a] < plane - 0.004 && q.max[a] >= plane - 0.002) return true;
      // aynı düzlemde, aynı yöne bakan daha büyük yüz: küçüğü at
      if (Math.abs(face - plane) < 2e-4) {
        const mine = (b.max[u] - b.min[u]) * (b.max[v] - b.min[v]);
        const other = (q.max[u] - q.min[u]) * (q.max[v] - q.min[v]);
        if (other > mine + 1e-6 || (Math.abs(other - mine) <= 1e-6 && o.i < it.i)) return true;
      }
    }
    return false;
  }

  /** Yüzün bir kenarı aynı renkte, aynı hizada başka bir kutuyla birleşiyor mu */
  seam(it, a, dir, plane, t, sign) {
    const { b } = it;
    const [u, v] = UV_AXES[a];
    const w = t === u ? v : u;
    const p = [0, 0, 0];
    p[a] = plane - dir * 0.012;
    p[t] = (sign > 0 ? b.max[t] : b.min[t]) + sign * 0.012;
    for (const k of [0.2, 0.5, 0.8]) {
      p[w] = b.min[w] + (b.max[w] - b.min[w]) * k;
      let ok = false;
      for (const o of this.near(p[0], p[2])) {
        if (o === it || !o.boxy || o.b.color !== b.color) continue;
        const q = o.b;
        if (p[0] < q.min[0] || p[0] > q.max[0] || p[1] < q.min[1] || p[1] > q.max[1] || p[2] < q.min[2] || p[2] > q.max[2]) continue;
        if (Math.abs((dir > 0 ? q.max[a] : q.min[a]) - plane) < 0.004) {
          ok = true;
          break;
        }
      }
      if (!ok) return false;
    }
    return true;
  }

  color(it) {
    const { spec, b } = it;
    _c.set(spec.color ?? b.color);
    // Tek tek duran eşyalar birbirinin kopyası olmasın: renk ve parlaklık çok az oynar
    if (spec.fit || spec.shape) {
      _c.getHSL(_hsl);
      const r = hash(b.min[0], b.min[1], b.min[2]);
      const q = hash(b.min[2], b.min[0], b.min[1]);
      _c.setHSL((_hsl.h + (r - 0.5) * 0.022 + 1) % 1, Math.min(1, _hsl.s * (0.94 + q * 0.12)), Math.min(0.96, _hsl.l * (0.94 + r * 0.12)));
    }
    return _c;
  }

  face(sink, it, a, dir, only = null) {
    const { b, spec } = it;
    const plane = dir > 0 ? b.max[a] : b.min[a];
    const [u, v] = UV_AXES[a];
    const su = b.max[u] - b.min[u];
    const sv = b.max[v] - b.min[v];
    const layer = TEX[spec.tex] ?? TEX.plain;
    const scale = spec.scale ?? TEX_SCALE[layer];
    const c = this.color(it);
    const kind = (spec.emit ? 2 : 0) + Math.min(0.97, 0.2 + Math.min(su, sv) * 0.7);
    const e = [0, 0, 0, 0]; // -u, +u, -v, +v kenarı: 0 çizgi var, SEAM yok
    if (!it.huge && !only?.noSeam) {
      e[0] = this.seam(it, a, dir, plane, u, -1) ? SEAM : 0;
      e[1] = this.seam(it, a, dir, plane, u, 1) ? SEAM : 0;
      e[2] = this.seam(it, a, dir, plane, v, -1) ? SEAM : 0;
      e[3] = this.seam(it, a, dir, plane, v, 1) ? SEAM : 0;
    }
    if (it.huge && !it.decal) e.fill(SEAM); // uzun patikanın kenarı ise dağınık biter
    // Ahşap damarı uzun kenar boyunca gitsin
    const swap = (spec.tex === 'wood' && sv > su * 1.2) || (spec.tex === 'planks' && (a === 1 ? sv > su : sv > su * 2.2)) || (spec.vertical && a !== 1);
    let U;
    let V;
    if (spec.fit) {
      const nu = Math.max(1, Math.round(su / Math.max(sv, 0.01) / 1.3));
      const nv = Math.max(1, Math.round(sv / Math.max(su, 0.01) / 1.3));
      U = (k) => k * nu;
      V = (k) => k * nv;
    } else {
      // küçük, tek başına duran parçada doku rastgele kaydırılır (hepsi aynı görünmesin)
      const off = it.huge || su > 3 || sv > 3 ? 0 : hash(b.min[0], b.min[1], b.min[2]);
      U = (k) => (b.min[u] + su * k) / scale + off;
      V = (k) => (b.min[v] + sv * k) / scale + off;
    }
    const n = [0, 0, 0];
    n[a] = dir;
    const base = sink.n;
    for (const [ku, kv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = [0, 0, 0];
      p[a] = plane;
      p[u] = b.min[u] + su * ku;
      p[v] = b.min[v] + sv * kv;
      const tu = swap ? V(kv) : U(ku);
      const tv = swap ? U(ku) : V(kv);
      sink.vert(p[0], p[1], p[2], n[0], n[1], n[2], c, tu, tv, layer, kind, su * ku + e[0], su * (1 - ku) + e[1], sv * kv + e[2], sv * (1 - kv) + e[3]);
    }
    // (u, v, n) el yönü: x ekseni için z×y = -x, y için x×z = -y, z için x×y = +z
    const right = a === 2 ? dir > 0 : dir < 0;
    if (right) sink.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else sink.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  /** Hazır geometriyi (merkezde) ekle; doku üçgen başına en uygun eksenden boyanır */
  soft(sink, it, geo, kindBase = 1, center = null) {
    const { b, spec } = it;
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const layer = TEX[spec.tex] ?? TEX.plain;
    if (spec.tex) this.extraTex.add(spec.tex);
    const scale = spec.scale ?? TEX_SCALE[layer];
    const c = this.color(it);
    const cx = center?.[0] ?? (b.min[0] + b.max[0]) / 2;
    const cy = center?.[1] ?? (b.min[1] + b.max[1]) / 2;
    const cz = center?.[2] ?? (b.min[2] + b.max[2]) / 2;
    const base = sink.n;
    const kind = (spec.emit ? 2 : kindBase) + 0.5;
    const off = hash(cx, cy, cz) * 3;
    const sx = it.w;
    const sy = it.h;
    const sz = it.d;
    const shade = spec.tex === 'leaves' ? [0.72, 1.32] : null; // taç: dipte koyu, tepede güneşli yaprak
    const cc = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) {
      const ax = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2));
      const ay = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2));
      const az = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
      for (let k = i; k < i + 3; k++) {
        const x = p.getX(k);
        const y = p.getY(k);
        const z = p.getZ(k);
        let tu;
        let tv;
        if (spec.fit) {
          if (ay >= ax && ay >= az) [tu, tv] = [x / sx + 0.5, z / sz + 0.5];
          else if (ax > az) [tu, tv] = [z / sz + 0.5, y / sy + 0.5];
          else [tu, tv] = [x / sx + 0.5, y / sy + 0.5];
        } else {
          if (ay >= ax && ay >= az) [tu, tv] = [x, z];
          else if (ax > az) [tu, tv] = [z, y];
          else [tu, tv] = [x, y];
          tu = tu / scale + off;
          tv = tv / scale + off;
          if (spec.tex === 'wood' && sy > Math.max(sx, sz)) [tu, tv] = [tv, tu];
        }
        let col = c;
        if (shade) {
          const h = Math.min(1, Math.max(0, y / sy + 0.5));
          const v = shade[0] + (shade[1] - shade[0]) * h;
          col = cc.setRGB(c.r * v * (0.96 + h * 0.1), c.g * v, c.b * v * (1.06 - h * 0.18));
        }
        sink.vert(cx + x, cy + y, cz + z, n.getX(k), n.getY(k), n.getZ(k), col, tu, tv, layer, kind, SEAM, SEAM, SEAM, SEAM);
        sink.idx.push(base + k);
      }
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }

  cylinder(sink, it) {
    if (it.spec.name === 'tire' && it.h > 1.35 * Math.max(it.w, it.d)) {
      // Tır dorsesi: altta yuvarlak teker, üstünde aks kutusu
      const { min, max } = it.b;
      const D = Math.max(it.w, it.d) * 1.22;
      const g = (D - Math.max(it.w, it.d)) / 2;
      const wide = it.w > it.d;
      this.cylinder(sink, { ...it, h: D, w: it.w + (wide ? g * 2 : 0), d: it.d + (wide ? 0 : g * 2), b: { ...it.b, min: [min[0] - (wide ? g : 0), min[1], min[2] - (wide ? 0 : g)], max: [max[0] + (wide ? g : 0), min[1] + D, max[2] + (wide ? 0 : g)] } });
      const y = min[1] + D * 0.62;
      const box = { ...it, spec: { name: 'axle', tex: 'metal', color: '#6b6577' }, h: max[1] - y, w: it.w * 0.7, d: it.d * 0.7, b: { ...it.b, min: [min[0] + it.w * 0.15, y, min[2] + it.d * 0.15], max: [max[0] - it.w * 0.15, max[1], max[2] - it.d * 0.15] } };
      this.round(sink, box);
      return;
    }
    if (it.spec.name === 'tire' && it.h < 0.45 && Math.min(it.w, it.d) > 1.5) {
      // hurda arabanın altındaki lastik şeridi: dört patlak tekerlek
      const { L, W, at } = this.frame(it);
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        const [px, , pz] = at([x * (L / 2 - 0.72), 0, z * (W / 2 - 0.16)]);
        const r = 0.36;
        const along = it.w > it.d;
        this.cylinder(sink, { ...it, w: along ? r * 2 : 0.3, d: along ? 0.3 : r * 2, h: r * 2, b: { ...it.b, min: [px - (along ? r : 0.15), 0, pz - (along ? 0.15 : r)], max: [px + (along ? r : 0.15), r * 2, pz + (along ? 0.15 : r)] } });
      }
      return;
    }
    const dims = [it.w, it.h, it.d];
    // Eksen: kesiti kareye en yakın olan yön (direk, tomruk, tekerlek hepsi doğru yatar)
    const sq = (p, q) => Math.min(p, q) / Math.max(p, q);
    const round = [sq(it.h, it.d), sq(it.w, it.d) + 0.02, sq(it.w, it.h)];
    const axis = round.indexOf(Math.max(...round));
    const len = dims[axis];
    const [ra, rb] = axis === 1 ? [it.w / 2, it.d / 2] : axis === 0 ? [it.h / 2, it.d / 2] : [it.w / 2, it.h / 2];
    const seg = Math.max(ra, rb) < 0.12 ? 7 : Math.max(ra, rb) < 0.5 ? 12 : 20;
    const bev = Math.min(0.05, Math.min(ra, rb) * 0.18, len * 0.2);
    const r = 1;
    const br = 1 - bev / Math.min(ra, rb);
    // yuvarlatılmış ağızlı silindir
    const pts = [[0, -len / 2], [br, -len / 2], [r, -len / 2 + bev], [r, len / 2 - bev], [br, len / 2], [0, len / 2]].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(pts, seg);
    if (axis === 0) g.rotateZ(Math.PI / 2).scale(1, ra, rb);
    else if (axis === 2) g.rotateX(Math.PI / 2).scale(ra, rb, 1);
    else g.scale(ra, 1, rb);
    g.computeVertexNormals();
    this.soft(sink, it, g);
    if (axis !== 1 && len < 0.4 && ra > 0.24 && ra < 0.52 && this.color(it).getHSL(_hsl).l < 0.35) {
      // jant
      const hub = new THREE.CylinderGeometry(0.56, 0.56, len + 0.024, 10);
      if (axis === 0) hub.rotateZ(Math.PI / 2).scale(1, ra, rb);
      else hub.rotateX(Math.PI / 2).scale(ra, rb, 1);
      this.soft(sink, { ...it, spec: { tex: 'metal', color: '#c9c4d1' } }, hub);
    }
  }

  round(sink, it) {
    const m = Math.min(it.w, it.h, it.d);
    const r = Math.min(m * 0.42, it.spec.tex === 'leaves' ? 0.4 : m > 1.2 ? 0.28 : 0.16);
    const g = new RoundedBoxGeometry(it.w, it.h, it.d, m < 0.25 ? 1 : 3, r);
    this.soft(sink, it, g);
  }

  /** Kaya: kutuya sığan, kırık yüzlü çok yüzlü */
  rock(sink, it) {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    const { b } = it;
    const seed = hash(b.min[0], b.min[2], b.min[1]) * 40;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      let y = p.getY(i);
      let z = p.getZ(i);
      // köşelere doğru şişen (kutuyu dolduran) biçim
      const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
      const k = 0.62 + 0.38 / m;
      const f = 1 + 0.12 * Math.sin(x * 3.1 + seed) * Math.sin(z * 3.7 + seed * 2) + 0.05 * Math.sin(y * 7 + seed);
      x = x * k * f;
      y = y * k * f;
      z = z * k * f;
      const q = (v) => Math.round(v * 3.2) / 3.2;
      p.setXYZ(i, (q(x) * 0.7 + x * 0.3) * it.w * 0.53, Math.max(-it.h / 2, y * it.h * 0.53), (q(z) * 0.7 + z * 0.3) * it.d * 0.53);
    }
    g.computeVertexNormals(); // düz yüzler: ico köşeleri ayrı
    this.soft(sink, it, g, 0);
  }

  /** Yaprak kümesi: kutunun içini dolduran, üst üste binen yumuşak toplar (çizgi film ağacı) */
  blob(sink, it) {
    const { w, h, d, b } = it;
    const min = Math.min(w, h, d);
    const cx = (b.min[0] + b.max[0]) / 2;
    const cy = (b.min[1] + b.max[1]) / 2;
    const cz = (b.min[2] + b.max[2]) / 2;
    const rnd = seeded(1 + Math.floor(hash(cx, cy, cz) * 1e6));
    if (it.spec.tex !== 'leaves') {
      // dolgun tek parça (oyuncak ördek vb.)
      const g = new THREE.SphereGeometry(1, 18, 12);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const k = 0.78 + 0.22 / Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
        p.setXYZ(i, (x * k * w) / 2, (y * k * h) / 2, (z * k * d) / 2);
      }
      g.computeVertexNormals();
      this.soft(sink, it, g);
      return;
    }
    const flat = h < 0.35 && Math.max(w, d) > 1.2; // palmiye yaprağı gibi ince levhalar
    const step = flat ? 0.8 : Math.max(0.6, min * 0.7);
    const nx = Math.max(1, Math.min(6, Math.round(w / step)));
    const ny = flat ? 1 : Math.max(1, Math.min(5, Math.round(h / step)));
    const nz = Math.max(1, Math.min(6, Math.round(d / step)));
    const detail = Math.max(w / nx, d / nz) > 0.75 ? 2 : 1;
    for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
      // tamamen içeride kalan top görünmez
      if (nx > 2 && ny > 2 && nz > 2 && x > 0 && x < nx - 1 && y > 0 && y < ny - 1 && z > 0 && z < nz - 1) continue;
      const rx = (w / nx) * 0.72;
      const ry = flat ? h * 1.1 : (h / ny) * 0.74;
      const rz = (d / nz) * 0.72;
      const k = 0.9 + rnd() * 0.22;
      const px = -w / 2 + ((x + 0.5) * w) / nx + (rnd() - 0.5) * rx * 0.3;
      const py = -h / 2 + ((y + 0.5) * h) / ny + (rnd() - 0.5) * ry * 0.25;
      const pz = -d / 2 + ((z + 0.5) * d) / nz + (rnd() - 0.5) * rz * 0.3;
      const g = new THREE.IcosahedronGeometry(1, detail);
      const p = g.attributes.position;
      const n = g.attributes.normal;
      const s = rnd() * 9;
      for (let i = 0; i < p.count; i++) {
        const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i);
        const f = k * (1 + 0.07 * Math.sin(ax * 5 + s) * Math.sin(ay * 5 + s * 2) + 0.05 * Math.sin(az * 7 + s));
        const qx = px + ax * rx * f, qy = py + ay * ry * f, qz = pz + az * rz * f;
        p.setXYZ(i, qx, qy, qz);
        // Gölgelendirme bütün taca göre: tek tek toplar değil, bir ağaç gibi ışık alır
        const gx = ax * 0.55 + (qx / (w / 2)) * 0.6, gy = ay * 0.55 + (qy / (h / 2)) * 0.6 + 0.12, gz = az * 0.55 + (qz / (d / 2)) * 0.6;
        const l = Math.hypot(gx, gy, gz) || 1;
        n.setXYZ(i, gx / l, gy / l, gz / l);
      }
      this.soft(sink, it, g);
    }
  }

  /**
   * Boyalı dörtgen: p = [sol alt, sağ alt, sağ üst, sol üst] (dışarıdan bakınca). Kenarları mürekkeple çizilir.
   * o: tex, ink (kenar çizgisi), emit
   */
  quad(sink, p, color, { tex = 'plain', ink = true, emit = false } = {}) {
    const [A, B, C, D] = p.map((q) => new THREE.Vector3(...q));
    const n = B.clone().sub(A).cross(D.clone().sub(A)).normalize();
    const su = (A.distanceTo(B) + D.distanceTo(C)) / 2;
    const sv = (A.distanceTo(D) + B.distanceTo(C)) / 2;
    const layer = TEX[tex];
    const scale = TEX_SCALE[layer];
    const fit = tex === 'shopwindow';
    const c = new THREE.Color(color);
    const kind = (emit ? 2 : 0) + Math.min(0.97, 0.2 + Math.min(su, sv) * 0.7);
    const base = sink.n;
    const e = ink ? 0 : SEAM;
    [[A, 0, 0], [B, 1, 0], [C, 1, 1], [D, 0, 1]].forEach(([q, u, v]) => {
      sink.vert(q.x, q.y, q.z, n.x, n.y, n.z, c, fit ? u : (u * su) / scale + 0.13, fit ? v : (v * sv) / scale + 0.29, layer, kind, su * u + e, su * (1 - u) + e, sv * v + e, sv * (1 - v) + e);
    });
    sink.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Parça yerleştirici: uzunluk ekseni x olan yerel çerçeveden (x: burun, y: yukarı, z: yan) dünyaya */
  frame(it) {
    const cx = (it.b.min[0] + it.b.max[0]) / 2;
    const cy = it.b.min[1];
    const cz = (it.b.min[2] + it.b.max[2]) / 2;
    const turn = it.d > it.w;
    return { cx, cy, cz, turn, L: Math.max(it.w, it.d), W: Math.min(it.w, it.d), at: ([x, y, z]) => (turn ? [cx - z, cy + y, cz + x] : [cx + x, cy + y, cz + z]) };
  }

  /** Araba gövdesi: yuvarlak hatlar, kaput ve kapı çizgileri, çamurluk, tampon, ızgara, farlar */
  car(sink, it) {
    const { spec } = it;
    const { L, W, at, turn, cx, cy, cz } = this.frame(it);
    const H = it.h;
    const paint = `#${this.color(it).getHexString()}`;
    const shade = (k, to = '#2b2036') => `#${new THREE.Color(paint).lerp(new THREE.Color(to), k).getHexString()}`;
    const g = new RoundedBoxGeometry(L, H, W, 4, Math.min(0.2, H * 0.3));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (L / 2);
      const y = p.getY(i) / H + 0.5;
      const end = Math.max(0, Math.abs(x) - 0.55) / 0.45;
      // burun ve bagaj hafif alçalır, üst kenarlar içeri yatar
      p.setY(i, p.getY(i) - y * end * end * 0.13);
      p.setZ(i, p.getZ(i) * (1 - 0.07 * y * y - 0.05 * end * end));
    }
    if (turn) g.rotateY(-Math.PI / 2);
    g.computeVertexNormals();
    this.soft(sink, it, g, 1, [cx, cy + H / 2, cz]);
    const Q = (pts, col, o) => this.quad(sink, pts.map(at), col, o);
    const axle = L / 2 - (spec.axle ?? 0.6);
    for (const s of [1, -1]) {
      const z = (W / 2) * 0.985 * s + 0.014 * s;
      const zt = (W / 2) * 0.95 * s + 0.012 * s;
      // yan yüz dörtgeni: dışarıdan bakınca soldan sağa
      const side = (x0, x1, y0, y1, col, o) => Q(s > 0 ? [[x0, y0, z], [x1, y0, z], [x1, y1, zt], [x0, y1, zt]] : [[x1, y0, z], [x0, y0, z], [x0, y1, zt], [x1, y1, zt]], col, o);
      side(-0.98, -0.06, H * 0.14, H * 0.84, paint); // arka kapı
      side(-0.04, 0.92, H * 0.14, H * 0.84, paint); // ön kapı
      for (const x of [-0.22, 0.76]) side(x - 0.12, x + 0.04, H * 0.62, H * 0.69, '#e9e4ec'); // kapı kolu
      side(-L / 2 + 0.3, L / 2 - 0.3, H * 0.035, H * 0.12, shade(0.55), { ink: false }); // marşpiyel
      // çamurluk: tekerleğin üstünde koyu kemer
      for (const e of [-1, 1]) {
        const arc = [];
        for (let k = 0; k <= 8; k++) arc.push([e * axle + Math.cos((k / 8) * Math.PI) * 0.43, Math.sin((k / 8) * Math.PI) * 0.43]);
        for (let k = 0; k < 8; k++) {
          const [a, b] = [arc[k], arc[k + 1]];
          const zz = z + 0.004 * s;
          Q(s > 0 ? [[b[0], 0.01, zz], [a[0], 0.01, zz], [a[0], a[1], zz], [b[0], b[1], zz]] : [[a[0], 0.01, zz], [b[0], 0.01, zz], [b[0], b[1], zz], [a[0], a[1], zz]], '#3a2f42', { ink: false });
        }
      }
    }
    // kaput ve bagaj kapağı
    const top = (x0, x1, col) => Q([[x0, H * 0.985, W * 0.36], [x1, H * 0.985, W * 0.36], [x1, H * 0.985, -W * 0.36], [x0, H * 0.985, -W * 0.36]], col);
    const hoodY = H + 0.004;
    Q([[L * 0.27, hoodY, W * 0.37], [L * 0.45, hoodY - 0.085, W * 0.35], [L * 0.45, hoodY - 0.085, -W * 0.35], [L * 0.27, hoodY, -W * 0.37]], paint);
    Q([[-L * 0.45, hoodY - 0.085, W * 0.35], [-L * 0.3, hoodY, W * 0.37], [-L * 0.3, hoodY, -W * 0.37], [-L * 0.45, hoodY - 0.085, -W * 0.35]], paint);
    if (!spec.stripe) void top;
    else for (const zz of [-0.17, 0.17]) {
      const w2 = 0.1;
      Q([[L * 0.27, hoodY + 0.004, zz + w2], [L * 0.45, hoodY - 0.081, zz + w2], [L * 0.45, hoodY - 0.081, zz - w2], [L * 0.27, hoodY + 0.004, zz - w2]], spec.stripe, { ink: false });
    }
    // burun (+x) ve arka (-x)
    for (const e of [1, -1]) {
      const x = e * (L / 2 + 0.012);
      const end = (z0, z1, y0, y1, col, o, dx = 0) => Q(e > 0 ? [[x + dx, y0, z1], [x + dx, y0, z0], [x + dx, y1, z0], [x + dx, y1, z1]] : [[x - dx, y0, z0], [x - dx, y0, z1], [x - dx, y1, z1], [x - dx, y1, z0]], col, o);
      end(-W * 0.44, W * 0.44, H * 0.06, H * 0.27, '#c9c4d1', { tex: 'metal' }, 0.03); // tampon
      if (spec.lamps === false) continue; // far, stop ve plaka haritadan gelir
      if (e > 0) end(-W * 0.24, W * 0.24, H * 0.36, H * 0.6, '#4a4054', { tex: 'corrugated' });
      else end(-0.26, 0.26, H * 0.38, H * 0.54, '#f4efe2');
      for (const zz of [-1, 1]) {
        const m = zz * W * 0.345;
        end(m - 0.17, m + 0.17, H * 0.38, H * 0.64, e > 0 ? (spec.broken ? '#8d8894' : '#fff1b8') : '#e0474c', { emit: !spec.broken });
      }
    }
  }

  /** Araba kabini: yukarı doğru daralan camlı üst, tavan gövde renginde */
  cabin(sink, it, paint) {
    const { L, W, at } = this.frame(it);
    const H = it.h;
    const tl = L / 2 - Math.min(0.34, L * 0.16); // tavanın yarı boyu
    const tw = W / 2 - 0.1;
    const glass = '#8fc6e0';
    const dark = `#${new THREE.Color(paint).lerp(new THREE.Color('#2b2036'), 0.12).getHexString()}`;
    const Q = (pts, col, o) => this.quad(sink, pts.map(at), col, o);
    // yüz: alt kenar (0..1), yükseklik (0..1), dışarı kaydırma
    const P = [
      (u, v, o) => { const l = L / 2 + (tl - L / 2) * v; const w = W / 2 + (tw - W / 2) * v; return [-l + 2 * l * u, H * v, w + o]; },
      (u, v, o) => { const l = L / 2 + (tl - L / 2) * v; const w = W / 2 + (tw - W / 2) * v; return [l - 2 * l * u, H * v, -w - o]; },
      (u, v, o) => { const l = L / 2 + (tl - L / 2) * v; const w = W / 2 + (tw - W / 2) * v; return [l + o, H * v, w - 2 * w * u]; },
      (u, v, o) => { const l = L / 2 + (tl - L / 2) * v; const w = W / 2 + (tw - W / 2) * v; return [-l - o, H * v, -w + 2 * w * u]; },
    ];
    P.forEach((f, i) => {
      const q = (u0, u1, v0, v1, o, col, opt) => Q([f(u0, v0, o), f(u1, v0, o), f(u1, v1, o), f(u0, v1, o)], col, opt);
      q(0, 1, 0, 1, 0, paint);
      if (i < 2) {
        q(0.08, 0.48, 0.12, 0.84, 0.012, glass, { tex: 'shopwindow' });
        q(0.52, 0.92, 0.12, 0.84, 0.012, glass, { tex: 'shopwindow' });
      } else q(0.08, 0.92, 0.1, 0.86, 0.012, glass, { tex: 'shopwindow' });
    });
    const t = H + 0.002;
    Q([[-tl, t, tw], [tl, t, tw], [tl, t, -tw], [-tl, t, -tw]], dark);
  }

  light(it) {
    const { b, spec } = it;
    if (!spec.light) return;
    const vol = it.w * it.h * it.d;
    if (Math.max(it.w, it.h, it.d) < 0.12 || vol < 1e-5) return;
    const long = it.w > it.d ? 0 : 2;
    const len = Math.max(it.w, it.d);
    const n = Math.max(1, Math.min(6, Math.round(len / 3)));
    for (let i = 0; i < n; i++) {
      const p = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
      if (n > 1) p[long] = b.min[long] + (len * (i + 0.5)) / n;
      this.lights.push({ p, color: spec.color ?? b.color, r: spec.light, power: Math.min(0.85, 0.35 + Math.sqrt(vol) * 0.5) });
    }
  }

  /** Vurulan yüzeyin dokusu ve rengi (mermi izi / kırık rengi için) */
  surfaceAt(p, n) {
    const x = p.x - n.x * 0.02;
    const y = p.y - n.y * 0.02;
    const z = p.z - n.z * 0.02;
    for (const l of [this.near(x, z), this.big ?? []]) for (const { b, spec } of l) {
      if (b.solid && x >= b.min[0] && x <= b.max[0] && y >= b.min[1] && y <= b.max[1] && z >= b.min[2] && z <= b.max[2]) return { tex: spec.tex, color: spec.color ?? b.color };
    }
    return null;
  }

  /** Bu zemin parçasının altından tünel geçiyor mu */
  overTunnel(b) {
    this.under ??= this.items.filter((o) => o.b.solid && !o.huge && o.b.max[1] < b.min[1] + 0.05 && o.b.max[1] < -0.9).map((o) => o.b);
    return this.under.some((q) => q.min[0] < b.max[0] && q.max[0] > b.min[0] && q.min[2] < b.max[2] && q.max[2] > b.min[2]);
  }

  /**
   * Basamak basamak kırılan tırabzan parçaları tek parça eğik boru gibi çizilsin: her parçanın yanındakine göre
   * yükselişi bulunur (it.rise). Çarpışma kutuları aynı kalır.
   */
  findRails() {
    const bars = this.items.filter((it) => it.b.solid && it.spec.tex === 'metal' && it.h < 0.08 && Math.min(it.w, it.d) < 0.08 && Math.max(it.w, it.d) > 0.2 && Math.max(it.w, it.d) < 0.8);
    for (const it of bars) {
      const a = it.w > it.d ? 0 : 2;
      const o = 2 - a;
      for (const q of bars) {
        if (q === it || Math.abs(q.b.min[o] - it.b.min[o]) > 0.02) continue;
        const dy = q.b.min[1] - it.b.min[1];
        const next = Math.abs(q.b.min[a] - it.b.max[a]) < 0.06 ? 1 : Math.abs(q.b.max[a] - it.b.min[a]) < 0.06 ? -1 : 0;
        if (!next || Math.abs(dy) < 0.1 || Math.abs(dy) > 0.6) continue;
        it.rise = dy * next;
        break;
      }
    }
  }

  /** Eğik tırabzan parçası */
  railBar(sink, it) {
    const long = it.w > it.d;
    const L = Math.max(it.w, it.d);
    const g = new THREE.CylinderGeometry(0.042, 0.042, Math.hypot(L, it.rise) + 0.01, 8, 1, true);
    g.rotateX(Math.PI / 2).rotateX(-Math.atan2(it.rise, L));
    if (long) g.rotateY(Math.PI / 2);
    g.computeVertexNormals();
    this.soft(sink, it, g);
  }

  run() {
    this.findCabins();
    this.findRails();
    const custom = special(this.map);
    for (const it of this.items) {
      const { b, spec } = it;
      if (it.glass) continue;
      if (spec.emit) this.light(it);
      if (it.decal) {
        this.decals.push(it);
        continue;
      }
      const sink = this.chunk(it);
      if (custom?.(this, sink, it)) {
        this.made.add(b);
        continue;
      }
      if (it.rise) this.railBar(sink, it);
      else if (it.cabin) this.cabin(sink, it, it.cabin);
      else if (spec.shape === 'car' && it.h > 0.5) this.car(sink, it);
      else if (!it.huge && spec.shape === 'cyl') this.cylinder(sink, it);
      else if (!it.huge && (spec.shape === 'round' || (spec.tex === 'snow' && Math.max(it.w, it.d) < 7)) && Math.min(it.w, it.h, it.d) > 0.05) this.round(sink, it);
      else if (!it.huge && spec.shape === 'rock' && Math.min(it.w, it.h, it.d) > 0.2) this.rock(sink, it);
      else if (!it.huge && spec.shape === 'blob') this.blob(sink, it);
      else {
        for (let a = 0; a < 3; a++) for (const dir of [-1, 1]) {
          if (it.huge && a === 1 && dir < 0 && b.min[1] < -0.6) {
            // Zeminin altı yalnız tünelden görünür: orada betonla kaplı tavan olur
            if (this.overTunnel(b)) this.face(sink, { ...it, spec: CEILING }, a, dir);
            continue;
          }
          const plane = dir > 0 ? b.max[a] : b.min[a];
          if (this.hidden(it, a, dir, plane)) continue;
          this.face(sink, it, a, dir);
        }
      }
      if (['grass', 'sand', 'dirt'].includes(spec.tex) && b.solid && it.w * it.d > 4) this.grass.push(it);
    }
    // Çıkartmalar alttan üste sırayla boyanır (derinlik yazmazlar, üst üste gelince titremezler)
    this.decals.sort((p, q) => p.b.max[1] - q.b.max[1] || p.i - q.i);
    const ds = new Sink();
    for (const it of this.decals) this.face(ds, it, 1, 1, { noSeam: false });
    return ds;
  }
}

export function buildMap(map, scene, physics) {
  for (const b of map.boxes) {
    if (!b.solid) continue;
    const w = b.max[0] - b.min[0];
    const h = b.max[1] - b.min[1];
    const d = b.max[2] - b.min[2];
    physics.addBox((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2, w / 2, h / 2, d / 2);
  }

  const group = new THREE.Group();
  group.name = 'map';
  const B = new Builder(map);
  const used = new Set(['noise', 'plain', 'concrete']);
  for (const it of B.items) used.add(it.spec.tex ?? 'plain');

  const decals = B.run();
  for (const t of B.extraTex) used.add(t); // elle kurulan biçimlerin (Shapes.js) kullandığı dokular
  ensureLayers(used);
  const mat = mapMaterial();
  for (const [key, sink] of B.chunks) {
    if (!sink.idx.length) continue;
    const mesh = new THREE.Mesh(sink.build(), mat);
    mesh.name = 'map-chunk';
    mesh.castShadow = key !== 'huge';
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    if (key === 'huge') mesh.renderOrder = 1; // dev zemin en son: üstündekiler onu zaten örter
    group.add(mesh);
  }
  if (decals.idx.length) {
    const m = mapMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, key: 'decal' });
    m.defines.SK_DECAL = '';
    const mesh = new THREE.Mesh(decals.build(), m);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1.4;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  addGlass(group, map);

  // Işık hacmi: köşe karartması + lamba / neon ışığı
  const volume = buildLightVolume(map, B.lights.slice(0, 320));
  setLightVolume(volume);
  group.userData.volume = volume;
  group.userData.mood = moodOf(map);
  group.userData.surfaceAt = (p, n) => B.surfaceAt(p, n);

  if (map.water) addWater(group, map.water);
  if (map.pads?.length) addPads(group, map.pads);
  group.userData.grass = addGrass(group, map, B);
  addScenery(group, map, B.made);
  if (map.train) {
    const train = createTrain(map.train, physics);
    group.add(train.group);
    group.userData.train = train;
  }
  if (map.gadgets) {
    // Asansör, uçan araba, robot kollar, lazer, portal, cam köprü, mech, taret... (bkz. Gadgets.js)
    const gadgets = createGadgets(map, physics);
    group.add(gadgets.group);
    group.userData.gadgets = gadgets;
  }
  const motion = createMotion(map); // yel değirmeni, su çarkı, kamp ateşi
  if (motion) {
    group.add(motion.group);
    group.userData.motion = motion;
  }
  scene.add(group);
  return group;
}

/** Cam: hafif renkli, bakış açısına göre parlayan, üstünde elle çizilmiş çapraz yansımalar olan levhalar */
const carCabin = (spec) => spec.name === 'carGlass';

let glassMat;
function addGlass(group, map) {
  const specOf = materialTable(map);
  const s = new Sink();
  const c = new THREE.Color();
  for (const b of map.boxes) {
    if (!b.glass || carCabin(specOf(b.color)) || redrawnGlass(map, b)) continue;
    c.set(b.color);
    for (let a = 0; a < 3; a++) for (const dir of [-1, 1]) {
      const [u, v] = UV_AXES[a];
      const su = b.max[u] - b.min[u];
      const sv = b.max[v] - b.min[v];
      const n = [0, 0, 0];
      n[a] = dir;
      const base = s.n;
      for (const [ku, kv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [0, 0, 0];
        p[a] = dir > 0 ? b.max[a] : b.min[a];
        p[u] = b.min[u] + su * ku;
        p[v] = b.min[v] + sv * kv;
        s.vert(p[0], p[1], p[2], n[0], n[1], n[2], c, p[u], p[v], 0, 0, su * ku, su * (1 - ku), sv * kv, sv * (1 - kv));
      }
      s.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  if (!s.idx.length) return;
  glassMat ??= new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
      attribute vec4 aUvl; attribute vec4 aEdge; attribute vec3 color;
      varying vec2 vUv2; varying vec4 vE; varying vec3 vC; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv2 = aUvl.xy; vE = aEdge; vC = color; vN = normal;
        vec4 w = modelMatrix * vec4( position, 1.0 ); vV = cameraPosition - w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv2; varying vec4 vE; varying vec3 vC; varying vec3 vN; varying vec3 vV;
      void main() {
        float f = 1.0 - abs( dot( normalize( vV ), vN ) );
        float d = fract( ( vUv2.x + vUv2.y ) * 0.42 + dot( vV, vec3( 0.012 ) ) );
        float st = smoothstep( 0.3, 0.32, d ) * ( 1.0 - smoothstep( 0.44, 0.46, d ) ) + smoothstep( 0.5, 0.51, d ) * ( 1.0 - smoothstep( 0.54, 0.55, d ) );
        float m = min( min( vE.x, vE.y ), min( vE.z, vE.w ) );
        float ed = 1.0 - smoothstep( 0.012, 0.03, m );
        vec3 c = mix( vC, vec3( 1.0 ), st * 0.6 + f * 0.35 );
        c = mix( c, vC * 0.35, ed );
        gl_FragColor = vec4( c, 0.16 + st * 0.16 + f * f * 0.3 + ed * 0.6 );
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(s.build(), glassMat);
  mesh.renderOrder = 5;
  group.add(mesh);
}

let _padTex;
/** Ped yüzeyi: yukarıyı gösteren çizgi roman okları */
function padTexture() {
  if (_padTex) return _padTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.scale(2, 2);
  const rnd = seeded(9);
  const j = (a = 2) => (rnd() - 0.5) * a * 2;
  const grad = g.createRadialGradient(64, 58, 8, 64, 64, 62);
  grad.addColorStop(0, '#9dfbe0');
  grad.addColorStop(0.7, '#2fd8ae');
  grad.addColorStop(1, '#12a184');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(64, 64, 60, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(64, 64, 50, -2.6, -0.9);
  g.stroke();
  g.strokeStyle = '#1b5a55';
  for (let k = 0; k < 2; k++) {
    g.lineWidth = k ? 2.5 : 5;
    g.beginPath();
    for (let a = 0; a <= 1.04; a += 0.04) {
      const r = 60 + j(1.2);
      const x = 64 + Math.cos(a * Math.PI * 2 + k * 0.3) * r;
      const y = 64 + Math.sin(a * Math.PI * 2 + k * 0.3) * r;
      if (a === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.lineJoin = 'round';
  for (const y of [28, 60]) {
    const pts = [[64, y - 4], [98, y + 30], [80, y + 32], [64, y + 16], [48, y + 32], [30, y + 30]];
    const draw = (dx, dy) => {
      g.beginPath();
      pts.forEach(([x, yy], i) => (i ? g.lineTo(x + dx, yy + dy) : g.moveTo(x + dx, yy + dy)));
      g.closePath();
    };
    g.fillStyle = 'rgba(12, 90, 80, 0.45)';
    draw(2, 5);
    g.fill();
    g.fillStyle = '#fffbe6';
    draw(0, 0);
    g.fill();
    g.strokeStyle = '#1b5a55';
    g.lineWidth = 3.6;
    g.stroke();
  }
  _padTex = new THREE.CanvasTexture(c);
  _padTex.colorSpace = THREE.SRGBColorSpace;
  _padTex.anisotropy = 4;
  return _padTex;
}

let padGlow;
/** Zıplama pedleri: oklu disk + yukarı akan halkalar (fizik yok, fırlatmayı oyuncu kodu yapar). Hepsi 4 çizimde */
function addPads(group, pads) {
  const bases = [];
  const tops = [];
  const glows = [];
  for (const p of pads) {
    bases.push({ g: new THREE.CylinderGeometry(p.r, p.r * 1.12, 0.12, 28), c: '#4b4f73', tex: 'metal', p: [p.c[0], p.c[1] + 0.06, p.c[2]] });
    // okların yönü fırlatma yönüne baksın
    tops.push(new THREE.CircleGeometry(p.r * 0.92, 28).rotateZ(Math.atan2(p.v[0], -p.v[2]) + Math.PI).rotateX(-Math.PI / 2).translate(p.c[0], p.c[1] + 0.125, p.c[2]));
    glows.push(new THREE.CylinderGeometry(p.r * 0.78, p.r * 0.9, 1.7, 24, 1, true).translate(p.c[0], p.c[1] + 0.95, p.c[2]));
  }
  group.add(buildModel(bases, { width: 0.02 }));
  group.add(new THREE.Mesh(mergeGeometries(tops), new THREE.MeshBasicMaterial({ map: padTexture() })));
  padGlow ??= new THREE.ShaderMaterial({
    uniforms: { uTime: sketch.uTime },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vU;
      void main() {
        float r = fract( vU.y * 2.0 - uTime * 0.9 );
        float ring = smoothstep( 0.0, 0.06, r ) * ( 1.0 - smoothstep( 0.16, 0.3, r ) );
        float a = ( 0.1 + ring * 0.42 ) * ( 1.0 - vU.y ) * smoothstep( 0.0, 0.05, vU.y );
        gl_FragColor = vec4( mix( vec3( 0.1, 0.8, 0.6 ), vec3( 0.75, 1.0, 0.9 ), ring ), a );
        #include <colorspace_fragment>
      }`,
  });
  const glow = new THREE.Mesh(mergeGeometries(glows), padGlow);
  glow.renderOrder = 6;
  group.add(glow);
}

/** Su: iki katman halinde kayan ışık ağı, kıyıda köpük, uzağa doğru gökyüzü rengi */
function addWater(group, w) {
  ensureLayers(['water']);
  const sx = w.max[0] - w.min[0];
  const sz = w.max[2] - w.min[2];
  const mood = group.userData.mood;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sketch.uTime,
      uPaint: sketch.uPaint,
      uCol: { value: new THREE.Color(w.color) },
      uSky: { value: new THREE.Color(mood?.fog ?? '#cfe6f2') },
      uHalf: { value: new THREE.Vector2(sx / 2, sz / 2) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vP; varying vec3 vW;
      void main() {
        vP = position.xy; vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform highp sampler2DArray uPaint; uniform float uTime; uniform vec3 uCol; uniform vec3 uSky; uniform vec2 uHalf;
      varying vec2 vP; varying vec3 vW;
      void main() {
        const float L = ${TEX.water.toFixed(1)};
        vec2 wob = vec2( sin( vW.z * 1.3 + uTime * 0.9 ), cos( vW.x * 1.1 + uTime * 0.7 ) ) * 0.05;
        float a = texture( uPaint, vec3( vW.xz * 0.27 + wob + uTime * vec2( 0.018, 0.011 ), L ) ).r;
        float b = texture( uPaint, vec3( vW.zx * 0.19 - wob * 1.4 - uTime * vec2( 0.012, 0.016 ), L ) ).r;
        float net = smoothstep( 0.52, 0.8, max( a, b ) * 0.55 + min( a, b ) * 0.75 - 0.05 );
        vec2 e = uHalf - abs( vP );
        float edge = min( e.x, e.y ) + ( a - 0.5 ) * 0.25 + sin( uTime * 1.2 + vW.x * 1.7 + vW.z * 1.3 ) * 0.05;
        float foam = 1.0 - smoothstep( 0.1, 0.2, edge );
        float ring = smoothstep( 0.32, 0.36, edge ) * ( 1.0 - smoothstep( 0.42, 0.46, edge ) ) * 0.5;
        vec3 V = normalize( cameraPosition - vW );
        float fr = pow( 1.0 - abs( V.y ), 3.0 );
        vec3 c = mix( uCol * 0.82, uCol * 1.12, a );
        c = mix( c, uSky, fr * 0.6 );
        c = mix( c, vec3( 0.95, 1.0, 1.0 ), max( net * 0.55, max( foam, ring ) ) );
        gl_FragColor = vec4( c, mix( 0.58, 0.92, max( fr, max( foam, net * 0.5 ) ) ) );
        #include <colorspace_fragment>
      }`,
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), mat);
  surface.rotation.x = -Math.PI / 2;
  surface.position.set((w.min[0] + w.max[0]) / 2, w.max[1], (w.min[2] + w.max[2]) / 2);
  surface.renderOrder = 3;
  group.add(surface);
}

/** Haritayı sahneden ve fizikten kaldırır */
export function disposeMap(group, scene, physics) {
  scene.remove(group);
  const keep = new Set([padGlow, glassMat]);
  const mats = new Set();
  group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    for (const tex of o.userData.textures ?? []) tex.dispose();
    if (o.userData.ownMap) o.material.map?.dispose();
    if (o.name === 'map-chunk' || o.userData.ownMaterial) mats.add(o.material);
  });
  for (const m of mats) if (!keep.has(m)) m.dispose();
  group.userData.volume?.dispose();
  setLightVolume(null);
  physics.clearMap();
}
