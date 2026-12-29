import * as THREE from 'three';
import { doorPull, rosetteAt } from './castings.js';
import { seeded } from './builder.js';

const pi = Math.PI;
const sides = [-1, 1];
const ring = new THREE.TorusGeometry(1, 0.134, 8, 36);
const bead = new THREE.IcosahedronGeometry(1, 1);
const pin = new THREE.IcosahedronGeometry(1, 0);

function turned(contour, steps = 48) {
  return new THREE.LatheGeometry(contour.map(([r, h]) => new THREE.Vector2(r, h)), steps);
}

const railBoss = turned([
  [0.149, 0], [0.149, 0.018], [0.121, 0.035], [0.094, 0.028],
  [0.069, 0.039], [0.036, 0.067], [0, 0.067],
], 16);

const foot = turned([
  [0.132, 0], [0.142, 0.008], [0.14, 0.032], [0.118, 0.044],
  [0.107, 0.062], [0.102, 0.085], [0.085, 0.099], [0.061, 0.118],
  [0.061, 0.158], [0.078, 0.168], [0.079, 0.182], [0.055, 0.193], [0, 0.193],
], 24);

const drum = turned([
  [0.81, 0], [0.855, 0.051], [0.855, 0.133], [0.821, 0.177], [0.72, 0.199],
  [0.69, 0.24], [0.652, 0.255], [0.64, 0.288], [0.67, 0.311], [0.656, 0.359],
  [0.599, 0.384], [0.567, 0.443], [0.536, 0.752], [0.555, 0.784],
  [0.637, 0.795], [0.654, 0.815], [0.654, 0.854], [0.631, 0.88], [0.659, 0.941],
  [0.747, 0.984], [0.78, 1.024], [0.78, 1.108], [0.75, 1.14], [0, 1.14],
]);

const bowl = turned([
  [0, 0], [0.214, 0.025], [0.378, 0.071], [0.541, 0.16], [0.644, 0.266],
  [0.702, 0.367], [0.706, 0.454], [0.68, 0.536], [0.635, 0.582],
  [0.61, 0.623], [0.61, 0.673], [0.628, 0.692], [0.675, 0.692],
  [0.696, 0.718], [0.692, 0.742], [0.66, 0.761], [0.594, 0.76],
  [0.573, 0.734], [0.573, 0.63], [0.598, 0.56], [0.657, 0.467],
  [0.663, 0.4], [0.628, 0.303], [0.51, 0.188], [0.32, 0.074], [0, 0.036],
]);

function nail(b, mat, x, y, z, radius) {
  b.sphere(mat, x, y, z, radius, radius, radius * 0.62);
}

// 模擬風化石材各層的厚薄差。背後保留整面承重牆，石縫露出較暗的砌層。
function course(b, random, material, start, end, low, height, front, depth, span) {
  const n = Math.max(1, Math.round((end - start) / span));
  let left = start;
  for (let i = 1; i <= n; i += 1) {
    const right = i === n ? end
      : start + ((end - start) * i / n) + (random() - 0.5) * span * 0.42;
    b.detailBox(material, (left + right) / 2, low + height / 2,
      front - depth / 2 + (random() - 0.5) * 0.024,
      right - left - 0.014, height - 0.012, depth, 0, 0, 0, 0.023 + random() * 0.012);
    left = right;
  }
}

export function royalCourses(b, seed, street) {
  const random = seeded(49 + seed);
  const row = (material, edge, y, h, face, span, atDoor) => {
    const spans = atDoor && street ? [[-edge, -1.7], [1.7, edge]] : [[-edge, edge]];
    spans.forEach(([a, c]) => course(b, random, material, a, c, y, h, face, 0.36, span));
  };
  row('dark', 6.71, 0, 0.485, 6.75, 1.86, true);
  row('limestone', 6.46, 0.49, 0.57, 6.585, 1.36, true);
  row('limestone', 6.46, 1.058, 0.51, 6.579, 1.64, true);
  row('marble', 6.31, 1.965, 0.316, 6.364, 1.85, true);
  // 門楣上方第一層使用較厚石料，最下方的砌塊讓出門洞。
  let y = 2.275;
  [0.54, 0.504, 0.538, 0.493, 0.532, 0.461, 0.637, 0.56, 0.53, 0.51, 0.554, 0.472]
    .forEach((height, index) => {
      row('limestone', 4.45, y, height, 5.982, index % 2 ? 1.54 : 1.22, index < 6);
      y += height;
    });
  row('limestone', 4.45, y, 9.392 - y, 5.982, 1.77, false);
  if (street) {
    b.detailBox('marble', 0, 9.468, 5.961, 8.78, 0.236, 0.315);
    b.box('bronze', 0, 9.606, 6.03, 8.78, 0.071, 0.121);
  }
}

