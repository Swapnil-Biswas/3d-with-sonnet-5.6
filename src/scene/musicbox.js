import * as THREE from 'three';
import { mesh, group, rbox, cylinder, torus, gear, extrude, projectUV, hitProxy } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { SERIF, SCRIPT } from '../materials/canvas.js';
import { moonState } from '../core/astro.js';
import { clamp, damp, mulberry32, Spring, TAU } from '../core/util.js';

export const MUSICBOX_POSITION = new THREE.Vector3(8.2, 0, 3.4);

const W = 2.5;
const D = 1.7;
const WALL = 0.12;
const BASE = 0.12;
const HIGH = 0.72; // wall height
const RIM = BASE + HIGH;
const DRUM = { y: 0.58, z: -0.18, r: 0.2, half: 0.78 };
const BEAT = 60 / 108;
const OPEN = -1.92;

// ------------------------------------------------------------------- the tune
// A waltz written for this box: eighteen tines, G major, sixteen bars.
const TINES = [62, 67, 69, 71, 72, 74, 76, 78, 79, 81, 83, 84, 86, 88, 90, 91, 93, 95];

const MELODY = [
  [[0, 86], [2, 83], [2.5, 84]],
  [[0, 91], [2, 88]],
  [[0, 88], [1, 86], [2, 84]],
  [[0, 86], [2, 81]],
  [[0, 83], [2, 86]],
  [[0, 91], [1, 90], [2, 88]],
  [[0, 84], [1, 88], [2, 93]],
  [[0, 90], [2, 86]],
  [[0, 91], [2, 88], [2.5, 90]],
  [[0, 86], [1, 91], [2, 95]],
  [[0, 93], [1, 91], [2, 88]],
  [[0, 90], [2, 93]],
  [[0, 91], [2, 95]],
  [[0, 88], [1, 91], [2, 84]],
  [[0, 83], [1, 81], [2, 78]],
  [[0, 79], [0.36, 83], [1.1, 86], [2, 91]],
];

const HARMONY = [
  [67, 71, 74],
  [71, 76, 79],
  [72, 76, 79],
  [62, 69, 74],
  [67, 71, 74],
  [71, 76, 79],
  [69, 72, 76],
  [62, 69, 72],
  [72, 76, 79],
  [67, 74, 71],
  [69, 76, 72],
  [62, 78, 69],
  [71, 79, 76],
  [72, 79, 76],
  [62, 69, 78],
  [67, 71, 74],
];

const NOTES = [];
MELODY.forEach((bar, b) => {
  for (const [beat, midi] of bar) NOTES.push({ time: (b * 3 + beat) * BEAT, tine: TINES.indexOf(midi), velocity: 1 });
  HARMONY[b].forEach((midi, i) => NOTES.push({ time: (b * 3 + i) * BEAT + 0.012, tine: TINES.indexOf(midi), velocity: i ? 0.4 : 0.6 }));
});
NOTES.sort((a, b) => a.time - b.time);
const LOOP = 49 * BEAT;

const tineX = (i) => -0.72 + (i / (TINES.length - 1)) * 1.44;
const timeOf = (k) => Math.floor(k / NOTES.length) * LOOP + NOTES[((k % NOTES.length) + NOTES.length) % NOTES.length].time;
const noteOf = (k) => NOTES[((k % NOTES.length) + NOTES.length) % NOTES.length];

/** Index of the first note at or after `time`. */
function noteAfter(time) {
  const loops = Math.floor(time / LOOP);
  const rest = time - loops * LOOP;
  let i = 0;
  while (i < NOTES.length && NOTES[i].time < rest) i++;
  return loops * NOTES.length + i;
}

