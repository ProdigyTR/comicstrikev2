import * as THREE from 'three';
import { TEX, TEX_SCALE, paintArray, ensureLayers } from './Textures.js';
import { camoPaint } from './Camo.js';

// ======================================================================
// Çizgi film materyali
//
// Hedef: elle boyanmış, yumuşak bir çizgi film karesi.
//  - Işık üç yumuşak tona ayrılır (gölge / ara / ışık); gölge soğuk, ışık sıcaktır.
//  - Yüzeyler Textures.js'teki el boyaması dokularla boyanır (ton + mürekkep kanalı, renk nesneden gelir).
//  - Kenarlar gerçek boya gibi: üst kenarda aşınmış ışık, köşede renkli mürekkep çizgisi.
//  - Köşe ve bina içi karartması + lamba / neon ışığı küçük bir 3B dokudan okunur (bkz. LightVolume.js).
// Pahalı piksel gürültüsü yoktur: titreme ve lekeler dokudan okunur, zayıf ekran kartında da akıcıdır.
//
// Materyal çeşitleri (hepsi aynı shader, farklı #define):
//  - mapMaterial():    harita; köşe başına uv + katman + kenar uzaklığı taşır (bkz. MapBuilder)
//  - partsMaterial():  birleştirilmiş model (silah, karakter); köşe başına renk + (katman, parlaklık)
//  - toon(color):      tek renkli küçük parça (düzenekler, bayrak, kutu...)
// ======================================================================

export const INK = 0x3a2a35; // sıcak, morumsu koyu mürekkep (siyah değil: çizgiler yumuşak görünsün)

/** Eski API uyumu: 3 tonlu rampa (artık shader içinde yumuşak hesaplanır) */
export const gradientMap = (() => {
  const tex = new THREE.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
})();

const emptyVolume = (() => {
  const t = new THREE.Data3DTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.needsUpdate = true;
  return t;
})();

/** Tüm el çizimi materyallerinin paylaştığı uniform'lar (Renderer her kare günceller) */
export const sketch = {
  uBoil: { value: 0 }, // konturların yeniden çizildiği adım (tamsayı)
  uTime: { value: 0 }, // saniye (su, çimen)
  uPixelRatio: { value: 1 },
  uPaint: { value: null }, // doku dizisi
  uVol: { value: emptyVolume }, // köşe karartması (A) + lamba ışığı (RGB)
  uVolMin: { value: new THREE.Vector3(-1e4, -1e4, -1e4) },
  uVolInv: { value: new THREE.Vector3(5e-5, 5e-5, 5e-5) },
  uSkyRim: { value: new THREE.Color('#dff1ff') }, // kenar ışığının rengi
  uNight: { value: 0 }, // gece haritası: pencereler yanar
  uViewLight: { value: new THREE.Vector4(0, 0, 0, 1) }, // eldeki silahın aldığı ortam (rgb: lamba, a: karartma)
};

/** Harita değişince ışık hacmini bağla (null: boş) */
export function setLightVolume(vol) {
  sketch.uVol.value = vol?.texture ?? emptyVolume;
  if (vol) {
    sketch.uVolMin.value.copy(vol.min);
    sketch.uVolInv.value.set(1 / vol.size.x, 1 / vol.size.y, 1 / vol.size.z);
  }
}

const TOON_PARS = /* glsl */ `
  // Üç yumuşak ton: gölge → ara ton → ışık (geçişler bir boya kenarı kadar yumuşak)
  vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
    float d = dot( normal, lightDirection );
    return vec3( smoothstep( -0.06, 0.14, d ) * 0.6 + smoothstep( 0.4, 0.62, d ) * 0.4 );
  }
`;

