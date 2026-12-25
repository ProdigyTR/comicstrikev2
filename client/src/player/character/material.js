import * as THREE from 'three';
import { TEAM_INFO, CHARACTERS } from '@comic-strike/shared/constants.js';
import { SKIN_TONES, accentFor, cleanLook } from '@comic-strike/shared/looks.js';
import { partsMaterial, sketchOutline } from '../../fx/Toon.js';
import { T, PALETTE_SIZE } from './build.js';
import { decalTexture, DECAL_W, DECAL_H } from './decals.js';

// ======================================================================
// Karakter boyası: köşedeki palet yuvası (aTag) → oyuncunun renk listesi (uPal).
// Bütün oyuncular aynı shader programını paylaşır; sadece uniform değerleri farklıdır.
// uFx: x donma · y yanma · z zehir · w doğuş kalkanı      uFlash: vurulma parlaması (rgb, güç)
// ======================================================================

const VERT = /* glsl */ `
  uniform vec3 uPal[ ${PALETTE_SIZE} ];
  attribute float aTag; // palet yuvası + 16 (kıyafet çizimleri) / + 32 (kuru kafa) / + 48 (yüz)
  varying float vDec;
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec4 uFx;
  uniform vec4 uFlash;
  uniform sampler2D uDecal;
  varying float vDec;
`;

// Elle çizilmiş kıvrım, dikiş ve taramalar: dinlenme pozunda önden / arkadan izdüşüm (bkz. decals.js)
const FRAG_DECAL = /* glsl */ `
  #include <alphamap_fragment>
  if ( vDec > 0.5 ) {
    float half2 = vDec > 2.5 ? 0.0 : ( vDec > 1.5 ? 0.5 : step( 0.0, vSkObjN.z ) * 0.5 );
    vec2 duv = vec2( clamp( vSkObj.x / ${DECAL_W.toFixed(2)} + 0.5, 0.002, 0.998 ) * 0.5 + half2, vSkObj.y / ${DECAL_H.toFixed(2)} );
    vec2 dx = dFdx( vSkObj.xy ) / vec2( ${(DECAL_W * 2).toFixed(2)}, ${DECAL_H.toFixed(2)} );
    vec2 dy = dFdy( vSkObj.xy ) / vec2( ${(DECAL_W * 2).toFixed(2)}, ${DECAL_H.toFixed(2)} );
    vec3 dc = textureGrad( uDecal, duv, dx, dy ).rgb;
    float da = smoothstep( 0.12, 0.45, vDec > 1.5 ? -vSkObjN.z : abs( vSkObjN.z ) );
    float tn = ( dc.r * 2.0 - 1.0 ) * da;
    vec3 dcol = diffuseColor.rgb;
    dcol *= 1.0 + min( tn, 0.0 ) * vec3( 0.75, 0.72, 0.55 );
    dcol += ( vec3( 1.0, 0.95, 0.82 ) * 0.6 - dcol * 0.4 ) * max( tn, 0.0 ) * 0.42;
    dcol *= 1.0 - dc.g * da * vec3( 0.84, 0.88, 0.78 );
    dcol = mix( dcol, dcol * 0.35 + vec3( 0.6, 0.5, 0.36 ), dc.b * da * 0.85 );
    diffuseColor.rgb = dcol;
  }
`;

const FRAG_FX = /* glsl */ `
  if ( uFx.x + uFx.y + uFx.z + uFx.w + uFlash.a > 0.001 ) {
    float cf = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
    float lum = dot( outgoingLight, vec3( 0.3, 0.55, 0.15 ) );
    // Donma: buz mavisi, kenarlarda kırağı
    outgoingLight = mix( outgoingLight, ( lum * 0.7 + 0.2 ) * vec3( 0.5, 0.82, 1.1 ) + cf * cf * 0.45, uFx.x * 0.8 );
    // Yanma: kararan boya + alttan yalayan turuncu
    float fl = 0.6 + 0.4 * sin( uTime * 21.0 + vSkObj.y * 19.0 ) * sin( uTime * 16.0 + vSkObj.x * 31.0 );
    outgoingLight = mix( outgoingLight, outgoingLight * vec3( 0.72, 0.6, 0.55 ) + vec3( 1.5, 0.5, 0.07 ) * fl * ( 0.04 + cf * 0.75 + 0.2 * ( 1.0 - smoothstep( 0.0, 1.0, vSkObj.y ) ) ), uFx.y * 0.65 );
    // Zehir: nabız gibi atan yeşil
    outgoingLight = mix( outgoingLight, lum * vec3( 0.6, 1.2, 0.35 ) + cf * vec3( 0.18, 0.5, 0.08 ), uFx.z * ( 0.26 + 0.1 * sin( uTime * 5.0 ) + cf * 0.35 ) );
    // Doğuş kalkanı: kenar parıltısı + yukarı akan ışık bandı
    float bd = smoothstep( 0.8, 1.0, sin( vSkObj.y * 5.5 + vSkObj.x * 2.0 - uTime * 4.2 ) );
    outgoingLight += uFx.w * vec3( 1.0, 0.87, 0.5 ) * ( cf * cf * 0.5 + bd * 0.16 );
    outgoingLight = mix( outgoingLight, uFlash.rgb, uFlash.a );
  }
  #include <opaque_fragment>
`;

