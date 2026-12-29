import { jetty } from './dockwork.js';
import { seeded } from './builder.js';

const tau = 2 * Math.PI;
const sides = [-1, 1];

// 石造階梯看台分成獨立街段，兩端保留橫向入口，正南方讓出橋頭大道。
export function seating(rng = seeded(92872)) {
  const rows = [];
  const count = 93;
  [852, 948].forEach((r, bank) => {
    for (let i = 1; i < count; i += 1) {
      const a = tau * i / count;
      const ceremonial = Math.abs(Math.sin(a * 4)) < .27;
      if (!ceremonial && (Math.sin(a * 9 + bank) > .46 || rng() < .25)) continue;
      const w = 27 + rng() * 22;
      const covered = ceremonial || rng() >= .5;
      const roof = covered && (ceremonial ? 'roof' : rng() < .5 ? 'indigo' : 'cloth');
      const tree = !bank && ceremonial ? 14 + rng() * 6 : 0;
      rows.push({ r, bank, a, i, w, ceremonial, roof, tree });
    }
  });
  return rows;
}

function stands(b, rng) {
  seating(rng).forEach(({ r, bank, a, w, roof, tree }) => {
    b.group(r * Math.sin(a), 12, r * Math.cos(a), a + bank * Math.PI, () => {
      for (let j = 0; j < 8; j += 1) {
        const h = .36 + j * .41;
        b.box(j === 0 || j === 7 ? 'red' : 'limestone', 0, h / 2, -.74 * j, w, h, .747);
      }
      sides.forEach((s) => {
        b.box('ashlar', s * w / 2, 1.59, -4.52, 1, 3.18, 4.36);
        b.box('marble', s * w / 2, 3.22, -4.52, 1.1, .25, 4.4);
      });
      if (!roof) return;
      b.box('ashlar', 0, 1.6, -6.54, w, 3.2, 2.77);
      b.box('wood', 0, 7.56, -6.01, w + .5, .32, 4.04);
      b.box(roof, 0, 7.91, -4.6, w + 1.6, .34, 8.23, 0, .095);
      b.box('bronze', 0, 7.53, -.49, w + 1.65, .21, .14);
      for (let j = 0; j <= 10; j += 1) {
        const x = w * (j / 10 - .5);
        b.cyl('paint', x, 5.45, -5.43, .24, .34, 4.21, 8);
        b.box('marble', x, 7.35, -5.43, .79, .31, .79);
        b.box('wood', x, 7.57, -4.46, .22, .22, 7.9, 0, .095);
      }
    });
    if (tree) b.tree(Math.sin(a + .03) * 846, 12, Math.cos(a + .03) * 846, tree);
  });
}

const angles = [.094, .132, .17, .62, .658, 1.39, 1.428, 2.05, 2.088, 2.77, 2.808];

export const shipSheds = sides.flatMap((s) => angles.map((a, i) => ({
  angle: a * s, length: i % 3 === 0 ? 26 : 21,
})));

const sheds = shipSheds.map(({ angle, length }) => ({
  sin: Math.sin(angle), cos: Math.cos(angle), edge: 1049.5 + length,
}));

// 估計拱下遮蔽的天空比例。門檻兩側連續插值，離開船塢即回到室外曝光。
export function shedShade({ x, y, z }) {
  const r = Math.hypot(x, z);
  if (r < 1049 || r > 1085 || y <= 0 || y >= 11) return 0;
  function ease(n) {
    const t = Math.max(0, Math.min(1, n));
    return t * t * (3 - 2 * t);
  }
  let shade = 0;
  for (const { sin, cos, edge } of sheds) {
    const v = sin * x + cos * z;
    if (v < 1049 || v > edge + 9) continue;
    const u = Math.abs(cos * x - sin * z);
    const depth = ease((edge + 9 - v) / 15) * ease((v - 1049) / 5);
    shade = Math.max(shade, depth * (1 - ease((u - 11) / 7)));
  }
  return shade * ease((11 - y) / 4) * ease(y / .65);
}

