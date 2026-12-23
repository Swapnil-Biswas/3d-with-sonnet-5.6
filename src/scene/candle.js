import * as THREE from 'three';
import { mesh, group, lathe, tube, torus, hitProxy, projectUV } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { mulberry32, noise1, damp, clamp, TAU } from '../core/util.js';

export const CANDLE_POSITION = new THREE.Vector3(-6.45, 0, 1.55);
const BASE = 0.34;
const TOP = 2.35;
const FLAME_Y = TOP + 0.34;

function flameMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, strength: { value: 1 }, lean: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform float strength;
      uniform float lean;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
      }
      void main() {
        float y = (vUv.y - 0.08) / 0.86;
        float x = (vUv.x - 0.5) * 2.0;
        float sway = (noise(vec2(time * 2.3, y * 1.7)) - 0.5) * 0.34 + sin(time * 7.0 - y * 4.0) * 0.035;
        x -= (sway + lean) * y * y;
        float flick = noise(vec2(x * 3.0, y * 5.0 - time * 7.5));
        float h = y / (0.82 + 0.18 * strength + (flick - 0.5) * 0.22 * smoothstep(0.35, 1.0, y));
        if (h < -0.05 || h > 1.05) discard;
        float width = 0.46 * pow(max(h + 0.04, 0.0), 0.42) * pow(max(1.0 - h, 0.0), 0.95) * 1.55;
        width *= strength;
        float d = abs(x) / max(width, 0.001);
        float body = smoothstep(1.15, 0.55, d);
        float core = smoothstep(0.85, 0.05, d) * smoothstep(0.08, 0.3, h) * smoothstep(0.72, 0.25, h);
        float blue = smoothstep(0.3, 0.0, h) * smoothstep(1.25, 0.55, d);
        float dark = smoothstep(0.55, 0.0, d) * smoothstep(0.34, 0.1, h) * smoothstep(0.0, 0.08, h);
        vec3 col = mix(vec3(2.2, 0.55, 0.04), vec3(5.2, 2.6, 0.55), smoothstep(0.9, 0.3, d));
        col = mix(col, vec3(9.0, 7.0, 3.6), core);
        col = mix(col, vec3(0.12, 0.3, 1.5), blue * 0.85);
        col *= 1.0 - dark * 0.65;
        float alpha = body * smoothstep(1.0, 0.72, h) * clamp(strength * 1.4, 0.0, 1.0);
        float glow = exp(-dot(vec2(x, (vUv.y - 0.4) * 1.9), vec2(x, (vUv.y - 0.4) * 1.9)) * 3.2) * 0.22 * strength;
        gl_FragColor = vec4(col * alpha + vec3(1.0, 0.5, 0.16) * glow, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function softSprite() {
  const [canvas, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createCandle({ scene, materials, baker, interaction, audio, rig }) {
  const root = group(scene, CANDLE_POSITION.toArray());
  root.name = 'candle';
  const brass = materials.brass;

  // Chamberstick.
  const saucer = lathe(
    [
      [0, 0],
      [0.98, 0],
      [1.14, 0.07],
      [1.22, 0.2],
      [1.19, 0.25],
      [1.1, 0.22],
      [0.98, 0.11],
      [0.5, 0.09],
      [0.34, 0.14],
      [0.3, 0.3],
      [0.42, 0.38],
      [0.43, 0.46],
      [0.33, 0.47],
      [0.3, 0.4],
      [0, 0.4],
    ],
    96,
  );
  projectUV(saucer, 2.2);
  mesh(saucer, brass, { parent: root });
  mesh(torus(0.34, 0.07, 12, 48), brass, { parent: root, pos: [1.47, 0.41, 0] });
  mesh(torus(0.2, 0.05, 8, 24, Math.PI), materials.brassPolished, { parent: root, pos: [1.45, 0.76, 0] });

  // Wax with a melted crown and drips.
  const rand = mulberry32(17);
  const waxMaterial = materials.wax.clone();
  const [gc, gx] = makeCanvas(8, 256);
  const grad = gx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ffb35a');
  grad.addColorStop(0.16, '#8a3f10');
  grad.addColorStop(0.45, '#1c0c03');
  grad.addColorStop(1, '#000000');
  gx.fillStyle = grad;
  gx.fillRect(0, 0, 8, 256);
  waxMaterial.emissiveMap = baker.fromCanvas(gc);
  waxMaterial.emissive = new THREE.Color('#ffffff');
  waxMaterial.emissiveIntensity = 0.55;
  waxMaterial.userData.bounce = new THREE.Color('#d8c89c');

  const h = TOP - BASE;
  const body = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.3, 0],
      [0.292, h * 0.33],
      [0.286, h * 0.66],
      [0.285, h - 0.1],
      [0.29, h - 0.02],
      [0.262, h + 0.035],
      [0.215, h - 0.01],
      [0.12, h - 0.075],
      [0, h - 0.085],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    64,
  );
  const bp = body.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const y = bp.getY(i);
    const z = bp.getZ(i);
    const a = Math.atan2(z, x);
    if (y > h - 0.16) {
      const wave = Math.sin(a * 3 + 1.2) * 0.035 + Math.sin(a * 7) * 0.014 + Math.sin(a * 2 - 0.7) * 0.03;
      const k = clamp((y - (h - 0.16)) / 0.16, 0, 1);
      bp.setY(i, y + wave * k * (Math.hypot(x, z) > 0.18 ? 1 : 0.2));
    }
  }
  body.computeVertexNormals();
  // Map emissive falloff by height, not by profile index.
  const uv = body.attributes.uv;
  for (let i = 0; i < bp.count; i++) uv.setY(i, clamp(bp.getY(i) / h, 0, 1));
  mesh(body, waxMaterial, { parent: root, pos: [0, BASE, 0] });

  for (let i = 0; i < 9; i++) {
    const a = rand() * TAU;
    const length = 0.18 + rand() * rand() * 1.1;
    const r = 0.035 + rand() * 0.025;
    const drip = lathe(
      [
        [0, -length - r * 1.3],
        [r * 0.9, -length - r * 0.6],
        [r * 1.12, -length],
        [r * 0.55, -length + r * 1.8],
        [r * 0.42, -length * 0.4],
        [r * 0.8, -0.02],
        [0, 0.03],
      ],
      12,
      80,
    );
    const du = drip.attributes.uv;
    for (let v = 0; v < du.count; v++) du.setY(v, clamp((h + drip.attributes.position.getY(v)) / h, 0, 1));
    mesh(drip, waxMaterial, { parent: root, pos: [Math.cos(a) * 0.272, TOP - 0.02, Math.sin(a) * 0.272], cast: false });
  }

  const wickMaterial = new THREE.MeshStandardMaterial({ color: '#171009', roughness: 1 });
  mesh(tube([[0, TOP - 0.1, 0], [0.005, TOP + 0.08, 0], [0.04, TOP + 0.17, 0.01], [0.07, TOP + 0.19, 0.015]], 0.016, 16, 8), wickMaterial, { parent: root });
  const emberMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff6a1e').multiplyScalar(4) });
  const ember = mesh(new THREE.SphereGeometry(0.02, 10, 8), emberMaterial, { parent: root, pos: [0.07, TOP + 0.19, 0.015], cast: false });
  ember.userData.noHighlight = true;

  // Flame, turned to face the viewer around its own axis.
  const flameMat = flameMaterial();
  const flame = group(root, [0.015, TOP + 0.1, 0]);
  const flameGeometry = new THREE.PlaneGeometry(0.62, 1.02);
  flameGeometry.translate(0, 0.42, 0);
  const flameMesh = mesh(flameGeometry, flameMat, { parent: flame, cast: false, receive: false });
  flameMesh.renderOrder = 4;
  flameMesh.userData.noPick = true;

  const light = new THREE.PointLight('#ff9d45', 26, 24, 2);
  light.position.set(0, FLAME_Y + 0.12, 0);
  light.castShadow = true;
  light.shadow.camera.near = 0.3;
  light.shadow.camera.far = 24;
  light.shadow.bias = -0.004;
  light.shadow.normalBias = 0.03;
  light.shadow.radius = 4;
  root.add(light);

  // Smoke and the match flare.
  const sprite = softSprite();
  const smoke = [];
  const smokeMaterial = () => new THREE.SpriteMaterial({ map: sprite, color: '#8b8f99', transparent: true, opacity: 0, depthWrite: false });
  for (let i = 0; i < 46; i++) {
    const s = new THREE.Sprite(smokeMaterial());
    s.visible = false;
    s.userData.noPick = true;
    root.add(s);
    smoke.push({ sprite: s, life: 0, max: 1, seed: rand() * 100 });
  }
  const flare = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: sprite, color: new THREE.Color('#ffd08a').multiplyScalar(6), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  flare.position.set(0.08, TOP + 0.24, 0.05);
  flare.userData.noPick = true;
  root.add(flare);

  let lit = true;
  let strength = 1;
  let smokeTime = 0;
  let emitter = 0;
  let flareLevel = 0;
  const listeners = [];

  function toggle(value = !lit) {
    if (value === lit) return;
    lit = value;
    if (lit) {
      audio.match();
      flareLevel = 1;
      smokeTime = 0;
    } else {
      audio.puff();
      smokeTime = 3.2;
    }
    for (const fn of listeners) fn(lit);
  }

  hitProxy(new THREE.CylinderGeometry(0.62, 0.62, 3.2, 12), root, [0, 1.75, 0]);
  interaction.register({
    object: root,
    station: 'candle',
    direct: true,
    label: () => (lit ? 'Snuff the candle' : 'Strike a match'),
    onClick: () => toggle(),
  });

  function emit() {
    const p = smoke.find((s) => s.life <= 0);
    if (!p) return;
    p.max = 1.8 + Math.random() * 1.2;
    p.life = p.max;
    p.sprite.position.set(0.06, TOP + 0.22, 0.01);
    p.sprite.visible = true;
  }

  function update(dt, time, wind) {
    strength = damp(strength, lit ? 1 : 0, lit ? 3.5 : 16, dt);
    const s = strength < 0.02 ? 0 : strength;
    const gust = wind * (0.55 + noise1(time * 5) * 0.45);
    const flicker = 1 + noise1(time * 9.3) * 0.07 + noise1(time * 2.1 + 40) * 0.08 + noise1(time * 23) * 0.025 - gust * 0.2 * Math.abs(noise1(time * 13));
    flameMat.uniforms.time.value = time;
    flameMat.uniforms.strength.value = s * (1 - gust * 0.18);
    flameMat.uniforms.lean.value = gust * 0.9;
    flame.visible = s > 0;
    const cam = rig.camera.position;
    flame.rotation.y = Math.atan2(cam.x - CANDLE_POSITION.x, cam.z - CANDLE_POSITION.z);
    light.intensity = 17 * s * flicker + flareLevel * 16;
    light.position.set(noise1(time * 6.1) * 0.022 + gust * 0.1, FLAME_Y + 0.12 + noise1(time * 4.7 + 9) * 0.035, noise1(time * 5.3 + 3) * 0.022);
    waxMaterial.emissiveIntensity = 0.55 * s * flicker;
    emberMaterial.color.set('#ff6a1e').multiplyScalar(lit ? 3 : Math.max(0, smokeTime - 1.2) * 1.6);
    ember.visible = lit || smokeTime > 1.2;

    flareLevel = Math.max(0, flareLevel - dt * 2.6);
    flare.material.opacity = flareLevel;
    flare.scale.setScalar(0.25 + flareLevel * 1.3);

    if (smokeTime > 0) {
      smokeTime -= dt;
      emitter += dt;
      while (emitter > 0.07) {
        emitter -= 0.07;
        emit();
      }
    }
    for (const p of smoke) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const age = 1 - p.life / p.max;
      p.sprite.position.y += dt * (0.75 - age * 0.3);
      p.sprite.position.x += dt * (Math.sin(time * 2.2 + p.seed + p.sprite.position.y * 2.4) * 0.16 * age + wind * 0.8 * age);
      p.sprite.position.z += dt * Math.cos(time * 1.7 + p.seed) * 0.1 * age;
      p.sprite.scale.setScalar(0.08 + age * 0.75);
      p.sprite.material.opacity = Math.sin(Math.min(1, age * 1.6) * Math.PI * 0.5) * (1 - age) * 0.3;
      if (p.life <= 0) p.sprite.visible = false;
    }
  }

  return {
    group: root,
    update,
    toggle,
    light,
    onToggle: (fn) => listeners.push(fn),
    get lit() {
      return lit;
    },
    get strength() {
      return strength;
    },
  };
}
