import * as THREE from 'three';
import { castings } from './chariot.js';
import dolphin from './dolphin.js';
import equine from './equine.js';
import { passenger } from './passenger.js';

const { PI, sin, cos } = Math;
const face = [0, 0, 1];
const sides = [-1, 1];
const reliefs = new Map();

// 奧林匹亞宙斯殿東山牆以中央神祇統攝兩側車馬群。此處借用高低配置，
// 另作翼馬朝向三叉戟、浪間海豚追隨的隊列。不是柏拉圖對山牆的記述。
// https://static.perseus.tufts.edu/Olympics/site_5.html
function stallion(work, rear) {
  const { add, wire, plume, beadAt } = work;
  const { body, neck, rise, feet } = equine(rear ? 2 : 0);
  const offset = rear ? 4.54 : 6.09;
  const base = rear ? 0.13 : 0.435;
  const height = rear ? 1.598 : 1.52;
  const depth = rear ? 0.67 : 0.99;
  const finish = rear ? 'gold' : 'marble';
  const mane = rear ? 'bronze' : 'gold';
  const at = ([x, y, z]) => [offset - z * height, y * height, base + depth * x];
  const n = (x, y, z) => at(neck(x, y, z));
  const p = (x, y, z) => at(rise(x, y, z));
  add(finish, body.rotateY(-PI / 2).scale(height, height, depth).translate(offset, 0, base));
  feet.forEach(({ anchor, tilt }) => {
    const hoof = new THREE.CylinderGeometry(0.073, 0.115, 0.118, 13)
      .scale(1.16, 1, 0.6).translate(-0.01, -0.044, 0)
      .rotateZ(-tilt).translate(...at(anchor));
    add('bronze', hoof);
  });
  sides.forEach((s) => {
    plume(finish, [n(s * 0.062, 2.021, 0.937), n(s * 0.078, 2.134, 0.941),
      n(s * 0.097, 2.227, 1.006)], [0.059, 0.065, 0.002], face, 0.54);
  });
  beadAt('bronze', n(0.112, 1.934, 1.105), 0.052, 0.034, 0.024);
  beadAt('dark', n(0.133, 1.934, 1.105), 0.033, 0.024, 0.013);
  beadAt('bronze', n(0.084, 1.654, 1.37), 0.024, 0.016, 0.015);
  wire('bronze', [n(0.069, 1.638, 1.26), n(0.072, 1.587, 1.307),
    n(0.042, 1.566, 1.366), n(0, 1.563, 1.389)], 0.009);
  wire('bronze', [n(0, 2.086, 0.885), n(0.115, 2.035, 0.983),
    n(0.14, 1.917, 1.038), n(0.109, 1.773, 1.143), n(0.091, 1.612, 1.262)], 0.025);
  beadAt('bronze', n(0.102, 2.043, 0.977), 0.054, 0.055, 0.039);
  beadAt('gold', n(0.146, 2.043, 0.977), 0.033, 0.032, 0.019);
  wire('gold', [n(0.091, 1.65, 1.23), n(0.11, 1.704, 1.259),
    n(0.066, 1.734, 1.339), n(0, 1.735, 1.375)], 0.023);
  const bit = n(0.108, 1.622, 1.254);
  add('gold', new THREE.TorusGeometry(0.066, 0.015, 6, 18).translate(...bit));
  // 鬃毛與尾絲逐層壓在一起，末端朝向離開海面的方向。
  for (let i = 0; i < 11; i += 1) {
    const t = i / 10;
    const y = 2.073 - 0.433 * t ** 1.4;
    const z = 0.917 - 0.556 * Math.sqrt(t);
    plume(mane, [n(0.013, y - 0.095, z + 0.025), n(0.087, y + 0.04, z - 0.041),
      n(0.114, y + 0.045, z - 0.206), n(0.113, y - 0.054, z - 0.287 - 0.041 * sin(i))],
    [0.056, 0.084, 0.072, 0.001], face, 0.59);
  }
  for (let i = 0; i < 7; i += 1) {
    const t = i / 6;
    const a = 0.079 * sin(i * 1.57);
    plume(mane, [p(0, 1.424, -0.744), p(a, 1.473 - t * 0.131, -0.975),
      at([a, 1.063 + t * 0.176, -1.148]), at([a, 0.687 + t * 0.272, -1.22]),
      at([a, 0.489 + t * 0.337, -1.359 - 0.086 * cos(i)])],
    [0.061, 0.106, 0.105, 0.079, 0.002], face, 0.83);
  }
  wire('bronze', [p(0, 1.107, 0.795), p(0.208, 1.118, 0.73), p(0.286, 1.231, 0.566),
    p(0.291, 1.378, 0.421), p(0.123, 1.591, 0.365)], 0.058);
  beadAt('gold', p(0.293, 1.209, 0.595), 0.114, 0.123, 0.037);
  beadAt('teal', p(0.348, 1.209, 0.595), 0.051, 0.056, 0.029);
  return bit;
}

