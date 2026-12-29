import * as THREE from 'three';
import { breakwater, landings } from './breakwater.js';
import { hoist } from './boathouse.js';
import { coil, freightJar, pileRope } from './dockwork.js';
import { mooring } from './quayWall.js';
import { seeded } from './builder.js';

const { PI, atan2, hypot } = Math;
const sides = [-1, 1];
const quay = 1.84;
const stairProfile = new THREE.Shape();
stairProfile.moveTo(0, 0);
stairProfile.lineTo(1, 0);
stairProfile.lineTo(1, 1);
stairProfile.closePath();
const cheek = new THREE.ExtrudeGeometry(stairProfile, { depth: 1, bevelEnabled: false })
  .translate(0, 0, -.5).rotateY(-PI / 2);

// 上端留出平台供人轉入牽引道。以整數階數等分高度，末級面接上城街。
function stairs(b, width, floor, top, count) {
  const rise = (12 - floor) / count;
  const depth = .34;
  const run = depth * count;
  const start = top - run;
  const incline = -atan2(12 - floor, run);
  const span = hypot(run, 12 - floor);
  // 階下是連續的砌體，讓側面水平灰縫能一路連到頂端。
  b.add('ashlar', cheek, 0, floor, start, 0, 0, 0, width, 12 - floor, run);
  for (let i = 0; i < count; i += 1) {
    const h = (i + 1) * rise;
    const z = start + depth * (i + .5);
    b.box('limestone', 0, floor + h - rise / 2, z - .023, width + .051, rise, depth + .045);
    if (i % 4 === 0 || i === count - 1) {
      const x = .094 - width / 2;
      b.box('dockwood', x, floor + h + .411, z, .123, .828, .139);
      b.box('bronze', x, floor + h + .719, z, .137, .072, .157);
    }
  }
  b.box('ashlar', 0, (12 + floor) / 2, top + 1, width, 12 - floor, 2);
  const mid = (12 + floor) / 2;
  b.box('red', 0, mid - .38, top - run / 2, width + .038, .24, span, 0, incline);
  b.box('wood', .094 - width / 2, mid + .95, top - run / 2, .159, .146, span, 0, incline);
}

// 起重架拉索繞過桅頂，雙滑輪懸在碼頭邊緣，桿下仍可站人。
function derrick(b, x, z, height) {
  const y = quay + height;
  b.box('dark', x, quay + .22, z, .89, .44, .91);
  b.box('dockwood', x, (quay + y + 1.31) / 2, z, .39, height + 1.31, .36);
  b.box('wood', x - 1.41, y, z, 4.34, .249, .315);
  b.box('wood', x - .93, y - .994, z, 2.81, .21, .25, 0, 0, -.8);
  b.box('bronze', x - 3.477, y, z, .115, .277, .347);
  for (const dy of [1.17, .19, -1.79, -2.08]) {
    b.box('bronze', x, y + dy, z, .419, .107, .389);
  }
  for (const s of sides) {
    b.box('dockwood', x, quay + 1.03, z + s * .84, .264, 2.63, .202, 0, -.713 * s);
    b.box('bronze', x, quay + .09, z + s * 1.61, .408, .18, .544);
    b.cyl('hemp', x - 1.566, y + .607, z + s * .172, .028, .028, 3.39, 7,
      0, 0, -1.26);
    b.cyl('bronze', x, y - 1.926, z + .19 * s, .076, .076, .127, 8, 0, PI / 2);
  }
  hoist(b, x - 3.19, y, z);
}

