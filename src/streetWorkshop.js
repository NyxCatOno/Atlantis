import * as THREE from 'three';
import { streetHeight } from './hinterland.js';

const { abs, floor, min, max, sin, cos, PI } = Math;
const fract = (n) => n - floor(n);
const signs = [-1, 1];

// Cloth is tensioned at the wall and front spar. The last two rows turn
// over the spar so the weighted hem has a silhouette even from the side.
export function shopShade() {
  const sheet = new THREE.PlaneGeometry(1, 1, 32, 12);
  const { position, uv } = sheet.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const u = uv.getX(i);
    const v = (1 - uv.getY(i)) * 1.2;
    const t = min(1, v);
    const hem = max(0, v - 1) * 5;
    const belly = sin(PI * u) ** 2 * sin(PI * t);
    const wrinkle = cos(53 * u + 1.21 * t) + .45 * sin(83 * u + 3 * t);
    const gather = sin(PI * t) * (.026 * wrinkle - .013);
    const y = -.49 * t - .19 * belly + gather - hem * (.28 - .028 * wrinkle);
    position.setXYZ(i, u - .5, y, t + hem * (.036 + .018 * wrinkle));
  }
  sheet.computeVertexNormals();
  return sheet;
}

// Reserve the steps, the existing planter and a clear strip at both corners.
// Side yards have no external doors. A staggered second work surface on
// those walls breaks up the long blind ground floors facing the lanes.
export function worksite(span, entrance, seed) {
  const end = .477 * span - .74;
  const sign = (entrance ? -entrance.u : seed - .5) < 0 ? -1 : 1;
  const begin = entrance ? sign * entrance.u + entrance.r + 1.81 : -.51 * end;
  const space = end - begin;
  if (space < 2.84) return null;
  const wide = min(space, 3.41 + 3.94 * fract(seed * 3.17));
  const u = sign * (begin + wide / 2 + (space - wide) * (.67 - .62 * seed));
  return { u, wide, sign };
}

// Project the proposed frontage onto neighbouring plot axes. The extra
// setback leaves a through passage even when the adjacent house has a wing.
function clearLane(nearby, home, x, z, c, s, wide) {
  for (const other of nearby) {
    if (home === other) continue;
    const m = other.batch.instanceMatrix.array;
    const k = 16 * other.index;
    const dx = x - m[k + 12];
    const dz = z - m[k + 14];
    if (abs(dx) > 45 || abs(dz) > 45 || other.batch.instanceColor.array[3 * other.index] < 0) continue;
    const dx1 = m[k];
    const dz1 = m[k + 2];
    const dx2 = m[k + 8];
    const dz2 = m[k + 10];
    const a = .5 * wide + .44;
    const b = 2.75;
    if (abs(dx * dx1 + dz * dz1) > .5 * (dx1 ** 2 + dz1 ** 2)
      + a * abs(c * dx1 - s * dz1) + b * abs(s * dx1 + c * dz1)) continue;
    if (abs(dx * dx2 + dz * dz2) > .5 * (dx2 ** 2 + dz2 ** 2)
      + a * abs(c * dx2 - s * dz2) + b * abs(s * dx2 + c * dz2)) continue;
    return false;
  }
  return true;
}

