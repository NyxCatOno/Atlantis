import { seeded } from './builder.js';
import { breakwater } from './breakwater.js';
import { basin, breakwaterDistance, coastLevel } from './navigation.js';

const pitch = 36;
const tau = 2 * Math.PI;

// 由運河至海口的轉向帶。上層小魚穿過兩座端塔，下層大魚留在外側沙洲。
function entrance() {
  const { centerX, width, headZ } = breakwater;
  const side = centerX - width / 2 - 7.8;
  return [
    [3, -3.54, 6354, 2, 66, 1.24, 5.4, 2.6, .183, 1.27, 3.8, .74, 1.6],
    [-7, -5.42, 6369, 1, 26, .72, 4.9, 2.3, -.137, .64, 3.1, .85, 1.9],
    [5.6, -3.41, 6385, 2, 92, 1.07, 7.4, 3.3, .196, 2.31, 4.3, .83, 2.1],
    [8.4, -4.9, 6399, 0, 41, 1.43, 4.1, 2.1, -.2, 1.72, 3.7, .87, 1.77],
    [-5.9, -5.55, 6406, 3, 14, -.79, 5.1, 2.9, .152, 4.24, 3.13, .61, 1.85],
    [side, -4.48, headZ - 51, 0, 31, 1.48, 7.3, 2.1, .157, .29, 3.08, .95, 1.61],
    [-side, -3.38, headZ - 47, 2, 54, 1.74, 5.7, 2.34, -.194, 2.18, 2.7, .74, 1.72],
    [side - 4, -5.5, headZ - 11, 1, 18, 1.23, 5.1, 1.96, -.135, 3.1, 2.6, .63, 1.55],
    [-side - 1, -5.1, headZ - 17, 3, 12, 1.65, 4.7, 1.56, .181, 2.35, 2.75, .76, 1.45],
  ].map(([x, y, z, species, count, angle, length, depth, pace, start, width, height, breadth]) => ({
    x, y, z, species, count, length, depth, pace, start, width, height, breadth,
    cos: Math.cos(angle), sin: Math.sin(angle), seed: z * 107,
  }));
}

// 用完整游程在海岸三角面上檢查深度，避免魚群轉身時穿過陸地。
// 寧可將一群留在稍遠的深水，也不在接近岩壁時逐條隱藏。
function offshoreSchool(i, j, terrain) {
  const random = seeded(Math.imul(i + 7543, 915877) ^ Math.imul(j + 91, 282931));
  const x = pitch * (i + .58 * (random() - .5));
  const z = pitch * (j + .58 * (random() - .5));
  if (z < 6423 && Math.abs(x) < 29) return null;
  const pick = random();
  const species = pick < .31 ? 0 : pick < .53 ? 1 : pick < .83 ? 2 : 3;
  const angle = tau * random();
  const range = 5.9 + random() * 3.6;
  const group = {
    x, z, species, length: range, depth: 2.29 + random() * 2.3,
    y: species === 3 ? -5.81 : -2.95 - 2.32 * random(),
    cos: Math.cos(angle), sin: Math.sin(angle), seed: Math.floor(random() * 1e7),
    count: Math.floor([34, 19, 72, 11][species] * (.61 + 1.04 * random())),
    pace: (random() < .5 ? -1 : 1) * (.11 + random() * .078), start: random() * tau,
    width: 3.65, height: .83, breadth: 2.2,
  };
  const w = range + 1.12 * group.width + 1.64;
  const d = group.depth + 1.12 * group.breadth + 1.64;
  if (breakwaterDistance(x, z) < Math.hypot(w, d) + .86) return null;
  for (const a of [-w, 0, w]) {
    for (const b of [-d, 0, d]) {
      const px = x + a * group.cos - b * group.sin;
      const pz = z + a * group.sin + b * group.cos;
      if (!basin(px, pz, terrain) || coastLevel(px, pz, terrain) > -8.4) return null;
    }
  }
  return group;
}

// 只保留鏡頭周圍的 25 格，跨格時沿用交疊區的魚。重返同一處由格號還原其游程。
export default function offshoreShoals(terrain) {
  const mouth = entrance();
  let cells = new Map();
  let groups;
  let lastX;
  let lastZ;
  return (x, z) => {
    const u = Math.round(x / pitch);
    const v = Math.round(z / pitch);
    if (u === lastX && v === lastZ) return groups;
    lastX = u;
    lastZ = v;
    const next = new Map();
    groups = Math.abs(x) < 245 && z > 6210 && z < 6550 ? mouth.slice() : [];
    for (let i = u - 2; i <= u + 2; i += 1) {
      for (let j = v - 2; j <= v + 2; j += 1) {
        const id = i * 1024 + j;
        const school = cells.has(id) ? cells.get(id) : offshoreSchool(i, j, terrain);
        next.set(id, school);
        if (school) groups.push(school);
      }
    }
    cells = next;
    return groups;
  };
}
