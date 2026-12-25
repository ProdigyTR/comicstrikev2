// ======================================================================
// Harita rengi → yüzey tarifi
//
// Haritalar yalnızca renkli kutulardan oluşur; her haritanın `palette`i renklere isim verir
// (grass, wall, crate, leafA...). Bu dosya isimden hangi dokuyla boyanacağını ve hangi biçimde
// çizileceğini bulur. Fizik her zaman kutudur; biçim yalnızca görünümdür.
//
// tarif = {
//   tex:   doku katmanı (bkz. fx/Textures.js)
//   fit:   true → doku her yüze bir kez oturtulur (sandık, pencere, kapı)
//   scale: karo boyu (m), verilmezse dokunun kendi ölçeği
//   shape: 'box' | 'round' (köşeleri yuvarlak) | 'blob' (yaprak kümesi) | 'cyl' (silindir) | 'rock'
//   emit:  ışık yayar mı · light: yaydığı ışığın yarıçapı (m)
//   side:  yalnızca yan yüzler için farklı doku
//   color: rengi değiştir
// }
// ======================================================================

const GLOW = { tex: 'plain', emit: true, light: 6 };
const SIGN = { tex: 'plain', emit: true, light: 4.5 };
const CLOTH = { tex: 'fabric', shape: 'round' };
const LEAF = { tex: 'leaves', shape: 'blob' };

/** İsimden varsayılan tarif: sırayla ilk eşleşen kullanılır */
const RULES = [
  [/^(lamp|light|lantern|bulb|glow|ember|fire|flame|kor|star)/i, GLOW],
  [/^(led|screen(?!dark)|holo|neon|eye|emergency|exit)/i, SIGN],
  [/(leaf|leaves|foliage|hedge|bush|pine|canopy|tac|crown)/i, LEAF],
  [/^(plant\d?|reed|shrub|flower)/i, LEAF],
  [/(trunk|bark|palm|log(?!r))/i, { tex: 'wood' }],
  [/grass|meadow|moss/i, { tex: 'grass' }],
  [/(snow|wallcapsnow)/i, { tex: 'snow' }],
  [/(^ice|icicle|crystal|frozen)/i, { tex: 'ice' }],
  [/(hay|straw|thatch)/i, { tex: 'hay', shape: 'round' }],
  [/^cliff/i, { tex: 'rock', scale: 6 }],
  [/(rock|boulder|gravel)/i, { tex: 'rock', shape: 'rock' }],
  [/(sandbag)/i, CLOTH],
  [/(river|bed$|mud|dirt|path|trail|bank|soil|earth)/i, { tex: 'dirt' }],
  [/(sand|desert|dune)/i, { tex: 'sand' }],
  [/(shingle|roof|thatch)/i, { tex: 'shingle' }],
  [/(brick)/i, { tex: 'brick' }],
  [/(stone|cobble|castle|tower|fort|battlement|parapet)/i, { tex: 'stone' }],
  [/(asphalt|road|street)/i, { tex: 'asphalt' }],
  [/(paving|sidewalk|walk|pavement)/i, { tex: 'paving' }],
  [/(concrete|lot|joint|barrier)/i, { tex: 'concrete' }],
  [/(crate|pallet)/i, { tex: 'crate', fit: true }],
  [/(cardboard|carton)/i, { tex: 'plain' }],
  [/(plank|deck|fence|scaf|bridge|palisade|stake)/i, { tex: 'planks' }],
  [/(wood|desk|shelf|table|beam|post|cabinet|furniture|leg$|top$|frame)/i, { tex: 'wood' }],
  [/(window)/i, { tex: 'window', fit: true }],
  [/(door|gate)/i, { tex: 'door', fit: true }],
  [/(cont(ainer)?\d?$|corrugated|cargo)/i, { tex: 'corrugated' }],
  [/(barrel|drum|tank)/i, { tex: 'metal', shape: 'cyl' }],
  [/(tire|tyre|wheel)/i, { tex: 'plain', shape: 'cyl' }],
  [/(steel|metal|rust|junk|pipe|duct|machine|scrap|rail|locker|vend|belt|hull|trim)/i, { tex: 'metal' }],
  [/(tile|poolEdge|counter)/i, { tex: 'tile' }],
  [/(carpet|rug|felt)/i, { tex: 'carpet' }],
  [/(canvas|cloth|towel|sofa|mattress|blanket|pillow|curtain|tent|awning|sheet|flag|banner|lounger|raft)/i, { tex: 'fabric' }],
  [/(wall|house|plaster|bldg|b\d$|white|ceiling)/i, { tex: 'plaster' }],
  [/(floor)/i, { tex: 'planks' }],
];

