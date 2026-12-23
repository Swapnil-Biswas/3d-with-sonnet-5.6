import * as THREE from 'three';
import { clamp, damp, ease, angleDelta } from './util.js';

const tmp = new THREE.Vector3();

function toPose(view) {
  const target = new THREE.Vector3(...view.target);
  const offset = new THREE.Vector3(...view.position).sub(target);
  const sph = new THREE.Spherical().setFromVector3(offset);
  return { target, radius: sph.radius, theta: sph.theta, phi: sph.phi, fov: view.fov ?? 36 };
}

/**
 * Moves the camera between composed viewpoints and lets the visitor look around
 * each one within comfortable limits.
 */
export class CameraRig {
  constructor(camera, views, engine) {
    this.camera = camera;
    this.engine = engine;
    this.views = views;
    this.name = 'overview';
    this.pose = toPose(views.overview);
    this.from = null;
    this.to = null;
    this.t = 1;
    this.duration = 1.6;
    this.user = { theta: 0, phi: 0, zoom: 1 };
    this.smoothUser = { theta: 0, phi: 0, zoom: 1 };
    this.parallax = new THREE.Vector2();
    this.shift = 0;
    this.shiftTarget = 0;
    this.lift = 0;
    this.liftTarget = 0;
    this.listeners = [];
    this.focusPoint = new THREE.Vector3();
    this.breath = 0;
    this.follow = null;
  }

  onChange(fn) {
    this.listeners.push(fn);
  }

  get isOverview() {
    return this.name === 'overview';
  }

  /** Close up views of parts share the station of the object they belong to. */
  get station() {
    return this.views[this.name]?.station ?? this.name;
  }

  get busy() {
    return this.t < 1;
  }

  currentPose() {
    const u = this.smoothUser;
    const limits = this.views[this.name].limits ?? {};
    return {
      target: this.pose.target.clone(),
      radius: this.pose.radius * u.zoom,
      theta: this.pose.theta + u.theta,
      phi: clamp(this.pose.phi + u.phi, limits.phiMin ?? 0.35, limits.phiMax ?? 1.52),
      fov: this.pose.fov,
    };
  }

  goTo(name, { duration = 1.6, instant = false, force = false } = {}) {
    if (!this.views[name]) return;
    if (name === this.name && !force) return;
    const previous = this.name;
    this.from = this.currentPose();
    this.name = name;
    this.to = toPose(this.views[name]);
    this.duration = instant ? 0 : duration;
    this.t = instant ? 1 : 0;
    this.user = { theta: 0, phi: 0, zoom: 1 };
    this.smoothUser = { theta: 0, phi: 0, zoom: 1 };
    this.follow = null;
    if (instant) this.pose = this.to;
    else this.pose = { ...this.from, target: this.from.target.clone() };
    for (const fn of this.listeners) fn(name, previous);
  }

  /** Orbit with a drag. dx and dy are in pixels. */
  drag(dx, dy) {
    const view = this.views[this.name];
    const limits = view.limits ?? {};
    const range = limits.theta ?? (this.isOverview ? 0.55 : 0.9);
    this.user.theta = clamp(this.user.theta - dx * 0.0042, -range, range);
    const phiBase = toPose(view).phi;
    const min = (limits.phiMin ?? 0.35) - phiBase;
    const max = (limits.phiMax ?? 1.52) - phiBase;
    this.user.phi = clamp(this.user.phi - dy * 0.0036, min, max);
  }

  zoom(factor) {
    const limits = this.views[this.name].limits ?? {};
    this.user.zoom = clamp(this.user.zoom * factor, limits.zoomMin ?? 0.6, limits.zoomMax ?? 1.28);
  }

  update(dt, pointer, motion = true) {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.duration);
      const k = ease.inOutCubic(this.t);
      const a = this.from;
      const b = this.to;
      this.pose = {
        target: a.target.clone().lerp(b.target, k),
        radius: Math.exp(THREE.MathUtils.lerp(Math.log(a.radius), Math.log(b.radius), k)),
        theta: a.theta + angleDelta(a.theta, b.theta) * k,
        phi: THREE.MathUtils.lerp(a.phi, b.phi, k),
        fov: THREE.MathUtils.lerp(a.fov, b.fov, k),
      };
    }

    const s = this.smoothUser;
    s.theta = damp(s.theta, this.user.theta, 9, dt);
    s.phi = damp(s.phi, this.user.phi, 9, dt);
    s.zoom = damp(s.zoom, this.user.zoom, 9, dt);

    if (pointer && motion) {
      this.parallax.x = damp(this.parallax.x, pointer.x, 2.2, dt);
      this.parallax.y = damp(this.parallax.y, pointer.y, 2.2, dt);
      this.breath += dt;
    }

    const p = this.currentPose();
    const aspect = this.camera.aspect;
    const reference = this.views[this.name].aspect ?? 1.55;
    let radius = p.radius;
    if (aspect < reference) radius *= 1 + (reference / aspect - 1) * 0.82;
    // Stand a little further off when a card takes the lower part of the screen.
    radius *= 1 + (this.lift / Math.max(1, this.engine.height)) * 0.7;
    const sway = motion ? 1 : 0;
    const theta = p.theta + this.parallax.x * 0.035 * sway + Math.sin(this.breath * 0.23) * 0.004 * sway;
    const phi = clamp(p.phi + this.parallax.y * 0.022 * sway + Math.sin(this.breath * 0.31) * 0.003 * sway, 0.3, 1.56);

    const target = p.target;
    if (this.follow) {
      this.follow(tmp);
      const k = this.t < 1 ? ease.inOutCubic(this.t) : 1;
      target.lerp(tmp, k);
    }

    this.camera.position.setFromSphericalCoords(radius, phi, theta).add(target);
    this.camera.lookAt(target);
    if (Math.abs(this.camera.fov - p.fov) > 0.001) this.camera.fov = p.fov;
    this.focusPoint.copy(target);

    this.shift = damp(this.shift, this.shiftTarget, 4.5, dt);
    this.lift = damp(this.lift, this.liftTarget, 4.5, dt);
    const w = this.engine.width;
    const h = this.engine.height;
    if (Math.abs(this.shift) > 0.5 || this.lift > 0.5) this.camera.setViewOffset(w, h, this.shift, this.lift, w, h);
    else if (this.camera.view) this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  distanceToFocus() {
    return this.camera.position.distanceTo(this.focusPoint);
  }
}
