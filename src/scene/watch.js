import * as THREE from 'three';
import { mesh, group, lathe, torus, cylinder, gear, extrude, hitProxy, projectUV } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { SERIF, SMALL_CAPS, SCRIPT } from '../materials/canvas.js';
import { moonState } from '../core/astro.js';
import { angleDelta, mulberry32, Spring, TAU } from '../core/util.js';

export const WATCH_POSITION = new THREE.Vector3(-8.35, 0, 3.75);

const R = 0.74; // case
const DIAL = 0.63;
const OPEN = 1.98;
const PX = 1024;
const SUB = 232; // the little seconds dial, in canvas pixels below the centre

function dialTexture(baker, date) {
  const [canvas, ctx] = makeCanvas(PX, PX);
  const c = PX / 2;
  const enamel = ctx.createRadialGradient(c - 90, c - 120, 30, c, c, c);
  enamel.addColorStop(0, '#fbf6e6');
  enamel.addColorStop(1, '#e3d8ba');
  ctx.fillStyle = enamel;
  ctx.fillRect(0, 0, PX, PX);
  ctx.strokeStyle = '#1d1712';
  ctx.fillStyle = '#1d1712';
  for (const r of [486, 452]) {
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, TAU);
    ctx.stroke();
  }
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    ctx.lineWidth = i % 5 ? 3 : 9;
    ctx.beginPath();
    ctx.moveTo(c + Math.sin(a) * 452, c - Math.cos(a) * 452);
    ctx.lineTo(c + Math.sin(a) * 486, c - Math.cos(a) * 486);
    ctx.stroke();
  }
  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `94px ${SERIF}`;
  numerals.forEach((n, i) => {
    if (i === 6) return;
    const a = (i / 12) * TAU;
    ctx.save();
    ctx.translate(c + Math.sin(a) * 378, c - Math.cos(a) * 378);
    ctx.rotate(i > 3 && i < 9 ? a + Math.PI : a);
    ctx.fillText(n, 0, 0);
    ctx.restore();
  });
  // Seconds.
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c, c + SUB, 108, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    ctx.lineWidth = i % 5 ? 1.5 : 4;
    ctx.beginPath();
    ctx.moveTo(c + Math.sin(a) * 92, c + SUB - Math.cos(a) * 92);
    ctx.lineTo(c + Math.sin(a) * 108, c + SUB - Math.cos(a) * 108);
    ctx.stroke();
  }
  ctx.font = `26px ${SERIF}`;
  for (const [n, a] of [['60', 0], ['15', TAU / 4], ['30', TAU / 2], ['45', (TAU * 3) / 4]]) ctx.fillText(n, c + Math.sin(a) * 70, c + SUB - Math.cos(a) * 70);

  // The moon in her window.
  const moon = moonState(date);
  const my = c - 178;
  ctx.fillStyle = '#14224a';
  ctx.beginPath();
  ctx.arc(c, my, 84, 0, TAU);
  ctx.fill();
  const rand = mulberry32(9);
  ctx.fillStyle = '#e8cf8a';
  for (let i = 0; i < 26; i++) {
    const a = rand() * TAU;
    const r = 56 + rand() * 22;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * r, my + Math.sin(a) * r, 1.4 + rand() * 2.4, 0, TAU);
    ctx.fill();
  }
  const radius = 58;
  ctx.fillStyle = '#31406a';
  ctx.beginPath();
  ctx.arc(c, my, radius, 0, TAU);
  ctx.fill();
  const side = moon.waxing ? 1 : -1;
  const k = 1 - 2 * moon.illumination;
  // A moon of burnished gold, so that it reads against the white enamel.
  ctx.fillStyle = '#d9a23a';
  ctx.beginPath();
  ctx.arc(c, my, radius, -Math.PI / 2, Math.PI / 2, side < 0);
  for (let i = 0; i <= 30; i++) {
    const a = Math.PI / 2 - (i / 30) * Math.PI;
    ctx.lineTo(c + side * k * Math.cos(a) * radius, my + Math.sin(a) * radius);
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(122,72,12,0.5)';
  for (const [x, y, s] of [[-20, -22, 15], [8, -26, 10], [20, -6, 14], [-28, 4, 12], [-8, 20, 11], [24, 24, 8]]) {
    ctx.beginPath();
    ctx.arc(c + x, my + y, s, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = '#a98a4a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c, my, 84, 0, TAU);
  ctx.stroke();

  ctx.fillStyle = '#1d1712';
  ctx.font = `64px ${SCRIPT}`;
  ctx.fillText('Aldous & Penn', c, c + 62);
  ctx.font = `30px ${SMALL_CAPS}`;
  ctx.fillText('greenwich', c, c + 108);
  return baker.fromCanvas(canvas);
}

/** Engine turned brass: rays and rings cut into the cover. */
function coverTextures(baker, inside) {
  const [color, ctx] = makeCanvas(PX, PX);
  const [rough, rtx] = makeCanvas(PX, PX);
  const c = PX / 2;
  ctx.fillStyle = '#d9b266';
  ctx.fillRect(0, 0, PX, PX);
  rtx.fillStyle = 'rgb(0,62,0)';
  rtx.fillRect(0, 0, PX, PX);
  const cut = (draw, width) => {
    for (const [t, style] of [
      [ctx, inside ? 'rgba(48,28,6,0.96)' : 'rgba(84,56,20,0.75)'],
      [rtx, inside ? 'rgb(0,225,0)' : 'rgb(0,150,0)'],
    ]) {
      t.strokeStyle = style;
      t.fillStyle = style;
      t.lineWidth = width;
      draw(t);
    }
  };
  if (!inside) {
    cut((t) => {
      for (let i = 0; i < 90; i++) {
        const a = (i / 90) * TAU;
        t.beginPath();
        for (let r = 150; r <= 420; r += 10) {
          const b = a + Math.sin(r * 0.06) * 0.035;
          t.lineTo(c + Math.cos(b) * r, c + Math.sin(b) * r);
        }
        t.stroke();
      }
    }, 3);
    cut((t) => {
      for (const r of [146, 424, 452, 488]) {
        t.beginPath();
        t.arc(c, c, r, 0, TAU);
        t.stroke();
      }
      t.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const r = i % 2 ? 44 : i % 4 ? 86 : 130;
        t.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      }
      t.closePath();
      t.stroke();
    }, 6);
  } else {
    cut((t) => {
      for (const r of [430, 452, 488]) {
        t.beginPath();
        t.arc(c, c, r, 0, TAU);
        t.stroke();
      }
      t.textAlign = 'center';
      t.textBaseline = 'middle';
      t.font = `108px ${SCRIPT}`;
      t.lineWidth = 2.5;
      for (const [line, y] of [
        ['For the long nights,', -104],
        ['and whoever', 24],
        ['sits up through them', 146],
      ]) {
        t.fillText(line, c, c + y, 800);
        t.strokeText(line, c, c + y, 800);
      }
      t.font = `48px ${SMALL_CAPS}`;
      t.fillText('midwinter', c, c + 280);
    }, 2);
  }
  return { map: baker.fromCanvas(color), rough: baker.fromCanvas(rough, { srgb: false }) };
}

/** A hand lying flat and pointing away from the visitor, toward twelve. */
function handGeometry(points, thickness = 0.008) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return extrude(shape, thickness, 0.0015, 16, 1).rotateX(-Math.PI / 2);
}