const PLAIN = { tex: 'plain' };

/** Harita başına elle seçilen tarifler (kuraldan önce gelir) */
const OVERRIDES = {
  city: {
    ground: { tex: 'asphalt', color: '#8d92a6' },
    sidewalk: { tex: 'paving' },
    wall: { tex: 'brick' },
    wallCap: { tex: 'stone' },
    roof: { tex: 'shingle', color: '#7c4a55' },
    window: { tex: 'window', fit: true, color: '#5b86b8' },
    shop: { tex: 'shopwindow', fit: true, color: '#5fa3c4' },
    door: { tex: 'door', fit: true, color: '#8d5a35' },
    b1: { tex: 'plaster' }, b2: { tex: 'brick' }, b3: { tex: 'plaster' }, b4: { tex: 'brick' }, b5: { tex: 'plaster' }, b6: { tex: 'plaster' },
    sand: { tex: 'fabric', shape: 'round', color: '#cdb27c' },
    concrete: { tex: 'concrete' },
    gold: { tex: 'plain' }, line: PLAIN, red: PLAIN, blue: PLAIN,
    lamp: { ...GLOW, light: 5 },
    car1: { tex: 'plain', shape: 'car', stripe: '#fff3dc' }, car2: { tex: 'plain', shape: 'car' },
    carGlass: { tex: 'shopwindow', fit: true, shape: 'round', color: '#7fb9d6' },
    tire: { tex: 'plain', shape: 'cyl', color: '#403b45' },
    skyline: { tex: 'facade' },
  },
  pool: {
    grass: { tex: 'grass' },
    tile: { tex: 'tile' }, tile2: { tex: 'tile', scale: 1.2 }, poolFloor: { tex: 'tile', scale: 1.4 }, poolEdge: { tex: 'tile', scale: 1.2 },
    wall: { tex: 'plaster' }, wallCap: { tex: 'shingle' },
    house: { tex: 'plaster' }, house2: { tex: 'planks' }, roof: { tex: 'shingle', color: '#7b5a86' },
    lounger: { tex: 'fabric', shape: 'round' }, lounger2: { tex: 'fabric', shape: 'round' }, raft: { tex: 'plain', shape: 'round' },
    towel: { tex: 'fabric' }, board: PLAIN, metal: { tex: 'metal' },
    palm: { tex: 'wood', shape: 'cyl' }, leaf: { ...LEAF }, hedge: LEAF, hedgeTop: LEAF,
    bar: { tex: 'planks' }, slide: { tex: 'plain' }, cabin: { tex: 'planks' }, cabinDoor: { tex: 'planks' }, planter: { tex: 'stone', scale: 2 },
    red: PLAIN, blue: PLAIN,
  },
  frost: {
    snow: { tex: 'snow' }, snow2: { tex: 'snow', shape: 'round' }, ice: { tex: 'ice', color: '#8fd0ea' }, ice2: { tex: 'ice', color: '#7cc9ea' }, deep: { tex: 'ice', color: '#5b9cc6' },
    wall: { tex: 'stone', scale: 5, color: '#a9cdee' }, wallCap: { tex: 'snow' }, fort: { tex: 'stone' }, fortTop: { tex: 'snow' }, igloo: { tex: 'stone', scale: 2.2 },
    pine: { tex: 'leaves', shape: 'blob' }, trunk: { tex: 'wood', shape: 'cyl' }, log: { tex: 'planks', scale: 2.6 }, logRoof: { tex: 'shingle' },
    cat: { tex: 'plain', shape: 'car', stripe: '#fff3dc', axle: 0.8 }, catDark: { tex: 'metal' }, glass: { tex: 'shopwindow', fit: true }, red: PLAIN, blue: PLAIN, flag: PLAIN,
  },
  scrap: {
    dirt: { tex: 'dirt' }, dirt2: { tex: 'sand' }, concrete: { tex: 'concrete' }, concrete2: { tex: 'concrete' }, metal: { tex: 'metal' }, dark: { tex: 'metal' },
    rust: { tex: 'metal' }, yellow: { tex: 'metal' }, wall: { tex: 'corrugated' }, wallCap: { tex: 'metal' },
    ware: { tex: 'planks', scale: 2.6 }, wareRoof: { tex: 'shingle' }, office: { tex: 'corrugated' }, officeRoof: { tex: 'shingle' },
    pipe: { tex: 'metal', shape: 'round' }, pipe2: { tex: 'metal', shape: 'round' }, scaf: { tex: 'planks' },
    junk: { tex: 'metal', scale: 1.4 }, junk2: { tex: 'corrugated', scale: 1.4 }, tire: { tex: 'plain', shape: 'cyl', color: '#403b45' },
    car1: { tex: 'metal', shape: 'car', axle: 0.72, broken: true }, car2: { tex: 'metal', shape: 'car', axle: 0.72, broken: true }, glass: { tex: 'shopwindow', fit: true, shape: 'round' }, cont: { tex: 'corrugated' },
  },
  sniper: {
    ground: { tex: 'dirt' }, ground2: { tex: 'dirt' }, path: { tex: 'sand' }, wall: { tex: 'stone' }, cap: { tex: 'stone' },
    sand: { tex: 'fabric', shape: 'round' }, sand2: { tex: 'fabric', shape: 'round' }, wood: { tex: 'planks' }, roof: { tex: 'shingle' }, plaster: { tex: 'plaster' },
    red: { tex: 'fabric' }, blue: { tex: 'fabric' }, grass: { tex: 'grass' },
  },
  station: {
    floor: { tex: 'tech', scale: 5, color: '#8c94bd' }, floor2: { tex: 'metal', color: '#6f79a8' }, floorMid: { tex: 'tech', scale: 5, color: '#a9b2d6' }, hull: { tex: 'panel', color: '#d3daee' }, hull2: { tex: 'panel', color: '#8f9bd0' }, trim: { tex: 'metal', color: '#e8a04c' },
    panel: { tex: 'tech', scale: 2.4 }, panel2: { tex: 'tech', scale: 2.4 }, deck: { tex: 'tech' }, space: PLAIN, star: { tex: 'plain', emit: true },
    hazard: { tex: 'panel' }, dark: { tex: 'metal' }, accent: { tex: 'panel' }, screenDark: { tex: 'plain', emit: true }, core: { ...GLOW, light: 9 },
    tank: { tex: 'metal', shape: 'cyl' }, cargo: { tex: 'corrugated' }, cargo2: { tex: 'corrugated' }, cargo3: { tex: 'corrugated' },
    plant: LEAF, plant2: LEAF, planter: { tex: 'metal' }, grow: { ...GLOW, light: 5 }, bunk: { tex: 'fabric' }, sheet: { tex: 'fabric', shape: 'round' }, locker: { tex: 'metal' }, glass: PLAIN,
    red: PLAIN, blue: PLAIN,
  },
  office: {
    carPaint: { tex: 'plain', shape: 'car', axle: 0.75, lamps: false },
    brick: { tex: 'brick' }, mortar: { tex: 'brick' }, white: { tex: 'plaster', scale: 6 }, white2: { tex: 'plaster', scale: 6 }, floor: { tex: 'planks' }, plank: { tex: 'planks' },
    tile: { tex: 'tile' }, tile2: { tex: 'tile' }, kitchenFloor: { tex: 'tile' }, desk: { tex: 'wood' }, deskSide: { tex: 'wood' }, divider: { tex: 'fabric' },
    monitor: PLAIN, chair: { tex: 'fabric', shape: 'round' }, red: PLAIN, redWall: { tex: 'brick' }, cabinet: { tex: 'wood' }, sofa: { tex: 'fabric', shape: 'round' }, sofa2: { tex: 'fabric', shape: 'round' },
    ceiling: { tex: 'concrete' }, plant: LEAF, plant2: LEAF, pot: { tex: 'plain', shape: 'cyl' }, counter: { tex: 'tile' }, countertop: { tex: 'plain' }, ac: { tex: 'metal' }, duct: { tex: 'metal' },
    lamp: { ...GLOW, light: 5.5 }, tv: PLAIN, glass: PLAIN, tableTennis: PLAIN, felt: { tex: 'carpet' }, teamR: PLAIN, teamB: PLAIN, paint: PLAIN, trunk: { tex: 'wood', shape: 'cyl' },
    solar: { tex: 'tile', scale: 1.1 }, billboard: { tex: 'planks' },
  },
  giant: {
    floor: { tex: 'planks', scale: 9 }, plank: { tex: 'wood', scale: 6 }, wall: { tex: 'wallpaper', scale: 9, color: '#9fc9d8' }, wall2: { tex: 'wallpaper', scale: 9, color: '#e8d3a2' }, skirting: { tex: 'wood', scale: 5 },
    leg: { tex: 'wood', scale: 4 }, top: { tex: 'planks', scale: 6 }, shelf: { tex: 'wood', scale: 5 },
    book1: { tex: 'fabric' }, book2: { tex: 'fabric' }, book3: { tex: 'fabric' }, book4: { tex: 'fabric' }, pages: { tex: 'pages' },
    mug: { tex: 'plain', shape: 'cyl' }, mug2: { tex: 'plain', shape: 'cyl' }, coffee: { tex: 'plain', shape: 'cyl' }, pencil: { tex: 'wood', shape: 'round' }, eraser: { tex: 'plain', shape: 'round' },
    red: { tex: 'plain', shape: 'round' }, blue: { tex: 'plain', shape: 'round' }, yellow: { tex: 'plain', shape: 'round' }, green: { tex: 'plain', shape: 'round' }, orange: { tex: 'plain', shape: 'round' }, purple: { tex: 'plain', shape: 'round' },
    mattress: { tex: 'fabric', shape: 'round', scale: 4 }, blanket: { tex: 'fabric', shape: 'round', scale: 5 }, blanket2: { tex: 'fabric', shape: 'round', scale: 5 }, pillow: { tex: 'fabric', shape: 'round', scale: 4 },
    sofa: { tex: 'fabric', shape: 'round', scale: 5 }, sofa2: { tex: 'fabric', shape: 'round', scale: 5 }, rug: { tex: 'carpet', scale: 5 }, rug2: { tex: 'carpet', scale: 5 },
    cardboard: { tex: 'plain', color: '#cf9a5e' }, cardboard2: { tex: 'plain' }, duck: { tex: 'plain', shape: 'blob' }, beak: { tex: 'plain', shape: 'round' }, rail: { tex: 'metal' }, sleeper: { tex: 'wood' }, curtain: { tex: 'corrugated', scale: 5 }, lamp: { ...GLOW, light: 12 },
  },
  neoist: {
    asphalt: { tex: 'asphalt' }, asphalt2: { tex: 'asphalt' }, walk: { tex: 'paving' }, line: PLAIN, bound: { tex: 'facade' }, bound2: { tex: 'facade' }, bldg: { tex: 'panel', color: '#6a5aa8' }, bldg2: { tex: 'plaster' },
    roof: { tex: 'tech' }, roofTop: { tex: 'tech' }, trim: { tex: 'metal' }, fWall: { tex: 'brick' }, fWall2: { tex: 'brick' }, fFloor: { tex: 'concrete' }, fRoof: { tex: 'corrugated' },
    hazard: PLAIN, belt: { tex: 'metal' }, pink: { ...SIGN, light: 7 }, teal: { ...SIGN, light: 7 }, yellow: { ...SIGN, light: 6 }, violet: { ...SIGN, light: 6 }, eye: SIGN, glass: PLAIN,
    red: PLAIN, blue: PLAIN, car: { tex: 'plain', shape: 'car', axle: 0.75 }, car2: { tex: 'plain', shape: 'car', axle: 0.75, stripe: '#ffd9ec' }, vend: { tex: 'metal' }, vend2: { tex: 'plain', emit: true, light: 3 },
  },
  archery: {
    grass: { tex: 'grass' }, grass2: { tex: 'grass' }, dirt: { tex: 'dirt' }, dirt2: { tex: 'dirt' }, stone: { tex: 'stone' }, stone2: { tex: 'stone' }, stoneDark: { tex: 'stone' },
    wood: { tex: 'planks', scale: 1.8 }, wood2: { tex: 'planks' }, darkWood: { tex: 'wood' }, canvas: { tex: 'fabric' }, riverBed: { tex: 'dirt' }, bank: { tex: 'dirt' },
    trunk: { tex: 'wood', shape: 'cyl' }, red: { tex: 'fabric' }, blue: { tex: 'fabric' }, white: { tex: 'fabric' }, ember: { ...GLOW, light: 6 },
  },
};

