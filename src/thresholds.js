import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';
import { jar } from './streetJars.js';
import petals from './petalSurface.js';
import { wildflowers } from './wildflowers.js';

function near(geometry, distance) {
  geometry.userData.detailDistance = distance;
  return geometry;
}

// Projecting wall brackets. The top edges follow the cloth between the rear
// ledger and the long front rail. No posts obstruct the lane or the steps.
function bracket() {
  const parts = [];
  function beam(x, y, z, width, height, length, angle = 0) {
    parts.push(new THREE.BoxGeometry(width, height, length).rotateX(angle).translate(x, y, z));
  }
  beam(0, -.052, .038, 1.03, .092, .093);
  beam(0, -.536, .99, 1.05, .084, .071);
  for (const sign of [-1, 1]) {
    const x = sign * .478;
    beam(x, -.567, .056, .038, 1.14, .088);
    beam(x, -.3, .52, .027, .073, 1.093, .453);
    beam(x, -.801, .47, .024, .083, .97, -.519);
  }
  return near(mergeGeometries(parts), 95);
}

// Small curved sherds, limestone chips and dry leaves collect along the
// foundation. One shared mesh per scatter pattern, no transparent decals.
function sweep(seed) {
  const rng = seeded(seed);
  const pieces = [];
  const palette = [0xaf633d, 0x8f482f, 0xc39869, 0x92856d, 0x94784d, 0x80743c];
  for (let i = 0; i < 43; i += 1) {
    const r = .009 + .043 * rng() ** 2;
    const leaf = rng() < .45;
    const g = leaf ? new THREE.PlaneGeometry(2, .81, 3, 2).toNonIndexed()
      : new THREE.IcosahedronGeometry(1, 0);
    const pos = g.attributes.position;
    const tint = new THREE.Color(palette[(leaf ? 4 : 0) + Math.floor(rng() * (leaf ? 2 : 4))]);
    const colors = new Float32Array(pos.count * 3);
    const lean = (rng() - .5) * .29;
    for (let j = 0; j < pos.count; j += 1) {
      const x = pos.getX(j);
      const y = pos.getY(j);
      const z = pos.getZ(j);
      if (leaf) {
        pos.setXYZ(j, x, .04 + .17*x*x + .23*Math.abs(y) + lean*x, -y*(1.08-.95*x*x));
      } else {
        pos.setXYZ(j, x*(1.-.29*z), .21*(1.+y) + .21*x*x, z*.71);
      }
      tint.toArray(colors, j * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    g.scale(r, r, r).rotateY(rng() * 6.28);
    const x = rng() * 2 - 1;
    g.translate(x, .006, .085 + (.14 + .59 * (1 - x*x))*rng() ** 4);
    pieces.push(g);
  }
  return near(mergeGeometries(pieces), 23);
}

export function frontage(openings, span, h, random) {
  const entrance = openings.find((bay) => bay.door);
  const center = entrance.x * span;
  const rail = .635 * entrance.w * span;
  // Use the wider jamb when the opposite side would crowd a corner.
  let side = random() < .5 ? -1 : 1;
  const free = (s) => span / 2 - s * center - rail;
  if (free(side) < 2.12) side *= -1;
  const mount = Math.min(h - .56, h * entrance.h + .44);
  const canopy = Math.min(5.1, 1.67 + 2 * rail, span - 2 * Math.abs(center) - .65);
  const upper = openings.filter((bay) => !bay.door && bay.y*h > 4.25
    && bay.y*h < h-.34 && Math.abs(bay.x*span-center) > canopy*.61);
  return { center, side, rail, mount, canopy, space: free(side), upper };
}

// Shade the outermost shop bays without covering the door hood, gallery
// or the stone returns. The wooden braces attach outside the window frame.
export function stallShade(openings, span, h, sign) {
  const door = openings.find((bay) => bay.door);
  const stop = sign * door.x * span + 2.91;
  const windows = openings.filter((bay) => !bay.door && bay.y < door.h
    && (sign * bay.x - .5 * bay.w) * span > stop + .39)
    .sort((a, b) => sign * (b.x - a.x));
  if (!windows.length) return null;
  const [outer, next] = windows;
  const right = Math.min(span * .5 - .41, (sign * outer.x + .5 * outer.w) * span + .82);
  const paired = next && right - (sign * next.x - .5 * next.w) * span < 6.46;
  const inner = paired ? next : outer;
  const left = Math.max(stop, (sign * inner.x - .5 * inner.w) * span - .75);
  const y = Math.max(3.45, h * Math.max(outer.y + outer.h, inner.y + inner.h) + .46);
  if (y > h - .49 || right - left < 2.21 || right - (sign * outer.x + .5 * outer.w) * span < .34) {
    return null;
  }
  return { x: sign * (left + right) * .5, y, width: right - left };
}

const shutter = near(mergeGeometries([
  ...Array.from({ length: 5 }, (_, i) => new THREE.BoxGeometry(.194, 1, .062)
    .translate(.2 * (i - 2), 0, 0)),
  ...[-1, 1].flatMap((end) => [
    new THREE.BoxGeometry(.998, .085, .037).translate(0, end * .331, .048),
    new THREE.BoxGeometry(.076, .94, .054).translate(end * .436, 0, -.042),
  ]),
]), 126);

// Open an exterior leaf into the free bay. Its hinge stays on the jamb
// as the angle changes. Leave space for lintels and the ground-floor steps.
export function shutterLeaf(openings, window, span, h, sign, pitch) {
  if (!window || window.door || window.y * h < 1.84 || window.w * span < .84) return null;
  const width = .48 * window.w * span;
  const pivot = (window.x + sign * .5 * window.w) * span + sign * .028;
  const travel = width * Math.cos(pitch);
  const end = pivot + sign * travel;
  if (Math.abs(end) > span / 2 - .46) return null;
  for (const bay of openings) {
    if (bay === window || (!bay.door && Math.abs(window.y - bay.y) * h > 3.2)) continue;
    const clear = bay.door ? 2.89 : .5 * bay.w * span + .28;
    if (Math.abs(end - bay.x * span) < clear) return null;
  }
  return {
    x: pivot + sign * travel / 2,
    y: (window.y + .5 * window.h) * h,
    z: .085 + width * Math.sin(pitch) / 2,
    yaw: -sign * pitch, width, height: window.h * h - .07,
  };
}

export default function thresholds(b, shop) {
  const frame = bracket();
  const sail = near(shop.shade.clone().translate(0, -3.26, 0).scale(1, 1, 1 / 2.24), 95);
  const canvas = near(new THREE.PlaneGeometry(1, 1, 18, 8), 286);
  const { position, uv } = canvas.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const v = 1 - uv.getY(i);
    const u = uv.getX(i);
    const t = Math.min(1, v / .875);
    const sag = Math.sin(t * Math.PI) * (.19 * Math.sin(u * Math.PI) ** 2
      + .023 * Math.sin(27 * u + 3 * t));
    const edge = v > .9 ? .23 + .073 * Math.sin(6 * Math.PI * u) ** 2 : 0;
    position.setXYZ(i, u - .5, -.49 * t - sag - edge, t + .21 * edge);
  }
  canvas.computeVertexNormals();
  const plain = new THREE.PlaneGeometry(1, 1, 1, 2);
  for (let i = 0; i < 6; i += 1) {
    const t = Math.floor(i / 2);
    plain.attributes.position.setXYZ(i, i % 2 - .5, t === 2 ? -.76 : -.49 * t, t ? 1 : 0);
  }
  plain.computeVertexNormals();
  canvas.userData.distant = plain;
  const linen = near(shop.runner.clone(), 66);
  const ware = [false, true].map((paint) => near(jar(paint, true), 69));
  const stems = petals();
  const herbs = [1, 2].map((kind) => {
    const g = wildflowers(kind, 2, 1);
    g.userData.distant = wildflowers(kind, 2, 2);
    return near(g, 47);
  });
  const debris = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .94 });
  const piles = [726, 3721, 1837].map(sweep);

  return (front, w, h, d, site, porch, wing) => {
    const rng = seeded(Math.imul(Math.round(site.x*100), 27917) ^ Math.round(site.z*100));
    const trade = seeded(Math.imul(Math.round(site.z*100), 31643) ^ Math.round(site.x*100));
    const pick = (choices) => choices[Math.floor(rng()*choices.length)];
    const dye = () => pick(shop.fabrics);
    for (let face = 0; face < 4; face += 1) {
      if ((!face && porch) || (face === 2 && wing)) continue;
      const alley = face % 2 === 1;
      const span = alley ? d : w;
      const wall = (alley ? w : d) / 2;
      const { center, side, rail, mount, canopy, space, upper } = frontage(
        front.userData.openings, span, h, rng,
      );
      if (space < 1.2) continue;
      const chance = rng();
      if (chance > (alley ? .59 : .89)) continue;
      b.group(0, 0, 0, face*Math.PI/2, () => {
        const lean = trade() < .5 ? -1 : 1;
        const stall = trade() < (alley ? .12 : .46)
          && (stallShade(front.userData.openings, span, h, lean)
            || stallShade(front.userData.openings, span, h, -lean));
        if (stall) {
          const depth = alley ? .96 : 1.53 + .65 * trade();
          const cloth = shop.fabrics[Math.floor(trade() * shop.fabrics.length)];
          b.add(cloth, canvas, stall.x, stall.y, wall, 0, 0, 0, stall.width, 1, depth);
          b.add('wood', frame, stall.x, stall.y, wall, 0, 0, 0, stall.width, 1, depth);
        } else if (trade() < .52) {
          const { openings } = front.userData;
          const door = openings.find((bay) => bay.door);
          const windows = openings.filter((bay) => !bay.door && bay.y < door.h
            && (bay.y + bay.h) * h < 4.31);
          const window = windows[Math.floor(trade() * windows.length)];
          const paint = shop.paints[Math.floor(trade() * shop.paints.length)];
          for (const sign of [lean, -lean]) {
            const panel = shutterLeaf(openings, window, span, h, sign, .16 + 1.02 * trade());
            if (panel) b.add(paint, shutter, panel.x, panel.y, wall + panel.z, panel.yaw,
              0, 0, panel.width, panel.height, 1);
            if (panel && trade() < .62) break;
          }
        }
        if (mount > 3.23 && canopy > 2.3 && rng() < (alley ? .19 : .43)) {
          const depth = alley ? .82 + .24*rng() : 1.42 + .65*rng();
          b.add(dye(), sail, center, mount, wall+.06, 0, 0, 0, canopy, 1, depth);
          b.add('wood', frame, center, mount, wall+.06, 0, 0, 0, canopy, 1, depth);
        }
        if (upper.length && rng() < .41) {
          const window = pick(upper);
          const width = Math.min(1.44, window.w*span*(.59 + .38*rng()));
          b.add(dye(), linen, window.x*span, window.y*h-.022, wall+.194,
            0, 0, (rng()-.5)*.058, width, .98 + .67*rng(), .74);
        }
        const x = center + side * (rail + .28 + .59*rng());
        b.add(debris, pick(piles), x, 0, wall+.16, 0, 0, 0, .56 + .87*rng(), 1, 1);
        if (chance > (alley ? .19 : .66) || space < 1.65) return;
        let used = .14 + .42*rng();
        const count = alley ? 1 : 1 + Math.floor(2.42*rng());
        for (let i = 0; i < count; i += 1) {
          const scale = (i ? .38 : .63) + .35*rng();
          const radius = .41*scale;
          if (used + radius*2 + .38 > space) break;
          const u = center + side*(rail+used+radius);
          const z = wall+.235+radius + .13*rng();
          const tall = scale*(.91+.49*rng());
          const turn = rng()*Math.PI;
          const planted = rng() < .46;
          b.add('streetware', ware[Number(!planted && rng()<.38)], u, 0, z, turn, 0, 0,
            scale, tall, scale);
          if (planted) b.add(stems, pick(herbs), u, tall*.89, z, turn, 0, 0, scale, scale, scale);
          used += radius*2 + .067 + .16*rng();
        }
      });
    }
  };
}