// 岸上階梯、木棧橋、門樓與水下的樁座共用同一份放樣。
function breakwater(rng, radius, channel, towerMat) {
  const row = [];
  const r = radius - channel * 3.9;
  const rhythm = radius === 250 ? 16 : Math.round(tau * r / (radius < 600 ? 109 : 143));
  const roofMat = radius === 250 ? 'copper' : 'roof';
  for (let i = 1; i < rhythm; i += 1) {
    const a = tau * (i + (rng() - .5) * .24) / rhythm;
    const sine = Math.sin(a);
    const cosine = Math.cos(a);
    if (radius === 1050 && angles
      .some((angle) => Math.abs(angle - Math.acos(cosine)) < .05)) continue;
    const yaw = a + (channel === 1 ? 0 : Math.PI);
    const main = (i + radius) % 4 === 0;
    const sheltered = radius <= 350;
    const warehouse = !sheltered && rng() < .36;
    const dock = main || (!sheltered && rng() < .77);
    const wide = warehouse ? 18 + rng() * 9 : 7 + rng() * 3;
    const w = main ? 11 : wide;
    const h = main ? 12.5 : 6.5 + rng() * 4;
    const reach = dock ? (sheltered ? 11 : 15) + rng() * (sheltered ? 5 : 23) : 0;
    const piers = dock ? sides.map(() => 5 + rng() * (sheltered ? 5 : 17)) : [];
    const trees = [];
    if (main || !dock) {
      for (let j = 0; j < 4; j += 1) {
        const l = (j % 2 ? 1 : -1) * (w * .5 + 3.6 + 3.5 * rng());
        trees.push([l, 12, .8 - 3.88 * rng(), 11 + rng() * 10, j < 2 ? 'olive' : 'cypress']);
      }
    }
    row.push({
      x: sine * r, z: cosine * r, yaw, w, h, main, warehouse, roofMat, towerMat,
      reach, near: 3.45, piers, trees,
    });
  }
  return row;
}

function coast() {
  const rng = seeded(92872);
  seating(rng);
  const metals = ['copper', 'tin', 'tin', 'bronze', 'bronze', 'bronze'];
  return [250, 350, 550, 750, 1050, 1350]
    .flatMap((radius, i) => breakwater(rng, radius, i % 2 ? -1 : 1, metals[i]));
}

export const waterfront = coast();

export default function seafront(b) {
  stands(b, seeded(92872));
  waterfront.forEach(({ x, z: origin, yaw, w, h, main, warehouse, roofMat, towerMat,
    reach, near, piers, trees }) => {
    b.group(x, 0, origin, yaw, () => {
      if (reach) {
        const z = near + reach * .5;
        const run = Math.min(23, reach);
        b.box('rock', 0, .1, z, w + 3, 2.7, reach);
        b.box('limestone', 0, 1.55, z, w + 3.17, .49, reach);
        b.box('dark', 0, .64, near + reach, w + 3.11, .39, .2);
        const treads = 21;
        for (let k = 0; k < treads; k += 1) {
          const t = k / treads;
          const height = (1 - t) * 10.2;
          b.box('ashlar', 0, 1.77 + height / 2, 3.83 + t * run, w * .64, height, run / treads + .018);
        }
        sides.forEach((s, i) => {
          b.box(towerMat, s * w * .37, 7, 3.88 + run * .5, .68, .87, Math.hypot(10.2, run),
            0, Math.atan2(10.2, run));
          const pierLength = piers[i];
          const px = s * (w * .5 + .62);
          if (s > 0 && !main) return;
          jetty(b, px, near + reach, pierLength);
        });
      }
      if (reach && !main && !warehouse) return;
      // 門樓從水面升起，留出堤頂通道和朝向港池的開口。
      sides.forEach((s) => {
        b.box('foundation', s * w * .46, 5.91, 1.63, 2.38, 12.41, 8.65);
        b.box('dark', s * w * .46, 12.27, 1.74, 2.57, .54, 8.67);
        b.box('ashlar', s * w * .46, 12 + h * .42, .08, 1.73, h * .84, 6.59);
        b.box(towerMat, s * w * .46, 12 + h * .42, 3.45, .91, h * .84, .32);
      });
      for (let j = 0; j <= Math.ceil(w / 4); j += 1) {
        const x = w * (j / Math.ceil(w / 4) - .5);
        b.cyl('paint', x, 12 + h * .46, 3.38, .28, .46, h * .92, 9);
        b.box('marble', x, 12 + h * .89, 3.38, 1.18, .43, 1.18);
      }
      b.box('dark', 0, h + 11.33, 0, w + 2.39, .84, 8.04);
      b.box('limestone', 0, h + 11.77, 0, w + 2.99, .49, 8.37);
      sides.forEach((s) => b.box(roofMat, 0, h + 12.51, s * 2.35, w + 3.28, .38, 5.04, 0, .27 * s));
      b.box(towerMat, 0, h + 13.28, 0, w + 3.57, .39, .51);
      trees.forEach((tree) => b.tree(...tree));
    });
  });
}
