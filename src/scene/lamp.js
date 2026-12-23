import * as THREE from 'three';
import { mesh, group, lathe, tube, extrude, projectUV, hitProxy, cylinder } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { damp, clamp, TAU } from '../core/util.js';

export const LAMP_POSITION = new THREE.Vector3(-8.35, 0, -2.5);
const SHADE_Y = 3.75;
const LENGTH = 3.5;
const RADIUS = 0.82;

/** Half capsule shell, open underneath, the classic banker's lamp shade. */
function shadeGeometry(radius, length, inward = false) {
  const nx = 64;
  const na = 40;
  const end = radius * 0.72;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= nx; i++) {
    // Cluster samples near the rounded ends.
    const s = (i / nx) * 2 - 1;
    const x = (Math.sin((s * Math.PI) / 2) * 0.35 + s * 0.65) * (length / 2);
    const over = Math.max(0, Math.abs(x) - (length / 2 - end)) / end;
    const k = Math.sqrt(Math.max(0, 1 - over * over));
    const r = radius * (0.2 + 0.8 * k);
    for (let j = 0; j <= na; j++) {
      const a = (j / na) * Math.PI * 1.08 - Math.PI * 0.04;
      const flare = 1 + Math.pow(Math.abs(j / na - 0.5) * 2, 6) * 0.07;
      positions.push(x, Math.sin(a) * r * 0.78, Math.cos(a) * r * flare);
      uvs.push(i / nx, j / na);
    }
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < na; j++) {
      const a = i * (na + 1) + j;
      const b = a + na + 1;
      if (inward) indices.push(a, a + 1, b, b, a + 1, b + 1);
      else indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function glowMap(baker, stops) {
  const [canvas, ctx] = makeCanvas(8, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 256);
  return baker.fromCanvas(canvas);
}

export function createLamp({ scene, materials, baker, interaction, audio, rig }) {
  const root = group(scene, LAMP_POSITION.toArray(), [0, 0.42, 0]);
  root.name = 'lamp';
  const brass = materials.brassPolished;

  const oval = (a, b) => {
    const s = new THREE.Shape();
    s.absellipse(0, 0, a, b, 0, TAU);
    return s;
  };
  mesh(projectUV(extrude(oval(1.35, 0.92), 0.2, 0.08, 64, 4).rotateX(-Math.PI / 2), 2.5), brass, { parent: root, pos: [0, 0.1, 0] });
  mesh(projectUV(extrude(oval(1.02, 0.66), 0.14, 0.05, 64, 3).rotateX(-Math.PI / 2), 2.5), materials.brass, { parent: root, pos: [0, 0.26, 0] });

  const stem = lathe(
    [
      [0, 0.3],
      [0.38, 0.3],
      [0.3, 0.42],
      [0.13, 0.52],
      [0.1, 0.9],
      [0.16, 0.98],
      [0.085, 1.08],
      [0.072, 2.9],
      [0.14, 2.98],
      [0.1, 3.1],
      [0.16, 3.2],
      [0, 3.3],
    ],
    32,
  );
  mesh(stem, brass, { parent: root, pos: [0, 0, -0.32] });
  mesh(tube([[0, 3.16, -0.32], [0, 3.7, -0.42], [0, 4.22, -0.28], [0, 4.4, 0.02]], 0.07, 32, 12), brass, { parent: root });
  mesh(new THREE.SphereGeometry(0.13, 24, 16), materials.brass, { parent: root, pos: [0, 4.4, 0.04] });
  mesh(cylinder(0.07, 0.1, 0.16, 16), brass, { parent: root, pos: [0, 4.36, 0.04] });

  // ------------------------------------------------------------- shade
  const shade = group(root, [0, SHADE_Y, 0.1], [0.1, 0, 0]);
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#0c5a3a',
    roughness: 0.07,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    emissive: '#ffffff',
    emissiveMap: glowMap(baker, [
      [0, '#020d07'],
      [0.22, '#0b4a2a'],
      [0.5, '#0f6238'],
      [0.78, '#0b4a2a'],
      [1, '#020d07'],
    ]),
    emissiveIntensity: 1,
    envMapIntensity: 1.4,
  });
  glass.userData.bounce = new THREE.Color('#0c5a3a');
  mesh(shadeGeometry(RADIUS, LENGTH), glass, { parent: shade });
  const opal = new THREE.MeshStandardMaterial({ color: '#e8f0de', roughness: 0.5, emissive: '#ffe3b0', emissiveIntensity: 1.5 });
  mesh(shadeGeometry(RADIUS - 0.045, LENGTH - 0.08, true), opal, { parent: shade, cast: false });

  // Brass beading along both lips.
  for (const flip of [1, -1]) {
    const pts = [];
    const end = RADIUS * 0.72;
    for (let i = 0; i <= 40; i++) {
      const x = ((i / 40) * 2 - 1) * (LENGTH / 2);
      const over = Math.max(0, Math.abs(x) - (LENGTH / 2 - end)) / end;
      const k = Math.sqrt(Math.max(0, 1 - over * over));
      const r = RADIUS * (0.2 + 0.8 * k);
      pts.push([x, Math.sin(-Math.PI * 0.04) * r * 0.78, flip * Math.cos(-Math.PI * 0.04) * r * 1.07]);
    }
    mesh(tube(pts, 0.032, 120, 8), materials.brass, { parent: shade });
  }
  for (const s of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.11, 20, 14), materials.brass, { parent: shade, pos: [s * (LENGTH / 2 + 0.02), 0.02, 0] });
    mesh(tube([[s * (LENGTH / 2), 0.02, 0], [s * (LENGTH / 2 - 0.1), 0.55, 0], [s * 1.0, 0.72, -0.02], [0, 0.66, -0.05]], 0.042, 32, 8), brass, { parent: shade });
  }

  const bulbMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a0').multiplyScalar(5) });
  const bulb = mesh(new THREE.CapsuleGeometry(0.1, 0.9, 6, 16).rotateZ(Math.PI / 2), bulbMaterial, { parent: shade, pos: [0, 0.16, 0], cast: false, receive: false });
  bulb.userData.noHighlight = true;

  // ------------------------------------------------------------- light
  const spot = new THREE.SpotLight('#ffca82', 260, 30, 0.98, 0.72, 2);
  spot.position.set(0, SHADE_Y - 0.05, 0.12);
  spot.target.position.set(0.55, 0, 1.5);
  spot.castShadow = true;
  spot.shadow.camera.near = 0.5;
  spot.shadow.camera.far = 22;
  spot.shadow.bias = -0.0008;
  spot.shadow.normalBias = 0.02;
  spot.shadow.radius = 5;
  root.add(spot, spot.target);
  const halo = new THREE.PointLight('#6fd89a', 3, 7, 2);
  halo.position.set(0, SHADE_Y + 1.1, 0.2);
  root.add(halo);

  // ------------------------------------------------------------- pull chain
  const anchor = new THREE.Vector3(1.05, SHADE_Y - 0.12, 0.52);
  const LINKS = 16;
  const SEG = 0.085;
  const points = Array.from({ length: LINKS }, (_, i) => new THREE.Vector3(anchor.x, anchor.y - i * SEG, anchor.z));
  const previous = points.map((p) => p.clone());
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.034, 12, 8), materials.brass, LINKS);
  beads.castShadow = true;
  beads.frustumCulled = false;
  root.add(beads);
  const pendant = group(root);
  mesh(lathe([[0, 0], [0.03, 0], [0.085, -0.08], [0.095, -0.17], [0.05, -0.25], [0, -0.26]].reverse(), 24), brass, { parent: pendant });
  const grip = hitProxy(new THREE.CylinderGeometry(0.28, 0.28, 1.0, 10), pendant, [0, 0.12, 0]);
  const m4 = new THREE.Matrix4();
  let pull = null;
  let pulled = 0;
  const tmp = new THREE.Vector3();

  function simulate(dt) {
    const h = Math.min(dt, 1 / 50);
    for (let i = 1; i < LINKS; i++) {
      const p = points[i];
      tmp.copy(p).sub(previous[i]).multiplyScalar(0.965);
      previous[i].copy(p);
      p.add(tmp);
      p.y -= 14 * h * h;
    }
    for (let k = 0; k < 14; k++) {
      points[0].copy(anchor);
      if (pull) points[LINKS - 1].lerp(pull, 0.5);
      for (let i = 0; i < LINKS - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        tmp.copy(b).sub(a);
        const d = tmp.length() || 1e-6;
        const diff = (d - SEG) / d;
        if (i === 0) b.addScaledVector(tmp, -diff);
        else {
          a.addScaledVector(tmp, diff * 0.5);
          b.addScaledVector(tmp, -diff * 0.5);
        }
      }
    }
    points.forEach((p, i) => {
      m4.makeTranslation(p.x, p.y, p.z);
      beads.setMatrixAt(i, m4);
    });
    beads.instanceMatrix.needsUpdate = true;
    pendant.position.copy(points[LINKS - 1]);
    tmp.copy(points[LINKS - 1]).sub(points[LINKS - 3]).normalize();
    pendant.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tmp);
  }

  let on = true;
  let power = 1;
  const listeners = [];

  function toggle(value = !on) {
    on = value;
    audio.chain();
    for (const fn of listeners) fn(on);
  }

  const plane = new THREE.Plane();
  const view = new THREE.Vector3();
  const world = new THREE.Vector3();

  interaction.register({
    object: pendant,
    station: 'lamp',
    direct: true,
    cursor: 'grab',
    label: () => (on ? 'Pull to put out the lamp' : 'Pull to light the lamp'),
    onDragStart: () => {
      pulled = 0;
      pull = points[LINKS - 1].clone();
      rig.camera.getWorldDirection(view);
      world.copy(points[LINKS - 1]);
      root.localToWorld(world);
      plane.setFromNormalAndCoplanarPoint(view, world);
    },
    onDrag: (e) => {
      if (!pull) return;
      const ray = e.ray();
      if (ray.intersectPlane(plane, world)) {
        root.worldToLocal(world);
        const reach = (LINKS - 1) * SEG + 0.45;
        const offset = world.sub(anchor);
        if (offset.length() > reach) offset.setLength(reach);
        pull.copy(anchor).add(offset);
        pulled = Math.max(pulled, offset.length() - (LINKS - 1) * SEG, anchor.y - pull.y - (LINKS - 1) * SEG);
      }
    },
    onDragEnd: () => {
      pull = null;
      if (pulled > 0.08) toggle();
      pulled = 0;
    },
    onClick: () => {
      previous[LINKS - 1].y += 0.22;
      previous[LINKS - 1].x += 0.03;
      toggle();
    },
  });

  // Clicking the lamp itself brings you closer.
  interaction.register({
    object: shade,
    station: 'lamp',
    stationLabel: 'The reading lamp',
    label: () => (on ? 'Put out the lamp' : 'Light the lamp'),
    stationRoot: root,
    onClick: () => toggle(),
  });
  interaction.register({ object: root, station: 'lamp', quiet: true, label: null, stationLabel: 'The reading lamp', onClick: () => {} });

  function update(dt) {
    simulate(dt);
    power = damp(power, on ? 1 : 0, on ? 14 : 9, dt);
    spot.intensity = 260 * power;
    halo.intensity = 3 * power;
    glass.emissiveIntensity = 0.06 + power * 0.95;
    opal.emissiveIntensity = power * 1.5;
    bulbMaterial.color.set('#ffd9a0').multiplyScalar(0.12 + power * 5);
  }

  simulate(1 / 60);
  return {
    group: root,
    update,
    toggle,
    onToggle: (fn) => listeners.push(fn),
    spot,
    halo,
    grip,
    get on() {
      return on;
    },
    get power() {
      return clamp(power, 0, 1);
    },
  };
}
