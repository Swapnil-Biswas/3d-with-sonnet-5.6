import * as THREE from 'three';
import { mesh, group, lathe, torus, projectUV, hitProxy, cylinder } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { SERIF, SMALL_CAPS, SCRIPT, paintParchment } from '../materials/canvas.js';
import { geocentricLongitudes, eclipticToEquatorial, formatDate } from '../core/astro.js';
import { clamp, damp, DEG, TAU } from '../core/util.js';
import { CONSTELLATIONS } from './star-data.js';

export const CHART_POSITION = new THREE.Vector3(2.35, 0, 3.6);

const W = 4.6;
const H = 3.3;
const CW = 2048;
const CH = Math.round((CW * H) / W);
const R = CH / 2 - 64; // radius of the sky disc on the canvas
const CX = CW / 2;
const CY = CH / 2;
const SOUTH = -32; // declination at the rim
const LENS = 0.56;
const ZOOM = 2.3;
const SYMBOLS = { Sun: '☉', Moon: '☽', Mercury: '☿', Venus: '♀', Mars: '♂', Jupiter: '♃', Saturn: '♄', Uranus: '♅', Neptune: '♆' };

/** North pole at the middle, right ascension running clockwise, winter nearest the reader. */
function project(ra, dec) {
  const r = ((90 - dec) / (90 - SOUTH)) * R;
  const a = (ra * 15 + 90) * DEG;
  return [CX + Math.sin(a) * r, CY - Math.cos(a) * r];
}

/** Points along the galactic equator, for the wash of the Milky Way. */
function galactic(l) {
  const dg = 27.13 * DEG;
  const k = (122.93 - l) * DEG;
  const dec = Math.asin(Math.cos(dg) * Math.cos(k)) / DEG;
  const ra = (192.86 + Math.atan2(Math.sin(k), -Math.sin(dg) * Math.cos(k)) / DEG + 720) % 360;
  return [ra / 15, dec];
}

function centreOf(constellation) {
  let x = 0;
  let y = 0;
  for (const [ra, dec] of constellation.stars) {
    const p = project(ra, dec);
    x += p[0];
    y += p[1];
  }
  return [x / constellation.stars.length, y / constellation.stars.length];
}

function skyBodies(date) {
  const lon = geocentricLongitudes(date);
  return Object.entries(SYMBOLS).map(([name, symbol]) => {
    const { ra, dec } = eclipticToEquatorial(lon[name]);
    return { name, symbol, at: project(ra, dec) };
  });
}

