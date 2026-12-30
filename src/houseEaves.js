import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import seeded from './seeded.js';

const sides = [-1, 1];
const bar = (x, y, z, w, h, d, tilt = 0) => new THREE.BoxGeometry(w, h, d)
  .rotateX(tilt).translate(x, y, z);

// A worn arris is broader at one end. Give the clipped facet its own
// normal so the sun catches a different edge on each course.
function cornerStone(w, h, d, wear, taper) {
  const cut = .001 + .007 * wear;
  const ring = (y, size) => [
    [-w, y, -d], [-w, y, 0], [-size, y, 0], [0, y, -size * taper], [0, y, -d],
  ];
  const low = ring(0, cut);
  const high = ring(h, cut * (.34 + .51 * taper));
  const points = [...high, ...low];
  const uv = points.flatMap(([x, , z]) => [-x / w, -z / d]);
  const index = [0, 1, 2, 0, 2, 3, 0, 3, 4, 5, 7, 6, 5, 8, 7, 5, 9, 8];
  for (let i = 0; i < low.length; i += 1) {
    const next = (i + 1) % low.length;
    const base = points.length;
    points.push(low[i], low[next], high[next], high[i]);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const stone = new THREE.BufferGeometry();
  stone.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  stone.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  stone.setIndex(index);
  stone.computeVertexNormals();
  return stone;
}

// Alternate long and short stones around each corner. The narrow gaps
// reveal the backing wall. The projection stays inside the stone foot.
function quoins(stories) {
  const blocks = [];
  const random = seeded(stories * 8219);
  const courses = stories * 9;
  for (const side of sides) {
    for (const end of sides) {
      const yaw = Math.atan2(side, end) - Math.PI / 4;
      let bottom = 0;
      for (let i = 0; i < courses; i += 1) {
        const long = .036 + .012 * random();
        const short = .019 + .009 * random();
        const w = i % 2 ? long : short;
        const d = i % 2 ? short : long;
        const top = i === courses - 1 ? 1 : (i + .86 + .28 * random()) / courses;
        const height = top - bottom - (.026 + .033 * random()) / courses;
        const wear = (i < 4 ? 1 : .51) * random();
        const offset = .504 - wear * .002;
        const block = wear > .26
          ? cornerStone(w, height, d, wear, .61 + .72 * random())
          : bar(-w / 2, height / 2, -d / 2, w, height, d);
        blocks.push(block.rotateY(yaw).translate(side * offset, bottom, end * offset));
        bottom = top;
      }
    }
  }
  const shape = mergeGeometries(blocks);
  shape.userData.detailDistance = 112;
  return shape;
}

const corners = [1, 2, 3].map(quoins);

// A tilted, slatted sun screen, supported off the two jambs. The pair of
// rails tie all the blades together even when the screen is steeply angled.
const screen = mergeGeometries([
  ...sides.flatMap((s) => [
    bar(s * .412, -.397, .067, .06, .825, .153),
    bar(s * .412, -.214, .441, .071, .078, .997, .53),
    bar(s * .412, -.59, .466, .052, .071, .754, -.497),
  ]),
  ...Array.from({ length: 10 }, (_, i) => bar(0, -.441 + i * .047,
    .848 - i * .08, 1, .044, .102, .84)),
]);
screen.userData.detailDistance = 138;

export function shadeBays(openings, span, height) {
  const door = openings.find((bay) => bay.door);
  const choices = [];
  for (const bay of openings) {
    const y = (bay.y + bay.h) * height + .25;
    if (bay.door || y < 4.56 || y > height - .51) continue;
    const width = Math.min(2.83, bay.w * span * 1.34 + .42);
    const center = bay.x * span;
    // Reserve the drying gallery above the entrance and any corner post.
    if (Math.abs(center - door.x * span) < width / 2 + 2.32
      || Math.abs(center) + width / 2 > span / 2 - .43) continue;
    if (openings.some((other) => other !== bay
      && Math.abs(other.y - bay.y) * height < 1
      && Math.abs(other.x * span - center) < (other.w * span + width) / 2 + .33)) continue;
    choices.push({ center, y, width });
  }
  return choices;
}

export default function houseEaves(b, front, site, w, d, h, stories, porch, wing) {
  const random = seeded(Math.imul(Math.round(site.x * 100), 49663) ^ Math.round(site.z * 100));
  const { openings } = front.userData;
  if (random() < .42 && openings.every(({ x, w }) => Math.abs(x) + w / 2 < .451)) {
    const turn = Math.floor(2 + 2 * Math.sin(site.x * .713 + site.z * 2.18)) % 4;
    b.add(random() < .76 ? 'ashlar' : 'red', corners[stories - 1], 0, .59, 0,
      turn * Math.PI / 2, 0, 0, turn % 2 ? d : w, h - 1.02, turn % 2 ? w : d);
  }
  if (stories < 2 || random() > .78) return;
  const side = random() < .5 ? 1 : 3;
  for (const face of [side, random() < .5 ? 0 : 2]) {
    if ((!face && porch) || (face === 2 && wing)) continue;
    const alley = face % 2 === 1;
    const span = alley ? d : w;
    const edge = (alley ? w : d) / 2;
    const bays = shadeBays(openings, span, h);
    if (!bays.length) continue;
    const start = Math.floor(random() * bays.length);
    const count = random() < .65 ? 1 : Math.min(3, bays.length);
    const wood = random() < .75 ? 'wood' : 'teal';
    b.group(0, 0, 0, face * Math.PI / 2, () => {
      for (let i = 0; i < count; i += 1) {
        const { center, y, width } = bays[(start + i) % bays.length];
        b.add(wood, screen, center, y, edge, 0, 0, 0, width,
          .81 + random() * .5, .72 + random() * .59);
      }
    });
  }
}