const FRAG_PARS = /* glsl */ `
  uniform highp sampler2DArray uPaint;
  uniform highp sampler3D uVol;
  uniform vec3 uVolMin;
  uniform vec3 uVolInv;
  uniform vec3 uSkyRim;
  uniform vec4 uViewLight;
  uniform float uNight;
  varying vec3 vSkWorld;
  varying vec3 vSkWN;
  float skInk = 0.0;
  float skGloss = 0.0;
  float skEmit = 0.0;
  float skSmooth = 0.0;
  #ifdef SK_MAP
    varying vec4 vSkUv;   // u, v, katman, tür (0 kutu · 1 yuvarlak · 2 ışıyan) + küçüklük payı
    varying vec4 vSkEdge; // yüz kenarlarına uzaklık (m); birleşen kenarlarda çok büyük
  #else
    varying vec3 vSkObj;
    varying vec3 vSkObjN;
    #ifdef SK_PARTS
      varying vec2 vSkMat; // katman, parlaklık (>1: ışıyan)
      #ifdef SK_CAMO
        varying float vSkCamo; // 1: bu parça kamuflaj alır
        uniform sampler2D uCamo;
        uniform vec4 uCamoP;   // parlaklık, ışıma, 1/karo boyu, kayma
        uniform float uTime;
      #endif
    #else
      uniform vec3 uSkTex; // katman, 1/ölçek, parlaklık
    #endif
  #endif

  /** Doku boyasını renge uygula: gölge soğuk, ışık sıcak; mürekkep rengin koyusudur (siyah değil) */
  vec3 skPaint( vec3 lin, float tone, float ink ) {
    vec3 c = sqrt( max( lin, vec3( 0.0 ) ) );
    float t = tone * 2.0 - 1.0;
    vec3 dk = c * ( 1.0 + min( t, 0.0 ) * vec3( 0.62, 0.6, 0.46 ) );
    vec3 lt = dk + ( vec3( 1.0, 0.985, 0.93 ) - dk ) * max( t, 0.0 ) * vec3( 0.5, 0.46, 0.36 );
    lt *= 1.0 - ink * vec3( 0.74, 0.78, 0.7 );
    return lt * lt;
  }

  /** Nesne uzayında kutu izdüşümü: her yüz kendi ekseninden boyanır (model dönse de doku yapışık kalır) */
  vec2 skBoxPaint( vec3 p, vec3 n, float inv, float lay ) {
    vec3 a = abs( n );
    vec3 q = p * inv;
    vec3 dx = dFdx( q );
    vec3 dy = dFdy( q );
    vec2 t = q.xy;
    vec2 gx = dx.xy;
    vec2 gy = dy.xy;
    if ( a.y > a.x && a.y > a.z ) { t = q.xz; gx = dx.xz; gy = dy.xz; }
    else if ( a.x > a.z ) { t = q.zy; gx = dx.zy; gy = dy.zy; }
    return textureGrad( uPaint, vec3( t, lay ), gx, gy ).rg;
  }

  #ifdef SK_CAMO
  /** Silah kamuflajı: aynı kutu izdüşümü, renkli karo */
  vec3 skCamo( vec3 p, vec3 n ) {
    vec3 a = abs( n );
    vec3 q = p * uCamoP.z;
    vec3 dx = dFdx( q );
    vec3 dy = dFdy( q );
    vec2 t = q.zy;
    vec2 gx = dx.zy;
    vec2 gy = dy.zy;
    if ( a.y > a.x && a.y > a.z ) { t = q.zx; gx = dx.zx; gy = dy.zx; }
    else if ( a.z > a.x ) { t = q.xy; gx = dx.xy; gy = dy.xy; }
    return textureGrad( uCamo, t + uTime * uCamoP.w * vec2( 1.0, 0.35 ), gx, gy ).rgb;
  }
  #endif
`;

const NOISE_LAYER = TEX.noise.toFixed(1);
// Bu dokulardaki yara / çatlak / yama her karoda aynı yerde tekrar etmesin: geniş gürültüyle yer yer silinir
const SPARSE = ['plaster', 'concrete', 'asphalt', 'dirt', 'sand'].map((n) => `step( abs( lay - ${TEX[n].toFixed(1)} ), 0.5 )`).join(' + ');

// Doğal zemin yamaları (patika, kum, çim) cetvelle kesilmiş gibi değil, fırçayla dağıtılmış gibi biter
const NATURAL = ['dirt', 'sand', 'grass', 'snow'].map((n) => `step( abs( lay - ${TEX[n].toFixed(1)} ), 0.5 )`).join(' + ');

