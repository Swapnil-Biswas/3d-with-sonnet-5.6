import * as THREE from 'three';
import { mesh, group, rbox, projectUV, lathe, torus, hitProxy, cylinder } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { mulberry32, Spring, clamp, TAU } from '../core/util.js';
import { DESK, FLOOR_Y } from './layout.js';

const BLOTTER = { w: 14.6, d: 8.2, x: 0, z: 0.9 };

function blotterTextures(baker) {
  const W = 2048;
  const H = Math.round((W * BLOTTER.d) / BLOTTER.w);
  const [color, ctx] = makeCanvas(W, H);
  const [orm, mtx] = makeCanvas(W, H);
  const rand = mulberry32(8);

  ctx.fillStyle = '#285a42';
  ctx.fillRect(0, 0, W, H);
  // Green = roughness, blue = metalness.
  mtx.fillStyle = 'rgb(0,168,0)';
  mtx.fillRect(0, 0, W, H);

  for (let i = 0; i < 1400; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 10 + rand() * 120;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() < 0.55 ? '0,8,4' : '120,160,120';
    g.addColorStop(0, `rgba(${tone},${0.05 + rand() * 0.07})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    const rg = mtx.createRadialGradient(x, y, 0, x, y, r);
    const v = rand() < 0.5 ? '0,120,0' : '0,215,0';
    rg.addColorStop(0, `rgba(${v},0.35)`);
    rg.addColorStop(1, `rgba(${v},0)`);
    mtx.fillStyle = rg;
    mtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Gold tooling, pressed around the edge.
  const tool = (draw) => {
    for (const [c, stroke] of [
      [ctx, '#b8934a'],
      [mtx, 'rgb(0,96,235)'],
    ]) {
      c.strokeStyle = stroke;
      c.fillStyle = stroke;
      draw(c);
    }
  };
  tool((c) => {
    c.lineWidth = 7;
    c.strokeRect(54, 54, W - 108, H - 108);
    c.lineWidth = 2.5;
    c.strokeRect(72, 72, W - 144, H - 144);
    c.strokeRect(118, 118, W - 236, H - 236);
    for (let x = 140; x < W - 130; x += 34) {
      for (const y of [95, H - 95]) {
        c.beginPath();
        c.moveTo(x, y - 9);
        c.lineTo(x + 8, y);
        c.lineTo(x, y + 9);
        c.lineTo(x - 8, y);
        c.closePath();
        c.fill();
      }
    }
    for (let y = 140; y < H - 130; y += 34) {
      for (const x of [95, W - 95]) {
        c.beginPath();
        c.arc(x, y, 6, 0, TAU);
        c.fill();
      }
    }
    for (const [cx, cy, sx, sy] of [
      [150, 150, 1, 1],
      [W - 150, 150, -1, 1],
      [150, H - 150, 1, -1],
      [W - 150, H - 150, -1, -1],
    ]) {
      c.save();
      c.translate(cx, cy);
      c.scale(sx, sy);
      c.lineWidth = 4;
      for (let i = 0; i < 5; i++) {
        const a = (i / 4) * (Math.PI / 2);
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(Math.cos(a) * 40 + 10, Math.sin(a) * 40 + 10, Math.cos(a) * 92, Math.sin(a) * 92);
        c.stroke();
        c.beginPath();
        c.arc(Math.cos(a) * 100, Math.sin(a) * 100, 7, 0, TAU);
        c.fill();
      }
      c.restore();
    }
  });

  return { map: baker.fromCanvas(color), orm: baker.fromCanvas(orm, { srgb: false }) };
}

export function createDesk({ scene, materials, baker, interaction, audio, rig }) {
  const desk = group(scene);
  desk.name = 'desk';
  const wood = materials.walnut;

  // The top and its stepped edge moulding.
  const top = projectUV(rbox(DESK.halfW * 2, DESK.thickness, DESK.halfD * 2, 0.14, 4), 9);
  mesh(top, wood, { parent: desk, pos: [0, -DESK.thickness / 2, 0] });
  const bead = projectUV(rbox(DESK.halfW * 2 - 0.35, 0.2, DESK.halfD * 2 - 0.35, 0.09, 3), 7);
  mesh(bead, materials.ebony, { parent: desk, pos: [0, -DESK.thickness - 0.08, 0] });

  // Green leather writing surface with gold tooling.
  const tex = blotterTextures(baker);
  const leather = new THREE.MeshPhysicalMaterial({
    map: tex.map,
    roughnessMap: tex.orm,
    metalnessMap: tex.orm,
    roughness: 1,
    metalness: 1,
    normalMap: materials.leatherGrain(5, 2.8),
    normalScale: new THREE.Vector2(0.45, 0.45),
  });
  leather.userData.bounce = new THREE.Color('#285a42');
  const inlay = new THREE.PlaneGeometry(BLOTTER.w, BLOTTER.d);
  inlay.rotateX(-Math.PI / 2);
  mesh(inlay, leather, { parent: desk, pos: [BLOTTER.x, 0.008, BLOTTER.z], cast: false, name: 'blotter' });
  const piping = [
    [BLOTTER.w + 0.16, 0.08, BLOTTER.x, BLOTTER.z - BLOTTER.d / 2],
    [BLOTTER.w + 0.16, 0.08, BLOTTER.x, BLOTTER.z + BLOTTER.d / 2],
    [0.08, BLOTTER.d, BLOTTER.x - BLOTTER.w / 2, BLOTTER.z],
    [0.08, BLOTTER.d, BLOTTER.x + BLOTTER.w / 2, BLOTTER.z],
  ];
  for (const [w, d, x, z] of piping) mesh(rbox(w, 0.05, d, 0.02, 2), materials.brassAged, { parent: desk, pos: [x, 0.012, z], cast: false });

  // Apron, built in segments so the drawer has somewhere to live.
  const apronTop = -DESK.thickness - 0.18;
  const apronH = 1.75;
  const apronY = apronTop - apronH / 2;
  const front = DESK.halfD - 0.45;
  const DRAWER = { x: 5.6, w: 5.2, h: 1.35 };
  const segment = (w, x, y, h, z, d = 0.3, mat = wood) => mesh(projectUV(rbox(w, h, d, 0.05, 2), 7), mat, { parent: desk, pos: [x, y, z] });
  const left = -DESK.halfW + 0.5;
  const right = DESK.halfW - 0.5;
  const dl = DRAWER.x - DRAWER.w / 2;
  const dr = DRAWER.x + DRAWER.w / 2;
  segment(dl - left, (left + dl) / 2, apronY, apronH, front);
  segment(right - dr, (dr + right) / 2, apronY, apronH, front);
  segment(DRAWER.w, DRAWER.x, apronTop - 0.1, 0.2, front);
  segment(DRAWER.w, DRAWER.x, apronTop - apronH + 0.1, 0.2, front);
  segment(right - left, 0, apronY, apronH, -front);
  for (const sx of [left, right]) segment(0.3, sx, apronY, apronH, 0, front * 2);

  // Two false drawer fronts and their knobs.
  const knob = () => lathe([[0, 0], [0.16, 0], [0.14, 0.06], [0.07, 0.1], [0.13, 0.2], [0.14, 0.26], [0, 0.31]], 24);
  for (const x of [-5.6, 0]) {
    const w = x === 0 ? 4.6 : DRAWER.w;
    mesh(projectUV(rbox(w, DRAWER.h, 0.16, 0.07, 3), 6), materials.mahogany, { parent: desk, pos: [x, apronY, front + 0.18] });
    for (const k of [-1.2, 1.2]) mesh(knob().rotateX(Math.PI / 2), materials.brass, { parent: desk, pos: [x + k, apronY, front + 0.24] });
  }

  // Turned legs.
  const legHeight = -FLOOR_Y - DESK.thickness;
  const profile = [
    [0, 0],
    [0.34, 0],
    [0.42, 0.25],
    [0.3, 0.55],
    [0.24, 0.8],
    [0.3, 1.1],
    [0.62, 2.0],
    [0.5, 3.4],
    [0.3, 4.6],
    [0.44, 4.85],
    [0.44, 5.05],
    [0.5, 5.2],
    [0.5, legHeight - 0.05],
    [0, legHeight],
  ];
  const leg = projectUV(lathe(profile, 40), 3);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      mesh(leg, wood, { parent: desk, pos: [sx * (DESK.halfW - 0.75), FLOOR_Y, sz * (DESK.halfD - 0.7)] });
    }
  }

  // ------------------------------------------------------------- drawer
  const drawer = group(desk, [DRAWER.x, apronY, front]);
  drawer.name = 'drawer';
  const innerW = DRAWER.w - 0.2;
  const depth = 4.2;
  mesh(projectUV(rbox(DRAWER.w - 0.06, DRAWER.h - 0.06, 0.26, 0.08, 3), 6), materials.mahogany, { parent: drawer, pos: [0, 0, 0.14] });
  mesh(projectUV(rbox(innerW, 0.14, depth, 0.03, 2), 6), materials.oak, { parent: drawer, pos: [0, -DRAWER.h / 2 + 0.2, -depth / 2] });
  for (const s of [-1, 1]) {
    mesh(projectUV(rbox(0.14, 0.85, depth, 0.03, 2), 6), materials.oak, { parent: drawer, pos: [s * (innerW / 2 - 0.07), -0.1, -depth / 2] });
  }
  mesh(projectUV(rbox(innerW, 0.85, 0.14, 0.03, 2), 6), materials.oak, { parent: drawer, pos: [0, -0.1, -depth + 0.07] });
  const lining = new THREE.PlaneGeometry(innerW - 0.28, depth - 0.2);
  lining.rotateX(-Math.PI / 2);
  mesh(lining, materials.velvet, { parent: drawer, pos: [0, -DRAWER.h / 2 + 0.28, -depth / 2], cast: false });

  const pull = group(drawer, [0, 0.02, 0.3]);
  for (const s of [-0.55, 0.55]) {
    mesh(cylinder(0.13, 0.15, 0.07, 24).rotateX(Math.PI / 2), materials.brass, { parent: pull, pos: [s, 0, 0] });
    mesh(cylinder(0.045, 0.045, 0.2, 12).rotateX(Math.PI / 2), materials.brass, { parent: pull, pos: [s, 0, 0.1] });
  }
  mesh(torus(0.55, 0.06, 12, 48, Math.PI), materials.brassPolished, { parent: pull, pos: [0, 0, 0.19], rot: [0.25, 0, Math.PI] });
  mesh(rbox(0.3, 0.5, 0.03, 0.01, 1), materials.brassAged, { parent: drawer, pos: [1.6, 0.05, 0.28], cast: false });
  hitProxy(new THREE.BoxGeometry(DRAWER.w, DRAWER.h, 0.5), drawer, [0, 0, 0.3]);

  // Things kept in the drawer: letters and a key.
  const letterPaper = materials.paper;
  const seal = new THREE.MeshStandardMaterial({ color: '#8d1418', roughness: 0.35 });
  const floorY = -DRAWER.h / 2 + 0.3;
  const rand = mulberry32(3);
  for (let i = 0; i < 4; i++) {
    const letter = group(drawer, [-1.45 + rand() * 0.2, floorY + i * 0.045 + 0.02, -1.3 + rand() * 0.2], [0, (rand() - 0.5) * 0.35, 0]);
    mesh(rbox(1.5, 0.04, 1.0, 0.012, 1), letterPaper, { parent: letter });
    if (i === 3) {
      mesh(lathe([[0, 0], [0.17, 0], [0.19, 0.02], [0.15, 0.06], [0.07, 0.055], [0, 0.065]], 20), seal, { parent: letter, pos: [0, 0.02, 0.05] });
    }
  }
  const key = group(drawer, [-1.3, floorY + 0.05, -3.1], [0, 0.6, 0]);
  mesh(torus(0.22, 0.05, 10, 32), materials.brassAged, { parent: key, rot: [Math.PI / 2, 0, 0] });
  mesh(cylinder(0.045, 0.045, 0.9, 12).rotateZ(Math.PI / 2), materials.brassAged, { parent: key, pos: [0.67, 0, 0] });
  mesh(rbox(0.1, 0.07, 0.22, 0.02, 1), materials.brassAged, { parent: key, pos: [1.03, 0, 0.11] });
  mesh(rbox(0.07, 0.07, 0.16, 0.02, 1), materials.brassAged, { parent: key, pos: [0.86, 0, 0.09] });

  const slide = new Spring(0, 34, 10.5);
  let open = false;
  const listeners = [];
  function setOpen(v) {
    if (v === open) return;
    open = v;
    slide.target = open ? 3.6 : 0;
    audio.drawer();
    for (const fn of listeners) fn(open);
  }

  interaction.register({
    object: drawer,
    station: 'drawer',
    direct: true,
    label: () => (open ? 'Close the drawer' : 'Open the drawer'),
    onClick: () => {
      if (rig.name !== 'drawer') {
        rig.goTo('drawer');
        setOpen(true);
      } else setOpen(!open);
    },
    anchor: new THREE.Vector3(DRAWER.x, apronY + 0.9, front + 0.6),
  });

  return {
    group: desk,
    drawer,
    drawerFloor: floorY,
    setDrawer: setOpen,
    toggleDrawer: () => setOpen(!open),
    onDrawer: (fn) => listeners.push(fn),
    get drawerOpen() {
      return open;
    },
    get drawerAmount() {
      return clamp(slide.value / 3.6, 0, 1.2);
    },
    drawerPosition: DRAWER,
    update(dt) {
      drawer.position.z = front + slide.step(dt);
    },
  };
}
