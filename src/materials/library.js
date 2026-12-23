import * as THREE from 'three';
import { NOISE_2D } from './glsl.js';

const col = (hex) => ({ value: new THREE.Color(hex) });

const WOOD_FIELD = /* glsl */ `
uniform float seed;
// returns: x late wood lines, y colour figure, z pores, w height
vec4 woodField(vec2 uv) {
  vec2 p = uv;
  float warp = pfbm(p + seed, vec2(3.0), 4);
  float warp2 = pfbm(p + seed * 1.7, vec2(2.0, 7.0), 5);
  float v = uv.y + (warp - 0.5) * 0.22 + (warp2 - 0.5) * 0.085;
  float rings = v * 17.0 + pfbm(vec2(uv.x, v) + seed, vec2(3.0, 11.0), 4) * 3.2;
  float band = fract(rings);
  float late = smoothstep(0.45, 0.9, band) * (1.0 - smoothstep(0.9, 1.0, band));
  late *= 0.45 + 0.9 * pnoise(vec2(uv.x * 5.0, v * 40.0), vec2(5.0, 40.0));
  float figure = pfbm(vec2(uv.x, v) + seed * 0.3, vec2(3.0, 6.0), 5);
  float fibre = pnoise(vec2(uv.x * 36.0, v * 900.0), vec2(36.0, 900.0)) * 0.6
              + pnoise(vec2(uv.x * 10.0, v * 260.0), vec2(10.0, 260.0)) * 0.4;
  vec3 vor = pvoronoi(vec2(uv.x * 90.0, v * 520.0), vec2(90.0, 520.0));
  float pores = smoothstep(0.42, 0.12, vor.x) * step(0.62, vor.z);
  float height = fibre * 0.22 - pores * 0.7 - late * 0.14;
  return vec4(late, figure, pores, height);
}
`;

const NORMAL_FROM_HEIGHT = (fn, strength) => /* glsl */ `
uniform float texel;
void main() {
  float hl = ${fn}(vUv - vec2(texel, 0.0));
  float hr = ${fn}(vUv + vec2(texel, 0.0));
  float hd = ${fn}(vUv - vec2(0.0, texel));
  float hu = ${fn}(vUv + vec2(0.0, texel));
  vec3 n = normalize(vec3((hl - hr) * ${strength.toFixed(3)}, (hd - hu) * ${strength.toFixed(3)}, 1.0));
  gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
}
`;