function wing({ plume, wire, beadAt }) {
  // 貼著斜簷漸降的初級飛羽，羽軸凸起，根部由一列短羽蓋住。
  const feather = (i, short) => {
    const t = i / 8;
    const x = 5.83 + 0.231 * sin(t * PI);
    const y = 2.757 - 0.599 * t;
    const z = 0.723 + (short ? 0.097 : 0);
    const dx = (short ? 1.07 : 2.209) * (1 - 0.334 * t * t);
    const dy = (0.521 - 0.551 * t) * (short ? 0.64 : 1);
    const path = [[x - 0.197, y - 0.239, z - 0.118],
      [x + 0.197, y + 0.089, z], [x + 0.664 * dx, y + dy * 0.64 + 0.128, z - 0.041],
      [x + 0.91 * dx, y + dy * 0.798 + 0.102, z - 0.058],
      [x + dx, y + dy + 0.081 * sin(t * PI * 1.578), z - 0.093]];
    plume(short ? 'gold' : 'marble', path, [0.084, 0.144, 0.126, 0.073, 0.002], face, 0.48, 13);
    plume(short ? 'bronze' : 'gold',
      path.map(([a, b, c], k) => [a, b, c + [0.032, 0.082, 0.068, 0.041, 0.001][k]]),
      [0.003, 0.013, 0.011, 0.008, 0.001], face, 1, 13);
  };
  for (let i = 8; i >= 0; i -= 1) feather(i, false);
  for (let i = 7; i >= 0; i -= 1) feather(i, true);
  beadAt('gold', [5.882, 2.348, 0.749], 0.324, 0.375, 0.138);
  beadAt('bronze', [5.882, 2.348, 0.869], 0.209, 0.209, 0.052);
  beadAt('teal', [5.882, 2.348, 0.92], 0.13, 0.13, 0.041);
  for (let i = 0; i < 12; i += 1) {
    const a = PI * i / 6;
    beadAt('gold', [5.882 + 0.173 * sin(a), 2.348 + 0.173 * cos(a), 0.904], 0.017);
  }
}

// 披風從駕者肩扣向後展開，弧面上的摺痕和金邊共用同一條布緣。
function cloak({ add, beadAt, wire }, x) {
  const point = (u, v) => {
    const reach = u * (1.726 - 0.337 * v);
    const wave = sin(reach * 4.23 + 0.361 * v);
    const fold = sin(v * 18.414 + u * 1.061 + wave * 0.74);
    const sag = sin(PI * u) * 0.186;
    return [x + 0.054 + reach, 2.581 - u * 0.269 - v * (0.129 + 0.34 * u) - sag
      + u * 0.115 * wave + 0.024 * fold, 0.396 - u * 0.198 + (0.035 + u * 0.042) * fold
      + 0.061 * wave - 0.123 * v];
  };
  const cloth = new THREE.PlaneGeometry(1, 1, 45, 22);
  const { position } = cloth.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const u = (i % 46) / 45;
    const v = Math.floor(i / 46) / 22;
    position.setXYZ(i, ...point(u, v));
  }
  cloth.computeVertexNormals();
  const back = cloth.clone().translate(0, 0, -0.034);
  back.index.array.reverse();
  back.computeVertexNormals();
  add('gold', cloth);
  add('gold', back);
  [0, 1].forEach((t) => {
    wire('bronze', Array.from({ length: 32 }, (_, i) => point(i / 31, t)), 0.018, 44, 6);
  });
  wire('bronze', Array.from({ length: 23 }, (_, i) => point(1, i / 22)), 0.019, 23, 6);
  beadAt('bronze', [x + 0.029, 2.491, 0.455], 0.061);
  beadAt('gold', [x + 0.029, 2.491, 0.513], 0.031);
}

