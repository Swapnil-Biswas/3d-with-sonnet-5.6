import * as THREE from 'three';
import { makeCanvas } from '../materials/bake.js';
import { SERIF, SMALL_CAPS, SCRIPT, paintParchment, paintBrushedBrass, wrapText, measureWrapped } from '../materials/canvas.js';
import { extrude, roundedRectShape, projectUV } from '../core/geometry.js';
import { createEnvironment } from '../scene/lighting.js';
import { damp, clamp, smooth, Spring, TAU } from '../core/util.js';

/**
 * The whole interface is made of objects: brass plates, parchment pinned to
 * walnut boards, enamel labels. It lives in its own scene where one unit is one
 * CSS pixel, drawn over the finished picture of the room.
 */

const RES = 2;
const INK = '#2b1a0c';

function draw2d(w, h, draw) {
  const [canvas, ctx] = makeCanvas(Math.ceil(w * RES), Math.ceil(h * RES));
  ctx.scale(RES, RES);
  draw(ctx, w, h);
  return canvas;
}

function texture(w, h, draw) {
  const t = new THREE.CanvasTexture(draw2d(w, h, draw));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Text or line art cut into brass: a bright lower lip under a dark groove. */
function cut(ctx, paint) {
  ctx.save();
  ctx.translate(0.7, 1.1);
  ctx.fillStyle = ctx.strokeStyle = 'rgba(255,240,196,0.75)';
  paint();
  ctx.restore();
  ctx.fillStyle = ctx.strokeStyle = 'rgba(46,27,6,0.95)';
  paint();
}

function circleShape(r) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, TAU, false);
  return s;
}

