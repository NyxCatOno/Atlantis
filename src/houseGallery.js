import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';

// A drying gallery uses the clear bay over the entrance. Position the three
// joists against solid wall, clear of the sill, the door hood and its braces.
export function gallerySite(openings, span, height) {
  const door = openings.find((bay) => bay.door);
  const x = door.x * span;
  const upper = openings.filter((bay) => bay.y * height > 4.4
    && Math.abs(bay.x * span - x) < .62);
  const bay = upper.reduce((lowest, window) => (
    !lowest || window.y < lowest.y ? window : lowest
  ), null);
  if (!bay) return null;
  const sill = bay.y * height;
  const y = sill - .32;
  const below = Math.max(...openings.filter((window) => window.y < bay.y
    && Math.abs(window.x * span - x) < .62).map((window) => window.y + window.h));
  if (y - 1.03 < Math.max(3, below * height + .65)) return null;
  const pitch = Math.min(...openings.filter((window) => !window.door
    && Math.abs(window.y * height - sill) < .74 && window !== bay)
    .map((window) => (Math.abs(window.x - door.x) - window.w / 2) * span));
  const width = Math.min(span - 2 * Math.abs(x) - 1, 4.9,
    2 * pitch - .45, bay.w * span + 2.31);
  if (width < 2.48) return null;
  return { x, y, width };
}

function platform(full) {
  const timber = [];
  const piece = (x, y, z, w, h, d, angle = 0) => {
    timber.push(new THREE.BoxGeometry(w, h, d).rotateX(angle).translate(x, y, z));
  };
  piece(0, .905, 1.037, .99, .104, .103);
  piece(0, .059, 1.037, .98, .089, .083);
  for (const side of [-1, 1]) {
    piece(side * .474, .905, .51, .031, .104, 1.04);
    piece(side * .474, .46, 1.035, .033, .99, .119);
    if (full) {
      for (let i = 1; i <= 3; i += 1) {
        piece(side * .474, .429, i * .262, .022, .934, .076);
      }
    }
  }
  for (const post of [-.41, 0, .41]) {
    piece(post, -.163, .528, .047, .183, 1.21);
    piece(post, -.548, .434, .038, .142, 1.187, -.69);
    if (full) piece(post, -.56, .044, .063, .91, .154);
  }
  if (full) {
    for (let i = 0; i < 7; i += 1) {
      piece(.002 * Math.sin(i), -.04, .081 + i * .163, 1, .091, .156);
    }
    for (let i = -5; i <= 5; i += 1) {
      piece(i * .079, .47, 1.037, .02, .843, .079);
    }
  } else {
    piece(0, -.04, .56, 1, .091, 1.12);
    piece(0, .47, 1.037, .033, .843, .079);
  }
  return mergeGeometries(timber);
}

const gallery = platform(true);
gallery.userData.distant = platform(false);
gallery.userData.detailDistance = 273;

export default function galleries(b, shop) {
  return (front, w, h, d, site, porch, wing) => {
    if (h < 7.8) return;
    const rng = seeded(Math.imul(Math.round(site.z * 100), 43051) ^ Math.round(site.x * 100));
    const { openings } = front.userData;
    // Omit one side of each axis. Broad houses can use both a street and
    // an alley bay while the smaller plots tend to open only to the street.
    const street = rng() < .5 ? 2 : 0;
    const side = rng() < .5 ? 3 : 1;
    for (const face of [street, side]) {
      if ((!face && porch) || (face === 2 && wing)) continue;
      const alley = face % 2 === 1;
      const span = alley ? d : w;
      const mount = gallerySite(openings, span, h);
      const chance = alley ? .38 : .71;
      if (!mount || (w < 24 && rng() > chance)) continue;
      const { x, y, width } = mount;
      const depth = (alley ? .79 : 1.16) + rng() * .23;
      const wall = (alley ? w : d) * .5;
      b.group(0, 0, 0, face * Math.PI / 2, () => {
        b.add('wood', gallery, x, y, wall, 0, 0, 0, width, 1, depth);
        if (rng() < .56) {
          const cloth = shop.fabrics[Math.floor(rng() * shop.fabrics.length)];
          b.add(cloth, shop.runner, x + (rng() - .5) * .49 * width, y + .951,
            wall + 1.088 * depth, 0, 0, 0, Math.min(width * .39, 1.41), .94 + rng() * .62, .73);
        }
      });
    }
  };
}