function chainPath() {
  return new THREE.CatmullRomCurve3(
    [
      [0, 0.05, -1.1],
      [-0.12, 0.035, -1.38],
      [-0.55, 0.035, -1.45],
      [-1.0, 0.035, -1.15],
      [-1.2, 0.035, -0.62],
      [-1.02, 0.035, -0.2],
      [-1.22, 0.035, 0.3],
      [-1.62, 0.035, 0.55],
      [-1.66, 0.035, 1.02],
      [-1.3, 0.035, 1.22],
    ].map((p) => new THREE.Vector3(...p)),
    false,
    'centripetal',
  );
}

export function createWatch({ scene, materials, baker, interaction, audio, rig }) {
  const root = group(scene, WATCH_POSITION.toArray(), [0, 0.22, 0]);
  root.name = 'watch';
  const gold = materials.brassPolished;
  const warm = materials.brass;

  // ---------------------------------------------------------------- the case
  const body = lathe(
    [
      [0, 0],
      [0.6, 0],
      [0.7, 0.025],
      [R, 0.085],
      [R - 0.005, 0.14],
      [0.7, 0.185],
      [DIAL + 0.035, 0.2],
      [DIAL, 0.17],
      [0, 0.17],
    ],
    96,
  );
  mesh(projectUV(body, 1.6), gold, { parent: root });
  mesh(torus(DIAL + 0.03, 0.022, 12, 96).rotateX(Math.PI / 2), warm, { parent: root, pos: [0, 0.2, 0] });
  const dial = new THREE.MeshStandardMaterial({ map: dialTexture(baker, new Date()), roughness: 0.3 });
  mesh(new THREE.CircleGeometry(DIAL, 96).rotateX(-Math.PI / 2), dial, { parent: root, pos: [0, 0.172, 0], cast: false });

  const steel = new THREE.MeshStandardMaterial({ color: '#1c2f73', metalness: 1, roughness: 0.24 });
  const hourHand = mesh(
    handGeometry([
      [-0.016, -0.07],
      [0.016, -0.07],
      [0.012, 0.2],
      [0.045, 0.25],
      [0.028, 0.3],
      [0, 0.35],
      [-0.028, 0.3],
      [-0.045, 0.25],
      [-0.012, 0.2],
    ]),
    steel,
    { parent: root, pos: [0, 0.182, 0], cast: false },
  );
  const minuteHand = mesh(
    handGeometry([
      [-0.012, -0.1],
      [0.012, -0.1],
      [0.009, 0.3],
      [0.026, 0.38],
      [0.004, 0.53],
      [-0.004, 0.53],
      [-0.026, 0.38],
      [-0.009, 0.3],
    ]),
    steel,
    { parent: root, pos: [0, 0.192, 0], cast: false },
  );
  const secondHand = mesh(
    handGeometry([
      [-0.006, -0.05],
      [0.006, -0.05],
      [0.0025, 0.12],
      [-0.0025, 0.12],
    ], 0.005),
    steel,
    { parent: root, pos: [0, 0.18, (SUB / (PX / 2)) * DIAL], cast: false },
  );
  mesh(cylinder(0.035, 0.035, 0.03, 24), gold, { parent: root, pos: [0, 0.2, 0], cast: false });
  mesh(cylinder(0.012, 0.012, 0.02, 12), gold, { parent: root, pos: [0, 0.182, (SUB / (PX / 2)) * DIAL], cast: false });

  const rim = DIAL + 0.015;
  const curve = 1.5;
  const dome = new THREE.SphereGeometry(curve, 64, 12, 0, TAU, 0, Math.asin(rim / curve));
  dome.translate(0, -curve * Math.cos(Math.asin(rim / curve)), 0);
  const crystal = mesh(dome, materials.glass, { parent: root, pos: [0, 0.212, 0], cast: false, receive: false });
  crystal.userData.noHighlight = true;
  crystal.scale.y = 0.6;

  // Crown, stem and bow at twelve o'clock.
  const crown = group(root, [0, 0.095, -R - 0.085]);
  const knurl = gear({ teeth: 26, radius: 0.095, depth: 0.014, thickness: 0.11, hole: 0.001, spokes: 0 }).rotateX(Math.PI / 2);
  mesh(knurl, warm, { parent: crown });
  mesh(cylinder(0.04, 0.045, 0.1, 20).rotateX(Math.PI / 2), gold, { parent: root, pos: [0, 0.095, -R - 0.01] });
  mesh(torus(0.155, 0.028, 12, 48).rotateX(Math.PI / 2), gold, { parent: root, pos: [0, 0.095, -R - 0.27] });
  hitProxy(new THREE.BoxGeometry(0.42, 0.22, 0.46), root, [0, 0.11, -R - 0.2]).userData.isCrown = true;

  // --------------------------------------------------------------- the chain
  const path = chainPath();
  const length = path.getLength();
  const spacing = 0.088;
  const count = Math.floor(length / spacing);
  const links = new THREE.InstancedMesh(torus(0.05, 0.015, 8, 24), warm, count);
  const basis = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const stretched = new THREE.Vector3();
  const at = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    path.getPointAt(t, at);
    path.getTangentAt(t, tangent);
    side.crossVectors(tangent, up).normalize();
    stretched.copy(tangent).multiplyScalar(1.45);
    // Links turn a quarter from one to the next, as a chain must.
    if (i % 2) basis.makeBasis(stretched, up, side);
    else basis.makeBasis(stretched, side, up);
    basis.setPosition(at.x, i % 2 ? at.y + 0.022 : at.y, at.z);
    links.setMatrixAt(i, basis);
  }
  links.castShadow = true;
  links.receiveShadow = true;
  root.add(links);
  const end = path.getPointAt(1);
  const bar = mesh(cylinder(0.04, 0.04, 0.52, 16).rotateZ(Math.PI / 2), gold, { parent: root, pos: [end.x + 0.1, 0.045, end.z + 0.02], rot: [0, -0.5, 0] });
  for (const x of [-0.26, 0.26]) mesh(new THREE.SphereGeometry(0.052, 20, 14), gold, { parent: bar, pos: [x, 0, 0] });

  // --------------------------------------------------------------- the cover
  const hinge = group(root, [-R + 0.02, 0.212, 0]);
  const cover = group(hinge, [R - 0.02, 0, 0]);
  const shell = lathe(
    [
      [0, 0.155],
      [0.34, 0.14],
      [0.6, 0.085],
      [R - 0.02, 0.012],
      [R - 0.03, 0],
    ],
    96,
  );
  const planar = (g, flip) => {
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * R) + 0.5, (flip ? p.getZ(i) : -p.getZ(i)) / (2 * R) + 0.5);
    return g;
  };
  const outer = coverTextures(baker, false);
  const inner = coverTextures(baker, true);
  const engraved = (tex, gleam = 2.2) => {
    const material = new THREE.MeshStandardMaterial({ map: tex.map, roughnessMap: tex.rough, roughness: 1, metalness: 0.82, side: THREE.DoubleSide });
    material.userData.gleam = gleam;
    return material;
  };
  mesh(planar(shell, false), engraved(outer), { parent: cover });
  const lining = new THREE.CircleGeometry(R - 0.035, 96).rotateX(Math.PI / 2);
  mesh(planar(lining, true), engraved(inner, 1.2), { parent: cover, pos: [0, 0.004, 0], cast: false });
  mesh(torus(R - 0.028, 0.016, 8, 96).rotateX(Math.PI / 2), gold, { parent: cover });
  mesh(cylinder(0.035, 0.035, 0.3, 16).rotateX(Math.PI / 2), warm, { parent: root, pos: [-R + 0.01, 0.2, 0] });

  // ---------------------------------------------------------------- the time
  const swing = new Spring(OPEN, 60, 11);
  let open = true;
  let offset = 0; // hours the visitor has moved the hands by
  let wind = 0;
  const windSpring = new Spring(0, 80, 14);

  const setOpen = (value) => {
    if (value === open) return;
    open = value;
    swing.target = open ? OPEN : 0;
    audio.switchClick();
  };
  const goThere = () => {
    if (rig.name !== 'watch') {
      rig.goTo('watch');
      return true;
    }
    return false;
  };

  const windUp = () => {
    goThere();
    windSpring.target += TAU / 3;
    wind = 1;
    for (let i = 0; i < 5; i++) setTimeout(() => audio.ratchet(0.7), i * 70);
  };

  hitProxy(new THREE.CylinderGeometry(R + 0.04, R + 0.04, 0.3, 32), root, [0, 0.13, 0]);
  const anchor = new THREE.Vector3(WATCH_POSITION.x, 0.8, WATCH_POSITION.z - 0.3);
  const local = new THREE.Vector3();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2);
  const point = new THREE.Vector3();
  let drag = null;
  const angleAt = (world) => {
    root.worldToLocal(local.copy(world));
    return Math.atan2(local.x, -local.z);
  };
  const isCrown = (hit) => hit.object.userData.isCrown || root.worldToLocal(local.copy(hit.point)).z < -R;

  interaction.register({
    object: root,
    station: 'watch',
    direct: true,
    cursor: 'pointer',
    anchor,
    label: () => (rig.name !== 'watch' ? 'Take up the watch' : ''),
    onClick: (hit) => {
      if (goThere()) return setOpen(true);
      if (isCrown(hit)) return windUp();
      setOpen(!open);
    },
    onDragStart: (e, hit) => {
      if (rig.name !== 'watch' || !open) return;
      drag = { angle: angleAt(hit.point) };
    },
    onDrag: (e) => {
      if (!drag) return rig.drag(e.dx, e.dy);
      if (!e.ray().intersectPlane(plane, point)) return;
      const angle = angleAt(point);
      const turned = angleDelta(drag.angle, angle);
      drag.angle = angle;
      const before = offset;
      offset += turned / TAU; // one turn of the finger is one hour
      if (Math.floor(before * 12) !== Math.floor(offset * 12)) audio.tick();
    },
    onDragEnd: () => {
      drag = null;
    },
  });
  // The open cover stands clear of the case and can be clicked to shut it.
  hitProxy(new THREE.CylinderGeometry(R, R, 0.14, 32), cover, [0, 0.06, 0]);
  interaction.register({
    object: cover,
    station: 'watch',
    direct: true,
    stationRoot: root,
    label: () => (rig.name !== 'watch' ? 'Take up the watch' : open ? 'Shut the cover' : 'Open it'),
    onClick: () => {
      if (goThere()) return setOpen(true);
      setOpen(!open);
    },
  });

  const spoken = (h, m) => {
    const hour = ((h + 11) % 12) + 1;
    const part = h < 5 ? 'at night' : h < 12 ? 'in the morning' : h < 17 ? 'in the afternoon' : h < 22 ? 'in the evening' : 'at night';
    return `${hour}:${String(m).padStart(2, '0')} ${part}`;
  };

  function shown() {
    return new Date(Date.now() + offset * 3600000);
  }

  function card() {
    const t = shown();
    const moon = moonState(new Date());
    const buttons = [{ label: open ? 'Shut the cover' : 'Open it', action: () => setOpen(!open) }, { label: 'Wind it', action: windUp }];
    if (Math.abs(offset) > 0.01) buttons.push({ label: 'Set to now', action: () => ((offset = 0), audio.brass(1.2, 0.5)) });
    return {
      title: 'The Pocket Watch',
      body: 'It beats five times to the second and keeps your own time. Inside the lid is engraved “For the long nights, and whoever sits up through them.” Draw a finger round the dial to move the hands.',
      facts: [
        ['The hour', spoken(t.getHours(), t.getMinutes())],
        ['Moon’s age', `${Math.round(moon.age)} days`],
      ],
      buttons,
    };
  }

  function update(dt) {
    const angle = swing.step(dt);
    hinge.rotation.z = Math.max(0, angle);
    const t = shown();
    const seconds = t.getSeconds() + Math.floor(t.getMilliseconds() / 200) / 5;
    const minutes = t.getMinutes() + seconds / 60;
    const hours = (t.getHours() % 12) + minutes / 60;
    hourHand.rotation.y = -(hours / 12) * TAU;
    minuteHand.rotation.y = -(minutes / 60) * TAU;
    secondHand.rotation.y = -(seconds / 60) * TAU;
    crown.rotation.z = windSpring.step(dt);
    wind = Math.max(0, wind - dt / 40);
    // You hear it clearly only when it is close to your ear.
    audio.setWatchLevel((rig.name === 'watch' ? (open ? 0.05 : 0.028) : 0.008) * (1 + wind * 0.25));
  }

  for (const o of [hinge, hourHand, minuteHand, secondHand, crown]) o.traverse((c) => (c.userData.dynamic = true));

  return {
    group: root,
    update,
    card,
    setOpen,
    get open() {
      return open;
    },
  };
}
