// Lantern Run - world generation: routes, rings, obstacles, terrain seeds.
// Everything is deterministic from a seed so screenshot states and replays
// always show the same valley, river and ring line.

export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable 2D hash for terrain cells: same cell, same field colour, forever.
export function cellHash(ix, iz) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const LEVELS = [
  {
    id: 1, name: 'Route 1 - Dawn Coast', short: 'Dawn Coast',
    blurb: 'Six wide rings over the waking shore. Learn the throttle.',
    rings: 6, ringRadius: 48, time: 150, wind: 2, gusts: 0,
    balloons: 3, towers: 2, flocks: 1, lanterns: 3, seed: 121901,
    sky: ['#2e4a7a', '#7fa8c9', '#f6c98b', '#ffe3b3'],
    sun: '#fff3c4', fog: 'rgba(246,201,139,0.55)',
    fields: ['#7fae56', '#97bf5e', '#c9b458', '#6f9e4e', '#a8c46a', '#d9c26a'],
    water: '#3e7fae', waterHi: '#7fc4de', mountain: '#5d7191', snow: '#f4f7fb',
    seaSide: 1, mountainH: 0.55,
  },
  {
    id: 2, name: 'Route 2 - River Valley', short: 'River Valley',
    blurb: 'Eight rings thread the river bends. Balloons drift low.',
    rings: 8, ringRadius: 40, time: 175, wind: 5, gusts: 2,
    balloons: 6, towers: 4, flocks: 2, lanterns: 4, seed: 121902,
    sky: ['#2f6fb4', '#79b5dd', '#cfe8f2', '#eef7ee'],
    sun: '#fffbe8', fog: 'rgba(207,232,242,0.45)',
    fields: ['#5da24c', '#79b657', '#a9c95c', '#4c8f43', '#c2cf6b', '#8fbf62'],
    water: '#2e7fb8', waterHi: '#8fd0e8', mountain: '#4e6e7e', snow: '#eef6fa',
    seaSide: 0, mountainH: 0.8,
  },
  {
    id: 3, name: 'Route 3 - Dusk Mountains', short: 'Dusk Mountains',
    blurb: 'Ten narrow rings, gusting crosswind, last light. Land clean.',
    rings: 10, ringRadius: 34, time: 200, wind: 9, gusts: 6,
    balloons: 8, towers: 6, flocks: 3, lanterns: 5, seed: 121903,
    sky: ['#2b2a55', '#6d4a7a', '#c96f4a', '#ffb36b'],
    sun: '#ffd9a0', fog: 'rgba(201,111,74,0.5)',
    fields: ['#5d7a4a', '#71894f', '#96854e', '#4d6b45', '#7d8a55', '#a08a58'],
    water: '#3a6b96', waterHi: '#e8a56b', mountain: '#463a63', snow: '#f7e8dd',
    seaSide: 0, mountainH: 1.25,
  },
];

// The river every route follows: a lazy S-curve the rings roughly shadow.
export function riverX(z) {
  return 210 * Math.sin(z * 0.0011) + 90 * Math.sin(z * 0.00037 + 1.7);
}

export function roadX(z) {
  return riverX(z) + 260 + 60 * Math.sin(z * 0.0009 + 0.6);
}

// Build one route: start, ordered rings, obstacles, fuel lanterns, runway.
export function buildRoute(level) {
  const rng = makeRng(level.seed);
  const rings = [];
  let x = 0;
  for (let i = 0; i < level.rings; i++) {
    const z = 700 + i * 680;
    x += (rng() - 0.5) * 340;
    x = Math.max(-420, Math.min(420, x));
    const y = 105 + rng() * 130 + (i % 3) * 18;
    rings.push({ x, y, z, r: level.ringRadius, done: false, missed: 0 });
  }
  const last = rings[rings.length - 1];
  const runway = {
    x: Math.round(last.x * 0.6), z: last.z + 1050, length: 620, width: 46,
  };

  const balloons = [];
  for (let i = 0; i < level.balloons; i++) {
    const z = 900 + rng() * (last.z - 600);
    balloons.push({
      x: riverX(z) + (rng() - 0.5) * 620, y: 80 + rng() * 150, z,
      r: 17, hue: Math.floor(rng() * 5), drift: rng() * Math.PI * 2,
    });
  }
  const towers = [];
  for (let i = 0; i < level.towers; i++) {
    const z = 1100 + rng() * (last.z - 700);
    towers.push({
      x: riverX(z) + (rng() < 0.5 ? -1 : 1) * (180 + rng() * 260),
      z, h: 120 + rng() * 90,
    });
  }
  const flocks = [];
  for (let i = 0; i < level.flocks; i++) {
    const z = 1300 + rng() * (last.z - 900);
    flocks.push({
      x: riverX(z) + (rng() - 0.5) * 400, y: 120 + rng() * 110, z,
      vx: (rng() < 0.5 ? -1 : 1) * (6 + rng() * 5), phase: rng() * 9,
    });
  }
  const lanterns = [];
  for (let i = 0; i < level.lanterns; i++) {
    const ring = rings[Math.min(rings.length - 1, 1 + i * 2)];
    lanterns.push({
      x: ring.x + (rng() - 0.5) * 220, y: ring.y + (rng() - 0.5) * 70,
      z: ring.z + 330, taken: false,
    });
  }
  return { rings, runway, balloons, towers, flocks, lanterns };
}

// Terrain cell classification used by the renderer: field, water, sand,
// village or woodland, decided purely from cell coordinates and level.
export function terrainCell(level, ix, iz) {
  const cx = ix * 120 + 60;
  const cz = iz * 120 + 60;
  const h = cellHash(ix, iz);
  if (level.seaSide && cx > 620 + 90 * Math.sin(cz * 0.0008)) return { kind: 'sea', h };
  if (level.seaSide && cx > 520 + 90 * Math.sin(cz * 0.0008)) return { kind: 'sand', h };
  if (Math.abs(cx - riverX(cz)) < 58) return { kind: 'river', h };
  if (Math.abs(cx - riverX(cz)) < 82) return { kind: 'bank', h };
  if (h > 0.93) return { kind: 'village', h };
  if (h > 0.82) return { kind: 'wood', h };
  return { kind: 'field', h };
}

export function fieldColour(level, h) {
  return level.fields[Math.floor(h * level.fields.length) % level.fields.length];
}
