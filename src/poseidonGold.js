import * as THREE from 'three';
import { castings } from './chariot.js';
import blockLibrary from './chamfer.js';

const { PI, sin, cos } = Math;
const tau = PI * 2;
const sides = [-1, 1];
const front = [0, 0, 1];
const samples = (n, f) => Array.from({ length: n }, (_, i) => f(i, i / (n - 1)));

// 折邊鑄出的圓章，背板與外緣相接，避免斜看時露出空隙。
function seal(work, x, y, z, r, field, petals) {
  const { add, beadAt, plume } = work;
  const local = (d, a, h) => [x + d * r * sin(a), y + d * r * cos(a), z + h * r];
  const border = [[0, -0.18], [0.86, -0.18], [0.965, -0.119], [1, -0.065],
    [1, 0.012], [0.95, 0.057], [0.948, 0.084], [0.928, 0.107], [0.87, 0.107],
    [0.845, 0.048], [0.736, 0.05], [0.717, 0.085], [0.685, 0.085],
    [0.667, 0.042], [0, 0.042]];
  const profile = border.map(([w, d]) => new THREE.Vector2(w * r, d * r));
  add('bronze', new THREE.LatheGeometry(profile, 72).rotateX(PI / 2).translate(x, y, z));
  [[0.958, 0.019, 0.064], [0.863, 0.013, 0.101], [0.708, 0.019, 0.087]].forEach(([w, d, h]) => {
    add('gold', new THREE.TorusGeometry(w * r, d * r, 6, 72).translate(x, y, z + h * r));
  });
  beadAt(field, [x, y, z], 0.696 * r, 0.696 * r, 0.134 * r);
  for (let j = 0; j < petals; j += 1) {
    const a = j * tau / petals;
    const w = r * PI / petals;
    plume('gold', [local(0.908, a - PI / petals, 0.097), local(0.902, a, 0.137),
      local(0.908, a + PI / petals, 0.097)], [0, 0.027 * r, 0], front, 0.71, 5);
    beadAt('gold', local(0.781, a, 0.046), w * 0.22, w * 0.22, w * 0.29);
  }
}

function wreath(work) {
  const { plume, wire, beadAt } = work;
  const point = (a, lift = 0, outset = 0) => [
    0.138 + (0.673 + outset) * sin(a), 12.014 + 0.044 * cos(a) + lift,
    -0.021 + (0.76 + outset) * cos(a),
  ];
  const loop = (height, radius) => samples(85, (_, t) => point(t * tau, height, radius));
  wire('bronze', loop(0, -0.012), 0.066, 120, 10);
  wire('teal', loop(0, 0.02), 0.045, 120, 9);
  sides.forEach((s) => {
    wire('gold', loop(0.052 * s, 0.026), 0.014, 120, 7);
    for (let j = 0; j < 11; j += 1) {
      const a = s * (0.091 + j * 0.206);
      const n = [sin(a), 0, cos(a)];
      plume('gold', [point(a, 0.017, 0.018), point(a + s * 0.09, 0.067, 0.058),
        point(a + s * 0.209, 0.141, 0.048), point(a + s * 0.31, 0.165, 0.01)],
      [0.012, 0.056, 0.047, 0.001], n, 0.36, 9);
      wire('bronze', [point(a, 0.018, 0.039), point(a + s * 0.107, 0.085, 0.078),
        point(a + s * 0.231, 0.15, 0.053)], 0.004, 8, 5);
      beadAt('gold', point(a, 0, 0.066), 0.016);
    }
  });
  seal(work, 0.138, 12.067, 0.819, 0.128, 'teal', 14);
  beadAt('gold', [0.138, 12.067, 0.851], 0.042, 0.061, 0.021);
}

