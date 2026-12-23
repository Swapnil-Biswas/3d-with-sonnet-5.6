import * as THREE from 'three';
import { NOISE_3D } from '../materials/glsl.js';
import { makeCanvas } from '../materials/bake.js';
import { paintBrushedBrass, SMALL_CAPS } from '../materials/canvas.js';
import { extrude } from '../core/geometry.js';
import { julianDay, planetPositions } from '../core/astro.js';
import { DEG, TAU, clamp, damp, mulberry32 } from '../core/util.js';

/**
 * What the telescope shows: the Moon as it stands tonight, Jupiter with its four
 * great moons where they are this minute, Saturn at its present tilt, the nebula
 * in Orion and the Pleiades. Each is drawn into a field texture which an
 * eyepiece shader then looks at, with air shimmer, focus and colour fringes.
 */

const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ------------------------------------------------------------------ ephemeris
/** Jupiter's great moons after Meeus, "Astronomical Algorithms" chapter 44. */
function galileanMoons(date) {
  const d = julianDay(date) - 2451545;
  const s = (x) => Math.sin(x * DEG);
  const c = (x) => Math.cos(x * DEG);
  const V = 172.74 + 0.00111588 * d;
  const M = 357.529 + 0.9856003 * d;
  const N = 20.02 + 0.0830853 * d + 0.329 * s(V);
  const J = 66.115 + 0.9025179 * d - 0.329 * s(V);
  const A = 1.915 * s(M) + 0.02 * s(2 * M);
  const B = 5.555 * s(N) + 0.168 * s(2 * N);
  const K = J + A - B;
  const R = 1.00014 - 0.01671 * c(M) - 0.00014 * c(2 * M);
  const r = 5.20872 - 0.25208 * c(N) - 0.00611 * c(2 * N);
  const delta = Math.sqrt(r * r + R * R - 2 * r * R * c(K));
  const psi = Math.asin((R / delta) * s(K)) / DEG;
  const lambda = 34.35 + 0.083091 * d + 0.329 * s(V) + B;
  const DS = 3.12 * s(lambda + 42.8);
  const DE = DS - 2.22 * s(psi) * c(lambda + 22) - 1.3 * ((r - delta) / delta) * s(lambda - 100.5);
  const t = d - delta / 173;
  const u1 = 163.8069 + 203.4058646 * t + psi - B;
  const u2 = 358.414 + 101.2916335 * t + psi - B;
  const u3 = 5.7176 + 50.234518 * t + psi - B;
  const u4 = 224.8092 + 21.48798 * t + psi - B;
  const G = 331.18 + 50.310482 * t;
  const H = 87.45 + 21.569231 * t;
  const u = [u1 + 0.473 * s(2 * (u1 - u2)), u2 + 1.065 * s(2 * (u2 - u3)), u3 + 0.165 * s(G), u4 + 0.843 * s(H)];
  const radius = [5.9057 - 0.0244 * c(2 * (u1 - u2)), 9.3966 - 0.0882 * c(2 * (u2 - u3)), 14.9883 - 0.0216 * c(G), 26.3627 - 0.1939 * c(H)];
  // In planet radii: x grows westward, z toward the observer.
  const moons = u.map((a, i) => ({ x: radius[i] * s(a), y: -radius[i] * c(a) * s(DE), z: radius[i] * c(a) }));
  return { moons, distance: delta };
}

/** How Saturn's rings are presented to us, and where the Sun stands. */
function saturnAspect(date) {
  const list = planetPositions(date);
  const earth = list.find((p) => p.name === 'Earth');
  const saturn = list.find((p) => p.name === 'Saturn');
  const x = saturn.x - earth.x;
  const y = saturn.y - earth.y;
  const z = saturn.z - earth.z;
  const lon = Math.atan2(y, x);
  const lat = Math.atan2(z, Math.hypot(x, y));
  const eps = 23.4393 * DEG;
  const ex = Math.cos(lat) * Math.cos(lon);
  const ey = Math.cos(lat) * Math.sin(lon) * Math.cos(eps) - Math.sin(lat) * Math.sin(eps);
  const ez = Math.cos(lat) * Math.sin(lon) * Math.sin(eps) + Math.sin(lat) * Math.cos(eps);
  const ra = Math.atan2(ey, ex);
  const dec = Math.asin(ez);
  const a0 = 40.589 * DEG;
  const d0 = 83.537 * DEG;
  const tilt = Math.asin(-Math.sin(d0) * Math.sin(dec) - Math.cos(d0) * Math.cos(dec) * Math.cos(a0 - ra));
  const lean = Math.atan2(Math.cos(d0) * Math.sin(a0 - ra), Math.sin(d0) * Math.cos(dec) - Math.cos(d0) * Math.sin(dec) * Math.cos(a0 - ra));
  const east = wrapPi(lon - Math.atan2(-earth.y, -earth.x));
  const phase = Math.abs(wrapPi(saturn.lon - lon));
  return { tilt, lean, sun: Math.sign(east) * phase, distance: Math.hypot(x, y, z) };
}

function moonDistance(date) {
  const d = julianDay(date) - 2451545;
  const M = (134.963 + 13.064993 * d) * DEG;
  const D = (297.85 + 12.190749 * d) * DEG;
  return 385000 - 20905 * Math.cos(M) - 3699 * Math.cos(2 * D - M) - 2956 * Math.cos(2 * D);
}

// -------------------------------------------------------------------- shaders
const screenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const COMMON = /* glsl */ `
  uniform vec2 centre;
  uniform float scale;
  uniform float px;
  varying vec2 vUv;
  ${NOISE_3D}

  // Faint stars fixed on the sky; they stay points however far you magnify.
  float fieldStars(vec2 p, float cell, float density) {
    vec2 c = floor(p / cell);
    float sum = 0.0;
    for (int i = -1; i <= 1; i++)
    for (int j = -1; j <= 1; j++) {
      vec2 k = c + vec2(float(i), float(j));
      vec3 h = hash33(vec3(k, 7.0));
      if (h.z > density) continue;
      vec2 s = (k + h.xy) * cell;
      float d = length(p - s) / px;
      float mag = fract(h.z * 91.7 + h.x * 13.1);
      sum += exp(-d * d * 0.55) * (0.08 + 1.6 * pow(mag, 8.0));
    }
    return sum;
  }

  vec3 starLight(vec2 p, vec2 s, float flux, vec3 tint) {
    float d = length(p - s) / px;
    if (d > 60.0) return vec3(0.0);
    float core = exp(-d * d / 3.0);
    float halo = 0.045 / (1.0 + d * d * 0.05) * (1.0 - smoothstep(25.0, 60.0, d));
    float ring = 0.04 * exp(-pow((d - 5.5) / 1.2, 2.0));
    return tint * flux * (core * 2.2 + halo + ring);
  }

  const vec3 SKY = vec3(0.0011, 0.0016, 0.0034);
`;

