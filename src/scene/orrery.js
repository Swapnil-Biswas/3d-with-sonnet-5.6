import * as THREE from 'three';
import { mesh, group, rbox, projectUV, lathe, torus, cylinder, gear, extrude, roundedRectShape, hitProxy, scaleUV } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { SERIF, SMALL_CAPS, SCRIPT, engrave, paintBrushedBrass } from '../materials/canvas.js';
import { createPlanetTextures, saturnRingTexture } from './planet-textures.js';
import { NOISE_3D } from '../materials/glsl.js';
import { planetPositions, moonState, DAY_MS, MONTHS, formatDate, julianDay } from '../core/astro.js';
import { TAU, DEG, clamp, damp, ease, angleDelta } from '../core/util.js';

export const ORRERY_POSITION = new THREE.Vector3(0, 0, -1.25);
const DAYS_PER_TURN = 30;
const PLANET_Y = 3.66;

const PLANETS = [
  { name: 'Mercury', radius: 0.8, size: 0.09, arm: 2.86, au: '0.39', year: '88 days', day: '59 days', moons: 'none', note: 'Named for the swift messenger. A whole year here passes in less than three of our months.' },
  { name: 'Venus', radius: 1.2, size: 0.14, arm: 2.65, au: '0.72', year: '225 days', day: '243 days', moons: 'none', note: 'Brighter than any star. It turns backwards, so its Sun rises in the west.' },
  { name: 'Earth', radius: 1.66, size: 0.16, arm: 2.44, au: '1.00', year: '365¼ days', day: '24 hours', moons: 'one', note: 'Tipped by 23½ degrees, which is why the northern nights are so long just now.' },
  { name: 'Mars', radius: 2.13, size: 0.12, arm: 2.23, au: '1.52', year: '687 days', day: '24 h 37 m', moons: 'two', note: 'Rust red, with polar caps that swell and shrink as its seasons turn.' },
  { name: 'Jupiter', radius: 2.82, size: 0.36, arm: 2.02, au: '5.20', year: '11.9 years', day: '9 h 56 m', moons: 'over 90', note: 'The four little beads are the moons Galileo first saw in the winter of 1610.' },
  { name: 'Saturn', radius: 3.62, size: 0.28, arm: 1.81, au: '9.54', year: '29½ years', day: '10 h 33 m', moons: 'over 270', note: 'Its rings are countless pieces of ice, from mountains down to grains of frost.' },
  { name: 'Uranus', radius: 4.22, size: 0.21, arm: 1.6, au: '19.2', year: '84 years', day: '17 h 14 m', moons: 'over 25', note: 'Rolls around the Sun on its side, each pole lit for decades at a time.' },
  { name: 'Neptune', radius: 4.72, size: 0.2, arm: 1.39, au: '30.1', year: '165 years', day: '16 h 6 m', moons: '16', note: 'Found by arithmetic before anyone saw it, on an autumn night in 1846.' },
];

const CONSTELLATIONS = [
  [29, 'Pisces'],
  [53.5, 'Aries'],
  [90.4, 'Taurus'],
  [118.3, 'Gemini'],
  [138.2, 'Cancer'],
  [174, 'Leo'],
  [217.8, 'Virgo'],
  [241, 'Libra'],
  [247.7, 'Scorpius'],
  [266.3, 'Ophiuchus'],
  [299.7, 'Sagittarius'],
  [327.5, 'Capricornus'],
  [351.6, 'Aquarius'],
  [360, 'Pisces'],
];

export function constellationAt(lon) {
  const deg = (((lon / DEG) % 360) + 360) % 360;
  return CONSTELLATIONS.find(([end]) => deg < end)[1];
}