const FRAG_PAINT = /* glsl */ `
  vec3 skBend = vec3( 0.0 );
  #ifdef SK_MAP
  {
    float lay = floor( vSkUv.z + 0.5 );
    float kind = floor( vSkUv.w + 0.001 );
    float k = fract( vSkUv.w + 0.001 );           // küçük parçalarda çizgi ve ışık bandı incelir
    vec2 pt = texture( uPaint, vec3( vSkUv.xy, lay ) ).rg;
    vec3 wn = vSkWN;
    vec3 an = abs( wn );
    vec2 pl = an.y > 0.6 ? vSkWorld.xz : ( an.x > an.z ? vSkWorld.zy : vSkWorld.xy );
    vec2 nz = texture( uPaint, vec3( pl * 0.29, ${NOISE_LAYER} ) ).rg;
    float broad = texture( uPaint, vec3( pl * 0.037 + 0.31, ${NOISE_LAYER} ) ).r;
    float sparse = min( 1.0, ${SPARSE} );
    float keep = mix( 1.0, smoothstep( 0.46, 0.6, texture( uPaint, vec3( pl * 0.061 + 0.13, ${NOISE_LAYER} ) ).r ), sparse );
    pt = mix( vec2( mix( 0.5, pt.r, 0.3 ), 0.0 ), pt, keep );
    // Geniş boya dalgalanması: aynı renk büyük yüzeyde bile hafifçe değişir
    vec3 base = diffuseColor.rgb * mix( vec3( 0.86, 0.88, 0.95 ), vec3( 1.13, 1.09, 0.99 ), broad );
    float tone = pt.r;
    if ( kind < 0.5 ) {
      float px = length( fwidth( vSkWorld ) ) * 0.75;
      vec4 e = vSkEdge + ( nz.g - 0.5 ) * 0.045 * k;
      float band = 0.075 * k;
      float w = 0.012 * mix( 0.45, 1.0, k );
      vec4 near = 1.0 - smoothstep( vec4( w ), vec4( w + band ), e );
      float flatTop = step( 0.6, an.y );
      // Aşınmış boya: üst kenarda ışık, alt kenarda gölge
      float hi = max( near.w, max( near.x, near.y ) * 0.55 ) * ( 0.6 + 0.8 * nz.r );
      hi = mix( hi, max( max( near.x, near.y ), max( near.z, near.w ) ) * 0.8 * ( 0.5 + nz.r ), flatTop );
      tone += hi * 0.34 * ( 1.0 - 0.6 * pt.g );
      tone -= near.z * ( 1.0 - flatTop ) * 0.2;
      // Köşeler yuvarlanmış gibi ışık alır
      vec2 b = vec2( near.y - near.x, near.w - near.z ) * 0.55;
      skBend = an.y > 0.6 ? vec3( b.x, 0.0, b.y ) : ( an.x > an.z ? vec3( 0.0, b.y, b.x ) : vec3( b.x, b.y, 0.0 ) );
      // Mürekkep: kenarda, kalınlığı titreyen çizgi; uzakta incelip solar
      float m = min( min( e.x, e.y ), min( e.z, e.w ) );
      float wi = max( w * ( 0.7 + 0.9 * nz.r ), px * 0.45 );
      float fade = clamp( ( 0.055 * ( 0.4 + k ) ) / px, 0.0, 1.0 );
      skInk = ( 1.0 - smoothstep( wi, wi + max( px, 0.004 ), m ) ) * 0.88 * fade;
      #ifdef SK_DECAL
        if ( ${NATURAL} > 0.5 ) {
          float es = min( min( vSkEdge.x, vSkEdge.y ), min( vSkEdge.z, vSkEdge.w ) );
          float rag = texture( uPaint, vec3( pl * 0.83 + 0.17, ${NOISE_LAYER} ) ).r;
          float wide = min( vSkEdge.x + vSkEdge.y, vSkEdge.z + vSkEdge.w ); // dar patikada dalga küçülür
          // iri dalga + küçük diş: 5 m'lik patikada kenar bir metreye kadar girer çıkar
          float wave = clamp( ( nz.r - 0.34 ) * 3.0, 0.0, 1.0 );
          float bite = clamp( ( rag - 0.34 ) * 3.0, 0.0, 1.0 );
          diffuseColor.a *= smoothstep( 0.0, 0.16, es - wave * ( 0.1 + min( wide, 6.0 ) * 0.14 ) - bite * 0.2 );
          skInk = 0.0;
          tone = pt.r;
        }
      #endif
    } else if ( kind < 1.5 ) {
      skSmooth = 1.0;
    } else {
      skEmit = 1.0;
      // Işıyan panel: mürekkep kenar, içte ince çerçeve, kenara doğru koyulaşan renk, fırça izi
      float m = min( min( vSkEdge.x, vSkEdge.y ), min( vSkEdge.z, vSkEdge.w ) ) + ( nz.g - 0.5 ) * 0.03 * k;
      float w = 0.016 * mix( 0.5, 1.0, k );
      base *= mix( 0.66, 1.08, smoothstep( 0.0, 0.55 * k, m ) ) * ( 0.9 + 0.2 * nz.r );
      base *= 1.0 - 0.3 * ( 1.0 - smoothstep( w * 0.5, w * 1.6, abs( m - 0.13 * k ) ) );
      skInk = ( 1.0 - smoothstep( w, w * 2.0, m ) ) * 0.8;
    }
    // Gece haritalarında bina cephesindeki ışıklı pencereler parlar
    float win = step( abs( lay - ${TEX.facade.toFixed(1)} ), 0.5 ) * smoothstep( 0.8, 0.88, pt.r ) * uNight;
    diffuseColor.rgb = skPaint( base, clamp( tone, 0.0, 1.0 ), max( pt.g * 0.85, skInk ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 1.0, 0.72, 0.34 ) * ( 0.7 + 0.5 * broad ), win );
    skEmit = max( skEmit, win );
  }
  #else
  {
    #ifdef SK_PARTS
      float lay = floor( vSkMat.x + 0.01 );
      float inv = 1.0 + floor( fract( vSkMat.x + 0.01 ) * 10.0 ) * 1.5;
      #ifdef SK_VIEW
        inv *= 3.2;
      #endif
      vec2 pt = skBoxPaint( vSkObj, vSkObjN, inv, lay );
      skGloss = min( vSkMat.y, 1.0 );
      skEmit = step( 1.5, vSkMat.y );
      #ifdef SK_CAMO
        if ( vSkCamo > 0.5 ) {
          // Desenin üstünde silahın kendi açık / koyu tonları kalır: kabartmalar ve pahlar kaybolmaz
          float lum = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
          vec3 cm = skCamo( vSkObj, vSkObjN );
          diffuseColor.rgb = cm * mix( 0.5, 1.22, smoothstep( 0.01, 0.42, lum ) );
          skGloss = max( skGloss * 0.6, uCamoP.x );
          skEmit = uCamoP.y * smoothstep( 0.22, 0.7, max( cm.r, max( cm.g, cm.b ) ) );
          pt.r = mix( 0.5, pt.r, 0.6 );
        }
      #endif
    #else
      vec2 pt = skBoxPaint( vSkObj, vSkObjN, uSkTex.y, floor( uSkTex.x + 0.01 ) );
      skGloss = min( uSkTex.z, 1.0 );
      skEmit = step( 1.5, uSkTex.z );
    #endif
    diffuseColor.rgb = skPaint( diffuseColor.rgb, mix( 0.5, pt.r, 0.85 ), pt.g * 0.7 );
  }
  #endif
`;