function raceCar(work, bits) {
  const { add, wire, plume, beadAt } = work;
  const x = 9.621;
  const y = 0.688;
  const z = 0.616;
  const driver = passenger(4, 'driver').children[0].geometry.clone();
  Object.keys(driver.attributes).forEach((name) => {
    if (name !== 'normal' && name !== 'position') driver.deleteAttribute(name);
  });
  driver.scale(1.176, 1.176, 1.176).rotateY(-1.219).scale(1, 1, 0.717)
    .translate(x, 0.789, 0.297);
  add('marble', driver);
  const helm = new THREE.TorusGeometry(0.12, 0.023, 6, 18).rotateX(PI / 2)
    .scale(1, 1, 0.799).translate(x - 0.025, 2.753, 0.306);
  add('gold', helm);
  add('gold', new THREE.TorusGeometry(0.173, 0.021, 6, 21).rotateX(PI / 2)
    .scale(1, 1, 0.946).translate(x, 1.985, 0.297));
  cloak(work, x);
  bits.forEach(([a, b, c], i) => {
    const depth = i ? 0.547 : 0.251;
    wire(i ? 'bronze' : 'gold', [[a, b, c], [a + 0.741, b - 0.315, c + 0.162],
      [6.18, 1.751 + i * 0.121, i ? 0.838 : 0.383],
      [7.24, 1.761 + i * 0.137, i ? 0.813 : 0.339],
      [8.236, 1.916 + i * 0.129, i ? 0.691 : 0.273],
      [i ? 9.341 : 9.183, 2.283, depth]], 0.022, 38);
  });
  wire('gold', [[5.213, 1.847, 0.711], [5.626, 1.676, 0.753], [7.055, 1.328, 0.699],
    [8.312, 1.013, 0.51], [x, y, z - 0.184]], 0.072, 28, 8);
  beadAt('bronze', [5.217, 1.846, 0.739], 0.125);
  beadAt('gold', [5.217, 1.846, 0.847], 0.072);
  const panel = new THREE.Shape();
  panel.moveTo(-0.799, 0);
  panel.bezierCurveTo(-1.055, 0.25, -1.07, 0.863, -0.804, 1.197);
  panel.bezierCurveTo(-0.221, 0.954, 0.152, 0.542, 0.723, 0.421);
  panel.lineTo(0.735, 0);
  panel.closePath();
  const casting = new THREE.ExtrudeGeometry(panel, {
    bevelSize: 0.021, bevelThickness: 0.027, bevelSegments: 2, depth: 0.345,
  }).translate(x, y, 0.141);
  casting.setIndex(Array.from({ length: casting.attributes.position.count }, (_, i) => i));
  add('paint', casting);
  wire('gold', [[x - 0.803, y + 0.029, 0.525], [x - 0.976, y + 0.628, 0.525],
    [x - 0.804, y + 1.197, 0.525], [x + 0.011, y + 0.731, 0.525],
    [x + 0.723, y + 0.421, 0.525], [x + 0.735, y, 0.525]], 0.046, 32);
  for (let i = 0; i < 5; i += 1) {
    beadAt('gold', [x - 0.689 + i * 0.159, y + 0.99 - i * 0.093, 0.532], 0.041);
  }
  add('bronze', new THREE.BoxGeometry(1.817, 0.133, 0.486).translate(x, y, 0.292));
  [0.657, 0.583, 0.184].forEach((r, i) => {
    add(i ? 'gold' : 'bronze', new THREE.TorusGeometry(r, i ? 0.039 : 0.057, 7, 36)
      .translate(x, y, z));
  });
  for (let i = 0; i < 8; i += 1) {
    const a = PI * i / 4;
    const at = (r) => [x + r * sin(a), y + r * cos(a), z];
    plume('gold', [at(0.137), at(0.249), at(0.487), at(0.632)],
      [0.051, 0.032, 0.042, 0.034], face, 0.99, 5);
    beadAt('gold', [x + 0.657 * sin(a), y + 0.657 * cos(a), z + 0.048], 0.038);
  }
  beadAt('bronze', [x, y, z], 0.175, 0.175, 0.146);
  beadAt('gold', [x, y, z + 0.139], 0.094, 0.094, 0.039);
}