function dialTexture(baker) {
  const S = 2048;
  const [canvas, ctx] = makeCanvas(S, S);
  paintBrushedBrass(ctx, S, S, { seed: 4, base: ['#d9b66f', '#b28a48', '#cfa961'] });
  const cx = S / 2;
  const outer = S / 2;
  const R = (r) => (r / 2.22) * outer;
  const ink = 'rgba(40,22,5,0.9)';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  for (const [r, w] of [
    [2.19, 5],
    [2.14, 2],
    [1.93, 3],
    [1.7, 2],
    [1.6, 5],
  ]) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(cx, cx, R(r), 0, TAU);
    ctx.stroke();
  }
  // Where the Earth stands on each date, so the pointer reads as a calendar.
  const year = new Date().getFullYear();
  const earthLon = (date) => planetPositions(date)[2].lon;
  for (let d = 0; d < 365; d++) {
    const date = new Date(Date.UTC(year, 0, 1 + d, 12));
    const a = -earthLon(date);
    const first = date.getUTCDate() === 1;
    const five = date.getUTCDate() % 5 === 0;
    ctx.lineWidth = first ? 4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * R(2.14), cx + Math.sin(a) * R(2.14));
    ctx.lineTo(cx + Math.cos(a) * R(first ? 1.93 : five ? 2.06 : 2.095), cx + Math.sin(a) * R(first ? 1.93 : five ? 2.06 : 2.095));
    ctx.stroke();
  }
  // Lettering reads upright from outside the rim, as on a real instrument.
  const around = (text, angle, radius, font) => {
    ctx.save();
    ctx.translate(cx, cx);
    ctx.rotate(angle - Math.PI / 2);
    ctx.translate(0, R(radius));
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    engrave(ctx, text, 0, 0, { dark: ink, offset: 2 });
    ctx.restore();
  };
  for (let m = 0; m < 12; m++) {
    const a = -earthLon(new Date(Date.UTC(year, m, 16)));
    around(MONTHS[m], a, 2.005, `italic 56px ${SERIF}`);
  }
  const signs = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
  for (let i = 0; i < 12; i++) {
    const lonCentre = (i * 30 + 15) * DEG;
    around(`${signs[i]}︎`, -lonCentre, 1.815, `74px "Segoe UI Symbol", "Noto Sans Symbols", ${SERIF}`);
    const edge = -(i * 30) * DEG;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(edge) * R(1.93), cx + Math.sin(edge) * R(1.93));
    ctx.lineTo(cx + Math.cos(edge) * R(1.7), cx + Math.sin(edge) * R(1.7));
    ctx.stroke();
  }
  return baker.fromCanvas(canvas);
}

function makerPlate(baker) {
  const [canvas, ctx] = makeCanvas(768, 192);
  paintBrushedBrass(ctx, 768, 192, { seed: 19 });
  ctx.strokeStyle = 'rgba(40,22,5,0.8)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 740, 164);
  ctx.textAlign = 'center';
  ctx.font = `76px ${SCRIPT}`;
  engrave(ctx, 'The Longest Night', 384, 102);
  ctx.font = `30px ${SMALL_CAPS}`;
  engrave(ctx, 'Orrery for the study, No. 23', 384, 150);
  return baker.fromCanvas(canvas);
}

