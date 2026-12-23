/**
 * Composed viewpoints. Each is where the camera sits to look at one thing, with
 * limits on how far the visitor may wander from it.
 */
export const views = {
  doorway: { position: [3.5, 12.5, 34], target: [-0.5, 2.6, -3], fov: 37 },
  overview: {
    position: [0, 11.8, 22.8],
    target: [0, 2.35, -1.4],
    fov: 37,
    limits: { theta: 0.5, phiMin: 0.7, phiMax: 1.46, zoomMin: 0.62, zoomMax: 1.12 },
  },
  orrery: {
    fill: 0.25,
    position: [0, 8.4, 12.2],
    target: [0, 2.35, -1.25],
    fov: 36,
    limits: { theta: 1.3, phiMin: 0.45, phiMax: 1.5, zoomMin: 0.55, zoomMax: 1.25 },
  },
  globe: { aspect: 1.0, fill: 0.35, position: [7.2, 5.6, 6.6], target: [8.7, 2.3, -2.45], fov: 33, limits: { theta: 0.8, phiMin: 0.6, phiMax: 1.55 } },
  lamp: { aspect: 1.0, fill: 0.2, position: [-10.4, 5.6, 8.0], target: [-8.0, 2.45, -2.3], fov: 35 },
  candle: { aspect: 0.95, fill: 0.2, position: [-4.6, 4.4, 8.6], target: [-6.45, 1.9, 1.55], fov: 30 },
  window: { position: [-6.7, 9.3, 6.2], target: [-7.8, 4.4, -14], fov: 43, aspect: 0.8, limits: { theta: 0.4, phiMin: 1.05, phiMax: 1.55 } },
  drawer: { aspect: 1.0, fill: 0.9, position: [5.6, 6, 16.4], target: [5.6, -1.5, 7.4], fov: 32, limits: { phiMin: 0.5, phiMax: 1.35 } },
  hourglass: { aspect: 0.9, fill: 0.6, position: [5.2, 4.3, 8.8], target: [6.05, 1.55, 1.25], fov: 30 },
  book: { aspect: 1.05, fill: 0.4, position: [-3.3, 6.4, 8.2], target: [-3.45, 0.2, 3.7], fov: 33, limits: { theta: 0.6, phiMin: 0.25, phiMax: 1.3 } },
  chart: { aspect: 1.0, fill: 0.6, position: [2.5, 7.2, 7.6], target: [2.35, 0, 3.65], fov: 33, limits: { theta: 0.6, phiMin: 0.2, phiMax: 1.25 } },
  musicbox: { aspect: 1.0, fill: 1, position: [7.0, 5.1, 8.3], target: [8.2, 0.95, 3.15], fov: 31, limits: { theta: 0.7, phiMin: 0.3, phiMax: 1.3 } },
  watch: { aspect: 0.95, fill: 0.75, position: [-8.15, 5.9, 6.45], target: [-8.62, 0.25, 3.7], fov: 29, limits: { theta: 0.6, phiMin: 0.2, phiMax: 1.2 } },
};

/** Keys that sit you down at each object, for visitors without a pointer. */
export const stationKeys = {
  1: 'orrery',
  2: 'globe',
  3: 'window',
  4: 'lamp',
  5: 'candle',
  6: 'hourglass',
  7: 'drawer',
  8: 'book',
  9: 'chart',
  m: 'musicbox',
  p: 'watch',
  t: 'telescope',
  0: 'overview',
};
