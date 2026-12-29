import { streetHeight } from './hinterland.js';

// The open west shoulder of the quay lane. Keep the north-south passage
// between x=242 and x=252 clear, as well as the cross street behind the tree.
export const landing = { x: 236.48, z: 6277.91, yaw: .773 };
export function marketLane(x, z, padding = 0) {
  return x >= 192 - padding && x <= 274 + padding
    && z >= 6240 - padding && z <= 6322 + padding;
}
export const shadeTrees = [
  [237.44, 6271.83, 11.92, 4.32],
  [255.4, 6260.2, 8.31, 3.31],
  [253.85, 6248.18, 12.74, 4.88],
];
const { sin, cos, atan2, hypot, PI } = Math;
const signs = [-1, 1];

// Two cloth sails meet on a single spine. Everything shares the existing
// coastal building batches, including their near and distant ceramic LODs.
export function coastalMarket(eye, wood, stone, goods) {
  const { x, z, yaw } = landing;
  const base = streetHeight(x, z);
  const dist = hypot(eye.x - x, eye.y - base, eye.z - z);
  if (dist > 156) return;
  const s = sin(yaw);
  const c = cos(yaw);
  const beam = 0x6f4229;
  const worn = 0x906343;
  const rock = 0x807162;
  const ridge = 3.91;
  const width = 6.94;
  const depth = 2.08;
  const px = (a, b) => x + c * a + s * b;
  const pz = (a, b) => z - s * a + c * b;
  const block = (put, a, y, b, w, h, d, tint, pitch = 0, skew = 0) => {
    put(px(a, b), base + y, pz(a, b), yaw + skew, pitch, w, h, d, tint);
  };
  const pot = (a, y, b, size, seed) => {
    goods.vessel(px(a, b), base + y, pz(a, b), yaw + a, size, seed, dist);
  };

  block(wood, 0, ridge - .09, 0, width + .42, .18, .184, beam);
  for (const end of signs) {
    goods.shade[1](x, base + ridge, z, yaw + (end < 0 ? PI : 0), width, 1, depth);
    block(wood, 0, ridge - .565, depth * end, width + .23, .15, .139, beam);
    for (const foot of signs) {
      const a = foot * 3.19;
      block(stone, a, .04, end * depth, .493, .341, .49, rock);
      block(stone, a, .278, end * depth, .389, .141, .395, 0x97866f);
      block(wood, a, 1.823, end * depth, .186, 3.019, .18, beam);
      block(wood, a, ridge - .329, end * depth / 2, .156, .159,
        hypot(depth, .49), worn, end * atan2(.49, depth));
      block(wood, a, 2.89, end * (depth - .421), .113, .133, 1.224, beam, end * .747);
      block(wood, a - foot * .423, 2.89, end * depth, .113, .139, 1.21,
        worn, foot * .761, PI / 2);
    }
    block(wood, end * 3.19, 3.204, 0, .156, .171, depth * 2 + .33, beam);
    block(wood, end * 3.19, 3.517, 0, .142, .53, .163, worn);
  }
  if (dist > 106) return;
  // A low loading platform on the sheltered side, open in the middle.
  for (let i = 0; i < 6; i += 1) {
    const cut = sin(i * 13.7);
    block(stone, i * .91 - 2.27, -.082, -1.372, .896, .426, 1.22 + cut * .047,
      i % 3 === 0 ? 0x736053 : rock);
  }
  block(wood, .31, .932, 1.559, 3.99, .125, .927, worn);
  for (const end of signs) {
    const a = .31 + end * 1.793;
    for (const foot of signs) block(wood, a, .39, 1.559 + foot * .333, .113, 1.03, .122, beam);
    block(wood, a, .29, 1.559, .101, .094, .73, beam);
  }
  block(wood, .31, .781, 1.901, 3.77, .18, .08, beam);
  // Paved tree wells, with a few courses high enough to sit on. Leave
  // room for the roots, and keep the step on the market side of the lane.
  for (const [tx, tz] of shadeTrees) {
    const level = streetHeight(tx, tz);
    for (let i = 0; i < 8; i += 1) {
      const angle = PI * .25 * i + .38;
      const u = tx + 1.39 * sin(angle);
      const v = tz + 1.39 * cos(angle);
      stone(u, level - .02, v, angle, 0, 1.033, .376, .363, rock);
      if (tx < 242 && i >= 4 && i < 7) {
        stone(u, level + .291, v, angle, 0, 1.089, .251, .516, 0x9f8d78);
      }
    }
  }
  if (dist > 79) return;
  goods.drape[2](px(-.537, 2.028), base + .98, pz(-.537, 2.028), yaw, 1.172, .724, .74);
  for (const item of [
    [-2.11, .131, -1.25, 1.04, .141], [-1.34, .131, -1.52, .612, .036],
    [-.58, .131, -1.47, .965, .202], [1.85, .131, -1.33, 1.211, .104],
    [1.15, .131, -1.083, .487, .053], [-1.334, .994, 1.65, .53, .148],
    [.674, .994, 1.56, .51, .203], [1.114, .994, 1.411, .313, .235],
    [1.623, .994, 1.596, .742, .091],
  ]) pot(...item);
  for (const [a, b, scale, seed] of [[-2.31, 1.44, 1.178, .67], [2.92, .327, .77, .13]]) {
    pot(a, streetHeight(px(a, b), pz(a, b)) - base, b, scale, seed);
  }
}