const FRAG_FINAL = /* glsl */ `
  {
    #ifdef SK_VIEW
      vec4 vol = uViewLight;
    #else
      vec3 vp = ( vSkWorld + vSkWN * 0.45 - uVolMin ) * uVolInv;
      vec4 vol = texture( uVol, vp );
    #endif
    vec3 dirL = reflectedLight.directDiffuse;
    vec3 amb = reflectedLight.indirectDiffuse;
    vec3 V = normalize( vViewPosition );
    float nv = clamp( dot( normal, V ), 0.0, 1.0 );
    // Ortam ışığı köşelerde ve kapalı yerde azalır (gölge morumsu kalır); lamba / neon renkli ışık ekler
    vec3 occ = mix( vec3( 0.36, 0.32, 0.42 ), vec3( 1.0 ), vol.a );
    vec3 c = amb * occ + dirL * mix( 0.72, 1.0, vol.a ) + diffuseColor.rgb * vol.rgb * 1.5;
    #ifndef SK_MAP
      // Hareketli nesneler: gökyüzünden yumuşak kenar ışığı, arka plandan ayrılsınlar
      float rim = pow( 1.0 - nv, 2.6 ) * ( 0.35 + 0.65 * vol.a );
      c += ( diffuseColor.rgb * 0.7 + 0.12 ) * uSkyRim * rim * SK_RIM;
    #else
      // Yuvarlak dekorda kontur bakış açısından gelir
      float ri = skSmooth * ( 1.0 - smoothstep( 0.1, 0.36, nv ) );
      c *= 1.0 - ri * 0.62;
    #endif
    #if NUM_DIR_LIGHTS > 0
      if ( skGloss > 0.0 ) {
        // Çizgi film parlaması: keskin kenarlı küçük ışık lekesi
        vec3 H = normalize( directionalLights[ 0 ].direction + V );
        float sp = pow( max( dot( normal, H ), 0.0 ), mix( 14.0, 70.0, skGloss ) );
        c += smoothstep( 0.35, 0.5, sp ) * ( 0.16 + 0.42 * skGloss ) * mix( vec3( 1.0 ), diffuseColor.rgb * 2.0, 0.3 ) * mix( 0.35, 1.0, vol.a );
      }
    #endif
    c = mix( c, diffuseColor.rgb * 1.45 + 0.08, skEmit );
    outgoingLight = c;
  }
  #include <opaque_fragment>
`;

