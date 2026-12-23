import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, DEG } from './util.js';

export { mergeGeometries };

/** Box projected UVs so wood grain and leather keep one texel density everywhere. */
export function projectUV(geometry, tile = 4, offset = [0, 0]) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i));
    const ay = Math.abs(nor.getY(i));
    const az = Math.abs(nor.getZ(i));
    let u;
    let v;
    if (ay >= ax && ay >= az) {
      u = x;
      v = z;
    } else if (az >= ax) {
      u = x;
      v = y;
    } else {
      u = z;
      v = y;
    }
    uv[i * 2] = u / tile + offset[0];
    uv[i * 2 + 1] = v / tile + offset[1];
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

export function scaleUV(geometry, sx, sy = sx) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  uv.needsUpdate = true;
  return geometry;
}

export function rbox(w, h, d, radius = 0.05, segments = 3) {
  return new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
}

/** Lathe a profile of [radius, y] pairs, keeping crisp edges at sharp corners. */
export function lathe(profile, segments = 72, crease = 32) {
  const limit = Math.cos(crease * DEG);
  const runs = [];
  let run = [profile[0]];
  for (let i = 1; i < profile.length; i++) {
    run.push(profile[i]);
    if (i < profile.length - 1) {
      const ax = profile[i][0] - profile[i - 1][0];
      const ay = profile[i][1] - profile[i - 1][1];
      const bx = profile[i + 1][0] - profile[i][0];
      const by = profile[i + 1][1] - profile[i][1];
      const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
      if (cos < limit) {
        runs.push(run);
        run = [profile[i]];
      }
    }
  }
  runs.push(run);
  const parts = runs
    .filter((r) => r.length > 1)
    .map((r) => new THREE.LatheGeometry(r.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y)), segments));
  return parts.length === 1 ? parts[0] : mergeGeometries(parts);
}

export function cylinder(r1, r2, h, segments = 32, open = false) {
  return new THREE.CylinderGeometry(r1, r2, h, segments, 1, open);
}

export function torus(radius, tube, radial = 16, tubular = 96, arc = TAU) {
  return new THREE.TorusGeometry(radius, tube, radial, tubular, arc);
}

export function tube(points, radius, segments = 64, radial = 10, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))), closed, 'centripetal');
  return new THREE.TubeGeometry(curve, segments, radius, radial, closed);
}

/** A clock style spur gear lying flat (axis = y). */
export function gear({ teeth = 24, radius = 1, depth = 0.09, thickness = 0.1, hole = 0.08, spokes = 5, bevel = 0.012 }) {
  const shape = new THREE.Shape();
  const step = TAU / teeth;
  const root = radius - depth;
  const at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [at(root, a), at(radius - depth * 0.35, a + step * 0.12), at(radius, a + step * 0.24), at(radius, a + step * 0.46), at(radius - depth * 0.35, a + step * 0.58), at(root, a + step * 0.7)];
    if (i === 0) shape.moveTo(...pts[0]);
    else shape.lineTo(...pts[0]);
    for (let k = 1; k < pts.length; k++) shape.lineTo(...pts[k]);
  }
  shape.closePath();

  const bore = new THREE.Path();
  bore.absarc(0, 0, hole, 0, TAU, true);
  shape.holes.push(bore);

  const inner = Math.max(hole * 2.2, radius * 0.24);
  const outer = root - Math.max(0.05, radius * 0.14);
  if (spokes > 0 && outer - inner > 0.06) {
    const gap = 0.16;
    for (let s = 0; s < spokes; s++) {
      const a0 = (s / spokes) * TAU + gap;
      const a1 = ((s + 1) / spokes) * TAU - gap;
      const h = new THREE.Path();
      h.absarc(0, 0, outer, a0, a1, false);
      h.absarc(0, 0, inner, a1 - gap * 0.5, a0 + gap * 0.5, true);
      h.closePath();
      shape.holes.push(h);
    }
  }

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.6,
    bevelOffset: -bevel * 0.6,
    bevelSegments: 1,
    curveSegments: 24,
  });
  geometry.translate(0, 0, -(thickness - bevel * 2) / 2);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

export function extrude(shape, depth, bevel = 0.04, curveSegments = 32, bevelSegments = 3) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments,
    curveSegments,
  });
  geometry.translate(0, 0, -depth / 2 + bevel);
  return geometry;
}

export function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function mesh(geometry, material, { cast = true, receive = true, pos, rot, scale, parent, name } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = cast;
  m.receiveShadow = receive;
  if (pos) m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  if (scale) m.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
  if (name) m.name = name;
  parent?.add(m);
  return m;
}

export function group(parent, pos, rot) {
  const g = new THREE.Group();
  if (pos) g.position.set(...pos);
  if (rot) g.rotation.set(...rot);
  parent?.add(g);
  return g;
}

/** Invisible volume that makes small or thin objects easy to grab. */
export function hitProxy(geometry, parent, pos) {
  const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  m.visible = false;
  m.userData.hitProxy = true;
  m.userData.noHighlight = true;
  if (pos) m.position.set(...pos);
  parent?.add(m);
  return m;
}
