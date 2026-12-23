import * as THREE from 'three';
import { mesh, group, rbox, projectUV, lathe, torus, cylinder, mergeGeometries } from '../core/geometry.js';
import { mulberry32 } from '../core/util.js';
import { FLOOR_Y, WALL_Z } from './layout.js';

const SHELF = { x0: 6.1, x1: 17.6, depth: 2.1, top: 13.2 };
const LEVELS = [FLOOR_Y + 1.2, -3.4, 0.6, 4.55, 8.5];

const LEATHERS = ['#5b1c16', '#1c3a2e', '#1b2947', '#6a4524', '#2b211c', '#7a5a30', '#43161c', '#32402a', '#8a6b45', '#24313d'];

export function createBookshelf({ scene, materials }) {
  const root = group(scene);
  root.name = 'bookshelf';
  const rand = mulberry32(1234);
  const width = SHELF.x1 - SHELF.x0;
  const cx = (SHELF.x0 + SHELF.x1) / 2;
  const z = WALL_Z + SHELF.depth / 2;

  // Carcass.
  const parts = [];
  const add = (w, h, d, x, y, zz) => {
    const g = rbox(w, h, d, 0.06, 2);
    projectUV(g, 7);
    g.translate(x, y, zz);
    parts.push(g);
  };
  const height = SHELF.top - FLOOR_Y;
  for (const x of [SHELF.x0 + 0.17, cx + 0.4, SHELF.x1 - 0.17]) add(0.34, height, SHELF.depth, x, FLOOR_Y + height / 2, z);
  for (const y of LEVELS) add(width, 0.28, SHELF.depth, cx, y - 0.14, z);
  add(width + 0.5, 0.5, SHELF.depth + 0.3, cx, SHELF.top + 0.2, z + 0.1);
  add(width + 0.8, 0.22, SHELF.depth + 0.5, cx, SHELF.top + 0.55, z + 0.15);
  for (const y of LEVELS.slice(1)) add(width, 0.12, 0.1, cx, y - 0.14, WALL_Z + SHELF.depth + 0.01);
  mesh(mergeGeometries(parts), materials.walnutSatin, { parent: root });
  mesh(new THREE.PlaneGeometry(width, height), materials.ebony, { parent: root, pos: [cx, FLOOR_Y + height / 2, WALL_Z + 0.05], cast: false });

  // Books: one instanced body, one instanced set of gilt bands.
  const bodies = [];
  const bands = [];
  const labels = [];
  const dummy = new THREE.Object3D();
  const bays = [
    [SHELF.x0 + 0.38, cx + 0.2],
    [cx + 0.6, SHELF.x1 - 0.38],
  ];
  const reserved = [];
  for (let level = 0; level < LEVELS.length; level++) {
    for (let bay = 0; bay < 2; bay++) {
      const y = LEVELS[level];
      let x = bays[bay][0];
      const end = bays[bay][1];
      // Leave a niche for curios here and there.
      const niche = (level === 3 && bay === 0) || (level === 2 && bay === 1) || (level === 4 && bay === 1);
      const nicheStart = niche ? x + (end - x) * (0.25 + rand() * 0.2) : Infinity;
      while (x < end - 0.25) {
        if (x > nicheStart && !reserved.some((r) => r.level === level && r.bay === bay)) {
          reserved.push({ level, bay, x: x + 1.0, y });
          x += 2.1;
          continue;
        }
        const w = 0.2 + rand() * rand() * 0.42;
        if (x + w > end) break;
        const h = 2.05 + rand() * 1.25;
        const d = 1.25 + rand() * 0.3;
        const lean = rand() < 0.04 && x + w + 0.7 < end ? 0.22 + rand() * 0.12 : 0;
        const offset = lean ? Math.sin(lean) * h * 0.5 : 0;
        dummy.position.set(x + w / 2 + offset, y + (h / 2) * Math.cos(lean), WALL_Z + SHELF.depth - d / 2 - 0.12 - rand() * 0.16);
        dummy.rotation.set(0, 0, lean ? -lean : 0);
        dummy.scale.set(w, h, d);
        dummy.updateMatrix();
        const color = new THREE.Color(LEATHERS[Math.floor(rand() * LEATHERS.length)]).multiplyScalar(0.75 + rand() * 0.6);
        bodies.push({ m: dummy.matrix.clone(), color });
        const style = Math.floor(rand() * 3);
        const rows = style === 0 ? [0.36, 0.42, -0.36, -0.42] : style === 1 ? [0.3, -0.3] : [0.4, 0.34, 0.1, -0.4];
        for (const r of rows) {
          const b = new THREE.Object3D();
          b.position.set(0, r, 0.5);
          b.scale.set(1.04, 0.012, 0.012);
          b.updateMatrix();
          bands.push(dummy.matrix.clone().multiply(b.matrix));
        }
        if (rand() < 0.55) {
          const l = new THREE.Object3D();
          l.position.set(0, 0.2, 0.502);
          l.scale.set(0.82, 0.11, 0.004);
          l.updateMatrix();
          labels.push({ m: dummy.matrix.clone().multiply(l.matrix), color: new THREE.Color(rand() < 0.5 ? '#3a0f0c' : '#14110c') });
        }
        x += w + (lean ? Math.sin(lean) * h + 0.02 : 0.015);
      }
    }
  }

  const bookGeometry = rbox(1, 1, 1, 0.07, 2);
  const bookMaterial = materials.leatherBrown.clone();
  bookMaterial.color.set('#ffffff');
  bookMaterial.roughness = 0.75;
  const books = new THREE.InstancedMesh(bookGeometry, bookMaterial, bodies.length);
  bodies.forEach((b, i) => {
    books.setMatrixAt(i, b.m);
    books.setColorAt(i, b.color);
  });
  books.castShadow = books.receiveShadow = true;
  root.add(books);
  const gilt = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), materials.gold, bands.length);
  bands.forEach((m, i) => gilt.setMatrixAt(i, m));
  root.add(gilt);
  const plates = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6 }), labels.length);
  labels.forEach((l, i) => {
    plates.setMatrixAt(i, l.m);
    plates.setColorAt(i, l.color);
  });
  root.add(plates);

  // Curios in the niches: a jar, an armillary sphere and a vase.
  const curios = [jar, armillary, vase];
  reserved.slice(0, 3).forEach((spot, i) => {
    const holder = group(root, [spot.x, spot.y, WALL_Z + SHELF.depth * 0.6]);
    curios[i % curios.length](holder, materials);
  });

  // A stack of folios lying flat on the top shelf.
  let sy = LEVELS[2];
  for (let i = 0; i < 3; i++) {
    const h = 0.32 - i * 0.04;
    mesh(rbox(2.3 - i * 0.25, h, 1.5 - i * 0.1, 0.07, 2), i % 2 ? materials.leatherRed : materials.leatherBlue, {
      parent: root,
      pos: [SHELF.x1 - 1.9 + i * 0.07, sy + h / 2 + 0.001, WALL_Z + 1.05],
      rot: [0, (rand() - 0.5) * 0.16, 0],
    });
    sy += h;
  }
  return { group: root };
}