// 以當地 +Z 為上階方向。低臺的水側留出連續的卸貨走道。
function landing(b, site, seed, random, works) {
  const { edge, length } = site;
  const half = length / 2;
  const width = 25.04 - edge;
  const middle = edge + width / 2;
  b.add(works.rock, works.foot, middle, .25, 0, 0, 0, 0, width, 2.5, length);
  b.box('dark', middle, 1.39, 0, width + .09, .21, length + .07);
  b.box('flagstone', middle, 1.662, 0, width + .025, .356, length + .019);
  b.box('limestone', edge + .124, 1.699, 0, .437, .319, length + .097);
  b.group(edge + 1.065 + width / 2, 0, 0, 0, () => stairs(b, width - 2.13, quay, half - 2, 56));

  const spacing = (length - 2.3) / 8;
  for (let i = 0; i <= 8; i += 1) {
    const z = -half + 1.15 + spacing * i;
    const x = edge + .208;
    const post = 2.61 + .19 * random();
    b.cyl('dockwood', x, 2.035, z, .184, .184, 2 * (post - 2.035), 12);
    b.cyl('bronze', x, post - .096, z, .203, .203, .109, 12);
    if (i % 4 === 1 || i === 6) b.add('hemp', pileRope, x, post - .421, z, PI);
    if (i % 2 === 1) b.add('bronze', mooring, edge, 1.022, z, -PI / 2);
  }
  for (const end of sides) {
    const z = end * (half - 1.28);
    b.box('quay', edge + 1.08, 2.258, z, .679, .836, .679);
    b.box('limestone', edge + 1.08, 2.723, z, .816, .154, .816);
  }

  const freight = -half + 2;
  const lift = seed % 5 !== 2;
  if (lift) derrick(b, edge + 3.136, freight + 1.3, 4.17 + random() * 1.59);
  b.add('hemp', coil, edge + 2.609, quay, freight + (lift ? 3.95 : -.2), .24 + random());
  const count = 3 + Math.floor(random() * 4);
  const offset = freight + (lift ? 5.34 : 1.07);
  for (let i = 0; i < count; i += 1) {
    const x = edge + 2.914 + random() * .333;
    const z = offset + i * 1.211 + random() * .061;
    freightJar(b, x, quay, z, i + seed, 2 * PI * random());
  }
}

function bank(b, side, random, works) {
  const sites = landings.filter((site) => site.side === side);
  for (const site of sites) {
    b.group(0, 0, site.z, side === 1 ? 0 : PI,
      () => landing(b, site, site.z, random, works));
  }
  // 護岸不按等距陣列複製。牆筋、磨耗的防撞木及繫纜環分成長短不同的開間。
  for (let z = 1389; z < 6331; z += 19 + random() * 22) {
    if (sites.some((p) => Math.abs(p.z - z) < p.length / 2 + 3)) continue;
    b.group(25 * side, 0, z, -side * PI / 2, () => {
      const w = 1.27 + random() * .57;
      b.add(works.rock, works.curtain, 0, 5.79, .175, 0, 0, 0, w, 11.94, .517);
      b.box('limestone', 0, 11.379, .165, w + .3, .64, .797);
      b.box('dark', 0, 10.984, .16, w + .186, .204, .698);
      b.box('dark', 0, 1.65, .193, w + .19, .316, .708);
      const timber = random() < .52;
      if (timber) {
        for (const s of sides) {
          const x = s * w * .352;
          const y = 2.19 + .13 * random();
          b.box('dockwood', x, y, .511, .301, y * 2 + .394, .312);
          for (const dy of [2.12, y * 2]) b.box('bronze', x, dy, .511, .344, .169, .342);
        }
      }
      b.add('bronze', mooring, 0, 3.09, .433);
    });
  }
}