function bronzeStrap(b, s, y, random) {
  b.detailBox('bronze', 0.782 * s, y, 6.174, 1.49, 0.124, 0.084, 0, 0, 0, 0.012);
  sides.forEach((q) => b.box('gold', 0.782 * s, y + q * 0.039, 6.215, 1.46, 0.007, 0.006));
  [0.105, 0.344, 0.663, 0.957, 1.222, 1.445].forEach((d) => {
    nail(b, 'gold', s * d, y + (random() - 0.5) * 0.01, 6.217, 0.037 + random() * 0.006);
  });
  b.cyl('bronze', 1.564 * s, y, 6.124, 0.098, 0.098, 0.28, 16);
  sides.forEach((q) => {
    b.cyl('gold', 1.564 * s, y + q * 0.127, 6.124, 0.102, 0.102, 0.027, 16);
  });
}

// 兩扇門各用七片木板，門上留一段透光的斜交銅格柵。
export function royalDoor(b, side) {
  const random = seeded(side === 1 ? 841 : 612);
  b.box('shadow', 0, 2.46, 5.72, 3.56, 4.96, 0.62);
  course(b, random, 'limestone', -2.414, 2.414, 0, 0.199, 7.297, 1.48, 1.38);
  course(b, random, 'marble', -2.21, 2.21, 0.185, 0.196, 6.936, 1.026, 1.89);
  b.detailBox('bronze', 0, 0.371, 6.315, 3.435, 0.051, 0.44, 0, 0, 0, 0.01);
  sides.forEach((s) => {
    for (let i = 0; i < 7; i += 1) {
      b.detailBox('wood', s * (0.135 + 0.215 * i), 2.046, 6.058 + random() * 0.014,
        0.207, 3.296, 0.16, 0, 0, 0, 0.009);
    }
    [0.106, 1.435].forEach((d) => {
      b.detailBox('bronze', d * s, 2.06, 6.137, 0.109, 3.267, 0.09, 0, 0, 0, 0.009);
      [0.81, 1.138, 1.656, 1.938, 2.193, 2.732, 3.07, 3.342].forEach((y) => {
        nail(b, 'bronze', d * s, y, 6.192, 0.032);
      });
    });
    [0.566, 1.349, 2.454, 3.519].forEach((y) => bronzeStrap(b, s, y, random));
    doorPull(b, s * 0.437, 1.863, 6.143, 0.302, (random() - 0.5) * 0.041);
    [0.939, 2.986].forEach((y) => {
      rosetteAt(b, s * 0.772, y, 6.139, 0.169, Math.PI / 8);
    });

    // 立柱足座與逐層退縮的柱頭，銅條的嵌線壓入石框。
    const x = 2.045 * s;
    b.box('dark', x, 2.52, 5.947, 0.712, 4.607, 1.073);
    b.detailBox('dark', x, 0.506, 6.249, 0.91, 0.648, 0.996);
    b.detailBox('marble', x, 0.876, 6.269, 0.872, 0.135, 0.956);
    b.detailBox('bronze', x, 0.994, 6.234, 0.789, 0.115, 0.898);
    [1.51, 2.44, 3.37, 4.3].forEach((y) => {
      b.detailBox('limestone', x, y, 6.175, 0.782, 0.918, 0.808);
    });
    sides.forEach((q) => {
      b.detailBox('marble', x + q * 0.291, 2.842, 6.597, 0.114, 3.597, 0.119);
      b.box('bronze', x + q * 0.198, 2.842, 6.592, 0.037, 3.597, 0.042);
    });
    [1.51, 2.44, 3.37, 4.3].forEach((y, i) => {
      rosetteAt(b, x, y, 6.575, 0.137, i * Math.PI / 8);
    });
    b.detailBox('bronze', x, 4.636, 6.253, 0.87, 0.153, 0.919);
    b.detailBox('marble', x, 4.787, 6.23, 0.999, 0.178, 1.071);
    b.detailBox('wood', s * 1.607, 2.565, 6.055, 0.133, 4.424, 0.307);
  });
  b.detailBox('wood', 0, 3.715, 6.113, 3.246, 0.184, 0.32);
  b.box('bronze', 0, 3.755, 6.28, 3.256, 0.052, 0.046);
  for (let j = -6; j <= 6; j += 1) {
    const x = j * 0.321;
    const left = Math.max(x - 0.55, -1.548);
    const right = Math.min(x + 0.55, 1.548);
    const center = (left + right) / 2;
    sides.forEach((s) => {
      b.box('bronze', center, 4.338 + s * (center - x), 6.158 + s * 0.024,
        0.052, (right - left) * Math.SQRT2, 0.048, 0, 0, -s * pi / 4);
    });
    if (Math.abs(j) < 5) nail(b, 'gold', x, 4.338, 6.211, 0.041);
  }
  b.detailBox('dark', 0, 5.029, 6.152, 5.153, 0.33, 1.218);
  b.detailBox('teal', 0, 5.042, 6.764, 4.97, 0.197, 0.083);
  for (let j = -9; j <= 9; j += 1) {
    nail(b, 'bronze', j * 0.256, 5.042, 6.812, 0.069);
  }
  b.detailBox('bronze', 0, 5.237, 6.16, 5.203, 0.13, 1.36);
  b.detailBox('marble', 0, 5.463, 6.165, 5.423, 0.343, 1.555);
}

