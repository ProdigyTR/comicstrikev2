import * as THREE from 'three';
import { sketchToon } from '../fx/Toon.js';
import { ART, Brush } from './decalArt.js';
import { materialTable } from './materials.js';

// ======================================================================
// Süsler: duvar resimleri, sarmaşık, buz sarkıtları, tebeşir çizimleri, rögar kapakları, ayak izleri...
// Haritanın kendi seçtiği resimler (decalArt.js) tek dokuya boyanır, hepsi tek mesh ve tek çizimdir.
// Yerler harita kimliğinden türetilir: her oyuncu aynı duvarda aynı resmi görür ("kedili duvarda!").
// Yalnızca görünüm: çarpışmaya ve isabete etkisi yoktur.
// ======================================================================

const CHALK = /^(chalk|arrow|crosswalk|parkNo|stencil|deckMark|frostLines|skiTrack|tally)/;

/**
 * floor: [resim, adet, yüzey dokuları]
 * wall:  [resim, adet, yüzey dokuları, yer]  yer: 'mid' göz hizası ve üstü · 'top' duvarın tepesinden sarkar
 */
const DRESS = {
  city: {
    floor: [['crosswalk', 3, 'asphalt'], ['manhole', 7, 'asphalt'], ['drain', 6, 'asphalt'], ['puddle', 7, 'asphalt'], ['oil', 5, 'asphalt'], ['tyres', 6, 'asphalt'], ['arrow', 4, 'asphalt'], ['chalkHop', 2, 'asphalt,paving'], ['chalkSun', 2, 'asphalt'], ['chalkCat', 2, 'asphalt'], ['paper', 9, 'asphalt,paving'], ['leavesFall', 7, 'asphalt,paving'], ['crack', 8, 'asphalt']],
    wall: [['muralCrew', 3, 'brick', 'mid'], ['muralCat', 3, 'brick,plaster', 'mid'], ['muralBam', 3, 'brick', 'mid'], ['brickPatch0', 6, 'plaster', 'mid'], ['brickPatch1', 6, 'plaster', 'mid'], ['brickPatch2', 7, 'plaster', 'mid'], ['muralRobot', 2, 'brick,plaster', 'mid'], ['muralRocket', 2, 'brick', 'mid'], ['ivy', 14, 'brick,plaster', 'top'], ['drips', 9, 'brick,plaster,concrete', 'top'], ['vent', 5, 'brick,plaster', 'mid'], ['tally', 3, 'brick,concrete', 'mid']],
  },
  pool: {
    floor: [['puddle', 8, 'tile'], ['stepsWet', 12, 'tile'], ['flowers', 12, 'grass'], ['leavesGreen', 6, 'tile,grass'], ['chalkSun', 2, 'tile'], ['pebbles', 6, 'grass']],
    wall: [['muralWave', 3, 'plaster', 'mid'], ['muralFlamingo', 3, 'plaster', 'mid'], ['boardsWall', 7, 'plaster', 'mid'], ['washLine', 8, 'plaster', 'mid'], ['brickPatch0', 7, 'plaster', 'mid'], ['brickPatch1', 6, 'plaster', 'mid'], ['brickPatch2', 8, 'plaster', 'mid'], ['ivyBloom', 12, 'plaster', 'top'], ['drips', 6, 'plaster', 'top']],
  },
  frost: {
    floor: [['stepsSnow', 14, 'snow'], ['skiTrack', 6, 'snow'], ['snowAngel', 3, 'snow'], ['frostLines', 12, 'ice']],
    wall: [['icicles', 24, 'stone,planks,ice', 'top'], ['muralBam', 1, 'stone', 'mid'], ['muralRobot', 1, 'stone', 'mid'], ['tally', 3, 'stone,planks', 'mid']],
  },
  scrap: {
    floor: [['tyresSand', 9, 'dirt,sand'], ['stepsSand', 10, 'dirt,sand'], ['oil', 8, 'dirt,sand,concrete'], ['pebbles', 12, 'dirt,sand'], ['paper', 4, 'dirt'], ['crack', 6, 'dirt']],
    wall: [['rust', 22, 'corrugated,metal', 'top'], ['muralRobot', 2, 'corrugated', 'mid'], ['muralCrew', 1, 'corrugated', 'mid'], ['muralBam', 1, 'corrugated', 'mid'], ['stencil', 7, 'corrugated,metal,concrete', 'mid'], ['drips', 6, 'concrete,planks', 'top']],
  },
  sniper: {
    floor: [['stepsSand', 14, 'dirt,sand'], ['pebbles', 18, 'dirt,sand'], ['crack', 9, 'dirt'], ['flowers', 6, 'grass'], ['tyresSand', 5, 'dirt,sand'], ['paper', 3, 'dirt']],
    wall: [['ivy', 12, 'stone', 'top'], ['drips', 10, 'stone,plaster', 'top'], ['muralBam', 1, 'stone', 'mid'], ['muralCat', 2, 'stone', 'mid'], ['brickPatch0', 4, 'plaster', 'mid'], ['brickPatch1', 4, 'plaster', 'mid'], ['brickPatch2', 5, 'plaster', 'mid'], ['tally', 5, 'stone,planks,plaster', 'mid']],
  },
  station: {
    floor: [['hazard', 12, 'tech'], ['deckMark', 9, 'tech'], ['arrow', 6, 'tech'], ['oil', 4, 'tech']],
    wall: [['panel', 14, 'panel,tech', 'mid'], ['vent', 12, 'panel,tech', 'mid'], ['muralPlanet', 5, 'panel', 'mid'], ['muralRocket', 2, 'panel', 'mid'], ['stencil', 7, 'panel', 'mid'], ['pipeRun', 16, 'panel,tech', 'mid'], ['neonArrow', 9, 'panel,tech', 'mid']],
  },
  office: {
    floor: [['parkNo', 6, 'concrete,plaster'], ['arrow', 4, 'concrete,plaster'], ['leavesGreen', 14, 'concrete,plaster,paving'], ['oil', 4, 'concrete,plaster'], ['chalkHop', 2, 'concrete,plaster,paving'], ['chalkCat', 2, 'concrete,plaster,paving'], ['chalkSun', 2, 'concrete,plaster,paving'], ['rug', 5, 'planks'], ['coffee', 5, 'planks,tile'], ['paper', 8, 'planks,concrete,tile']],
    wall: [['ivy', 9, 'brick', 'top'], ['muralRocket', 1, 'brick', 'mid'], ['muralCat', 1, 'brick', 'mid'], ['drips', 5, 'brick', 'top'], ['vent', 6, 'brick,plaster', 'mid'], ['kanban', 6, 'plaster', 'mid'], ['clock', 5, 'plaster', 'mid'], ['artSeaF', 7, 'plaster', 'mid'], ['artNightF', 7, 'plaster', 'mid'], ['artCatF', 6, 'plaster', 'mid'], ['artDuckF', 6, 'plaster', 'mid']],
  },
  giant: {
    floor: [['crayonHouse', 2, 'planks,carpet'], ['crayonCat', 2, 'planks,carpet'], ['crumbs', 10, 'planks,carpet'], ['paper', 6, 'planks,carpet']],
    wall: [['drawing', 5, 'wallpaper', 'mid'], ['muralPlanet', 2, 'wallpaper', 'mid'], ['muralRocket', 2, 'wallpaper', 'mid'], ['muralRobot', 1, 'wallpaper', 'mid']],
  },
  neoist: {
    floor: [['neonPuddle', 12, 'asphalt'], ['manhole', 7, 'asphalt'], ['drain', 5, 'asphalt,paving'], ['crosswalk', 3, 'asphalt'], ['arrow', 4, 'asphalt'], ['paper', 7, 'asphalt,paving'], ['tyres', 5, 'asphalt'], ['crack', 6, 'asphalt']],
    wall: [['neonNoodle', 3, 'panel,plaster,brick', 'mid'], ['neonArcade', 3, 'panel,plaster,brick', 'mid'], ['neonMoon', 3, 'panel,plaster,brick', 'mid'], ['muralCrew', 1, 'brick,plaster', 'mid'], ['muralRobot', 2, 'brick,plaster', 'mid'], ['brickPatch0', 3, 'plaster', 'mid'], ['brickPatch1', 3, 'plaster', 'mid'], ['brickPatch2', 4, 'plaster', 'mid'], ['drips', 9, 'plaster,panel,brick', 'top'], ['vent', 6, 'plaster,panel,brick', 'mid']],
  },
  archery: {
    floor: [['flowers', 16, 'grass'], ['stepsMud', 10, 'dirt'], ['pebbles', 12, 'dirt,grass'], ['leavesFall', 12, 'grass,dirt'], ['crack', 4, 'stone']],
    wall: [['bannerRed', 5, 'stone,planks', 'top'], ['bannerBlue', 5, 'stone,planks', 'top'], ['bannerGold', 4, 'stone,planks', 'top'], ['ivyFall', 6, 'stone', 'top'], ['drips', 5, 'stone', 'top'], ['tally', 3, 'planks,stone', 'mid']],
  },
};