export function workshop(home, nearby, face, layers) {
  const { span, side, sx, sz, entrance, sills, tier, edge, c, s, x, y, z } = face;
  const { prop, part, stone, wood, goods } = layers;
  const seed = fract(sx * 6.73 + sz * 2.97 + side * .382);
  if (side && seed < (side === 2 ? .67 : .25)) return;
  const site = worksite(span, entrance, seed);
  if (!site) return;
  const { u, wide, sign } = site;
  const style = fract(sx * 5.11 + sz * 7.63 + side * .69);
  const px = x + c * u + s * (edge + 1.11);
  const pz = z - s * u + c * (edge + 1.11);
  if (!clearLane(nearby, home, px, pz, c, s, wide)) return;
  const low = streetHeight(px, pz) - y;
  const mount = min(3.92, tier * .86 + 1.21 - low);
  const beam = style > .42 ? 0x74412a : 0x594233;
  const cap = seed < .61 ? 0x8d8075 : 0x796c60;
  const supports = [];
  const lip = low + mount;
  const under = sills.filter((win) => abs(win.u - u) < .5 * wide + win.radius);
  if (mount > 3.07 && (!side || style > .41) && under.every((win) => win.top < lip - .25)) {
    for (const end of signs) {
      for (let inset = .094; inset < min(wide * .25, 1.48); inset += .137) {
        const a = u + end * (.5 * wide - inset);
        if (under.every((win) => abs(a - win.u) > win.radius)) {
          supports.push(a);
          break;
        }
      }
    }
  }
  const shaded = supports.length === 2;
  if (shaded) {
    const depth = 1.37 + .74 * seed;
    prop(goods.shade[floor(style * 3)], u, lip, .06, wide, 1, depth);
    part(wood, u, lip - .057, .045, wide + .21, .123, .19, beam);
    part(wood, u, lip - .54, depth + .048, wide + .24, .109, .1, beam);
    for (const a of supports) {
      part(wood, a, lip - .82, .085, .123, 1.66, .149, beam);
      part(wood, a, lip - .299, .06 + depth / 2, .107, .112, Math.hypot(.49, depth),
        beam, Math.atan2(.49, depth));
      part(wood, a, lip - 1.05, .06 + depth / 2, .093, .125, Math.hypot(1.02, depth),
        beam, -Math.atan2(1.02, depth));
    }
  }

  // Small stepped footings take up the local change in level. Abort the
  // floor display on steeper banks where a single slab would float.
  const delta = wide * .5;
  const left = streetHeight(px - c * delta, pz + s * delta) - y;
  const right = streetHeight(px + c * delta, pz - s * delta) - y;
  if (max(abs(left - low), abs(right - low)) > .21) return;
  const level = max(left, right, low) + .091;
  const pieces = Math.ceil(wide / 1.23);
  const run = wide / pieces;
  for (let i = 0; i < pieces; i += 1) {
    const tone = fract(seed * (i + 1) * 3.64);
    part(stone, u + (i + .5 - pieces / 2) * run, level - .36, .559,
      run - .012, .72, 1.14 + .103 * tone, tone < .34 ? 0x766860 : cap);
  }
  const shelf = wide * (.46 + .176 * style);
  const mid = u - sign * (wide * .435 - shelf / 2);
  const raised = shaded && seed > .29;
  const high = raised ? .823 : .489;
  const top = level + high;
  const surface = raised ? wood : stone;
  const legs = raised ? .115 : .39;
  for (const end of signs) {
    const a = mid + end * (.5 * shelf - legs * .65 - .067);
    if (raised) {
      for (const dz of signs) {
        part(wood, a, level + high * .5, .67 + dz * .251, legs, high, legs, beam);
      }
      part(wood, a, level + .29, .67, .092, .092, .548, beam);
    } else {
      part(stone, a, level + .189, .67, legs, .388, .46, 0x877565);
    }
  }
  if (raised) {
    for (const offset of signs) {
      part(wood, mid, level + .346, .67 + offset * .115, shelf - .18, .1, .096, beam);
    }
  }
  part(surface, mid, top - .057, .67, shelf, .114, .691, raised ? 0x946444 : cap);
  if (home.distance > 58) return;
  const pot = u + sign * (wide * .5 - .514);
  prop(goods.vessel, pot, level, .613, .68 + .28 * style, .31 + seed * .62, home.distance);
  if (raised && style > .59) {
    const length = min(1.18, shelf * .53);
    prop(goods.drape[floor(seed * 3)], mid - length * .26, top - .013, .997,
      length, .619, .76);
    prop(goods.vessel, mid + shelf * .351, top, .685, .511, .152, home.distance);
    const stock = shelf * .71;
    for (let i = 0; i < 6; i += 1) {
      const cut = fract(style * 9.18 + i * .377);
      part(wood, mid + shelf * (.062 - .14 * cut), level + .435 + .079 * floor(i / 2),
        .548 + .23 * (i % 2), stock * (.66 + cut * .28), .079, .203,
        i % 3 ? 0x8c5737 : 0x70482e);
    }
  } else if (raised || style > .64) {
    const count = min(2 + floor(seed * 3), floor(shelf / .58));
    for (let i = 0; i < count; i += 1) {
      const batch = fract(i * i * .213 + seed * 3.21);
      const shuffle = fract(i * .427 + seed * 1.27);
      const a = mid + (i + .36 + .24 * shuffle - count / 2) * shelf / count;
      prop(goods.vessel, a, top, .593 + .16 * shuffle, .262 + batch * .245, batch * .26, home.distance);
    }
  }
}
