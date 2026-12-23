import * as THREE from 'three';
import { mesh, group, rbox, projectUV, extrude, mergeGeometries } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { paintParchment, SERIF, SMALL_CAPS } from '../materials/canvas.js';
import { mulberry32, TAU } from '../core/util.js';
import { planetPositions } from '../core/astro.js';
import { DESK, FLOOR_Y, WALL_Z, WALL_DEPTH, WINDOW } from './layout.js';

function damaskTextures(baker) {
  const S = 1024;
  const [canvas, ctx] = makeCanvas(S, S);
  const [rough, rtx] = makeCanvas(S, S);
  ctx.fillStyle = '#1b332c';
  ctx.fillRect(0, 0, S, S);
  rtx.fillStyle = '#e6e6e6';
  rtx.fillRect(0, 0, S, S);

  const rand = mulberry32(21);
  for (let i = 0; i < 26000; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(rand() * S, rand() * S, 1.4, 3 + rand() * 6);
  }

  function motif(c, fill) {
    c.fillStyle = fill;
    c.strokeStyle = fill;
    c.lineCap = 'round';
    for (const side of [1, -1]) {
      c.save();
      c.scale(side, 1);
      c.beginPath();
      c.moveTo(0, -150);
      c.bezierCurveTo(26, -112, 18, -84, 4, -66);
      c.bezierCurveTo(52, -92, 86, -64, 80, -30);
      c.bezierCurveTo(72, -52, 44, -52, 34, -30);
      c.bezierCurveTo(56, -28, 62, -8, 50, 6);
      c.bezierCurveTo(48, -10, 26, -16, 12, -2);
      c.bezierCurveTo(30, 24, 24, 56, 0, 70);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(6, 72);
      c.bezierCurveTo(44, 56, 80, 76, 76, 112);
      c.bezierCurveTo(72, 140, 36, 140, 36, 116);
      c.bezierCurveTo(48, 126, 62, 114, 56, 100);
      c.bezierCurveTo(48, 82, 22, 88, 6, 102);
      c.closePath();
      c.fill();
      c.lineWidth = 7;
      c.beginPath();
      c.moveTo(16, 40);
      c.bezierCurveTo(70, 30, 116, 48, 122, -8);
      c.stroke();
      c.beginPath();
      c.ellipse(116, -26, 9, 17, 0.55, 0, TAU);
      c.fill();
      c.beginPath();
      c.ellipse(96, 24, 7, 14, 2.1, 0, TAU);
      c.fill();
      c.restore();
    }
    c.beginPath();
    c.ellipse(0, 100, 10, 22, 0, 0, TAU);
    c.fill();
    c.beginPath();
    c.arc(0, -176, 9, 0, TAU);
    c.fill();
  }

  const spots = [
    [S * 0.25, S * 0.27],
    [S * 0.75, S * 0.27],
    [0, S * 0.77],
    [S * 0.5, S * 0.77],
    [S, S * 0.77],
    [S * 0.25, S * 1.27],
    [S * 0.75, -S * 0.23],
    [S * 0.25, -S * 0.23],
    [S * 0.75, S * 1.27],
  ];
  for (const [x, y] of spots) {
    for (const [c, fill] of [
      [ctx, '#27473c'],
      [rtx, '#9a9a9a'],
    ]) {
      c.save();
      c.translate(x, y);
      c.scale(1.12, 1.12);
      motif(c, fill);
      c.restore();
    }
  }
  return {
    map: baker.fromCanvas(canvas, { wrap: THREE.RepeatWrapping }),
    rough: baker.fromCanvas(rough, { srgb: false, wrap: THREE.RepeatWrapping }),
  };
}