// -------------------------------------------------------------------- pictures
function inlayTextures(baker) {
  const cw = 1024;
  const ch = 704;
  const [color, ctx] = makeCanvas(cw, ch);
  const [orm, mtx] = makeCanvas(cw, ch);
  const rand = mulberry32(31);
  ctx.fillStyle = '#3c2012';
  ctx.fillRect(0, 0, cw, ch);
  for (let i = 0; i < 700; i++) {
    const y = rand() * ch;
    ctx.strokeStyle = rand() < 0.6 ? `rgba(16,7,3,${0.1 + rand() * 0.25})` : `rgba(150,92,52,${0.06 + rand() * 0.16})`;
    ctx.lineWidth = 0.6 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(cw * 0.3, y + (rand() - 0.5) * 60, cw * 0.7, y + (rand() - 0.5) * 60, cw, y + (rand() - 0.5) * 40);
    ctx.stroke();
  }
  mtx.fillStyle = 'rgb(0,70,0)';
  mtx.fillRect(0, 0, cw, ch);
  const brass = (draw) => {
    for (const [c, style] of [
      [ctx, '#d2ad66'],
      [mtx, 'rgb(0,78,255)'],
    ]) {
      c.fillStyle = style;
      c.strokeStyle = style;
      draw(c);
    }
  };
  const star = (c, x, y, r, points = 8) => {
    c.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = (i / (points * 2)) * TAU - Math.PI / 2;
      const rr = i % 2 ? r * 0.34 : r;
      c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.fill();
  };
  brass((c) => {
    c.lineWidth = 7;
    c.strokeRect(46, 46, cw - 92, ch - 92);
    c.lineWidth = 2.5;
    c.strokeRect(66, 66, cw - 132, ch - 132);
    c.beginPath();
    c.ellipse(cw / 2, ch / 2, 232, 232, 0, 0, TAU);
    c.lineWidth = 4;
    c.stroke();
    // A crescent cradling the pole star.
    c.beginPath();
    c.arc(cw / 2 - 14, ch / 2, 168, Math.PI * 0.36, Math.PI * 1.64);
    c.bezierCurveTo(cw / 2 - 112, ch / 2 - 84, cw / 2 - 112, ch / 2 + 84, cw / 2 - 14 + Math.cos(Math.PI * 0.36) * 168, ch / 2 + Math.sin(Math.PI * 0.36) * 168);
    c.fill();
    star(c, cw / 2 + 66, ch / 2 - 6, 78);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      star(c, cw / 2 + Math.cos(a) * 278, ch / 2 + Math.sin(a) * 254, i % 2 ? 9 : 17, 4);
    }
    for (const [sx, sy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const x = cw / 2 + sx * (cw / 2 - 118);
      const y = ch / 2 + sy * (ch / 2 - 118);
      star(c, x, y, 36);
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(x - sx * 44, y);
      c.quadraticCurveTo(x - sx * 140, y, x - sx * 170, y - sy * 34);
      c.moveTo(x, y - sy * 44);
      c.quadraticCurveTo(x, y - sy * 110, x - sx * 34, y - sy * 132);
      c.stroke();
    }
  });
  return { map: baker.fromCanvas(color), orm: baker.fromCanvas(orm, { srgb: false }) };
}