function paintChart(date, bodies) {
  const [canvas, ctx] = makeCanvas(CW, CH);
  paintParchment(ctx, CW, CH, { seed: 77, edge: 0.5, base: '#e3d2a9' });
  const ink = '#2a1c12';

  // The vault of the sky in a deeper wash.
  const wash = ctx.createRadialGradient(CX, CY, 0, CX, CY, R);
  wash.addColorStop(0, 'rgba(52,70,104,0.1)');
  wash.addColorStop(1, 'rgba(52,70,104,0.24)');
  ctx.fillStyle = wash;
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, TAU);
  ctx.clip();
  for (let l = 0; l < 360; l += 2.2) {
    const [x, y] = project(...galactic(l));
    const g = ctx.createRadialGradient(x, y, 0, x, y, 62);
    g.addColorStop(0, 'rgba(255,248,224,0.11)');
    g.addColorStop(1, 'rgba(255,248,224,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 62, y - 62, 124, 124);
  }

  // Declination rings and hour spokes.
  ctx.strokeStyle = 'rgba(52,36,20,0.3)';
  ctx.lineWidth = 1.3;
  for (const dec of [60, 30, 0]) {
    ctx.beginPath();
    ctx.arc(CX, CY, ((90 - dec) / (90 - SOUTH)) * R, 0, TAU);
    ctx.stroke();
  }
  for (let h = 0; h < 24; h += 2) {
    ctx.beginPath();
    ctx.moveTo(...project(h, 80));
    ctx.lineTo(...project(h, SOUTH));
    ctx.stroke();
  }

  // The road of the Sun.
  ctx.strokeStyle = 'rgba(138,52,24,0.8)';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  for (let i = 0; i <= 180; i++) {
    const { ra, dec } = eclipticToEquatorial((i / 180) * TAU);
    const p = project(ra, dec);
    if (i === 0) ctx.moveTo(...p);
    else ctx.lineTo(...p);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  for (const c of CONSTELLATIONS) {
    ctx.strokeStyle = 'rgba(42,28,18,0.82)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (const [a, b] of c.lines) {
      ctx.moveTo(...project(c.stars[a][0], c.stars[a][1]));
      ctx.lineTo(...project(c.stars[b][0], c.stars[b][1]));
    }
    ctx.stroke();
    for (const [ra, dec, mag] of c.stars) {
      const [x, y] = project(ra, dec);
      const s = clamp(14 - mag * 2.7, 5, 19);
      ctx.fillStyle = 'rgba(255,250,232,0.9)';
      ctx.beginPath();
      ctx.arc(x, y, s + 2.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.beginPath();
      const points = mag < 1.7 ? 16 : 0;
      if (points) {
        for (let i = 0; i < points; i++) {
          const a = (i / points) * TAU;
          const r = i % 2 ? s * 0.55 : s * 1.3;
          ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
      } else ctx.arc(x, y, s * 0.82, 0, TAU);
      ctx.fill();
    }
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(42,28,18,0.88)';
  for (const c of CONSTELLATIONS) {
    const [x, y] = centreOf(c);
    ctx.font = `italic 40px ${SERIF}`;
    const low = Math.max(...c.stars.map((s) => project(s[0], s[1])[1]));
    ctx.fillText(c.name, x, c.name === 'Ursa Minor' ? y + 62 : Math.min(low + 36, CY + R - 30));
  }

  // Tonight's wanderers, each with its sign.
  for (const body of bodies) {
    const [x, y] = body.at;
    ctx.fillStyle = '#8f2f16';
    ctx.beginPath();
    ctx.arc(x, y, 29, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#f2e3b8';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#fbf0cc';
    ctx.font = `40px "Segoe UI Symbol", ${SERIF}`;
    ctx.fillText(body.symbol, x, y + 2);
  }
  ctx.restore();

  // Rim with the hours.
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(CX, CY, R + 40, 0, TAU);
  ctx.stroke();
  const numerals = ['XXIV', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII', 'XXIII'];
  ctx.fillStyle = ink;
  ctx.font = `24px ${SERIF}`;
  for (let h = 0; h < 24; h++) {
    const a = (h * 15 + 90) * DEG;
    ctx.save();
    ctx.translate(CX + Math.sin(a) * (R + 21), CY - Math.cos(a) * (R + 21));
    ctx.rotate(a);
    ctx.fillText(numerals[h], 0, 0);
    ctx.restore();
  }

  // Lettering in the corners.
  ctx.textBaseline = 'alphabetic';
  ctx.font = `92px ${SCRIPT}`;
  ctx.fillText('Tabula', 188, 160);
  ctx.fillText('Caelestis', 214, 252);
  ctx.font = `30px ${SMALL_CAPS}`;
  ctx.fillText('the northern heavens', 210, 308);
  ctx.textAlign = 'left';
  ctx.font = `32px ${SERIF}`;
  bodies.forEach((body, i) => {
    ctx.fillText(body.symbol, CW - 268, CH - 448 + i * 46);
    ctx.fillText(body.name, CW - 216, CH - 448 + i * 46);
  });
  ctx.textAlign = 'center';
  ctx.font = `italic 30px ${SERIF}`;
  ctx.fillText('Places of the wanderers', 210, CH - 122);
  ctx.fillText(formatDate(date), 210, CH - 80);
  return canvas;
}

export function createChart({ scene, materials, baker, interaction, audio, rig, ui }) {
  const root = group(scene, CHART_POSITION.toArray(), [0, -0.07, 0]);
  root.name = 'chart';
  const date = new Date();
  const bodies = skyBodies(date);
  const map = baker.fromCanvas(paintChart(date, bodies));

  const paperHeight = (x, z) => {
    const u = Math.abs(x) / (W / 2);
    const v = Math.abs(z) / (H / 2);
    const corner = Math.pow(Math.max(0, u - 0.72) / 0.28, 2) * Math.pow(Math.max(0, v - 0.62) / 0.38, 2);
    // Clear of the blotter's brass piping, which runs beneath the near edge.
    return 0.046 + corner * (z > 0 ? 0.17 : 0.03) + Math.sin(x * 2.3) * Math.sin(z * 1.9) * 0.004;
  };
  const sheet = new THREE.PlaneGeometry(W, H, 46, 34);
  sheet.rotateX(-Math.PI / 2);
  const p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, paperHeight(p.getX(i), p.getZ(i)));
  sheet.computeVertexNormals();
  const paper = new THREE.MeshStandardMaterial({ map, roughness: 0.9, side: THREE.DoubleSide });
  paper.userData.bounce = new THREE.Color('#c6b184');
  const chart = mesh(sheet, paper, { parent: root });

  // Brass weights holding the far corners down.
  const weight = lathe(
    [
      [0, 0],
      [0.2, 0],
      [0.215, 0.03],
      [0.19, 0.11],
      [0.08, 0.14],
      [0.06, 0.2],
      [0.1, 0.25],
      [0.085, 0.3],
      [0, 0.31],
    ],
    32,
  );
  projectUV(weight, 1);
  for (const sx of [-1, 1]) mesh(weight, materials.brass, { parent: root, pos: [sx * (W / 2 - 0.26), 0.055, -H / 2 + 0.27] });

  // ------------------------------------------------------------- the glass
  const lens = group(root, [-0.05, 0.115, 0.82]);
  const lensMap = map.clone();
  lensMap.needsUpdate = true;
  const view = mesh(new THREE.CircleGeometry(LENS - 0.02, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: lensMap, roughness: 0.9 }), { parent: lens, pos: [0, 0.005, 0], cast: false });
  view.userData.noHighlight = true;
  const dome = new THREE.SphereGeometry(LENS * 2.2, 48, 12, 0, TAU, 0, Math.asin(1 / 2.2));
  dome.translate(0, -LENS * 2.2 * Math.cos(Math.asin(1 / 2.2)), 0);
  const shine = mesh(dome, materials.glass, { parent: lens, pos: [0, 0.012, 0], cast: false, receive: false });
  shine.userData.noHighlight = true;
  mesh(torus(LENS, 0.052, 16, 96).rotateX(Math.PI / 2), materials.brassPolished, { parent: lens, pos: [0, 0.035, 0] });
  mesh(torus(LENS - 0.06, 0.016, 8, 96).rotateX(Math.PI / 2), materials.brass, { parent: lens, pos: [0, 0.05, 0] });
  const arm = group(lens, [0, 0.035, 0], [0, -0.78, 0]);
  mesh(cylinder(0.05, 0.06, 0.2, 20).rotateZ(Math.PI / 2), materials.brass, { parent: arm, pos: [LENS + 0.12, 0, 0] });
  const grip = lathe(
    [
      [0, 0],
      [0.06, 0],
      [0.085, 0.08],
      [0.07, 0.34],
      [0.092, 0.68],
      [0.085, 0.8],
      [0.05, 0.86],
      [0, 0.87],
    ],
    28,
  );
  grip.rotateZ(-Math.PI / 2);
  projectUV(grip, 1.5);
  mesh(grip, materials.ebony, { parent: arm, pos: [LENS + 0.2, 0, 0] });
  hitProxy(new THREE.CylinderGeometry(LENS + 0.08, LENS + 0.08, 0.2, 24), lens);
  hitProxy(new THREE.BoxGeometry(1.1, 0.22, 0.26), arm, [LENS + 0.6, 0, 0]);

  const target = new THREE.Vector3().copy(lens.position);
  let held = false;
  let lift = 0;

  function focusLens() {
    const rx = (2 * (LENS - 0.02)) / (ZOOM * W);
    const ry = (2 * (LENS - 0.02)) / (ZOOM * H);
    lensMap.repeat.set(rx, ry);
    lensMap.offset.set(lens.position.x / W + 0.5 - rx / 2, -lens.position.z / H + 0.5 - ry / 2);
  }
  focusLens();

  /** What lies under the middle of the glass, in canvas pixels. */
  function under() {
    const x = (target.x / W + 0.5) * CW;
    const y = (target.z / H + 0.5) * CH;
    let constellation = null;
    let best = 150;
    for (const c of CONSTELLATIONS) {
      for (const [ra, dec] of c.stars) {
        const s = project(ra, dec);
        const d = Math.hypot(s[0] - x, s[1] - y);
        if (d < best) {
          best = d;
          constellation = c;
        }
      }
    }
    const near = bodies.filter((b) => Math.hypot(b.at[0] - x, b.at[1] - y) < 130);
    return { constellation, near };
  }

  function card() {
    const { constellation, near } = under();
    const wanderers = near.map((b) => b.name).join(', ');
    if (!constellation) {
      return {
        title: 'The Star Chart',
        body: 'Draw the reading glass across the sky. The dashed red road is the Sun’s, and the red seals are where the wanderers stand tonight.',
        facts: wanderers ? [['Under the glass', wanderers]] : [],
        buttons: [],
      };
    }
    const facts = [['Brightest star', constellation.brightest]];
    if (wanderers) facts.push(['Visiting tonight', wanderers]);
    return { title: constellation.name, body: `${constellation.title[0].toUpperCase()}${constellation.title.slice(1)}. ${constellation.note}`, facts, buttons: [] };
  }

  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.14);
  const point = new THREE.Vector3();
  const grabbed = new THREE.Vector3();
  function pointOn(ray) {
    if (!ray.intersectPlane(plane, point)) return null;
    return root.worldToLocal(point);
  }

  function moveTo(x, z) {
    target.set(clamp(x, -W / 2 + 0.3, W / 2 - 0.3), target.y, clamp(z, -H / 2 + 0.3, H / 2 - 0.3));
  }

  interaction.register({
    object: lens,
    station: 'chart',
    direct: true,
    cursor: 'grab',
    label: () => (rig.name === 'chart' ? '' : 'Take up the reading glass'),
    onDragStart: (e) => {
      if (rig.name !== 'chart') rig.goTo('chart');
      held = true;
      const at = pointOn(e.ray());
      grabbed.copy(at ? target.clone().sub(at) : new THREE.Vector3());
      audio.brass(1.3, 0.35);
    },
    onDrag: (e) => {
      const at = pointOn(e.ray());
      if (at) moveTo(at.x + grabbed.x, at.z + grabbed.z);
    },
    onDragEnd: () => {
      held = false;
      audio.wood(0.3);
    },
    onClick: () => {
      if (rig.name !== 'chart') rig.goTo('chart');
    },
  });

  hitProxy(new THREE.BoxGeometry(W, 0.06, H), root, [0, 0.03, 0]);
  interaction.register({
    object: root,
    station: 'chart',
    direct: true,
    quiet: true,
    label: () => (rig.name === 'chart' ? '' : 'Read the star chart'),
    onClick: (hit) => {
      if (rig.name !== 'chart') {
        rig.goTo('chart');
        return;
      }
      const at = root.worldToLocal(point.copy(hit.point));
      moveTo(at.x, at.z);
    },
    anchor: new THREE.Vector3(CHART_POSITION.x, 0.4, CHART_POSITION.z - 1),
  });

  function update(dt) {
    lift = damp(lift, held ? 1 : 0, 12, dt);
    lens.position.x = damp(lens.position.x, target.x, 16, dt);
    lens.position.z = damp(lens.position.z, target.z, 16, dt);
    lens.position.y = 0.115 + lift * 0.14;
    focusLens();
  }

  return { group: root, chart, update, card, moveTo };
}