function jar(parent, materials) {
  const glaze = new THREE.MeshPhysicalMaterial({ color: '#2b4a5c', roughness: 0.18, clearcoat: 1 });
  mesh(lathe([[0, 0], [0.45, 0], [0.62, 0.3], [0.68, 0.9], [0.55, 1.35], [0.32, 1.55], [0.36, 1.68], [0, 1.68]], 40), glaze, { parent });
  mesh(lathe([[0, 1.68], [0.4, 1.68], [0.36, 1.84], [0.14, 1.92], [0.12, 2.04], [0, 2.08]], 32), materials.brass, { parent });
}

function armillary(parent, materials) {
  mesh(lathe([[0, 0], [0.55, 0], [0.5, 0.1], [0.18, 0.2], [0.09, 0.6], [0.14, 0.72], [0, 0.74]], 32), materials.ebony, { parent });
  const core = group(parent, [0, 1.5, 0]);
  const rings = [
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
    [0, Math.PI / 2, 0],
    [Math.PI / 2 - 0.41, 0, 0],
    [0.35, 0.8, 0],
  ];
  rings.forEach((r, i) => mesh(torus(0.78 - i * 0.025, 0.03, 8, 64), i === 3 ? materials.gold : materials.brass, { parent: core, rot: r }));
  mesh(new THREE.SphereGeometry(0.2, 24, 16), materials.brassPolished, { parent: core });
  mesh(cylinder(0.02, 0.02, 1.9, 8), materials.brass, { parent: core, rot: [0, 0, 0.41] });
}

function vase(parent, materials) {
  const clay = new THREE.MeshPhysicalMaterial({ color: '#7a3b22', roughness: 0.4, clearcoat: 0.4 });
  mesh(lathe([[0, 0], [0.3, 0], [0.55, 0.45], [0.52, 0.85], [0.2, 1.35], [0.17, 1.8], [0.28, 2.05], [0.22, 2.06], [0, 2.0]], 40), clay, { parent });
  mesh(torus(0.2, 0.035, 8, 40), materials.gold, { parent, pos: [0, 1.62, 0], rot: [Math.PI / 2, 0, 0] });
}
