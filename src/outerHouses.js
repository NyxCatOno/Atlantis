import { quarter } from './outerRoofs.js';
import { MathUtils } from 'three';
import { overlaps } from './precincts.js';
import { streetHeight } from './hinterland.js';

const { abs, cos, floor, max, min, PI, sin } = Math;
const fract = (x) => x - floor(x);

// Bend whole rows along two crossing streets. Each shear moves only
// across its own axis, so adjoining houses keep most of their separation.
// Taper to zero near the quay, avenues, canal and coastal market.
export function streetBend(x, z, free) {
  const radius = Math.hypot(x, z);
  const bank = z > 0 ? abs(x) : radius;
  const reach = MathUtils.smoothstep(radius, 1840, 1920)
    * (1 - MathUtils.smoothstep(radius, 5990, 6170))
    * MathUtils.smoothstep(bank, 57, 149)
    * MathUtils.smoothstep(free, 2, 56);
  const a = .028 * x + 1.09 * sin(z * .0087);
  const b = .024 * z - .67 * sin(x * .0093);
  return {
    x: x + reach * 7.8 * sin(b), z: z + reach * 8.6 * sin(a),
    yaw: reach * (.094 * cos(b) - .12 * cos(a)),
  };
}

const key = (x, z) => floor(x / 80) * 1024 + floor(z / 80);

// Rotate the whole house, loft and wings together. Reserve the neighbours
// first, then replace only the footprints of accepted moves. The original
// grid remains conservative for the maximum 12 m displacement.
export function bendStreets(parcels, mark, height) {
  const cells = new Map();
  for (const lot of parcels) {
    const id = key(lot.x, lot.z);
    if (!cells.has(id)) cells.set(id, []);
    cells.get(id).push(lot);
    lot.walls = lot.parts.filter(({ data, i }) => data[i + 8] > 0).map(({ data, i }) => ({
      x: data[i], z: data[i + 2], w: data[i + 5] / 2, d: data[i + 6] / 2,
      c: cos(data[i + 4]), s: sin(data[i + 4]),
    }));
  }
  function free(lot, walls) {
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        const others = cells.get(key(lot.x + i * 80, lot.z + j * 80));
        if (!others) continue;
        for (const other of others) {
          if (lot === other || abs(lot.x - other.x) > 67 || abs(lot.z - other.z) > 67) continue;
          for (const a of walls) {
            for (const b of other.walls) if (overlaps(a, b)) return false;
          }
        }
      }
    }
    return true;
  }
  for (const lot of parcels) {
    const { x, z, bend, parts } = lot;
    if (bend) {
      const c = cos(bend.yaw);
      const s = sin(bend.yaw);
      const px = (u, v) => bend.x + c * (u - x) + s * (v - z);
      const pz = (u, v) => bend.z - s * (u - x) + c * (v - z);
      const moved = lot.walls.map((p) => ({
        x: px(p.x, p.z), z: pz(p.x, p.z), w: p.w, d: p.d,
        c: c * p.c - s * p.s, s: s * p.c + c * p.s,
      }));
      if (free(lot, moved)) {
        lot.walls = moved;
        const lift = streetHeight(bend.x, bend.z) - streetHeight(x, z);
        for (const { data, i } of parts) {
          const u = data[i];
          const v = data[i + 2];
          data[i] = px(u, v);
          data[i + 1] += lift;
          data[i + 2] = pz(u, v);
          data[i + 4] += bend.yaw;
        }
      }
    }
    for (const { data, i, flat } of parts) {
      if (data[i + 8] < 0) continue;
      const w = data[i + 5];
      const d = data[i + 6];
      mark(data[i], data[i + 2], (w + d) * .37);
      height(data[i], data[i + 2], w, d, data[i + 4], (flat ? .84 : .89) * data[i + 3]);
    }
  }
}

