// Low precision ephemeris, good to a fraction of a degree between 1800 and 2050.
// Orbital elements: JPL "Approximate Positions of the Planets" (Standish), Table 1.
import { DEG, TAU } from './util.js';

const ELEMENTS = [
  // name, a, e, I, L, varpi, node  (value, rate per Julian century)
  ['Mercury', [0.38709927, 0.00000037], [0.20563593, 0.00001906], [7.00497902, -0.00594749], [252.2503235, 149472.67411175], [77.45779628, 0.16047689], [48.33076593, -0.12534081]],
  ['Venus', [0.72333566, 0.0000039], [0.00677672, -0.00004107], [3.39467605, -0.0007889], [181.9790995, 58517.81538729], [131.60246718, 0.00268329], [76.67984255, -0.27769418]],
  ['Earth', [1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668], [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0]],
  ['Mars', [1.52371034, 0.00001847], [0.0933941, 0.00007882], [1.84969142, -0.00813131], [-4.55343205, 19140.30268499], [-23.94362959, 0.44441088], [49.55953891, -0.29257343]],
  ['Jupiter', [5.202887, -0.00011607], [0.04838624, -0.00013253], [1.30439695, -0.00183714], [34.39644051, 3034.74612775], [14.72847983, 0.21252668], [100.47390909, 0.20469106]],
  ['Saturn', [9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609], [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]],
  ['Uranus', [19.18916464, -0.00196176], [0.04725744, -0.00004397], [0.77263783, -0.00242939], [313.23810451, 428.48202785], [170.9542763, 0.40805281], [74.01692503, 0.04240589]],
  ['Neptune', [30.06992276, 0.00026291], [0.00859048, 0.00005105], [1.77004347, 0.00035372], [-55.12002969, 218.45945325], [44.96476227, -0.32241464], [131.78422574, -0.00508664]],
];

export const DAY_MS = 86400000;
const J2000 = 2451545.0;

export function julianDay(date) {
  return date.getTime() / DAY_MS + 2440587.5;
}

const wrap = (deg) => ((deg % 360) + 360) % 360;

function solveKepler(M, e) {
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-9) break;
  }
  return E;
}

/** Heliocentric ecliptic positions. Longitude in radians, distance in AU. */
export function planetPositions(date) {
  const T = (julianDay(date) - J2000) / 36525;
  return ELEMENTS.map(([name, a, e, I, L, varpi, node]) => {
    const at = (p) => p[0] + p[1] * T;
    const sa = at(a);
    const ecc = at(e);
    const inc = at(I) * DEG;
    const lon = at(L);
    const peri = at(varpi);
    const om = at(node);
    const M = wrap(lon - peri) * DEG;
    const E = solveKepler(M > Math.PI ? M - TAU : M, ecc);
    const xv = sa * (Math.cos(E) - ecc);
    const yv = sa * Math.sqrt(1 - ecc * ecc) * Math.sin(E);
    const nu = Math.atan2(yv, xv);
    const r = Math.hypot(xv, yv);
    const w = (peri - om) * DEG;
    const O = om * DEG;
    const u = nu + w;
    const x = r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * Math.cos(inc));
    const y = r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * Math.cos(inc));
    const z = r * Math.sin(u) * Math.sin(inc);
    return { name, x, y, z, r, lon: Math.atan2(y, x) };
  });
}

/** Geocentric Moon longitude plus phase information. */
export function moonState(date) {
  const d = julianDay(date) - J2000;
  const Lm = wrap(218.316 + 13.176396 * d);
  const Mm = wrap(134.963 + 13.064993 * d) * DEG;
  const Ms = wrap(357.529 + 0.98560028 * d) * DEG;
  const D = wrap(297.85 + 12.190749 * d) * DEG;
  const lonMoon =
    Lm +
    6.289 * Math.sin(Mm) +
    1.274 * Math.sin(2 * D - Mm) +
    0.658 * Math.sin(2 * D) +
    0.214 * Math.sin(2 * Mm) -
    0.186 * Math.sin(Ms);
  const lonSun = wrap(280.459 + 0.98564736 * d + 1.915 * Math.sin(Ms) + 0.02 * Math.sin(2 * Ms));
  const elongation = wrap(lonMoon - lonSun);
  const illumination = (1 - Math.cos(elongation * DEG)) / 2;
  const waxing = elongation < 180;
  const age = (elongation / 360) * 29.530589;
  let name;
  if (elongation < 6 || elongation > 354) name = 'New Moon';
  else if (elongation < 84) name = 'Waxing crescent';
  else if (elongation < 96) name = 'First quarter';
  else if (elongation < 174) name = 'Waxing gibbous';
  else if (elongation < 186) name = 'Full Moon';
  else if (elongation < 264) name = 'Waning gibbous';
  else if (elongation < 276) name = 'Last quarter';
  else name = 'Waning crescent';
  return { lon: wrap(lonMoon) * DEG, elongation: elongation * DEG, illumination, waxing, age, name };
}

/** Convert an ecliptic longitude (latitude 0) to right ascension (hours) and declination (deg). */
export function eclipticToEquatorial(lon) {
  const eps = 23.4393 * DEG;
  const x = Math.cos(lon);
  const y = Math.sin(lon) * Math.cos(eps);
  const z = Math.sin(lon) * Math.sin(eps);
  const ra = (Math.atan2(y, x) + TAU) % TAU;
  const dec = Math.asin(z);
  return { ra: (ra / TAU) * 24, dec: dec / DEG };
}

/** Geocentric ecliptic longitude of a planet as seen from Earth. */
export function geocentricLongitudes(date) {
  const list = planetPositions(date);
  const earth = list.find((p) => p.name === 'Earth');
  const out = { Sun: Math.atan2(-earth.y, -earth.x), Moon: moonState(date).lon };
  for (const p of list) {
    if (p.name === 'Earth') continue;
    out[p.name] = Math.atan2(p.y - earth.y, p.x - earth.x);
  }
  return out;
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatDate(date) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