/**
 * Yeri belli resimler: (kutu, malzeme, harita) → bu kutunun yüzlerine konacak resimler
 * [ad, eksen, yön, en, boy, merkez kayması (yatay), alt kenarın yüksekliği (yoksa kutunun ortası), adım (yan yana dizilir)]
 */
const SIGNS = ['neonNoodle', 'neonCat', 'neonBolt', 'neonArcade', 'neonTea', 'neonRobot', 'neonMoon'];
const TOYS = ['toy0', 'toyStar', 'toy1', 'toyCat', 'toy2', 'toy3'];
/** Her haritada: doğuş yerindeki takım kilimi, surdaki takım bayrağı */
function team(b, s) {
  if (b.solid || !/^(red|blue)$/.test(s.name)) return [];
  const [w, h, d] = [0, 1, 2].map((i) => b.max[i] - b.min[i]);
  const T = s.name === 'red' ? 'Red' : 'Blue';
  if (h < 0.06 && w * d > 20 && d > 2) return [{ name: `mat${T}`, axis: 1, dir: 1, w, h: d, off: 0.012 }];
  if (d < 0.3 && w >= 8 && h > 2) return [{ name: `cloth${T}`, axis: 2, dir: b.min[2] < 0 ? 1 : -1, w, h }];
  return [];
}

