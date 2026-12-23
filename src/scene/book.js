import * as THREE from 'three';
import { mesh, group, rbox, projectUV, cylinder, tube, hitProxy } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { SERIF, SMALL_CAPS, SCRIPT, paintParchment, wrapText } from '../materials/canvas.js';
import { planetPositions, moonState, formatDate, DAY_MS } from '../core/astro.js';
import { clamp, ease, TAU } from '../core/util.js';

export const BOOK_POSITION = new THREE.Vector3(-3.45, 0, 3.6);

const PW = 2.0; // page width
const PH = 2.75; // page height, running toward the reader
const CW = 800;
const CH = 1100;
const INK = '#2c1b10';
const FADED = '#6b4a2c';

/** Height of an open page above the desk, `s` units out from the spine. */
const profile = (s) => 0.075 + 0.17 * (1 - Math.exp(-s * 6.5)) - 0.03 * (s / PW);

// -------------------------------------------------------------------- the writing
function moonDrawing(ctx, x, y, r, moon) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.fillStyle = 'rgba(60,40,22,0.82)';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  // Lit part: a half disc on the sunward side joined to the terminator ellipse.
  const side = moon.waxing ? 1 : -1;
  const k = 1 - 2 * moon.illumination;
  ctx.fillStyle = '#f3e8c8';
  ctx.beginPath();
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, side < 0);
  for (let i = 0; i <= 40; i++) {
    const a = Math.PI / 2 - (i / 40) * Math.PI;
    ctx.lineTo(side * k * Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.fill();
  // The grey seas.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();
  ctx.fillStyle = 'rgba(96,74,50,0.3)';
  for (const [sx, sy, sr] of [
    [-0.34, -0.38, 0.27],
    [0.12, -0.46, 0.18],
    [0.34, -0.14, 0.24],
    [0.5, 0.2, 0.16],
    [-0.5, -0.02, 0.22],
    [-0.16, 0.34, 0.2],
    [-0.4, 0.22, 0.13],
    [0.18, 0.04, 0.12],
  ]) {
    ctx.beginPath();
    ctx.ellipse(sx * r, sy * r, sr * r, sr * r * 0.82, sx, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function orreryDrawing(ctx, x, y, date) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(70,46,24,0.75)';
  ctx.lineWidth = 1.6;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
    ctx.lineTo(Math.cos(a) * 25, Math.sin(a) * 25);
    ctx.stroke();
  }
  planetPositions(date).forEach((p, i) => {
    const r = 46 + i * 34;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(Math.cos(p.lon) * r, -Math.sin(p.lon) * r, [5, 7, 8, 6, 15, 13, 10, 10][i], 0, TAU);
    ctx.fill();
  });
  ctx.restore();
}

function staffDrawing(ctx, x, y, w) {
  ctx.save();
  ctx.strokeStyle = 'rgba(50,32,16,0.8)';
  ctx.fillStyle = INK;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(x, y + i * 14);
    ctx.lineTo(x + w, y + i * 14);
    ctx.stroke();
  }
  ctx.font = `64px ${SERIF}`;
  ctx.fillText('3', x + 12, y + 30);
  ctx.fillText('4', x + 12, y + 58);
  const notes = [3, 0, 1, 3, 5, 4, 2, 1, 0, 2, 3];
  notes.forEach((n, i) => {
    const nx = x + 68 + i * ((w - 90) / notes.length);
    const ny = y + 56 - n * 7;
    ctx.beginPath();
    ctx.ellipse(nx, ny, 9, 6.5, -0.4, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(nx + 8, ny - 2);
    ctx.lineTo(nx + 8, ny - 44);
    ctx.stroke();
    if (i % 3 === 2) {
      ctx.beginPath();
      ctx.moveTo(nx + 22, y);
      ctx.lineTo(nx + 22, y + 56);
      ctx.stroke();
    }
  });
  ctx.restore();
}

function starsDrawing(ctx, x, y) {
  // The belt, shoulders and feet of Orion, as they would be jotted down.
  const stars = [
    [-90, -130, 9],
    [80, -110, 6],
    [-26, -4, 5],
    [4, -16, 5],
    [34, -28, 5],
    [-70, 120, 6],
    [96, 104, 9],
    [2, 40, 3],
    [8, 60, 3],
  ];
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(70,46,24,0.55)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  for (const [a, b] of [
    [0, 2],
    [2, 3],
    [3, 4],
    [4, 1],
    [0, 1],
    [2, 5],
    [4, 6],
  ]) {
    ctx.moveTo(stars[a][0], stars[a][1]);
    ctx.lineTo(stars[b][0], stars[b][1]);
  }
  ctx.stroke();
  ctx.fillStyle = INK;
  for (const [sx, sy, r] of stars) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r * 1.25;
      ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
    }
    ctx.fill();
  }
  ctx.restore();
}