function breakers(work) {
  const { add, plume, beadAt } = work;
  [[12.464, 1.721, 2], [15.715, 1.209, 0], [18.041, 0.83, 1]].forEach(([x, size, pose]) => {
    dolphin({
      add(mat, geo) {
        const form = geo.clone().rotateY(PI).scale(size, size, size * 0.571)
          .translate(x, -0.009, size * 0.133);
        const tone = mat === 'gold' && pose !== 0 ? 'marble' : mat;
        add(typeof tone === 'string' ? tone : 'dark', form);
      },
    }, pose);
  });
  const curl = (x, h) => {
    const at = (i, j) => [x + i * h, j * h, 0.174];
    plume('gold', [at(-0.971, 0.021), at(-0.417, 0.511), at(-0.081, 0.94), at(0.355, 1.077),
      at(0.622, 0.889), at(0.419, 0.621), at(0.279, 0.749)],
    [0.002, 0.125 * h, 0.151 * h, 0.12 * h, 0.107 * h, 0.087 * h, 0.002], face, 0.716, 27);
    beadAt('gold', at(0.267, 0.748), 0.069 * h);
    plume('marble', [at(-0.688, 0.052), at(-0.153, 0.505), at(0.136, 0.631),
      at(0.48, 0.381), at(0.883, 0.145)], [0.001, 0.12 * h, 0.107 * h, 0.112 * h, 0.002],
    face, 0.49, 13);
  };
  [[2.267, 0.667], [3.133, 0.489], [11.018, 0.708], [11.953, 0.48],
    [14.421, 0.402], [17.131, 0.347], [19.31, 0.443], [20.009, 0.327], [20.535, 0.219]]
    .forEach(([x, h]) => curl(x, h));
}

// 遠望時把鄰近的雕刻面頂點併合，留下馬頭、車輪與海豚拱背的輪廓。
function outline(model) {
  const { position } = model.attributes;
  const cells = new Map();
  const ids = new Uint32Array(position.count);
  const vertices = [];
  const faces = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const key = Math.round(x * 12) * 65536 + Math.round(y * 12) * 256 + Math.round(z * 12);
    if (!cells.has(key)) {
      cells.set(key, vertices.length / 3);
      vertices.push(x, y, z);
    }
    ids[i] = cells.get(key);
  }
  const { array } = model.index;
  for (let i = 0; i < array.length; i += 3) {
    const a = ids[array[i]];
    const b = ids[array[i + 1]];
    const c = ids[array[i + 2]];
    if (a !== b && b !== c && c !== a) faces.push(a, b, c);
  }
  const low = new THREE.BufferGeometry();
  low.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  low.setIndex(faces);
  low.computeVertexNormals();
  return low;
}

function moulds() {
  const work = castings({
    add(material, original) {
      sides.forEach((s) => {
        if (!reliefs.has(s)) reliefs.set(s, []);
        const model = s < 0 ? original.clone().scale(-1, 1, 1) : original;
        if (s < 0) model.index.array.reverse();
        // BufferGeometry.clone 共用 userData。兩側簡模須各自保存鏡像後的輪廓。
        model.userData = { distant: outline(model), detailDistance: 310 };
        reliefs.get(s).push([material, model]);
      });
    },
  });
  const bits = [stallion(work, true), stallion(work, false)];
  wing(work);
  raceCar(work, bits);
  breakers(work);
  work.bake(null, 0, 0, 0);
}

export default function seaProcession(b, side) {
  if (!reliefs.size) moulds();
  reliefs.get(side).forEach(([material, model]) => b.add(material, model, 0, 22.145, 49.86));
}