/** Bir oyuncunun gövde materyali. pal: Color[PALETTE_SIZE] (userData.pal ile değiştirilir) */
export function characterMaterial() {
  const m = partsMaterial('world', {});
  const u = {
    uPal: { value: Array.from({ length: PALETTE_SIZE }, () => new THREE.Color('#fff')) },
    uFx: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uDecal: { value: decalTexture() },
  };
  m.userData.extend = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nint tg = int( aTag + 0.5 );\nvDec = float( tg / 16 );\nvColor.rgb *= uPal[ tg % 16 ];');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <alphamap_fragment>', FRAG_DECAL)
      .replace('#include <opaque_fragment>', FRAG_FX);
  };
  m.customProgramCacheKey = () => 'sk-character';
  return { material: m, pal: u.uPal.value, fx: u.uFx.value, flash: u.uFlash.value };
}

let ink = null;
/** Mürekkep konturu: bütün karakterler paylaşır */
export const inkMaterial = () => (ink ??= sketchOutline(0.0072, 0, { hull: true, colored: true }));

const HAIR = { max: ['#5b3620', '#b5482a'], ziggy: ['#ffd23f', '#ffd23f'], roxy: ['#e8558f', '#ff70a6'], bones: ['#e9e4da', '#4a3a5c'] };
const IRIS = { max: '#3f8fd6', ziggy: '#38b48a', roxy: '#9a5bd6', bones: '#ffb21f' };
const ACCENT = { max: '#ffd23f', ziggy: '#4cc9f0', roxy: '#fff1f6', bones: '#f4ecd8' }; // kişisel vurgu rengi seçilmediyse
const ALT = '#ffd23f'; // karakterin rengi rakip takımı andırıyorsa
const BOOT = { max: '#8a5636', ziggy: '#5d6484', roxy: '#93495e', bones: '#544a63' };
const _a = new THREE.Color();

/** Palet: takım + karakter + kişisel görünüm (look). Vurgu rengi rakip takımı andırıyorsa takım renginde kalır */
export function fillPalette(pal, char, team, look) {
  const l = cleanLook(look);
  const c = CHARACTERS[char] ?? CHARACTERS.max;
  const t = TEAM_INFO[team] ?? TEAM_INFO.ffa;
  const g = l.g === 'f' ? 1 : 0;
  const accent = accentFor(l, team) ?? accentFor({ c: ACCENT[c.id] }, team) ?? ALT;
  const mix = (slot, a, b, k) => pal[slot].set(a).lerp(_a.set(b), k);
  pal[T.own].set('#ffffff');
  pal[T.skin].set(SKIN_TONES[l.s] ?? SKIN_TONES[1]);
  pal[T.hair].set(l.h ?? HAIR[c.id][g]);
  mix(T.team, t.color, '#ffffff', 0.04);
  mix(T.dark, t.dark, '#6a6070', 0.16);
  mix(T.light, t.color, '#fff3dc', 0.5);
  // Seçilen kıyafet rengi pantolonda da görünür; gövde, kollar ve şapka takım renginde kalır
  const own = accentFor(l, team);
  if (own) mix(T.pants, own, '#4a3f3a', 0.24);
  else mix(T.pants, t.dark, '#b9a99c', 0.42);
  pal[T.accent].set(accent);
  pal[T.glove].copy(pal[T.accent]).lerp(_a.set('#4a3a40'), 0.5);
  pal[T.iris].set(IRIS[c.id]);
  pal[T.boot].set(BOOT[c.id]);
  mix(T.hat, t.color, '#ffffff', 0.08);
  // Doku boyası rengi biraz koyulaştırır: karakter arka plandan canlı dursun
  for (let i = 1; i < PALETTE_SIZE; i++) vivid(pal[i], i === T.skin ? 1.34 : 1.2);
  pal[T.skin].b *= 1.14;
}

/** Biraz daha parlak ve doygun */
function vivid(c, k) {
  const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
  c.setRGB(...[c.r, c.g, c.b].map((v) => Math.max(0, l + (v - l) * 1.1) * k));
}
