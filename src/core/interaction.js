import * as THREE from 'three';
import { createHighlighter } from './highlight.js';

const DRAG_THRESHOLD = 6;

/**
 * Pointer handling for both the room and the floating 3D interface.
 * Interface objects are always picked first, then the room.
 */
export function createInteraction({ canvas, engine, rig, ui, audio }) {
  const raycaster = new THREE.Raycaster();
  raycaster.firstHitOnly = true;
  const ndc = new THREE.Vector2();
  const pointer = new THREE.Vector2();
  const highlighter = createHighlighter();
  let pickList = [];
  const items = [];
  const pointers = new Map();
  let pinch = 0;

  let hovered = null;
  let hoveredUI = null;
  let press = null;
  let override = null;
  let enabled = false;

  function register(item) {
    item.cursor ??= 'pointer';
    items.push(item);
    item.object.userData.interactive = item;
    return item;
  }

  function setPickTargets(root) {
    pickList = [];
    const visit = (o) => {
      if (o.userData.noPick) return;
      if (o.isMesh && !o.userData.isHighlight) pickList.push(o);
      for (const c of o.children) visit(c);
    };
    visit(root);
  }

  function toNdc(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    return ndc;
  }

  function findItem(object) {
    let o = object;
    while (o) {
      if (o.userData.interactive) return o.userData.interactive;
      o = o.parent;
    }
    return null;
  }

  function isShown(object) {
    let o = object;
    while (o) {
      if (o.visible === false && !o.userData.hitProxy) return false;
      o = o.parent;
    }
    return true;
  }

  function pickRoom(x, y) {
    raycaster.setFromCamera(toNdc(x, y), engine.camera);
    const hits = raycaster.intersectObjects(pickList, false);
    for (const hit of hits) {
      if (!isShown(hit.object)) continue;
      return { item: findItem(hit.object), hit };
    }
    return { item: null, hit: null };
  }

  function pickUI(x, y) {
    raycaster.setFromCamera(toNdc(x, y), engine.uiCamera);
    const targets = ui.pickTargets();
    const hits = raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      if (!isShown(hit.object)) continue;
      let o = hit.object;
      while (o) {
        if (o.userData.ui) return { item: o.userData.ui, hit };
        o = o.parent;
      }
    }
    return null;
  }

  function allowed(item) {
    return item.direct || !item.station || item.station === rig.station;
  }

  function setHover(item, hit) {
    if (item === hovered) {
      if (item?.onHoverMove) item.onHoverMove(hit);
      return;
    }
    hovered?.onHover?.(false);
    hovered = item;
    if (!item) {
      highlighter.hide();
      ui.hideTag();
      return;
    }
    const near = allowed(item);
    item.onHover?.(true, hit);
    const glow = near ? (item.quiet ? null : item.highlight ?? item.object) : item.stationRoot ?? item.highlight ?? item.object;
    highlighter.set(glow);
    const label = near ? item.label : item.stationLabel ?? item.label;
    if (label) {
      const anchor = (near ? item.anchor : item.stationAnchor ?? item.anchor) ?? hit.point.clone();
      ui.showTag(typeof label === 'function' ? label : () => label, anchor);
    } else ui.hideTag();
  }

  function cursorFor() {
    if (hoveredUI) return 'pointer';
    if (press?.dragging) return press.item?.cursor === 'grab' || !press.item ? 'grabbing' : press.item.dragCursor ?? 'grabbing';
    if (hovered) return allowed(hovered) ? hovered.cursor : 'pointer';
    return override?.cursor ?? 'default';
  }

  function updateCursor() {
    canvas.style.cursor = cursorFor();
  }

  function info(e) {
    return { x: e.clientX, y: e.clientY, event: e, ray: () => {
      raycaster.setFromCamera(toNdc(e.clientX, e.clientY), engine.camera);
      return raycaster.ray.clone();
    } };
  }

  function onDown(e) {
    audio.unlock();
    if (!enabled) return;
    canvas.focus({ preventScroll: true });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
      press = null;
      return;
    }
    if (e.button === 2) {
      override?.onBack?.() ?? api.onBack?.();
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    const uiPick = pickUI(e.clientX, e.clientY);
    if (uiPick) {
      press = { ui: uiPick.item, hit: uiPick.hit, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, dragging: false };
      uiPick.item.onPress?.(info(e), uiPick.hit);
      return;
    }
    if (override) {
      press = { override: true, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, dragging: false };
      override.onDown?.(info(e));
      return;
    }
    const { item, hit } = pickRoom(e.clientX, e.clientY);
    press = { item: item && allowed(item) ? item : null, clickItem: item, hit, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, dragging: false };
    updateCursor();
  }

  function onMove(e) {
    if (!enabled) return;
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    ui.setPointer(e.clientX - r.left, e.clientY - r.top);

    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) {
        if (override?.onPinch) override.onPinch(pinch / d);
        else rig.zoom(pinch / d);
      }
      pinch = d;
      return;
    }

    if (press) {
      const dx = e.clientX - press.lx;
      const dy = e.clientY - press.ly;
      press.lx = e.clientX;
      press.ly = e.clientY;
      if (!press.dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_THRESHOLD) {
        press.dragging = true;
        ui.hideTag();
        press.item?.onDragStart?.(info(e), press.hit);
      }
      if (press.dragging) {
        if (press.ui) press.ui.onDrag?.({ ...info(e), dx, dy });
        else if (press.override) override?.onDrag?.({ ...info(e), dx, dy });
        else if (press.item?.onDrag) press.item.onDrag({ ...info(e), dx, dy }, press.hit);
        else rig.drag(dx, dy);
      }
      updateCursor();
      return;
    }

    if (e.pointerType === 'touch') return;
    const uiPick = pickUI(e.clientX, e.clientY);
    const nextUI = uiPick?.item ?? null;
    if (nextUI !== hoveredUI) {
      hoveredUI?.onHover?.(false);
      nextUI?.onHover?.(true);
      hoveredUI = nextUI;
    }
    if (nextUI || override) {
      setHover(null);
      override?.onMove?.(info(e));
    } else {
      const { item, hit } = pickRoom(e.clientX, e.clientY);
      setHover(item, hit);
    }
    updateCursor();
  }

  function onUp(e) {
    pointers.delete(e.pointerId);
    pinch = 0;
    if (!press) return;
    const p = press;
    press = null;
    if (p.ui) {
      p.ui.onRelease?.();
      if (!p.dragging) p.ui.onClick?.(info(e));
      else p.ui.onDragEnd?.();
    } else if (p.override) {
      if (p.dragging) override?.onDragEnd?.();
      else override?.onClick?.(info(e));
    } else if (p.dragging) {
      p.item?.onDragEnd?.(info(e));
    } else if (p.clickItem) {
      if (allowed(p.clickItem)) p.clickItem.onClick?.(p.hit, info(e));
      else {
        audio.tick();
        rig.goTo(p.clickItem.station);
        hovered = null;
        highlighter.hide();
        ui.hideTag();
      }
    } else if (!rig.isOverview && p.hit) {
      api.onEmptyClick?.(p.hit);
    } else if (!rig.isOverview && !p.hit) {
      api.onBack?.();
    }
    if (e.pointerType === 'touch') setHover(null);
    updateCursor();
  }

  function onWheel(e) {
    e.preventDefault();
    if (!enabled) return;
    const delta = e.deltaY * (e.deltaMode === 1 ? 32 : 1);
    if (override) {
      override.onWheel?.(delta);
      return;
    }
    if (hovered?.onWheel && allowed(hovered)) hovered.onWheel(delta);
    else rig.zoom(Math.exp(delta * 0.0009));
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerleave', () => {
    if (!press) {
      setHover(null);
      pointer.set(0, 0);
    }
  });
  canvas.addEventListener('dblclick', (e) => {
    if (!enabled || override) return;
    const { item } = pickRoom(e.clientX, e.clientY);
    if (!item && !rig.isOverview) api.onBack?.();
  });

  const api = {
    register,
    setPickTargets,
    pointer,
    highlighter,
    items,
    onBack: null,
    onEmptyClick: null,
    setEnabled(v) {
      enabled = v;
      if (!v) setHover(null);
    },
    /** Lets a mode such as the telescope take over pointer input. */
    setOverride(handler) {
      override = handler;
      setHover(null);
    },
    refresh() {
      const h = hovered;
      hovered = null;
      highlighter.hide();
      ui.hideTag();
      h?.onHover?.(false);
    },
    update(dt, time) {
      highlighter.update(dt, time);
    },
    get dragging() {
      return !!press?.dragging;
    },
  };
  return api;
}
