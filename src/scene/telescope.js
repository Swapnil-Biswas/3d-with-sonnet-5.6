import * as THREE from 'three';
import { mesh, group, lathe, torus, cylinder, gear, tube, hitProxy, projectUV } from '../core/geometry.js';

export const TELESCOPE_POSITION = new THREE.Vector3(-6, 0, -3.9);
const HEIGHT = 2.55; // of the pivot
const AIM = new THREE.Vector3(-0.32, 0.38, -0.87).normalize();
const EYE = 2.35; // from the pivot back to the eye

/** Views looking at the instrument, and down its length, derived from how it is aimed. */
export function telescopeViews() {
  const pivot = TELESCOPE_POSITION.clone().setY(HEIGHT);
  const eye = pivot.clone().addScaledVector(AIM, -EYE);
  const close = eye.clone().addScaledVector(AIM, -0.95).add(new THREE.Vector3(0, 0.12, 0));
  return {
    telescope: { aspect: 1.0, fill: 0.75, position: [-4.7, 6.3, 5.4], target: [-5.85, 2.3, -3.2], fov: 31, limits: { theta: 0.55, phiMin: 0.6, phiMax: 1.45 } },
    eyepiece: {
      station: 'telescope',
      position: close.toArray(),
      target: eye.clone().addScaledVector(AIM, 2).toArray(),
      fov: 30,
      limits: { phiMin: 0.3, phiMax: 2.4 },
    },
  };
}