function orreryEngraving(baker) {
  const [canvas, ctx] = makeCanvas(1200, 960);
  paintParchment(ctx, 1200, 960, { seed: 31, edge: 0.55, base: '#e6d4ab' });
  const ink = '#3a2814';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, 1128, 888);
  ctx.lineWidth = 0.8;
  ctx.strokeRect(46, 46, 1108, 868);
  ctx.textAlign = 'center';
  ctx.font = `50px ${SMALL_CAPS}`;
  ctx.fillText('Systema Solare', 600, 108);
  ctx.font = `italic 26px ${SERIF}`;
  ctx.fillText('the wandering stars as they stand tonight', 600, 144);

  const cx = 600;
  const cy = 540;
  const radii = [62, 98, 134, 172, 232, 286, 332, 372];
  const names = ['Mercurius', 'Venus', 'Terra', 'Mars', 'Iuppiter', 'Saturnus', 'Uranus', 'Neptunus'];
  const positions = planetPositions(new Date());
  for (let i = 0; i < radii.length; i++) {
    ctx.lineWidth = i === 2 ? 1.8 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radii[i], 0, TAU);
    ctx.stroke();
    const a = positions[i].lon;
    const x = cx + Math.cos(a) * radii[i];
    const y = cy - Math.sin(a) * radii[i];
    const size = [6, 9, 10, 8, 18, 15, 12, 12][i];
    ctx.fillStyle = '#e6d4ab';
    ctx.beginPath();
    ctx.arc(x, y, size + 3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, TAU);
    ctx.fill();
    if (i === 5) {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, size * 2, size * 0.6, -0.4, 0, TAU);
      ctx.stroke();
    }
    ctx.font = `italic 19px ${SERIF}`;
    ctx.fillText(names[i], x, y + size + 20);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU;
    ctx.lineWidth = i % 2 ? 1 : 2.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28);
    ctx.lineTo(cx + Math.cos(a) * (i % 2 ? 38 : 48), cy + Math.sin(a) * (i % 2 ? 38 : 48));
    ctx.stroke();
  }
  return baker.fromCanvas(canvas);
}

function moonPrint(baker) {
  const [canvas, ctx] = makeCanvas(600, 760);
  paintParchment(ctx, 600, 760, { seed: 77, edge: 0.5 });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#35230f';
  ctx.font = `44px ${SMALL_CAPS}`;
  ctx.fillText('Phases of the Moon', 300, 84);
  const cx = 300;
  const cy = 420;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2;
    const x = cx + Math.cos(a) * 190;
    const y = cy + Math.sin(a) * 230;
    const r = 52;
    ctx.fillStyle = '#2c2014';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    const phase = i / 8;
    const k = Math.cos(phase * TAU);
    ctx.fillStyle = '#f3e7c6';
    ctx.beginPath();
    if (phase > 0) {
      const waxing = phase <= 0.5;
      ctx.arc(x, y, r - 2, -Math.PI / 2, Math.PI / 2, !waxing);
      ctx.ellipse(x, y, Math.abs(k) * (r - 2), r - 2, 0, Math.PI / 2, -Math.PI / 2, waxing ? k > 0 : k < 0);
      ctx.fill();
    }
  }
  return baker.fromCanvas(canvas);
}

function framed(scene, texture, w, h, pos, gold, { depth = 0.35, border = 0.32, rotY = 0 } = {}) {
  const g = group(scene, pos, [0, rotY, 0]);
  const shape = new THREE.Shape();
  const W = w / 2 + border;
  const H = h / 2 + border;
  shape.moveTo(-W, -H);
  shape.lineTo(W, -H);
  shape.lineTo(W, H);
  shape.lineTo(-W, H);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-w / 2, -h / 2);
  hole.lineTo(-w / 2, h / 2);
  hole.lineTo(w / 2, h / 2);
  hole.lineTo(w / 2, -h / 2);
  hole.closePath();
  shape.holes.push(hole);
  const frame = projectUV(extrude(shape, depth, 0.1, 8, 3), 2.2);
  mesh(frame, gold, { parent: g, pos: [0, 0, depth / 2], cast: false });
  const art = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 });
  art.userData.bounce = new THREE.Color('#b8a478');
  mesh(new THREE.PlaneGeometry(w + 0.02, h + 0.02), art, { parent: g, pos: [0, 0, 0.08], cast: false });
  return g;
}

