import * as THREE from 'three';
import { mesh, group, lathe, cylinder, projectUV, hitProxy } from '../core/geometry.js';
import { clamp, ease, TAU, mulberry32 } from '../core/util.js';

export const HOURGLASS_POSITION = new THREE.Vector3(6.05, 0, 1.25);
const DURATION = 60;
const HALF = 1.3; // neck to end of each bulb
const CENTRE = HALF + 0.26;

// Inner radius of a bulb as a function of distance from the neck.
function bulbRadius(h) {
  const t = clamp(h / HALF, 0, 1);
  if (t < 0.72) {
    const k = t / 0.72;
    return 0.055 + 0.665 * (k * k * (3 - 2 * k)) * (0.35 + 0.65 * Math.pow(k, 0.2));
  }
  const k = (t - 0.72) / 0.28;
  return 0.72 - 0.34 * k * k * k;
}

// Cumulative volume from the neck outwards, sampled once.
const SAMPLES = 120;
const volume = [0];
for (let i = 1; i <= SAMPLES; i++) {
  const h = ((i - 0.5) / SAMPLES) * HALF;
  const r = bulbRadius(h);
  volume.push(volume[i - 1] + Math.PI * r * r * (HALF / SAMPLES));
}
const TOTAL = volume[SAMPLES];
const SAND = TOTAL * 0.5;

function heightForVolume(v) {
  if (v <= 0) return 0;
  for (let i = 1; i <= SAMPLES; i++) {
    if (volume[i] >= v) return ((i - 1 + (v - volume[i - 1]) / (volume[i] - volume[i - 1])) / SAMPLES) * HALF;
  }
  return HALF;
}