/** The painted scene inside the lid, with tonight's moon in it. */
function skyPainting(baker, date) {
  const cw = 1024;
  const ch = 704;
  const [canvas, ctx] = makeCanvas(cw, ch);
  const rand = mulberry32(5);
  const sky = ctx.createLinearGradient(0, 0, 0, ch);
  sky.addColorStop(0, '#0b1738');
  sky.addColorStop(0.65, '#213a6e');
  sky.addColorStop(1, '#4a5f94');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, cw, ch);
  for (let i = 0; i < 320; i++) {
    ctx.fillStyle = `rgba(255,${225 + rand() * 30},${170 + rand() * 70},${0.35 + rand() * 0.65})`;
    ctx.beginPath();
    ctx.arc(rand() * cw, rand() * ch * 0.72, rand() * rand() * 3.4 + 0.5, 0, TAU);
    ctx.fill();
  }
  const moon = moonState(date);
  const mx = cw * 0.73;
  const my = ch * 0.27;
  const r = 82;
  const glow = ctx.createRadialGradient(mx, my, r * 0.8, mx, my, r * 3.2);
  glow.addColorStop(0, 'rgba(255,236,188,0.4)');
  glow.addColorStop(1, 'rgba(255,236,188,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(mx - r * 4, my - r * 4, r * 8, r * 8);
  ctx.fillStyle = '#27395f';
  ctx.beginPath();
  ctx.arc(mx, my, r, 0, TAU);
  ctx.fill();
  const side = moon.waxing ? 1 : -1;
  const k = 1 - 2 * moon.illumination;
  ctx.fillStyle = '#f6e8bd';
  ctx.beginPath();
  ctx.arc(mx, my, r, -Math.PI / 2, Math.PI / 2, side < 0);
  for (let i = 0; i <= 40; i++) {
    const a = Math.PI / 2 - (i / 40) * Math.PI;
    ctx.lineTo(mx + side * k * Math.cos(a) * r, my + Math.sin(a) * r);
  }
  ctx.fill();

  const hill = (base, amp, colour, phase) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, ch);
    for (let x = 0; x <= cw; x += 16) ctx.lineTo(x, base + Math.sin(x * 0.006 + phase) * amp + Math.sin(x * 0.017 + phase * 2) * amp * 0.35);
    ctx.lineTo(cw, ch);
    ctx.fill();
  };
  const pine = (x, y, h) => {
    ctx.fillStyle = '#0a1826';
    for (let i = 0; i < 4; i++) {
      const top = y - h + i * h * 0.2;
      const half = h * (0.11 + i * 0.062);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x + half, top + h * 0.34);
      ctx.lineTo(x - half, top + h * 0.34);
      ctx.fill();
    }
    ctx.fillRect(x - h * 0.025, y - h * 0.1, h * 0.05, h * 0.12);
  };
  hill(ch * 0.72, 34, '#7f93bd', 1);
  for (let i = 0; i < 26; i++) pine(rand() * cw, ch * 0.74 + rand() * 40, 50 + rand() * 60);
  hill(ch * 0.82, 26, '#b9c6e0', 4);
  for (const [x, h] of [
    [70, 250],
    [160, 170],
    [905, 230],
    [985, 160],
  ])
    pine(x, ch * 0.9, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1b2950';
  ctx.font = `56px ${SCRIPT}`;
  ctx.fillText('A Waltz for the Longest Night', cw / 2, ch - 46);
  ctx.strokeStyle = '#c9a35e';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, cw - 14, ch - 14);
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 26, cw - 52, ch - 52);
  return baker.fromCanvas(canvas);
}

