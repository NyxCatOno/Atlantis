import { streetHeight } from './hinterland.js';
import { marketLane } from './coastalMarket.js';

const { abs, cos, sin, PI } = Math;
const block = 64;
const key = (x, z) => Math.floor(x / block) * 1024 + Math.floor(z / block);

// Test both sets of axes. A circle alone would reject most of the narrow
// plots between neighbouring roofs, especially on the curve of the harbour.
function overlaps(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dot = abs(a.c * b.c + a.s * b.s);
  const cross = abs(a.s * b.c - a.c * b.s);
  return abs(dx * a.c - dz * a.s) < a.w + dot * b.w + cross * b.d
    && abs(dx * a.s + dz * a.c) < a.d + cross * b.w + dot * b.d
    && abs(dx * b.c - dz * b.s) < b.w + dot * a.w + cross * a.d
    && abs(dx * b.s + dz * b.c) < b.d + cross * a.w + dot * a.d;
}

// Build on the rear or flank of a house, leaving an opening at the
// opposite end to the shaded bench. All pieces use the district batches.
function enclose(plot, stone, trees, mark, height, seed) {
  const { x, z, c, s, yaw, w, d } = plot;
  const level = streetHeight(x, z);
  const h = 1.41 + seed * 1.16;
  const lime = seed < .45 ? 0xcab496 : 0xb49b78;
  const coping = seed < .67 ? 0x995a41 : 0xe1c49e;
  const end = sin(x * .67 - z) < 0 ? -1 : 1;
  function piece(u, v, y, width, depth, tall, tint) {
    stone.push(x + c * u + s * v, level + y, z - s * u + c * v,
      tall, yaw, width, depth, tint, .81 + seed * .19);
  }
  for (const side of [-1, 1]) {
    const u = side * (w - .23);
    piece(u, -.27, h / 2 - .55, .46, 2 * d + .54, h + 1.1, lime);
    piece(u, -.27, h + .075, .56, 2 * d + .54, .15, coping);
  }
  const span = 2 * w - 2.32;
  piece(end * .72, d - .25, h / 2 - .55, span, .5, h + 1.1, lime);
  piece(end * .72, d - .25, h + .075, span + .07, .61, .15, coping);
  if (w > 4.6 && seed > .32) {
    // Recessed loggia supported by the party wall and two freestanding piers.
    const u = end * (w - 1.67);
    const y = h + 1.28;
    for (const v of [-.33 * d, .69 * d]) {
      piece(u - end * 1.08, v, y / 2 - .51, .35, .35, y + 1.02, lime);
      piece(end * (w - .23), v, h + .65, .38, .42, 1.1, lime);
    }
    piece(u, .15 * d, y, 3.15, 1.51 * d, .26, coping);
  }
  mark(x, z, d);
  const slim = w < 5 || cos(x * .36 + z) < .36;
  const r = Math.min(slim ? 1.58 : 3.35, w * .54, d * .87);
  const tall = (slim ? 10.8 : 6.7) * (.91 + .55 * abs(cos(yaw + z)));
  const u = -.32 * end * w;
  const tx = x + c * u + s * d * .11;
  const tz = z - s * u + c * d * .11;
  trees.push(tx, streetHeight(tx, tz) - .59, tz, tall, x + z, r, r,
    slim ? 0x435639 : 0x829059, .87 + .21 * seed);
  mark(tx, tz, r, true);
  height(tx, tz, r * 1.5, r * 1.5, 0, tall * .72);
}

export function precincts(houses, roofs, stone, trees, layout) {
  const { start, end, sector, count, mark, height, landUse } = layout;
  const span = 2 * PI / count;
  const centre = (sector + .5) * span;
  const parcels = new Map();
  function reserve(plot) {
    const id = key(plot.x, plot.z);
    if (!parcels.has(id)) parcels.set(id, []);
    parcels.get(id).push(plot);
  }
  const plots = [];
  for (const group of [houses, roofs, trees, stone]) {
    for (let i = 0; i < group.length; i += 9) {
      const x = group[i];
      const z = group[i + 2];
      const yaw = group[i + 4];
      if (group[i + 8] < 0) continue;
      const tree = group === trees;
      const w = group[i + 5] * (tree ? .27 : .5);
      const d = group[i + 6] * (tree ? .27 : .5);
      const plot = { x, z, yaw, w, d, c: cos(yaw), s: sin(yaw) };
      reserve(plot);
      if (!tree && group !== stone && Math.min(w, d) > 4.3) plots.push(plot);
    }
  }
  function free(candidate, home) {
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        const group = parcels.get(key(candidate.x + i * block, candidate.z + j * block));
        if (group?.some((b) => b !== home && overlaps(candidate, b))) return false;
      }
    }
    return true;
  }
  for (const home of plots) {
    const { x, z } = home;
    const port = z > 0 && abs(x) < 384;
    const chance = port ? .64 : start < 2000 ? .3 : .071;
    const wave = Math.sin(x * 7.27 + z * 3.83) * 1713.232;
    if (wave - Math.floor(wave) > chance) continue;
    const seed = .5 + .5 * sin(x * .35 - z * .418);
    const flank = seed < .23 ? -1 : seed > .78 ? 1 : 0;
    const yaw = home.yaw + (flank ? flank * PI / 2 : PI);
    const w = Math.min(7.8, (flank ? home.d : home.w) * (.57 + .24 * seed));
    const d = 2.16 + 1.81 * abs(sin(x - z));
    if (w < 3.36) continue;
    const c = cos(yaw);
    const s = sin(yaw);
    const shift = (flank ? home.w : home.d) * .954 + d;
    const px = x + s * shift;
    const pz = z + c * shift;
    const r = Math.hypot(px, pz);
    const edge = Math.hypot(w, d) + 1.92;
    const delta = Math.atan2(px, pz) - centre;
    const bearing = abs(Math.atan2(sin(delta), cos(delta)));
    if (r < Math.max(1760, start) + edge || r > end - edge || r * (span / 2 - bearing) < edge
      || (pz > 0 && abs(px) < 42 + edge) || marketLane(px, pz, edge)) continue;
    const plot = { x: px, z: pz, yaw, w: w + .95, d: d + .95, c, s };
    if (!free(plot, home)) continue;
    const use = landUse(px, pz);
    if (use.street < edge + 6 || use.plaza) continue;
    // The square widens near the crossroads. Check the coping stones
    // at each end of the two walls, including the overhang at the house.
    const obstructs = [w + .1, -w - .1].some((u) => [d + .1, -d - .6].some((v) => {
      const corner = landUse(px + c * u + s * v, pz - s * u + c * v);
      return corner.plaza || corner.street < 5;
    }));
    if (obstructs) continue;
    reserve(plot);
    layout.onCourt?.(x, z, flank);
    enclose({ ...plot, w, d }, stone, trees, mark, height, seed);
  }
}
