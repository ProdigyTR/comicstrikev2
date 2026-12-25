import * as THREE from 'three';
import { TEAMS, TEAM_INFO, FLAG_STATE, CTF } from '@comic-strike/shared/constants.js';
import { buildModel, sketch } from './Toon.js';

const _q = new THREE.Vector3();

const CW = 1.15; // kumaş boyu
const CH = 0.72;

/** Elle boyanmış bayrak kumaşı: kıvrım gölgeleri, kenar dikişi, takım amblemi */
function clothTexture(color, team) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const g = c.getContext('2d');
  const base = new THREE.Color(color);
  const hex = (k, to) => `#${base.clone().lerp(new THREE.Color(to), k).getHexString()}`;
  g.fillStyle = hex(0, '#fff');
  g.fillRect(0, 0, 512, 320);
  for (let i = 0; i < 5; i++) {
    const x = 60 + i * 104;
    g.fillStyle = hex(0.22, i % 2 ? '#3a2a55' : '#fff3d0');
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 34, 90, x - 26, 210, x + 12, 320);
    g.lineTo(x + 46, 320);
    g.bezierCurveTo(x + 16, 210, x + 66, 90, x + 30, 0);
    g.fill();
  }
  g.lineJoin = 'round';
  g.fillStyle = '#fff6e0';
  g.strokeStyle = '#3a2a35';
  g.lineWidth = 12;
  g.beginPath();
  if (team === 'red') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 46 : 104;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(256 + Math.cos(a) * r, 166 + Math.sin(a) * r);
    }
  } else for (const [x, y] of [[286, 54], [186, 176], [248, 176], [222, 276], [334, 142], [268, 142], [306, 54]]) g.lineTo(x, y);
  g.closePath();
  g.fill();
  g.stroke();
  g.lineWidth = 16;
  g.strokeRect(6, 6, 500, 308);
  g.setLineDash([16, 13]);
  g.lineWidth = 5;
  g.strokeStyle = '#fff6e0';
  g.strokeRect(26, 26, 460, 268);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Yukarı doğru solan, içinden halkalar geçen ışık sütunu */
