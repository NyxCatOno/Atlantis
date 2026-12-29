import * as THREE from 'three';
import { characterMaterial, identity } from './identity.js';
import { portrait } from './people.js';
import { costume, garment, sandals } from './chiton.js';
import { Figure, rig, sides } from './peopleMesh.js';
import charioteer from './charioteer.js';
import deckCrew, { seatedLimbs } from './deckCrew.js';

const { sin, cos } = Math;
const bronze = new THREE.Color(0x97662f);
const leather = new THREE.Color(0x582d20);
const brown = new THREE.Color(0x301c14);
const models = new Map();
let faceLibrary;

export function passengerPortraits(forms, material) {
  faceLibrary = { forms, material };
}
export const plainMaterial = new THREE.MeshStandardMaterial({
  side: THREE.DoubleSide, vertexColors: true, roughness: 0.9,
});

function face(g, style) {
  const { hair, skin, female, seed } = style;
  const n = g.detail ? 26 : 9;
  g.rings([[1.426, 0.108, 0.082], [1.531, 0.052, 0.059, 0, 0.007, 0.59],
    [1.597, 0.061, 0.065, 0, 0.019]], n, skin, 1);
  g.rings([[1.517, 0.024, 0.028, 0, 0.064, 0.5], [1.532, 0.042, 0.063, 0, 0.033],
    [1.569, 0.067, 0.086, 0, 0.014], [1.61, 0.076, 0.092, 0, 0.01],
    [1.63, 0.074, 0.092, 0, 0.004, 0.57], [1.649, 0.077, 0.097, 0, 0.004],
    [1.706, 0.064, 0.072], [1.728, 0.03, 0.035]], n, skin, 2);
  g.oval([0, 1.598, 0.1], [0.012, 0.031, 0.013], skin, 2, 6, 4);
  sides.forEach((s) => {
    g.oval([s * 0.031, 1.628, 0.089], [0.013, 0.004, 0.005], brown, 2, 6, 3);
    g.oval([s * 0.075, 1.608, 0.004], [0.009, 0.025, 0.014], skin, 2, 6, 4);
    if (g.detail) {
      g.cord([[s * 0.011, 1.64, 0.101, 0.002], [s * 0.032, 1.643, 0.096, 0.0034],
        [s * 0.049, 1.64, 0.083, 0.001]], hair, 2);
    }
  });
  g.oval([0, 1.557, 0.101], [0.019, 0.0024, 0.002], brown, 2, 6, 3);
  g.oval([0, 1.659, -0.029], [0.087, 0.093, 0.11], hair, 2, n, 7);
  g.oval([0, 1.704, 0.025], [0.077, 0.048, 0.076], hair, 2, n, 5);
  if (female) g.oval([0, 1.622, -0.117], [0.056, 0.065, 0.07], hair, 2);
  if (g.detail) {
    for (let i = 0; i < 21; i += 1) {
      const a = i * Math.PI * 2 / 21;
      const y = 1.644 + 0.046 * cos(a);
      g.oval([0.073 * sin(a), y + 0.009 * cos(13 * a), -0.013 + 0.096 * cos(a)],
        [0.022, 0.031, 0.027], hair, 2);
    }
  }
  if (!female && seed % 3 !== 0) {
    g.rings([[1.493, 0.022, 0.039, 0, 0.059], [1.52, 0.045, 0.063, 0, 0.046],
      [1.547, 0.065, 0.069, 0, 0.037], [1.573, 0.072, 0.069, 0, 0.028]], n, hair, 2);
  }
}

