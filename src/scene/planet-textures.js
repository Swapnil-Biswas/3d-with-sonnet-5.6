import * as THREE from 'three';
import { NOISE_3D } from '../materials/glsl.js';
import { makeCanvas } from '../materials/bake.js';
import { mapContext } from './worldmap.js';
import { mulberry32 } from '../core/util.js';

function baked(baker, body, uniforms = {}) {
  return baker.bake(
    NOISE_3D +
      body +
      /* glsl */ `
      void main() {
        vec3 d = sphereDir(vUv);
        gl_FragColor = vec4(surface(d), 1.0);
      }`,
    { width: 512, height: 256, srgb: true, uniforms },
  );
}

const c = (hex) => ({ value: new THREE.Color(hex) });

function rocky(baker, low, high, dark, craterAmount) {
  return baked(
    baker,
    /* glsl */ `
    uniform vec3 low;
    uniform vec3 high;
    uniform vec3 dark;
    uniform float craterAmount;
    float craters(vec3 p, float s) {
      vec3 q = p * s;
      vec3 i = floor(q);
      float v = 0.0;
      for (int x = -1; x <= 1; x++)
      for (int y = -1; y <= 1; y++)
      for (int z = -1; z <= 1; z++) {
        vec3 cell = i + vec3(x, y, z);
        vec3 h = hash33(cell);
        if (h.x > 0.5) continue;
        float r = 0.2 + h.y * 0.35;
        float dd = length(q - cell - hash33(cell + 5.0)) / r;
        v += smoothstep(1.3, 1.0, dd) * smoothstep(0.7, 1.0, dd) - smoothstep(1.0, 0.3, dd) * 0.5;
      }
      return v;
    }
    vec3 surface(vec3 d) {
      float n = fbm3(d * 3.2, 6);
      vec3 col = mix(low, high, smoothstep(0.35, 0.68, n));
      col = mix(col, dark, smoothstep(0.52, 0.68, fbm3(d * 1.8 + 7.0, 5)) * 0.75);
      col *= 1.0 + (craters(d, 7.0) + craters(d, 17.0) * 0.6) * 0.3 * craterAmount;
      col *= 0.9 + 0.2 * fbm3(d * 30.0, 3);
      return col;
    }`,
    { low: c(low), high: c(high), dark: c(dark), craterAmount: { value: craterAmount } },
  );
}

function banded(baker, colors, { turbulence = 0.05, bands = 9, spot = 0 } = {}) {
  return baked(
    baker,
    /* glsl */ `
    uniform vec3 a;
    uniform vec3 b;
    uniform vec3 cc;
    uniform float turbulence;
    uniform float bands;
    uniform float spot;
    vec3 surface(vec3 d) {
      float warp = (fbm3(d * vec3(2.5, 7.0, 2.5), 5) - 0.5) * turbulence * 4.0;
      float y = d.y + warp * 0.35;
      float s = fbm3(vec3(0.0, y * bands, 0.0), 3);
      float t = fbm3(vec3(3.0, y * bands * 2.3, 1.0) + d * 0.4, 4);
      vec3 col = mix(a, b, smoothstep(0.35, 0.65, s));
      col = mix(col, cc, smoothstep(0.5, 0.72, t));
      col *= 0.92 + 0.16 * fbm3(d * vec3(9.0, 40.0, 9.0), 3);
      col *= 1.0 - smoothstep(0.72, 1.0, abs(d.y)) * 0.35;
      if (spot > 0.5) {
        vec3 centre = normalize(vec3(0.7, -0.34, 0.62));
        vec3 delta = d - centre;
        float r = length(vec2(length(delta.xz) * 0.62, delta.y * 1.35));
        float swirl = fbm3(d * 18.0 + warp, 4);
        col = mix(col, vec3(0.45, 0.13, 0.06) * (0.8 + swirl * 0.6), smoothstep(0.19, 0.12, r));
        col = mix(col, vec3(0.8, 0.7, 0.55), smoothstep(0.035, 0.0, abs(r - 0.2)) * 0.6);
      }
      return col;
    }`,
    {
      a: c(colors[0]),
      b: c(colors[1]),
      cc: c(colors[2]),
      turbulence: { value: turbulence },
      bands: { value: bands },
      spot: { value: spot },
    },
  );
}

export function earthTexture(baker) {
  const W = 1024;
  const H = 512;
  const [canvas, ctx] = makeCanvas(W, H);
  const ocean = ctx.createLinearGradient(0, 0, 0, H);
  ocean.addColorStop(0, '#27527a');
  ocean.addColorStop(0.5, '#17406b');
  ocean.addColorStop(1, '#27527a');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, W, H);
  const map = mapContext(ctx, W, H);
  map.land();
  ctx.fillStyle = '#5f7a3c';
  ctx.strokeStyle = 'rgba(190,215,230,0.55)';
  ctx.lineWidth = 1.2;
  ctx.fill();
  ctx.stroke();
  ctx.save();
  map.land();
  ctx.clip();
  const rand = mulberry32(61);
  const tones = ['#b69a5c', '#8a7a46', '#3f6234', '#c7ad72'];
  for (let i = 0; i < 1500; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const lat = 90 - (y / H) * 180;
    const desert = Math.abs(Math.abs(lat) - 23) < 13;
    const r = 4 + rand() * 18;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = desert ? tones[rand() < 0.7 ? 0 : 3] : tones[rand() < 0.6 ? 2 : 1];
    g.addColorStop(0, tone + 'cc');
    g.addColorStop(1, tone + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
  // Polar ice.
  for (const [y0, y1] of [
    [0, H * 0.07],
    [H, H * 0.88],
  ]) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(245,250,255,1)');
    g.addColorStop(0.75, 'rgba(235,244,255,0.85)');
    g.addColorStop(1, 'rgba(235,244,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
  }
  return baker.fromCanvas(canvas);
}

export function saturnRingTexture(baker) {
  const [canvas, ctx] = makeCanvas(512, 4);
  const rand = mulberry32(2);
  for (let x = 0; x < 512; x++) {
    const t = x / 511;
    let alpha = 0.76 + rand() * 0.24;
    if (t < 0.18) alpha *= t / 0.18 * 0.6;
    if (t > 0.6 && t < 0.67) alpha *= 0.08;
    if (t > 0.88 && t < 0.9) alpha *= 0.15;
    if (t > 0.97) alpha *= (1 - t) / 0.03;
    const v = 0.85 + rand() * 0.15 - (t < 0.3 ? 0.2 : 0);
    ctx.fillStyle = `rgba(${Math.round(226 * v)},${Math.round(204 * v)},${Math.round(160 * v)},${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, 4);
  }
  return baker.fromCanvas(canvas);
}

export function createPlanetTextures(baker) {
  return [
    rocky(baker, '#6f665c', '#b0a699', '#4a433d', 1.2),
    banded(baker, ['#d9b879', '#efdcae', '#c79a5a'], { turbulence: 0.16, bands: 4 }),
    earthTexture(baker),
    rocky(baker, '#8e3d1c', '#c4713c', '#5a2a18', 0.45),
    banded(baker, ['#b07a4e', '#e8d7b8', '#8a5638'], { turbulence: 0.045, bands: 9, spot: 1 }),
    banded(baker, ['#cda868', '#ead9a8', '#b08c55'], { turbulence: 0.02, bands: 8 }),
    banded(baker, ['#8cc4c9', '#a9d8d9', '#7fb6c2'], { turbulence: 0.012, bands: 4 }),
    banded(baker, ['#2f55a8', '#4a73c4', '#22408a'], { turbulence: 0.05, bands: 5 }),
  ];
}
