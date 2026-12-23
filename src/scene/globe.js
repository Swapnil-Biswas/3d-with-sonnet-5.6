import * as THREE from 'three';
import { mesh, group, lathe, tube, torus, cylinder, extrude, projectUV } from '../core/geometry.js';
import { makeCanvas } from '../materials/bake.js';
import { SERIF, SMALL_CAPS } from '../materials/canvas.js';
import { mapContext } from './worldmap.js';
import { julianDay } from '../core/astro.js';
import { DEG, TAU, clamp, damp, mulberry32 } from '../core/util.js';

export const GLOBE_POSITION = new THREE.Vector3(8.7, 0, -2.45);
const CENTRE = 2.85;
const R = 1.7;

function globeTexture(baker) {
  const W = 2048;
  const H = 1024;
  const [canvas, ctx] = makeCanvas(W, H);
  const rand = mulberry32(42);
  ctx.fillStyle = '#54808a';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 20 + rand() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() < 0.5 ? '20,50,60' : '170,190,170';
    g.addColorStop(0, `rgba(${tone},${0.08 + rand() * 0.1})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const map = mapContext(ctx, W, H);
  ctx.strokeStyle = 'rgba(20,35,35,0.33)';
  ctx.lineWidth = 1.2;
  map.graticule();
  ctx.stroke();

  // Water lining, the engraver's halo around every coast.
  for (const [width, alpha] of [
    [18, 0.12],
    [11, 0.18],
    [5, 0.32],
  ]) {
    map.land();
    ctx.strokeStyle = `rgba(222,214,178,${alpha})`;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  map.land();
  ctx.fillStyle = '#d8b97c';
  ctx.fill();
  ctx.save();
  ctx.clip();
  const tones = ['#c98f55', '#bfa862', '#a9a368', '#e3cb92', '#b9795a'];
  for (let i = 0; i < 520; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 25 + rand() * 80;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = tones[Math.floor(rand() * tones.length)];
    g.addColorStop(0, tone + 'd0');
    g.addColorStop(1, tone + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.fillStyle = 'rgba(80,55,25,0.22)';
  for (let i = 0; i < 16000; i++) ctx.fillRect(rand() * W, rand() * H, 1.5, 1.5);
  ctx.restore();
  map.land();
  ctx.strokeStyle = '#3b2a14';
  ctx.lineWidth = 1.7;
  ctx.stroke();

  // Equator and ecliptic.
  ctx.strokeStyle = 'rgba(90,30,20,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, H / 2);
  ctx.lineTo(W, H / 2);
  ctx.stroke();
  ctx.setLineDash([14, 9]);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const lat = 23.44 * Math.sin((x / W) * TAU);
    const y = H / 2 - (lat / 180) * H;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'center';
  const label = (text, lon, lat, font, color = 'rgba(48,30,10,0.9)') => {
    const [x, y] = map.point(lon, lat);
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };
  const sea = `italic 34px ${SERIF}`;
  label('Oceanus Atlanticus', -36, 30, sea, 'rgba(240,232,200,0.85)');
  label('Oceanus Pacificus', -135, -14, sea, 'rgba(240,232,200,0.85)');
  label('Oceanus Indicus', 80, -28, sea, 'rgba(240,232,200,0.85)');
  label('Mare Arcticum', -10, 78, `italic 24px ${SERIF}`, 'rgba(240,232,200,0.8)');
  const landFont = `36px ${SMALL_CAPS}`;
  label('Europa', 22, 50, landFont);
  label('Africa', 20, 6, landFont);
  label('Asia', 92, 48, landFont);
  label('America', -102, 44, landFont);
  label('America', -60, -12, landFont);
  label('Nova Hollandia', 134, -25, `26px ${SMALL_CAPS}`);
  label('Terra Australis', 20, -80, landFont);
  label('India', 78, 23, `26px ${SERIF}`);

  // Compass rose in the southern Pacific.
  const [cx, cy] = map.point(-118, -46);
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const len = i % 4 === 0 ? 70 : i % 2 === 0 ? 48 : 30;
    ctx.fillStyle = i % 2 === 0 ? '#e7d3a0' : '#7c3b22';
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.lineTo(Math.cos(a + 0.35) * 14, Math.sin(a + 0.35) * 14);
    ctx.lineTo(Math.cos(a - 0.35) * 14, Math.sin(a - 0.35) * 14);
    ctx.fill();
  }
  ctx.strokeStyle = '#e7d3a0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, TAU);
  ctx.stroke();
  ctx.restore();
  return baker.fromCanvas(canvas);
}

function horizonTexture(baker) {
  const [canvas, ctx] = makeCanvas(1024, 1024);
  ctx.fillStyle = '#e2cf9f';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.translate(512, 512);
  ctx.strokeStyle = ctx.fillStyle = '#3a2610';
  const R0 = 512;
  for (const r of [0.99, 0.95, 0.89, 0.83]) {
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, R0 * r, 0, TAU);
    ctx.stroke();
  }
  for (let i = 0; i < 360; i += 2) {
    const a = i * DEG;
    ctx.lineWidth = i % 30 === 0 ? 4 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * R0 * 0.99, Math.sin(a) * R0 * 0.99);
    ctx.lineTo(Math.cos(a) * R0 * (i % 10 === 0 ? 0.945 : 0.965), Math.sin(a) * R0 * (i % 10 === 0 ? 0.945 : 0.965));
    ctx.stroke();
  }
  const winds = ['Septentrio', 'Aquilo', 'Oriens', 'Vulturnus', 'Meridies', 'Africus', 'Occidens', 'Corus'];
  ctx.font = `italic 28px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  winds.forEach((w, i) => {
    ctx.save();
    ctx.rotate((i / 8) * TAU + Math.PI);
    ctx.fillText(w, 0, R0 * 0.92);
    ctx.restore();
  });
  return baker.fromCanvas(canvas);
}

/** Where the Sun is overhead at a given moment (approximate, degrees). */
export function subsolarPoint(date) {
  const d = julianDay(date) - 2451545;
  const g = (357.529 + 0.98560028 * d) * DEG;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const e = 23.439 * DEG;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  let lon = ra / DEG - gmst * 15;
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return { lat: dec / DEG, lon };
}

const direction = (lat, lon) => new THREE.Vector3(Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.sin(lat * DEG), -Math.cos(lat * DEG) * Math.sin(lon * DEG));

export function createGlobe({ scene, materials, baker, interaction, audio, rig, ui, orrery }) {
  const root = group(scene, GLOBE_POSITION.toArray(), [0, -0.32, 0]);
  root.name = 'globe';
  const wood = materials.mahogany;
  const brass = materials.brass;

  // ------------------------------------------------------------ stand
  const base = lathe(
    [
      [0, 0],
      [1.55, 0],
      [1.6, 0.09],
      [1.45, 0.18],
      [1.3, 0.2],
      [1.25, 0.3],
      [0.55, 0.36],
      [0.3, 0.44],
      [0, 0.46],
    ],
    64,
  );
  mesh(projectUV(base, 3), wood, { parent: root });
  mesh(
    projectUV(
      lathe(
        [
          [0, 0.4],
          [0.28, 0.4],
          [0.16, 0.56],
          [0.24, 0.72],
          [0.12, 0.86],
          [0.1, CENTRE - R - 0.34],
          [0.17, CENTRE - R - 0.24],
          [0, CENTRE - R - 0.2],
        ],
        32,
      ),
      2,
    ),
    wood,
    { parent: root },
  );
  const legs = tube([[1.28, 0.26, 0], [1.75, 0.5, 0], [1.72, 1.35, 0], [1.98, 2.15, 0], [2.14, CENTRE - 0.1, 0]], 0.105, 40, 12);
  projectUV(legs, 2);
  for (let i = 0; i < 4; i++) {
    mesh(legs, wood, { parent: root, rot: [0, Math.PI / 4 + (i * Math.PI) / 2, 0] });
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    mesh(new THREE.SphereGeometry(0.13, 16, 12), brass, { parent: root, pos: [Math.cos(a) * 1.3, 0.26, -Math.sin(a) * 1.3] });
  }

  // Horizon ring with its engraved calendar of winds.
  const annulus = new THREE.Shape();
  annulus.absarc(0, 0, 2.38, 0, TAU, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, 1.98, 0, TAU, true);
  annulus.holes.push(bore);
  const horizon = extrude(annulus, 0.14, 0.035, 96, 2);
  horizon.rotateX(-Math.PI / 2);
  mesh(projectUV(horizon, 4), wood, { parent: root, pos: [0, CENTRE - 0.08, 0] });
  const face = new THREE.RingGeometry(2.01, 2.35, 128, 1);
  face.rotateX(-Math.PI / 2);
  const faceMat = new THREE.MeshStandardMaterial({ map: horizonTexture(baker), roughness: 0.55 });
  mesh(face, faceMat, { parent: root, pos: [0, CENTRE - 0.008, 0], cast: false });
  mesh(torus(2.38, 0.028, 8, 128), brass, { parent: root, pos: [0, CENTRE - 0.08, 0], rot: [Math.PI / 2, 0, 0] });

  // ------------------------------------------------------------ meridian and sphere
  const axis = group(root, [0, CENTRE, 0], [0, 0, -23.44 * DEG]);
  mesh(torus(R + 0.16, 0.055, 12, 128), brass, { parent: axis });
  const tickMaterial = materials.iron;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const t = mesh(new THREE.BoxGeometry(i % 6 === 0 ? 0.09 : 0.05, 0.008, 0.012), tickMaterial, { parent: axis, pos: [Math.cos(a) * (R + 0.16), Math.sin(a) * (R + 0.16), 0.056], rot: [0, 0, a], cast: false });
    t.userData.noHighlight = true;
  }
  for (const s of [-1, 1]) {
    mesh(cylinder(0.04, 0.04, 0.26, 12), materials.steel, { parent: axis, pos: [0, s * (R + 0.08), 0] });
    mesh(new THREE.SphereGeometry(0.1, 16, 12), materials.brassPolished, { parent: axis, pos: [0, s * (R + 0.25), 0] });
  }

  const sunUniform = { value: new THREE.Vector3(1, 0, 0) };
  const surface = new THREE.MeshPhysicalMaterial({
    map: globeTexture(baker),
    roughness: 0.42,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  surface.userData.bounce = new THREE.Color('#7f8a6a');
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.sunLocal = sunUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlobeNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlobeNormal = normalize(position);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 sunLocal;\nvarying vec3 vGlobeNormal;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat daylight = smoothstep(-0.12, 0.16, dot(normalize(vGlobeNormal), sunLocal));\ndiffuseColor.rgb *= mix(vec3(0.2, 0.25, 0.46), vec3(1.0), daylight);',
      )
      // A faint glow on the sunlit half, so the terminator reads under any lamp.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * daylight * 0.17;');
  };
  surface.customProgramCacheKey = () => 'globe-daylight';

  const spinner = group(axis);
  const ball = mesh(new THREE.SphereGeometry(R, 96, 64), surface, { parent: spinner });
  spinner.rotation.y = -(30 + 90) * DEG;

  // A brass pin marks the place last chosen.
  const pin = group(spinner);
  mesh(cylinder(0.012, 0.012, 0.22, 8), materials.steel, { parent: pin, pos: [0, 0.11, 0] });
  mesh(new THREE.SphereGeometry(0.055, 16, 12), new THREE.MeshPhysicalMaterial({ color: '#b3231c', roughness: 0.15, clearcoat: 1 }), { parent: pin, pos: [0, 0.25, 0] });
  pin.visible = false;
  pin.userData.noPick = true;

  let velocity = 0;
  let dragging = false;
  let tickAccumulator = 0;
  let place = null;
  let hoverText = 'Drag to spin';
  const hoverPoint = new THREE.Vector3();

  const coords = (lat, lon) => `${Math.abs(lat).toFixed(0)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(0)}° ${lon >= 0 ? 'E' : 'W'}`;

  function toLatLon(point) {
    const local = spinner.worldToLocal(point.clone()).normalize();
    return { lat: Math.asin(clamp(local.y, -1, 1)) / DEG, lon: Math.atan2(-local.z, local.x) / DEG, local };
  }

  // The season follows the orrery's calendar, the hour follows the real clock.
  // (The clockwork runs days in seconds, which would whirl night round the world.)
  const moment = () => {
    const clock = new Date();
    const d = new Date(orrery.date);
    d.setUTCHours(clock.getUTCHours(), clock.getUTCMinutes(), clock.getUTCSeconds());
    return d;
  };

  function placeCard() {
    if (!place) return card();
    const now = moment();
    const sub = subsolarPoint(now);
    const altitude = Math.asin(clamp(direction(place.lat, place.lon).dot(direction(sub.lat, sub.lon)), -1, 1)) / DEG;
    const utc = now.getUTCHours() + now.getUTCMinutes() / 60;
    const solar = (((utc + place.lon / 15) % 24) + 24) % 24;
    const hh = String(Math.floor(solar)).padStart(2, '0');
    const mm = String(Math.floor((solar % 1) * 60)).padStart(2, '0');
    const sky = altitude > 6 ? 'Full daylight' : altitude > -0.8 ? 'The Sun sits on the horizon' : altitude > -12 ? 'Twilight' : 'Deep night';
    return {
      title: coords(place.lat, place.lon),
      body: `${sky} there right now.`,
      facts: [
        ['Sun time', `${hh}:${mm}`],
        ['Sun’s height', `${altitude.toFixed(0)}°`],
      ],
      buttons: [
        {
          label: 'Remove pin',
          action: () => {
            place = null;
            pin.visible = false;
            ui.showCard(card);
          },
        },
      ],
    };
  }

  function card() {
    return {
      title: 'The Globe',
      body: 'Spin it with a drag. Touch a place to set a pin and ask what the sky is doing there. The shaded half is where it is night.',
      facts: [['Axis', 'tilted 23½°']],
      buttons: [
        {
          label: 'Give it a spin',
          action: () => {
            velocity = 9;
            audio.wood(0.6);
          },
        },
      ],
    };
  }

  interaction.register({
    object: ball,
    station: 'globe',
    direct: true,
    cursor: 'grab',
    stationLabel: 'The globe',
    label: () => hoverText,
    anchor: (out) => out.copy(hoverPoint),
    highlight: new THREE.Group(),
    stationRoot: root,
    onHover: (over, hit) => {
      if (over && hit) hoverPoint.copy(hit.point);
    },
    onHoverMove: (hit) => {
      if (!hit) return;
      hoverPoint.copy(hit.point);
      if (rig.name === 'globe') {
        const p = toLatLon(hit.point);
        hoverText = coords(p.lat, p.lon);
      } else hoverText = 'Drag to spin';
    },
    onDragStart: () => {
      dragging = true;
      velocity = 0;
    },
    onDrag: (e) => {
      const d = e.dx * 0.0105;
      spinner.rotation.y += d;
      velocity = velocity * 0.4 + d * 60 * 0.6;
    },
    onDragEnd: () => (dragging = false),
    onClick: (hit) => {
      if (rig.name !== 'globe') {
        rig.goTo('globe');
        ui.showCard(card);
        return;
      }
      const p = toLatLon(hit.point);
      velocity = 0;
      place = { lat: p.lat, lon: p.lon };
      pin.position.copy(p.local).multiplyScalar(R - 0.01);
      pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.local);
      pin.visible = true;
      audio.brass(1.6);
      ui.showCard(placeCard);
    },
    onWheel: (delta) => {
      velocity += delta * -0.006;
    },
  });
  interaction.register({ object: root, station: 'globe', quiet: true, label: null, stationLabel: 'The globe', onClick: () => {} });

  const sunLocal = new THREE.Vector3();
  function update(dt) {
    if (!dragging) {
      spinner.rotation.y += velocity * dt;
      velocity = damp(velocity, 0, 0.75, dt);
      if (Math.abs(velocity) < 0.02) velocity = 0;
    }
    tickAccumulator += Math.abs(velocity) * dt;
    if (tickAccumulator > 0.7) {
      tickAccumulator = 0;
      audio.tick();
    }
    const sub = subsolarPoint(moment());
    sunLocal.copy(direction(sub.lat, sub.lon));
    sunUniform.value.lerp(sunLocal, 1 - Math.exp(-dt * 8)).normalize();
  }
  const first = subsolarPoint(moment());
  sunUniform.value.copy(direction(first.lat, first.lon));

  return {
    group: root,
    update,
    card: () => (place ? placeCard() : card()),
  };
}