export function createLibrary(baker) {
  const size = 2048;

  // ---------------------------------------------------------------- walnut
  const woodAlbedo = baker.bake(
    NOISE_2D + WOOD_FIELD + /* glsl */ `
    uniform vec3 deep;
    uniform vec3 mid;
    uniform vec3 light;
    void main() {
      vec4 w = woodField(vUv);
      vec3 c = mix(deep, mid, smoothstep(0.28, 0.6, w.y));
      c = mix(c, light, smoothstep(0.55, 0.82, w.y) * 0.85);
      c *= 1.0 - w.x * 0.45;
      c *= 1.0 - w.z * 0.5;
      c *= 0.9 + 0.2 * pnoise(vec2(vUv.x * 30.0, vUv.y * 700.0 + w.y * 40.0), vec2(30.0, 700.0));
      gl_FragColor = vec4(c, 1.0);
    }`,
    { width: size, srgb: true, uniforms: { seed: { value: 3.1 }, deep: col('#321a0f'), mid: col('#6a3a1d'), light: col('#9d6434') } },
  );
  const woodRough = baker.bake(
    NOISE_2D + WOOD_FIELD + /* glsl */ `
    void main() {
      vec4 w = woodField(vUv);
      float smudge = pfbm(vUv + 7.0, vec2(4.0), 5);
      float r = 0.55 + w.z * 0.35 + w.x * 0.05 + (smudge - 0.5) * 0.35;
      gl_FragColor = vec4(vec3(r), 1.0);
    }`,
    { width: size, uniforms: { seed: { value: 3.1 } } },
  );
  const woodNormal = baker.bake(
    NOISE_2D + WOOD_FIELD + 'float woodHeight(vec2 uv) { return woodField(uv).w; }\n' + NORMAL_FROM_HEIGHT('woodHeight', 0.9),
    { width: size, uniforms: { seed: { value: 3.1 }, texel: { value: 1 / size } } },
  );

  // ---------------------------------------------------------------- brass
  const BRASS_FIELD = /* glsl */ `
    float scratchLayer(vec2 uv, vec2 k, float freq, float seed) {
      float across = dot(uv, k);
      float along = dot(uv, vec2(-k.y, k.x));
      float n = pnoise(vec2(across * freq, along * 5.0) + seed, vec2(freq, 5.0));
      float gate = smoothstep(0.55, 0.8, pnoise(vec2(across * 7.0, along * 9.0) + seed, vec2(7.0, 9.0)));
      return smoothstep(0.82, 1.0, n) * gate;
    }
    float brassScratch(vec2 uv) {
      return scratchLayer(uv, vec2(1.0, 0.0), 220.0, 1.0)
           + scratchLayer(uv, vec2(2.0, 1.0), 110.0, 4.0)
           + scratchLayer(uv, vec2(1.0, -3.0), 90.0, 9.0)
           + scratchLayer(uv, vec2(0.0, 1.0), 260.0, 13.0);
    }
    float brassSmudge(vec2 uv) {
      return pfbm(uv + pfbm(uv, vec2(5.0), 4) * 0.25, vec2(4.0), 6);
    }
    float brassHeight(vec2 uv) {
      return -brassScratch(uv) * 0.35 + pnoise(uv * 700.0, vec2(700.0)) * 0.08;
    }
  `;
  const brassAlbedo = baker.bake(
    NOISE_2D + BRASS_FIELD + /* glsl */ `
    uniform vec3 base;
    uniform vec3 tarnish;
    void main() {
      float s = brassSmudge(vUv);
      float t = smoothstep(0.5, 0.78, brassSmudge(vUv + 0.41));
      vec3 c = mix(base, tarnish, t * 0.55);
      c *= 0.93 + s * 0.14;
      gl_FragColor = vec4(c, 1.0);
    }`,
    { width: 1024, srgb: true, uniforms: { base: col('#d2ad66'), tarnish: col('#8d6a37') } },
  );
  const brassRough = baker.bake(
    NOISE_2D + BRASS_FIELD + /* glsl */ `
    void main() {
      float s = brassSmudge(vUv);
      float t = smoothstep(0.5, 0.78, brassSmudge(vUv + 0.41));
      float r = 0.5 + (s - 0.5) * 0.55 + t * 0.3 + brassScratch(vUv) * 0.28;
      gl_FragColor = vec4(vec3(clamp(r, 0.0, 1.0)), 1.0);
    }`,
    { width: 1024 },
  );
  const brassNormal = baker.bake(NOISE_2D + BRASS_FIELD + NORMAL_FROM_HEIGHT('brassHeight', 0.5), {
    width: 1024,
    uniforms: { texel: { value: 1 / 1024 } },
  });

  // ---------------------------------------------------------------- leather
  const LEATHER_FIELD = /* glsl */ `
    float leatherHeight(vec2 uv) {
      vec2 warp = vec2(pfbm(uv, vec2(9.0), 3), pfbm(uv + 0.5, vec2(9.0), 3)) - 0.5;
      vec3 v = pvoronoi(uv * 54.0 + warp * 2.2, vec2(54.0));
      float pebble = smoothstep(0.0, 0.42, v.y - v.x);
      float crease = 1.0 - abs(pfbm(uv + warp * 0.08, vec2(6.0), 4) - 0.5) * 2.0;
      return pebble * 0.75 + pnoise(uv * 420.0, vec2(420.0)) * 0.12 - smoothstep(0.9, 1.0, crease) * 0.35;
    }
  `;
  const leatherNormal = baker.bake(NOISE_2D + LEATHER_FIELD + NORMAL_FROM_HEIGHT('leatherHeight', 1.6), {
    width: 1024,
    uniforms: { texel: { value: 1 / 1024 } },
  });
  const leatherRough = baker.bake(
    NOISE_2D + LEATHER_FIELD + /* glsl */ `
    void main() {
      float h = leatherHeight(vUv);
      float wear = pfbm(vUv + 3.0, vec2(3.0), 5);
      gl_FragColor = vec4(vec3(0.78 - h * 0.2 + (wear - 0.5) * 0.4), 1.0);
    }`,
    { width: 1024 },
  );
  const leatherTone = baker.bake(
    NOISE_2D + LEATHER_FIELD + /* glsl */ `
    void main() {
      float h = leatherHeight(vUv);
      float wear = pfbm(vUv + 3.0, vec2(3.0), 5);
      float v = 0.72 + h * 0.2 + (wear - 0.5) * 0.45;
      gl_FragColor = vec4(vec3(v), 1.0);
    }`,
    { width: 1024, srgb: true },
  );

  /** A separately tiled grain for large leather pieces such as the desk inlay. */
  function leatherGrain(repeatX, repeatY) {
    const texture = baker.bake(NOISE_2D + LEATHER_FIELD + NORMAL_FROM_HEIGHT('leatherHeight', 1.4), {
      width: 1024,
      uniforms: { texel: { value: 1 / 1024 } },
    });
    texture.repeat.set(repeatX, repeatY);
    return texture;
  }

  // ---------------------------------------------------------------- paper
  const paperAlbedo = baker.bake(
    NOISE_2D + /* glsl */ `
    uniform vec3 base;
    uniform vec3 stain;
    void main() {
      float fibre = pfbm(vUv, vec2(90.0, 160.0), 3);
      float cloud = pfbm(vUv + 2.0, vec2(4.0), 5);
      vec3 spots = pvoronoi(vUv * 34.0, vec2(34.0));
      float fox = smoothstep(0.16, 0.02, spots.x) * step(0.9, spots.z);
      vec3 c = base * (0.95 + fibre * 0.1);
      c = mix(c, stain, smoothstep(0.48, 0.8, cloud) * 0.35);
      c = mix(c, stain * 0.7, fox * 0.55);
      gl_FragColor = vec4(c, 1.0);
    }`,
    { width: 1024, srgb: true, uniforms: { base: col('#e8d9b5'), stain: col('#b99560') } },
  );

  // ---------------------------------------------------------------- materials
  function make(params, bounce) {
    const m = new THREE.MeshStandardMaterial(params);
    m.userData.bounce = new THREE.Color(bounce ?? params.color ?? '#888888');
    return m;
  }

  function physical(params, bounce) {
    const m = new THREE.MeshPhysicalMaterial(params);
    m.userData.bounce = new THREE.Color(bounce ?? params.color ?? '#888888');
    return m;
  }

  const wood = (tint, rough, coat, bounce) =>
    physical(
      {
        color: tint,
        map: woodAlbedo,
        roughnessMap: woodRough,
        normalMap: woodNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: rough,
        metalness: 0,
        clearcoat: coat,
        clearcoatRoughness: 0.16,
      },
      bounce,
    );

  const brass = (tint, rough, extra = {}) =>
    make(
      {
        color: tint,
        map: brassAlbedo,
        roughnessMap: brassRough,
        normalMap: brassNormal,
        normalScale: new THREE.Vector2(0.18, 0.18),
        metalness: 1,
        roughness: rough,
        ...extra,
      },
      '#b8934f',
    );

  const leather = (color, rough = 0.78, scale = 0.9) =>
    physical(
      {
        color,
        map: leatherTone,
        normalMap: leatherNormal,
        roughnessMap: leatherRough,
        normalScale: new THREE.Vector2(scale, scale),
        roughness: rough,
        clearcoat: 0.12,
        clearcoatRoughness: 0.4,
      },
      color,
    );

  const materials = {
    walnut: wood('#ffffff', 0.62, 0.5, '#4a2a18'),
    walnutSatin: wood('#d9c3b4', 0.85, 0.2, '#3a2012'),
    ebony: wood('#57433d', 0.5, 0.7, '#1c120e'),
    mahogany: wood('#ffb59a', 0.6, 0.55, '#5a2414'),
    oak: wood('#fff0d0', 0.75, 0.2, '#6b4a26'),

    brass: brass('#ffffff', 0.55),
    brassPolished: brass('#fff4d8', 0.28),
    brassAged: brass('#b79a78', 0.85),
    gold: brass('#ffe2a0', 0.42),
    copper: brass('#ffa585', 0.55),

    steel: make({ color: '#c9ccd2', metalness: 1, roughness: 0.32, roughnessMap: brassRough }, '#808488'),
    iron: make({ color: '#2b2a2c', metalness: 0.9, roughness: 0.55, roughnessMap: brassRough }, '#141314'),

    leatherGreen: leather('#1f4a38'),
    leatherRed: leather('#6a1e1a'),
    leatherBlue: leather('#1d2c4f'),
    leatherBrown: leather('#6b3f22'),
    leatherBlack: leather('#1d1815', 0.7),

    paper: make({ color: '#ffffff', map: paperAlbedo, roughness: 0.92 }, '#c9b78d'),
    paperEdge: make({ color: '#e3d2a8', roughness: 0.95 }, '#b9a377'),
    velvet: physical({ color: '#4d0c14', roughness: 0.95, sheen: 1, sheenColor: new THREE.Color('#c8404a'), sheenRoughness: 0.45 }, '#3a0a10'),
    wax: physical({ color: '#e9dcb8', roughness: 0.42, sheen: 0.3, sheenColor: new THREE.Color('#fff1c9'), clearcoat: 0.25, clearcoatRoughness: 0.35 }, '#cbbd94'),
    ivory: physical({ color: '#efe6d0', roughness: 0.35, clearcoat: 0.4 }, '#c9c0a8'),
    black: make({ color: '#0c0a09', roughness: 0.6 }, '#000000'),

    // Clear glass is drawn as the light it reflects, added over what lies behind it.
    glass: physical(
      {
        color: '#000000',
        metalness: 0,
        roughness: 0.035,
        ior: 1.5,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        envMapIntensity: 2.4,
      },
      '#111111',
    ),

    textures: { woodAlbedo, woodRough, woodNormal, brassAlbedo, brassRough, brassNormal, leatherNormal, leatherRough, leatherTone, paperAlbedo },
    leatherGrain,
  };

  return materials;
}