export function createHourglass({ scene, materials, interaction, audio, rig, ui }) {
  const root = group(scene, HOURGLASS_POSITION.toArray(), [0, -0.3, 0]);
  root.name = 'hourglass';
  const body = group(root, [0, CENTRE, 0]);

  const glassProfile = [];
  for (let i = 0; i <= 60; i++) {
    const y = -HALF + (i / 60) * HALF * 2;
    glassProfile.push(new THREE.Vector2(bulbRadius(Math.abs(y)) + 0.028, y));
  }
  const shell = mesh(new THREE.LatheGeometry(glassProfile, 64), materials.glass, { parent: body, cast: false, receive: false });
  shell.renderOrder = 2;

  // Turned end caps and three spindles.
  const cap = lathe(
    [
      [0, 0],
      [0.86, 0],
      [0.95, 0.04],
      [0.95, 0.12],
      [0.88, 0.15],
      [0.9, 0.2],
      [0.8, 0.24],
      [0, 0.24],
    ],
    72,
  );
  projectUV(cap, 2);
  mesh(cap, materials.mahogany, { parent: body, pos: [0, HALF + 0.02, 0] });
  mesh(cap, materials.mahogany, { parent: body, pos: [0, -HALF - 0.02, 0], rot: [Math.PI, 0, 0] });
  const spindle = lathe(
    [
      [0, -HALF],
      [0.075, -HALF],
      [0.075, -HALF + 0.12],
      [0.045, -HALF + 0.2],
      [0.07, -HALF + 0.55],
      [0.04, -0.14],
      [0.085, -0.04],
      [0.085, 0.04],
      [0.04, 0.14],
      [0.07, HALF - 0.55],
      [0.045, HALF - 0.2],
      [0.075, HALF - 0.12],
      [0.075, HALF],
      [0, HALF],
    ],
    20,
  );
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    mesh(spindle, materials.brassPolished, { parent: body, pos: [Math.cos(a) * 0.81, 0, Math.sin(a) * 0.81] });
  }

  const sandMaterial = new THREE.MeshStandardMaterial({ color: '#d5a85a', roughness: 0.96 });
  sandMaterial.userData.bounce = new THREE.Color('#b98c44');
  const SEG = 40;
  const RINGS = 40;

  function sandMesh() {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array((RINGS + 1) * (SEG + 1) * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const index = [];
    for (let i = 0; i < RINGS; i++) {
      for (let j = 0; j < SEG; j++) {
        const a = i * (SEG + 1) + j;
        const b = a + SEG + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    geometry.setIndex(index);
    const m = mesh(geometry, sandMaterial, { parent: body, cast: false });
    m.userData.noHighlight = true;
    m.userData.noPick = true;
    m.frustumCulled = false;
    return m;
  }

  function setProfile(m, profile) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i <= RINGS; i++) {
      const [r, y] = profile[i];
      for (let j = 0; j <= SEG; j++) {
        const a = (j / SEG) * TAU;
        p.setXYZ(i * (SEG + 1) + j, Math.cos(a) * r, y, Math.sin(a) * r);
      }
    }
    p.needsUpdate = true;
    m.geometry.computeVertexNormals();
  }

  // Bulb A sits above when `flipped` is false. `upper` is the fraction of sand in the upper bulb.
  const upperSand = sandMesh();
  const lowerSand = sandMesh();

  function upperProfile(fraction) {
    const level = heightForVolume(SAND * fraction);
    const funnel = Math.min(level * 0.7, 0.3) * Math.min(1, (1 - fraction) * 6 + 0.15);
    const profile = [];
    const wall = 26;
    for (let i = 0; i <= wall; i++) {
      const h = (i / wall) * level;
      profile.push([Math.max(0.001, bulbRadius(h) - 0.008), h + 0.012]);
    }
    const rim = bulbRadius(level) - 0.008;
    for (let i = 1; i <= RINGS - wall; i++) {
      const k = i / (RINGS - wall);
      profile.push([rim * (1 - k), level + 0.012 - funnel * Math.pow(k, 1.4)]);
    }
    return profile;
  }

  function lowerProfile(fraction) {
    const v = SAND * fraction;
    const depth = TOTAL - v;
    const level = heightForVolume(depth); // distance from neck to the flat part
    const slack = HALF - level;
    const heap = Math.min(slack * 0.8 + 0.01, 0.42 * Math.min(1, fraction * 3));
    const profile = [];
    profile.push([0.001, -HALF + 0.008]);
    const wall = 24;
    const edge = Math.min(HALF, level + heap * 0.42);
    for (let i = 0; i <= wall; i++) {
      const h = HALF - (i / wall) * (HALF - edge);
      profile.push([bulbRadius(h) - 0.01, -h + (i === 0 ? 0.008 : 0)]);
    }
    const rim = bulbRadius(edge) - 0.01;
    const apex = Math.min(HALF * 0.9, edge - heap);
    for (let i = 1; i <= RINGS - wall - 1; i++) {
      const k = i / (RINGS - wall - 1);
      profile.push([rim * (1 - k), -edge + (edge - apex) * Math.pow(k, 0.85)]);
    }
    return { profile, apex: -apex };
  }

  // The falling thread of sand and a few stray grains.
  const stream = mesh(cylinder(0.014, 0.02, 1, 8, true), sandMaterial, { parent: body, cast: false });
  stream.userData.noHighlight = true;
  const GRAINS = 140;
  const grainGeometry = new THREE.BufferGeometry();
  grainGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3));
  const grains = new THREE.Points(grainGeometry, new THREE.PointsMaterial({ color: '#e3bb72', size: 0.024, sizeAttenuation: true }));
  grains.frustumCulled = false;
  grains.userData.noPick = true;
  body.add(grains);
  const rand = mulberry32(5);
  const grainSeed = Array.from({ length: GRAINS }, () => [rand(), rand(), rand()]);

  let upper = 0.82;
  let flip = null;
  let time = 0;
  let drawn = -1;
  let flips = 0;

  function redraw() {
    setProfile(upperSand, upperProfile(upper));
    const low = lowerProfile(1 - upper);
    setProfile(lowerSand, low.profile);
    drawn = upper;
    return low.apex;
  }
  let apex = redraw();

  function turnOver() {
    if (flip) return;
    flip = { t: 0 };
    flips++;
    audio.wood(0.8);
  }

  function update(dt) {
    time += dt;
    let flowing = false;
    if (flip) {
      flip.t = Math.min(1, flip.t + dt / 0.95);
      const k = ease.inOutCubic(flip.t);
      body.rotation.z = k * Math.PI;
      body.position.y = CENTRE + Math.sin(k * Math.PI) * 0.75;
      if (flip.t >= 1) {
        flip = null;
        body.rotation.z = 0;
        body.position.y = CENTRE;
        upper = 1 - upper;
        apex = redraw();
        audio.wood(1);
      }
    } else if (upper > 0) {
      upper = Math.max(0, upper - dt / DURATION);
      flowing = upper > 0;
      if (Math.abs(upper - drawn) > 0.0025 || upper === 0) apex = redraw();
    }
    stream.visible = grains.visible = flowing;
    if (flowing) {
      const length = -apex;
      stream.scale.y = length;
      stream.position.y = -length / 2 + 0.02;
      const p = grains.geometry.attributes.position;
      for (let i = 0; i < GRAINS; i++) {
        const [a, b, c] = grainSeed[i];
        const t = (time * (1.6 + a) + b) % 1;
        const spread = t > 0.85 ? (t - 0.85) * 1.6 : 0.012;
        p.setXYZ(i, Math.cos(c * TAU) * spread, -length * Math.min(1, t * t * 1.15), Math.sin(c * TAU) * spread);
      }
      p.needsUpdate = true;
    }
    audio.setSand(flowing && rig.name === 'hourglass' ? 1 : flowing ? 0.18 : 0);
  }

  function card() {
    const left = Math.ceil(upper * DURATION);
    return {
      title: 'The Hourglass',
      body: 'One minute of sand, give or take a grain. Turn it over whenever you like; what has fallen becomes what is left.',
      facts: [
        ['Sand still above', upper <= 0 ? 'none' : `${left} seconds`],
        ['Turned over', flips === 1 ? 'once' : `${flips} times`],
      ],
      buttons: [{ label: 'Turn it over', action: turnOver }],
    };
  }

  hitProxy(new THREE.CylinderGeometry(1.0, 1.0, CENTRE * 2, 12), body);
  interaction.register({
    object: root,
    station: 'hourglass',
    direct: true,
    label: 'Turn the hourglass over',
    onClick: () => {
      turnOver();
      if (rig.name !== 'hourglass') {
        rig.goTo('hourglass');
        ui.showCard(card);
      }
    },
  });

  return { group: root, update, card, turnOver };
}