// 青銅鼎的內外壁共用旋轉剖面。立耳鉚接於鼎肩，三足落在石鼓的座面。
export function tripod(b, side) {
  b.group(side * 6.39, 12, 247.57, side * 0.172, () => {
    b.detailBox('dark', 0, 0.101, 0, 1.77, 0.247, 1.77, 0, 0, 0, 0.052);
    b.add('limestone', drum, 0, 0.22, 0);
    b.cyl('bronze', 0, 0.512, 0, 0.667, 0.667, 0.043, 48);
    b.cyl('bronze', 0, 1.136, 0, 0.673, 0.673, 0.063, 48);
    for (let i = 0; i < 24; i += 1) {
      b.group(0, 0, 0, i * pi / 12, () => {
        b.box('marble', 0, 0.817, 0.541, 0.074, 0.332, 0.079, 0, -0.098);
        b.add('bronze', pin, 0, 2.709, 0.706, 0, 0, 0, 0.033, 0.033, 0.033);
      });
    }
    for (let i = 0; i < 3; i += 1) {
      b.group(0, 0, 0, i * pi * 2 / 3, () => {
        b.add('bronze', foot, 0, 1.359, 0.619);
        b.cyl('bronze', 0, 1.953, 0.57, 0.105, 0.048, 1.04, 24, 0, -0.106);
        b.cyl('gold', 0, 1.523, 0.619, 0.076, 0.076, 0.013, 24);
        b.cyl('gold', 0, 2.288, 0.534, 0.109, 0.109, 0.018, 24, 0, -0.106);
        b.cyl('bronze', 0, 2.241, 0.54, 0.102, 0.102, 0.026, 24, 0, -0.106);
        b.cyl('bronze', 0, 2.453, 0.526, 0.149, 0.088, 0.125, 16);
        b.cyl('teal', 0, 2.342, 0.531, 0.115, 0.115, 0.074, 16);
        rosetteAt(b, 0, 2.454, 0.637, 0.103, pi / 8);
      });
    }
    b.add('bronze', bowl, 0, 2.303, 0);
    b.cyl('teal', 0, 2.966, 0, 0.622, 0.622, 0.033, 48);
    sides.forEach((s) => {
      b.add('bronze', ring, s * 0.751, 2.965, 0, 0, 0, -0.358 * s, 0.192, 0.239, 0.198);
      b.add('bronze', bead, s * 0.667, 2.788, 0, 0, 0, 0, 0.109, 0.083, 0.119);
    });
  });
}

// 西側輸水槽以兩列獨立石塊砌成，東側沿橋欄留出洩水口。
export function royalEdges(b, from, to) {
  const random = seeded(720);
  [-7.33, -6.15].forEach((x) => {
    b.box('dark', x, 12.329, (from + to) / 2, 0.184, 0.651, to - from);
    let z = from;
    while (z < to) {
      const next = to - z < 3.04 ? to : z + 1.21 + 0.82 * random();
      const length = next - z;
      const mid = (next + z) / 2;
      b.detailBox('limestone', x, 12.299, mid, 0.244, 0.622, length - 0.015);
      b.detailBox('marble', x, 12.641 + 0.008 * random(), mid,
        0.302, 0.112, length - 0.011, 0, 0, 0, 0.016);
      z = next;
    }
  });
  for (let z = from + 2; z < to; z += 8) {
    b.box('shadow', 7.067, 11.998, z, 0.753, 0.019, 1.134);
    sides.forEach((s) => {
      b.box('bronze', 7.067 + s * 0.352, 12.004, z, 0.065, 0.034, 1.17);
      b.box('bronze', 7.067, 12.002, z + s * 0.548, 0.67, 0.034, 0.075);
      sides.forEach((q) => {
        b.add('gold', pin, 7.067 + s * 0.352, 12.02, z + q * 0.548, 0, 0, 0, 0.024, 0.011, 0.024);
      });
    });
    for (let i = -4; i <= 4; i += 1) {
      b.box('bronze', 7.067, 12.002, z + i * 0.113, 0.678, 0.03, 0.054);
    }
  }
}

export function railCap(b, x, z) {
  const sign = Math.sign(x);
  b.detailBox('limestone', x, 12.677, z, 0.54, 1.004, 0.54, 0, 0, 0, 0.041);
  b.detailBox('marble', x, 13.147, z, 0.705, 0.196, 0.705);
  b.detailBox('dark', x, 13.017, z, 0.615, 0.114, 0.615);
  b.detailBox('bronze', x, 12.837, z, 0.563, 0.09, 0.563);
  b.detailBox('limestone', x, 12.35, z, 0.601, 0.23, 0.601);
  b.group(x, 12.649, z, -sign * pi / 2, () => {
    b.add('bronze', railBoss, 0, 0, 0.263, 0, pi / 2);
    b.add('gold', bead, 0, 0, 0.33, 0, 0, 0, 0.044, 0.044, 0.035);
  });
}