const beamMaterial = (color) => new THREE.ShaderMaterial({
  uniforms: { uC: { value: new THREE.Color(color) }, uTime: sketch.uTime },
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform vec3 uC; uniform float uTime; varying vec2 vU;
    void main() {
      float r = fract( vU.y * 7.0 - uTime * 0.7 );
      float ring = smoothstep( 0.0, 0.08, r ) * ( 1.0 - smoothstep( 0.1, 0.35, r ) );
      gl_FragColor = vec4( mix( uC, vec3( 1.0 ), ring * 0.4 ), ( 0.16 + ring * 0.2 ) * pow( 1.0 - vU.y, 1.3 ) );
      #include <colorspace_fragment>
    }`,
});

/**
 * Bayrak kapmaca (CTF) görselleri: her takımın üssünde zemin halkası, dalgalanan bayrak
 * ve bayrağın yerini her yerden belli eden ışık sütunu. Bayrak taşınırken taşıyıcının sırtında durur.
 */
export class Flags {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'flags';
    this.group.visible = false;
    scene.add(this.group);
    this.items = null;
    this.t = 0;
  }

  /** bases: { red:[x,y,z], blue:[x,y,z] } veya null (CTF değil) */
  setup(bases) {
    this.clear();
    if (!bases) return;
    this.items = {};
    for (const team of TEAMS) {
      const color = TEAM_INFO[team].color;
      const b = bases[team];
      // Üs: zemin halkası + kaide (dekor, fizik yok)
      const base = new THREE.Group();
      base.position.set(b[0], b[1] - 0.08, b[2]);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(CTF.CAPTURE_RADIUS - 0.18, CTF.CAPTURE_RADIUS, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(CTF.CAPTURE_RADIUS - 0.18, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.05;
      const pedestal = buildModel([
        { g: new THREE.CylinderGeometry(0.5, 0.62, 0.12, 20), c: '#cfc6c0', tex: 'stone', dense: 6, p: [0, 0.06, 0] },
        { g: new THREE.CylinderGeometry(0.36, 0.44, 0.1, 20), c: '#efe6da', tex: 'stone', dense: 6, p: [0, 0.16, 0] },
        { g: new THREE.TorusGeometry(0.42, 0.035, 8, 24), c: color, r: [Math.PI / 2, 0, 0], p: [0, 0.12, 0], gloss: 0.5 },
      ], { width: 0.016 });
      base.add(ring, disc, pedestal);
      this.group.add(base);

      // Bayrak: direk + dalgalanan kumaş + tepe topu
      const flag = new THREE.Group();
      const pole = buildModel([
        { g: new THREE.CylinderGeometry(0.034, 0.042, 2.35, 10), c: '#8a5a34', tex: 'wood', dense: 6, p: [0, 1.17, 0] },
        { g: new THREE.SphereGeometry(0.075, 12, 9), c: '#ffcf4a', p: [0, 2.4, 0], gloss: 0.8 },
        { g: new THREE.ConeGeometry(0.045, 0.16, 10), c: '#ffcf4a', p: [0, 2.52, 0], gloss: 0.8 },
        { g: new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10), c: '#ffcf4a', p: [0, 2.26, 0], gloss: 0.8 },
        { g: new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10), c: '#ffcf4a', p: [0, 1.5, 0], gloss: 0.8 },
      ], { width: 0.009 });
      const clothGeo = new THREE.PlaneGeometry(CW, CH, 14, 2);
      clothGeo.translate(CW / 2, 0, 0);
      const cloth = new THREE.Mesh(clothGeo, new THREE.MeshBasicMaterial({ map: clothTexture(color, team), side: THREE.DoubleSide }));
      cloth.position.set(0.04, 1.88, 0);
      flag.add(pole, cloth);
      this.group.add(flag);

      // Işık sütunu: haritanın her yerinden bayrağın nerede olduğu görünür
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 40, 12, 1, true),
        beamMaterial(color),
      );
      beam.position.y = 20;
      beam.renderOrder = 5;
      const beamHolder = new THREE.Group();
      beamHolder.add(beam);
      this.group.add(beamHolder);

      flag.position.set(b[0], b[1] - 0.05, b[2]);
      beamHolder.position.copy(flag.position);
      this.items[team] = { base, flag, cloth, clothGeo, beamHolder, state: FLAG_STATE.BASE, carrier: '', pos: [...b], basePos: b };
    }
    this.group.visible = true;
  }

  /** Snapshot: [[state, carrierId, x, y, z] (red), [...] (blue)] */
  setState(list) {
    if (!this.items) return;
    TEAMS.forEach((team, i) => {
      const f = this.items[team];
      const [state, carrier, x, y, z] = list[i];
      f.state = state;
      f.carrier = carrier;
      f.pos = [x, y, z];
    });
  }

  /** carrierRoot(id): taşıyıcının sahnedeki kök nesnesi (uzak oyuncu) ya da null; myId: yerel oyuncu */
  update(dt, carrierRoot, myId) {
    if (!this.items) return;
    this.t += dt;
    for (const team of TEAMS) {
      const f = this.items[team];
      const { flag, beamHolder } = f;
      flag.visible = true;
      beamHolder.visible = true;
      flag.rotation.set(0, 0, 0);
      flag.scale.setScalar(1);
      if (f.state === FLAG_STATE.CARRIED) {
        if (f.carrier === myId) {
          // Bayrak bende: birinci şahısta göstermiyoruz (HUD söyler)
          flag.visible = false;
          beamHolder.visible = false;
        } else {
          const root = carrierRoot(f.carrier);
          if (root && root.visible) {
            // Sırtında, hafif eğik
            _q.set(0.18, 0.55, 0.28).applyAxisAngle(THREE.Object3D.DEFAULT_UP, root.rotation.y);
            flag.position.copy(root.position).add(_q);
            flag.rotation.set(0.25, root.rotation.y + Math.PI / 2, 0);
            flag.scale.setScalar(0.75);
          } else flag.position.set(f.pos[0], f.pos[1] + 0.6, f.pos[2]);
        }
      } else if (f.state === FLAG_STATE.DROPPED) {
        flag.position.set(f.pos[0], f.pos[1] - 0.05, f.pos[2]);
        flag.rotation.z = 0.5; // yere düşmüş gibi eğik
      } else {
        flag.position.set(f.basePos[0], f.basePos[1] - 0.05, f.basePos[2]);
      }
      beamHolder.position.set(flag.position.x, f.state === FLAG_STATE.CARRIED ? flag.position.y + 1.5 : flag.position.y, flag.position.z);
      // Kumaş dalgalanması
      const pos = f.clothGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = Math.abs(pos.getY(i));
        pos.setZ(i, Math.sin(x * 5 - this.t * 7 + y * 1.5 + (team === 'red' ? 0 : 1.7)) * 0.1 * x);
      }
      pos.needsUpdate = true;
    }
  }

  clear() {
    if (!this.items) return;
    for (const f of Object.values(this.items)) {
      for (const o of [f.base, f.flag, f.beamHolder]) {
        this.group.remove(o);
        o.traverse((m) => {
          if (m.geometry) m.geometry.dispose();
          m.material?.map?.dispose();
        });
      }
    }
    this.items = null;
    this.group.visible = false;
  }
}
