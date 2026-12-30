import { quarter } from './outerRoofs.js';
import { MathUtils } from 'three';
import { overlaps } from './precincts.js';
import { streetHeight } from './hinterland.js';

const { abs, cos, floor, max, min, PI, sin } = Math;
const fract = (x) => x - floor(x);

// Follow two older trails across the radial survey. Shear along the first
// trail before sampling the second, keeping the occupied area continuous.
// The derivative turns the eaves of neighbouring houses together.
export function streetBend(x, z, free) {
  const radius = Math.hypot(x, z);
  const bank = z > 0 ? abs(x) : radius;
  const reach = MathUtils.smoothstep(radius, 1800, 1890)
    * (1 - MathUtils.smoothstep(radius, 6120, 6230))
    * MathUtils.smoothstep(bank, 51, 135)
    * MathUtils.smoothstep(free, 2, 46);
  const u = .8 * x - .6 * z;
  const v = .6 * x + .8 * z;
  const along = .032 * v + 2.35 * sin(v * .009);
  const du = 16 * sin(along) + 6 * sin(.047 * v);
  const across = .031 * (u + du) + 1.83 * sin((u + du) * .012);
  const dv = 15 * sin(across) - 5.1 * sin(.051 * (u + du));
  const bearing = .34 * cos(along) - .34 * cos(across)
    + .41 * quarter(x * 1.37 - 87, z * 1.37 + 541);
  return {
    x: x + reach * (.8 * du + .6 * dv),
    z: z + reach * (-.6 * du + .8 * dv),
    yaw: reach * bearing,
  };
}

const key = (x, z) => floor(x / 64) * 1024 + floor(z / 64);

// Fit a run of houses together. Register fixed plots first, then the larger
// compounds. A blocked frontage can step back along its lane, but never put
// a wing over the neighbour's roof or step across a road or a district edge.
export function bendStreets(parcels, mark, height, boundary, halls = []) {
  const cells = new Map();
  const moving = [];
  function reserve(walls) {
    for (const wall of walls) {
      const id = key(wall.x, wall.z);
      if (!cells.has(id)) cells.set(id, []);
      cells.get(id).push(wall);
    }
  }
  function free(a) {
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        const others = cells.get(key(a.x + i * 64, a.z + j * 64));
        if (!others) continue;
        for (const b of others) if (overlaps(a, b)) return false;
      }
    }
    return !boundary || boundary(a);
  }
  reserve(halls);
  function clear(parts) {
    for (const { data, i } of parts) data[i + 8] = 0;
    parts.length = 0;
  }
  for (const lot of parcels) {
    const walls = [];
    let area = 0;
    for (const { data, i } of lot.parts) {
      if (data[i + 8] < 0) continue;
      const w = data[i + 5] / 2;
      const d = data[i + 6] / 2;
      walls.push({
        x: data[i], z: data[i + 2], w, d,
        c: cos(data[i + 4]), s: sin(data[i + 4]),
      });
      area += w * d;
    }
    if (lot.bend) moving.push({ lot, area, walls });
    else if (!boundary || walls.every(free)) reserve(walls);
    else clear(lot.parts);
  }
  moving.sort((a, b) => b.area - a.area);
  for (const { lot, walls } of moving) {
    const { x, z, bend, parts } = lot;
    function fit(tx, tz, yaw) {
      const c = cos(yaw);
      const s = sin(yaw);
      const px = (u, v) => tx + c * (u - x) + s * (v - z);
      const pz = (u, v) => tz - s * (u - x) + c * (v - z);
      const moved = [];
      for (const p of walls) {
        const candidate = {
          x: px(p.x, p.z), z: pz(p.x, p.z), w: p.w, d: p.d,
          c: c * p.c - s * p.s, s: s * p.c + c * p.s,
        };
        if (!free(candidate)) return false;
        moved.push(candidate);
      }
      reserve(moved);
      const lift = streetHeight(tx, tz) - streetHeight(x, z);
      for (const { data, i } of parts) {
        const u = data[i];
        const v = data[i + 2];
        data[i] = px(u, v);
        data[i + 2] = pz(u, v);
        // The stair room rides on its roof. A separate wing bears on
        // the hillside under its own foundation, even after a turn.
        const wing = data[i + 8] > 0 && (u !== x || v !== z);
        data[i + 1] += wing
          ? streetHeight(data[i], data[i + 2]) - streetHeight(u, v) : lift;
        data[i + 4] += yaw;
      }
      return true;
    }
    if (fit(bend.x, bend.z, bend.yaw)) continue;
    if (boundary) {
      const dx = bend.x - x;
      const dz = bend.z - z;
      if (fit(x + dx * .58, z + dz * .58, bend.yaw * .82)
        || fit(x + dx * .27, z + dz * .27, bend.yaw * .41)
        || fit(x, z, 0)) continue;
      // A narrow plot may be reached from the lane at either side.
      const { c, s, w, d } = walls[0];
      const gap = min(w, d) * .73;
      if (fit(bend.x + c * gap, bend.z - s * gap, bend.yaw)
        || fit(bend.x - c * gap, bend.z + s * gap, bend.yaw)
        || fit(bend.x + s * gap, bend.z + c * gap, bend.yaw)
        || fit(bend.x - s * gap, bend.z - c * gap, bend.yaw)) continue;
      clear(parts);
    } else reserve(walls);
  }
  for (const { parts } of parcels) {
    for (const { data, i, flat } of parts) {
      if (data[i + 8] <= 0) continue;
      const w = data[i + 5];
      const d = data[i + 6];
      mark(data[i], data[i + 2], (w + d) * .37);
      height(data[i], data[i + 2], w, d, data[i + 4], (flat ? .84 : .89) * data[i + 3]);
    }
  }
}