function drum(baker, symbols, width, radius = 0.235) {
  const W = 1024;
  const pxPerUnit = W / (TAU * radius);
  const H = Math.round(width * pxPerUnit);
  const [canvas, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#efe4c8';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1b120a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const n = symbols.length;
  const size = Math.min(92, (W / n) * 0.9);
  symbols.forEach((s, k) => {
    ctx.save();
    ctx.translate(((k + 0.5) / n) * W, H / 2);
    ctx.rotate(Math.PI / 2);
    ctx.font = `${size}px ${SERIF}`;
    ctx.fillText(s, 0, 0);
    ctx.restore();
    ctx.fillRect((k / n) * W - 1, 0, 2, H);
  });
  const material = new THREE.MeshStandardMaterial({ map: baker.fromCanvas(canvas), roughness: 0.38, metalness: 0 });
  const geometry = new THREE.CylinderGeometry(radius, radius, width, 48, 1);
  geometry.rotateZ(Math.PI / 2);
  const holder = new THREE.Group();
  const m = mesh(geometry, material, { parent: holder, cast: false });
  m.userData.noHighlight = true;
  let value = 0;
  let target = 0;
  return {
    object: holder,
    set(index, instant) {
      target = index;
      if (instant) value = index;
    },
    update(dt) {
      let d = target - value;
      d -= Math.round(d / n) * n;
      value += d * Math.min(1, dt * 11);
      holder.rotation.x = ((value + 0.5) / n) * TAU;
    },
  };
}

function sunMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vP = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vView;
      ${NOISE_3D}
      void main() {
        vec3 p = normalize(vP);
        float g = fbm3(p * 9.0 + vec3(0.0, time * 0.25, time * 0.18), 4);
        float cells = fbm3(p * 23.0 - time * 0.3, 3);
        float facing = max(dot(normalize(vN), normalize(vView)), 0.0);
        vec3 hot = vec3(7.0, 4.6, 1.8);
        vec3 warm = vec3(3.6, 1.45, 0.25);
        vec3 c = mix(warm, hot, smoothstep(0.34, 0.7, g * 0.7 + cells * 0.3));
        c *= 0.55 + 0.6 * pow(facing, 0.6);
        gl_FragColor = vec4(c * 0.72, 1.0);
      }
    `,
  });
}

export function createOrrery({ scene, materials, baker, interaction, audio, rig, ui, date }) {
  const root = group(scene);
  root.position.copy(ORRERY_POSITION);
  root.name = 'orrery';
  const brass = materials.brass;
  const bright = materials.brassPolished;

  // ------------------------------------------------------------ plinth
  const plinth = lathe(
    [
      [0, 0],
      [2.56, 0],
      [2.63, 0.05],
      [2.63, 0.13],
      [2.47, 0.19],
      [2.37, 0.27],
      [2.37, 0.68],
      [2.46, 0.74],
      [2.5, 0.85],
      [2.38, 0.92],
      [2.22, 0.94],
      [0, 0.94],
    ],
    128,
  );
  scaleUV(plinth, 4, 0.7);
  mesh(plinth, materials.ebony, { parent: root });
  for (const [r, y, t] of [
    [2.625, 0.09, 0.035],
    [2.385, 0.3, 0.028],
    [2.385, 0.66, 0.028],
    [2.43, 0.895, 0.03],
  ]) {
    const ring = mesh(torus(r, t, 12, 160), brass, { parent: root, pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
    scaleUV(ring.geometry, 14, 0.4);
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    mesh(lathe([[0, 0], [0.18, 0], [0.26, 0.08], [0.2, 0.2], [0, 0.22]], 24), brass, { parent: root, pos: [Math.sin(a) * 2.35, -0.02, Math.cos(a) * 2.35] });
  }

  // Calendar dial.
  const dialMaterial = new THREE.MeshStandardMaterial({
    map: dialTexture(baker),
    metalness: 0.92,
    roughness: 0.42,
    roughnessMap: materials.textures.brassRough,
  });
  dialMaterial.userData.bounce = new THREE.Color('#a8844a');
  const dial = new THREE.RingGeometry(1.56, 2.22, 180, 1);
  dial.rotateX(-Math.PI / 2);
  mesh(dial, dialMaterial, { parent: root, pos: [0, 0.952, 0], cast: false });
  const bed = new THREE.MeshStandardMaterial({ color: '#2a1d10', metalness: 0.8, roughness: 0.5 });
  mesh(new THREE.CircleGeometry(1.56, 96).rotateX(-Math.PI / 2), bed, { parent: root, pos: [0, 0.945, 0], cast: false });

  // Calendar pointer, riding under the Earth arm.
  const pointer = group(root, [0, 1.0, 0]);
  mesh(rbox(1.62, 0.025, 0.06, 0.01, 1), materials.iron, { parent: pointer, pos: [0.81, 0, 0] });
  const tip = new THREE.Shape();
  tip.moveTo(0, 0.11);
  tip.lineTo(0.34, 0);
  tip.lineTo(0, -0.11);
  tip.closePath();
  mesh(extrude(tip, 0.03, 0.006, 4, 1).rotateX(-Math.PI / 2), materials.iron, { parent: pointer, pos: [1.6, 0, 0] });

  // ------------------------------------------------------------ gear train
  const gears = [];
  const addGear = (options, material, pos, ratio, phase = 0) => {
    const m = mesh(gear(options), material, { parent: root, pos });
    gears.push({ mesh: m, ratio, phase });
    mesh(cylinder(0.055, 0.055, 0.09, 16), materials.steel, { parent: m, pos: [0, options.thickness / 2 + 0.03, 0] });
    return m;
  };
  const NC = 56;
  const RC = 0.92;
  addGear({ teeth: NC, radius: RC, depth: 0.075, thickness: 0.07, hole: 0.24, spokes: 6 }, brass, [0, 1.06, 0], 1);
  const NS = 20;
  const RS = 0.33;
  const stepC = TAU / NC;
  const stepS = TAU / NS;
  [25, 118, 205, 308].forEach((deg, i) => {
    const theta = deg * DEG;
    const d = RC + RS - 0.072;
    const f = (((theta / stepC - 0.35) % 1) + 1) % 1;
    const phase = theta + Math.PI - stepS * (0.85 - f);
    const pos = [Math.cos(theta) * d, 1.06, -Math.sin(theta) * d];
    addGear({ teeth: NS, radius: RS, depth: 0.072, thickness: 0.07, hole: 0.05, spokes: 4 }, i % 2 ? materials.copper : bright, pos, -NC / NS, phase);
    addGear({ teeth: 12, radius: 0.17, depth: 0.045, thickness: 0.09, hole: 0.04, spokes: 0 }, materials.steel, [pos[0], 1.15, pos[2]], -NC / NS, phase);
    mesh(cylinder(0.04, 0.04, 0.3, 12), materials.steel, { parent: root, pos: [pos[0], 1.05, pos[2]] });
  });
  addGear({ teeth: 40, radius: 0.64, depth: 0.065, thickness: 0.06, hole: 0.22, spokes: 5 }, materials.brassAged, [0, 1.18, 0], -0.55);

  // ------------------------------------------------------------ central column
  const column = lathe(
    [
      [0, 0.94],
      [0.36, 0.94],
      [0.36, 1.02],
      [0.2, 1.07],
      [0.17, 1.24],
      [0.14, 1.26],
      [0.14, 2.9],
      [0.19, 2.93],
      [0.19, 3.0],
      [0.07, 3.06],
      [0.055, 3.34],
      [0.12, 3.39],
      [0, 3.42],
    ],
    48,
  );
  mesh(column, brass, { parent: root });

  // ------------------------------------------------------------ sun
  const sun = group(root, [0, PLANET_Y, 0]);
  const sunMat = sunMaterial();
  const sunBall = mesh(new THREE.SphereGeometry(0.34, 48, 32), sunMat, { parent: sun, cast: false, receive: false });
  sunBall.userData.noHighlight = true;
  const rays = new THREE.ConeGeometry(0.03, 0.25, 8);
  rays.translate(0, 0.125, 0);
  const rayRing = group(sun);
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const ray = mesh(rays, materials.gold, { parent: rayRing, cast: false, pos: [Math.cos(a) * 0.37, 0, Math.sin(a) * 0.37] });
    ray.quaternion.setFromUnitVectors(up, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    ray.scale.y = i % 2 ? 0.55 : 1;
  }
  mesh(cylinder(0.05, 0.05, 0.3, 12), brass, { parent: sun, pos: [0, -0.4, 0] });
  const sunLight = new THREE.PointLight('#ffb25a', 7.5, 14, 2);
  sun.add(sunLight);

  // ------------------------------------------------------------ planets
  const textures = createPlanetTextures(baker);
  const planets = PLANETS.map((spec, i) => {
    const arm = group(root);
    const h = spec.arm;
    mesh(cylinder(0.175, 0.175, 0.15, 32), i % 2 ? brass : materials.brassAged, { parent: arm, pos: [0, h, 0] });
    mesh(cylinder(0.026, 0.026, spec.radius - 0.1, 10).rotateZ(Math.PI / 2), brass, { parent: arm, pos: [(spec.radius + 0.1) / 2, h, 0] });
    mesh(new THREE.SphereGeometry(0.055, 16, 12), bright, { parent: arm, pos: [spec.radius, h, 0] });
    const post = PLANET_Y - spec.size - h;
    mesh(cylinder(0.02, 0.02, post, 8), brass, { parent: arm, pos: [spec.radius, h + post / 2, 0] });
    mesh(cylinder(0.05, 0.035, 0.05, 12), bright, { parent: arm, pos: [spec.radius, PLANET_Y - spec.size - 0.015, 0] });
    if (i > 2 && i < 6) {
      mesh(cylinder(0.02, 0.02, 0.45, 8).rotateZ(Math.PI / 2), brass, { parent: arm, pos: [-0.3, h, 0] });
      mesh(new THREE.SphereGeometry(0.07, 16, 12), materials.brassAged, { parent: arm, pos: [-0.55, h, 0] });
    }

    const holder = group(arm, [spec.radius, PLANET_Y, 0]);
    const fixed = group(holder);
    const tilt = group(fixed);
    const surface = new THREE.MeshPhysicalMaterial({ map: textures[i], roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.12 });
    surface.userData.bounce = new THREE.Color('#888070');
    const ball = mesh(new THREE.SphereGeometry(spec.size, 48, 32), surface, { parent: tilt, cast: true });
    const item = { spec, index: i, arm, holder, fixed, tilt, ball, moons: [] };

    if (spec.name === 'Earth') {
      tilt.rotation.x = -23.44 * DEG;
      const axis = mesh(cylinder(0.008, 0.008, spec.size * 2.7, 6), bright, { parent: tilt });
      axis.userData.noHighlight = true;
    }
    if (spec.name === 'Jupiter') {
      [
        [0.5, 1.769],
        [0.58, 3.551],
        [0.68, 7.155],
        [0.8, 16.689],
      ].forEach(([r, period], k) => {
        const moon = mesh(new THREE.SphereGeometry(0.035 - (k % 2) * 0.006, 16, 12), materials.ivory, { parent: fixed });
        item.moons.push({ mesh: moon, r, period, phase: k * 1.7 });
      });
      mesh(torus(0.5, 0.004, 4, 64), bright, { parent: fixed, rot: [Math.PI / 2, 0, 0], cast: false });
    }
    if (spec.name === 'Saturn') {
      const inner = spec.size * 1.28;
      const outer = spec.size * 2.3;
      const ring = new THREE.RingGeometry(inner, outer, 128, 1);
      const p = ring.attributes.position;
      const uv = ring.attributes.uv;
      for (let v = 0; v < p.count; v++) {
        const r = Math.hypot(p.getX(v), p.getY(v));
        uv.setXY(v, (r - inner) / (outer - inner), 0.5);
      }
      ring.rotateX(-Math.PI / 2);
      const bands = saturnRingTexture(baker);
      // lit from within a little, so the rings read even edge on and in shadow
      const ringMat = new THREE.MeshStandardMaterial({ map: bands, emissiveMap: bands, emissive: '#6d6046', transparent: true, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.15, depthWrite: false });
      mesh(ring, ringMat, { parent: tilt, cast: false });
      tilt.rotation.set(-0.4, 0, 0.22);
    }
    if (spec.name === 'Uranus') tilt.rotation.z = 97.8 * DEG;

    const proxy = hitProxy(new THREE.SphereGeometry(Math.max(0.24, spec.size * 1.35), 12, 8), holder);
    item.proxy = proxy;
    return item;
  });

  // Earth's moon on its own little arm.
  const earth = planets[2];
  const lunar = group(earth.holder);
  mesh(cylinder(0.01, 0.01, 0.34, 6).rotateZ(Math.PI / 2), bright, { parent: lunar, pos: [0.17, -0.13, 0] });
  mesh(cylinder(0.01, 0.01, 0.13, 6), bright, { parent: lunar, pos: [0.34, -0.065, 0] });
  const lunarMat = new THREE.MeshPhysicalMaterial({ color: '#d9d4c6', roughness: 0.5, clearcoat: 0.6 });
  mesh(new THREE.SphereGeometry(0.052, 24, 16), lunarMat, { parent: lunar, pos: [0.34, 0, 0] });

  // Faint orbit guides that wake when the orrery is examined.
  const guideMaterial = new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const guides = group(root);
  guides.userData.noPick = true;
  for (const p of PLANETS) {
    const ring = new THREE.Mesh(torus(p.radius, 0.0045, 4, 200), guideMaterial);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = PLANET_Y;
    ring.userData.noHighlight = true;
    ring.userData.noPick = true;
    guides.add(ring);
  }

  // ------------------------------------------------------------ crank
  const crankAngle = 50 * DEG;
  const crank = group(root, [Math.sin(crankAngle) * 2.38, 0.48, Math.cos(crankAngle) * 2.38], [0, crankAngle, 0]);
  mesh(cylinder(0.24, 0.27, 0.07, 32).rotateX(Math.PI / 2), brass, { parent: crank, pos: [0, 0, 0.03] });
  mesh(cylinder(0.075, 0.075, 0.34, 20).rotateX(Math.PI / 2), materials.steel, { parent: crank, pos: [0, 0, 0.2] });
  const handle = group(crank, [0, 0, 0.36]);
  mesh(rbox(0.14, 0.56, 0.07, 0.03, 2), brass, { parent: handle, pos: [0, -0.2, 0] });
  mesh(new THREE.SphereGeometry(0.09, 20, 14), bright, { parent: handle, pos: [0, 0, 0.03] });
  const knob = lathe([[0, 0], [0.06, 0], [0.06, 0.05], [0.1, 0.09], [0.125, 0.2], [0.11, 0.33], [0.07, 0.38], [0, 0.39]], 28);
  knob.rotateX(Math.PI / 2);
  mesh(knob, materials.mahogany, { parent: handle, pos: [0, -0.43, 0.03] });
  const crankProxy = hitProxy(new THREE.CylinderGeometry(0.62, 0.62, 0.7, 16).rotateX(Math.PI / 2), crank, [0, 0, 0.45]);

  // ------------------------------------------------------------ date drums
  const housing = group(root, [0, 0.475, 2.37]);
  const windows = [
    { x: -0.98, w: 0.19 },
    { x: -0.775, w: 0.19 },
    { x: -0.29, w: 0.62 },
    { x: 0.27, w: 0.19 },
    { x: 0.475, w: 0.19 },
    { x: 0.68, w: 0.19 },
    { x: 0.885, w: 0.19 },
  ];
  const bezel = roundedRectShape(2.34, 0.6, 0.12);
  for (const w of windows) {
    const hole = new THREE.Path();
    hole.moveTo(w.x - w.w / 2 + 0.008, -0.14);
    hole.lineTo(w.x - w.w / 2 + 0.008, 0.14);
    hole.lineTo(w.x + w.w / 2 - 0.008, 0.14);
    hole.lineTo(w.x + w.w / 2 - 0.008, -0.14);
    hole.closePath();
    bezel.holes.push(hole);
  }
  mesh(projectUV(extrude(bezel, 0.09, 0.022, 12, 2), 2), brass, { parent: housing, pos: [0, 0, 0.3] });
  for (const s of [-1, 1]) {
    mesh(projectUV(rbox(2.3, 0.07, 0.36, 0.02, 2), 2), materials.brassAged, { parent: housing, pos: [0, s * 0.265, 0.09] });
    mesh(projectUV(rbox(0.07, 0.6, 0.36, 0.02, 2), 2), materials.brassAged, { parent: housing, pos: [s * 1.135, 0, 0.09] });
  }
  for (const x of [-1.09, 1.09]) {
    for (const y of [-0.22, 0.22]) mesh(cylinder(0.035, 0.035, 0.03, 12).rotateX(Math.PI / 2), materials.steel, { parent: housing, pos: [x, y, 0.35] });
  }
  const digits = '0123456789'.split('');
  const drums = [
    drum(baker, digits, 0.185),
    drum(baker, digits, 0.185),
    drum(baker, MONTHS.map((m) => m.slice(0, 3)), 0.61),
    drum(baker, digits, 0.185),
    drum(baker, digits, 0.185),
    drum(baker, digits, 0.185),
    drum(baker, digits, 0.185),
  ];
  drums.forEach((d, i) => {
    d.object.position.set(windows[i].x, 0, 0.02);
    housing.add(d.object);
  });

  const plateTex = makerPlate(baker);
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, metalness: 0.9, roughness: 0.38 });
  const plate = mesh(rbox(1.5, 0.375, 0.05, 0.02, 2), plateMat, { parent: root });
  const pa = -48 * DEG;
  plate.position.set(Math.sin(pa) * 2.425, 0.48, Math.cos(pa) * 2.425);
  plate.rotation.y = pa;

  // ------------------------------------------------------------ time
  const startMs = date.getTime();
  let simMs = startMs;
  let running = true;
  let flight = null;
  let lastRatchet = 0;
  let ratchetTimer = 0;
  let labelsOn = false;

  function setInstant() {
    const d = new Date(simMs);
    update(0, 0, true);
    return d;
  }

  function writeDate(instant) {
    const d = new Date(simMs);
    const day = String(d.getDate()).padStart(2, '0');
    const year = String(d.getFullYear()).padStart(4, '0');
    const values = [+day[0], +day[1], d.getMonth(), +year[0], +year[1], +year[2], +year[3]];
    values.forEach((v, i) => drums[i].set(v, instant));
  }

  function place() {
    const d = new Date(simMs);
    const positions = planetPositions(d);
    const days = julianDay(d) - 2451545;
    planets.forEach((p, i) => {
      const lon = positions[i].lon;
      p.arm.rotation.y = lon;
      p.fixed.rotation.y = -lon;
      const spin = p.spec.name === 'Earth' ? days * TAU * 0.2 : days * TAU * (p.spec.name === 'Jupiter' || p.spec.name === 'Saturn' ? 0.31 : 0.07);
      p.ball.rotation.y = spin % TAU;
      for (const m of p.moons) {
        const a = ((days / m.period) * TAU + m.phase) % TAU;
        m.mesh.position.set(Math.cos(a) * m.r, 0, -Math.sin(a) * m.r);
      }
    });
    lunar.rotation.y = moonState(d).lon - positions[2].lon;
    pointer.rotation.y = positions[2].lon;
  }

  function wind(days) {
    simMs = clamp(simMs + days * DAY_MS, Date.UTC(1801, 0, 1), Date.UTC(2049, 11, 31));
    flight = null;
  }

  function returnToTonight() {
    cranked = false;
    const from = simMs;
    const to = Date.now();
    if (Math.abs(from - to) < DAY_MS * 0.5) {
      simMs = to;
      return;
    }
    flight = { from, to, t: 0 };
    audio.brass(1.2);
  }

  function update(dt, time, instant = false) {
    if (flight) {
      flight.t = Math.min(1, flight.t + dt / 2.2);
      simMs = flight.from + (flight.to - flight.from) * ease.inOutCubic(flight.t);
      if (flight.t >= 1) flight = null;
    } else if (running && !dragging) {
      simMs += dt * 0.4 * DAY_MS;
    }
    const turns = (simMs - startMs) / DAY_MS / DAYS_PER_TURN;
    handle.rotation.z = -turns * TAU;
    for (const g of gears) g.mesh.rotation.y = g.phase - turns * TAU * g.ratio;
    place();
    writeDate(instant);
    for (const d of drums) d.update(instant ? 1 : dt);

    // Ratchet clicks while the gears move quickly.
    const notch = Math.floor(turns * 12);
    ratchetTimer -= dt;
    if (notch !== lastRatchet) {
      const manual = dragging || flight;
      if (manual && ratchetTimer <= 0) {
        audio.ratchet(0.9);
        ratchetTimer = 0.045;
      }
      lastRatchet = notch;
    }

    sunMat.uniforms.time.value = time;
    rayRing.rotation.y = time * 0.12;
    const focused = rig.name === 'orrery' || rig.name === 'planet';
    guideMaterial.opacity = damp(guideMaterial.opacity, focused ? 0.13 : 0, 3, dt);
    guides.visible = guideMaterial.opacity > 0.003;
    if (focused !== labelsOn) {
      labelsOn = focused;
      // Sit down and the clockwork winds itself back to tonight, unless the visitor set the date.
      if (focused && !cranked) returnToTonight();
      for (const l of labels) l.setVisible(focused);
    }
  }

  // ------------------------------------------------------------ interaction
  let dragging = false;
  let cranked = false;
  let dragAngle = null;
  const centre = new THREE.Vector3();

  function crankScreen() {
    crankProxy.getWorldPosition(centre).project(rig.camera);
    const r = document.getElementById('stage').getBoundingClientRect();
    return [r.left + ((centre.x + 1) / 2) * r.width, r.top + ((1 - centre.y) / 2) * r.height];
  }

  interaction.register({
    object: crank,
    station: 'orrery',
    direct: true,
    cursor: 'grab',
    label: 'Turn the crank to wind time',
    onDragStart: (e) => {
      dragging = true;
      cranked = true;
      flight = null;
      const [cx, cy] = crankScreen();
      dragAngle = Math.atan2(-(e.y - cy), e.x - cx);
    },
    onDrag: (e) => {
      const [cx, cy] = crankScreen();
      const distance = Math.hypot(e.x - cx, e.y - cy);
      const a = Math.atan2(-(e.y - cy), e.x - cx);
      let delta = distance > 26 ? -angleDelta(dragAngle, a) : (e.dx + e.dy) * 0.012;
      delta = clamp(delta, -1.2, 1.2);
      dragAngle = a;
      wind((delta / TAU) * DAYS_PER_TURN);
    },
    onDragEnd: () => (dragging = false),
    onClick: () => {
      wind(1);
      audio.ratchet(1.4);
    },
    onWheel: (delta) => {
      wind(-delta * 0.02);
      audio.ratchet(0.6);
    },
  });

  interaction.register({
    object: housing,
    station: 'orrery',
    label: 'The date counter. Click to return to tonight',
    stationLabel: 'The orrery',
    onClick: () => returnToTonight(),
  });

  interaction.register({
    object: root,
    station: 'orrery',
    label: null,
    quiet: true,
    stationLabel: 'The orrery',
    onClick: () => {},
  });

  const tmpA = new THREE.Vector3();
  const labels = planets.map((p) => ui.worldLabel(p.spec.name, (out) => p.holder.getWorldPosition(out).add(tmpA.set(0, p.spec.size + 0.2, 0))));

  function focusPlanet(i) {
    const p = planets[i];
    const at = p.holder.getWorldPosition(new THREE.Vector3());
    const away = 1.5 + p.spec.size * 4.2;
    const flat = new THREE.Vector3(at.x - ORRERY_POSITION.x, 0, at.z - ORRERY_POSITION.z).normalize();
    const dir = new THREE.Vector3(flat.x * 0.55, 0.42, Math.max(0.55, flat.z * 0.6 + 0.6)).normalize().multiplyScalar(away);
    rig.views.planet = {
      station: 'orrery',
      target: at.toArray(),
      position: at.clone().add(dir).toArray(),
      fov: 36,
      limits: { phiMin: 0.5, phiMax: 1.55, zoomMin: 0.7, zoomMax: 2.2, theta: 1.4 },
    };
    rig.goTo('planet', { force: true, duration: 1.3 });
    rig.follow = (out) => p.holder.getWorldPosition(out);
    selected = i;
    audio.chime(PLANETS.length - i);
    ui.showCard(() => planetCard(i));
  }

  let selected = -1;
  planets.forEach((p) => {
    interaction.register({
      object: p.proxy,
      station: 'orrery',
      label: p.spec.name,
      stationLabel: 'The orrery',
      highlight: p.holder,
      stationRoot: root,
      anchor: null,
      onClick: () => focusPlanet(p.index),
    });
    p.holder.userData.interactive = p.proxy.userData.interactive;
  });

  function earthDistance(i) {
    const list = planetPositions(new Date(simMs));
    const e = list[2];
    const p = list[i];
    const au = i === 2 ? 0 : Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z);
    const lon = Math.atan2(p.y - e.y, p.x - e.x);
    return { au, lon };
  }

  function planetCard(i) {
    const p = PLANETS[i];
    const { au, lon } = earthDistance(i);
    const minutes = au * 8.317;
    const light = minutes < 90 ? `${Math.round(minutes)} minutes` : `${(minutes / 60).toFixed(1)} hours`;
    const facts = [
      ['From the Sun', `${p.au} au`],
      ['Its year', p.year],
      ['Its day', p.day],
      ['Moons', p.moons],
    ];
    if (i !== 2) {
      facts.push(['Its light tonight', `${light} old`]);
      facts.push(['Lies toward', constellationAt(lon)]);
    }
    return {
      title: p.name,
      body: p.note,
      facts,
      buttons: [
        { label: 'Previous', action: () => focusPlanet((i + PLANETS.length - 1) % PLANETS.length) },
        { label: 'Next', action: () => focusPlanet((i + 1) % PLANETS.length) },
      ],
    };
  }

  function card() {
    return {
      title: 'The Orrery',
      body: 'A clockwork model of the Sun and its wanderers. It opens on tonight’s real sky, then the clockwork carries it gently on. Wind the crank to travel through time, or touch any world.',
      facts: [
        ['The counter reads', formatDate(new Date(simMs))],
        ['One turn of the crank', `${DAYS_PER_TURN} days`],
      ],
      buttons: [
        { label: 'Tonight', action: returnToTonight },
        {
          label: running ? 'Hold still' : 'Set running',
          action: () => {
            running = !running;
            audio.switchClick();
          },
        },
      ],
    };
  }

  setInstant();
  writeDate(true);

  return {
    group: root,
    update,
    card,
    focusPlanet,
    returnToTonight,
    wind,
    planets,
    get selected() {
      return selected;
    },
    set running(v) {
      running = v;
    },
    get running() {
      return running;
    },
    get date() {
      return new Date(simMs);
    },
    sunLight,
  };
}