// ------------------------------------------------------------------ the object
export function createMusicBox({ scene, materials, baker, interaction, audio, rig }) {
  const root = group(scene, MUSICBOX_POSITION.toArray(), [0, -0.3, 0]);
  root.name = 'musicbox';
  const body = group(root, [0, 0.08, 0]);
  const brass = materials.brass;
  const bright = materials.brassPolished;
  const aged = materials.brassAged;
  const rose = materials.mahogany;
  const block = (w, h, d, mat, pos, parent = body, r = 0.025, tile = 3) => mesh(projectUV(rbox(w, h, d, r, 2), tile), mat, { parent, pos });

  // ---------------------------------------------------------------- the case
  block(W + 0.14, BASE, D + 0.14, materials.ebony, [0, BASE / 2, 0]);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      mesh(new THREE.SphereGeometry(0.1, 24, 16), brass, { parent: root, pos: [x * (W / 2 - 0.06), 0.09, z * (D / 2 - 0.06)] });
    }
  }
  const wallY = BASE + HIGH / 2;
  block(W, HIGH, WALL, rose, [0, wallY, D / 2 - WALL / 2]);
  block(W, HIGH, WALL, rose, [0, wallY, -D / 2 + WALL / 2]);
  for (const x of [-1, 1]) block(WALL, HIGH, D - WALL * 2, rose, [x * (W / 2 - WALL / 2), wallY, 0]);
  block(W - WALL * 2, 0.08, D - WALL * 2, materials.velvet, [0, BASE + 0.04, 0]);
  // Brass stringing round the front and along the rim.
  for (const y of [BASE + 0.1, RIM - 0.1]) block(W - 0.24, 0.018, 0.012, aged, [0, y, D / 2 + 0.004], body, 0.005);
  for (const z of [-1, 1]) block(W + 0.02, 0.035, WALL + 0.02, aged, [0, RIM, z * (D / 2 - WALL / 2)], body, 0.012);
  for (const x of [-1, 1]) block(WALL + 0.02, 0.035, D - WALL * 2, aged, [x * (W / 2 - WALL / 2), RIM, 0], body, 0.012);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) block(0.09, HIGH + 0.03, 0.09, brass, [x * (W / 2 - 0.02), wallY, z * (D / 2 - 0.02)], body, 0.03);
  }
  mesh(cylinder(0.13, 0.13, 0.025, 40).rotateX(Math.PI / 2), bright, { parent: body, pos: [0, wallY, D / 2 + 0.012], scale: [0.85, 1.25, 1] });
  const hole = new THREE.MeshBasicMaterial({ color: '#140a05' });
  mesh(cylinder(0.028, 0.028, 0.01, 20).rotateX(Math.PI / 2), hole, { parent: body, pos: [0, wallY + 0.025, D / 2 + 0.027], cast: false });
  mesh(new THREE.BoxGeometry(0.022, 0.075, 0.01), hole, { parent: body, pos: [0, wallY - 0.025, D / 2 + 0.027], cast: false });

  // --------------------------------------------------------------------- lid
  const lid = group(body, [0, RIM + 0.02, -D / 2]);
  block(W + 0.08, 0.17, D + 0.08, materials.walnut, [0, 0.085, D / 2], lid, 0.05, 5);
  const tex = inlayTextures(baker);
  const inlay = new THREE.MeshPhysicalMaterial({ map: tex.map, roughnessMap: tex.orm, metalnessMap: tex.orm, roughness: 1, metalness: 1, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  mesh(new THREE.PlaneGeometry(W - 0.06, D - 0.06).rotateX(-Math.PI / 2), inlay, { parent: lid, pos: [0, 0.173, D / 2], cast: false });
  mesh(new THREE.PlaneGeometry(W - 0.04, D - 0.04).rotateX(Math.PI / 2), materials.velvet, { parent: lid, pos: [0, -0.002, D / 2], cast: false });
  const painting = skyPainting(baker, new Date());
  const painted = new THREE.MeshStandardMaterial({ map: painting, roughness: 0.6, emissive: '#ffffff', emissiveMap: painting, emissiveIntensity: 0.16 });
  mesh(new THREE.PlaneGeometry(W - 0.24, D - 0.24).rotateX(Math.PI / 2), painted, { parent: lid, pos: [0, -0.006, D / 2], cast: false });
  for (const x of [-0.8, 0.8]) mesh(cylinder(0.035, 0.035, 0.32, 16).rotateZ(Math.PI / 2), brass, { parent: body, pos: [x, RIM + 0.02, -D / 2 - 0.02] });

  // --------------------------------------------------------------- movement
  // Metal sunk in a box sees little of the room, so it borrows extra reflection.
  const gleaming = (material, amount) => {
    const copy = material.clone();
    copy.userData.gleam = amount;
    return copy;
  };
  const workBrass = gleaming(materials.brass, 2.6);
  const workBright = gleaming(materials.brassPolished, 2.4);
  const workAged = gleaming(materials.brassAged, 2.2);
  const workSteel = gleaming(materials.steel, 3);
  const works = group(body);
  block(W - WALL * 2 - 0.04, 0.05, D - WALL * 2 - 0.04, workAged, [0, 0.3, 0], works, 0.012);
  const screwHead = cylinder(0.04, 0.045, 0.03, 16);
  for (const x of [-0.98, 0.98]) {
    for (const z of [-0.5, 0.5]) mesh(screwHead, workSteel, { parent: works, pos: [x, 0.34, z], cast: false });
  }

  // The pinned cylinder.
  const drum = group(works, [0, DRUM.y, DRUM.z]);
  mesh(cylinder(DRUM.r, DRUM.r, DRUM.half * 2, 56).rotateZ(Math.PI / 2), workBright, { parent: drum });
  for (const x of [-1, 1]) mesh(torus(DRUM.r - 0.012, 0.022, 10, 56).rotateY(Math.PI / 2), workBrass, { parent: drum, pos: [x * DRUM.half, 0, 0] });
  const pinGeometry = cylinder(0.012, 0.016, 0.042, 8);
  const pins = new THREE.InstancedMesh(pinGeometry, workSteel, NOTES.length);
  pins.castShadow = false;
  pins.userData.noHighlight = true;
  const dummy = new THREE.Object3D();
  NOTES.forEach((note, i) => {
    const a = (note.time / LOOP) * TAU;
    const r = DRUM.r + 0.012;
    dummy.position.set(tineX(note.tine), Math.sin(a) * r, Math.cos(a) * r);
    dummy.rotation.set(Math.PI / 2 - a, 0, 0);
    dummy.updateMatrix();
    pins.setMatrixAt(i, dummy.matrix);
  });
  drum.add(pins);
  const wheel = gear({ teeth: 30, radius: 0.25, depth: 0.03, thickness: 0.05, hole: 0.04 }).rotateZ(Math.PI / 2);
  mesh(wheel, workBrass, { parent: drum, pos: [-DRUM.half - 0.09, 0, 0] });
  mesh(cylinder(0.035, 0.035, DRUM.half * 2 + 0.34, 16).rotateZ(Math.PI / 2), workSteel, { parent: drum });
  for (const x of [-1, 1]) block(0.07, 0.3, 0.13, workBrass, [x * (DRUM.half + 0.17), 0.45, DRUM.z], works, 0.02);
  hitProxy(new THREE.BoxGeometry(DRUM.half * 2, 0.36, 0.34), drum);

  // The spring barrel and the fly that sets the pace.
  mesh(cylinder(0.17, 0.17, 0.34, 40).rotateZ(Math.PI / 2), workBrass, { parent: works, pos: [0.55, 0.5, -0.55] });
  for (const x of [-1, 1]) mesh(torus(0.172, 0.014, 8, 40).rotateY(Math.PI / 2), workAged, { parent: works, pos: [0.55 + x * 0.15, 0.5, -0.55] });
  const pinion = mesh(gear({ teeth: 16, radius: 0.13, depth: 0.025, thickness: 0.04, hole: 0.02, spokes: 0 }), workBrass, { parent: works, pos: [1.0, 0.42, -0.34] });
  mesh(cylinder(0.018, 0.018, 0.44, 10), workSteel, { parent: works, pos: [1.0, 0.55, -0.34] });
  const fly = group(works, [1.0, 0.74, -0.34]);
  for (const x of [-1, 1]) mesh(rbox(0.1, 0.085, 0.01, 0.004, 1), workBright, { parent: fly, pos: [x * 0.06, 0, 0] });

  // The comb: a steel back with eighteen tines reaching for the pins.
  const tip = DRUM.z + DRUM.r + 0.024;
  const heel = (i) => 0.52 - (i / (TINES.length - 1)) * 0.17;
  const back = new THREE.Shape();
  back.moveTo(-0.77, heel(0) - 0.012);
  back.lineTo(0.77, heel(TINES.length - 1) - 0.012);
  back.lineTo(0.77, 0.68);
  back.lineTo(-0.77, 0.68);
  back.closePath();
  const comb = extrude(back, 0.07, 0.012, 8, 2).rotateX(Math.PI / 2);
  mesh(comb, workSteel, { parent: works, pos: [0, DRUM.y - 0.03, 0] });
  for (const x of [-0.66, -0.22, 0.22, 0.66]) mesh(screwHead, workBright, { parent: works, pos: [x, DRUM.y + 0.015, 0.6], cast: false });
  block(1.56, 0.2, 0.14, workAged, [0, 0.42, 0.6], works, 0.02);

  const teethGroup = group(works);
  const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), gleaming(new THREE.MeshStandardMaterial({ color: '#dfe2e8', metalness: 1, roughness: 0.22 }), 3), TINES.length);
  teeth.castShadow = false;
  teeth.frustumCulled = false;
  teethGroup.add(teeth);
  const ring = new Float32Array(TINES.length);
  function placeTine(i, lift) {
    const length = heel(i) - tip;
    dummy.position.set(tineX(i), DRUM.y - 0.006 + lift, tip + length / 2);
    dummy.rotation.set(length > 0 ? (lift / length) * 1.2 : 0, 0, 0);
    dummy.scale.set(0.05, 0.022, length);
    dummy.updateMatrix();
    teeth.setMatrixAt(i, dummy.matrix);
    dummy.scale.set(1, 1, 1);
  }
  for (let i = 0; i < TINES.length; i++) placeTine(i, 0);
  hitProxy(new THREE.BoxGeometry(1.56, 0.07, 0.5 - tip), teethGroup, [0, DRUM.y, tip + (0.5 - tip) / 2]);

  // ----------------------------------------------------------------- the key
  const keyMount = group(body, [W / 2 + 0.02, 0.5, 0.12]);
  mesh(cylinder(0.08, 0.08, 0.04, 24).rotateZ(Math.PI / 2), aged, { parent: keyMount });
  const key = group(keyMount);
  mesh(cylinder(0.03, 0.03, 0.22, 16).rotateZ(Math.PI / 2), brass, { parent: key, pos: [0.11, 0, 0] });
  for (const y of [-1, 1]) mesh(torus(0.085, 0.028, 12, 40).rotateY(Math.PI / 2), bright, { parent: key, pos: [0.23, y * 0.095, 0] });
  hitProxy(new THREE.BoxGeometry(0.3, 0.46, 0.34), keyMount, [0.18, 0, 0]);

  // ----------------------------------------------------------------- playing
  const hinge = new Spring(0, 70, 13);
  let open = false;
  let wound = 1;
  let speed = 0;
  let position = 0;
  let scheduled = 0; // next note to hand to the audio clock
  let struck = 0; // next note to pluck on screen
  let flyAngle = 0;
  const keyTurn = new Spring(0, 60, 14);
  let shut = true;

  function setOpen(value) {
    if (value === open) return;
    open = value;
    hinge.target = open ? OPEN : 0;
    if (open) {
      audio.wood(0.35);
      audio.brass(1.6, 0.3);
      shut = false;
    } else audio.creak();
  }

  function wind() {
    wound = Math.min(1, wound + 0.45);
    keyTurn.target -= Math.PI;
    for (let i = 0; i < 6; i++) setTimeout(() => audio.ratchet(0.9), i * 75);
  }

  function pluck(i, velocity = 1) {
    ring[i] = velocity;
    audio.tine(TINES[i], 0, velocity);
  }

  /** Turning the cylinder by hand, forwards or back, in seconds of music. */
  function turnBy(seconds) {
    const next = position + seconds;
    if (seconds > 0) {
      let k = noteAfter(position);
      let count = 0;
      while (timeOf(k) < next && count < 8) {
        const note = noteOf(k);
        pluck(note.tine, note.velocity);
        k++;
        count++;
      }
    } else if (Math.random() < 0.18) audio.ratchet(0.4);
    position = next;
    scheduled = struck = noteAfter(position);
  }

  const goThere = () => {
    if (rig.name !== 'musicbox') {
      rig.goTo('musicbox');
      return true;
    }
    return false;
  };
  const anchor = new THREE.Vector3(MUSICBOX_POSITION.x, 1.35, MUSICBOX_POSITION.z);

  interaction.register({
    object: root,
    station: 'musicbox',
    direct: true,
    label: () => (rig.name !== 'musicbox' ? 'Open the music box' : open ? '' : 'Lift the lid'),
    anchor,
    onClick: () => {
      if (goThere()) setOpen(true);
      else setOpen(!open);
    },
  });
  // Clicking about inside should not shut the lid on your fingers.
  const inner = { station: 'musicbox', stationRoot: root, stationLabel: () => 'Open the music box' };
  interaction.register({ ...inner, object: works, quiet: true, cursor: 'default', onClick: () => audio.tick() });
  interaction.register({
    ...inner,
    object: drum,
    cursor: 'grab',
    label: () => 'Turn it by hand',
    onDrag: (e) => turnBy(e.dy * 0.016 + e.dx * 0.008),
    onClick: () => turnBy(BEAT * 0.5),
  });
  let last = -1;
  const local = new THREE.Vector3();
  const tineAt = (x) => clamp(Math.round(((x + 0.72) / 1.44) * (TINES.length - 1)), 0, TINES.length - 1);
  const combPlane = new THREE.Plane();
  const point = new THREE.Vector3();
  function strum(ray) {
    body.getWorldPosition(point);
    combPlane.set(new THREE.Vector3(0, 1, 0), -(point.y + DRUM.y));
    if (!ray.intersectPlane(combPlane, point)) return;
    const i = tineAt(teethGroup.worldToLocal(local.copy(point)).x);
    if (i !== last) pluck(i, 0.9);
    last = i;
  }
  interaction.register({
    ...inner,
    object: teethGroup,
    cursor: 'pointer',
    label: () => 'Pluck the comb',
    onDragStart: (e, hit) => {
      last = tineAt(teethGroup.worldToLocal(local.copy(hit.point)).x);
      pluck(last, 0.9);
    },
    onDrag: (e) => strum(e.ray()),
    onClick: (hit) => pluck(tineAt(teethGroup.worldToLocal(local.copy(hit.point)).x)),
  });
  interaction.register({
    object: keyMount,
    station: 'musicbox',
    direct: true,
    label: () => 'Wind the spring',
    onClick: () => {
      goThere();
      wind();
    },
  });

  function card() {
    return {
      title: 'The Music Box',
      body: 'A waltz cut into a brass cylinder, one pin to a note. Lift the lid, then turn the cylinder by hand or draw a finger along the comb.',
      facts: [
        ['Comb', `${TINES.length} tines`],
        ['Cylinder', `${NOTES.length} pins`],
        ['Spring', wound > 0.6 ? 'fully wound' : wound > 0.15 ? 'winding down' : 'run down'],
      ],
      buttons: [
        { label: open ? 'Close the lid' : 'Lift the lid', action: () => setOpen(!open) },
        { label: 'Wind it', action: wind },
      ],
    };
  }

  function update(dt) {
    lid.rotation.x = Math.min(0, hinge.step(dt));
    if (!open && !shut && lid.rotation.x > -0.03) {
      shut = true;
      audio.wood(0.7);
    }

    // The fly lets the spring out slowly, and the tune drags as it tires.
    const playing = open && lid.rotation.x < -0.6 && wound > 0;
    speed = damp(speed, playing ? clamp(0.4 + wound * 4, 0, 1) : 0, playing ? 3 : 9, dt);
    if (speed > 0.02) {
      wound = Math.max(0, wound - dt / 95);
      position += dt * speed;
      while (timeOf(scheduled) < position + 0.2 * speed) {
        const note = noteOf(scheduled);
        audio.tine(TINES[note.tine], Math.max(0, (timeOf(scheduled) - position) / speed), note.velocity);
        scheduled++;
      }
      flyAngle += dt * speed * 34;
    }
    while (timeOf(struck) < position) {
      const note = noteOf(struck);
      ring[note.tine] = note.velocity;
      struck++;
    }

    drum.rotation.x = (position / LOOP) * TAU;
    fly.rotation.y = flyAngle;
    pinion.rotation.y = flyAngle * 0.3;
    key.rotation.x = keyTurn.step(dt) + position * 0.35;

    let moved = false;
    for (let i = 0; i < TINES.length; i++) {
      if (ring[i] === 0) continue;
      ring[i] *= Math.exp(-dt * 5);
      if (ring[i] < 0.02) ring[i] = 0;
      placeTine(i, Math.sin((position + performance.now() / 1000) * 90 + i) * ring[i] * 0.016);
      moved = true;
    }
    if (moved) teeth.instanceMatrix.needsUpdate = true;
  }

  for (const o of [drum, teethGroup, fly, key, lid, pinion]) o.traverse((c) => (c.userData.dynamic = true));

  return {
    group: root,
    update,
    card,
    setOpen,
    wind,
    get open() {
      return open;
    },
  };
}