const VERT_PARS = /* glsl */ `
  varying vec3 vSkWorld;
  varying vec3 vSkWN;
  #ifdef SK_MAP
    attribute vec4 aUvl;
    attribute vec4 aEdge;
    varying vec4 vSkUv;
    varying vec4 vSkEdge;
  #else
    varying vec3 vSkObj;
    varying vec3 vSkObjN;
    #ifdef SK_PARTS
      attribute vec2 aMat;
      varying vec2 vSkMat;
      #ifdef SK_CAMO
        varying float vSkCamo;
      #endif
    #endif
  #endif
`;

const VERT_MAIN = /* glsl */ `
  #include <fog_vertex>
  {
    vec4 skw = vec4( transformed, 1.0 );
    vec3 skn = objectNormal;
    #ifdef USE_INSTANCING
      skw = instanceMatrix * skw;
      skn = mat3( instanceMatrix ) * skn;
    #endif
    vSkWorld = ( modelMatrix * skw ).xyz;
    vSkWN = normalize( mat3( modelMatrix ) * skn );
    #ifdef SK_MAP
      vSkUv = aUvl;
      vSkEdge = aEdge;
    #else
      vSkObj = position;
      vSkObjN = normal;
      #ifdef SK_PARTS
        vSkMat = aMat;
        #ifdef SK_CAMO
          // Delikler (çok koyu), ışıyan parçalar ve pirinç mermiler kendi renginde kalır
          float lum = dot( color.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
          float brass = step( length( color.rgb - vec3( 0.815, 0.44, 0.045 ) ), 0.12 ) + step( length( color.rgb - vec3( 0.578, 0.141, 0.042 ) ), 0.1 );
          vSkCamo = step( 0.0165, lum ) * ( 1.0 - step( 1.5, aMat.y ) ) * ( 1.0 - min( 1.0, brass ) );
        #endif
      #endif
    #endif
  }
`;

