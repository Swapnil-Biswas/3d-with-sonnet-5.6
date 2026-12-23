import * as THREE from 'three';
import { SERIF, SCRIPT } from '../materials/canvas.js';
import { TAU } from '../core/util.js';

/**
 * A photograph with a long exposure. The room holds still while many slightly
 * different frames are averaged together, each one with the lens aperture, the
 * lamp filament, the flame and the sky placed a little differently, and with a
 * small light standing where the lamp's and candle's light would bounce. The
 * sum has true soft shadows, coloured light thrown back off the desk and the
 * shallow focus of a real lens.
 */

function halton(index, base) {
  let f = 1;
  let r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
}

export function createLongExposure({ engine, scene, ui, interaction, rig, lamp, candle, lighting, audio, canvas, dateLine }) {
  const total = { high: 240, medium: 160, low: 96 }[engine.quality.tier];
  const camera = engine.camera;

  // Lights that only exist while the shutter is open.
  const dome = new THREE.DirectionalLight('#ffffff', 0.5);
  dome.castShadow = true;
  Object.assign(dome.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 2, far: 80 });
  dome.shadow.mapSize.setScalar(engine.quality.tier === 'low' ? 1024 : 2048);
  dome.shadow.bias = -0.0005;
  dome.shadow.normalBias = 0.05;
  dome.shadow.radius = 2;
  const thrown = [new THREE.PointLight('#000000', 0, 18, 2), new THREE.PointLight('#000000', 0, 12, 2)];
  const added = [dome, dome.target, ...thrown];

  const warm = new THREE.Color('#ffc995');
  const cool = new THREE.Color('#8ea6e6');
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const direction = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const tint = new THREE.Color();

  let state = 'off';
  let waited = 0;
  let count = 0;
  let surfaces = [];
  let base = null;
  let save = false;
  let run = 0;

  function collectSurfaces() {
    const list = [];
    const visit = (o) => {
      if (o.userData.noPick || !o.visible) return;
      if (o.isMesh && !o.userData.isHighlight && o.material?.isMeshStandardMaterial && !o.material.transparent) list.push(o);
      for (const c of o.children) visit(c);
    };
    visit(scene);
    return list;
  }

  /** Stands a small light where one ray from a lamp first lands. */
  function bounce(source, out, strength) {
    ray.set(source.getWorldPosition(origin), direction);
    ray.far = 30;
    const hit = source.intensity > 0.01 ? ray.intersectObjects(surfaces, false)[0] : null;
    if (!hit?.face) {
      out.intensity = 0;
      return;
    }
    const material = Array.isArray(hit.object.material) ? hit.object.material[0] : hit.object.material;
    tint.set(material.userData.bounce ?? (material.map ? '#7a6a55' : material.color));
    normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    if (normal.dot(direction) > 0) normal.negate();
    out.position.copy(hit.point).addScaledVector(normal, 0.8);
    out.color.copy(source.color).multiply(tint);
    out.intensity = source.intensity * strength;
  }

  function randomInBall(k, a, b, c, radius, out) {
    const r = Math.cbrt(halton(k, a)) * radius;
    const z = halton(k, b) * 2 - 1;
    const t = halton(k, c) * TAU;
    const s = Math.sqrt(1 - z * z);
    return out.set(r * s * Math.cos(t), r * z, r * s * Math.sin(t));
  }

  /** Sets the stage for one more sliver of the exposure. */
  function sample(k) {
    // the lens: a different point of the aperture, aimed to keep the focus plane still
    const r = Math.sqrt(halton(k, 2)) * base.aperture;
    const a = halton(k, 3) * TAU;
    const dx = r * Math.cos(a);
    const dy = r * Math.sin(a);
    camera.position.copy(base.position).addScaledVector(right, dx).addScaledVector(up, dy);
    const w = engine.width;
    const h = engine.height;
    const f = h / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const jx = (halton(k, 5) - 0.5) / engine.dpr;
    const jy = (halton(k, 7) - 0.5) / engine.dpr;
    camera.setViewOffset(w, h, base.shift - (dx * f) / base.distance + jx, base.lift + (dy * f) / base.distance + jy, w, h);
    camera.updateMatrixWorld();

    // soft shadows: the sources have size
    const offset = new THREE.Vector3();
    lamp.spot.position.copy(base.lamp).add(randomInBall(k, 11, 13, 17, 0.2, offset));
    candle.light.position.copy(base.candle).add(randomInBall(k, 19, 23, 29, 0.07, offset));
    lighting.moon.position.copy(base.moon).add(randomInBall(k, 31, 37, 41, 0.5, offset));

    // the whole sky and room as one more source, one direction at a time
    const y = 0.28 + 0.72 * halton(k, 43);
    const t = halton(k, 47) * TAU;
    const s = Math.sqrt(1 - y * y);
    dome.position.set(Math.cos(t) * s * 36, y * 36, Math.sin(t) * s * 36);
    dome.color.copy(cool).lerp(warm, THREE.MathUtils.smoothstep(Math.sin(t), -0.5, 0.6));

    // light thrown back from whatever the lamp and the candle strike
    const cone = lamp.spot.angle * 0.95;
    lamp.spot.target.getWorldPosition(direction).sub(lamp.spot.getWorldPosition(origin)).normalize();
    right.set(1, 0, 0).applyQuaternion(base.quaternion);
    const side = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 0, 1)).normalize();
    const other = new THREE.Vector3().crossVectors(direction, side);
    const spread = Math.acos(1 - halton(k, 53) * (1 - Math.cos(cone)));
    const turn = halton(k, 59) * TAU;
    direction.multiplyScalar(Math.cos(spread)).addScaledVector(side, Math.sin(spread) * Math.cos(turn)).addScaledVector(other, Math.sin(spread) * Math.sin(turn));
    bounce(lamp.spot, thrown[0], 0.085);
    const cy = halton(k, 61) * 1.3 - 1;
    const ct = halton(k, 67) * TAU;
    const cs = Math.sqrt(1 - cy * cy);
    direction.set(cs * Math.cos(ct), cy, cs * Math.sin(ct));
    bounce(candle.light, thrown[1], 0.12);

    for (const light of [lamp.spot, candle.light, lighting.moon, dome]) light.shadow.needsUpdate = true;
  }

  function open() {
    base = {
      position: camera.position.clone(),
      quaternion: camera.quaternion.clone(),
      shift: rig.shift,
      lift: rig.lift,
      distance: rig.distanceToFocus(),
      aperture: rig.distanceToFocus() * (rig.isOverview ? 0.0032 : 0.0065),
      lamp: lamp.spot.position.clone(),
      candle: candle.light.position.clone(),
      moon: lighting.moon.position.clone(),
      fill: lighting.fill.intensity,
      environment: scene.environmentIntensity,
    };
    right.set(1, 0, 0).applyQuaternion(base.quaternion);
    up.set(0, 1, 0).applyQuaternion(base.quaternion);
    surfaces = collectSurfaces();
    scene.add(...added);
    lighting.fill.intensity = base.fill * 0.5;
    scene.environmentIntensity = base.environment * 0.82;
  }

  /** Builds the shaders for the extra lights without stalling the page. */
  function compile() {
    const session = ++run;
    const renderer = engine.renderer;
    renderer.setRenderTarget(engine.composer.inputBuffer);
    const ready = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    ready.then(() => {
      if (session === run && state === 'compiling') state = 'ready';
    });
  }

  function restart() {
    count = 0;
    engine.renderPass.enabled = true;
    engine.ao.enabled = true;
    engine.accumulation.reset();
  }

  const noop = () => {};
  const still = { cursor: 'default', onDown: noop, onDrag: noop, onWheel: noop, onPinch: noop };

  const panel = {
    text: () =>
      state === 'preparing' || state === 'compiling' || state === 'ready'
        ? 'Preparing the plate. This takes a moment the first time.'
        : state === 'done'
          ? 'The plate is ready.'
          : `Exposing, ${count} of ${total}. The room holds still.`,
    progress: () => count / total,
    buttons: [
      { label: 'Keep the print', action: () => (save = true) },
      { label: 'Back to the room', action: () => stop() },
    ],
  };

  function start() {
    if (state !== 'off') return;
    state = 'preparing';
    waited = 0;
    count = 0;
    ui.hideCard();
    ui.hideTag();
    ui.showPhoto(panel);
    interaction.setOverride(still);
    audio.shutter();
  }

  function stop() {
    if (state === 'off') return;
    const opened = base;
    run++;
    state = 'off';
    save = false;
    if (opened) {
      scene.remove(...added);
      lamp.spot.position.copy(opened.lamp);
      candle.light.position.copy(opened.candle);
      lighting.moon.position.copy(opened.moon);
      lighting.fill.intensity = opened.fill;
      scene.environmentIntensity = opened.environment;
      for (const light of [lamp.spot, candle.light, lighting.moon]) light.shadow.needsUpdate = true;
      engine.accumulation.enabled = false;
      restart();
      engine.setPhoto(false);
      base = null;
    }
    ui.showPhoto(null);
    interaction.setOverride(null);
  }

  engine.onResize(() => {
    if (state === 'exposing' || state === 'done') {
      restart();
      state = 'exposing';
    }
  });

  /** Called once per frame before the picture is drawn. */
  function update(dt) {
    if (state === 'preparing') {
      waited += dt;
      // let the card slide away and the view come to rest
      if (waited > 1.1) {
        open();
        state = 'compiling';
        compile();
      }
    } else if (state === 'ready') {
      // change resolution inside a frame, so a blank canvas is never shown
      engine.setPhoto(true);
      engine.accumulation.enabled = true;
      restart();
      state = 'exposing';
      sample(++count);
    } else if (state === 'exposing') {
      if (count >= total) {
        state = 'done';
        engine.accumulation.hold = true;
        engine.renderPass.enabled = false;
        engine.ao.enabled = false;
        audio.shutter();
      } else {
        sample(++count);
      }
    }
  }

  /** Called straight after drawing, while the picture can still be read. */
  function capture() {
    if (!save || (state !== 'exposing' && state !== 'done')) return;
    save = false;
    const w = canvas.width;
    const h = canvas.height;
    const border = Math.round(Math.min(w, h) * 0.035);
    const foot = border * 4;
    const print = document.createElement('canvas');
    print.width = w + border * 2;
    print.height = h + border + foot;
    const ctx = print.getContext('2d');
    ctx.fillStyle = '#efe4cb';
    ctx.fillRect(0, 0, print.width, print.height);
    ctx.drawImage(canvas, border, border);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#2b1a0c';
    ctx.font = `${border * 2}px ${SCRIPT}`;
    ctx.fillText('The Longest Night', print.width / 2, h + border + foot * 0.4);
    ctx.font = `italic ${Math.round(border * 0.85)}px ${SERIF}`;
    ctx.fillText(dateLine, print.width / 2, h + border + foot * 0.78);
    print.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'the-longest-night.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    }, 'image/png');
    audio.switchClick();
  }

  return {
    start,
    stop,
    update,
    capture,
    get active() {
      return state !== 'off';
    },
    /** True once the room must not move. */
    get frozen() {
      return state !== 'off' && state !== 'preparing';
    },
    get state() {
      return state;
    },
    get samples() {
      return count;
    },
  };
}
