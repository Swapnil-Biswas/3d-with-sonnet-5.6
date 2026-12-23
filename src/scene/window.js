import * as THREE from 'three';
import { mesh, group, rbox, projectUV, extrude, torus, cylinder, hitProxy, mergeGeometries } from '../core/geometry.js';
import { NOISE_2D } from '../materials/glsl.js';
import { makeCanvas } from '../materials/bake.js';
import { Spring, clamp } from '../core/util.js';
import { WINDOW, WINDOW_TOP, WALL_Z, WALL_DEPTH } from './layout.js';
import { createSnow } from './outside.js';

const FRAME = 0.26;

function frostTexture(baker) {
  return baker.bake(
    NOISE_2D + /* glsl */ `
    // Fern like ice grows outward from scattered seeds.
    float ferns(vec2 uv, float cells, float shift) {
      vec2 p = uv * cells + shift;
      vec2 i = floor(p);
      float best = 0.0;
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec2 cell = i + vec2(float(x), float(y));
          vec2 wrapped = mod(cell, cells);
          vec2 site = cell + hash22(wrapped + shift);
          vec2 d = p - site;
          float r = length(d);
          float a = atan(d.y, d.x) / 6.2831853 + 0.5;
          float spokes = 7.0 + floor(hash12(wrapped + 3.0) * 5.0);
          float bend = pnoise(vec2(a * spokes * 2.0, r * 3.0), vec2(spokes * 2.0, 64.0));
          float arm = abs(fract(a * spokes + bend * 0.5 + r * 0.45) - 0.5) * 2.0;
          float barbs = abs(fract(r * 9.0 - arm * 2.2) - 0.5) * 2.0;
          float body = smoothstep(0.55, 0.02, arm) + smoothstep(0.35, 0.0, barbs) * smoothstep(0.95, 0.2, arm) * 0.8;
          float fade = smoothstep(1.25, 0.1, r);
          best = max(best, body * fade);
        }
      }
      return best;
    }
    void main() {
      float f = ferns(vUv, 6.0, 0.0) * 0.85 + ferns(vUv, 13.0, 3.7) * 0.5;
      float grain = pfbm(vUv, vec2(70.0), 4);
      float cloud = pfbm(vUv + 0.3, vec2(5.0), 5);
      gl_FragColor = vec4(clamp(f * (0.6 + grain * 0.8), 0.0, 1.0), cloud, grain, 1.0);
    }`,
    { width: 1024 },
  );
}

