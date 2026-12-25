import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { MAPS, DEFAULT_MAP } from '@comic-strike/shared/maps.js';
import { Renderer } from './core/Renderer.js';
import { Input } from './core/Input.js';
import { Sfx } from './core/Audio.js';
import { Physics } from './world/Physics.js';
import { buildMap, disposeMap } from './world/MapBuilder.js';
import { Network } from './net/Network.js';
import { HUD } from './ui/HUD.js';
import { Menu } from './ui/Menu.js';
import { loadSettings } from './ui/settings.js';
import { Game } from './Game.js';
import { Chat } from './ui/Chat.js';
import { Vote } from './ui/Vote.js';
import { makeWeaponIcons } from './ui/weaponIcons.js';
import { sketch } from './fx/Toon.js';
import { initI18n } from './i18n.js';

async function boot() {
  const settings = loadSettings();
  initI18n(settings.lang); // yazılar seçili dile çevrilsin (sonradan eklenenler de)
  const canvas = document.getElementById('game');
  const view = new Renderer(canvas, settings);

  // Çizgi roman fontu tabelalarda ve canvas yazılarında da kullanılıyor: harita kurulmadan yüklensin (en fazla 1.5 sn)
  const font = Promise.race([document.fonts.load('40px Bangers'), new Promise((r) => setTimeout(r, 1500))]).catch(() => null); // yoksa Impact
  await Promise.all([RAPIER.init(), font]);
  const physics = new Physics();
  // Harita yükleyici: maç/lobi haritası değişince eskisini kaldırıp yenisini kurar
  const world = {
    id: null,
    group: null,
    get map() {
      return MAPS[this.id];
    },
    load(id) {
      if (!MAPS[id]) id = DEFAULT_MAP;
      if (id === this.id) return;
      if (this.group) disposeMap(this.group, view.scene, physics);
      this.id = id;
      this.group = buildMap(MAPS[id], view.scene, physics);
      const { mood, volume, grass } = this.group.userData;
      view.onLit = grass?.setLit; // çimenin rengi ışığa uysun
      view.setMood(mood, MAPS[id]);
      this.volume = volume;
      view.refreshShadows(); // statik gölge haritası yeni harita için bir kez çizilsin
      physics.step();
    },
    /** Haritadaki hareketli tren (yoksa undefined) */
    get train() {
      return this.group?.userData.train;
    },
    /** Harita düzenekleri (yoksa undefined) */
    get gadgets() {
      return this.group?.userData.gadgets;
    },
  };
  world.load(DEFAULT_MAP);

  // Boya programları (shader) ekran kartında hep birlikte derlensin: ilk karede tek tek beklenirse sayfa saniyelerce donar
  const shaders = [[view.scene, view.camera], [view.paper.scene, view.paper.camera]].map(([s, c]) => view.renderer.compileAsync(s, c));
  await Promise.race([Promise.all(shaders), new Promise((r) => setTimeout(r, 8000))]).catch(() => null);

  const input = new Input(canvas);
  const sfx = new Sfx();
  sfx.setVolume(settings.volume);
  sfx.ears = view.camera; // sesin sağ / sol yönü
  const hud = new HUD();
  const net = new Network();
  const game = new Game({ view, physics, input, sfx, hud, net, settings, world });
  game.effects.camera = view.camera;
  game.effects.surfaceAt = (p, n) => world.group.userData.surfaceAt?.(p, n);
  game.effects.dropTo = (p, max) => {
    const hit = physics.raycast({ x: p.x, y: p.y + 0.12, z: p.z }, { x: 0, y: -1, z: 0 }, max + 0.12, game.local.collider);
    return hit ? hit.point.y : null;
  };
  const menu = new Menu({ net, game, input, sfx, settings, view });
  new Chat({ net, input, game, hud });
  new Vote({ net, game, hud });
  // Öldürme akışındaki silah resimleri: oyunun kendi modellerinden bir kez çizilir
  try {
    hud.setWeaponIcons(makeWeaponIcons(view.renderer));
  } catch (err) {
    console.warn('Silah ikonları oluşturulamadı', err);
  }
  menu.show('main');
  window.__comic = { game, menu, view }; // tarayıcı konsolundan hata ayıklamak için

  // Ana döngü
  let last = performance.now();
  let orbit = 0;
  const feet = new THREE.Vector3();
  const here = new THREE.Vector4(0, 0, 0, 1);
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game.active) {
      physics.step();
      game.update(dt);
    } else {
      // Menü arkasında haritanın üzerinde yavaşça dönen kamera
      orbit += dt * 0.06;
      const b = world.map.bounds;
      view.camera.position.set(Math.sin(orbit) * b.x * 0.9, 19, Math.cos(orbit) * b.z * 0.85);
      view.camera.rotation.set(0, 0, 0);
      view.camera.lookAt(0, 2, 0);
    }
    // Çimen ve eldeki silah bulunulan yerin ışığını alır
    const cam = view.camera.position;
    world.group.userData.motion?.update(dt, game.active ? game.effects : null, cam);
    if (game.active) world.group.userData.grass?.follow(feet.set(cam.x, cam.y - 1.6, cam.z));
    world.volume?.sample(cam.x, cam.y, cam.z, here);
    sketch.uViewLight.value.lerp(here, Math.min(1, dt * 8));
    view.render(game.active ? game.weapon : null, dt);
    input.endFrame();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  const m = document.getElementById('loading-msg');
  if (m) m.textContent = `Hata: ${err.message}`;
});