/** The near side of the Moon, seen square on: R holds brightness, G relief. */
const moonSurface = /* glsl */ `
  ${NOISE_3D}
  vec3 site(float lat, float lon) {
    float a = radians(lat);
    float o = radians(lon);
    return vec3(cos(a) * sin(o), sin(a), cos(a) * cos(o));
  }

  vec2 craterField(vec3 p, float scale, float chance) {
    vec3 q = p * scale;
    vec3 i = floor(q);
    vec2 sum = vec2(0.0);
    for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
    for (int z = -1; z <= 1; z++) {
      vec3 cell = i + vec3(float(x), float(y), float(z));
      vec3 h = hash33(cell);
      if (h.x > chance) continue;
      float rad = 0.17 + 0.4 * h.y * h.y * h.y;
      float t = length(q - cell - hash33(cell + 19.1)) / rad;
      if (t > 1.6) continue;
      float bowl = 1.0 - smoothstep(0.45, 1.0, t);
      float rim = smoothstep(0.62, 1.0, t) * (1.0 - smoothstep(1.0, 1.55, t));
      float peak = rad > 0.34 ? exp(-t * t * 30.0) * 0.22 : 0.0;
      float age = 0.45 + 0.55 * fract(h.z * 7.3);
      sum.x += (rim * 0.13 - bowl * 0.26 + peak * 0.5) * age * rad / scale;
      float fresh = step(0.9, h.z);
      sum.y += rim * (0.025 + fresh * 0.2) + fresh * (1.0 - smoothstep(0.7, 1.55, t)) * 0.07 - bowl * 0.012;
    }
    return sum;
  }

  // Seas merge where they meet: each adds its share, and the coastline is torn by noise.
  void sea(vec3 d, float ragged, float lat, float lon, float radius, float tone, inout float cover, inout float shade) {
    float a = degrees(length(d - site(lat, lon)));
    float m = 1.0 - smoothstep(0.62, 1.22, a / radius + ragged);
    if (m <= 0.0) return;
    shade = mix(shade, tone, m * (1.0 - cover * 0.5));
    cover = cover + m * (1.0 - cover);
  }

  void crater(vec3 d, float lat, float lon, float size, float floorTone, float bright, inout float h, inout float tone) {
    float r = radians(size);
    float t = length(d - site(lat, lon)) / r;
    if (t > 2.0) return;
    float bowl = 1.0 - smoothstep(0.62, 1.0, t);
    float rim = smoothstep(0.72, 1.0, t) * (1.0 - smoothstep(1.0, 1.55, t));
    float peak = exp(-t * t * 45.0);
    h = mix(h, (rim * 0.085 - bowl * 0.13 + peak * 0.06) * r, 1.0 - smoothstep(1.3, 1.9, t));
    tone = mix(tone, floorTone, 1.0 - smoothstep(0.7, 0.95, t));
    tone += rim * bright + bright * 0.45 * (1.0 - smoothstep(0.9, 1.9, t));
  }

  float rays(vec3 d, float lat, float lon, float reach, float seed) {
    vec3 c = site(lat, lon);
    float dist = length(d - c);
    if (dist > reach) return 0.0;
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), c));
    vec3 north = cross(c, east);
    float a = atan(dot(d, north), dot(d, east));
    vec2 w = vec2(cos(a), sin(a));
    float streak = noise3(vec3(w * 7.0, seed)) * 0.65 + noise3(vec3(w * 19.0, seed + 3.0)) * 0.5;
    streak = smoothstep(0.48, 0.82, streak);
    float fall = 1.0 - smoothstep(reach * 0.2, reach, dist);
    return streak * fall * (0.45 + 0.9 * fbm3(d * 34.0, 3)) * smoothstep(0.025, 0.07, dist);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float len = length(p);
    if (len > 0.9995) p *= 0.9995 / len;
    vec3 d = vec3(p, sqrt(max(0.0, 1.0 - dot(p, p))));

    // warp the ground before laying the seas, so no coast is a clean curve
    vec3 bend = vec3(fbm3(d * 3.3, 5), fbm3(d * 3.3 + 5.0, 5), fbm3(d * 3.3 + 11.0, 5)) - 0.5;
    vec3 w = normalize(d + bend * 0.27);
    float ragged = (fbm3(d * 8.0, 6) - 0.5) * 1.15 + (fbm3(d * 24.0, 4) - 0.5) * 0.42;
    float cover = 0.0;
    float shade = 0.25;
    sea(w, ragged, 33.0, -17.0, 18.5, 0.215, cover, shade);
    sea(w, ragged, 27.0, 18.0, 11.5, 0.22, cover, shade);
    sea(w, ragged, 9.0, 30.0, 14.0, 0.175, cover, shade);
    sea(w, ragged, 17.0, 59.0, 8.6, 0.19, cover, shade);
    sea(w, ragged, -7.0, 52.0, 12.0, 0.215, cover, shade);
    sea(w, ragged, -15.0, 34.0, 6.5, 0.23, cover, shade);
    sea(w, ragged, -20.0, -15.0, 12.0, 0.235, cover, shade);
    sea(w, ragged, -24.0, -39.0, 7.4, 0.2, cover, shade);
    sea(w, ragged, 20.0, -54.0, 21.0, 0.21, cover, shade);
    sea(w, ragged, 2.0, -44.0, 14.0, 0.23, cover, shade);
    sea(w, ragged, 42.0, -54.0, 12.0, 0.24, cover, shade);
    sea(w, ragged, -10.0, -23.0, 8.5, 0.22, cover, shade);
    sea(w, ragged, 13.0, 4.0, 5.5, 0.22, cover, shade);
    sea(w, ragged, 2.0, 1.0, 5.0, 0.26, cover, shade);
    sea(w, ragged, 7.0, -30.0, 10.0, 0.245, cover, shade);
    sea(w, ragged, 56.0, -28.0, 7.0, 0.27, cover, shade);
    sea(w, ragged, 58.0, -12.0, 6.0, 0.27, cover, shade);
    sea(w, ragged, 57.0, 5.0, 6.0, 0.27, cover, shade);
    sea(w, ragged, 56.0, 22.0, 6.0, 0.28, cover, shade);
    sea(w, ragged, 40.0, 29.0, 6.0, 0.25, cover, shade);
    sea(w, ragged, 2.0, 86.0, 7.0, 0.26, cover, shade);

    cover = smoothstep(0.08, 0.86, cover);
    float land = 0.49 + (fbm3(w * 6.0, 6) - 0.5) * 0.3 + (fbm3(d * 31.0, 4) - 0.5) * 0.12;
    float floods = shade + (fbm3(w * 7.0 + 2.0, 5) - 0.5) * 0.17 + (fbm3(d * 23.0, 5) - 0.5) * 0.07;
    float tone = mix(land, floods, cover);

    float rough = 1.0 - cover * 0.86;
    vec2 big = craterField(d, 6.0, 0.42);
    vec2 mid = craterField(d + 3.1, 13.0, 0.5);
    vec2 small = craterField(d + 7.7, 29.0, 0.55);
    vec2 tiny = craterField(d + 1.9, 70.0, 0.5);
    float h = (big.x * rough + mid.x * rough + small.x * (0.3 + 0.7 * rough) + tiny.x * 0.8) ;
    tone += (big.y * rough + mid.y * (0.25 + 0.75 * rough) * 0.8 + small.y * (0.35 + 0.65 * rough) * 0.5 + tiny.y * 0.24) * 0.75;
    tone += (fbm3(d * 92.0, 3) - 0.5) * 0.075;
    h += (fbm3(d * 55.0, 4) - 0.5) * 0.0045 * (0.3 + rough);
    h += (fbm3(d * 7.0, 4) - 0.5) * 0.012;
    h -= cover * 0.004;

    crater(d, -43.3, -11.4, 2.0, 0.54, 0.2, h, tone);
    crater(d, 9.6, -20.1, 2.1, 0.4, 0.17, h, tone);
    crater(d, 8.1, -38.0, 1.0, 0.45, 0.22, h, tone);
    crater(d, 23.7, -47.4, 0.95, 0.82, 0.24, h, tone);
    crater(d, 51.6, -9.4, 2.1, 0.19, 0.07, h, tone);
    crater(d, -5.5, -68.3, 3.2, 0.14, 0.02, h, tone);
    crater(d, -58.4, -14.4, 4.6, 0.47, 0.04, h, tone);
    crater(d, -9.3, -1.9, 3.0, 0.37, 0.035, h, tone);
    crater(d, -13.4, -2.8, 2.3, 0.39, 0.035, h, tone);
    crater(d, -18.2, -1.9, 1.9, 0.45, 0.07, h, tone);
    crater(d, -11.4, 26.4, 2.0, 0.42, 0.07, h, tone);
    crater(d, -13.2, 24.0, 1.9, 0.42, 0.03, h, tone);
    crater(d, -8.9, 61.0, 2.6, 0.55, 0.11, h, tone);
    crater(d, -25.3, 60.4, 3.2, 0.48, 0.07, h, tone);
    crater(d, 14.5, -11.3, 1.3, 0.36, 0.06, h, tone);
    crater(d, 29.7, -4.0, 1.8, 0.23, 0.08, h, tone);
    crater(d, 50.2, 17.4, 1.8, 0.45, 0.08, h, tone);
    crater(d, 44.3, 16.3, 1.4, 0.48, 0.11, h, tone);
    crater(d, 16.1, 46.8, 0.65, 0.8, 0.26, h, tone);
    crater(d, -17.6, -39.9, 2.3, 0.31, 0.06, h, tone);
    crater(d, -41.0, 0.0, 2.4, 0.5, 0.03, h, tone);
    crater(d, -33.0, 14.0, 2.2, 0.5, 0.04, h, tone);

    // splashes from countless young impacts
    float speck = smoothstep(0.7, 0.86, noise3(d * 38.0)) * smoothstep(0.45, 0.7, noise3(d * 11.0 + 4.0));
    tone += speck * 0.075;
    tone += rays(d, -43.3, -11.4, 1.55, 1.0) * (0.24 - cover * 0.1);
    tone += rays(d, 9.6, -20.1, 0.5, 5.0) * 0.15;
    tone += rays(d, 8.1, -38.0, 0.34, 9.0) * 0.15;
    tone += rays(d, 23.7, -47.4, 0.22, 13.0) * 0.12;
    tone += rays(d, 16.1, 46.8, 0.26, 17.0) * 0.14;

    gl_FragColor = vec4(clamp(tone, 0.04, 0.95), h, 0.0, 1.0);
  }
`;