// three.js bunu materyalin kendisi üzerinde çağırır (this = materyal)
function toonCompile(shader) {
  for (const k of ['uPaint', 'uVol', 'uVolMin', 'uVolInv', 'uSkyRim', 'uViewLight', 'uTime', 'uNight']) shader.uniforms[k] = sketch[k];
  if (this.userData.uSkTex) shader.uniforms.uSkTex = this.userData.uSkTex;
  if (this.userData.uCamo) {
    shader.uniforms.uCamo = this.userData.uCamo;
    shader.uniforms.uCamoP = this.userData.uCamoP;
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
    .replace('#include <fog_vertex>', VERT_MAIN);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
    .replace('#include <gradientmap_pars_fragment>', TOON_PARS)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_PAINT}`)
    .replace(
      '#include <normal_fragment_maps>',
      '#include <normal_fragment_maps>\nnormal = normalize( normal + mat3( viewMatrix ) * skBend );',
    )
    .replace('#include <opaque_fragment>', FRAG_FINAL);
  this.userData.extend?.(shader);
}

function base(defines, { key = '', ...params }) {
  sketch.uPaint.value ??= paintArray();
  const m = new THREE.MeshToonMaterial(params);
  Object.assign(m.defines, { SK_RIM: '0.5' }, defines);
  m.onBeforeCompile = toonCompile;
  // Aynı #define'lara sahip materyaller aynı programı paylaşsın
  m.customProgramCacheKey = () => `sk${key}`;
  return m;
}

/** Harita materyali (aUvl + aEdge + color nitelikleri gerekir). params: transparent, polygonOffset... */
export function mapMaterial(params = {}) {
  return base({ SK_MAP: '' }, { vertexColors: true, ...params });
}

const partsCache = {};
/**
 * Birleştirilmiş model materyali: color + aMat (katman, parlaklık) nitelikleri taşıyan geometri için (bkz. mergeParts).
 * scope: 'world' | 'view' (birinci şahıs silah sahnesi). Paylaşılır.
 */
export function partsMaterial(scope = 'world', params = null) {
  if (params) return base({ SK_PARTS: '', ...(scope === 'view' ? { SK_VIEW: '' } : {}) }, { vertexColors: true, ...params });
  return (partsCache[scope] ??= base({ SK_PARTS: '', ...(scope === 'view' ? { SK_VIEW: '' } : {}) }, { vertexColors: true }));
}

const camoCache = new Map();
/** Kamuflajlı silah materyali; id yoksa silahın kendi boyası (partsMaterial). Paylaşılır. */
export function gunMaterial(scope, id) {
  if (!id) return partsMaterial(scope);
  const key = `${scope}|${id}`;
  if (!camoCache.has(key)) {
    const m = base({ SK_PARTS: '', SK_CAMO: '', ...(scope === 'view' ? { SK_VIEW: '' } : {}) }, { vertexColors: true });
    const { map, p } = camoPaint(id);
    m.userData.uCamo = { value: map };
    m.userData.uCamoP = { value: p };
    camoCache.set(key, m);
  }
  return camoCache.get(key);
}

/** El çizimi toon materyali (MeshToonMaterial seçenekleriyle). tex: doku katmanı, scale: karo boyu (m), gloss: 0..1 (2: ışıyan) */
export function sketchToon({ tex = 'plain', scale = null, gloss = 0, view = false, ...params } = {}) {
  ensureLayers([tex]);
  const m = base(view ? { SK_VIEW: '' } : {}, params);
  const s = scale ?? TEX_SCALE[TEX[tex]] * (view ? 0.16 : 0.5);
  m.userData.uSkTex = { value: new THREE.Vector3(TEX[tex], 1 / s, gloss) };
  m.userData.paint = { tex, gloss };
  return m;
}

// Dünya ve birinci şahıs silah sahnesi ayrı önbellek kullanır: iki sahnenin ışıkları farklı,
// aynı materyal iki sahnede kullanılınca three.js her karede program anahtarını yeniden hesaplıyordu.
const caches = { world: new Map(), view: new Map() };

/** Renge göre paylaşılan el çizimi toon materyal. scope: 'world' | 'view' (silah sahnesi). opts: tex, scale, gloss */
export function toon(color, scope = 'world', opts = null) {
  const cache = caches[scope];
  const key = opts ? `${color}|${opts.tex ?? ''}|${opts.scale ?? ''}|${opts.gloss ?? ''}` : String(color);
  if (!cache.has(key)) cache.set(key, sketchToon({ color, view: scope === 'view', ...opts }));
  return cache.get(key);
}

// ---------------- Konturlar ----------------

function outlineCompile(shader) {
  shader.uniforms.uSkW = this.userData.width;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uSkW;\n#ifdef SK_HULL\nattribute vec3 aSmooth;\n#endif')
    .replace(
      '#include <project_vertex>',
      /* glsl */ `
      #ifdef SK_HULL
        // Yumuşatılmış normale doğru şişir; uzakta incelmesin diye mesafeyle hafifçe kalınlaşır
        vec3 hn = aSmooth;
        #ifdef USE_SKINNING
          hn = ( skinMatrix * vec4( hn, 0.0 ) ).xyz;
        #endif
        vec4 hv = modelViewMatrix * vec4( transformed, 1.0 );
        float hd = max( 0.0, -hv.z );
        float wob = 0.75 + 0.5 * fract( sin( dot( floor( position * 23.0 ), vec3( 12.99, 78.2, 37.7 ) ) ) * 437.5 );
        transformed += normalize( hn + 1e-5 ) * uSkW * wob * ( 1.0 + hd * 0.075 );
      #endif
      #include <project_vertex>`,
    );
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <color_fragment>',
    /* glsl */ `
    #ifdef USE_COLOR
      // Renkli mürekkep: çizgi, altındaki boyanın çok koyusu
      diffuseColor.rgb = mix( diffuseColor.rgb, vColor * 0.1, 0.55 );
    #endif`,
  );
}

/** Kontur materyali. width: kalınlık (m). opts.hull: aSmooth nitelikli birleşik geometri, opts.colored: renkli mürekkep */
export function sketchOutline(width = 0.012, _freq = 0, { hull = false, colored = false, ...opts } = {}) {
  const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide, vertexColors: colored, ...opts });
  m.defines = hull ? { SK_HULL: '' } : {};
  m.userData.width = { value: width };
  m.onBeforeCompile = outlineCompile;
  m.customProgramCacheKey = () => 'skline';
  return m;
}

export const outlineMaterial = sketchOutline(0);
export const viewOutlineMaterial = sketchOutline(0);
const hullCache = new Map();
/** Birleştirilmiş modeller için kontur (geometride aSmooth + color gerekir) */
export function hullMaterial(width = 0.014, scope = 'world') {
  const key = `${width}|${scope}`;
  if (!hullCache.has(key)) hullCache.set(key, sketchOutline(width, 0, { hull: true, colored: true }));
  return hullCache.get(key);
}

const OUTLINE_SCALE = 0.55;
const _size = new THREE.Vector3();

/**
 * Merkezli, dışbükey bir geometriye (kutu, küre, silindir) kontur ekler.
 * Konturu, arka yüzleri çizilen biraz büyütülmüş koyu bir kopya oluşturur.
 */
