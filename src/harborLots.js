import { MathUtils } from 'three';
import landUse from './landUse.js';
import seeded from './seeded.js';
import { streetBed } from './streetBeds.js';

const { abs, atan, cos, sin, PI, min, max } = Math;
const { smoothstep } = MathUtils;
const quay = 1369;
const edge = 1750;

// The quayside, canal approaches, north well and east terrace keep their
// foundations. Farther inland whole streets bend together. Two bands vary
// independently so front and rear lanes don't trace parallel sine waves.
function survey(angle, r, street) {
  if (r <= quay || r >= edge) return 0;
  const cross = sin(angle);
  const axes = smoothstep(abs(cross), .107, .201);
  const terrace = cross < 0 ? 1 : smoothstep(abs(cos(angle) - .14 * cross), .033, .119);
  const t = (r - quay) * PI / (edge - quay);
  const sweep = 16 * sin(19 * angle - .64) + 9.2 * cos(37 * angle + 2.2)
    + 4.6 * sin(72 * angle + t);
  const returnLane = 6.1 * sin(29 * angle + 1.25) + 2.9 * cos(58 * angle - .86);
  return axes * terrace * smoothstep(street, 21, 115)
    * (sweep * sin(t) + returnLane * sin(2 * t));
}

// Average the street tangent over one frontage. The same direction is used
// to steer pedestrians in the gaps between houses.
export function harborBend(angle, radius, street) {
  const side = 9 / radius;
  const left = survey(angle - side, radius, street);
  const right = survey(angle + side, radius, street);
  return -atan((right - left) / 18);
}

export function harborLot(angle, radius, span, street) {
  const offset = survey(angle, radius, street);
  if (!offset) return null;
  const bend = harborBend(angle, radius, street);
  const forward = survey(angle, radius + 14, street);
  const behind = survey(angle, radius - 14, street);
  const depth = (28 + forward - behind) * cos(bend);
  const side = sin(angle * 39 + radius * .026) + cos(angle * 73 - radius * .041);
  // Short return fronts face an alley in pairs. Keep their projecting
  // porticoes and rear additions clear of the narrower adjacent plots.
  const turn = span > 21 && street > 43 && abs(side) > 1.12 && abs(offset) > 2;
  return {
    offset, bend, depth,
    turn: turn ? Math.sign(side) * PI * .5 : 0,
  };
}

export function lotSize(lot, width, depth, skew) {
  // Leave room at the inner corner where the next roof swings back
  // towards this one. Both eaves project 43 cm beyond the wall.
  const shoulder = max(0, abs(lot.bend) - .063) * 10;
  const front = max(8, width - min(3.63, shoulder + 3.5 * abs(skew)));
  const run = max(10, min(depth + .4 * (lot.depth - 28), lot.depth - 4.4 - abs(skew) * width));
  if (lot.turn) return [run, front - 2.4];
  return [front, run];
}

// Vacant land behind the busy quay includes low storage buildings and
// open packing yards. Never fill a radial trade route or a public well.
export function packingYard(site) {
  const { angle, span, x, z } = site;
  if (span < 18 || abs(x) < 190) return null;
  const r = Math.hypot(x, z);
  const { street, density } = landUse(x, z);
  if (street < 38) return null;
  const lot = harborLot(angle, r, span, street);
  if (!lot || lot.depth < 23.5) return null;
  const random = seeded(Math.imul(Math.round(x * 10), 1299827) ^ Math.round(z * 10));
  const trade = .5 + .5 * sin(x * .025 + z * .041);
  if (random() > .21 + .32 * trade + .14 * density) return null;
  const w = min(19, span - 6) * (.74 + .26 * random());
  const d = 6.4 + 4.25 * random();
  const h = 3.55 + 2.77 * random();
  const radius = r + lot.offset;
  const yaw = angle + lot.bend + (random() < .54 ? 0 : PI);
  return {
    x: radius * sin(angle), z: radius * cos(angle), yaw, w, d, h,
    tiled: random() < .62, side: random() > .5 ? 1 : -1,
    open: random() > .4, bays: 2 + Math.floor(2.5 * random()),
  };
}

// Loading loft over the walled side of the yard. Its open bay faces the
// same doors as the shed below. Wider sheds keep a lower roof over the
// remaining bays so the two runs can drain independently.
export function loadingLoft({ w, x, z, bays, side }) {
  if (w < 10.8) return null;
  const random = seeded(Math.imul(Math.round(x * 10), 3929) ^ Math.round(z * 10));
  if (random() > .61) return null;
  const width = w * (bays === 3 ? 1 / 3 : .5);
  return {
    x: side * (w - width) / 2, w: width,
    h: 2.3 + 1.23 * random(), cheek: width * (.17 + .105 * random()),
  };
}

// Leave both footpaths through each vacant plot open. These two distances
// match the centre lines in harborGround before the sub-metre grit drift.
export function meadowPlot(site) {
  const { x, z, span, angle } = site;
  if (abs(x) < 138 || span < 19) return null;
  const use = landUse(x, z);
  if (use.density > .42 || use.street < 40 || packingYard(site)) return null;
  const r = Math.hypot(x, z);
  const sweep = 4.1 * sin(.032 * x + .041 * z) + 2.1 * cos(.071 * z);
  const radial = abs(sin(angle * 51 + .08 * sweep)) * r / 51;
  const cross = abs((r + sweep - 1380) % 57 - 28.5);
  if (min(radial, cross) < 8) return null;
  const random = seeded(Math.imul(Math.round(z), 72371) ^ Math.round(x));
  const width = min(14, span - 8);
  const beds = [[0, 0], [width * .224, -2 + random() * 3]];
  if (radial > 16 && random() < .73) beds.push([width * -.26, 1.63 + random() * 1.25]);
  return { beds, width };
}

