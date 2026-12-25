import * as THREE from 'three';
import { WEAPONS } from '@comic-strike/shared/constants.js';
import { worldWeapon } from '../player/weaponModels.js';

const W = 192; // ikon dokusu (CSS'te ~3 kat küçük gösterilir: keskin kalsın)
const H = 64;

// Render hedefi doğrusal renk uzayında; ekrana sRGB olarak çevirmek için tablo
const SRGB = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB[i] = Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
}

/** Kutuya sadece görünen, el / kol / kontur olmayan ağları kat */
export function solidBounds(root, box = new THREE.Box3()) {
  const b = new THREE.Box3();
  box.makeEmpty();
  root.updateMatrixWorld(true);
  const walk = (o) => {
    if (!o.visible || o.userData.hand || o.name === 'ink') return;
    if (o.isMesh) {
      o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
      box.union(b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    }
    o.children.forEach(walk);
  };
  walk(root);
  return box;
}

/**
 * Öldürme akışındaki silah resimleri: silahların sade (dünya) modelleri yandan, bir kez çizilip PNG'ye çevrilir.
 * { silahId: dataURL } döner; nesne hemen döner, resimler tarayıcı boş kaldıkça tek tek dolar (açılış beklemez).
 * İkinci ve sonraki parametreler eski çağrılarla uyum içindir, kullanılmaz (dünya modellerinde el ve kol yoktur).
 */
export function makeWeaponIcons(renderer) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff6e4', '#9a8f7c', 2.6));
  const sun = new THREE.DirectionalLight('#ffffff', 1.2);
  sun.position.set(3, 4, 1);
  scene.add(sun);
  // Kamera +X'ten bakar: namlu (-Z) ekranın sağına düşer (öldüren → ölen yönünde)
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
  cam.position.set(5, 0, 0);
  cam.lookAt(0, 0, 0);
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 });

  const buf = new Uint8Array(W * H * 4);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(W, H);
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  const out = {};

  const prevColor = new THREE.Color();
  const draw = async (id) => {
    const prevTarget = renderer.getRenderTarget();
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(prevColor);
    renderer.setClearColor(0x000000, 0);
    const model = worldWeapon(id).object;
    // Yay ve bombalar: yandan en tanınır duruşları
    if (id === 'bow') model.rotation.x = Math.PI / 2;
    if (WEAPONS[id].cat === 'grenade') model.rotation.set(0, 0.35, id === 'mine' ? 0.5 : 0);
    scene.add(model);
    solidBounds(model, box);
    box.getSize(size);
    box.getCenter(center);
    model.position.sub(center);
    // Ekranda yatay eksen Z (silah boyu), dikey eksen Y
    const aspect = W / H;
    const half = Math.max(size.z / 2, (size.y / 2) * aspect) * 1.08 + 0.008;
    cam.left = -half;
    cam.right = half;
    cam.top = half / aspect;
    cam.bottom = -half / aspect;
    cam.updateProjectionMatrix();

    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    scene.remove(model);
    // Eşzamansız okuma: ekran kartını beklemek ana akışı 30-50 ms kilitliyordu
    const read = renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H, buf);
    const gl = renderer.getContext();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); // bu arada başka biri piksel okursa kendi hedefine yazsın
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevColor, prevAlpha);
    await read;
    // Y eksenini çevir + sRGB
    for (let y = 0; y < H; y++) {
      const src = (H - 1 - y) * W * 4;
      const dst = y * W * 4;
      for (let x = 0; x < W * 4; x += 4) {
        img.data[dst + x] = SRGB[buf[src + x]];
        img.data[dst + x + 1] = SRGB[buf[src + x + 1]];
        img.data[dst + x + 2] = SRGB[buf[src + x + 2]];
        img.data[dst + x + 3] = buf[src + x + 3];
      }
    }
    ctx.putImageData(img, 0, 0);
    out[id] = canvas.toDataURL('image/png');
  };

  const ids = Object.keys(WEAPONS);
  const idle = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 1500 }) : (fn) => setTimeout(fn, 60);
  const next = async () => {
    try {
      await draw(ids.shift());
    } catch (err) {
      console.warn('Silah ikonu çizilemedi', err);
    }
    if (ids.length) idle(next);
    else rt.dispose();
  };
  idle(next);
  return out;
}