export function createRoom({ scene, materials, baker }) {
  const room = group(scene);
  room.name = 'room';
  const damask = damaskTextures(baker);
  const wallMaterial = new THREE.MeshStandardMaterial({ map: damask.map, roughnessMap: damask.rough, roughness: 0.92, metalness: 0 });
  wallMaterial.userData.bounce = new THREE.Color('#1f3b32');

  // Narrow screens push the camera far back and up, so the walls and floor run
  // well past anything a wide window ever shows.
  const top = 64;
  const depth = 80; // from just behind the back wall toward the visitor
  const middle = -12 + depth / 2;

  // Back wall with an arched opening for the window.
  const shape = new THREE.Shape();
  shape.moveTo(-19, FLOOR_Y);
  shape.lineTo(19, FLOOR_Y);
  shape.lineTo(19, top);
  shape.lineTo(-19, top);
  shape.closePath();
  const hole = new THREE.Path();
  const half = WINDOW.width / 2;
  hole.moveTo(WINDOW.x - half, WINDOW.bottom);
  hole.lineTo(WINDOW.x - half, WINDOW.spring);
  hole.absarc(WINDOW.x, WINDOW.spring, half, Math.PI, 0, true);
  hole.lineTo(WINDOW.x + half, WINDOW.bottom);
  hole.closePath();
  shape.holes.push(hole);
  const wallGeometry = new THREE.ExtrudeGeometry(shape, { depth: WALL_DEPTH, bevelEnabled: false, curveSegments: 48 });
  wallGeometry.translate(0, 0, WALL_Z - WALL_DEPTH);
  projectUV(wallGeometry, 5.4);
  mesh(wallGeometry, wallMaterial, { parent: room, name: 'back-wall' });

  // Side walls, floor and ceiling close the box so reflections look enclosed.
  const side = projectUV(new THREE.BoxGeometry(0.5, top - FLOOR_Y, depth), 5.4);
  mesh(side, wallMaterial, { parent: room, pos: [-19.2, (top + FLOOR_Y) / 2, middle], cast: false });
  mesh(side, wallMaterial, { parent: room, pos: [19.2, (top + FLOOR_Y) / 2, middle], cast: false });

  const floor = new THREE.Group();
  room.add(floor);
  const rand = mulberry32(4);
  const planks = [];
  for (let x = -19; x < 19; x += 1.6) {
    const g = rbox(1.56, 0.3, depth, 0.04, 1);
    projectUV(g, 9, [rand(), rand()]);
    g.translate(x + 0.8, FLOOR_Y - 0.15, middle);
    planks.push(g);
  }
  mesh(mergeGeometries(planks), materials.walnutSatin, { parent: floor, cast: false });
  // Darkness under the boards, so the gaps between them never show the snow outside.
  mesh(new THREE.BoxGeometry(39, 0.1, depth), new THREE.MeshBasicMaterial({ color: '#070403' }), { parent: floor, pos: [0, FLOOR_Y - 0.4, middle], cast: false });

  const ceiling = new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: 1 });
  // One sided, facing down: a camera that rises above it looks straight through.
  mesh(new THREE.PlaneGeometry(39, 36), ceiling, { parent: room, pos: [0, 20, 6], rot: [Math.PI / 2, 0, 0], cast: false });

  // Skirting and picture rail.
  const trim = [];
  for (const [y, h, d] of [
    [FLOOR_Y + 0.5, 1, 0.3],
    [12.6, 0.3, 0.22],
  ]) {
    const g = rbox(38, h, d, 0.08, 2);
    projectUV(g, 8);
    g.translate(0, y, WALL_Z + d / 2);
    trim.push(g);
  }
  mesh(mergeGeometries(trim), materials.walnutSatin, { parent: room, cast: false });

  // Pictures on the wall.
  framed(room, orreryEngraving(baker), 5.6, 4.48, [2.0, 6.3, WALL_Z], materials.gold);
  framed(room, moonPrint(baker), 1.9, 2.4, [-2.65, 5.0, WALL_Z], materials.brassAged, { border: 0.18, depth: 0.22 });

  // A woven rug under the desk, mostly seen in reflections and at the edges.
  const rug = new THREE.MeshStandardMaterial({ color: '#4a1412', roughness: 1 });
  rug.userData.bounce = new THREE.Color('#3a100e');
  mesh(new THREE.PlaneGeometry(28, 18), rug, { parent: room, rot: [-Math.PI / 2, 0, 0], pos: [0, FLOOR_Y + 0.02, 3], cast: false });

  return { group: room, wallMaterial, deskHalfW: DESK.halfW };
}