const FIXED = {
  // Doğma yerlerinin önündeki alçak beton siperler: iki yüzünde birer duvar resmi (rastgele resimler bu boya sığmıyor)
  scrap: (b, s) => {
    const w = b.max[0] - b.min[0];
    if (s.name !== 'concrete' || w < 8 || Math.abs(b.max[1] - 2.2) > 0.01) return [];
    const art = (name, dir, u) => ({ name, axis: 2, dir, w: 1.72 * (ART[name].s[0] / ART[name].s[1]), h: 1.72, base: 0.24, shift: u * w });
    return [art('muralCrew', 1, -0.24), art('muralCat', 1, 0.26), art('muralBam', -1, 0.24), art('muralRobot', -1, -0.27)];
  },
  giant: (b, s) => {
    const w = b.max[0] - b.min[0];
    const h = b.max[1] - b.min[1];
    // Zar: karşılıklı yüzlerin toplamı yedi
    if (b.solid && s.name === 'red' && Math.abs(w - 2.8) < 0.01 && Math.abs(h - 2.8) < 0.01) return [[0, 1, 1], [0, -1, 6], [2, 1, 2], [2, -1, 5], [1, 1, 3]].map(([a, d, n]) => ({ name: `die${n}`, axis: a, dir: d, w: 2.4, h: 2.4 }));
    // Oyuncak küpler: her yüzünde başka bir harf ya da resim
    if (!b.solid || !/^(red|blue|yellow|green|purple|orange)$/.test(s.name) || w < 1.5 || w > 2.5 || Math.abs(w - h) > 0.01 || Math.abs(w - (b.max[2] - b.min[2])) > 0.01) return [];
    const k = Math.abs(Math.round(b.min[0] * 3 + b.min[2]));
    return [[0, 1], [2, 1], [0, -1], [2, -1], [1, 1]].map(([a, d], i) => ({ name: TOYS[(k + i) % 6], axis: a, dir: d, w: w * 0.7, h: w * 0.7 }));
  },
  office: (b, s, map) => {
    if (s.name === 'monitor') {
      // Işıklı ekran hangi yüzdeyse resim oraya
      const x = (b.min[0] + b.max[0]) / 2;
      const z = (b.min[2] + b.max[2]) / 2;
      const l = map.gadgets?.lights?.find((q) => Math.abs((q.min[0] + q.max[0]) / 2 - x) < 0.05 && Math.abs((q.min[2] + q.max[2]) / 2 - z) < 0.06 && Math.abs(q.min[1] - b.min[1]) < 0.2);
      if (!l) return [];
      return [{ name: `mon${Math.abs(Math.round(x * 0.625) + Math.round(z)) % 4}`, axis: 2, dir: l.min[2] + l.max[2] > 2 * z ? 1 : -1, w: 0.52, h: 0.28, off: 0.022 }];
    }
    if (s.name === 'paint') {
      // Tablo iki kutudur (üst %65, alt %35): resim üsttekinden ikisini birden kaplar
      const below = map.boxes.find((q) => Math.abs(q.max[1] - b.min[1]) < 0.01 && Math.abs(q.min[0] - b.min[0]) < 0.01 && Math.abs(q.min[2] - b.min[2]) < 0.01 && Math.abs(q.max[0] - b.max[0]) < 0.01);
      if (!below) return [];
      const axis = b.max[0] - b.min[0] < b.max[2] - b.min[2] ? 0 : 2;
      const w = b.max[2 - axis] - b.min[2 - axis];
      const h = b.max[1] - below.min[1];
      const k = Math.abs(Math.round(b.min[0] * 2 + b.min[2]));
      return [-1, 1].map((dir) => ({ name: w / h > 2.2 ? 'artSea' : ['artDuck', 'artNight', 'artCat'][k % 3], axis, dir, w, h, base: below.min[1] }));
    }
    // Toplantı odaları: beyaz tahtada çizimler, ekranlarda sunum
    if (s.name === 'whiteboard') return [{ name: 'wboard', axis: 2, dir: b.min[2] < 0 ? 1 : -1, w: b.max[0] - b.min[0] - 0.06, h: b.max[1] - b.min[1] - 0.06 }];
    if (s.name === 'tv' && b.min[0] > 0) {
      const axis = b.max[0] - b.min[0] < 0.2 ? 0 : 2;
      const dir = axis === 0 ? 1 : (b.min[2] > 0 ? -1 : 1);
      return [{ name: 'tvSlide', axis, dir, w: b.max[2 - axis] - b.min[2 - axis] - 0.14, h: b.max[1] - b.min[1] - 0.14, off: 0.022 }];
    }
    // Mutfaktaki oturma köşelerinin kilimi
    if (s.name === 'kitchenFloor') return [{ name: 'rugLounge', axis: 1, dir: 1, w: 3.6, h: 5.4, at: [-18.2, b.min[2] < 0 ? -6.5 : 6.5], off: 0.012, under: true }];
    if (s.name === 'gameSky') return [-1, 1].map((dir) => ({ name: 'tvGame', axis: 0, dir, w: 3.1, h: 1.7, off: 0.022 }));
    if (s.name === 'billboard') return [-1, 1].map((dir) => ({ name: 'billboard', axis: 0, dir, w: 8.1, h: 2.85 }));
    if (s.name === 'concreteRoofing' && b.max[0] > 20 && b.max[2] <= 0) return [{ name: 'helipad', axis: 1, dir: 1, w: 6.8, h: 6.8, at: [8.6, 0], off: 0.012 }];
    return [];
  },
  // Gece caddesi: apartmanların cephesinde neon tabelalar
  neoist: (b, s) => {
    if (!/^bound2?$/.test(s.name)) return [];
    const a = b.max[0] - b.min[0] < b.max[2] - b.min[2] ? 0 : 2;
    const len = b.max[2 - a] - b.min[2 - a];
    const dir = b.min[a] > 0 ? -1 : 1;
    const n = Math.max(2, Math.round(len / 13));
    const k = a * 2 + (dir > 0 ? 3 : 0);
    return Array.from({ length: n }, (_, i) => {
      const name = SIGNS[(k + i * 3) % SIGNS.length];
      const [w, h] = ART[name].s;
      const z = 1.55 + ((i * 7 + k) % 3) * 0.2;
      return { name, axis: a, dir, w: w * z, h: h * z, shift: ((i + 0.5) / n - 0.5) * len + (((i * 5 + k) % 4) - 1.5) * 0.9, base: 2.9 + ((i * 3 + k) % 3) * 1.1, off: 0.05 };
    });
  },
  station: (b, s) => {
    if (!/^screen(Dark|2)?$/.test(s.name) || (s.name === 'screenDark' && Math.abs(b.min[2]) > 49 && Math.abs(b.max[0]) < 2)) return []; // ikincisi mekiğin kokpit camı
    const a = b.max[0] - b.min[0] < b.max[2] - b.min[2] ? 0 : 2;
    const w = b.max[2 - a] - b.min[2 - a];
    const h = b.max[1] - b.min[1];
    if (w < 2 || h < 0.7) return [];
    return [-1, 1].map((dir) => ({ name: s.name === 'screenDark' ? 'scrBoard' : w / h > 3 ? 'scrBars' : Math.round(b.min[2] + b.min[0]) % 2 ? 'scrOrbit' : 'scrWave', axis: a, dir, w: w * 0.96, h: h * 0.94 }));
  },
  pool: (b, s, map) => {
    const out = [];
    if (s.name !== 'wall' || b.max[1] - b.min[1] < 2.5) return out;
    for (const a of [0, 2]) {
      const len = b.max[2 - a] - b.min[2 - a];
      if (len < 20) continue;
      const n = Math.round(len / 3.2);
      const dir = b.min[a] > 0 ? -1 : 1;
      for (let i = 0; i < n; i++) out.push({ name: 'tileBand', axis: a, dir, w: len / n, h: 1, shift: (i + 0.5) * (len / n) - len / 2, base: 0.1 });
    }
    return out;
  },
};

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Resimleri raflara dizip tek canvas'a boya. Dönen: {texture, uv: Map(ad → [u0, v0, u1, v1])} */
function paintAtlas(names, rnd) {
  const PAD = 6;
  const W = 2048;
  const list = names.map((name) => ({ name, art: ART[name], w: Math.round(ART[name].s[0] * ART[name].k), h: Math.round(ART[name].s[1] * ART[name].k) })).sort((a, b) => b.h - a.h);
  let x = PAD;
  let y = PAD;
  let row = 0;
  for (const it of list) {
    if (x + it.w + PAD > W) {
      x = PAD;
      y += row + PAD * 2;
      row = 0;
    }
    it.x = x;
    it.y = y;
    x += it.w + PAD * 2;
    row = Math.max(row, it.h);
  }
  const H = Math.ceil((y + row + PAD) / 128) * 128;
  const atlas = document.createElement('canvas');
  atlas.width = W;
  atlas.height = H;
  const out = atlas.getContext('2d');
  const uv = new Map();
  for (const it of list) {
    const c = document.createElement('canvas');
    c.width = it.w;
    c.height = it.h;
    const g = c.getContext('2d');
    it.art.paint(new Brush(g, it.w, it.h, rnd));
    // Saydam yerlere görünmez denecek kadar az renk: küçültülmüş dokuda kenarlar kararmasın
    g.globalAlpha = 0.02;
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = CHALK.test(it.name) ? '#ffffff' : '#5b4c58';
    g.fillRect(0, 0, it.w, it.h);
    out.drawImage(c, it.x, it.y);
    uv.set(it.name, [it.x / W, 1 - (it.y + it.h) / H, (it.x + it.w) / W, 1 - it.y / H]);
  }
  const texture = new THREE.CanvasTexture(atlas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, uv };
}