function frostMaterial(frost, mask) {
  return new THREE.ShaderMaterial({
    uniforms: {
      frost: { value: frost },
      mask: { value: mask },
      region: { value: new THREE.Vector4(1, 1, 0, 0) },
      openness: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D frost;
      uniform sampler2D mask;
      uniform vec4 region;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vec2 uv = vUv * region.xy + region.zw;
        vec4 f = texture2D(frost, uv * vec2(0.55, 0.9));
        float wiped = texture2D(mask, vUv).r;
        // Ice gathers in the corners and along the lower rail.
        vec2 q = abs(vUv - vec2(0.5, 0.56)) * vec2(2.0, 1.85);
        float edge = smoothstep(0.5, 1.2, length(q * q) * 0.85 + (f.g - 0.5) * 1.1 + smoothstep(0.32, 0.0, vUv.y) * 0.6);
        float ice = edge * (0.22 + f.r * 0.95 + f.b * 0.22);
        ice *= 1.0 - smoothstep(0.05, 0.75, wiped + (f.b - 0.5) * 0.3);
        float facing = abs(dot(normalize(vN), normalize(vView)));
        float sheen = pow(1.0 - facing, 4.0);
        vec3 iceColor = mix(vec3(0.085, 0.125, 0.23), vec3(0.34, 0.42, 0.6), f.r);
        // Faint warm reflection of the lamp on the glass.
        float glint = exp(-pow((vUv.x + vUv.y * 0.35 - 0.92) * 9.0, 2.0));
        vec3 color = iceColor + vec3(0.09, 0.05, 0.02) * glint;
        float alpha = clamp(ice * 0.82 + 0.025 + sheen * 0.25 + glint * 0.035, 0.0, 0.93);
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** A canvas the visitor can scrub to clear the frost. It slowly freezes over again. */
function wipeMask(baker, w = 256, h = 512) {
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const texture = baker.fromCanvas(canvas, { srgb: false });
  let last = null;
  let coverage = 0;
  return {
    texture,
    dab(u, v, radius = 34) {
      const x = u * w;
      const y = (1 - v) * h;
      const stamp = (px, py) => {
        const g = ctx.createRadialGradient(px, py, radius * 0.25, px, py, radius);
        g.addColorStop(0, 'rgba(255,255,255,0.75)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
      };
      if (last) {
        const d = Math.hypot(x - last[0], y - last[1]);
        const steps = Math.min(24, Math.ceil(d / (radius * 0.3)));
        for (let i = 1; i <= steps; i++) stamp(last[0] + ((x - last[0]) * i) / steps, last[1] + ((y - last[1]) * i) / steps);
      } else stamp(x, y);
      last = [x, y];
      coverage = 1;
      texture.needsUpdate = true;
    },
    lift() {
      last = null;
    },
    regrow() {
      if (coverage <= 0) return;
      ctx.fillStyle = 'rgba(0,0,0,0.02)';
      ctx.fillRect(0, 0, w, h);
      coverage -= 0.004;
      texture.needsUpdate = true;
      if (coverage <= 0) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
      }
    },
  };
}

export function createWindow({ scene, materials, baker, interaction, audio }) {
  const root = group(scene);
  root.name = 'window';
  const half = WINDOW.width / 2;
  const frost = frostTexture(baker);
  const z = WALL_Z - WALL_DEPTH + 0.22;
  const wood = materials.walnutSatin;

  // Deep wooden lining that follows the arch.
  const lining = new THREE.Shape();
  lining.moveTo(-half, WINDOW.bottom);
  lining.lineTo(-half, WINDOW.spring);
  lining.absarc(0, WINDOW.spring, half, Math.PI, 0, true);
  lining.lineTo(half, WINDOW.bottom);
  lining.closePath();
  const inner = new THREE.Path();
  const hi = half - FRAME;
  inner.moveTo(-hi, WINDOW.bottom + FRAME);
  inner.lineTo(-hi, WINDOW.spring);
  inner.absarc(0, WINDOW.spring, hi, Math.PI, 0, true);
  inner.lineTo(hi, WINDOW.bottom + FRAME);
  inner.closePath();
  lining.holes.push(inner);
  const liningGeometry = projectUV(extrude(lining, WALL_DEPTH + 0.12, 0.05, 48, 2), 5);
  mesh(liningGeometry, wood, { parent: root, pos: [WINDOW.x, 0, WALL_Z - WALL_DEPTH / 2 + 0.02] });

  // Moulded architrave around the opening.
  const trim = new THREE.Shape();
  const to = half + 0.55;
  trim.moveTo(-to, WINDOW.bottom);
  trim.lineTo(-to, WINDOW.spring);
  trim.absarc(0, WINDOW.spring, to, Math.PI, 0, true);
  trim.lineTo(to, WINDOW.bottom);
  trim.lineTo(half - 0.02, WINDOW.bottom);
  trim.lineTo(half - 0.02, WINDOW.spring);
  trim.absarc(0, WINDOW.spring, half - 0.02, 0, Math.PI, false);
  trim.lineTo(-half + 0.02, WINDOW.bottom);
  trim.closePath();
  mesh(projectUV(extrude(trim, 0.34, 0.12, 48, 4), 5), wood, { parent: root, pos: [WINDOW.x, 0, WALL_Z + 0.14], cast: false });

  const sill = projectUV(rbox(WINDOW.width + 1.6, 0.34, 1.15, 0.1), 5);
  mesh(sill, wood, { parent: root, pos: [WINDOW.x, WINDOW.bottom - 0.08, WALL_Z + 0.22] });
  const apron = projectUV(rbox(WINDOW.width + 1.1, 0.5, 0.2, 0.06), 5);
  mesh(apron, wood, { parent: root, pos: [WINDOW.x, WINDOW.bottom - 0.48, WALL_Z + 0.1], cast: false });
  // Snow that has settled on the outer ledge.
  const snowMaterial = new THREE.MeshStandardMaterial({ color: '#dfe8ff', roughness: 0.85, emissive: '#1b2a4a', emissiveIntensity: 0.5 });
  const drift = new THREE.CapsuleGeometry(0.22, WINDOW.width - 1.2, 6, 16);
  drift.rotateZ(Math.PI / 2);
  mesh(drift, snowMaterial, { parent: root, pos: [WINDOW.x, WINDOW.bottom + FRAME - 0.02, WALL_Z - WALL_DEPTH + 0.02], scale: [1, 0.55, 1], cast: false });

  // Transom bar separating the casements from the fanlight.
  mesh(projectUV(rbox(WINDOW.width - FRAME * 2, 0.3, 0.3, 0.06), 5), wood, { parent: root, pos: [WINDOW.x, WINDOW.spring, z] });

  const casementWidth = hi;
  const casementHeight = WINDOW.spring - 0.15 - (WINDOW.bottom + FRAME);
  const casements = [];
  const masks = [];
  const glassParts = [];

  for (const side of [-1, 1]) {
    const hinge = group(root, [WINDOW.x + side * hi, WINDOW.bottom + FRAME, z]);
    const leaf = group(hinge, [(-side * casementWidth) / 2, casementHeight / 2, 0]);
    const bars = [];
    const stile = 0.22;
    for (const sx of [-1, 1]) {
      const g = rbox(stile, casementHeight, 0.2, 0.04, 2);
      g.translate(sx * (casementWidth / 2 - stile / 2), 0, 0);
      bars.push(g);
    }
    for (const sy of [-1, 1]) {
      const g = rbox(casementWidth - stile * 2, stile, 0.2, 0.04, 2);
      g.translate(0, sy * (casementHeight / 2 - stile / 2), 0);
      bars.push(g);
    }
    const v = rbox(0.08, casementHeight - stile * 2, 0.12, 0.02, 2);
    bars.push(v);
    for (const k of [-1, 1]) {
      const h = rbox(casementWidth - stile * 2, 0.08, 0.12, 0.02, 2);
      h.translate(0, (k * (casementHeight - stile * 2)) / 6, 0);
      bars.push(h);
    }
    mesh(projectUV(mergeGeometries(bars), 4), wood, { parent: leaf });

    const mask = wipeMask(baker);
    const glassMaterial = frostMaterial(frost, mask.texture);
    glassMaterial.uniforms.region.value.set(0.8, 1, side < 0 ? 0 : 0.47, 0);
    const pane = mesh(new THREE.PlaneGeometry(casementWidth - 0.3, casementHeight - 0.3), glassMaterial, { parent: leaf, cast: false, receive: false });
    pane.renderOrder = 3;
    pane.userData.noHighlight = true;
    masks.push(mask);
    glassParts.push(pane);
    casements.push({ hinge, side });

    // Brass hinges.
    for (const hy of [0.7, casementHeight - 0.7]) {
      mesh(cylinder(0.07, 0.07, 0.42, 12), materials.brassAged, { parent: hinge, pos: [0, hy, 0.12] });
    }
  }

  // Fanlight with radiating glazing bars.
  const fanMask = wipeMask(baker, 256, 128);
  const fanMaterial = frostMaterial(frost, fanMask.texture);
  fanMaterial.uniforms.region.value.set(1.2, 0.6, 0.2, 0.3);
  const fanShape = new THREE.Shape();
  fanShape.moveTo(-hi, 0.1);
  fanShape.absarc(0, 0.1, hi, Math.PI, 0, true);
  fanShape.closePath();
  const fanGeometry = new THREE.ShapeGeometry(fanShape, 48);
  const fanUv = fanGeometry.attributes.uv;
  for (let i = 0; i < fanUv.count; i++) fanUv.setXY(i, (fanUv.getX(i) + hi) / (hi * 2), fanUv.getY(i) / (hi + 0.1));
  const fan = mesh(fanGeometry, fanMaterial, { parent: root, pos: [WINDOW.x, WINDOW.spring, z], cast: false, receive: false });
  fan.renderOrder = 3;
  fan.userData.noHighlight = true;
  const spokes = [];
  for (const a of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
    const g = rbox(hi - 1.3, 0.09, 0.14, 0.02, 2);
    g.translate(1.3 + (hi - 1.3) / 2, 0, 0);
    g.rotateZ(a);
    spokes.push(g);
  }
  const hub = torus(1.3, 0.06, 10, 48, Math.PI);
  spokes.push(projectUV(hub.index ? hub.toNonIndexed() : hub, 4));
  mesh(projectUV(mergeGeometries(spokes.map((g) => (g.index ? g.toNonIndexed() : g))), 4), wood, { parent: root, pos: [WINDOW.x, WINDOW.spring + 0.1, z] });

  // Latch on the meeting stiles.
  const latch = group(casements[1].hinge, [-casementWidth + 0.14, casementHeight * 0.42, 0.14]);
  const handle = group(latch);
  mesh(cylinder(0.13, 0.15, 0.1, 24).rotateX(Math.PI / 2), materials.brass, { parent: latch });
  mesh(rbox(0.11, 0.7, 0.09, 0.04), materials.brass, { parent: handle, pos: [0, -0.28, 0.11] });
  mesh(new THREE.SphereGeometry(0.11, 24, 16), materials.brassPolished, { parent: handle, pos: [0, -0.66, 0.13] });
  const latchHit = hitProxy(new THREE.BoxGeometry(0.8, 1.4, 0.6), latch, [0, -0.3, 0.2]);

  // Snow that blows in when the casements are open.
  const indoorSnow = createSnow({
    count: 260,
    bounds: { min: new THREE.Vector3(WINDOW.x - 3.2, -1, WALL_Z - 0.5), max: new THREE.Vector3(WINDOW.x + 4.2, 9, WALL_Z + 6) },
    size: 0.07,
    opacity: 0,
    speed: 0.8,
  });
  root.add(indoorSnow);

  const openSpring = new Spring(0, 22, 7.5);
  let open = false;
  let openAmount = 0;
  let time = 0;
  let regrowTimer = 0;
  const listeners = [];
  const latchSpring = new Spring(0, 160, 16);

  function setOpen(value) {
    if (value === open) return;
    open = value;
    latchSpring.target = open ? 1 : 0;
    openSpring.target = open ? 1 : 0;
    audio.creak();
    audio.brass(0.8, 0.6);
    for (const fn of listeners) fn(open);
  }

  interaction.register({
    object: latch,
    station: 'window',
    direct: true,
    label: () => (open ? 'Close the window' : 'Open the window'),
    onClick: () => setOpen(!open),
  });

  // Scrub the glass to clear the frost.
  function registerGlass(pane, mask) {
    const dab = (hit) => {
      if (hit?.uv) mask.dab(hit.uv.x, hit.uv.y);
    };
    let squeak = 0;
    interaction.register({
      object: pane,
      station: 'window',
      stationLabel: 'The window',
      label: 'Drag to wipe the frost',
      cursor: 'crosshair',
      highlight: new THREE.Group(),
      onDragStart: (_, hit) => dab(hit),
      onDrag: (e) => {
        const ray = e.ray();
        const caster = new THREE.Raycaster(ray.origin, ray.direction);
        const hits = caster.intersectObject(pane, false);
        if (hits[0]) dab(hits[0]);
        squeak += Math.hypot(e.dx, e.dy);
        if (squeak > 60) {
          squeak = 0;
          audio.scratch(0.6);
        }
      },
      onDragEnd: () => mask.lift(),
      onClick: (hit) => {
        dab(hit);
        mask.lift();
      },
    });
  }
  glassParts.forEach((pane, i) => registerGlass(pane, masks[i]));
  registerGlass(fan, fanMask);

  return {
    group: root,
    latchHit,
    setOpen,
    toggle: () => setOpen(!open),
    onToggle: (fn) => listeners.push(fn),
    get open() {
      return open;
    },
    /** 0 closed .. 1 fully open, used to drive wind everywhere in the room. */
    get amount() {
      return openAmount;
    },
    update(dt, pixel) {
      time += dt;
      openAmount = clamp(openSpring.step(dt), 0, 1.15);
      for (const { hinge, side } of casements) hinge.rotation.y = side * openAmount * 1.45;
      handle.rotation.z = latchSpring.step(dt) * 1.5;
      regrowTimer += dt;
      if (regrowTimer > 0.1) {
        regrowTimer = 0;
        for (const m of [...masks, fanMask]) m.regrow();
      }
      indoorSnow.material.uniforms.time.value = time;
      indoorSnow.material.uniforms.opacity.value = openAmount * 0.75;
      indoorSnow.material.uniforms.wind.value = 1.6;
      indoorSnow.material.uniforms.pixel.value = pixel;
      indoorSnow.visible = openAmount > 0.02;
    },
    focusTarget: [WINDOW.x, (WINDOW.bottom + WINDOW_TOP) / 2, WALL_Z],
  };
}
