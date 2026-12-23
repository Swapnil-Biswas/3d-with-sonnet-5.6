import './style.css';
import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import '@fontsource/im-fell-english-sc/400.css';
import '@fontsource/pinyon-script/400.css';

import * as THREE from 'three';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { createEngine } from './core/engine.js';
import { CameraRig } from './core/camera-rig.js';
import { createInteraction } from './core/interaction.js';
import { createAudio } from './core/audio.js';
import { moonState } from './core/astro.js';
import { damp } from './core/util.js';
import { createBaker } from './materials/bake.js';
import { createLibrary } from './materials/library.js';
import { loadFonts } from './materials/canvas.js';
import { createRoom } from './scene/room.js';
import { createOutside } from './scene/outside.js';
import { createWindow } from './scene/window.js';
import { createDesk } from './scene/desk.js';
import { createBookshelf } from './scene/bookshelf.js';
import { createOrrery } from './scene/orrery.js';
import { createLamp } from './scene/lamp.js';
import { createCandle } from './scene/candle.js';
import { createGlobe } from './scene/globe.js';
import { createHourglass } from './scene/hourglass.js';
import { createBook } from './scene/book.js';
import { createChart } from './scene/chart.js';
import { createMusicBox } from './scene/musicbox.js';
import { createWatch } from './scene/watch.js';
import { createTelescope, telescopeViews } from './scene/telescope.js';
import { createSkyView } from './scene/skyview.js';
import { createLongExposure } from './photo/long-exposure.js';
import { createLighting } from './scene/lighting.js';
import { createUI } from './ui/ui.js';
import { views, stationKeys } from './views.js';

Object.assign(views, telescopeViews());

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const canvas = document.getElementById('stage');
const loader = {
  root: document.getElementById('loader'),
  ring: document.getElementById('loader-ring'),
  step: document.getElementById('loader-step'),
  date: document.getElementById('loader-date'),
  enter: document.getElementById('enter'),
};

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function progress(amount, text) {
  loader.ring.style.strokeDashoffset = String(590.6 * (1 - amount));
  if (text) loader.step.textContent = text;
  await nextFrame();
}

