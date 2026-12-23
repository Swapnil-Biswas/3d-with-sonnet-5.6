import * as THREE from 'three';
import { mesh, group, mergeGeometries } from '../core/geometry.js';
import { NOISE_3D } from '../materials/glsl.js';
import { mulberry32 } from '../core/util.js';
import { moonState } from '../core/astro.js';

// Everything beyond the window: sky, moon, hills, pines, a village and falling snow.

function createSky() {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, moonDir: { value: new THREE.Vector3(-0.2, 0.2, -1).normalize() } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 moonDir;
      varying vec3 vWorld;
      ${NOISE_3D}
      float stars(vec3 d, float scale, float density) {
        vec3 p = d * scale;
        vec3 cell = floor(p);
        vec3 h = hash33(cell);
        if (h.x > density) return 0.0;
        vec3 centre = cell + 0.2 + 0.6 * hash33(cell + 7.0);
        float dist = length(p - centre);
        float tw = 0.75 + 0.25 * sin(time * (1.0 + h.y * 3.0) + h.z * 40.0);
        return smoothstep(0.12, 0.0, dist) * (0.35 + h.y * h.y * 2.6) * tw;
      }
      void main() {
        vec3 d = normalize(vWorld - cameraPosition);
        float h = clamp(d.y * 2.6 + 0.35, 0.0, 1.0);
        vec3 horizon = vec3(0.075, 0.12, 0.22);
        vec3 zenith = vec3(0.006, 0.011, 0.032);
        vec3 c = mix(horizon, zenith, pow(h, 0.7));
        float m = max(dot(d, moonDir), 0.0);
        c += vec3(0.20, 0.24, 0.34) * pow(m, 40.0) * 0.55 + vec3(0.35, 0.38, 0.46) * pow(m, 420.0);
        float band = exp(-pow(dot(d, normalize(vec3(0.62, 0.55, 0.2))), 2.0) * 16.0);
        float dust = fbm3(d * 9.0, 5);
        c += vec3(0.05, 0.055, 0.085) * band * smoothstep(0.35, 0.75, dust);
        float s = stars(d, 130.0, 0.09) + stars(d, 62.0, 0.05) * 1.4 + stars(d, 240.0, 0.12) * band * 0.6;
        c += vec3(0.85, 0.9, 1.0) * s * smoothstep(-0.02, 0.12, d.y) * (1.0 - pow(m, 30.0));
        float cloud = smoothstep(0.52, 0.85, fbm3(vec3(d.x * 3.0 + time * 0.004, d.y * 11.0, d.z * 3.0), 5));
        c = mix(c, vec3(0.07, 0.09, 0.15) + vec3(0.2, 0.22, 0.3) * pow(m, 12.0), cloud * 0.55 * smoothstep(0.45, 0.05, d.y));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(260, 140), material);
  sky.position.set(-24, 6, -78);
  sky.renderOrder = -10;
  return { sky, material };
}