const moonShader = /* glsl */ `
  ${COMMON}
  uniform sampler2D map;
  uniform vec3 sun;
  uniform float lit;
  uniform float texel;

  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * scale + centre;
    float r = length(p);
    vec3 col = SKY + vec3(0.02, 0.026, 0.04) * exp(-max(r - 1.0, 0.0) * 14.0) * lit;
    col += vec3(0.75, 0.82, 1.0) * fieldStars(p, 0.3, 0.14) * smoothstep(1.05, 1.3, r) * 0.3;

    float cover = 1.0 - smoothstep(1.0 - px, 1.0 + px, r);
    if (cover > 0.0) {
      vec2 q = r > 0.999 ? p * (0.999 / r) : p;
      vec3 n = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
      vec2 uv = q * 0.5 + 0.5;
      float e = texel * 1.2;
      vec2 sampled = texture2D(map, uv).rg;
      float albedo = sampled.r;
      float h = sampled.g;
      vec2 slope = vec2(
        texture2D(map, uv + vec2(e, 0.0)).g - texture2D(map, uv - vec2(e, 0.0)).g,
        texture2D(map, uv + vec2(0.0, e)).g - texture2D(map, uv - vec2(0.0, e)).g
      ) / (4.0 * e);
      vec3 bumped = normalize(n - vec3(slope, 0.0) * 1.7);
      float elev = dot(n, sun);
      float mu0 = max(dot(bumped, sun), 0.0);
      // Lunar soil throws light straight back, so a full Moon looks flat and bright to its edge.
      float light = mix(mu0 / (mu0 + max(n.z, 0.05)) * 2.0, mu0, 0.22);
      light *= smoothstep(-0.04, 0.09, elev);

      float shadow = 1.0;
      if (elev > -0.05 && elev < 0.34) {
        vec3 along = sun - n * elev;
        vec2 dir = along.xy / max(length(along), 0.001);
        float rise = elev / sqrt(max(1.0 - elev * elev, 0.01));
        for (int i = 1; i <= 14; i++) {
          float s = float(i) * float(i) * 0.00042 + float(i) * 0.0022;
          float over = (texture2D(map, uv + dir * s * 0.5).g - h) * 1.15 - s * rise;
          shadow = min(shadow, 1.0 - smoothstep(0.0, 0.0022, over));
        }
      }
      vec3 moon = vec3(1.0, 0.955, 0.885) * pow(albedo, 1.38) * light * mix(1.0, shadow, 0.9) * 0.95;
      moon += vec3(0.45, 0.62, 1.0) * albedo * 0.011; // earthshine
      // a breath of colour: the darker seas lean blue, the highlands warm
      moon *= mix(vec3(0.94, 0.98, 1.04), vec3(1.02, 1.0, 0.97), smoothstep(0.2, 0.45, albedo));
      col = mix(col, moon, cover);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const jupiterShader = /* glsl */ `
  ${COMMON}
  uniform vec3 moons[4];
  uniform float spin;

  float bump(float x, float c, float w) {
    float t = (x - c) / w;
    return exp(-t * t);
  }

  vec3 surface(vec3 n) {
    float lat0 = asin(clamp(n.y, -1.0, 1.0));
    float lon = atan(n.x, n.z) + spin;
    vec3 d = vec3(cos(lat0) * sin(lon), sin(lat0), cos(lat0) * cos(lon));
    float warp = (fbm3(d * vec3(4.0, 11.0, 4.0), 5) - 0.5) * 7.0;
    float swirl = (fbm3(d * vec3(15.0, 30.0, 15.0), 4) - 0.5);
    float lat = degrees(lat0) + warp * 0.8 + swirl * 4.0;
    vec3 col = vec3(0.8, 0.7, 0.53);
    col = mix(col, vec3(0.9, 0.83, 0.68), bump(lat, 1.0, 7.0));
    col = mix(col, vec3(0.43, 0.23, 0.11), bump(lat, 13.5, 4.4) * 0.95);
    col = mix(col, vec3(0.5, 0.3, 0.16), bump(lat, -15.0, 5.6) * 0.9);
    col = mix(col, vec3(0.57, 0.41, 0.27), bump(lat, 28.0, 2.8) * 0.8);
    col = mix(col, vec3(0.6, 0.45, 0.31), bump(lat, -31.0, 3.0) * 0.8);
    col = mix(col, vec3(0.52, 0.4, 0.3), bump(lat, 39.0, 2.2) * 0.6);
    col = mix(col, vec3(0.6, 0.55, 0.47), bump(lat, -4.0, 1.6) * 0.5);
    col = mix(col, vec3(0.34, 0.29, 0.25), smoothstep(40.0, 72.0, abs(lat)));
    col *= 0.88 + 0.24 * fbm3(d * vec3(5.0, 44.0, 5.0), 4);
    col *= 1.0 + swirl * 0.5 * (bump(lat, 12.0, 8.0) + bump(lat, -15.0, 9.0));
    // the Great Red Spot
    float dlon = atan(sin(lon - 0.4), cos(lon - 0.4));
    float s = length(vec2(degrees(dlon) / 12.5, (degrees(lat0) + 21.0) / 6.8)) + swirl * 0.25;
    col = mix(col, vec3(0.86, 0.76, 0.6), bump(s, 1.15, 0.2) * 0.8);
    col = mix(col, vec3(0.62, 0.23, 0.1), 1.0 - smoothstep(0.65, 1.02, s));
    return col;
  }

  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * scale + centre;
    const float flattening = 0.935;
    vec2 e = vec2(p.x, p.y / flattening);
    float r = length(e);
    vec3 col = SKY + vec3(0.75, 0.82, 1.0) * fieldStars(p, 3.4, 0.16) * 0.22;
    col += vec3(0.03, 0.025, 0.018) * exp(-max(r - 1.0, 0.0) * 3.2);

    float cover = 1.0 - smoothstep(1.0 - px * 1.1, 1.0 + px * 1.1, r);
    if (cover > 0.0) {
      vec2 q = r > 0.999 ? e * (0.999 / r) : e;
      vec3 n = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
      float limb = pow(max(n.z, 0.02), 0.45);
      vec3 globe = surface(n);
      // a touch more colour than the glare would otherwise let through
      globe = mix(vec3(dot(globe, vec3(0.299, 0.587, 0.114))), globe, 1.3);
      col = mix(col, max(globe, 0.0) * limb * 0.56, cover);
    }

    vec3 tint[4] = vec3[4](vec3(1.0, 0.84, 0.52), vec3(0.96, 0.93, 0.86), vec3(0.9, 0.82, 0.7), vec3(0.66, 0.6, 0.55));
    float size[4] = float[4](0.0255, 0.0219, 0.0368, 0.0337);
    for (int i = 0; i < 4; i++) {
      vec3 m = moons[i];
      if (m.z < 0.0 && length(vec2(m.x, m.y / flattening)) < 1.0) continue; // behind the planet
      float rad = max(size[i], px * 1.5);
      float d = length(p - m.xy);
      float disc = 1.0 - smoothstep(rad - px, rad + px, d);
      float glow = exp(-pow(d / (rad * 2.6), 2.0)) * 0.14;
      col = mix(col, tint[i] * 0.95, disc);
      col += tint[i] * glow;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const saturnShader = /* glsl */ `
  ${COMMON}
  uniform float tilt;
  uniform float lean;
  uniform vec3 sun;

  float annulus(float r, float a, float b, float soft) {
    return smoothstep(a - soft, a + soft, r) * (1.0 - smoothstep(b - soft, b + soft, r));
  }

  vec4 ring(float rr) {
    float soft = max(px * 0.6, 0.004);
    float fine = noise3(vec3(rr * 48.0, 3.1, 1.0)) * 0.6 + noise3(vec3(rr * 160.0, 5.7, 2.0)) * 0.4;
    float c = annulus(rr, 1.24, 1.52, soft);
    float b = annulus(rr, 1.525, 1.945, soft);
    float a = annulus(rr, 2.025, 2.27, soft) * (1.0 - 0.8 * annulus(rr, 2.208, 2.228, soft));
    vec3 col = vec3(0.4, 0.33, 0.25) * c
      + mix(vec3(0.7, 0.57, 0.37), vec3(0.94, 0.84, 0.6), smoothstep(1.55, 1.82, rr)) * b
      + vec3(0.72, 0.64, 0.49) * a;
    float alpha = c * (0.14 + 0.2 * fine) + b * (0.82 + 0.17 * fine) + a * 0.76;
    return vec4(col / max(c + b + a, 0.001) * (0.78 + 0.42 * fine), alpha);
  }

  vec3 bands(float lat, vec3 d) {
    float w = lat + (fbm3(d * vec3(3.0, 9.0, 3.0), 4) - 0.5) * 6.0;
    vec3 col = vec3(0.76, 0.61, 0.36);
    col = mix(col, vec3(0.88, 0.75, 0.48), exp(-pow(w / 9.0, 2.0)));
    col = mix(col, vec3(0.52, 0.37, 0.2), exp(-pow((abs(w) - 17.0) / 4.0, 2.0)) * 0.8);
    col = mix(col, vec3(0.64, 0.49, 0.28), exp(-pow((abs(w) - 33.0) / 4.0, 2.0)) * 0.6);
    col = mix(col, vec3(0.42, 0.39, 0.3), smoothstep(48.0, 76.0, abs(w)));
    col *= 0.93 + 0.14 * fbm3(d * vec3(4.0, 36.0, 4.0), 3);
    return col;
  }

  void main() {
    vec2 sky = (vUv * 2.0 - 1.0) * scale + centre;
    float cl = cos(lean), sl = sin(lean);
    vec2 p = vec2(cl * sky.x + sl * sky.y, -sl * sky.x + cl * sky.y);
    float cb = cos(tilt);
    float sb = sin(tilt);
    if (abs(sb) < 0.035) sb = sb < 0.0 ? -0.035 : 0.035;
    const float c = 0.902;
    vec3 pole = vec3(0.0, cb, sb);
    vec3 other = vec3(0.0, -sb, cb);

    vec3 col = SKY + vec3(0.75, 0.82, 1.0) * fieldStars(sky, 1.35, 0.11) * 0.2;

    // the rings: where this line of sight crosses their plane
    float zr = -p.y * cb / sb;
    vec3 q = vec3(p, zr);
    vec4 rg = ring(length(q));
    float ringLight = 1.0;
    {
      vec3 qs = vec3(q.x, dot(q, pole) / c, dot(q, other));
      vec3 ss = vec3(sun.x, dot(sun, pole) / c, dot(sun, other));
      float a = dot(ss, ss);
      float b = 2.0 * dot(qs, ss);
      float disc = b * b - 4.0 * a * (dot(qs, qs) - 1.0);
      if (disc > 0.0 && (-b + sqrt(disc)) / (2.0 * a) > 0.0) ringLight = 0.05;
    }
    vec3 ringCol = rg.rgb * ringLight * 0.8;

    // the globe, a flattened spheroid
    float A = sb * sb / (c * c) + cb * cb;
    float B = 2.0 * p.y * sb * cb * (1.0 / (c * c) - 1.0);
    float C = p.x * p.x + p.y * p.y * (cb * cb / (c * c) + sb * sb) - 1.0;
    float zp = (-B + sqrt(max(0.0, B * B - 4.0 * A * C))) / (2.0 * A);
    float projected = sqrt(c * c * cb * cb + sb * sb);
    float edge = length(vec2(p.x, p.y / projected));
    float cover = 1.0 - smoothstep(1.0 - px * 1.1, 1.0 + px * 1.1, edge);

    vec3 outside = mix(col, ringCol, rg.a);
    if (cover > 0.0) {
      vec3 P = vec3(p, zp);
      float yy = dot(P, pole);
      float zz = dot(P, other);
      vec3 n = normalize(vec3(P.x, 0.0, 0.0) + pole * (yy / (c * c)) + other * zz);
      float lat = degrees(asin(clamp(yy / c, -1.0, 1.0)));
      float diffuse = max(dot(n, sun), 0.0);
      vec3 globe = bands(lat, vec3(P.x, yy, zz)) * pow(diffuse, 0.6) * 0.62;
      globe = max(mix(vec3(dot(globe, vec3(0.299, 0.587, 0.114))), globe, 1.25), 0.0);
      // shadow of the rings across the globe
      float t = -yy / dot(sun, pole);
      if (t > 0.0) globe *= 1.0 - ring(length(P + sun * t)).a * 0.82;
      vec3 inside = zr > zp ? mix(globe, ringCol, rg.a) : globe;
      outside = mix(outside, inside, cover);
    }
    gl_FragColor = vec4(outside, 1.0);
  }
`;

/** The Orion Nebula, one unit to a quarter of a degree. */
const nebulaSurface = /* glsl */ `
  ${NOISE_3D}
  float n2(vec2 p, int o) { return fbm3(vec3(p, 0.37), o); }

  // nearness to a tapering, curving stroke of gas
  float plume(vec2 p, vec2 a, vec2 b, vec2 c, float w0, float w1) {
    float best = 0.0;
    for (int i = 0; i <= 26; i++) {
      float t = float(i) / 26.0;
      vec2 q = mix(mix(a, b, t), mix(b, c, t), t);
      float w = mix(w0, w1, t);
      float v = exp(-dot(p - q, p - q) / (w * w)) * (1.0 - t * 0.65);
      best = max(best, v);
    }
    return best;
  }

  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 ab = b - a;
    float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
    return length(p - a - ab * t);
  }

  float oval(vec2 p, vec2 at, vec2 size) {
    vec2 d = (p - at) / size;
    return exp(-dot(d, d));
  }

  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * 2.4;
    vec2 warp = vec2(n2(p * 1.7, 6), n2(p * 1.7 + 5.2, 6)) - 0.5;
    vec2 fine = vec2(n2(p * 5.5 + 9.0, 5), n2(p * 5.5 + 3.0, 5)) - 0.5;
    vec2 q = p + warp * 0.6;
    vec2 w = q + fine * 0.17;

    float heart = oval(w, vec2(0.05, -0.05), vec2(0.34, 0.26));
    float bar = exp(-pow(segment(w, vec2(-0.38, -0.34), vec2(0.34, -0.14)) / 0.07, 2.0));
    float east = plume(w, vec2(-0.08, -0.2), vec2(-0.9, -0.15), vec2(-1.12, -1.0), 0.27, 0.1);
    float west = plume(w, vec2(0.18, 0.08), vec2(1.25, 0.12), vec2(0.82, -1.3), 0.3, 0.12);
    float north = plume(w, vec2(0.15, 0.12), vec2(0.55, 0.6), vec2(1.15, 0.75), 0.18, 0.1);
    float shell = oval(q, vec2(0.05, -0.3), vec2(1.25, 1.0));
    float veil = shell * smoothstep(0.38, 0.72, n2(q * 2.6 + 2.0, 6));
    float m43 = oval(w, vec2(-0.2, 0.56), vec2(0.17, 0.19));
    float blue = oval(q, vec2(0.05, 1.35), vec2(0.6, 0.35));

    float mouth = 1.0 - 0.88 * exp(-pow(segment(w, vec2(-0.8, 0.55), vec2(-0.08, 0.1)) / 0.13, 2.0));
    float lane = 1.0 - 0.8 * exp(-pow((w.y - 0.33 - 0.12 * w.x) / 0.07, 2.0)) * (1.0 - smoothstep(0.35, 0.95, abs(w.x + 0.1)));
    float grain = 0.5 + 1.0 * n2(q * 4.2, 6);
    float dust = 1.0 - 0.65 * smoothstep(0.5, 0.72, n2(q * 3.3 + 11.0, 5));
    float fil = pow(1.0 - abs(n2(w * 3.8, 5) * 2.0 - 1.0), 4.0);

    vec3 col = vec3(0.5, 0.8, 0.74) * heart * 0.95;
    col += vec3(0.95, 0.9, 0.8) * bar * 0.34;
    col += vec3(0.62, 0.25, 0.34) * (east * 0.62 + west * 0.55 + north * 0.3);
    col += vec3(0.2, 0.36, 0.42) * oval(w, vec2(0.0, -0.12), vec2(0.72, 0.55)) * 0.4;
    col += vec3(0.26, 0.09, 0.11) * veil * 0.55;
    col *= grain * dust * mouth * lane;
    col += vec3(0.45, 0.25, 0.3) * fil * (east + west + shell * 0.25) * 0.3 * dust;
    col += vec3(0.55, 0.45, 0.55) * m43 * grain * 0.55;
    col += vec3(0.16, 0.24, 0.5) * blue * smoothstep(0.35, 0.75, n2(q * 3.0 + 4.0, 5)) * 0.5;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const orionShader = /* glsl */ `
  ${COMMON}
  uniform sampler2D map;
  uniform vec4 stars[48];
  uniform int count;

  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * scale + centre;
    vec2 uv = p / 4.8 + 0.5;
    float inside = (1.0 - smoothstep(0.8, 1.0, abs(p.x) / 2.4)) * (1.0 - smoothstep(0.8, 1.0, abs(p.y) / 2.4));
    vec3 col = SKY + texture2D(map, uv).rgb * inside * 0.62;
    col += vec3(0.75, 0.82, 1.0) * fieldStars(p, 0.21, 0.3) * 0.32;
    for (int i = 0; i < 48; i++) {
      if (i >= count) break;
      vec4 s = stars[i];
      vec3 tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.66), s.w);
      col += starLight(p, s.xy, s.z, tint);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const pleiadesShader = /* glsl */ `
  ${COMMON}
  uniform vec4 stars[48];
  uniform int count;

  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * scale + centre;
    vec3 col = SKY + vec3(0.75, 0.82, 1.0) * fieldStars(p, 0.13, 0.42) * 0.3;

    // blue dust lit by the young stars, drawn out into fine streaks
    float c = 0.82;
    float s = 0.57;
    for (int i = 0; i < 6; i++) {
      vec4 st = stars[i];
      vec2 at = st.xy + (i == 4 ? vec2(0.02, -0.12) : vec2(0.0));
      vec2 d = p - at;
      float reach = i == 4 ? 0.3 : i == 0 ? 0.24 : 0.17;
      float glow = exp(-dot(d, d) / (reach * reach));
      if (glow < 0.003) continue;
      vec2 rd = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
      float streak = fbm3(vec3(rd.x * 3.0, rd.y * 24.0 + fbm3(vec3(d * 6.0, 1.0), 3) * 3.0, float(i) * 7.0), 5);
      float wisp = smoothstep(0.22, 0.86, streak);
      col += vec3(0.09, 0.19, 0.5) * glow * (0.3 + 0.85 * wisp) * (i == 4 ? 0.34 : 0.19);
    }

    for (int i = 0; i < 48; i++) {
      if (i >= count) break;
      vec4 st = stars[i];
      vec3 tint = mix(vec3(0.66, 0.78, 1.0), vec3(1.0, 0.9, 0.75), st.w);
      col += starLight(p, st.xy, st.z, tint);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** The eyepiece itself. */
const lensShader = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 size;
  uniform vec2 centre;
  uniform float radius;
  uniform float blur;
  uniform float texel;
  uniform float time;
  uniform float open;
  uniform vec2 shake;
  varying vec2 vUv;
  ${NOISE_3D}

  void main() {
    vec2 p = (vUv - 0.5) * size - centre;
    float len = length(p);
    float r = len / radius;
    vec3 col = vec3(0.0);
    if (r < 1.0) {
      vec2 q = p / radius;
      // the air is never quite still
      vec2 air = vec2(noise3(vec3(q * 9.0, time * 3.4)), noise3(vec3(q * 9.0 + 23.0, time * 3.4))) - 0.5;
      vec2 uv = (q + shake) * 0.5 + 0.5 + air * 1.5 / radius;
      vec2 off = q * (0.0008 + r * r * r * 0.0034);
      if (blur < 0.004) {
        col.r = texture2D(map, uv + off * 0.5).r;
        col.g = texture2D(map, uv).g;
        col.b = texture2D(map, uv - off * 0.5).b;
      } else {
        float reach = blur * 0.1;
        float lod = max(0.0, log2(reach * texel * 0.26));
        for (int i = 0; i < 40; i++) {
          float a = float(i) * 2.39996323;
          float k = sqrt((float(i) + 0.5) / 40.0);
          vec2 o = vec2(cos(a), sin(a)) * k * reach * 0.5;
          col.r += textureLod(map, uv + o * (1.0 + blur * 0.08), lod).r;
          col.g += textureLod(map, uv + o, lod).g;
          col.b += textureLod(map, uv + o * (1.0 - blur * 0.08), lod).b;
        }
        col /= 40.0;
      }
      col *= (1.0 - 0.34 * pow(r, 6.0)) * (1.0 - smoothstep(0.978, 1.0, r)) * open;
    }
    // the brass of the field stop catching a little light, then the dark barrel
    vec2 dir = p / max(len, 1.0);
    float lip = exp(-pow((len - radius - 4.0) / 2.6, 2.0));
    col += vec3(0.13, 0.082, 0.032) * lip * (0.2 + 0.8 * pow(max(dot(dir, vec2(-0.55, 0.83)), 0.0), 2.0));
    float second = exp(-pow((r - 1.12) * 24.0, 2.0));
    col += vec3(0.0048, 0.0034, 0.0022) * second * (0.6 + 0.4 * dot(dir, vec2(0.6, -0.8)));
    col += vec3(0.0021, 0.0017, 0.0015) * smoothstep(1.0, 1.015, r) * (1.0 - smoothstep(1.0, 1.4, r));
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------------------------------------------------------------------- stars
function orionStars() {
  const list = [];
  const push = (x, y, mag, warm = 0.1) => list.push(new THREE.Vector4(x, y, Math.pow(2.512, 5.6 - mag) * 0.42, warm));
  // the Trapezium (east is to the left), offsets in arc seconds over 900
  const at = (east, north, mag, warm) => push(-east / 900, north / 900, mag, warm);
  at(0, 0, 5.1, 0.05);
  at(-9.6, 8.6, 6.7, 0.1);
  at(-4.9, 16, 7.9, 0.15);
  at(11.7, 6.3, 6.7, 0.08);
  // theta two, in a row to the south east
  at(96, -95, 5.0, 0.05);
  at(148, -98, 6.4, 0.1);
  at(217, -113, 8.2, 0.2);
  at(-270, 420, 7.0, 0.5);
  at(330, 450, 9.0, 0.3);
  const rand = mulberry32(42);
  while (list.length < 46) {
    const r = Math.pow(rand(), 0.7) * 1.9;
    const a = rand() * TAU;
    push(Math.cos(a) * r, Math.sin(a) * r, 8.2 + rand() * 3, rand());
  }
  return list;
}

// Right ascension and declination offsets from Alcyone.
const PLEIADES = [
  ['Alcyone', 56.8712, 24.1051, 2.87],
  ['Atlas', 57.2906, 24.0534, 3.62],
  ['Electra', 56.2189, 24.1133, 3.7],
  ['Maia', 56.4567, 24.3677, 3.87],
  ['Merope', 56.5815, 23.9484, 4.18],
  ['Taygeta', 56.3021, 24.4673, 4.3],
  ['Pleione', 57.2967, 24.1367, 5.09],
  ['Celaeno', 56.2009, 24.2894, 5.45],
  ['Asterope', 56.4769, 24.5545, 5.76],
  ['', 56.2907, 24.8393, 5.65],
];

function pleiadesStars() {
  const list = PLEIADES.map(([, ra, dec, mag]) => new THREE.Vector4((-(ra - 56.75) * Math.cos(24.1 * DEG)) / 0.6, (dec - 24.2) / 0.6, Math.pow(2.512, 4.4 - mag) * 1.15, 0.05));
  const rand = mulberry32(7);
  while (list.length < 46) {
    const r = Math.abs(rand() + rand() - 1) * 2.2;
    const a = rand() * TAU;
    list.push(new THREE.Vector4(Math.cos(a) * r, Math.sin(a) * r * 0.85, Math.pow(2.512, 4.4 - (7.2 + rand() * 3.4)) * 0.55, rand() * 0.8));
  }
  return list;
}

const siteXY = (lat, lon) => [Math.cos(lat * DEG) * Math.sin(lon * DEG), Math.sin(lat * DEG)];

export function createSkyView({ engine, baker, ui, interaction, audio, rig, date, phase, onLeave }) {
  const renderer = engine.renderer;
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const plane = new THREE.PlaneGeometry(2, 2);

  const target = new THREE.WebGLRenderTarget(512, 512, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const objectScene = new THREE.Scene();
  const objectQuad = new THREE.Mesh(plane);
  objectQuad.frustumCulled = false;
  objectScene.add(objectQuad);

  const lens = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: target.texture },
      size: { value: new THREE.Vector2(1, 1) },
      centre: { value: new THREE.Vector2() },
      radius: { value: 200 },
      blur: { value: 0 },
      texel: { value: 256 },
      time: { value: 0 },
      open: { value: 1 },
      shake: { value: new THREE.Vector2() },
    },
    vertexShader: screenVertex,
    fragmentShader: lensShader,
    depthTest: false,
    depthWrite: false,
  });
  const lensScene = new THREE.Scene();
  const lensQuad = new THREE.Mesh(plane, lens);
  lensQuad.frustumCulled = false;
  lensScene.add(lensQuad);

  // ------------------------------------------------------------- the objects
  const shared = () => ({ centre: { value: new THREE.Vector2() }, scale: { value: 1 }, px: { value: 0.01 } });
  const material = (fragmentShader, uniforms) =>
    new THREE.ShaderMaterial({ uniforms: { ...shared(), ...uniforms }, vertexShader: screenVertex, fragmentShader, depthTest: false, depthWrite: false });

  const moonSun = new THREE.Vector3(Math.sin(phase.elongation), 0.07, -Math.cos(phase.elongation)).normalize();
  const jupiter = galileanMoons(date);
  const saturn = saturnAspect(date);
  const moonsUniform = jupiter.moons.map((m) => new THREE.Vector3(m.x, m.y, m.z));
  let materials = null;

  /** The two painted surfaces are only made the first time someone looks. */
  function prepare() {
    if (materials) return;
    const clampWrap = THREE.ClampToEdgeWrapping;
    const moonMap = baker.bake(moonSurface, { width: 1536, height: 1536, type: THREE.HalfFloatType, wrap: clampWrap, strips: 12 });
    const nebulaMap = baker.bake(nebulaSurface, { width: 1024, height: 1024, type: THREE.HalfFloatType, wrap: clampWrap, strips: 8 });
    const orion = orionStars();
    const sisters = pleiadesStars();
    materials = {
      moon: material(moonShader, { map: { value: moonMap }, sun: { value: moonSun }, lit: { value: phase.illumination }, texel: { value: 1 / 1536 } }),
      jupiter: material(jupiterShader, { moons: { value: moonsUniform }, spin: { value: ((julianDay(date) / (9.925 / 24)) % 1) * TAU } }),
      saturn: material(saturnShader, {
        tilt: { value: saturn.tilt },
        lean: { value: saturn.lean },
        sun: { value: new THREE.Vector3(Math.sin(saturn.sun), 0.02, Math.cos(saturn.sun)).normalize() },
      }),
      orion: material(orionShader, { map: { value: nebulaMap }, stars: { value: pad(orion) }, count: { value: orion.length } }),
      pleiades: material(pleiadesShader, { stars: { value: pad(sisters) }, count: { value: sisters.length } }),
    };
  }

  function pad(list) {
    const out = list.slice(0, 48);
    while (out.length < 48) out.push(new THREE.Vector4());
    return out;
  }

  // ------------------------------------------------------------- the targets
  const percent = Math.round(phase.illumination * 100);
  const fmt = (n) => Math.round(n).toLocaleString('en-GB');
  const lightTime = (au) => `${Math.round(au * 8.317)} minutes`;

  const targets = {
    moon: {
      title: 'The Moon',
      body: 'The grey plains are old seas of lava. The bright spot low in the south, throwing long rays, is the crater Tycho. Relief shows best along the line between day and night.',
      facts: () => [
        ['Tonight', phase.name],
        ['Lit', `${percent}%`],
        ['Distance', `${fmt(moonDistance(date))} km`],
      ],
      low: 1.22,
      high: 0.42,
      reach: 1,
      names: [
        ['Tycho', ...siteXY(-43.3, -11.4)],
        ['Copernicus', ...siteXY(9.6, -20.1)],
        ['Kepler', ...siteXY(8.1, -38)],
        ['Aristarchus', ...siteXY(23.7, -47.4)],
        ['Plato', ...siteXY(51.6, -9.4)],
        ['Sea of Showers', ...siteXY(34, -17)],
        ['Sea of Serenity', ...siteXY(27, 18)],
        ['Sea of Tranquillity', ...siteXY(8, 31)],
        ['Sea of Crises', ...siteXY(17, 59)],
        ['Ocean of Storms', ...siteXY(14, -57)],
      ],
    },
    jupiter: {
      title: 'Jupiter',
      body: 'Two dark belts across a cream globe, and beside it the four moons Galileo saw in 1610. They stand where they truly are this minute.',
      facts: () => [
        ['Distance', `${jupiter.distance.toFixed(2)} AU`],
        ['Its light left', `${lightTime(jupiter.distance)} ago`],
      ],
      low: 28.5,
      high: 5.2,
      reach: 16,
      names: ['Io', 'Europa', 'Ganymede', 'Callisto'].map((n, i) => [n, () => (moonsUniform[i].z < 0 && Math.hypot(moonsUniform[i].x, moonsUniform[i].y) < 1.05 ? null : [moonsUniform[i].x, moonsUniform[i].y])]),
    },
    saturn: {
      title: 'Saturn',
      body: 'The rings turned edge on to us in 2025 and are slowly opening again. The dark gap that splits them was first seen by Cassini in 1675.',
      facts: () => [
        ['Distance', `${saturn.distance.toFixed(2)} AU`],
        ['Rings tipped', `${Math.abs(saturn.tilt / DEG).toFixed(1)}° to us`],
        ['Its light left', `${lightTime(saturn.distance)} ago`],
      ],
      low: 5.6,
      high: 2.55,
      reach: 2,
      names: [['Cassini’s Division', 1.985 * Math.cos(saturn.lean), 1.985 * Math.sin(saturn.lean)]],
    },
    orion: {
      title: 'The Orion Nebula',
      body: 'A cloud where new stars are being made, hanging in Orion’s sword. The four tight stars at its heart, the Trapezium, light the whole of it.',
      facts: () => [
        ['Catalogued as', 'Messier 42'],
        ['Distance', '1,340 light years'],
      ],
      low: 1.55,
      high: 0.42,
      reach: 1,
      names: [
        ['The Trapezium', 0, 0.11],
        ['Messier 43', -0.22, 0.58],
      ],
    },
    pleiades: {
      title: 'The Seven Sisters',
      body: 'A young cluster still wrapped in blue dust. Most eyes count six; the glass shows dozens.',
      facts: () => [
        ['Catalogued as', 'Messier 45'],
        ['Distance', '440 light years'],
        ['Age', '100 million years'],
      ],
      low: 1.4,
      high: 0.6,
      reach: 0.9,
      names: null, // filled below from the catalogue
    },
  };
  {
    const at = pleiadesStars();
    targets.pleiades.names = PLEIADES.slice(0, 7).map(([name], i) => [name, at[i].x, at[i].y]);
  }

  // ------------------------------------------------------------------ labels
  const labelCache = new Map();
  function label(text) {
    let l = labelCache.get(text);
    if (!l) labelCache.set(text, (l = ui.screenLabel(text)));
    return l;
  }
  function hideLabels() {
    for (const l of labelCache.values()) l.set(0, 0, false);
  }

  // ------------------------------------------------------- focus knob & fade
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a35e', metalness: 1, roughness: 0.32 });
  const knob = new THREE.Group();
  const wheel = new THREE.Group();
  {
    const shape = new THREE.Shape();
    const teeth = 46;
    for (let i = 0; i <= teeth * 2; i++) {
      const a = (i / (teeth * 2)) * TAU;
      const r = i % 2 ? 33 : 36;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    wheel.add(new THREE.Mesh(extrude(shape, 16, 1.4, 4, 2), brass));
    const [canvas, ctx] = makeCanvas(128, 128);
    paintBrushedBrass(ctx, 128, 128, { seed: 4 });
    ctx.strokeStyle = 'rgba(60,36,8,0.7)';
    ctx.lineWidth = 2;
    for (const r of [56, 30]) {
      ctx.beginPath();
      ctx.arc(64, 64, r, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(52,30,6,0.95)';
    ctx.beginPath();
    ctx.arc(64, 20, 5, 0, TAU);
    ctx.fill();
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.CircleGeometry(29, 48), new THREE.MeshStandardMaterial({ map, metalness: 0.9, roughness: 0.36 }));
    face.position.z = 8.3;
    wheel.add(face);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 12, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2), brass);
    boss.position.z = 8;
    wheel.add(boss);

    const [c2, t2] = makeCanvas(192, 48);
    t2.font = `28px ${SMALL_CAPS}`;
    t2.textAlign = 'center';
    t2.textBaseline = 'middle';
    t2.shadowColor = 'rgba(0,0,0,0.9)';
    t2.shadowBlur = 6;
    t2.fillStyle = '#f0ddb0';
    t2.fillText('Focus', 96, 26);
    const captionMap = new THREE.CanvasTexture(c2);
    captionMap.colorSpace = THREE.SRGBColorSpace;
    const caption = new THREE.Mesh(new THREE.PlaneGeometry(96, 24), new THREE.MeshBasicMaterial({ map: captionMap, transparent: true, depthWrite: false, toneMapped: false }));
    caption.position.y = -52;
    knob.add(wheel, caption);
  }
  knob.visible = false;

  const fadeMaterial = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const fadeQuad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fadeMaterial);
  fadeQuad.raycast = () => {};
  fadeQuad.visible = false;
  ui.addExtra(fadeQuad);
  ui.addExtra(knob);

  // ------------------------------------------------------------------- state
  let mode = 'off';
  let swapped = false;
  let clock = 0;
  let fade = 0;
  let fadeTarget = 0;
  let current = 'moon';
  let zoom = 0;
  let zoomTarget = 0;
  let turn = 0;
  let settling = false;
  let names = true;
  let dirty = true;
  let since = 0;
  let lastTick = 0;
  const pan = new THREE.Vector2();
  const slew = new THREE.Vector2();
  const shake = new THREE.Vector2();
  const shakeSpeed = new THREE.Vector2();
  const field = { x: 0, y: 0, r: 200, fresh: true };

  const spec = () => targets[current];
  const scaleNow = () => spec().low * Math.pow(spec().high / spec().low, zoom);
  const magnification = () => Math.round(40 * Math.pow(3, zoomTarget));

  function card() {
    const t = spec();
    return {
      title: t.title,
      body: t.body,
      facts: [...t.facts(), ['Eyepiece', `${magnification()} times`]],
      buttons: [{ label: names ? 'Hide names' : 'Show names', action: () => (names = !names) }],
    };
  }

  function select(key) {
    if (!targets[key]) return;
    const moved = key !== current;
    current = key;
    zoom = zoomTarget = key === 'saturn' ? 1 : 0;
    pan.set(0, 0);
    // swing across the sky to the new object, then settle the focus
    if (moved) slew.set((Math.random() < 0.5 ? -1 : 1) * spec().low * 1.5, (Math.random() - 0.5) * spec().low);
    turn = 1.9;
    settling = true;
    dirty = true;
    since = 0;
    hideLabels();
    audio.brass(0.7, 0.35);
    audio.ratchet?.(0.3);
    if (ui.cardOpen) ui.showCard(card);
  }

  const controls = [
    ...[
      ['moon', 'moon', 'Moon'],
      ['jupiter', 'jupiter', 'Jupiter'],
      ['saturn', 'saturn', 'Saturn'],
      ['orion', 'orion', 'Orion'],
      ['pleiades', 'sisters', 'Pleiades'],
    ].map(([key, icon, text]) => ({ icon, label: text, lamp: () => current === key, action: () => select(key) })),
    { icon: 'power', label: 'Magnify', action: () => (zoomTarget = zoomTarget < 0.5 ? 1 : 0) },
    { icon: 'guide', label: 'About', action: () => (ui.cardOpen ? ui.hideCard() : ui.showCard(card)) },
  ];

  function touchKnob(delta) {
    settling = false;
    turn = clamp(turn + delta, -3.2, 3.2);
    shakeSpeed.x += (Math.random() - 0.5) * Math.abs(delta) * 0.5;
    shakeSpeed.y += (Math.random() - 0.5) * Math.abs(delta) * 0.5;
    if (Math.abs(turn - lastTick) > 0.22) {
      lastTick = turn;
      audio.tick();
    }
  }

  knob.userData.ui = {
    onHover: (v) => {
      if (v) audio.tick();
    },
    onPress: () => audio.brass(1.2, 0.2),
    onClick: () => {},
    onDrag: (e) => touchKnob((e.dx - e.dy) * 0.016),
  };

  function clampPan() {
    const reach = spec().reach;
    pan.x = clamp(pan.x, -reach, reach);
    pan.y = clamp(pan.y, -reach, reach);
  }

  const override = {
    cursor: 'grab',
    onDrag: (e) => {
      if (mode !== 'sky') return;
      const k = scaleNow() / Math.max(1, field.r);
      pan.x -= e.dx * k;
      pan.y += e.dy * k;
      clampPan();
      dirty = true;
    },
    onWheel: (delta) => (zoomTarget = clamp(zoomTarget - delta * 0.0012, 0, 1)),
    onPinch: (ratio) => (zoomTarget = clamp(zoomTarget - Math.log(ratio) * 1.4, 0, 1)),
  };

  // ------------------------------------------------------------- comings, goings
  function enter() {
    if (mode !== 'off') return;
    mode = 'approach';
    clock = 0;
    interaction.setOverride(override);
    rig.goTo('eyepiece', { duration: 1.25 });
    ui.hideCard();
  }

  function swapIn() {
    prepare();
    swapped = true;
    engine.renderPass.mainScene = lensScene;
    engine.renderPass.mainCamera = flat;
    engine.ao.enabled = false;
    field.fresh = true;
    zoom = zoomTarget = current === 'saturn' ? 1 : 0;
    pan.set(0, 0);
    slew.set(0, 0);
    turn = 2.4;
    settling = true;
    dirty = true;
    since = 0;
    knob.visible = true;
    ui.setControls(controls);
    if (!ui.narrow) ui.showCard(card);
    ui.showHint('Drag to sweep the sky, scroll to magnify, turn the brass wheel to focus.', 7, true);
  }

  function swapOut() {
    if (!swapped) return;
    swapped = false;
    engine.renderPass.mainScene = engine.scene;
    engine.renderPass.mainCamera = engine.camera;
    engine.ao.enabled = true;
    knob.visible = false;
    hideLabels();
    ui.hideCard();
    onLeave();
  }

  /** Step back from the eyepiece. */
  function exit() {
    if (mode === 'off' || mode === 'out') return;
    audio.wood(0.4);
    if (!swapped) {
      dismiss();
      rig.goTo('telescope');
      return;
    }
    mode = 'out';
    fadeTarget = 1;
  }

  /** Clean up at once, for when the camera has been sent somewhere else. */
  function dismiss() {
    if (mode === 'off') return;
    const wasSwapped = swapped;
    mode = 'off';
    swapOut();
    interaction.setOverride(null);
    fadeTarget = 0;
    if (wasSwapped) fade = 1;
  }

  // --------------------------------------------------------------------- frame
  function placeField(dt) {
    const w = engine.width;
    const h = engine.height;
    const right = w / 2 - ui.cardShift * 2 - 12;
    const left = -w / 2 + 12;
    const top = h / 2 - (h < 700 || ui.narrow ? 64 : 76);
    const lift = ui.cardLift * 2;
    const bottom = -h / 2 + (lift ? lift + 8 : 128);
    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    const r = Math.max(90, Math.min(right - left, top - bottom) / 2);
    if (field.fresh) {
      Object.assign(field, { x, y, r, fresh: false });
      return;
    }
    field.x = damp(field.x, x, 6, dt);
    field.y = damp(field.y, y, 6, dt);
    field.r = damp(field.r, r, 6, dt);
  }

  function renderObject(size) {
    const m = materials[current];
    const scale = scaleNow();
    m.uniforms.centre.value.set(pan.x + slew.x, pan.y + slew.y);
    m.uniforms.scale.value = scale;
    m.uniforms.px.value = (2 * scale) / size;
    objectQuad.material = m;
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(objectScene, flat);
    renderer.setRenderTarget(previous);
  }

  function update(dt, time) {
    // the black between the room and the eyepiece
    fade += clamp(fadeTarget - fade, -dt * 2.6, dt * 3.4);
    fadeQuad.visible = fade > 0.001;
    if (fadeQuad.visible) {
      fadeMaterial.opacity = fade;
      ui.place(fadeQuad, 0, 0, -1500);
      fadeQuad.scale.x *= engine.width * 1.04;
      fadeQuad.scale.y *= engine.height * 1.04;
    }
    if (mode === 'off') return;

    if (mode === 'approach') {
      clock += dt;
      if (clock > 0.85) fadeTarget = 1;
      if (fade >= 0.999) {
        swapIn();
        mode = 'sky';
        fadeTarget = 0;
      }
    } else if (mode === 'out' && fade >= 0.999) {
      mode = 'off';
      swapOut();
      interaction.setOverride(null);
      rig.goTo('telescope', { instant: true });
      fadeTarget = 0;
      return;
    }
    if (!swapped) return;

    since += dt;
    placeField(dt);
    const size = clamp(Math.round((field.r * 2 * engine.dpr) / 64) * 64, 384, 1536);
    if (target.width !== size) {
      target.setSize(size, size);
      dirty = true;
    }

    const before = zoom;
    zoom = damp(zoom, zoomTarget, 5, dt);
    if (Math.abs(zoom - before) > 0.0004) dirty = true;
    if (slew.lengthSq() > 1e-7) {
      slew.x = damp(slew.x, 0, 3.6, dt);
      slew.y = damp(slew.y, 0, 3.6, dt);
      if (slew.length() < spec().low * 0.002) slew.set(0, 0);
      dirty = true;
    }
    if (settling && since > 0.45) {
      turn = damp(turn, 0, 2.6, dt);
      if (Math.abs(turn) < 0.01) {
        turn = 0;
        settling = false;
      }
    }
    if (dirty) {
      renderObject(size);
      dirty = false;
    }

    shakeSpeed.addScaledVector(shake, -220 * dt);
    shakeSpeed.multiplyScalar(Math.exp(-7 * dt));
    shake.addScaledVector(shakeSpeed, dt);

    const u = lens.uniforms;
    u.size.value.set(engine.width, engine.height);
    u.centre.value.set(field.x, field.y);
    u.radius.value = field.r;
    u.texel.value = size / 2;
    u.blur.value = clamp((Math.abs(turn) - 0.06) * 0.42, 0, 1);
    u.time.value = time;
    u.shake.value.copy(shake);
    u.open.value = 1;

    // the focus wheel, beside the field
    const s = ui.narrow ? 0.78 : 1;
    const limit = engine.width / 2 - ui.cardShift * 2 - 46 * s;
    const kx = Math.min(limit, field.x + field.r * 0.92);
    const ky = Math.max(-engine.height / 2 + 160 * s + ui.cardLift * 2, field.y - field.r * 0.74);
    ui.place(knob, kx, ky, 20, s);
    wheel.rotation.z = -turn * 2.2;
    wheel.rotation.x = -0.32;

    // names beside what they name
    const scale = scaleNow();
    const show = names && u.blur.value < 0.12 && slew.lengthSq() < 1e-4 && mode === 'sky';
    const used = [];
    for (const [text, a, b] of spec().names) {
      const at = typeof a === 'function' ? a() : [a, b];
      const l = label(text);
      if (!at || !show) {
        l.set(0, 0, false);
        continue;
      }
      const qx = (at[0] - pan.x) / scale;
      const qy = (at[1] - pan.y) / scale;
      const x = field.x + qx * field.r;
      let y = field.y + qy * field.r + 18;
      // step below the point if another name already sits there
      if (used.some(([ux, uy]) => Math.abs(ux - x) < 70 && Math.abs(uy - y) < 22)) y -= 38;
      used.push([x, y]);
      l.set(x, y, Math.hypot(qx, qy) < 0.9);
    }
  }

  /** Keys while looking through the glass; returns whether the key was used. */
  function key(e) {
    if (mode !== 'sky') return false;
    const step = scaleNow() * 0.14;
    if (e.key === 'ArrowLeft') pan.x -= step;
    else if (e.key === 'ArrowRight') pan.x += step;
    else if (e.key === 'ArrowUp') pan.y += step;
    else if (e.key === 'ArrowDown') pan.y -= step;
    else if (e.key === '+' || e.key === '=') zoomTarget = clamp(zoomTarget + 0.25, 0, 1);
    else if (e.key === '-') zoomTarget = clamp(zoomTarget - 0.25, 0, 1);
    else if (e.key === '[') touchKnob(-0.25);
    else if (e.key === ']') touchKnob(0.25);
    else return false;
    clampPan();
    dirty = true;
    return true;
  }

  return {
    enter,
    exit,
    dismiss,
    update,
    key,
    select(k) {
      select(k);
      ui.refreshControls();
    },
    get active() {
      return mode !== 'off';
    },
    get mode() {
      return mode;
    },
  };
}