async function boot() {
  const now = new Date();
  const moon = moonState(now);
  const dateLine = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  loader.date.textContent = `${dateLine}. The moon is ${Math.round(moon.illumination * 100)}% lit tonight.`;
  await progress(0.03, 'Unlocking the door');
  await loadFonts();

  const engine = createEngine(canvas);
  engine.resize();
  const { scene, renderer, quality } = engine;
  const audio = createAudio();
  const rig = new CameraRig(engine.camera, views, engine);
  rig.goTo('doorway', { instant: true });

  await progress(0.08, 'Planing the walnut');
  const baker = createBaker(renderer);
  const materials = createLibrary(baker);

  await progress(0.26, 'Engraving the brass');
  const ui = createUI({ engine, materials, audio });
  ui.setDate(dateLine);
  const interaction = createInteraction({ canvas, engine, rig, ui, audio });
  const shared = { scene, materials, baker, interaction, audio, rig, ui };

  await progress(0.32, 'Laying the floorboards');
  createRoom(shared);
  await progress(0.4, 'Hanging the night sky');
  const outside = createOutside({ scene, baker, date: now });
  await progress(0.48, 'Glazing the window');
  const windowPane = createWindow(shared);
  await progress(0.54, 'Joining the desk');
  const desk = createDesk(shared);
  await progress(0.6, 'Shelving the books');
  // The shelves are too far from any lamp to throw a shadow worth drawing.
  createBookshelf(shared).group.traverse((o) => (o.castShadow = false));
  await progress(0.66, 'Setting the planets');
  const orrery = createOrrery({ ...shared, date: now });
  await progress(0.76, 'Trimming the wick');
  const lamp = createLamp(shared);
  const candle = createCandle(shared);
  await progress(0.82, 'Painting the globe');
  const globe = createGlobe({ ...shared, orrery });
  const hourglass = createHourglass(shared);
  await progress(0.84, 'Inking the field notes');
  const book = createBook(shared);
  const chart = createChart(shared);
  await progress(0.85, 'Pinning the waltz');
  const musicbox = createMusicBox(shared);
  const watch = createWatch(shared);
  let sky = null;
  let photo = null;
  const telescope = createTelescope({ ...shared, onLook: () => sky.enter() });

  lamp.spot.shadow.mapSize.setScalar(quality.shadow);
  candle.light.shadow.mapSize.setScalar(quality.pointShadow);
  lamp.halo.visible = quality.tier !== 'low';
  const lighting = createLighting({ engine, scene });
  lighting.share(lamp.spot, candle.light);

  await progress(0.86, 'Warming the room');
  engine.scene.updateMatrixWorld(true);
  const sphere = new THREE.Sphere();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    // Pinheads and rivets cast shadows nobody can see, at the price of a draw call each.
    if (o.castShadow && !o.isInstancedMesh) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      if (sphere.radius < 0.11) o.castShadow = false;
    }
    if (o.userData.dynamic || o.userData.noPick) return;
    const g = o.geometry;
    const triangles = (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (triangles > 1200 && !g.boundsTree) g.computeBoundsTree();
  });
  interaction.setPickTargets(scene);
  await renderer.compileAsync(scene, engine.camera);
  await progress(0.93, 'Catching the reflections');
  lighting.capture();
  scene.traverse((o) => {
    const material = o.material;
    if (!material?.userData?.gleam) return;
    material.envMap = scene.environment;
    material.envMapIntensity = scene.environmentIntensity * material.userData.gleam;
    material.needsUpdate = true;
  });
  await progress(0.97, 'Lighting the candle');

  // ---------------------------------------------------------------- cards
  const cards = {
    orrery: orrery.card,
    globe: globe.card,
    hourglass: hourglass.card,
    chart: chart.card,
    musicbox: musicbox.card,
    watch: watch.card,
    telescope: telescope.card,
    lamp: () => ({
      title: 'The Reading Lamp',
      body: 'Green glass over a warm bulb. The chain still works, and so does the switch you make by clicking the shade.',
      facts: [['The lamp is', lamp.on ? 'lit' : 'out']],
      buttons: [{ label: lamp.on ? 'Put it out' : 'Light it', action: () => lamp.toggle() }],
    }),
    candle: () => ({
      title: 'The Candle',
      body: 'Beeswax in a brass holder. Open the window and watch what the draught does to the flame.',
      facts: [['The wick is', candle.lit ? 'burning' : 'cold']],
      buttons: [{ label: candle.lit ? 'Snuff it' : 'Strike a match', action: () => candle.toggle() }],
    }),
    window: () => ({
      title: 'The Window',
      body: 'Snow on the hills and a village still awake. Wipe the frost from the glass with a fingertip, or lift the latch and let the night in.',
      facts: [
        ['Tonight’s moon', moon.name],
        ['Lit', `${Math.round(moon.illumination * 100)}%`],
      ],
      buttons: [{ label: windowPane.open ? 'Close the window' : 'Open the window', action: () => windowPane.toggle() }],
    }),
    drawer: () => ({
      title: 'The Drawer',
      body: 'Letters tied to no particular year, and a small key whose lock nobody remembers.',
      facts: [],
      buttons: [{ label: desk.drawerOpen ? 'Push it shut' : 'Pull it open', action: () => desk.toggleDrawer() }],
    }),
  };

  function guideCard() {
    return {
      title: 'The Study',
      body: 'Everything here answers to touch. Choose something to sit down with it, drag to look around it, and scroll to lean closer.',
      facts: [
        ['The orrery', 'wind its crank'],
        ['The telescope', 'look through it'],
        ['The field notes', 'turn a page'],
        ['The star chart', 'drag the glass'],
        ['The music box', 'lift the lid'],
        ['The pocket watch', 'move its hands'],
        ['The window', 'lift the latch'],
        ['The lamp', 'pull its chain'],
        ['The candle', 'snuff and strike'],
        ['The globe', 'spin it'],
        ['The hourglass', 'turn it over'],
        ['The drawer', 'pull it open'],
      ],
      buttons: [],
    };
  }

  // ------------------------------------------------------------- moving about
  function back() {
    if (photo.active) return photo.stop();
    if (sky.active) return sky.exit();
    if (rig.isOverview) return ui.hideCard();
    audio.wood(0.5);
    rig.goTo(rig.name === 'planet' ? 'orrery' : 'overview');
  }
  interaction.onBack = back;
  interaction.onEmptyClick = (hit) => {
    if (hit.point.distanceTo(rig.focusPoint) > 4.5) back();
  };
  ui.onBack = back;
  ui.onTitle = () => rig.goTo('overview');

  rig.onChange((name) => {
    interaction.refresh();
    ui.showBack(name !== 'overview');
    if (name === 'eyepiece') return ui.hideCard();
    sky.dismiss();
    if (name === 'planet') return;
    const card = cards[views[name]?.station ?? name];
    if (card) ui.showCard(card);
    else ui.hideCard();
  });

  let snow = true;
  const roomControls = [
    { icon: 'sound', label: 'Sound', state: () => audio.enabled, action: () => audio.setEnabled(!audio.enabled) },
    {
      icon: 'snow',
      label: 'Snowfall',
      lamp: () => snow,
      action: () => {
        snow = !snow;
        outside.setSnow(snow);
      },
    },
    { icon: 'gear', label: 'Clockwork', lamp: () => orrery.running, action: () => (orrery.running = !orrery.running) },
    { icon: 'camera', label: 'Photograph', action: () => photo.start() },
    { icon: 'guide', label: 'Guide', action: () => ui.showCard(guideCard) },
  ];
  ui.setControls(roomControls);
  sky = createSkyView({ engine, baker, ui, interaction, audio, rig, date: now, phase: moon, onLeave: () => ui.setControls(roomControls) });
  photo = createLongExposure({ engine, scene, ui, interaction, rig, lamp, candle, lighting, audio, canvas, dateLine });

  const keys = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
  let entered = false;
  window.addEventListener('keydown', (e) => {
    if (!entered) return;
    if (e.key === 'Escape') back();
    else if (photo.active) return;
    else if (sky.key(e)) e.preventDefault();
    else if (keys[e.key]) rig.drag(...keys[e.key]);
    else if (e.key === '+' || e.key === '=') rig.zoom(0.9);
    else if (e.key === '-') rig.zoom(1.1);
    else if (stationKeys[e.key]) rig.goTo(stationKeys[e.key]);
  });

  window.addEventListener('resize', () => engine.resize());

  // ------------------------------------------------------------------ frame
  const timer = new THREE.Timer();
  timer.connect(document);
  let time = 0;
  let blur = 0;
  let flicker = 0;

  function frame(stamp) {
    timer.update(stamp);
    const raw = timer.getDelta();
    const dt = Math.min(raw, 1 / 20);
    // A long exposure needs the room to hold its breath.
    const held = photo?.frozen;
    const wind = windowPane.amount;

    if (held) {
      // only the flame goes on moving, and so it prints soft
      flicker += dt;
      candle.update(dt, time + flicker, wind);
    } else {
      time += dt;
      rig.shiftTarget = ui.cardShift;
      rig.liftTarget = ui.cardLift;
      rig.update(dt, interaction.pointer, !reducedMotion);

      const pixel = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(engine.camera.fov / 2)));
      outside.update(dt, wind, pixel);
      windowPane.update(dt, pixel);
      desk.update(dt);
      orrery.update(dt, time);
      lamp.update(dt);
      candle.update(dt, time, wind);
      globe.update(dt);
      hourglass.update(dt);
      book.update(dt);
      chart.update(dt);
      musicbox.update(dt);
      watch.update(dt);
      sky.update(dt, time);
      lighting.update(wind, dt, engine.camera, rig.focusPoint, views[rig.name]?.fill ?? 0);
    }

    interaction.update(dt, time);
    audio.update(wind);
    ui.update(dt);

    // A shallow focus when leaning in, everything sharp from across the room.
    const soft = { overview: 0, doorway: 0, window: 0, eyepiece: 0, planet: 2.6 }[rig.name] ?? 1.5;
    blur = damp(blur, soft, 3, dt);
    engine.setFocus(rig.distanceToFocus(), rig.name === 'planet' ? 2.5 : 6, blur);

    photo?.update(dt);
    // While the shaders for the photograph build, the last frame stays up.
    if (photo?.state === 'compiling') return;
    engine.render(dt);
    photo?.capture();
    engine.renderUI();
    if (!photo?.active) engine.adapt(raw * 1000);
  }

  // Draw a few frames behind the loader so the first visible one is already settled.
  renderer.setAnimationLoop(frame);
  await nextFrame();
  await progress(1, 'The study is ready');
  loader.enter.disabled = false;
  loader.enter.focus({ preventScroll: true });

  loader.enter.addEventListener('click', () => {
    audio.unlock();
    entered = true;
    loader.root.classList.add('gone');
    interaction.setEnabled(true);
    canvas.focus({ preventScroll: true });
    rig.goTo('overview', { duration: reducedMotion ? 0.01 : 3.4 });
    setTimeout(() => {
      if (rig.name === 'overview') ui.showHint('Touch anything. Drag to look around, scroll to lean closer.');
    }, 2600);
  });

  if (import.meta.env.DEV) {
    window.study = { engine, rig, ui, photo, orrery, lamp, candle, windowPane, desk, globe, hourglass, book, chart, musicbox, watch, telescope, sky, lighting, interaction };
  }
}

boot().catch((error) => {
  console.error(error);
  loader.step.textContent = `The study could not be opened: ${error.message}`;
});