function createMoon(baker, date) {
  const texture = baker.bake(
    NOISE_3D + /* glsl */ `
    float craters(vec3 p, float scale, float depth) {
      vec3 q = p * scale;
      vec3 i = floor(q);
      float v = 0.0;
      for (int x = -1; x <= 1; x++)
      for (int y = -1; y <= 1; y++)
      for (int z = -1; z <= 1; z++) {
        vec3 cell = i + vec3(x, y, z);
        vec3 h = hash33(cell);
        if (h.x > 0.55) continue;
        vec3 centre = cell + hash33(cell + 3.1);
        float r = 0.18 + h.y * h.y * 0.42;
        float d = length(q - centre) / r;
        v += (smoothstep(1.25, 1.0, d) * smoothstep(0.75, 1.0, d) * 1.0 - smoothstep(1.0, 0.2, d) * 0.55) * depth;
      }
      return v;
    }
    void main() {
      vec3 d = sphereDir(vUv);
      float maria = smoothstep(0.47, 0.6, fbm3(d * 2.1 + 4.0, 5));
      float base = mix(0.62, 0.23, maria);
      base += (fbm3(d * 14.0, 4) - 0.5) * 0.18;
      float c = craters(d, 5.0, 1.0) + craters(d, 11.0, 0.7) + craters(d, 26.0, 0.45);
      base += c * mix(0.17, 0.07, maria);
      vec3 tycho = normalize(vec3(0.12, -0.72, 0.68));
      float td = distance(d, tycho);
      vec3 t = normalize(d - tycho * dot(d, tycho));
      float rays = smoothstep(0.55, 0.9, noise3(t * 22.0)) * smoothstep(1.1, 0.1, td);
      base += rays * 0.16 + smoothstep(0.09, 0.05, td) * 0.25 - smoothstep(0.045, 0.03, td) * 0.15;
      gl_FragColor = vec4(vec3(clamp(base, 0.04, 0.95)), 1.0);
    }`,
    { width: 1024, height: 512, srgb: false },
  );

  const phase = moonState(date);
  // Sun direction in view space so the lit fraction matches tonight.
  const angle = phase.elongation;
  const sunDir = new THREE.Vector3(Math.sin(angle), 0.12, -Math.cos(angle)).normalize();
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: texture }, sunDir: { value: sunDir }, intensity: { value: 2.1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      void main() {
        vUv = uv;
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec3 sunDir;
      uniform float intensity;
      varying vec2 vUv;
      varying vec3 vN;
      void main() {
        float albedo = texture2D(map, vUv).r;
        vec3 n = normalize(vN);
        float lit = smoothstep(-0.04, 0.22, dot(n, sunDir));
        float limb = 0.72 + 0.28 * pow(max(n.z, 0.0), 0.4);
        vec3 c = vec3(1.0, 0.97, 0.9) * albedo * lit * limb * intensity;
        c += vec3(0.02, 0.028, 0.05) * albedo;
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1.75, 48, 32), material);
  moon.rotation.set(0.05, -Math.PI / 2 - 0.3, 0);

  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = haloCanvas.height = 256;
  const ctx = haloCanvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(205,220,255,0.55)');
  g.addColorStop(0.12, 'rgba(190,210,255,0.26)');
  g.addColorStop(0.4, 'rgba(140,170,230,0.07)');
  g.addColorStop(1, 'rgba(120,150,220,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(haloCanvas), blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.2 + phase.illumination * 0.8 }),
  );
  halo.scale.set(16, 16, 1);
  return { moon, halo, texture, phase };
}

function ridge(rand, x0, x1, base, amp, step) {
  const phase1 = rand() * 10;
  const phase2 = rand() * 10;
  const points = [];
  for (let x = x0; x <= x1 + 0.001; x += step) {
    const y =
      base +
      Math.sin(x * 0.09 + phase1) * amp * 0.6 +
      Math.sin(x * 0.23 + phase2) * amp * 0.28 +
      Math.sin(x * 0.71 + phase1 * 2) * amp * 0.07 +
      (rand() - 0.5) * amp * 0.05;
    points.push([x, y]);
  }
  return points;
}