const ICONS = {
  sound(ctx, on) {
    ctx.beginPath();
    ctx.moveTo(-11, -4.5);
    ctx.lineTo(-6, -4.5);
    ctx.lineTo(1, -11);
    ctx.lineTo(1, 11);
    ctx.lineTo(-6, 4.5);
    ctx.lineTo(-11, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2;
    if (on) {
      for (const r of [6, 11]) {
        ctx.beginPath();
        ctx.arc(2, 0, r, -0.8, 0.8);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(5, -5);
      ctx.lineTo(13, 5);
      ctx.moveTo(13, -5);
      ctx.lineTo(5, 5);
      ctx.stroke();
    }
  },
  snow(ctx) {
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ctx.moveTo(0, 0);
      ctx.lineTo(c * 14, s * 14);
      for (const d of [-0.75, 0.75]) {
        ctx.moveTo(c * 8, s * 8);
        ctx.lineTo(c * 8 + Math.cos(a + d) * 5, s * 8 + Math.sin(a + d) * 5);
      }
    }
    ctx.stroke();
  },
  gear(ctx) {
    ctx.beginPath();
    const teeth = 9;
    for (let i = 0; i < teeth * 4; i++) {
      const a = (i / (teeth * 4)) * TAU;
      const r = i % 4 < 2 ? 14 : 10.5;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.moveTo(4.5, 0);
    ctx.arc(0, 0, 4.5, 0, TAU, true);
    ctx.fill('evenodd');
  },
  camera(ctx) {
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a + 1.95) * 6.2, Math.sin(a + 1.95) * 6.2);
    }
    ctx.stroke();
  },
  guide(ctx) {
    ctx.font = `34px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
  },
  back(ctx) {
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-11, 0);
    ctx.moveTo(-3, -8);
    ctx.lineTo(-11, 0);
    ctx.lineTo(-3, 8);
    ctx.stroke();
  },
  moon(ctx) {
    ctx.beginPath();
    ctx.arc(0, 0, 13, -Math.PI / 2, Math.PI / 2);
    ctx.quadraticCurveTo(9, 0, 0, -13);
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, TAU);
    ctx.stroke();
  },
  jupiter(ctx) {
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    for (const [y, x] of [[-6, 11.4], [-1.5, 12.8], [5, 12]]) {
      ctx.moveTo(-x, y);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(4, 2, 3.4, 2, 0, 0, TAU);
    ctx.fill();
  },
  saturn(ctx) {
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, TAU);
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 5, -0.35, 0, TAU);
    ctx.stroke();
  },
  orion(ctx) {
    ctx.lineWidth = 1;
    const stars = [[-9, -13, 2.6], [8, -11, 2], [-3, 1, 1.9], [0, -1, 1.9], [3, -3, 1.9], [-7, 13, 2], [10, 11, 2.8]];
    ctx.beginPath();
    for (const [a, b] of [[0, 2], [2, 3], [3, 4], [4, 1], [2, 5], [4, 6], [0, 1]]) {
      ctx.moveTo(stars[a][0], stars[a][1]);
      ctx.lineTo(stars[b][0], stars[b][1]);
    }
    ctx.stroke();
    for (const [x, y, r] of stars) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
  },
  sisters(ctx) {
    for (const [x, y, r] of [[2, 1, 4], [11, 4, 2.6], [-9, 3, 2.8], [-4, -7, 2.7], [-3, 9, 2.4], [-10, -10, 2.2], [11, -3, 1.6]]) {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const k = i % 2 ? r * 0.4 : r * 1.25;
        ctx.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
      }
      ctx.fill();
    }
  },
  power(ctx) {
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(-3, -3, 9, 0, TAU);
    ctx.moveTo(4, 4);
    ctx.lineTo(13, 13);
    ctx.moveTo(-7.5, -3);
    ctx.lineTo(1.5, -3);
    ctx.moveTo(-3, -7.5);
    ctx.lineTo(-3, 1.5);
    ctx.stroke();
  },
  close(ctx) {
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, -5);
    ctx.lineTo(5, 5);
    ctx.moveTo(5, -5);
    ctx.lineTo(-5, 5);
    ctx.stroke();
  },
};

export function createUI({ engine, materials, audio }) {
  const scene = engine.uiScene;
  scene.environment = createEnvironment(
    engine.renderer,
    [
      ['#ffe2b4', 2.4, [-5, 6, 7], [9, 5]],
      ['#fff4e0', 0.9, [3, 1, 10], [10, 7]],
      ['#ffb46a', 1.4, [9, -3, 3], [5, 7]],
      ['#8aa6e8', 0.8, [-9, -2, 1], [4, 8]],
      ['#2a1a10', 1, [0, -10, 2], [22, 14]],
    ],
    '#2b2018',
  );
  scene.environmentIntensity = 0.9;
  const key = new THREE.DirectionalLight('#ffedd0', 1.5);
  key.position.set(-350, 520, 700);
  scene.add(key, new THREE.HemisphereLight('#fff2df', '#4a3626', 1.0));

  const brassEdge = new THREE.MeshStandardMaterial({ color: '#c9a35e', metalness: 1, roughness: 0.3 });
  const wood = new THREE.MeshStandardMaterial({ map: materials.textures.woodAlbedo, color: '#c79a80', roughness: 0.42, metalness: 0 });

  const pointer = { x: 0, y: 0 };
  let width = engine.width;
  let height = engine.height;
  const tmp = new THREE.Vector3();

  // Only the blurred shadow lands on the canvas; the square that casts it sits far off to the side.
  const shadowTexture = texture(128, 128, (ctx) => {
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetX = 1000 * RES;
    ctx.fillStyle = '#000';
    ctx.fillRect(22 - 1000, 22, 84, 84);
  });

  function shadow(w, h, z, opacity = 0.7) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.42, h * 1.42), new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, opacity, depthWrite: false }));
    m.position.set(6, -10, z);
    m.raycast = () => {};
    return m;
  }

  /** Places something so that it lands on screen at (x, y) whatever its depth. */
  function place(object, x, y, z = 0, scale = 1) {
    const camera = engine.uiCamera.position.z;
    const k = (camera - z) / camera;
    object.position.set(x * k, y * k, z);
    object.scale.setScalar(scale * k);
  }

  function board(w, h, depth = 12, radius = 12) {
    const g = extrude(roundedRectShape(w, h, radius), depth, 3, 16, 3);
    projectUV(g, 460);
    return new THREE.Mesh(g, wood);
  }

  function screw(r = 4.5) {
    const g = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, TAU, 0, Math.PI / 2), brassEdge);
    head.rotation.x = Math.PI / 2;
    head.scale.y = 0.55;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(r * 1.5, r * 0.28, 1), new THREE.MeshStandardMaterial({ color: '#3a2a12', metalness: 0.8, roughness: 0.6 }));
    slot.position.z = r * 0.55;
    slot.rotation.z = Math.random() * Math.PI;
    g.add(head, slot);
    return g;
  }

  // ------------------------------------------------------------------ buttons
  const buttons = new Set();

  function button({ w, h = w, round = false, paint, onClick, pitch = 1 }) {
    const group = new THREE.Group();
    const inner = new THREE.Group();
    group.add(inner);
    const shape = round ? circleShape(w / 2) : roundedRectShape(w, h, Math.min(9, h / 3));
    const body = new THREE.Mesh(extrude(shape, 9, 2.4, 32, 3), brassEdge);
    const faceMaterial = new THREE.MeshStandardMaterial({ metalness: 0.88, roughness: 0.38 });
    const face = new THREE.Mesh(round ? new THREE.CircleGeometry(w / 2 - 2.6, 48) : new THREE.PlaneGeometry(w - 5, h - 5), faceMaterial);
    face.position.z = 4.75;
    inner.add(body, face);

    const lift = new Spring(0, 460, 28);
    let hover = false;
    let down = false;
    function repaint() {
      faceMaterial.map?.dispose();
      faceMaterial.map = texture(w, h, (ctx) => {
        paintBrushedBrass(ctx, w, h);
        paint(ctx, w, h);
      });
      faceMaterial.needsUpdate = true;
    }
    repaint();
    group.userData.ui = {
      onHover: (v) => {
        hover = v;
        if (v) audio.tick();
        else down = false;
      },
      onPress: () => {
        down = true;
        audio.brass(pitch, 0.45);
      },
      onRelease: () => (down = false),
      onClick: () => onClick(),
    };
    const item = {
      group,
      repaint,
      update(dt) {
        lift.target = down ? -3.5 : hover ? 6 : 0;
        inner.position.z = lift.step(dt);
        faceMaterial.emissive.setScalar(hover ? 0.035 : 0);
      },
      dispose() {
        buttons.delete(item);
        faceMaterial.map?.dispose();
        faceMaterial.dispose();
        body.geometry.dispose();
        face.geometry.dispose();
      },
    };
    buttons.add(item);
    return item;
  }

  function labelButton(label, w, onClick, pitch) {
    return button({
      w,
      h: 38,
      pitch,
      onClick,
      paint: (ctx) => {
        ctx.font = `18px ${SMALL_CAPS}`;
        const fit = Math.min(1, (w - 18) / ctx.measureText(label).width);
        ctx.font = `${18 * fit}px ${SMALL_CAPS}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        cut(ctx, () => ctx.fillText(label, w / 2, 20));
      },
    });
  }

  function iconButton(size, icon, state, onClick, pitch) {
    return button({
      w: size,
      round: true,
      pitch,
      onClick,
      paint: (ctx) => {
        ctx.translate(size / 2, size / 2);
        ctx.strokeStyle = 'rgba(70,44,12,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, size / 2 - 6, 0, TAU);
        ctx.stroke();
        cut(ctx, () => ICONS[icon](ctx, state ? state() : true));
      },
    });
  }

  function caption(text, size = 14) {
    const w = 110;
    const h = 22;
    const map = texture(w, h, (ctx) => {
      ctx.font = `${size}px ${SMALL_CAPS}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 4;
      ctx.fillStyle = '#f0ddb0';
      ctx.fillText(text, w / 2, h / 2 + 1);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
    return m;
  }

  // ------------------------------------------------------------- title plate
  const title = new THREE.Group();
  let titleDate = '';
  const titleMaterial = new THREE.MeshStandardMaterial({ metalness: 0.88, roughness: 0.36 });
  {
    const w = 270;
    const h = 76;
    title.add(shadow(w, h, -10, 0.55));
    title.add(new THREE.Mesh(extrude(roundedRectShape(w, h, 8), 10, 2.5, 8, 3), brassEdge));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 5, h - 5), titleMaterial);
    face.position.z = 5.3;
    title.add(face);
    for (const sx of [-1, 1]) {
      const s = screw(3.6);
      s.position.set(sx * (w / 2 - 12), 0, 5.6);
      title.add(s);
    }
    title.userData.ui = { onClick: () => api.onTitle?.() };
  }
  scene.add(title);

  function paintTitle() {
    const w = 270;
    const h = 76;
    titleMaterial.map?.dispose();
    titleMaterial.map = texture(w, h, (ctx) => {
      paintBrushedBrass(ctx, w, h);
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(70,44,12,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(5.5, 5.5, w - 11, h - 11);
      ctx.font = `32px ${SCRIPT}`;
      cut(ctx, () => ctx.fillText('The Longest Night', w / 2, 38));
      ctx.font = `13px ${SMALL_CAPS}`;
      cut(ctx, () => ctx.fillText(titleDate, w / 2, 64));
    });
    titleMaterial.needsUpdate = true;
  }

  // ----------------------------------------------------------- control plate
  const plate = new THREE.Group();
  scene.add(plate);
  let controls = [];
  let plateWidth = 0;
  const plateSlide = new Spring(0, 90, 16);

  function setControls(list) {
    for (const c of controls) c.button.dispose();
    plate.clear();
    const gap = 80;
    plateWidth = list.length * gap + 30;
    plate.add(shadow(plateWidth, 98, -26, 0.6));
    const base = board(plateWidth, 96, 14, 18);
    base.position.z = -12;
    base.userData.noop = true;
    plate.add(base);
    for (const sx of [-1, 1]) {
      const s = screw(4);
      s.position.set(sx * (plateWidth / 2 - 11), 0, -4.5);
      plate.add(s);
    }
    controls = list.map((entry, i) => {
      const x = (i - (list.length - 1) / 2) * gap;
      const b = iconButton(
        48,
        entry.icon,
        entry.state,
        () => {
          entry.action();
          refreshControls();
        },
        0.9 + i * 0.09,
      );
      b.group.position.set(x, 9, 0);
      const text = caption(entry.label);
      text.position.set(x, -31, -3);
      plate.add(b.group, text);
      let jewel = null;
      if (entry.lamp) {
        jewel = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.2 }));
        jewel.position.set(x + 27, 30, -3);
        plate.add(jewel);
      }
      return { entry, button: b, jewel };
    });
    plate.userData.ui = { onClick: () => {}, onDrag: () => {} };
    refreshControls();
  }

  function refreshControls() {
    for (const c of controls) {
      if (c.entry.state) c.button.repaint();
      if (c.jewel) {
        const on = c.entry.lamp();
        c.jewel.material.color.set(on ? '#ffc56a' : '#3b2b18');
        c.jewel.material.emissive.set(on ? '#c46a14' : '#000000');
      }
    }
  }

  // ------------------------------------------------------------- back button
  const back = new THREE.Group();
  const backButton = iconButton(54, 'back', null, () => api.onBack?.(), 0.75);
  back.add(shadow(56, 56, -10, 0.55), backButton.group);
  const backCaption = caption('Step back');
  backCaption.position.set(0, -41, 0);
  back.add(backCaption);
  scene.add(back);
  const backPop = new Spring(0, 260, 20);
  let backShown = false;

  // -------------------------------------------------------------------- card
  const CARD_W = 356;
  const card = new THREE.Group();
  card.visible = false;
  scene.add(card);
  const cardX = new Spring(900, 120, 19);
  const cardTurn = new Spring(-0.7, 130, 17);
  let cardSpec = null;
  let cardParts = null;
  let cardKey = '';
  let cardOpen = false;
  let cardScale = 1;
  let cardTimer = 0;
  const measure = makeCanvas(8, 8)[1];

  function layoutCard(spec) {
    const rows = [];
    measure.font = `30px ${SMALL_CAPS}`;
    const titleLines = measure.measureText(spec.title).width > CARD_W - 50 ? 2 : 1;
    let y = 50 + (titleLines - 1) * 32;
    const rule = y + 15;
    y = rule + 30;
    measure.font = `17px ${SERIF}`;
    const bodyTop = y;
    if (spec.body) y += measureWrapped(measure, spec.body, CARD_W - 56, 24);
    const facts = spec.facts ?? [];
    if (facts.length) y += 8;
    for (const [label, value] of facts) {
      measure.font = `italic 16px ${SERIF}`;
      const lw = measure.measureText(label).width;
      measure.font = `16px ${SERIF}`;
      const vw = measure.measureText(String(value)).width;
      const stacked = lw + vw > CARD_W - 76;
      rows.push({ label, value: String(value), y, stacked, lw, vw });
      y += stacked ? 44 : 25;
    }
    const buttonsAt = y + 16;
    const h = spec.buttons?.length ? buttonsAt + 42 : y + 6;
    return { h: Math.round(h), rows, rule, bodyTop, buttonsAt, titleLines };
  }

  function paintSheet(spec, layout) {
    return texture(CARD_W, layout.h, (ctx, w, h) => {
      paintParchment(ctx, w, h, { seed: 7, edge: 0.34 });
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.font = `30px ${SMALL_CAPS}`;
      wrapText(ctx, spec.title, w / 2, 50, w - 50, 32);
      ctx.strokeStyle = 'rgba(94,62,28,0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 86, layout.rule);
      ctx.lineTo(w / 2 - 10, layout.rule);
      ctx.moveTo(w / 2 + 10, layout.rule);
      ctx.lineTo(w / 2 + 86, layout.rule);
      ctx.stroke();
      ctx.save();
      ctx.translate(w / 2, layout.rule);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();
      ctx.textAlign = 'left';
      ctx.font = `17px ${SERIF}`;
      if (spec.body) wrapText(ctx, spec.body, 28, layout.bodyTop, w - 56, 24);
      for (const row of layout.rows) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#5c4022';
        ctx.font = `italic 16px ${SERIF}`;
        ctx.fillText(row.label, 28, row.y);
        ctx.fillStyle = INK;
        ctx.font = `16px ${SERIF}`;
        ctx.textAlign = 'right';
        ctx.fillText(row.value, w - 28, row.y + (row.stacked ? 20 : 0));
        if (!row.stacked) {
          ctx.fillStyle = 'rgba(94,62,28,0.45)';
          for (let x = 28 + row.lw + 8; x < w - 28 - row.vw - 8; x += 6) ctx.fillRect(x, row.y - 2, 1.4, 1.4);
        }
      }
    });
  }

  function clearCard() {
    if (!cardParts) return;
    for (const b of cardParts.buttons) b.dispose();
    cardParts.sheet.material.map.dispose();
    cardParts.sheet.material.dispose();
    cardParts.sheet.geometry.dispose();
    card.clear();
    cardParts = null;
  }

  function sheetGeometry(h) {
    const g = new THREE.PlaneGeometry(CARD_W, h, 24, 32);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / CARD_W + 0.5;
      const v = p.getY(i) / h + 0.5;
      const curl = smooth(clamp((u - 0.7) / 0.3, 0, 1)) * smooth(clamp((0.22 - v) / 0.22, 0, 1));
      p.setZ(i, Math.sin(u * Math.PI) * 1.4 + Math.sin(v * 7) * 0.35 + curl * 9);
    }
    g.computeVertexNormals();
    return g;
  }

  function buildCard(spec) {
    clearCard();
    const layout = layoutCard(spec);
    const h = layout.h;
    card.add(shadow(CARD_W + 22, h + 22, -30, 0.75));
    const back2 = board(CARD_W + 22, h + 22, 14, 10);
    back2.position.z = -9;
    card.add(back2);
    const sheet = new THREE.Mesh(sheetGeometry(h), new THREE.MeshStandardMaterial({ map: paintSheet(spec, layout), roughness: 0.93, metalness: 0 }));
    sheet.position.z = 0.6;
    card.add(sheet);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        if (sx === 1 && sy === -1) continue;
        const pin = screw(5);
        pin.position.set(sx * (CARD_W / 2 - 11), sy * (h / 2 - 11), 2.4);
        card.add(pin);
      }
    }
    const list = spec.buttons ?? [];
    const each = list.length ? Math.min(150, (CARD_W - 56 - (list.length - 1) * 12) / list.length) : 0;
    const made = list.map((entry, i) => {
      const b = labelButton(
        entry.label,
        each,
        () => {
          cardSpec?.().buttons?.[i]?.action();
          refreshCard();
        },
        0.95 + i * 0.12,
      );
      b.group.position.set((i - (list.length - 1) / 2) * (each + 12), h / 2 - layout.buttonsAt - 14, 9);
      card.add(b.group);
      return b;
    });
    const close = iconButton(28, 'close', null, () => hideCard(), 1.3);
    close.group.position.set(CARD_W / 2 + 6, h / 2 + 6, 6);
    card.add(close.group);
    made.push(close);
    card.userData.ui = { onClick: () => {}, onDrag: () => {} };
    cardParts = { sheet, buttons: made, h, layout };
  }

  function signature(spec) {
    return JSON.stringify([spec.title, spec.body, spec.facts, spec.buttons?.map((b) => b.label)]);
  }

  function refreshCard() {
    if (!cardSpec || !cardParts) return;
    const spec = cardSpec();
    const next = signature(spec);
    if (next === cardKey) return;
    cardKey = next;
    const layout = layoutCard(spec);
    const labels = (spec.buttons ?? []).map((b) => b.label).join('|');
    if (layout.h !== cardParts.h || labels !== cardParts.labels) {
      buildCard(spec);
      cardParts.labels = labels;
      fitCard();
    } else {
      cardParts.sheet.material.map.dispose();
      cardParts.sheet.material.map = paintSheet(spec, layout);
    }
  }

  const narrow = () => width < 760;

  function fitCard() {
    if (!cardParts) return;
    const tall = (height - (narrow() ? 190 : 56)) / (cardParts.h + 40);
    const wide = narrow() ? (width - 20) / (CARD_W + 30) : (width * 0.4) / (CARD_W + 30);
    cardScale = clamp(Math.min(1, tall, wide), 0.5, 1);
  }

  function cardRest() {
    return narrow() ? 0 : width / 2 - ((CARD_W + 22) * cardScale) / 2 - 30;
  }

  function showCard(specFn) {
    if (specFn === cardSpec && cardOpen) return refreshCard();
    cardSpec = specFn;
    const spec = specFn();
    cardKey = signature(spec);
    buildCard(spec);
    cardParts.labels = (spec.buttons ?? []).map((b) => b.label).join('|');
    fitCard();
    if (!cardOpen) {
      cardX.value = width / 2 + CARD_W;
      cardX.velocity = 0;
      cardTurn.value = -0.9;
    } else cardTurn.value = -0.55;
    cardOpen = true;
    card.visible = true;
    cardX.target = cardRest();
    hintLeft = Math.min(hintLeft, 0);
    audio.page();
  }

  function hideCard() {
    if (!cardOpen) return;
    cardOpen = false;
    cardX.target = width / 2 + CARD_W;
    audio.page();
  }

  // --------------------------------------------------------------- hover tag
  const tag = new THREE.Group();
  tag.visible = false;
  scene.add(tag);
  const tagBody = new THREE.Group();
  const stemMaterial = new THREE.MeshStandardMaterial({ color: '#d9b56c', metalness: 1, roughness: 0.28 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1, 8), stemMaterial);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(4, 20, 14), stemMaterial);
  tag.add(tagBody, stem, bead);
  const tagPop = new Spring(0, 330, 22);
  let tagLabel = null;
  let tagAnchor = null;
  let tagText = '';
  let tagWidth = 0;
  const tagCache = new Map();

  function tagPlate(text) {
    let entry = tagCache.get(text);
    if (entry) return entry;
    measure.font = `17px ${SMALL_CAPS}`;
    const w = Math.ceil(measure.measureText(text).width) + 34;
    const group = new THREE.Group();
    const map = texture(w, 32, (ctx) => {
      paintBrushedBrass(ctx, w, 32);
      ctx.font = `17px ${SMALL_CAPS}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      cut(ctx, () => ctx.fillText(text, w / 2, 17));
    });
    const body = new THREE.Mesh(extrude(roundedRectShape(w, 32, 9), 8, 2, 12, 3), brassEdge);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 4, 28), new THREE.MeshStandardMaterial({ map, metalness: 0.85, roughness: 0.38 }));
    face.position.z = 4.3;
    group.add(shadow(w, 32, -8, 0.5), body, face);
    entry = { group, w };
    tagCache.set(text, entry);
    return entry;
  }

  function showTag(labelFn, anchor) {
    tagLabel = labelFn;
    tagAnchor = anchor;
    tagText = '';
    tagPop.value = 0.4;
    tagPop.velocity = 0;
    tagPop.target = 1;
    tag.visible = true;
  }

  function hideTag() {
    tag.visible = false;
    tagLabel = null;
  }

  function project(world, out) {
    tmp.copy(world).project(engine.camera);
    out.x = (tmp.x * width) / 2;
    out.y = (tmp.y * height) / 2;
    out.behind = tmp.z > 1 || tmp.z < -1;
    return out;
  }

  const anchorWorld = new THREE.Vector3();
  const screen = { x: 0, y: 0, behind: false };

  function updateTag(dt) {
    if (!tag.visible || !tagLabel) return;
    const text = tagLabel();
    tagBody.visible = !!text;
    if (!text) {
      stem.visible = bead.visible = false;
      return;
    }
    if (text !== tagText) {
      tagText = text;
      const entry = tagPlate(text);
      tagBody.clear();
      tagBody.add(entry.group);
      tagWidth = entry.w;
    }
    if (typeof tagAnchor === 'function') tagAnchor(anchorWorld);
    else anchorWorld.copy(tagAnchor);
    project(anchorWorld, screen);
    const x = clamp(screen.x, -width / 2 + tagWidth / 2 + 8, width / 2 - tagWidth / 2 - 8);
    const y = clamp(screen.y + 52, -height / 2 + 30, height / 2 - 30);
    const s = tagPop.step(dt);
    place(tagBody, x, y, 60, s);
    const from = y - 17;
    const to = Math.min(screen.y, from - 4);
    place(stem, x, (from + to) / 2, 55);
    stem.scale.y *= Math.max(1, from - to);
    place(bead, x, to, 56, s);
    stem.visible = bead.visible = !screen.behind;
  }

  // ------------------------------------------------------------ world labels
  const worldLabels = [];

  function worldLabel(text, anchor) {
    measure.font = `14px ${SMALL_CAPS}`;
    const w = Math.ceil(measure.measureText(text).width) + 20;
    const map = texture(w, 22, (ctx) => {
      ctx.fillStyle = '#131d35';
      ctx.fillRect(0, 0, w, 22);
      ctx.strokeStyle = '#c9a35e';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(1.5, 1.5, w - 3, 19);
      ctx.fillStyle = '#f4e7c4';
      ctx.font = `14px ${SMALL_CAPS}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, 12);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 22), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
    m.visible = false;
    scene.add(m);
    const label = { mesh: m, anchor, shown: false, amount: 0 };
    worldLabels.push(label);
    return {
      setVisible(v) {
        label.shown = v;
      },
    };
  }

  function updateLabels(dt) {
    const live = [];
    for (const l of worldLabels) {
      l.amount = damp(l.amount, l.shown && !photoOpen ? 1 : 0, 10, dt);
      if (l.amount < 0.03) {
        l.mesh.visible = false;
        continue;
      }
      l.anchor(anchorWorld);
      project(anchorWorld, screen);
      l.mesh.visible = !screen.behind;
      live.push({ l, x: screen.x, y: screen.y + 12, w: l.mesh.geometry.parameters.width });
    }
    // Names that would sit on top of one another stack upwards instead.
    live.sort((a, b) => a.y - b.y);
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      for (let pass = 0; pass < live.length; pass++) {
        const hit = live.slice(0, i).find((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 2 && Math.abs(a.y - b.y) < 23);
        if (!hit) break;
        a.y = hit.y + 24;
      }
    }
    for (const { l, x, y } of live) place(l.mesh, x, y, -60, l.amount);
  }

  // --------------------------------------------------- loose pieces for modes
  const extras = new Set();

  /** A quiet name placed directly in screen space (centre origin, y up). */
  function screenLabel(text) {
    measure.font = `italic 14px ${SERIF}`;
    const w = Math.ceil(measure.measureText(text).width) + 14;
    const map = texture(w, 20, (ctx) => {
      ctx.fillStyle = 'rgba(10,16,34,0.58)';
      ctx.beginPath();
      ctx.roundRect(0, 0, w, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#f4e3b4';
      ctx.font = `italic 14px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, 10.5);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 20), new THREE.MeshBasicMaterial({ map, toneMapped: false, transparent: true, depthWrite: false }));
    m.visible = false;
    m.raycast = () => {};
    scene.add(m);
    return {
      set(x, y, visible) {
        m.visible = visible;
        if (visible) place(m, x, y, -80);
      },
    };
  }

  // ------------------------------------------------------------------- hint
  const hint = new THREE.Group();
  hint.visible = false;
  scene.add(hint);
  const hintDrop = new Spring(0, 90, 16);
  let hintLeft = 0;
  let hintWidth = 0;

  function showHint(text, seconds = 9, force = false) {
    if (cardOpen && !force) return;
    hint.clear();
    measure.font = `italic 17px ${SERIF}`;
    const w = Math.min(width - 24, Math.ceil(measure.measureText(text).width) + 48);
    hintWidth = w;
    const map = texture(w, 40, (ctx) => {
      paintParchment(ctx, w, 40, { seed: 21, edge: 0.3 });
      ctx.fillStyle = INK;
      ctx.font = `italic 17px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, 21, w - 24);
    });
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(w, 40, 4), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
    hint.add(shadow(w, 40, -12, 0.55), sheet);
    hint.visible = true;
    hintLeft = seconds;
    hintDrop.value = -90;
    hintDrop.target = 0;
  }

  // ------------------------------------------------------------ photo panel
  const photo = new THREE.Group();
  photo.visible = false;
  scene.add(photo);
  let photoOpen = false;
  let photoSpec = null;
  let photoText = null;
  let photoBead = null;
  let photoButtons = [];
  let photoLast = '';

  function showPhoto(spec) {
    for (const b of photoButtons) b.dispose();
    photoButtons = [];
    photo.clear();
    photoSpec = spec;
    photoOpen = !!spec;
    photo.visible = photoOpen;
    if (!spec) return;
    const w = 400;
    photo.add(shadow(w, 118, -30, 0.7));
    const base = board(w, 116, 14, 16);
    base.position.z = -12;
    photo.add(base);
    photoText = new THREE.Mesh(new THREE.PlaneGeometry(w - 30, 24), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    photoText.position.set(0, 36, -3);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, w - 60, 12).rotateZ(Math.PI / 2), brassEdge);
    rod.position.set(0, 14, -1);
    photoBead = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 16), new THREE.MeshStandardMaterial({ color: '#ffd58a', metalness: 1, roughness: 0.18 }));
    photoBead.position.set(-(w - 60) / 2, 14, 2);
    photo.add(photoText, rod, photoBead);
    photoButtons = spec.buttons.map((entry, i) => {
      const b = labelButton(entry.label, 160, entry.action, 0.95 + i * 0.15);
      b.group.position.set((i - (spec.buttons.length - 1) / 2) * 176, -26, 2);
      photo.add(b.group);
      return b;
    });
    photo.userData.ui = { onClick: () => {}, onDrag: () => {} };
    photo.userData.rod = w - 60;
    photoLast = '';
  }

  function updatePhoto() {
    if (!photoOpen) return;
    const text = photoSpec.text();
    if (text !== photoLast) {
      photoLast = text;
      const w = 370;
      photoText.material.map?.dispose();
      photoText.material.map = texture(w, 24, (ctx) => {
        ctx.font = `italic 17px ${SERIF}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f4e3b8';
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 4;
        ctx.fillText(text, w / 2, 13);
      });
      photoText.material.needsUpdate = true;
    }
    photoBead.position.x = (clamp(photoSpec.progress(), 0, 1) - 0.5) * photo.userData.rod;
  }

  // ----------------------------------------------------------------- layout
  function layout() {
    width = engine.width;
    height = engine.height;
    fitCard();
    if (cardOpen) cardX.target = cardRest();
  }
  engine.onResize(layout);
  layout();

  function update(dt) {
    for (const b of buttons) b.update(dt);
    const compact = narrow() || height < 560;

    const titleScale = compact ? 0.62 : height < 900 ? 0.8 : 1;
    title.visible = !photoOpen && !(narrow() && cardOpen);
    place(title, -width / 2 + 135 * titleScale + 16, height / 2 - 38 * titleScale - 16, 0, titleScale);
    title.rotation.set(pointer.y * 0.05, pointer.x * 0.08, 0);

    plateSlide.target = photoOpen || (narrow() && cardOpen) ? -190 : 0;
    const plateScale = Math.min(1, (width - 20) / Math.max(1, plateWidth));
    // Keep clear of the card when both want the bottom of a smallish window.
    const room = cardOpen && !narrow() ? cardRest() - ((CARD_W + 22) * cardScale) / 2 - 16 : width / 2;
    const plateX = Math.min(0, room - (plateWidth * plateScale) / 2);
    plate.position.x = damp(plate.position.x, plateX, 8, dt);
    plate.position.y = -height / 2 + 62 * plateScale + 4 + plateSlide.step(dt);
    plate.scale.setScalar(plateScale);
    plate.rotation.x = -0.12 + pointer.y * 0.04;

    backPop.target = backShown && !photoOpen ? 1 : 0;
    const bp = backPop.step(dt);
    back.visible = bp > 0.03;
    place(back, -width / 2 + 52, height / 2 - (compact ? 118 : 138), 0, Math.max(0.001, bp));

    if (card.visible) {
      const x = cardX.step(dt);
      const turn = cardTurn.step(dt);
      cardTurn.target = narrow() ? 0 : -0.085;
      const y = narrow() ? -height / 2 + ((cardParts.h + 22) * cardScale) / 2 + 14 : 0;
      place(card, x, y, 0, cardScale);
      card.rotation.set(pointer.y * 0.035, turn + pointer.x * 0.05, 0);
      if (!cardOpen && x > width / 2 + CARD_W * 0.85) {
        card.visible = false;
        clearCard();
        cardSpec = null;
      }
      cardTimer += dt;
      if (cardOpen && cardTimer > 0.35) {
        cardTimer = 0;
        refreshCard();
      }
    }

    if (hint.visible) {
      hintLeft -= dt;
      if (hintLeft <= 0) hintDrop.target = -110;
      const d = hintDrop.step(dt);
      // Centre the slip in whatever the card leaves free.
      const aside = cardOpen && !narrow() ? (CARD_W + 22) * cardScale + 30 : 0;
      hint.position.set(-aside / 2, -height / 2 + 150 + d * 2, 0);
      hint.scale.setScalar(Math.min(1, (width - aside - 16) / hintWidth));
      if (hintLeft <= -1.2 || photoOpen) hint.visible = false;
    }

    photo.position.set(0, -height / 2 + 82, 0);
    photo.scale.setScalar(Math.min(1, (width - 20) / 420));

    updateTag(dt);
    updateLabels(dt);
    updatePhoto();
  }

  const targets = [];
  const api = {
    update,
    pickTargets() {
      targets.length = 0;
      if (photo.visible) targets.push(photo);
      if (title.visible) targets.push(title);
      targets.push(plate);
      if (back.visible) targets.push(back);
      if (card.visible && cardOpen) targets.push(card);
      for (const o of extras) if (o.visible) targets.push(o);
      return targets;
    },
    setPointer(x, y) {
      pointer.x = clamp((x / width) * 2 - 1, -1, 1);
      pointer.y = clamp((y / height) * 2 - 1, -1, 1);
    },
    showTag,
    hideTag,
    worldLabel,
    screenLabel,
    place,
    addExtra(object) {
      scene.add(object);
      extras.add(object);
    },
    showCard,
    hideCard,
    showPhoto,
    showHint,
    setControls,
    refreshControls,
    showBack(v) {
      backShown = v;
    },
    setDate(text) {
      titleDate = text;
      paintTitle();
    },
    get cardOpen() {
      return cardOpen;
    },
    get narrow() {
      return narrow();
    },
    get cardShift() {
      return cardOpen && !narrow() ? ((CARD_W + 22) * cardScale + 30) / 2 : 0;
    },
    /** On a narrow window the card lies along the bottom, so the view rises above it. */
    get cardLift() {
      return cardOpen && narrow() && cardParts ? ((cardParts.h + 22) * cardScale + 14) / 2 : 0;
    },
    onBack: null,
    onTitle: null,
  };
  return api;
}
