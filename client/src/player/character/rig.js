import * as THREE from 'three';

// ======================================================================
// İskelet: kemik adları, dinlenme (bağlama) konumları ve iki kemikli ters kinematik.
// Dinlenme pozunda hiçbir kemik dönük değildir; kollar vücuttan ARM_A kadar açık sarkar.
// Karakter -Z'ye bakar, ayaklar y = 0'dadır (isabet kutuları: shared/constants.js HITBOX).
// ======================================================================

const NAMES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'armR', 'foreR', 'handR', 'fingR', 'armL', 'foreL', 'handL', 'fingL',
  'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL',
  'tail', 'pupils', 'lids', 'browR', 'browL', 'mouth', 'shout', 'dead',
];
/** Kemik numaraları: B.head, B.armR... */
export const B = Object.fromEntries(NAMES.map((n, i) => [n, i]));

const PARENT = {
  spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  armR: 'chest', foreR: 'armR', handR: 'foreR', fingR: 'handR',
  armL: 'chest', foreL: 'armL', handL: 'foreL', fingL: 'handL',
  thighR: 'hips', shinR: 'thighR', footR: 'shinR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL',
  tail: 'head', pupils: 'head', lids: 'head', browR: 'head', browL: 'head', mouth: 'head', shout: 'head', dead: 'head',
};

export const ARM_A = 0.44; // kolların dinlenme açısı (rad)
export const UPPER = 0.25;
export const FORE = 0.235;
export const THIGH = 0.35;
export const SHIN = 0.33;
export const ANKLE = 0.11;
export const HEAD_S = 1.1; // kafa parçaları HEAD_Y çevresinde bu kadar büyütülür (çizgi film oranı)
export const HEAD_Y = 1.4;
export const EYE = { x: 0.077, y: 1.512, z: -0.146, r: 0.066, sy: 1.22 };

/** Erkek / kız gövde ölçüleri ve kemiklerin dinlenme konumları */
export function rigFor(g) {
  const f = g === 'f';
  const sh = f ? 0.2 : 0.24; // omuz
  const hip = f ? 0.095 : 0.1;
  const s = Math.sin(ARM_A);
  const c = Math.cos(ARM_A);
  const Y = 1.215;
  const P = {
    hips: [0, 0.8, 0], spine: [0, 0.92, 0], chest: [0, 1.07, 0], neck: [0, 1.28, 0.005], head: [0, 1.35, 0.01],
    tail: [0, 1.62, 0.17], pupils: [0, EYE.y, EYE.z - EYE.r], lids: [0, EYE.y, EYE.z],
    browR: [0.08, 1.608, -0.18], browL: [-0.08, 1.608, -0.18], mouth: [0, 1.39, -0.17], shout: [0, 1.4, -0.17], dead: [0, EYE.y, -0.2],
  };
  for (const n of ['tail', 'pupils', 'lids', 'browR', 'browL', 'mouth', 'shout', 'dead']) {
    P[n] = [P[n][0] * HEAD_S, HEAD_Y + (P[n][1] - HEAD_Y) * HEAD_S, P[n][2] * HEAD_S];
  }
  for (const [k, x] of [['R', 1], ['L', -1]]) {
    P[`arm${k}`] = [x * sh, Y, 0];
    P[`fore${k}`] = [x * (sh + s * UPPER), Y - c * UPPER, 0];
    P[`hand${k}`] = [x * (sh + s * (UPPER + FORE)), Y - c * (UPPER + FORE), 0];
    P[`fing${k}`] = [x * (sh + s * (UPPER + FORE + 0.075)), Y - c * (UPPER + FORE + 0.075), 0];
    P[`thigh${k}`] = [x * hip, ANKLE + SHIN + THIGH, 0];
    P[`shin${k}`] = [x * hip, ANKLE + SHIN, 0];
    P[`foot${k}`] = [x * hip, ANKLE, 0];
  }
  return { g, f, sh, hip, shY: Y, pos: P };
}

/** Yeni kemik ağacı (her oyuncuya ayrı). bones[B.x] sırasıyla */
export function makeBones(rig) {
  const bones = NAMES.map((n) => {
    const b = new THREE.Bone();
    b.name = n;
    b.rest = new THREE.Vector3(...rig.pos[n]);
    b.position.copy(b.rest);
    return b;
  });
  for (const [n, p] of Object.entries(PARENT)) {
    const b = bones[B[n]];
    b.position.sub(bones[B[p]].rest);
    bones[B[p]].add(b);
  }
  for (const b of bones) b.off = b.position.clone(); // ebeveyne göre dinlenme konumu
  const skeleton = new THREE.Skeleton(
    bones,
    bones.map((b) => new THREE.Matrix4().makeTranslation(-b.rest.x, -b.rest.y, -b.rest.z)),
  );
  return { bones, skeleton };
}

const _x = new THREE.Vector3();
const _z = new THREE.Vector3();
const _y = new THREE.Vector3();
const _mt = new THREE.Matrix4();

/** d yönü + yaklaşık p yönünden dönüş (d tam tutulur, p dikleştirilir) */
export function basis(d, p, out) {
  _y.copy(d).normalize();
  _x.crossVectors(_y, p);
  if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0);
  _x.normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_mt.makeBasis(_x, _y, _z));
}

const _d = new THREE.Vector3();
const _pp = new THREE.Vector3();
const _e = new THREE.Vector3();
const _l = new THREE.Vector3();
const _u = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * İki kemikli ters kinematik: from'dan target'a uzan; dirsek / diz pole yönüne bükülür.
 * rest: { inv } dinlenme tabanının tersi (bkz. restBasis). upQ, loQ: karakter uzayında kemik dönüşleri.
 */
export function solveIK(from, target, a, b, pole, rest, upQ, loQ, elbow = _e) {
  _d.subVectors(target, from);
  let len = _d.length();
  const max = (a + b) * 0.9985;
  if (len > max) len = max;
  if (len < Math.abs(a - b) + 0.02) len = Math.abs(a - b) + 0.02;
  _d.normalize();
  _pp.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_pp.lengthSq() < 1e-6) _pp.set(0, 0, -1).addScaledVector(_d, _d.z);
  _pp.normalize();
  const cos = Math.min(1, Math.max(-1, (a * a + len * len - b * b) / (2 * a * len)));
  const sin = Math.sqrt(1 - cos * cos);
  elbow.copy(from).addScaledVector(_d, a * cos).addScaledVector(_pp, a * sin);
  _l.copy(from).addScaledVector(_d, len);
  // Üst kemik: from → dirsek, alt kemik: dirsek → hedef. Bükülme düzlemi ortak: deri burulmaz
  basis(_u.subVectors(elbow, from), _pp, upQ).multiply(rest.inv);
  basis(_l.sub(elbow), _pp, loQ).multiply(rest.inv);
}

/** Dinlenme pozundaki kemik yönü + bükülme yönü (tersi saklanır) */
export function restBasis(dir, pole) {
  return { inv: basis(new THREE.Vector3(...dir), new THREE.Vector3(...pole), new THREE.Quaternion()).invert() };
}

/** Çocuk kemiğin yerel dönüşü: ebeveyn ve kendi karakter uzayı dönüşünden */
export function setLocal(bone, parentQ, q) {
  bone.quaternion.copy(_q.copy(parentQ).invert()).multiply(q);
}
