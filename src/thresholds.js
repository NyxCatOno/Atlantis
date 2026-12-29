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

export default function thresholds(b, shop) {
  const frame = bracket();
  const sail = near(shop.shade.clone().translate(0, -3.26, 0).scale(1, 1, 1 / 2.24), 95);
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