export function plantCommons(b, { commons, groundPlan }) {
  for (const site of commons) {
    const patch = meadowPlot(site);
    if (!patch) continue;
    groundPlan(site.angle, Math.hypot(site.x, site.z), site.angle, patch.width, 8.2, true);
    streetBed(b, patch.beds, patch.width, site.x, site.z, site.angle, true);
  }
}

function storeRoof(b, roofs, yard, rear, wall) {
  const { h, w, d, tiled } = yard;
  const loft = loadingLoft(yard);
  if (!loft) {
    if (tiled) roofs.roof(0, h + .14, rear, w + .85, d + .85, d * .21);
    else b.box('limestone', 0, h + .26, rear, w + .79, .27, d + .79);
    return;
  }
  const { x, cheek } = loft;
  const center = h + loft.h / 2;
  const width = w - loft.w;
  const low = -yard.side * loft.w / 2;
  if (tiled) roofs.roof(low, h + .14, rear, width + .84, d + .84, min(width, d) * .19);
  else b.box('limestone', low, h + .26, rear, width + .79, .27, d + .79);
  b.box(wall, x, center, rear - .53, loft.w, loft.h, d - 1.06);
  for (const sign of [-1, 1]) {
    b.box(wall, x + sign * (loft.w - cheek) / 2, center, rear + d / 2 - .53,
      cheek, loft.h, 1.06);
  }
  b.box('wood', x, center, rear + d / 2 - 1.04, loft.w - cheek * 1.99, loft.h, .23);
  b.box('wood', x, h + .28, rear + d / 2 - .41, loft.w - cheek * 1.98, .31, 1.66);
  const sill = h + loft.h * .63;
  const outside = yard.side * w / 2;
  const slot = d * .45;
  b.box('dark', outside, sill, rear - .68, .085, .57, slot);
  b.box('wood', outside, sill - .32, rear - .68, .36, .12, slot + .32);
  for (const sign of [-1, 1]) {
    b.box('wood', outside, sill, rear - .68 + sign * slot / 6, .14, .59, .103);
  }
  b.box('wood', x, h + loft.h, rear, loft.w + .74, .32, d + .71);
  roofs.roof(x, h + loft.h + .155, rear, loft.w + .85, d + .85, min(loft.w, d) * .24);
}

export function buildYards(b, style) {
  for (const site of style.commons) {
    const yard = packingYard(site);
    if (!yard) continue;
    const { x, z, yaw, w, d, h, tiled, side, open, bays } = yard;
    const rear = -2.74;
    const sill = rear + d / 2;
    const wx = x + sin(yaw) * rear;
    const wz = z + cos(yaw) * rear;
    style.groundPlan(Math.atan2(wx, wz), Math.hypot(wx, wz), yaw, w, d);
    b.group(x, 12, z, yaw, () => {
      const wall = tiled ? 'plaster' : 'ashlar';
      b.box(wall, 0, h / 2, rear, w, h, d);
      b.box('dark', 0, .23, rear, w + .2, .46, d + .2);
      const overhang = tiled ? .83 : .32;
      b.box('wood', 0, h, rear, w + overhang, .3, d + overhang);
      storeRoof(b, style.roofs, yard, rear, wall);
      const span = w * .84;
      const bay = span / bays;
      const lintel = min(3.25, h - .64);
      for (let i = 0; i < bays; i += 1) {
        const u = bay * (i + .5) - span / 2;
        b.box('dark', u, lintel / 2, sill + .04, bay * .78, lintel, .16);
        b.box('wood', u, lintel / 2, sill + .12, bay * .67, lintel - .24, .08);
      }
      const end = side * (w / 2 - .23);
      b.box(wall, end, .82, sill + 3, .42, 1.64, 6);
      b.box('ashlar', end, 1.7, sill + 3, .56, .2, 6.26);
      style.pot(end - side * 1.22, sill + 2.74, 1.48);
      style.pot(end - side * 1.35, sill + 5.23, 1.15, true);
      if (open) {
        const top = lintel - .19;
        b.box('wood', 0, top, sill + 4.1, span + .41, .29, .29);
        for (let i = 0; i <= bays; i += 1) {
          b.box('wood', i * bay - span / 2, top / 2, sill + 4.1, .22, top, .22);
        }
        b.box(side > 0 ? 'cloth' : 'indigo', 0, top + .46, sill + 2.12,
          span + .54, .08, 4.61, 0, .136);
      }
    });
  }
}

// Irregular groups of shade trees on the landward side of the promenade.
// Retain a continuous walk outside the 1742 m residential band and gaps
// for the trade roads, radial alleys and the canal towpath.
export function orchardEdge(b, style) {
  const random = seeded(5419);
  for (let a = .12; a < 2 * PI - .12; a += (76 + 99 * random()) / edge) {
    if (sin(a * 19 + .7) + cos(a * 41) < -.41) continue;
    const count = 3 + Math.floor(6 * random());
    for (let k = 0; k < count; k += 1) {
      const angle = a + (k * 8 + random() * 5) / edge;
      const r = 1747 + 7.7 * random();
      const x = r * sin(angle);
      const z = r * cos(angle);
      if (z > 0 && abs(x) < 160) continue;
      if (abs(sin(17 * angle)) < .096 || landUse(x, z).street < 19) continue;
      style.groundPlan(angle, r, angle, 9, 7, true);
      b.group(x, 12, z, angle, () => style.grove(0, 0, 7 + 10 * random()));
    }
  }
}
