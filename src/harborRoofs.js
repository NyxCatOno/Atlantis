import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import seeded from './seeded.js';
import { courtFittings } from './roofTerrace.js';

const { min, PI } = Math;
const sides = [-1, 1];
const bar = (x, y, z, w, h, d, angle = 0) => new THREE.BoxGeometry(w, h, d)
  .rotateX(angle).translate(x, y, z);

// Keep the ground walls and foundations intact. On larger inherited
// plots a lighter upper range runs along the back or one of the flanks.
// Leave room for a full-height shop below and a usable drying terrace.
export function setback(site, district, w, d, h, stories) {
  const minimum = stories === 3 ? 7.3 : 4.7;
  if (!site || stories < 2 || min(w, d) < 12.1 || h < minimum + 3.65) return null;
  const { x, z } = site;
  const random = seeded(Math.imul(Math.round(x * 100), 95177) ^ Math.round(z * 100));
  const street = Math.sin(.018 * x - .033 * z) * .55 + .45 * district;
  if (random() > .43 + street * .31) return null;
  const flank = random() < .47 + .24 * district;
  const side = random() < (flank ? .5 : .28) ? 1 : -1;
  const length = flank ? w : d;
  const run = min(length - 8.7, 3.7 + .22 * length * random());
  const narrow = .69 + random() * .25;
  const width = flank ? w - run : min(w - 1.1, Math.max(9.4, w * narrow));
  const depth = flank ? min(d - 1.1, Math.max(9.4, d * narrow)) : d - run;
  const shift = random() * .72 - .36;
  const upper = min(h - minimum, 3.46 + 1.41 * random());
  return {
    w: width, d: depth, h: upper, base: h - upper,
    x: (w - width) * (flank ? side * .414 : shift),
    z: (d - depth) * (flank ? shift : side * .414),
    facade: [3, 4, 5, 9][Math.floor(random() * 4)],
    flank, side, run,
  };
}

// Keep the four original parcel draws even when the roof is rebuilt.
// Leave a continuous passage to one side of the stair, and keep the
// projecting eaves inside the deck and clear of any perimeter parapet.
export function loftPlan(site, district, width, depth, random) {
  const across = random(.33, .6);
  const along = random(.47, .68);
  const h = random(3.4, 5.9);
  const side = random() < .5 ? -1 : 1;
  if (!site || min(width, depth) < 10) {
    const w = width * across;
    const d = depth * along;
    return { w, d, h, x: side * (width - w) * .4, z: -(depth - d) * .36 };
  }
  const parcel = seeded(Math.imul(Math.round(site.x * 100), 55733) ^ Math.round(site.z * 100));
  const back = parcel() < .38 + .28 * district;
  const lateral = !back && parcel() < .47;
  const span = back ? .75 + .17 * parcel() : across;
  const run = back ? .33 + .11 * parcel() : (lateral ? .81 : along);
  const w = Math.max(4.8, min(width - 2, width * span));
  const d = Math.max(4.6, min(depth - 2, depth * run));
  const x = side * ((width - w) / 2 - .98) * (.58 + .42 * parcel());
  const z = (parcel() < .36 ? 1 : -1) * ((depth - d) / 2 - .98) * (.62 + .38 * parcel());
  return { w, d, h, x, z };
}

// The long room backs onto one edge of the roof. Its shorter return is
// either a solid store or an open colonnade. In the wider courts a second,
// shorter row of posts shelters the other side of the central light well.
export function courtPlan(site, width, depth, height, district, pitched) {
  if (!site || min(width, depth) < 10.5) return null;
  const random = seeded(Math.imul(Math.round(site.x * 100), 47351) ^ Math.round(site.z * 100));
  if (random() > (pitched ? .56 : .41) + .22 * district) return null;
  const across = random() < .43;
  const turn = (random() < .5 ? PI : 0) + (across ? PI / 2 : 0);
  const w = across ? depth : width;
  const d = across ? width : depth;
  const end = random() < .5 ? 1 : -1;
  const clearance = height > 11 ? .42 : 1.15;
  const length = min(d - 5.3, d * (.37 + .19 * random()));
  const run = length - clearance;
  const facade = [3, 4, 5][Math.floor(random() * 3)];
  const room = {
    x: 0, z: (length - d + clearance) / 2, w: w - 2 * clearance, d: run,
    h: height > 11 ? 2.3 + random() : 3.87 + 1.26 * random(),
    tiled: random() < (pitched ? .79 : .4),
    facade: height > 11 ? null : (run < 7.8 ? 9 : facade),
  };
  const returns = [];
  const pair = w >= 15 && d > 13 && random() < .42 - .19 * district;
  for (const side of pair ? [end, -end] : [end]) {
    const span = min(6.65, w * (.237 + .113 * random()));
    const limit = min(d - length - 1.25, 10.86);
    const depth = limit * (side === end ? 1 : .57 + .34 * random());
    const solid = side === end && random() < (height > 11 ? .48 : .23);
    returns.push({
      x: side * (w - span - .76) / 2, z: length - d / 2 + .84 + depth / 2,
      w: span, d: depth, h: (solid ? 1.24 : 2.65) + random() * .69,
      solid, tiled: random() < (solid ? .58 : .23),
    });
  }
  return { turn, w, d, room, returns };
}

