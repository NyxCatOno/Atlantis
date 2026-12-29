import { MathUtils } from 'three';
import { sequence, tau } from './peopleMesh.js';

const { cos, sin, abs, PI } = Math;

// 三股髮束沿扁八字穿織。兩側的捻距、鬆緊和下垂方向各自固定，
// 遮擋帶沿著每次交叉移動，轉頭時仍黏在同一股頭髮上。
export default function braid(g, style, side, length, metal, filament) {
  const { seed, hair } = style;
  const random = sequence(seed * 11371 + side * 929);
  const phase = random() * tau;
  const reach = length * (.988 + random() * .024);
  const knots = (reach > .2 ? 3.76 : 2.84) + .18 * random();
  const lean = side * (.024 + .008 * random());
  const x = side * .055 + lean;
  const y = 1.666 - reach;
  const z = reach > .2 ? -.144 : -.098;
  const steps = reach > .2 ? 48 : 36;
  const count = 8;
  for (let h = 0; h < 3; h += 1) {
    const offset = tau * h / 3;
    const tint = .77 + .37 * random();
    const path = Array.from({ length: steps + 1 }, (_, j) => {
      const t = j / steps;
      const gather = MathUtils.smoothstep(t, .86, 1);
      const taper = .96 - .43 * t - .25 * gather;
      const bend = sin(PI * t);
      const turns = knots * (.87 * t + .13 * t * t) + .041 * bend * sin(phase + 10 * t);
      const a = tau * turns + offset + phase;
      const curl = .44 * sin(phase + 5.5 * t);
      const u = .0137 * sin(a);
      const v = .0084 * sin(2 * a);
      const centreX = x - lean * (1 - t) + side * .008 * bend;
      const centreZ = z - (.073 + z) * (1 - t) - .011 * bend;
      const dx = side * (u * cos(curl) - v * sin(curl)) * taper;
      const dz = (u * sin(curl) + v * cos(curl)) * taper;
      const r = .0092 * taper * (1 + .093 * cos(2 * a + .4) + .078 * sin(7 * t + offset));
      return [centreX + dx, y + (1 - t) * reach, centreZ + dz, r,
        tint * (1.02 + .16 * sin(2 * a) - .27 * gather), centreX, centreZ];
    });
    const first = g.positions.length / 3;
    g.cord(path, hair, 2, count);
    // 拉平互相擠壓的內側，讓向外蓬起的稜線接到相鄰的纖維。
    const lockPoint = (j, k) => first + j * count + (k % count);
    path.forEach(([px, , pz, , , cx, cz], j) => {
      for (let k = 0; k < count; k += 1) {
        const id = lockPoint(j, k);
        const i = id * 3;
        const dx = g.positions[i] - px;
        const dz = g.positions[i + 2] - pz;
        const indent = MathUtils.smoothstep(dx * (cx - px) + dz * (cz - pz), -.00002, .00009);
        const swell = .102 * sin(k * tau * .375 + j * .25 + h) - .1 * indent;
        g.positions[i] += dx * swell;
        g.positions[i + 2] += dz * (swell - .09);
        const shade = 1 - .55 * indent + .11 * cos(k * 3 + .21 * j + phase);
        for (let c = 0; c < 3; c += 1) g.colors[i + c] *= shade;
        g.uv[id * 2] = abs(k - 4) * .23;
        g.uv[id * 2 + 1] = -1.1 - j * .086 - h * .13;
      }
    });
    // 從編織截面抽出少量鬆絲。兩端埋回髮束，避免辮子外側的懸空短線。
    for (let i = 0; i < 28; i += 1) {
      const start = Math.floor((i + random()) * (steps - 4) / 28);
      const mid = start + 2;
      const [cx, , cz, , , coreX, coreZ] = path[mid];
      let k = 0;
      let peak = -Infinity;
      for (let q = 0; q < count; q += 1) {
        const point = lockPoint(mid, q) * 3;
        const dx = g.positions[point] - cx;
        const dz = g.positions[point + 2] - cz;
        const out = dx * (cx - coreX) + dz * (cz - coreZ);
        if (out > peak) {
          peak = out;
          k = q;
        }
      }
      k += i % 3;
      const narrow = i % 3 === 0;
      const r = narrow ? .00017 + .00014 * random() : .00031 + .00034 * random();
      const lift = narrow ? .64 + .39 * random() : .26 + .28 * random();
      const tone = (.51 + 1.84 * random()) * tint;
      const flyaway = Array.from({ length: 5 }, (_, j) => {
        const point = lockPoint(start + j, k) * 3;
        const [px, py, pz] = path[start + j];
        const arch = sin(j * PI / 4);
        const scale = .87 + lift * arch;
        return [px + (g.positions[point] - px) * scale, py + (g.positions[point + 1] - py) * scale,
          pz + (g.positions[point + 2] - pz) * scale, r * (.14 + .86 * arch), tone];
      });
      filament(g, flyaway, hair, 2);
    }
  }
  // 翻邊金箍箍住三束交叉點，底下留下參差的短穗。
  const cuff = [[-.0048, .0067], [-.0041, .0087], [-.0026, .0086],
    [-.002, .0079], [.002, .0079], [.0026, .0086], [.0041, .0087], [.0048, .0067]];
  g.rings(cuff.map(([dy, r]) => [y + dy, r, r, x, z]), 13, metal, 2);
  for (let i = 0; i < 13; i += 1) {
    const a = tau * i / 13;
    const span = .016 + .018 * random();
    const tint = .72 + .65 * random();
    const plume = Array.from({ length: 6 }, (_, j) => {
      const t = j / 5;
      const r = .0024 + .0032 * sin(PI * t) + .0018 * t;
      return [x + r * cos(a + .6 * t) + lean * t * .29, y - span * t,
        z + r * sin(a + .6 * t), .0036 * (1.04 - t * t), tint * (.41 + t)];
    });
    filament(g, plume, hair, 2, true, i, y + .01, z);
  }
}