export function addOutline(mesh, thickness = 0.03, material = outlineMaterial) {
  thickness *= OUTLINE_SCALE;
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  geo.boundingBox.getSize(_size);
  const o = new THREE.Mesh(geo, material);
  o.scale.set(
    1 + (2 * thickness) / Math.max(_size.x, 1e-3),
    1 + (2 * thickness) / Math.max(_size.y, 1e-3),
    1 + (2 * thickness) / Math.max(_size.z, 1e-3),
  );
  o.raycast = () => {}; // konturlar isabet testine girmesin
  mesh.add(o);
  return o;
}

/** Kısayol: toon materyalli + konturlu parça. scope 'view': birinci şahıs silah sahnesi */
export function part(geometry, color, thickness = 0.03, scope = 'world', opts = null) {
  const m = new THREE.Mesh(geometry, toon(color, scope, opts));
  if (thickness > 0) addOutline(m, thickness, scope === 'view' ? viewOutlineMaterial : outlineMaterial);
  return m;
}

// ---------------- Birleştirilmiş modeller ----------------

const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();

/**
 * Parçaları TEK geometride birleştirir (tek çizim çağrısı).
 * parts: [{ g: BufferGeometry, c: renk, p?: [x,y,z], r?: [rx,ry,rz], s?: [sx,sy,sz] | sayı, m?: Matrix4,
 *           tex?: katman adı ('plain'), dense?: 0..9 (dokuyu sıklaştır), gloss?: 0..1 (2: ışıyan),
 *           skin?: kemik no | fn(x,y,z) -> [[kemik, ağırlık], ...], tag?: sayı (aTag niteliği, ör. palet yuvası) }]
 * Çıktı nitelikleri: position, normal, color, aMat, aSmooth (kontur için ortalama normal) [+ skinIndex, skinWeight, aTag].
 * Verilen geometriler değiştirilmez ve bırakılmaz (dispose edilmez).
 */