/** Haritanın yüzey araması (süsler ve ufak eşyalar ortak kullanır). rnd harita kimliğinden türer: herkeste aynı yer */
export function surfaces(map, made) {
  let seed = 7;
  for (const ch of map.id) seed = (seed * 31 + ch.charCodeAt(0)) % 1000003;
  const rnd = seeded(seed);
  const texOf = materialTable(map);

  // Komşu araması için ızgara; dev zeminler ayrı
  const grid = new Map();
  const huge = [];
  const all = [];
  for (const b of map.boxes) {
    const tex = texOf(b.color).tex ?? 'plain';
    // Elle kurulmuş biçimin yüzüne resim asılmaz (yüz orada değil); toprak setler sayılmaz
    const it = { b, tex: made?.has(b) && !/^(grass|dirt|sand|snow)$/.test(tex) ? 'made' : tex };
    all.push(it);
    if (b.max[0] - b.min[0] > 60 && b.max[2] - b.min[2] > 60) {
      huge.push(it);
      continue;
    }
    for (let x = Math.floor((b.min[0] - 0.2) / 4); x <= Math.floor((b.max[0] + 0.2) / 4); x++) {
      for (let z = Math.floor((b.min[2] - 0.2) / 4); z <= Math.floor((b.max[2] + 0.2) / 4); z++) {
        const k = x * 4096 + z;
        const l = grid.get(k);
        l ? l.push(it) : grid.set(k, [it]);
      }
    }
  }
  const NONE = [];
  /** Noktayı içeren kutu (yoksa null) */
  const hit = (x, y, z) => {
    for (const l of [grid.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)) ?? NONE, huge]) {
      for (const it of l) {
        const { min, max } = it.b;
        if (x > min[0] && x < max[0] && y > min[1] && y < max[1] && z > min[2] && z < max[2]) return it;
      }
    }
    return null;
  };
  /** Bu noktanın üstünde çatı / tavan var mı */
  const roofed = (x, y, z) => [grid.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)) ?? NONE, huge].some((l) => l.some(({ b: { min, max } }) => x > min[0] && x < max[0] && z > min[2] && z < max[2] && max[1] > y));
  /** Basılan en üst yüzey (en çok 0,5 m yükseklikte): {y, tex}; üstü kapalıysa null */
  const ground = (x, z) => {
    let best = null;
    for (const l of [grid.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)) ?? NONE, huge]) {
      for (const it of l) {
        const { min, max } = it.b;
        if (x < min[0] || x > max[0] || z < min[2] || z > max[2] || it.b.glass) continue;
        if (max[1] <= 0.5 ? !best || max[1] > best.y : false) best = { y: max[1], tex: it.tex };
      }
    }
    if (!best || best.y < -0.6) return null;
    for (const h of [0.12, 0.6, 1.2, 1.8]) if (hit(x, best.y + h, z)) return null;
    return best;
  };

  return { rnd, all, hit, ground, roofed };
}