/** Renk (küçük harf hex) → tarif sözlüğü. Haritanın paletinden bir kez kurulur. */
export function materialTable(map) {
  const table = new Map();
  const own = OVERRIDES[map.id] ?? {};
  const put = (hex, name) => {
    if (typeof hex !== 'string') return;
    const key = hex.toLowerCase();
    if (table.has(key)) return;
    let spec = own[name];
    if (!spec) spec = RULES.find(([re]) => re.test(name))?.[1] ?? PLAIN;
    table.set(key, { name, ...spec });
  };
  for (const [name, v] of Object.entries(map.palette ?? {})) for (const hex of [].concat(v)) put(hex, name);
  return (hex) => table.get(String(hex).toLowerCase()) ?? guess(hex);
}

// Palette adı olmayan renk (tünel, tekil parça): lamba rengi ışır, gerisi düz boya
function guess(hex) {
  const h = String(hex).toLowerCase();
  if (h === '#fff3b0' || h === '#fff7d6' || h === '#fffbe8') return { name: 'lamp', ...GLOW };
  if (['#7f8c8d', '#5c677d', '#6c757d', '#4a4e69', '#90a4ae'].includes(h)) return { name: 'tunnel', tex: 'concrete' };
  return { name: '', ...PLAIN };
}

/** Haritaya özgü ışık ve gökyüzü */
export const MOODS = {
  default: { sun: '#ffe6bd', sunI: 2.41, dir: [30, 60, 18], sky: '#c3d9f7', ground: '#c2a68c', hemi: 2.26, fog: '#cfe6f2', near: 50, far: 190, rim: '#dff1ff' },
  city: { sun: '#ffe2b0', sunI: 2.46, dir: [34, 56, 20], fog: '#d6e8ee' },
  pool: { sun: '#ffeab8', sunI: 2.63, dir: [26, 62, 20], sky: '#bfe3ff', fog: '#c8ecf5' },
  frost: { sun: '#fff0d8', sunI: 1.96, dir: [-34, 46, 22], sky: '#bcd6ff', ground: '#aebbe0', hemi: 2.44, fog: '#dcecf8' },
  scrap: { sun: '#ffd08a', sunI: 2.63, dir: [38, 44, 16], sky: '#e4cfc4', ground: '#c09a72', hemi: 2.03, fog: '#f6d9a4' },
  sniper: { sun: '#ffe1a8', sunI: 2.52, dir: [36, 52, 14], sky: '#cfdcf0', fog: '#efe2c2' },
  station: { night: 1, sun: '#e4e8ff', sunI: 1.5, dir: [20, 60, 26], sky: '#aebfe8', ground: '#8d8fb8', hemi: 2.44, fog: '#2a3158', far: 150, rim: '#9fc4ff' },
  office: { sun: '#ffe3b5', sunI: 1.90, dir: [34, 46, 24], sky: '#e3e6f4', ground: '#cbb49a', hemi: 2.67, fog: '#dfeaf0' },
  giant: { sun: '#ffdca6', sunI: 1.68, dir: [-10, 44, 34], sky: '#f1e6da', ground: '#c9a98a', hemi: 2.44, fog: '#eadfc9', far: 220 },
  neoist: { night: 1, sun: '#cdb4ff', sunI: 1.5, dir: [-26, 54, 24], sky: '#a9a0e6', ground: '#8a6f9e', hemi: 2.7, fog: '#5b4a9a', far: 160, rim: '#ff9fd8' },
  archery: { sun: '#ffcf87', sunI: 2.80, dir: [40, 42, 18], sky: '#d5cdea', ground: '#c79c6a', hemi: 2.03, fog: '#f7d6a2', rim: '#ffe7c2' },
};
export const moodOf = (map) => ({ ...MOODS.default, ...(MOODS[map.id] ?? {}) });