function hillLayer(points, z, top, bottom, depth = 22) {
  const positions = [];
  const colors = [];
  const indices = [];
  const cTop = new THREE.Color(top);
  const cBottom = new THREE.Color(bottom);
  const cMid = cTop.clone().lerp(cBottom, 0.6);
  for (const [x, y] of points) {
    positions.push(x, y, z, x, y - 2.2, z, x, y - depth, z);
    colors.push(cTop.r, cTop.g, cTop.b, cMid.r, cMid.g, cMid.b, cBottom.r, cBottom.g, cBottom.b);
  }
  for (let i = 0; i < points.length - 1; i++) {
    const a = i * 3;
    const b = a + 3;
    indices.push(a, a + 1, b, b, a + 1, b + 1, a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
}

function pineGeometry() {
  const parts = [];
  const snow = new THREE.Color('#4c6188');
  const dark = new THREE.Color('#070d1a');
  for (let i = 0; i < 4; i++) {
    const g = new THREE.ConeGeometry(0.62 - i * 0.12, 0.85 - i * 0.07, 9, 2, true);
    const p = g.attributes.position;
    for (let v = 0; v < p.count; v++) {
      if (p.getY(v) < 0) p.setY(v, p.getY(v) - (v % 2) * 0.12);
    }
    g.translate(0, 0.55 + i * 0.4, 0);
    const colors = new Float32Array(p.count * 3);
    for (let v = 0; v < p.count; v++) {
      const k = Math.min(1, Math.max(0, (p.getY(v) - (0.55 + i * 0.4)) / 0.4 + 0.45));
      const c = dark.clone().lerp(snow, k * k * (p.getX(v) < 0 ? 0.95 : 0.35));
      colors.set([c.r, c.g, c.b], v * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  }
  return mergeGeometries(parts);
}

function plantPines(parent, points, z, count, scale, rand, lift = -0.25) {
  const pines = new THREE.InstancedMesh(pineGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }), count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const cluster = rand() < 0.75;
    const index = Math.floor((cluster ? Math.abs(Math.sin(i * 0.37)) * 0.999 : rand() * 0.999) * (points.length - 1));
    const [x, y] = points[index];
    const k = scale * (0.55 + rand() * 0.8);
    const down = rand() * rand() * 3.5;
    p.set(x + (rand() - 0.5) * 1.6, y + lift - down, z + 0.2 + down * 0.3 + rand() * 0.3);
    s.set(k, k * (0.9 + rand() * 0.4), k);
    m.compose(p, q, s);
    pines.setMatrixAt(i, m);
  }
  parent.add(pines);
  return pines;
}

function createVillage(parent, rand) {
  const wall = new THREE.MeshBasicMaterial({ color: '#131b2d', fog: false });
  const roof = new THREE.MeshBasicMaterial({ color: '#5d7099', fog: false });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb45a').multiplyScalar(3.4), fog: false });
  const prism = new THREE.CylinderGeometry(0.001, 1, 1, 4, 1).rotateY(Math.PI / 4);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const houses = [
    [-21, -7.6, 1.25],
    [-18.6, -8.4, 1.0],
    [-16.4, -7.9, 1.4],
    [-13.9, -8.8, 0.95],
    [-24, -8.6, 1.05],
    [-11.6, -8.1, 1.15],
    [-19.8, -9.8, 0.9],
    [-15, -10.2, 1.1],
    [-9, -9.2, 0.95],
  ];
  for (const [x, y, s] of houses) {
    const h = group(parent, [x + 7.8, y + 2.7, -27 + rand() * 1.5]);
    mesh(box, wall, { parent: h, scale: [1.3 * s, 0.8 * s, 0.8 * s], cast: false });
    mesh(prism, roof, { parent: h, pos: [0, 0.68 * s, 0], scale: [1.06 * s, 0.6 * s, 0.7 * s], cast: false });
    const windows = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < windows; i++) {
      mesh(box, glow, { parent: h, pos: [(i - (windows - 1) / 2) * 0.38 * s, -0.04 * s, 0.41 * s], scale: [0.21 * s, 0.27 * s, 0.02], cast: false });
    }
  }
  const church = group(parent, [-9.6, -4, -28]);
  mesh(box, wall, { parent: church, scale: [0.8, 2.6, 0.8], cast: false });
  mesh(prism, roof, { parent: church, pos: [0, 2.3, 0], scale: [0.62, 2.1, 0.62], cast: false });
  mesh(box, glow, { parent: church, pos: [0, 0.6, 0.41], scale: [0.14, 0.34, 0.02], cast: false });
}

export function createSnow({ count, bounds, size, opacity, speed = 1 }) {
  const rand = mulberry32(count);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = bounds.min.x + rand() * (bounds.max.x - bounds.min.x);
    positions[i * 3 + 1] = bounds.min.y + rand() * (bounds.max.y - bounds.min.y);
    positions[i * 3 + 2] = bounds.min.z + rand() * (bounds.max.z - bounds.min.z);
    seeds[i] = rand();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      low: { value: bounds.min.y },
      height: { value: bounds.max.y - bounds.min.y },
      size: { value: size },
      opacity: { value: opacity },
      speed: { value: speed },
      wind: { value: 0 },
      pixel: { value: 800 },
    },
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float time, low, height, size, speed, wind, pixel;
      varying float vFade;
      void main() {
        vec3 p = position;
        float fall = time * speed * (0.55 + seed * 0.8);
        p.y = low + mod(p.y - low - fall, height);
        p.x += sin(time * (0.4 + seed) + seed * 37.0) * 0.35 + wind * (p.y - low) * 0.12;
        p.z += cos(time * (0.3 + seed * 0.7) + seed * 19.0) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * (0.5 + seed * seed) * pixel / -mv.z;
        vFade = 0.45 + seed * 0.55;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float opacity;
      varying float vFade;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.12, d) * opacity * vFade;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.72, 0.8, 1.0) * 0.8, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.userData.noPick = true;
  return points;
}