/** Işıklı acil çıkış levhaları (harita verisi: gadgets.lights, kind 'exit'). İki yarım levha tek resim olur */
function exits(map) {
  const out = [];
  for (const l of map.gadgets?.lights ?? []) {
    if (l.kind !== 'exit') continue;
    const last = out.at(-1);
    if (last && last.min[0] === l.min[0] && (last.min[2] === l.max[2] || last.max[2] === l.min[2])) {
      last.min[2] = Math.min(last.min[2], l.min[2]);
      last.max[2] = Math.max(last.max[2], l.max[2]);
    } else out.push({ min: [...l.min], max: [...l.max] });
  }
  return out.flatMap((b) => [-1, 1].map((dir) => ({ name: 'exitSign', axis: 0, dir, w: b.max[2] - b.min[2], h: b.max[1] - b.min[1], off: 0.012, b })));
}

/** Haritanın süsleri tek mesh olarak. taken: konan duvar resimleri (afişler üstüne gelmesin) */
export function createDressing(map, S = surfaces(map), taken = []) {
  const plan = DRESS[map.id];
  if (!plan) return null;
  const { rnd, all, hit, ground, roofed } = S;
  const pos = [];
  const nor = [];
  const col = [];
  const tuv = [];
  const texOf = materialTable(map);
  const fixed = map.boxes.flatMap((b) => {
    const s = texOf(b.color);
    return [...team(b, s), ...(FIXED[map.id]?.(b, s, map) ?? [])].map((o) => ({ ...o, b }));
  }).concat(exits(map));
  const names = [...new Set([...plan.floor, ...plan.wall].map((p) => p[0]).concat(fixed.map((o) => o.name)))];
  const { texture, uv } = paintAtlas(names, rnd);
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const QUAD = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
  /** Önünde kaç metre boşluk var (duvar resmi bir binanın arkasında kalmasın) */
  const open = (p, axis, dir, d) => {
    const q = [...p];
    for (let k = 0.5; k <= d; k += 0.5) {
      q[axis] = p[axis] + dir * k;
      if (hit(...q)) return false;
    }
    return true;
  };
  const put = (name, center, euler, n, w, h, alpha, flip) => {
    m.makeRotationFromEuler(euler).setPosition(...center);
    const r = uv.get(name);
    // Neon tabela geceyi delsin; ötekiler sahnenin ışığını alır
    const k = ART[name].glow ? (ART[name].glow === true ? 2.1 : ART[name].glow) : 1;
    for (const [a, b] of QUAD) {
      v.set((a - 0.5) * w, (b - 0.5) * h, 0).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      nor.push(...n);
      col.push(k, k, k, alpha);
      const u = flip ? 1 - a : a;
      tuv.push(r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * b);
    }
  };

  // ---------------- Yeri belli resimler ----------------
  const nailed = [];
  for (const o of fixed) {
    const { b, axis, dir } = o;
    const p = [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2);
    p[axis] = (dir > 0 ? b.max[axis] : b.min[axis]) + dir * (o.off ?? 0.014);
    if (o.at) [p[0], p[2]] = o.at;
    if (o.shift) p[2 - axis] += o.shift;
    if (o.base !== undefined) p[1] = o.base + o.h / 2;
    const q = [...p];
    q[axis] += dir * 0.06;
    if (!o.under && hit(...q)) continue; // yüz kapalı (başka kutuya yaslı); kilimin üstünde sehpa durabilir
    axis === 1 ? e.set(-Math.PI / 2, 0, 0, 'YXZ') : e.set(0, axis === 0 ? (dir * Math.PI) / 2 : dir > 0 ? 0 : Math.PI, 0, 'XYZ');
    const nrm = [0, 0, 0];
    nrm[axis] = dir;
    put(o.name, p, e, nrm, o.w, o.h, 1, false);
    nailed.push({ ...o, p, name: o.name });
  }

  // ---------------- Zemin ----------------
  const laid = [];
  for (const [name, count, on] of plan.floor) {
    const surf = on.split(',');
    const [w, h] = ART[name].s;
    const R = Math.hypot(w, h) / 2;
    for (let n = 0, tries = 0; n < count && tries < count * 60; tries++) {
      const x = (rnd() * 2 - 1) * (map.bounds.x - 0.4);
      const z = (rnd() * 2 - 1) * (map.bounds.z - 0.4);
      const g = ground(x, z);
      if (!g || !surf.includes(g.tex)) continue;
      // Yazı ve çizgiler haritayla hizalı durur, lekeler her yöne döner
      const straight = /^(arrow|crosswalk|parkNo|hazard|deckMark|drain|rug)$/.test(name);
      const yaw = straight ? Math.floor(rnd() * 4) * (Math.PI / 2) : rnd() * Math.PI * 2;
      if (laid.some((o) => Math.hypot(o.x - x, o.z - z) < (o.R + R) * 0.8 + (o.name === name ? 5 : 0))) continue;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      let ok = true;
      for (let i = -2; i <= 2 && ok; i++) {
        for (let k = -2; k <= 2 && ok; k++) {
          const a = (i / 4) * w * 1.04;
          const b = (k / 4) * h * 1.04;
          const q = ground(x + a * c + b * s, z - a * s + b * c);
          ok = !!q && q.tex === g.tex && Math.abs(q.y - g.y) < 0.012;
        }
      }
      if (!ok) continue;
      laid.push({ x, z, R, name });
      e.set(-Math.PI / 2, yaw, 0, 'YXZ');
      put(name, [x, g.y + 0.012, z], e, [0, 1, 0], w, h, 1, !straight && !/^chalk|^crayon|^paper/.test(name) && rnd() < 0.5);
      n++;
    }
  }

  // ---------------- Duvar ----------------
  const faces = [];
  for (const it of all) {
    const { b } = it;
    if (b.glass || !b.solid || b.max[1] - b.min[1] < 1) continue;
    for (const axis of [0, 2]) {
      const other = 2 - axis;
      const len = b.max[other] - b.min[other];
      if (len < 0.9) continue;
      for (const dir of [-1, 1]) {
        const face = dir > 0 ? b.max[axis] : b.min[axis];
        const lim = axis === 0 ? map.bounds.x : map.bounds.z;
        if (Math.abs(face) > lim + 1.2 || (Math.abs(face) > lim - 0.2 && face * dir > 0)) continue; // haritanın dış yüzü
        faces.push({ it, axis, other, dir, face, len, tex: it.tex });
      }
    }
  }
  const hung = [];
  for (const [name, count, on, at] of plan.wall) {
    const surf = on.split(',');
    const mural = /^mural/.test(name);
    const fit = faces.filter((f) => surf.includes(f.tex) && f.len > ART[name].s[0] + 0.2 && f.it.b.max[1] - f.it.b.min[1] > (at === 'top' ? ART[name].s[1] * 0.8 : ART[name].s[1] + 0.3));
    if (!fit.length) continue;
    // Uzun duvar daha çok pay alsın ama hepsini yutmasın
    let sum = 0;
    const acc = fit.map((f) => (sum += Math.min(f.len, 14)));
    for (let n = 0, tries = 0; n < count && tries < count * 90; tries++) {
      const r = rnd() * sum;
      const f = fit[acc.findIndex((a) => a >= r)];
      const { b } = f.it;
      // Yüksek dış duvarlarda resimler büyür
      const size = mural && b.max[1] - b.min[1] > 5.5 && f.len > 16 ? 1.25 + rnd() * 0.45 : /^ivy/.test(name) ? 0.8 + rnd() * 0.7 : 1;
      const w = ART[name].s[0] * size;
      const h = ART[name].s[1] * size;
      const lim = (f.other === 0 ? map.bounds.x : map.bounds.z) - w / 2;
      const u = b.min[f.other] + w / 2 + 0.1 + rnd() * (f.len - w - 0.2);
      if (Math.abs(u) > lim) continue;
      const base = Math.max(b.min[1], 0);
      const y = at === 'top' ? b.max[1] - h / 2 - 0.02 : base + h / 2 + (h > 2 ? 0.35 + rnd() * 0.5 : 0.9 + rnd() * 0.6);
      if (y + h / 2 > b.max[1] - (at === 'top' ? 0 : 0.12)) continue;
      if (hung.some((o) => o.axis === f.axis && o.dir === f.dir && Math.abs(o.face - f.face) < 0.6 && Math.abs(o.u - u) < (o.w + w) / 2 + 0.25 && Math.abs(o.y - y) < (o.h + h) / 2 + 0.1)) continue;
      const p = [0, y, 0];
      p[f.axis] = f.face + f.dir * 0.012;
      p[f.other] = u;
      if (hung.some((o) => o.name === name && Math.hypot(o.p[0] - p[0], o.p[2] - p[2]) < Math.max(5, w * 2.2))) continue;
      let ok = true;
      const q = [0, 0, 0];
      if (at === 'top') {
        // Duvar yukarı doğru sürüyorsa burası tepe değildir; sarmaşık ve buz yalnızca açık havada
        q[f.other] = u;
        q[1] = b.max[1] + 0.05;
        q[f.axis] = f.face - f.dir * 0.03;
        const up = hit(...q);
        q[f.axis] = f.face + f.dir * 0.03;
        if (up && up.tex === f.tex && !hit(...q)) continue;
        if (/^(ivy|icicles)/.test(name)) {
          q[f.axis] = f.face + f.dir * 0.9;
          ok = !roofed(q[0], b.max[1] - 0.3, q[2]);
        }
      }
      for (let i = 0; i <= 6 && ok; i++) {
        for (let k = 0; k <= 4 && ok; k++) {
          q[f.other] = u + (i / 6 - 0.5) * w;
          q[1] = y + (k / 4 - 0.5) * (h - 0.06);
          for (const d of [0.03, 0.12, 0.45]) {
            q[f.axis] = f.face + f.dir * d;
            if (hit(...q)) ok = false;
          }
          q[f.axis] = f.face - f.dir * 0.03;
          const back = hit(...q);
          if (!back || back.tex !== f.tex || back.b.glass) ok = false;
        }
      }
      if (!ok || (mural && (!open(p, f.axis, f.dir, 5) || !open([p[0], 1.6, p[2]], f.axis, f.dir, 5)))) continue;
      hung.push({ axis: f.axis, dir: f.dir, face: f.face, u, y, w, h, name, p });
      taken.push({ p, r: w / 2 });
      e.set(0, f.axis === 0 ? (f.dir * Math.PI) / 2 : f.dir > 0 ? 0 : Math.PI, 0, 'XYZ');
      const nrm = [0, 0, 0];
      nrm[f.axis] = f.dir;
      put(name, p, e, nrm, w, h, mural ? 0.9 : 1, /^(ivy|icicles|drips|rust)/.test(name) && rnd() < 0.5);
      n++;
    }
  }
  if (!pos.length) {
    texture.dispose();
    return null;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
  const mesh = new THREE.Mesh(geo, sketchToon({ map: texture, vertexColors: true, transparent: true, alphaTest: 0.04, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 }));
  mesh.name = 'dressing';
  mesh.receiveShadow = true;
  mesh.renderOrder = 1.6; // zemin boyalarının üstünde, mermi izlerinin altında
  mesh.matrixAutoUpdate = false;
  mesh.userData.ownMaterial = true;
  mesh.userData.textures = [texture];
  mesh.userData.count = { floor: laid.length, wall: hung.length, list: [...laid, ...hung], nailed };
  return mesh;
}