// A public hall can sit between two homes in the same batch. Retain its
// roof and remap the offsets of the remaining homes for the drying racks.
function compact(data) {
  const index = new Int32Array(data.length / 9);
  let end = 0;
  for (let i = 0; i < data.length; i += 9) {
    if (data[i + 8] === 0) continue;
    index[i / 9] = end;
    if (i !== end) data.copyWithin(end, i, i + 9);
    end += 9;
  }
  data.length = end;
  return index;
}

export function retainLots(parcels, houses, roofs) {
  const house = compact(houses);
  const roof = compact(roofs);
  for (const { parts } of parcels) {
    for (const part of parts) part.i = (part.flat ? roof : house)[part.i / 9];
  }
}

// An inherited plot may be divided between two households, or a family
// may extend the rear range around a court. Keep the original plot corners,
// even at the canal. The same pieces feed both LODs, joinery and shadows.
export default function splitHouse(x, z, w, d, h, angle, flat, wing) {
  const compactLot = min(w, d) < 10.6 || max(w, d) < 13.8;
  if (compactLot && (!wing || min(w, d) < 7.8 || max(w, d) < 9.6)) return null;
  // Building customs spread along different streets from the tile suppliers.
  const custom = quarter(.73 * z + 417, -.73 * x - 902);
  const choice = fract(x * .6181 - z * .1639);
  // Larger undivided plots can afford to turn one span back round a
  // courtyard. Use that area for a side range rather than a second ridge.
  const deep = MathUtils.smoothstep(min(w, d), 12, 19);
  if (!wing && choice > .159 + .106 * custom + .063 * deep) return null;
  const layout = fract(z * .3307 + x * .1973);
  const shift = fract(.2761 * x - .4973 * z);
  const reach = fract(.1793 * z - .4937 * x);
  const side = wing?.side ?? (shift < .5 ? -1 : 1);
  const returnFlat = wing?.flat ?? !flat;
  const across = compactLot ? d < w : d > w * (1.02 + custom * .32);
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
  if (compactLot) {
    // On short lots a lean-to starts at the back wall. It must not cut
    // through a tiled ridge or sit over the windows of the main range.
    const rear = max(4.05, depth * (.34 + .12 * shift));
    const arm = max(4.2, width * (.47 + .24 * reach));
    range(0, -rear / 2, width, depth - rear, h, flat, 2);
    range(side * (width - arm) * .5, (depth - rear) / 2, arm, rear,
      lower, returnFlat, -side);
    return parts;
  }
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