export function createOutside({ scene, baker, date }) {
  const outside = group(scene);
  outside.name = 'outside';
  outside.userData.noPick = true;

  const rand = mulberry32(12);
  const { sky, material: skyMaterial } = createSky();
  outside.add(sky);

  const { moon, halo, texture: moonTexture, phase } = createMoon(baker, date);
  moon.position.set(-16.6, 8.2, -52);
  halo.position.set(-16.6, 8.2, -53);
  outside.add(halo, moon);
  // The sky glow should sit behind the moon as seen from inside the study.
  skyMaterial.uniforms.moonDir.value.copy(moon.position).sub(new THREE.Vector3(0, 10, 20)).normalize();

  const far = ridge(rand, -80, 30, -0.5, 4.2, 1.4);
  const farHill = hillLayer(far, -56, '#2a3a63', '#111a33', 40);
  outside.add(farHill);
  plantPines(outside, far, -55.8, 260, 0.9, rand, -0.6);

  const mid = ridge(rand, -60, 20, -5.2, 2.6, 0.9);
  outside.add(hillLayer(mid, -38, '#46598a', '#152040', 30));
  plantPines(outside, mid, -37.6, 240, 1.25, rand, -0.5);

  createVillage(outside, rand);

  const near = ridge(rand, -40, 14, -12.4, 1.6, 0.6);
  outside.add(hillLayer(near, -24, '#6b81b4', '#18254a', 26));
  plantPines(outside, near, -23.5, 70, 2.1, rand, -0.6);

  const snowFar = createSnow({
    count: 2600,
    bounds: { min: new THREE.Vector3(-30, -14, -34), max: new THREE.Vector3(6, 20, -15) },
    size: 0.1,
    opacity: 0.55,
    speed: 0.9,
  });
  const snowNear = createSnow({
    count: 550,
    bounds: { min: new THREE.Vector3(-15, -4, -14), max: new THREE.Vector3(-1, 14, -11.6) },
    size: 0.11,
    opacity: 0.8,
    speed: 1.2,
  });
  outside.add(snowFar, snowNear);

  let snowOn = 1;
  let snowTarget = 1;
  let time = 0;
  return {
    group: outside,
    moonTexture,
    phase,
    moonPosition: moon.position,
    setSnow(v) {
      snowTarget = v ? 1 : 0;
    },
    update(dt, wind, pixel) {
      time += dt;
      skyMaterial.uniforms.time.value = time;
      snowOn += (snowTarget - snowOn) * Math.min(1, dt * 1.2);
      for (const [p, o] of [
        [snowFar, 0.55],
        [snowNear, 0.8],
      ]) {
        p.material.uniforms.time.value = time;
        p.material.uniforms.opacity.value = o * snowOn;
        p.material.uniforms.wind.value = wind;
        p.material.uniforms.pixel.value = pixel;
        p.visible = snowOn > 0.01;
      }
    },
  };
}