export function createTelescope({ scene, materials, interaction, audio, rig, onLook }) {
  const root = group(scene, TELESCOPE_POSITION.toArray());
  root.name = 'telescope';
  const brass = materials.brass;
  const bright = materials.brassPolished;

  // ---------------------------------------------------------------- the stand
  const pillar = lathe(
    [
      [0, 0.42],
      [0.26, 0.42],
      [0.24, 0.52],
      [0.12, 0.6],
      [0.1, 0.72],
      [0.17, 0.82],
      [0.105, 0.95],
      [0.085, 1.85],
      [0.13, 1.93],
      [0.09, 2.0],
      [0.09, 2.14],
      [0, 2.16],
    ],
    40,
  );
  mesh(projectUV(pillar, 1.4), brass, { parent: root });
  for (let i = 0; i < 3; i++) {
    const leg = group(root, [0, 0, 0], [0, (i / 3) * Math.PI * 2 + 0.55, 0]);
    mesh(tube([[0.12, 0.52, 0], [0.48, 0.56, 0], [0.74, 0.3, 0], [0.92, 0.1, 0], [1.12, 0.07, 0]], 0.062, 40, 12), brass, { parent: leg });
    mesh(new THREE.SphereGeometry(0.085, 20, 14), bright, { parent: leg, pos: [1.12, 0.085, 0] });
    mesh(torus(0.085, 0.022, 8, 24), bright, { parent: leg, pos: [0.19, 0.53, 0] , rot: [0, Math.PI / 2, 0] });
  }
  const yoke = group(root, [0, 0, 0], [0, Math.atan2(-AIM.x, -AIM.z), 0]);
  mesh(cylinder(0.15, 0.1, 0.1, 32), bright, { parent: yoke, pos: [0, 2.18, 0] });
  for (const x of [-1, 1]) {
    mesh(tube([[x * 0.08, 2.19, 0], [x * 0.33, 2.24, 0], [x * 0.39, HEIGHT, 0]], 0.04, 24, 10), brass, { parent: yoke });
    mesh(cylinder(0.085, 0.085, 0.07, 24).rotateZ(Math.PI / 2), bright, { parent: yoke, pos: [x * 0.39, HEIGHT, 0] });
  }

  // ----------------------------------------------------------------- the tube
  const barrel = group(root, [0, HEIGHT, 0]);
  barrel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), AIM);
  const along = (geometry) => geometry.rotateX(Math.PI / 2);
  mesh(projectUV(along(cylinder(0.29, 0.29, 3.45, 48)), 2.4), materials.mahogany, { parent: barrel, pos: [0, 0, -0.08] });
  for (const z of [-1.78, -0.95, 0.55, 1.6]) mesh(torus(0.295, 0.022, 10, 56), brass, { parent: barrel, pos: [0, 0, z] });
  mesh(along(cylinder(0.335, 0.335, 0.52, 48, true)), bright, { parent: barrel, pos: [0, 0, -2.02] });
  mesh(torus(0.335, 0.026, 10, 56), bright, { parent: barrel, pos: [0, 0, -2.28] });
  mesh(torus(0.335, 0.02, 10, 56), brass, { parent: barrel, pos: [0, 0, -1.77] });
  const lens = new THREE.MeshPhysicalMaterial({ color: '#0a1220', metalness: 0.4, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03 });
  lens.userData.gleam = 2;
  mesh(new THREE.CircleGeometry(0.33, 48).rotateY(Math.PI), lens, { parent: barrel, pos: [0, 0, -2.08], cast: false });
  mesh(along(cylinder(0.31, 0.31, 0.16, 48)), brass, { parent: barrel, pos: [0, 0, 1.72] });
  mesh(along(cylinder(0.165, 0.165, 0.36, 32)), bright, { parent: barrel, pos: [0, 0, 1.96] });
  mesh(along(cylinder(0.11, 0.13, 0.2, 32)), brass, { parent: barrel, pos: [0, 0, 2.21] });
  mesh(torus(0.095, 0.032, 12, 40), materials.ebony, { parent: barrel, pos: [0, 0, 2.32] });
  mesh(new THREE.CircleGeometry(0.075, 32), lens, { parent: barrel, pos: [0, 0, 2.325], cast: false });
  const knob = gear({ teeth: 30, radius: 0.12, depth: 0.014, thickness: 0.07, hole: 0.001, spokes: 0 }).rotateZ(Math.PI / 2);
  const focus = group(barrel, [0, -0.02, 1.48]);
  for (const x of [-1, 1]) mesh(knob, bright, { parent: focus, pos: [x * 0.37, 0, 0] });
  mesh(cylinder(0.03, 0.03, 0.74, 12).rotateZ(Math.PI / 2), materials.steel, { parent: focus });
  // The finder riding on top.
  mesh(along(cylinder(0.075, 0.075, 1.15, 24)), brass, { parent: barrel, pos: [0, 0.45, 0.45] });
  mesh(along(cylinder(0.095, 0.095, 0.18, 24)), bright, { parent: barrel, pos: [0, 0.45, -0.2] });
  for (const z of [0.05, 0.85]) {
    mesh(torus(0.085, 0.016, 8, 32), bright, { parent: barrel, pos: [0, 0.45, z] });
    mesh(cylinder(0.022, 0.03, 0.14, 10), brass, { parent: barrel, pos: [0, 0.33, z] });
  }

  hitProxy(new THREE.BoxGeometry(0.8, 0.95, 4.8), barrel, [0, 0.08, 0]);
  hitProxy(new THREE.CylinderGeometry(0.5, 1.0, 2.2, 12), root, [0, 1.1, 0]);
  const eye = new THREE.Vector3(0, HEIGHT, 0).addScaledVector(AIM, -EYE).add(TELESCOPE_POSITION);
  const anchor = TELESCOPE_POSITION.clone().setY(HEIGHT + 0.7);

  const look = () => {
    audio.brass(0.6, 0.5);
    onLook();
  };
  interaction.register({
    object: root,
    station: 'telescope',
    direct: true,
    anchor,
    label: () => (rig.name === 'telescope' ? 'Put your eye to it' : rig.name === 'eyepiece' ? '' : 'Go to the telescope'),
    onClick: () => {
      if (rig.name === 'telescope') look();
      else rig.goTo('telescope');
    },
  });

  function card() {
    return {
      title: 'The Telescope',
      body: 'A refractor on a brass pillar, trained on the winter sky. The Moon, Jupiter, Saturn, the nebula in Orion and the Seven Sisters are all within its reach.',
      facts: [['Aperture', 'three inches']],
      buttons: [{ label: 'Look through it', action: look }],
    };
  }

  return { group: root, card, eye };
}