// 較遠的剪影保留相同關節與衣襬長度，省略指尖、腳趾與五官細部。
function limbs(g, style, reins, seated) {
  const { skin } = style;
  const n = g.detail ? 14 : 7;
  sides.forEach((s, i) => {
    const leg = i * 5 + 3;
    const arm = leg + 3;
    const x = s * 0.093;
    const k = 0.195 * s;
    if (!seated) g.rings([[0.471, 0.054, 0.056, x], [0.56, 0.062, 0.063, x],
      [0.743, 0.074, 0.086, x], [0.926, 0.069, 0.079, x]], n, skin, leg);
    const calf = [[0.061, 0.031, 0.033, x], [0.145, 0.033, 0.033, x],
      [0.32, 0.052, 0.065, x, -0.015], [0.39, 0.054, 0.063, x, -0.01],
      [0.53, 0.051, 0.057, x], [0.557, 0.032, 0.041, x], [0.566, 0.002, 0.003, x]];
    if (seated) calf.splice(4, 3, [0.473, 0.045, 0.045, x], [0.509, 0.015, 0.015, x]);
    g.rings(calf, n, skin, leg + 1);
    g.oval([x, 0.048, 0.062], [0.048, 0.036, 0.122], skin, leg + 2, n, 4);
    g.rings([[1.068, 0.003, 0.003, k], [1.083, 0.033, 0.04, k], [1.146, 0.042, 0.05, k],
      [1.275, 0.056, 0.063, k], [1.408, 0.055, 0.06, k]], n, skin, arm);
    g.rings([[0.826, 0.025, 0.029, k], [0.905, 0.026, 0.035, k],
      [1.037, 0.044, 0.045, k], [1.114, 0.041, 0.044, k], [1.136, 0.033, 0.037, k], [1.151, 0.006, 0.006, k]], n, skin, arm + 1);
    g.oval([k, 0.793, 0], [0.03, 0.063, 0.047], skin, arm + 1, n, 5);
    if (reins) {
      for (let digit = 0; digit < 4; digit += 1) {
        const h = -0.029 + 0.018 * digit;
        g.cord([[k + s * 0.015, 0.796, h, 0.011], [k + s * 0.017, 0.759, h, 0.011],
          [k, 0.744, h, 0.0095], [k - s * 0.019, 0.752, h, 0.009]], skin, arm + 1);
      }
      g.oval([k - s * 0.025, 0.784, 0.032], [0.014, 0.033, 0.017], skin, arm + 1);
      g.rings([[0.844, 0.032, 0.038, k], [0.933, 0.033, 0.044, k]], n, leather, arm + 1);
      g.rings([[0.919, 0.034, 0.045, k], [0.93, 0.034, 0.045, k]], n, bronze, arm + 1);
    }
  });
}

// 坐姿時布料橫跨兩膝，後緣收進腰帶，前緣垂在小腿外側。
function lap(g, style) {
  const n = g.detail ? 80 : 22;
  const start = g.positions.length / 3;
  const { seed, female, base, border } = style;
  const drape = female ? 0.238 + 0.05 * sin(seed) : 0.049 + 0.025 * cos(seed);
  const folds = [
    // 高度、半寬、後緣、前緣、下垂量
    [0.432, 0.218, -0.123, 0.571, 1], [0.448, 0.218, -0.139, 0.571, 1],
    [0.452, 0.216, -0.149, 0.567, 0.99], [0.467, 0.215, -0.162, 0.565, 0.99],
    [0.483, 0.216, -0.168, 0.556, 0.71], [0.504, 0.217, -0.171, 0.545, 0.37],
    [0.519, 0.223, -0.171, 0.523, 0.09], [0.54, 0.22, -0.169, 0.516, 0],
    [0.563, 0.214, -0.165, 0.492, 0], [0.585, 0.204, -0.16, 0.463, 0],
    [0.594, 0.201, -0.153, 0.43, 0], [0.606, 0.191, -0.148, 0.336, 0],
    [0.618, 0.18, -0.139, 0.219, 0], [0.622, 0.159, -0.129, 0.132, 0],
    [0.633, 0.131, -0.097, 0.102, 0],
  ];
  const round = (value) => Math.sign(value) * Math.abs(value) ** 0.52;
  folds.forEach(([h, width, back, front, drop], i) => {
    for (let j = 0; j < n; j += 1) {
      const a = 2 * Math.PI * j / n;
      const t = 0.5 + 0.5 * round(cos(a));
      const reach = THREE.MathUtils.smoothstep(t, 0.52, 0.96);
      const fold = 0.73 * sin(15 * a + h * 12 + seed + sin(5 * a))
        + 0.42 * cos(21 * a - 4 * h) + 0.32 * sin(37 * a + drop * 2);
      const x = round(sin(a)) * (width + 0.012 * fold);
      const ridge = 0.021 * Math.cos((Math.abs(x) - 0.107) * 27);
      const z = back + (front - back) * t + cos(a) * 0.014 * fold;
      const y = h - drop * reach * (drape + 0.026 * sin(a * 6 + seed))
        + reach * (ridge + 0.008 * fold);
      const shade = (0.86 + 0.135 * fold) * (0.73 + 0.27 * t);
      g.vertex(x, y, z, i < 2 ? border : base, 0, shade, 2 + (j / n + .5) % 1, h - .432, 1);
    }
    if (i) g.band(start + (i - 1) * n, n);
  });
  g.oval([0, 0.51, 0], [0.184, 0.101, 0.151], base, 0, 24, 10);
  sides.forEach((s) => {
    g.oval([s * 0.091, 0.504, 0.238], [0.085, 0.071, 0.236], base, 0, 18, 8);
  });
  return start;
}