function pages(date) {
  const moon = moonState(date);
  const sinceSolstice = (() => {
    const year = date.getMonth() === 11 && date.getDate() >= 21 ? date.getFullYear() : date.getFullYear() - 1;
    return Math.floor((date.getTime() - Date.UTC(year, 11, 21, 20)) / DAY_MS);
  })();

  const head = (ctx, text) => {
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.font = `78px ${SCRIPT}`;
    ctx.fillText(text, CW / 2, 140);
    ctx.strokeStyle = 'rgba(70,46,24,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(CW / 2 - 150, 172);
    ctx.quadraticCurveTo(CW / 2, 190, CW / 2 + 150, 172);
    ctx.stroke();
  };
  const body = (ctx, text, y, size = 36) => {
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.font = `italic ${size}px ${SERIF}`;
    return wrapText(ctx, text, 78, y, CW - 156, size * 1.36);
  };
  const note = (ctx, text, y) => {
    ctx.fillStyle = FADED;
    ctx.textAlign = 'center';
    ctx.font = `34px ${SMALL_CAPS}`;
    ctx.fillText(text, CW / 2, y);
  };

  return [
    (ctx) => {
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.font = `124px ${SCRIPT}`;
      ctx.fillText('Field Notes', CW / 2, 330);
      ctx.font = `38px ${SMALL_CAPS}`;
      ctx.fillText('kept through the longest night', CW / 2, 406);
      moonDrawing(ctx, CW / 2, 640, 120, moon);
      note(ctx, `the moon on ${formatDate(date)}`, 845);
    },
    (ctx) => {
      head(ctx, 'Begin anywhere');
      let y = body(ctx, 'Everything on this desk answers to a touch. Sit down with a thing by clicking it. Drag to walk your eye around it, and scroll to lean in.', 270);
      y = body(ctx, 'The brass arrow takes you back, and so does the Escape key.', y + 30);
      body(ctx, 'To turn this leaf, click the page or take its edge and draw it across.', y + 30);
    },
    (ctx) => {
      head(ctx, 'The Orrery');
      body(ctx, 'Set to the true places of the planets. Wind the crank and the months go by; the counter keeps count. Touch a world to sit beside it.', 260);
      orreryDrawing(ctx, CW / 2, 770, date);
    },
    (ctx) => {
      head(ctx, 'The Globe');
      let y = body(ctx, 'Give it a shove and let it run. Rest a finger anywhere to read the place, or press it to set a pin and learn the hour there.', 270);
      y = body(ctx, 'The shadow across it is real: where it is dark on the globe, it is dark outside this minute.', y + 40);
      body(ctx, 'Tonight the whole of the Arctic has no sunrise at all.', y + 40);
    },
    (ctx) => {
      head(ctx, 'Through the glass');
      let y = body(ctx, 'The telescope by the window is trained on the sky. Look through it, and turn the focus until the stars are points.', 270);
      y = body(ctx, 'The Moon. Jupiter and its four moons. Saturn. The great nebula in Orion. The Seven Sisters.', y + 40);
      body(ctx, 'The moons of Jupiter stand where they truly stand tonight.', y + 40);
    },
    (ctx) => {
      head(ctx, 'The Hunter');
      starsDrawing(ctx, CW / 2, 470);
      body(ctx, 'Find the three stars in a row and you have found him. Red Betelgeuse at one shoulder, blue Rigel at the far foot.', 760);
    },
    (ctx) => {
      head(ctx, 'The star chart');
      body(ctx, 'Draw the reading glass across it. The planets are inked in where they stand this evening, along the road the Sun takes.', 270);
      moonDrawing(ctx, CW / 2, 760, 90, moon);
      note(ctx, moon.name.toLowerCase(), 920);
    },
    (ctx) => {
      head(ctx, 'The music box');
      body(ctx, 'A waltz for a long evening. Lift the lid and watch the pins come round to the comb, each in its turn.', 270);
      staffDrawing(ctx, 78, 650, CW - 156);
    },
    (ctx) => {
      head(ctx, 'Small things');
      let y = body(ctx, 'The candle can be snuffed and lit again. The lamp has a chain. The hourglass runs one minute.', 270);
      y = body(ctx, 'The watch keeps your own time. The drawer holds what drawers hold.', y + 34);
      body(ctx, 'When the room looks just so, take its photograph with the brass button below.', y + 34);
    },
    (ctx) => {
      head(ctx, 'Tonight');
      const days = sinceSolstice <= 0 ? 'This is the night itself.' : `The longest night was ${sinceSolstice === 1 ? 'one day' : `${sinceSolstice} days`} ago.`;
      let y = body(ctx, `${days}`, 290, 40);
      y = body(ctx, 'From here each evening gives a little back.', y + 24, 40);
      body(ctx, 'Sleep well.', y + 90, 40);
      moonDrawing(ctx, CW / 2, 830, 70, moon);
    },
  ];
}