// 圓頭燈臺與兩座長堤是復原想像。石筒逐層收分，火盆承盤由柱廊托住。
function watch(b) {
  const drum = (mat, radius, low, high) => {
    b.cyl(mat, 0, (low + high) / 2, 0, radius, radius, high - low, 24);
  };
  drum('rock', breakwater.radius, -20, 2.63);
  drum('dark', 10.05, 1.16, 1.62);
  drum('limestone', 10.13, 2.56, 3.1);
  drum('dark', 6.12, 3.1, 3.56);
  drum('limestone', 5.84, 3.55, 3.94);
  drum('red', 5.54, 3.94, 4.37);
  b.cyl('ashlar', 0, 7.12, 0, 4.34, 5.25, 5.67, 24);
  drum('red', 4.67, 9.46, 9.91);
  drum('limestone', 5.09, 9.88, 10.39);
  drum('bronze', 5.18, 10.36, 10.54);
  drum('dark', 2.76, 10.54, 14.89);
  for (let i = 0; i < 12; i += 1) {
    b.group(0, 0, 0, PI * i / 6, () => {
      b.cyl('limestone', 0, 10.68, 4.27, .536, .536, .281, 12);
      b.cyl('paint', 0, 12.66, 4.27, .301, .301, 3.77, 12);
      b.cyl('bronze', 0, 14.37, 4.27, .382, .382, .16, 12);
      b.box('marble', 0, 14.607, 4.27, .953, .365, .86);
      b.box('dark', 0, 8.283, 4.524, .421, 1.125, .283);
      b.box('limestone', 0, 7.653, 4.61, .886, .192, .548);
      if (i === 0) return;
      for (const s of sides) {
        b.box('quay', s * 1.29, 3.588, 9.34, 2.593, .978, .73);
        b.box('limestone', s * 1.29, 4.133, 9.34, 2.595, .184, .816);
      }
    });
  }
  drum('dockwood', 5.21, 14.76, 15.1);
  drum('bronze', 5.37, 15.08, 15.29);
  drum('paint', 5.26, 15.24, 15.48);
  drum('limestone', 5.47, 15.47, 15.9);
  b.box('dark', 0, 5.35, 5.11, 1.91, 3.09, .282, 0, -.16);
  b.box('wood', 0, 5.46, 5.244, 1.57, 2.62, .166, 0, -.16);
  b.box('limestone', 0, 6.966, 5.035, 2.264, .346, .677);
  for (let i = 0; i < 6; i += 1) {
    const h = 1.27 - .212 * i;
    b.box('limestone', 0, 3.1 + h / 2, 5.51 + .343 * i, 2.316, h, .362);
  }
  b.box('limestone', 0, 2.795, 9.875, 4.8, .257, .742);
}

function mole(b, side, works) {
  const { fromZ, headZ, width } = breakwater;
  const mid = (fromZ + headZ) / 2;
  const length = headZ - fromZ;
  b.add(works.rock, works.foot, 0, -8.816, mid, 0, 0, 0, width, 22.368, length);
  b.add(works.rock, works.facing, 0, 0, mid);
  b.box('dark', 0, 1.347, mid, width + .238, .32, length);
  b.box('limestone', 0, 2.474, mid, width + .222, .412, length);
  b.group(0, 0, headZ, PI, () => watch(b));
  b.add(works.rock, works.beaconFoot, 0, 0, headZ);
  b.group(0, 0, 6357, PI, () => stairs(b, 5.6, 2.68, -2, 52));

  const outer = side * 4.884;
  const inner = -side * 4.8;
  b.box('quay', outer, 3.04, 6403, 1.69, .72, 86);
  b.box('limestone', outer, 3.465, 6403, 1.81, .17, 86);
  for (let z = 6364; z < 6445; z += 5) {
    for (const s of sides) {
      const u = s * side * 5.645;
      b.add(works.rock, works.ringStone, u, 1.289, z, 0, 0, 0, .63, 2.677, .613);
      b.add('bronze', mooring, u + .313 * s * side, 1.362, z, PI / 2 * side * s);
    }
    b.box('limestone', outer, 3.91, z, 1.394, .758, 2.719);
    b.box('dockwood', inner, 3.064, z, .473, .77, .473);
    b.box('bronze', inner, 3.367, z, .524, .129, .524);
  }
  for (const z of [6378, 6411, 6441]) {
    b.box('quay', inner, 3.144, z, .858, .933, .858);
    b.box('limestone', inner, 3.652, z, 1.02, .196, 1.02);
  }
}

export default function canalBanks(b, works) {
  for (const side of sides) {
    bank(b, side, seeded(5497 + side), works);
    b.group(breakwater.centerX * side, 0, 0, 0, () => mole(b, side, works));
  }
}