export function distantBody(style, pose = 'street', close = false) {
  const bench = pose === 'bench';
  const seated = pose === 'seated' || bench;
  const g = new Figure((bench || pose === 'deck') ? close : pose !== 'street');
  if (close) portrait(g, style, faceLibrary.forms);
  else face(g, style);
  if (bench && close) seatedLimbs(g, style, faceLibrary.forms);
  else limbs(g, style, pose === 'driver' || pose === 'seated', seated);
  garment(g, style, seated);
  if (!(bench && close)) sides.forEach((s, i) => sandals(g, s, i * 5 + 5));
  const fixed = seated ? lap(g, style) : 0;
  const geo = g.finish();
  geo.userData.fixed = fixed;
  return geo;
}

// 車船乘員固定在當地座標。把關節姿勢一次烘進幾何，所有同造型的乘員共用。
function posed(seed, pose, close) {
  const seated = pose === 'seated';
  const reins = pose === 'driver' || seated;
  const body = distantBody(costume(seed, true), pose, close);
  const mesh = rig(body, plainMaterial);
  const { bones } = mesh.skeleton;
  if (seated) bones[0].position.y = 0.535;
  sides.forEach((s, i) => {
    const leg = i * 5 + 3;
    bones[leg].rotation.x = seated ? -1.48 : 0.086 * s;
    bones[leg].rotation.z = s * (seated ? 0.066 : 0.089);
    bones[leg + 1].rotation.x = seated ? 1.32 : 0.025;
    bones[leg + 2].rotation.x = seated ? 0.16 : -0.086 * s;
    bones[leg + 3].rotation.x = reins ? -0.051 : 0.127;
    bones[leg + 3].rotation.z = s * (reins ? 0.01 : 0.139);
    bones[leg + 4].rotation.x = reins ? -2.03 : -0.25;
  });
  bones[2].rotation.y = sin(seed * 32) * 0.23;
  mesh.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  const attr = body.attributes.position;
  for (let i = 0; i < (body.userData.fixed || attr.count); i += 1) {
    mesh.applyBoneTransform(i, p.fromBufferAttribute(attr, i));
    attr.setXYZ(i, p.x, p.y, p.z);
  }
  body.deleteAttribute('skinIndex');
  body.deleteAttribute('skinWeight');
  body.computeVertexNormals();
  mesh.skeleton.dispose();
  return body;
}

export function passenger(seed = 1, pose = 'standing') {
  const group = new THREE.LOD();
  if (faceLibrary && pose === 'standing') {
    return deckCrew(group, seed, false, faceLibrary, plainMaterial, distantBody);
  }
  const id = Math.abs(Math.floor(seed)) % 18;
  const key = id + pose;
  const looks = identity(seed * 71 + 109, costume(id, true), pose === 'seated');
  if (faceLibrary && pose !== 'street') {
    const full = key + '-portrait';
    if (!models.has(full)) models.set(full, posed(id, pose, true));
    const hi = new THREE.Mesh(models.get(full), characterMaterial(faceLibrary.material, looks));
    hi.receiveShadow = true;
    group.addLevel(hi, 0);
  }
  if (!models.has(key)) models.set(key, posed(id, pose, false));
  const mesh = new THREE.Mesh(models.get(key), characterMaterial(plainMaterial, looks));
  mesh.receiveShadow = true;
  group.addLevel(mesh, group.levels.length ? 17.5 : 0, 0.1);
  if (faceLibrary && pose === 'seated') {
    // 同一個坐姿入口也服務車夫。僅登上船舶時，換成雙手自然放在膝上的乘員。
    function board() {
      group.removeEventListener('added', board);
      if (!group.parent.children.some((part) => part.material?.userData.sailClock)) return;
      group.clear();
      group.levels.length = 0;
      deckCrew(group, seed, true, faceLibrary, plainMaterial, distantBody);
    }
    group.addEventListener('added', board);
  }
  return group;
}

// 街道、競技場的駕者有活動雙臂，神殿石雕與遠景仍使用原有的固定模型。
export function driver(seed, trot) {
  const pose = trot ? 'driver' : 'seated';
  if (!faceLibrary) return { group: passenger(seed, pose) };
  const id = seed % 18;
  const key = id + pose;
  if (!models.has(key)) models.set(key, posed(id, pose, false));
  const looks = identity(seed * 71 + 109, costume(id, true), !trot);
  const low = new THREE.Mesh(models.get(key), characterMaterial(plainMaterial, looks));
  low.receiveShadow = true;
  return charioteer(seed, trot, faceLibrary, lap, new THREE.LOD(), low);
}
