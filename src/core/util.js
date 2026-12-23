import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
export const smooth = (t) => t * t * (3 - 2 * t);
export const damp = (current, target, lambda, dt) => THREE.MathUtils.damp(current, target, lambda, dt);

export const ease = {
  linear: (t) => t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  outBack: (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outQuint: (t) => 1 - Math.pow(1 - t, 5),
};

/** Deterministic pseudo random generator so the room looks the same on every visit. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 1D value noise, handy for flicker and drifting motion. */
const NOISE_TABLE = (() => {
  const r = mulberry32(99);
  return Array.from({ length: 512 }, () => r() * 2 - 1);
})();

export function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  const a = NOISE_TABLE[i & 511];
  const b = NOISE_TABLE[(i + 1) & 511];
  return a + (b - a) * smooth(f);
}

export function makeTweens() {
  const list = new Set();
  return {
    add({ duration = 1, delay = 0, easing = ease.inOutCubic, update, done }) {
      const tw = { time: -delay, duration, easing, update, done };
      list.add(tw);
      return {
        cancel: () => list.delete(tw),
      };
    },
    update(dt) {
      for (const tw of list) {
        tw.time += dt;
        if (tw.time < 0) continue;
        const t = tw.duration <= 0 ? 1 : clamp(tw.time / tw.duration, 0, 1);
        tw.update?.(tw.easing(t), t);
        if (t >= 1) {
          list.delete(tw);
          tw.done?.();
        }
      }
    },
  };
}

/** Critically damped-ish spring for physical feeling motion. */
export class Spring {
  constructor(value = 0, stiffness = 120, damping = 14) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  step(dt) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const force = -this.stiffness * (this.value - this.target) - this.damping * this.velocity;
      this.velocity += force * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

/** Shortest signed angle from a to b. */
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