// ------------------------------------------------------------------------ the object
export function createBook({ scene, materials, baker, interaction, audio, rig }) {
  const root = group(scene, BOOK_POSITION.toArray(), [0, 0.14, 0]);
  root.name = 'book';
  const writers = pages(new Date());
  const textures = writers.map((write, i) => {
    const [canvas, ctx] = makeCanvas(CW, CH);
    paintParchment(ctx, CW, CH, { seed: 40 + i, edge: 0.24, base: '#e6d8b4' });
    // A shadow where the paper dips into the binding.
    const spine = i % 2 === 0 ? CW : 0;
    const g = ctx.createLinearGradient(spine, 0, spine + (i % 2 === 0 ? -110 : 110), 0);
    g.addColorStop(0, 'rgba(70,42,16,0.34)');
    g.addColorStop(1, 'rgba(70,42,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CW, CH);
    write(ctx);
    ctx.fillStyle = FADED;
    ctx.textAlign = 'center';
    ctx.font = `30px ${SERIF}`;
    ctx.fillText(String(i + 1), CW / 2, CH - 46);
    return baker.fromCanvas(canvas);
  });
  const spreads = Math.floor(textures.length / 2);

  const paper = (map) => {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.93 });
    m.userData.bounce = new THREE.Color('#cbb98d');
    return m;
  };

  // Boards and spine.
  for (const side of [-1, 1]) {
    const board = projectUV(rbox(PW + 0.14, 0.07, PH + 0.18, 0.03, 2), 3);
    mesh(board, materials.leatherBlue, { parent: root, pos: [side * (PW / 2 + 0.06), 0.035, 0] });
    for (const z of [-1, 1]) {
      mesh(rbox(0.22, 0.08, 0.22, 0.02, 2), materials.brassAged, { parent: root, pos: [side * (PW + 0.04), 0.04, z * (PH / 2)] });
    }
  }
  mesh(cylinder(0.085, 0.085, PH + 0.2, 20).rotateX(Math.PI / 2), materials.leatherBlue, { parent: root, pos: [0, 0.04, 0] });

  // Page edges: fine lines so the block reads as many leaves.
  const [edgeCanvas, ex] = makeCanvas(64, 128);
  ex.fillStyle = '#e2d3aa';
  ex.fillRect(0, 0, 64, 128);
  for (let y = 0; y < 128; y += 4) {
    ex.fillStyle = y % 8 ? 'rgba(110,80,40,0.35)' : 'rgba(110,80,40,0.18)';
    ex.fillRect(0, y, 64, 1.4);
  }
  const edgeMaterial = new THREE.MeshStandardMaterial({ map: baker.fromCanvas(edgeCanvas, { wrap: THREE.RepeatWrapping }), roughness: 0.95, side: THREE.DoubleSide });

  const NS = 28;
  function stack(side) {
    const top = new THREE.BufferGeometry();
    const tp = [];
    const tuv = [];
    const ti = [];
    const edge = new THREE.BufferGeometry();
    const ep = [];
    const euv = [];
    const ei = [];
    for (let i = 0; i <= NS; i++) {
      const s = (i / NS) * PW;
      const u = side > 0 ? s / PW : 1 - s / PW;
      tp.push(side * s, profile(s), -PH / 2, side * s, profile(s), PH / 2);
      tuv.push(u, 1, u, 0);
      if (i < NS) {
        const a = i * 2;
        if (side > 0) ti.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        else ti.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
    }
    const strip = (points) => {
      const start = ep.length / 3;
      points.forEach(([x, y, z], k) => {
        ep.push(x, 0.07, z, x, y, z);
        euv.push(k / 4, 0, k / 4, y * 5);
        if (k < points.length - 1) {
          const a = start + k * 2;
          ei.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
        }
      });
    };
    for (const z of [-PH / 2, PH / 2]) {
      strip(Array.from({ length: NS + 1 }, (_, i) => [side * (i / NS) * PW, profile((i / NS) * PW), z]));
    }
    strip([
      [side * PW, profile(PW), -PH / 2],
      [side * PW, profile(PW), PH / 2],
    ]);
    top.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
    top.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2));
    top.setIndex(ti);
    top.computeVertexNormals();
    edge.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    edge.setAttribute('uv', new THREE.Float32BufferAttribute(euv, 2));
    edge.setIndex(ei);
    edge.computeVertexNormals();
    const material = paper(textures[side < 0 ? 0 : 1]);
    const face = mesh(top, material, { parent: root, cast: false });
    mesh(edge, edgeMaterial, { parent: root });
    return { face, material };
  }
  const leftPage = stack(-1);
  const rightPage = stack(1);

  // The leaf in the air: one surface seen from both sides.
  const NV = 12;
  const positions = new THREE.BufferAttribute(new Float32Array((NS + 1) * (NV + 1) * 3), 3);
  const normals = new THREE.BufferAttribute(new Float32Array((NS + 1) * (NV + 1) * 3), 3);
  const frontUV = [];
  const backUV = [];
  const index = [];
  for (let i = 0; i <= NS; i++) {
    for (let j = 0; j <= NV; j++) {
      frontUV.push(i / NS, 1 - j / NV);
      backUV.push(1 - i / NS, 1 - j / NV);
    }
  }
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + NV + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const leafGeometry = (uv) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', positions);
    g.setAttribute('normal', normals);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
  };
  const frontGeometry = leafGeometry(frontUV);
  const backGeometry = leafGeometry(backUV);
  const frontMaterial = paper(textures[1]);
  const backMaterial = paper(textures[2]);
  backMaterial.side = THREE.BackSide;
  const leafFront = mesh(frontGeometry, frontMaterial, { parent: root });
  const leafBack = mesh(backGeometry, backMaterial, { parent: root });
  for (const m of [leafFront, leafBack]) {
    m.visible = false;
    m.frustumCulled = false;
    m.userData.noHighlight = true;
    m.userData.noPick = true;
    // Two skins in one place would shadow each other, so only one throws and neither receives.
    m.receiveShadow = false;
  }
  leafBack.castShadow = false;

  function shapeLeaf(p) {
    const ds = PW / NS;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      let x = 0;
      let y = 0;
      for (let i = 0; i <= NS; i++) {
        const s = i * ds;
        // The held edge leads and the part by the binding follows.
        const local = clamp(p * 1.42 - 0.42 * (1 - s / PW) + (v - 0.5) * 0.2 * Math.sin(p * Math.PI), 0, 1);
        const a = Math.PI * ease.inOutSine(local);
        if (i > 0) {
          x += Math.cos(a) * ds;
          y += Math.sin(a) * ds;
        }
        positions.setXYZ(i * (NV + 1) + j, x, y + profile(Math.abs(x)) + 0.006, -PH / 2 + v * PH);
      }
    }
    positions.needsUpdate = true;
    frontGeometry.computeVertexNormals();
    frontGeometry.boundingSphere = null;
    backGeometry.boundingSphere = null;
  }

  // Ribbon marker trailing toward the reader.
  const ribbon = materials.velvet;
  mesh(tube([[0, 0.09, -PH / 2], [0.02, 0.1, 0], [0.05, 0.09, PH / 2 - 0.1], [0.16, 0.1, PH / 2 + 0.14], [0.3, 0.02, PH / 2 + 0.5], [0.55, 0.02, PH / 2 + 0.75]], 0.022, 40, 6), ribbon, { parent: root });

  let spread = 0;
  let turn = null; // { leaf, p, target, speed, dragging }

  function show(left, right) {
    leftPage.material.map = textures[left * 2];
    rightPage.material.map = textures[right * 2 + 1];
  }
  show(0, 0);

  function begin(direction) {
    if (turn) return false;
    const leaf = direction > 0 ? spread : spread - 1;
    if (leaf < 0 || leaf >= spreads - 1) return false;
    turn = { leaf, p: direction > 0 ? 0 : 1, target: direction > 0 ? 1 : 0, speed: 0, dragging: false };
    frontMaterial.map = textures[leaf * 2 + 1];
    backMaterial.map = textures[leaf * 2 + 2];
    show(leaf, leaf + 1);
    leafFront.visible = leafBack.visible = true;
    shapeLeaf(turn.p);
    audio.page();
    return true;
  }

  function land() {
    spread = turn.target === 1 ? turn.leaf + 1 : turn.leaf;
    turn = null;
    leafFront.visible = leafBack.visible = false;
    show(spread, spread);
    audio.wood(0.18);
  }

  const local = new THREE.Vector3();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3);
  const world = new THREE.Vector3();
  function localX(ray) {
    if (!ray.intersectPlane(plane, world)) return 0;
    return root.worldToLocal(local.copy(world)).x;
  }

  let grabbed = null;
  hitProxy(new THREE.BoxGeometry(PW * 2 + 0.2, 0.3, PH + 0.2), root, [0, 0.14, 0]);
  interaction.register({
    object: root,
    station: 'book',
    direct: true,
    cursor: 'grab',
    label: () => (rig.name === 'book' ? '' : 'Read the field notes'),
    onClick: (hit) => {
      if (rig.name !== 'book') {
        rig.goTo('book');
        return;
      }
      const forward = root.worldToLocal(local.copy(hit.point)).x > 0;
      if (!begin(forward ? 1 : -1)) audio.tick();
    },
    onDragStart: (e, hit) => {
      if (rig.name !== 'book') rig.goTo('book');
      const from = root.worldToLocal(local.copy(hit.point)).x;
      const direction = from > 0 ? 1 : -1;
      if (begin(direction)) {
        turn.dragging = true;
        grabbed = { direction, from };
      }
    },
    onDrag: (e) => {
      if (!grabbed || !turn) return;
      const moved = (grabbed.from - localX(e.ray())) * grabbed.direction;
      const amount = clamp(moved / (PW * 1.7), 0, 1);
      turn.p = grabbed.direction > 0 ? amount : 1 - amount;
      shapeLeaf(turn.p);
    },
    onDragEnd: () => {
      if (!grabbed || !turn) return;
      const forward = grabbed.direction > 0;
      const gone = forward ? turn.p : 1 - turn.p;
      turn.target = gone > 0.25 ? (forward ? 1 : 0) : forward ? 0 : 1;
      turn.dragging = false;
      grabbed = null;
    },
    anchor: new THREE.Vector3(BOOK_POSITION.x, 0.55, BOOK_POSITION.z - 0.6),
  });

  function update(dt) {
    if (!turn || turn.dragging) return;
    const direction = Math.sign(turn.target - turn.p) || 1;
    turn.p = clamp(turn.p + direction * dt * 1.35, 0, 1);
    shapeLeaf(turn.p);
    if (turn.p === turn.target) land();
  }

  return {
    group: root,
    update,
    next: () => begin(1),
    previous: () => begin(-1),
    get spread() {
      return spread;
    },
  };
}