export function mergeParts(parts) {
  let count = 0;
  let icount = 0;
  let skinned = false;
  let tagged = false;
  for (const p of parts) {
    const n = p.g.attributes.position.count;
    count += n;
    icount += p.g.index ? p.g.index.count : n;
    if (p.skin !== undefined) skinned = true;
    if (p.tag !== undefined) tagged = true;
  }
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const mat = new Float32Array(count * 2);
  const idx = count > 65535 ? new Uint32Array(icount) : new Uint16Array(icount);
  const si = skinned ? new Uint16Array(count * 4) : null;
  const sw = skinned ? new Float32Array(count * 4) : null;
  const tg = tagged ? new Float32Array(count) : null;
  const smooth = new Float32Array(count * 3);
  let o = 0;
  let io = 0;
  const names = new Set();
  for (const p of parts) names.add(p.tex ?? 'plain');
  ensureLayers(names);
  for (const p of parts) {
    const g = p.g;
    if (!g.attributes.normal) g.computeVertexNormals();
    const gp = g.attributes.position;
    const gn = g.attributes.normal;
    if (p.m) _m.copy(p.m);
    else {
      const s = p.s ?? 1;
      _m.compose(
        _v.set(...(p.p ?? [0, 0, 0])).clone(),
        _q.setFromEuler(_e.set(...(p.r ?? [0, 0, 0]))),
        Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s),
      );
    }
    _nm.getNormalMatrix(_m);
    const flip = _m.determinant() < 0; // ayna: üçgen yönünü çevir
    _c.set(p.c ?? '#ffffff');
    const layer = TEX[p.tex ?? 'plain'] + Math.min(9, p.dense ?? 0) / 10;
    const base = o;
    // Aynı konumdaki köşelerin normallerini ortala: konturda köşeler ayrılmasın
    const acc = new Map();
    for (let i = 0; i < gp.count; i++, o++) {
      _v.fromBufferAttribute(gp, i).applyMatrix4(_m);
      pos[o * 3] = _v.x;
      pos[o * 3 + 1] = _v.y;
      pos[o * 3 + 2] = _v.z;
      if (skinned) {
        const w = typeof p.skin === 'function' ? p.skin(_v.x, _v.y, _v.z) : [[p.skin ?? 0, 1]];
        let sum = 0;
        for (let k = 0; k < Math.min(4, w.length); k++) sum += w[k][1];
        for (let k = 0; k < Math.min(4, w.length); k++) {
          si[o * 4 + k] = w[k][0];
          sw[o * 4 + k] = w[k][1] / (sum || 1);
        }
      }
      const key = `${Math.round(_v.x * 2e3)},${Math.round(_v.y * 2e3)},${Math.round(_v.z * 2e3)}`;
      _v.fromBufferAttribute(gn, i).applyMatrix3(_nm).normalize();
      nor[o * 3] = _v.x;
      nor[o * 3 + 1] = _v.y;
      nor[o * 3 + 2] = _v.z;
      const a = acc.get(key);
      if (a) {
        a.n.add(_v);
        a.i.push(o);
      } else acc.set(key, { n: _v.clone(), i: [o] });
      col[o * 3] = _c.r;
      col[o * 3 + 1] = _c.g;
      col[o * 3 + 2] = _c.b;
      mat[o * 2] = layer;
      mat[o * 2 + 1] = p.gloss ?? 0;
      if (tagged) tg[o] = p.tag ?? 0;
    }
    for (const a of acc.values()) {
      a.n.normalize();
      for (const i of a.i) a.n.toArray(smooth, i * 3);
    }
    const n = g.index ? g.index.count : gp.count;
    for (let i = 0; i < n; i += 3) {
      const a = g.index ? g.index.getX(i) : i;
      const b = g.index ? g.index.getX(i + 1) : i + 1;
      const c = g.index ? g.index.getX(i + 2) : i + 2;
      idx[io++] = base + a;
      idx[io++] = base + (flip ? c : b);
      idx[io++] = base + (flip ? b : c);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('aMat', new THREE.BufferAttribute(mat, 2));
  out.setAttribute('aSmooth', new THREE.BufferAttribute(smooth, 3));
  if (skinned) {
    out.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  }
  if (tagged) out.setAttribute('aTag', new THREE.BufferAttribute(tg, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/** Birleşik modeli kur: gövde + kontur (2 çizim). width: kontur kalınlığı (m), 0: kontursuz */
export function buildModel(parts, { scope = 'world', width = 0.012 } = {}) {
  const geo = mergeParts(parts);
  const mesh = new THREE.Mesh(geo, partsMaterial(scope));
  if (width > 0) {
    const line = new THREE.Mesh(geo, hullMaterial(width, scope));
    line.raycast = () => {};
    line.name = 'ink';
    mesh.add(line);
  }
  return mesh;
}

/**
 * part() ile kurulmuş, kendi içinde hareketsiz bir grubu tek modele indirger (onlarca çizim yerine 2).
 * keep: ayrı kalacak nesneler (dönen pervane, rengi değişen lamba...). tex(renk): düz parçalara doku seçer.
 */
export function bake(root, { keep = [], width = 0.014, scope = 'world', tex = null } = {}) {
  const parts = [];
  const gone = [];
  const inv = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  inv.copy(root.matrixWorld).invert();
  const walk = (o) => {
    if (keep.includes(o)) return;
    const { material: m } = o;
    if (o.isMesh && m && !Array.isArray(m) && m.side !== THREE.BackSide && !m.transparent && !m.map) {
      const paint = m.userData.paint;
      if (paint || m.isMeshBasicMaterial) {
        const name = paint?.tex ?? 'plain';
        parts.push({
          g: o.geometry, c: `#${m.color.getHexString()}`, m: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld),
          tex: name === 'plain' && tex && paint ? tex(`#${m.color.getHexString()}`) : name, gloss: paint ? paint.gloss : 2,
        });
        gone.push(o);
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  if (!parts.length) return null;
  const mesh = buildModel(parts, { scope, width });
  for (const o of gone) {
    // İçinde ayrı kalacak nesne taşıyan parça grup olarak kalsın
    for (const c of [...o.children]) if (keep.includes(c)) root.attach(c);
    o.removeFromParent();
  }
  root.add(mesh);
  return mesh;
}

/**
 * Çizgi parçalarını (LineSegments konumları) el çizimine çevirir: her kenar uçları biraz taşarak
 * ve hafif sapmayla çizilir. positions: [x0,y0,z0,x1,y1,z1,...]
 */
export function sketchSegments(positions, seed = 1, jitter = 0.03, overshoot = 0.08, strokes = 2) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const out = new Float32Array(positions.length * strokes);
  let o = 0;
  for (let i = 0; i < positions.length; i += 6) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz) || 1;
    for (let stroke = 0; stroke < strokes; stroke++) {
      const over = Math.min(overshoot, len * 0.15) * (stroke ? 0.5 + rnd() : 1 + rnd());
      const k0 = (stroke ? rnd() * 0.06 : -over / len);
      const k1 = 1 + (stroke ? rnd() * 0.06 : over / len);
      const j = jitter * (stroke ? 1.6 : 1);
      out[o++] = ax + dx * k0 + rnd() * j;
      out[o++] = ay + dy * k0 + rnd() * j;
      out[o++] = az + dz * k0 + rnd() * j;
      out[o++] = ax + dx * k1 + rnd() * j;
      out[o++] = ay + dy * k1 + rnd() * j;
      out[o++] = az + dz * k1 + rnd() * j;
    }
  }
  return out;
}
