import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { WINDOW, WINDOW_TOP, WALL_Z } from './layout.js';
import { damp } from '../core/util.js';

/**
 * A stand-in room of glowing panels, prefiltered, so polished things always have
 * something to reflect. Panels are [colour, strength, position, size].
 */
export function createEnvironment(renderer, panels, background = '#0b0807') {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  for (const [colour, strength, position, size] of panels) {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(strength), side: THREE.DoubleSide });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size), material);
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    scene.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.02);
  pmrem.dispose();
  return target.texture;
}

const STUDY = [
  ['#ffb061', 4.5, [-9, 5, 2], [3.5, 3]], // reading lamp
  ['#7fa2ff', 1.5, [-6, 4, -10], [6, 7]], // window
  ['#ffc58a', 0.9, [6, 9, 9], [11, 7]], // warm wall behind the visitor
  ['#ffe0b8', 0.5, [4, 11, -2], [8, 8]], // ceiling
  ['#3a241a', 0.7, [0, -9, 0], [24, 24]], // floor
  ['#ff9d45', 5, [-7, 2, 4], [0.7, 1.3]], // candle
];

export function createLighting({ engine, scene }) {
  RectAreaLightUniformsLib.init();
  const { renderer, quality } = engine;
  const base = createEnvironment(renderer, STUDY);
  scene.environment = base;
  scene.environmentIntensity = 0.55;

  // Moonlight through the window throws the glazing bars across the desk.
  const moon = new THREE.DirectionalLight('#9cb6ff', 1.7);
  moon.position.set(-17, 19, -30);
  moon.target.position.set(-3, 0, -1);
  moon.castShadow = true;
  Object.assign(moon.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 75 });
  moon.shadow.mapSize.setScalar(quality.shadow);
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 2.5;
  moon.shadow.autoUpdate = false;
  moon.shadow.needsUpdate = true;
  scene.add(moon, moon.target);

  const low = quality.tier === 'low';
  const fill = new THREE.HemisphereLight('#39456b', '#38200f', low ? 1.35 : 1.2);
  scene.add(fill);

  // A plain warm wash from the visitor's side, standing in for light returning
  // from the walls, so the near faces never fall to black. As the visitor leans
  // in to look at something it swings round over their shoulder and comes up.
  const washBase = 0.85;
  const wash = new THREE.DirectionalLight('#ffb575', washBase);
  wash.position.set(5, 9, 12);
  scene.add(wash, wash.target);

  // Skylight filling the window. Every light is paid for on every pixel, so
  // small GPUs go without it.
  const height = WINDOW_TOP - WINDOW.bottom;
  const middle = (WINDOW.bottom + WINDOW_TOP) / 2;
  const skyBase = 2.0;
  let sky = null;
  if (!low) {
    sky = new THREE.RectAreaLight('#7390d8', skyBase, WINDOW.width, height);
    sky.position.set(WINDOW.x, middle, WALL_Z - 0.35);
    sky.lookAt(WINDOW.x, middle, 10);
    scene.add(sky);
  }
  const reflections = low ? 1.5 : 1.4;

  const home = new THREE.Vector3(5, 9, 12).normalize();
  const aim = new THREE.Vector3();
  let lean = 0;

  // Reflections of the real room, captured from just above the desk.
  const pmrem = new THREE.PMREMGenerator(renderer);
  let captured = null;
  function capture() {
    scene.environment = base;
    scene.environmentIntensity = 0.55;
    const next = pmrem.fromScene(scene, 0, 0.3, 200, {
      position: new THREE.Vector3(0.6, 6.4, 2.6),
      size: quality.tier === 'low' ? 128 : 256,
    });
    captured?.dispose();
    captured = next;
    scene.environment = captured.texture;
    scene.environmentIntensity = reflections;
  }

  // On small GPUs the moving shadows take turns instead of all redrawing every frame.
  const moving = [];
  let frame = 0;
  let lastOpen = 0;
  return {
    moon,
    fill,
    capture,
    share(...lights) {
      if (quality.shadowEvery < 2) return;
      for (const light of lights) {
        light.shadow.autoUpdate = false;
        light.shadow.needsUpdate = true;
        moving.push(light);
      }
    },
    update(windowAmount, dt, camera, focus, amount) {
      lean = damp(lean, amount, 2.5, dt);
      wash.intensity = washBase + lean * 0.95;
      aim.copy(camera.position);
      aim.y += 2.5;
      aim.sub(focus).normalize().lerp(home, 1 - Math.min(1, lean * 1.4)).normalize();
      wash.position.copy(focus).addScaledVector(aim, 20);
      wash.target.position.copy(focus);
      frame++;
      moving.forEach((light, i) => {
        if ((frame + i * 2) % quality.shadowEvery === 0) light.shadow.needsUpdate = true;
      });
      if (Math.abs(windowAmount - lastOpen) > 0.002) {
        lastOpen = windowAmount;
        moon.shadow.needsUpdate = true;
        if (sky) sky.intensity = skyBase * (1 + windowAmount * 0.7);
      }
    },
  };
}