function colonnade(detail) {
  const parts = [];
  for (const side of sides) {
    const x = side * .449;
    parts.push(bar(x, .94, 0, .063, .086, .98));
    for (const bay of [-.453, 0, .453]) {
      parts.push(bar(x, .46, bay, .053, .916, .036));
      if (detail) {
        parts.push(bar(x, .105, bay, .07, .211, .046),
          bar(x, .869, bay, .079, .063, .073));
        for (const sign of sides) {
          if (sign * bay > 0) continue;
          parts.push(bar(x, .806, bay + sign * .06, .034, .259, .025, sign * .49));
        }
      }
    }
  }
  if (detail) {
    for (let i = -4; i <= 4; i += 1) {
      parts.push(bar(0, .978, i * .118, 1.06, .047, .022));
    }
  }
  return mergeGeometries(parts);
}

const posts = colonnade(true);
posts.userData.distant = colonnade(false);
posts.userData.detailDistance = 186;

// Linen hung from the outside beam of an open return. Its upper edge
// follows the timber, with more slack and a rolled hem at the lower edge.
const sheet = new THREE.PlaneGeometry(1, 1, 14, 6);
const cloth = sheet.attributes.position;
for (let i = 0; i < cloth.count; i += 1) {
  const x = cloth.getX(i);
  const t = .5 - cloth.getY(i);
  const fold = Math.sin(24 * x + 1.4 * t) + .51 * Math.sin(44 * x - t);
  cloth.setXYZ(i, x, -t * (1 + .021 * fold), t * (.09 + .052 * fold) + .035 * t * t);
}
sheet.computeVertexNormals();
sheet.userData.detailDistance = 164;

function laundry(b, wing) {
  const { x, z, h, w, d } = wing;
  const random = seeded(Math.round(d * 91711 + w * 62771 + h * 16381));
  if (d < 3.76 || random() > .65) return;
  const side = Math.sign(x);
  const width = min(2.84, d * (.23 + .091 * random()));
  const turn = side * PI / 2;
  const end = random() > .5 ? 1 : -1;
  const dye = Math.floor(random() * 5);
  b.add(`marketDye${dye}`, sheet, x + side * w * .479, h * .949, z + end * d * .225,
    turn, 0, 0, width, h * (.4 + .23 * random()), 1);
}

// Drainage breaks separate the short sides of the coping at the corners.
const coping = mergeGeometries(sides.flatMap((side) => [
  bar(side * .492, .295, 0, .016, .59, .945),
  bar(0, .295, side * .492, .985, .59, .016),
]));
coping.userData.detailDistance = 314;

// Slats shade a recessed core. The two end walls and deep band of shade
// remain when the finer blades are too small to resolve.
const shutters = mergeGeometries(sides.flatMap((side) => [
  ...Array.from({ length: 7 }, (_, i) => bar(0, .483 + i * .078, side * .453,
    .824, .069, .017, side * -.44)),
  ...[-.22, 0, .22].map((x) => bar(x, .72, side * .479, .021, .56, .027)),
]));
shutters.userData.detailDistance = 196;

const vents = mergeGeometries(sides.flatMap((side) => [
  bar(0, .53, side * .497, .49, .084, .067),
  bar(0, .846, side * .497, .49, .084, .067),
  ...Array.from({ length: 8 }, (_, i) => bar((i - 3.5) * .056, .69, side * .501,
    .021, .26, .036)),
]));
vents.userData.detailDistance = 184;

function roofCap(b, roofs, part, y, pitch, deck) {
  const { x, z, w, d, tiled } = part;
  b.box('wood', x, y, z, w + .51, .21, d + .51);
  if (tiled) roofs.roof(x, y + .099, z, w + .78, d + .78, min(w, d) * pitch);
  else b.box(deck, x, y + .211, z, w + .74, .228, d + .74);
}

export function buildCourt(b, style, plan, y, pitch, frame, deck) {
  const { turn, room, returns } = plan;
  b.group(0, y, 0, turn, () => {
    const { z, h, w, facade } = room;
    if (facade === null) {
      b.box(frame, 0, h * .235, z, w, h * .47, room.d);
      b.box('dark', 0, h * .73, z, w * .819, h * .54, room.d * .79);
      for (const side of sides) {
        b.box(frame, side * w * .453, h * .735, z, w * .094, h * .53, room.d);
      }
      b.add('wood', shutters, 0, 0, z, 0, 0, 0, w, h, room.d);
    } else {
      b.box(style.fronts[facade], 0, h / 2, z, w, h, room.d);
    }
    roofCap(b, style.roofs, room, h, pitch, deck);
    for (const wing of returns) {
      if (wing.solid) {
        b.box(frame, wing.x, wing.h / 2, wing.z, wing.w, wing.h, wing.d);
        b.add('wood', vents, wing.x, 0, wing.z, 0, 0, 0, wing.w, wing.h, wing.d);
      } else {
        b.add('wood', posts, wing.x, 0, wing.z, 0, 0, 0, wing.w, wing.h, wing.d);
        laundry(b, wing);
      }
      roofCap(b, style.roofs, wing, wing.h, .178, deck);
    }
    courtFittings(b, plan);
    b.add('limestone', coping, 0, 0, 0, 0, 0, 0, plan.w, 1, plan.d);
  });
}