function eyes(work) {
  const { beadAt, add } = work;
  const obsidian = new THREE.MeshStandardMaterial({
    color: 0x201c1a, roughness: 0.13, metalness: 0.16,
  });
  const amber = new THREE.MeshStandardMaterial({
    color: 0x906337, roughness: 0.245, metalness: 0.24,
  });
  // 附著在左右眼窩的斜面，瞳孔上緣藏進眉下。視線向下落在中央走道。
  [[-0.078, 11.511, 0.537, -0.48], [0.369, 11.493, 0.529, 0.453]]
    .forEach(([x, y, z, yaw]) => {
      beadAt('bronze', [x, y, z], .061, .056, .022, -.21, yaw);
      beadAt(amber, [x, y, z + .006], .054, .05, .019, -.21, yaw);
      add('bronze', new THREE.TorusGeometry(.029, .003, 6, 32)
        .rotateY(yaw).translate(x, y, z + .022));
      beadAt(obsidian, [x, y - .003, z + .019], .028, .028, .013, -.16, yaw);
    });
}

// 三叉戟的葉形戟刃有四道斜面，鋒線在尖端匯合。刃座以金箍與青銅軸銜接。
function spear(work, x, y, scale) {
  const { add, plume, wire } = work;
  const anchor = (i, j, k) => [x + scale * i, y + scale * j, scale * k];
  const rows = [[-0.128, 0.068, 0.067], [-0.074, 0.091, 0.083],
    [-0.026, 0.151, 0.097], [0.012, 0.209, 0.102], [0.143, 0.184, 0.096],
    [0.332, 0.137, 0.078], [0.571, 0.069, 0.047], [0.81, 0.001, 0.001]];
  const verts = [];
  const ids = [];
  const cross = [[1, 0], [0.794, -0.39], [0.148, -0.733], [0, -1], [-0.148, -0.733],
    [-0.794, -0.39], [-1, 0], [-0.794, 0.39], [-0.148, 0.733], [0, 1],
    [0.148, 0.733], [0.794, 0.39]];
  rows.forEach(([h, w, depth], i) => {
    cross.forEach(([p, q], j) => {
      verts.push(...anchor(p * w, h, q * depth));
      if (!i) return;
      const n = cross.length;
      const a = (i - 1) * n + j;
      const b = (i - 1) * n + (j + 1) % n;
      ids.push(a, b, a + n, b, b + n, a + n);
    });
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setIndex(ids);
  geometry.computeVertexNormals();
  add('gold', geometry);
  sides.forEach((s) => {
    const p = (a, h, z) => anchor(s * a, h, z);
    plume('bronze', [p(0.129, 0.01, 0.054), p(0.084, 0.077, 0.067),
      p(0.064, 0.235, 0.057), p(0.024, 0.552, 0.039)],
    [0.002, 0.03 * scale, 0.022 * scale, 0.001], front, 0.43, 10);
  });
  wire('gold', [anchor(0, -0.04, 0.094), anchor(0, 0.122, 0.095),
    anchor(0, 0.391, 0.069), anchor(0, 0.619, 0.029)], 0.009, 10);
  const base = [[0, -0.209], [0.077, -0.209], [0.088, -0.18], [0.114, -0.16],
    [0.115, -0.09], [0.093, -0.07], [0, -0.056]];
  add('bronze', new THREE.LatheGeometry(base.map(([r, h]) => new THREE.Vector2(r, h)), 26)
    .scale(scale, scale, scale).translate(x, y, 0));
  [-0.16, -0.089].forEach((h) => {
    add('gold', new THREE.TorusGeometry(0.113 * scale, 0.01, 7, 28)
      .rotateX(PI / 2).translate(x, y + h * scale, 0));
  });
}

function wrist(work) {
  // 以腕橫紋的法線為軸，繫環與扣帶在斜面上共用一個基準。
  const center = new THREE.Vector3(3.52, 7.988, 2.575);
  const axis = new THREE.Vector3(0.663, -0.528, 1).normalize();
  const tangent = new THREE.Vector3(1, 0, -0.663).normalize();
  const vertical = new THREE.Vector3().crossVectors(axis, tangent);
  const point = (u, offset, r) => center.clone()
    .addScaledVector(axis, offset).addScaledVector(tangent, r * cos(u))
    .addScaledVector(vertical, r * 0.97 * sin(u)).toArray();
  const hoop = (offset, r) => samples(49, (_, t) => point(t * tau, offset, r));
  work.wire('bronze', hoop(0, 0.246), 0.104, 61, 12);
  work.wire('teal', hoop(0, 0.298), 0.061, 61, 9);
  sides.forEach((s) => {
    work.wire('gold', hoop(0.087 * s, 0.296), 0.031, 61, 9);
    work.wire('gold', hoop(0.052 * s, 0.332), 0.013, 61, 7);
  });
  for (let i = 0; i < 20; i += 1) {
    work.beadAt('gold', point(i * tau / 20, 0, 0.357), 0.018);
  }
  work.wire('bronze', [point(-1.22, 0, 0.347), [3.512, 7.519, 2.543],
    [3.729, 7.31, 2.836], [3.917, 7.242, 3.169], [3.969, 7.211, 3.406]],
  0.034, 27, 9);
  work.wire('bronze', [[3.969, 7.211, 3.406], [4.004, 7.205, 3.51],
    [3.968, 7.199, 3.668]], 0.032, 12, 9);
  sides.forEach((s) => {
    work.beadAt('gold', [3.97, 7.206, 3.532 + 0.115 * s], 0.068);
  });
}

function trident(b) {
  const work = castings();
  const { add, wire, plume } = work;
  add('gold', new THREE.CylinderGeometry(0.089, 0.106, 9.264, 32).translate(0, -3.08, 0));
  add('bronze', new THREE.CylinderGeometry(0.128, 0.01, 0.47, 18).translate(0, -7.758, 0));
  const collar = [[0, -0.135], [0.11, -0.135], [0.132, -0.119], [0.136, -0.103],
    [0.127, -0.087], [0.113, -0.082], [0.113, 0.082], [0.127, 0.087],
    [0.136, 0.103], [0.132, 0.119], [0.11, 0.135], [0, 0.135]];
  [-7.46, -0.551, 0.545, 1.58].forEach((h) => {
    add('bronze', new THREE.LatheGeometry(collar.map(([r, y]) => new THREE.Vector2(r, y)), 36)
      .translate(0, h, 0));
    [-0.079, 0.079].forEach((a) => {
      add('gold', new THREE.TorusGeometry(0.115, 0.012, 7, 32)
        .rotateX(PI / 2).translate(0, h + a, 0));
    });
  });
  sides.forEach((s) => {
    const path = (x, y, z = 0) => [s * x, y, z];
    wire('gold', [path(0, 0.81), path(0.42, 0.98), path(0.733, 1.156),
      path(0.905, 1.398), path(0.95, 1.726)], 0.082, 27, 12);
    wire('bronze', [path(0.04, 0.809, 0.079), path(0.456, 0.994, 0.083),
      path(0.74, 1.167, 0.083), path(0.902, 1.393, 0.08), path(0.95, 1.6, 0.078)], 0.012, 25);
    wire('gold', [path(0.073, 1.413), path(0.206, 1.098), path(0.431, 1.047),
      path(0.638, 1.239), path(0.592, 1.389), path(0.447, 1.344), path(0.481, 1.267)],
    0.029, 48, 8);
    work.beadAt('gold', path(0.481, 1.267), 0.039);
    plume('bronze', [path(0.06, 0.561), path(0.227, 0.731), path(0.43, 0.842),
      path(0.658, 1.039)], [0.014, 0.062, 0.055, 0.001], front, 0.61, 11);
    spear(work, s * 0.95, 1.756, 0.93);
    const wrap = samples(129, (_, t) => [s * 0.104 * sin(8 * tau * t),
      -7.331 + t * 6.651, s * 0.104 * cos(8 * tau * t)]);
    wire('bronze', wrap, 0.009, 164, 5);
  });
  seal(work, 0, 0.88, 0.125, 0.193, 'teal', 16);
  spear(work, 0, 1.876, 1.063);
  work.bake(b, -5.28, 9.58, 2.56, 0.11);
}

export function regalia(b) {
  const work = castings();
  seal(work, 0, 7.114, 1.29, 0.302, 'teal', 20);
  for (let i = 0; i < 8; i += 1) {
    const a = i * PI / 4;
    work.plume('gold', [[0, 7.114, 1.332], [0.101 * sin(a), 7.114 + 0.101 * cos(a), 1.341],
      [0.194 * sin(a), 7.114 + 0.194 * cos(a), 1.317]], [0.01, 0.037, 0.002], front, 0.62);
  }
  work.beadAt('gold', [0, 7.114, 1.344], 0.064, 0.064, 0.044);
  wreath(work);
  eyes(work);
  wrist(work);
  work.bake(b, 0, 0, 0);
  trident(b);
}

// 門上卷浪的迴紋延續到祭壇，中央一組以片金錘出相向的海豚。
// 正面離舊的銅釘留有淨空，兩端與石座及銅條咬合。
function dolphin(work, side) {
  const { wire, plume, beadAt } = work;
  const p = (x, y, z = 0.187) => [x * side, y, z];
  // 弧形頸脊與吻端分開收尖，軀幹略為離地浮起。
  plume('gold', [p(0.685, -0.026), p(0.752, 0.023), p(0.922, 0.129),
    p(1.072, 0.195), p(1.309, 0.224), p(1.543, 0.14), p(1.765, -0.095),
    p(1.967, -0.218), p(2.067, -0.181)],
  [0, 0.031, 0.098, 0.133, 0.148, 0.116, 0.077, 0.042, 0.01], front, 0.73, 44);
  plume('gold', [p(0.803, 0.067), p(0.861, 0.151), p(0.949, 0.195),
    p(1.054, 0.212), p(1.16, 0.186)], [0.003, 0.051, 0.062, 0.062, 0], front, 0.88, 17);
  plume('gold', [p(1.238, 0.274), p(1.345, 0.355), p(1.466, 0.431), p(1.579, 0.4)],
    [0.083, 0.067, 0.03, 0], front, 0.92);
  plume('bronze', [p(1.143, 0.146, 0.256), p(1.174, 0.064, 0.257),
    p(1.248, -0.03, 0.21), p(1.393, -0.099, 0.177)],
  [0.021, 0.069, 0.047, 0], front, 0.62, 12);
  wire('gold', [p(1.117, 0.141, 0.28), p(1.119, 0.061, 0.278), p(1.211, -0.04, 0.2),
    p(1.394, -0.099, 0.176)], 0.008, 13, 5);
  plume('gold', [p(2, -0.209), p(2.085, -0.196), p(2.134, -0.122), p(2.141, -0.011)],
    [0.017, 0.045, 0.031, 0.001], front, 0.82);
  plume('gold', [p(2, -0.209), p(2.113, -0.228), p(2.202, -0.192), p(2.243, -0.131)],
    [0.012, 0.041, 0.032, 0], front, 0.82);
  wire('bronze', [p(0.699, -0.025, 0.199), p(0.813, 0.051, 0.224),
    p(0.889, 0.077, 0.241), p(0.982, 0.081, 0.251)], 0.006, 13);
  beadAt('bronze', p(0.963, 0.154, 0.264), 0.031, 0.022, 0.014);
  beadAt('teal', p(0.963, 0.154, 0.273), 0.017, 0.016, 0.012);
  beadAt('gold', p(0.959, 0.158, 0.283), 0.005);
  const breakers = [[0.665, -0.311, 0.414], [1.158, -0.304, 0.408], [1.629, -0.369, 0.286]];
  breakers.forEach(([x, y, r]) => {
    const q = (a, h) => p(x + a * r, y + h * r, 0.17);
    plume('bronze', [q(0, 0.047), q(0.37, 0.167), q(0.598, 0.379),
      q(0.789, 0.412), q(1, 0.214)], [0, 0.032, 0.033, 0.021, 0], front, 0.91);
    wire('gold', [q(0, 0.08), q(0.35, 0.243), q(0.579, 0.463),
      q(0.794, 0.476), q(1.013, 0.249), q(0.928, 0.107), q(0.82, 0.126)], 0.012, 22);
    beadAt('gold', q(0.807, 0.119), 0.018);
  });
}

function emblem(work) {
  const { add, beadAt, plume, wire } = work;
  seal(work, 0, 0, 0.191, 0.649, 'teal', 30);
  wire('gold', [[0, -0.376, 0.281], [0, 0, 0.316], [0, 0.211, 0.291]], 0.022, 16, 8);
  sides.forEach((s) => {
    wire('gold', [[0, -0.137, 0.305], [0.124 * s, -0.113, 0.31],
      [0.208 * s, -0.021, 0.304], [0.223 * s, 0.158, 0.294]], 0.022, 18, 8);
    plume('gold', [[0.021 * s, -0.198, 0.296], [0.153 * s, -0.278, 0.289],
      [0.26 * s, -0.206, 0.277], [0.315 * s, -0.128, 0.263]],
    [0.003, 0.025, 0.024, 0], front, 0.67);
  });
  [-1, 0, 1].forEach((s) => {
    const h = s ? 0.117 : 0.201;
    plume('gold', [[s * 0.22, h, 0.29], [s * 0.22, h + 0.044, 0.312],
      [s * 0.22, h + 0.17, 0.291]], [0.017, 0.048, 0.001], front, 0.87, 10);
  });
  beadAt('bronze', [0, -0.12, 0.315], 0.054, 0.054, 0.022);
  beadAt('gold', [0, -0.12, 0.331], 0.034);
  add('gold', new THREE.TorusGeometry(0.406, 0.009, 8, 70).translate(0, 0, 0.26));
}

export function altar(b) {
  const work = castings();
  const { add, beadAt, wire, plume } = work;
  const width = 2.356;
  const block = blockLibrary();
  // 不接入碰撞索引的小型鑲片，垂直面皆保留實際厚度。
  function plaque(paint, x, y, z, w, h, d) {
    add(paint, block(w, h, d, .006).clone().scale(w, h, d).translate(x, y, z));
  }
  plaque('bronze', 0, 0, 0.055, width * 2, 1.076, 0.112);
  plaque('teal', 0, 0, 0.122, width * 2 - 0.084, 0.981, 0.033);
  sides.forEach((s) => {
    plaque('bronze', 0, 0.62 * s, -0.029, 11.986, 0.106, 0.127);
    plaque('gold', 0, 0.611 * s, 0.04, 11.984, 0.029, 0.019);
    plaque('gold', width * s - s * 0.023, 0, 0.119, 0.032, 1.033, 0.034);
    plaque('gold', 0, 0.503 * s, 0.122, width * 2 - 0.061, 0.036, 0.034);
    wire('gold', [[-2.326, 0.468 * s, 0.144], [2.326, 0.468 * s, 0.144]], 0.009, 2);
    wire('gold', [[s * 2.295, -0.471, 0.144], [s * 2.295, 0.471, 0.144]], 0.009, 2);
    sides.forEach((sign) => {
      beadAt('gold', [2.226 * s, 0.393 * sign, 0.149], 0.029);
      const p = (x, y) => [s * x, sign * y, 0.152];
      plume('gold', [p(2.183, 0.391), p(2.081, 0.391), p(1.921, 0.413)],
        [0, 0.026, 0], front, 0.5, 7);
      plume('gold', [p(2.208, 0.356), p(2.151, 0.32), p(2.094, 0.282)],
        [0, 0.024, 0], front, 0.42, 7);
    });
    dolphin(work, s);
    [2.362, 3.54, 4.72, 5.9].forEach((v) => {
      const x = v * s;
      plaque('gold', x, 0, 0.039, 0.024, 0.576, 0.016);
      beadAt('gold', [x, 0, 0.051], 0.042, 0.054, 0.02);
    });
  });
  emblem(work);
  work.bake(b, 0, 52.992, -26.447);
}