// An inherited plot may be divided between two households, or a family
// may extend the rear range around a court. Keep the original plot corners,
// even at the canal. The same pieces feed both LODs, joinery and shadows.
export default function splitHouse(x, z, w, d, h, angle, flat, wing) {
  if (min(w, d) < 10.6 || max(w, d) < 13.8) return null;
  // Building customs spread along different streets from the tile suppliers.
  const custom = quarter(.73 * z + 417, -.73 * x - 902);
  const choice = fract(x * .6181 - z * .1639);
  // Larger undivided plots can afford to turn one span back round a
  // courtyard. Use that area for a side range rather than a second ridge.
  const deep = MathUtils.smoothstep(min(w, d), 12, 19);
  if (!wing && choice > .148 + .08 * custom + .053 * deep) return null;
  const layout = fract(z * .3307 + x * .1973);
  const shift = fract(.2761 * x - .4973 * z);
  const reach = fract(.1793 * z - .4937 * x);
  const side = wing?.side ?? (shift < .5 ? -1 : 1);
  const returnFlat = wing?.flat ?? !flat;
  const across = d > w * (1.02 + custom * .32);
  const width = across ? d : w;
  const depth = across ? w : d;
  const yaw = angle + (across ? PI / 2 : 0) + (reach < .48 ? PI : 0);
  const c = cos(yaw);
  const s = sin(yaw);
  const parts = [];
  function range(u, v, span, run, rise, level, facing = 0) {
    // On narrow wings limit the ridge pitch and keep a full ground storey.
    const height = min(max(5.9, rise), min(span, run) * (level ? 1.68 : 1.55));
    const transverse = abs(facing) === 1;
    parts.push({
      x: x + c * u + s * v, z: z - s * u + c * v,
      angle: yaw + facing * PI / 2,
      w: transverse ? run : span, d: transverse ? span : run,
      h: level ? height / .84 : height, flat: level,
    });
  }

  const lower = h * (.55 + .26 * reach);
  if (layout < .34 - .48 * custom && width >= 12.3) {
    // Staggered street fronts. The alley runs between the two ranges.
    const gap = 1.42 + .88 * shift;
    const wide = (width - gap) * (.51 + .082 * reach);
    const narrow = width - gap - wide;
    const inset = depth * (.18 + .22 * shift);
    range(-side * (width - wide) / 2, -.057 * depth, wide, .886 * depth, h, flat, -side);
    range(side * (width - narrow) / 2, inset / 2, narrow, depth - inset,
      lower, returnFlat, side);
    return parts;
  }

  const court = width >= 17.8 && depth >= 13.6 && layout > .79 - .38 * custom;
  const back = depth * (.49 + .096 * shift);
  const front = depth - back;
  const arm = max(4, width * (court ? .245 + .062 * reach : .34 + .27 * reach));
  // Back doors face the street and the wings open into the yard. A slightly
  // recessed corner leaves a reveal between the two outside walls.
  range(0, -front / 2, width, back, h, flat, 2);
  const offset = court ? .96 : .27 + .685 * fract(.231 * x + .724 * z);
  range(side * offset * (width - arm) / 2, back / 2, arm, front, lower, returnFlat, -side);
  if (court) {
    const opposite = width * (.24 + .079 * shift);
    const setback = front * (.08 + .215 * reach);
    range(-side * .94 * (width - opposite) / 2, (back - setback) / 2,
      opposite, front - setback, h * (.87 + shift * .22), !returnFlat, side);
  }
  return parts;
}

// A public hall should read as a landmark among the houses. Its peristyle
// and roof share one footprint, with low aisles or a transverse end hall.
export function portico(x, z) {
  const masonry = quarter(x, z);
  const span = fract(x * .245 - z * .874);
  const run = fract(x * .227 + z * .361);
  const w = 47 + 19 * span;
  const d = 25 + 10 * run;
  const cornice = 17.5 + 5.2 * fract(.643 * z - .528 * x) + 2 * masonry;
  const style = fract(x * .831 + z * .719) + .34 * masonry;
  const rise = 6.8 + run * 2.9;
  const caps = [];
  if (style < .34) {
    caps.push({ u: 0, v: 0, w, d, h: rise });
  } else if (style < .66) {
    const nave = d * (.41 + .18 * span);
    caps.push({ u: 0, v: 0, w, d: nave, h: rise + 1.5 });
    for (const end of [-1, 1]) {
      caps.push({ u: 0, v: end * (d + nave) / 4, w, d: (d - nave) / 2, h: rise * .47 });
    }
  } else {
    const front = w * (.27 + .12 * run);
    const end = span < .46 ? -1 : 1;
    caps.push({ u: end * (w - front) / 2, v: 0, w: d, d: front, h: rise + .8, across: true });
    caps.push({ u: -end * front / 2, v: 0, w: w - front, d: .76 * d, h: rise * .56 });
  }
  return { w, d, cornice, caps };
}
