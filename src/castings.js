import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const turn = 2 * Math.PI;
const sides = [-1, 1];
const times = (n, draw) => {
  for (let i = 0; i < n; i += 1) draw(i, turn * i / n);
};

// 銅片的起伏由剖面與圓周角共同決定。首尾共點，長斜光下不會露出接縫。
function chased(rows, count, point) {
  const geom = new THREE.BufferGeometry();
  const pos = [];
  const triangles = [];
  rows.forEach((row, rowIndex) => {
    times(count, (i, t) => {
      pos.push(...point(row, t));
      if (!rowIndex) return;
      const a = (rowIndex - 1) * count + i;
      const b = (rowIndex - 1) * count + (i + 1) % count;
      triangles.push(a, b, a + count, b, b + count, a + count);
    });
  });
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setIndex(triangles);
  geom.computeVertexNormals();
  return geom;
}

function lathe(profile, count = 48) {
  return chased(profile, count, ([r, h], t) => [r * Math.cos(t), r * Math.sin(t), h]);
}

function band(radius, thickness, depth, steps = 64) {
  return new THREE.TorusGeometry(radius, thickness, 6, steps).translate(0, 0, depth);
}

function ribbon(path, radius, steps) {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, steps, radius, 6, false);
}

// 每一種金屬合成一份網格。同一種鑄件在不同門扇、柱頭及祭案重用。
function cast(pieces, distance = 90) {
  return Object.entries(pieces).map(([metal, parts]) => {
    const bodies = parts.map((g) => {
      g.deleteAttribute('uv');
      return g;
    });
    const geometry = mergeGeometries(bodies);
    if (distance) geometry.userData.detailDistance = distance;
    return [metal, geometry];
  });
}

function place(b, mould, x, y, z, r, angle = 0, depth = r) {
  mould.forEach(([metal, geometry]) => {
    b.add(metal, geometry, x, y, z, 0, 0, angle, r, r, depth);
  });
}

// 薄片反面打凸的花釘。每瓣近花心處較高，邊緣漸平。
function flower(count, size, z, samples = 8) {
  const profile = [
    [0.22, 0.01, 0], [0.66, 0.035, 0.034], [0.9, 0.013, 0.095],
    [0.86, 0.072, 0.096], [0.69, 0.119, 0.017], [0.43, 0.137, 0],
    [0.24, 0.185, 0], [0.15, 0.142, 0],
  ];
  const relief = chased(profile, count * samples, ([radius, h, offset], a) => {
    const petal = Math.cos(a * count);
    const r = radius + offset * petal;
    const depth = h * (1 + (0.44 * petal * Math.sin(radius * Math.PI)));
    return [r * Math.cos(a), r * Math.sin(a), depth];
  });
  return relief.scale(size, size, size).translate(0, 0, z);
}

const rosette = cast({
  bronze: [flower(8, 1, 0, 4)],
  gold: [lathe([[0.23, 0.11], [0.25, 0.2], [0.18, 0.3], [0.06, 0.34], [0, 0.342]], 12)],
});

export function rosetteAt(b, x, y, z, radius, angle) {
  place(b, rosette, x, y, z, radius, angle);
}

// 貼門的轉盤、獨立軸套與手環。手環最上方穿過橫向的軸套，握把處加厚。
function knocker() {
  const bronze = [lathe([
    [0, -0.012], [0.958, -0.011], [0.994, 0.008], [1, 0.04], [0.991, 0.058],
    [0.973, 0.065], [0.97, 0.076], [0.956, 0.096], [0.937, 0.097],
    [0.924, 0.078], [0.917, 0.066], [0.879, 0.067], [0.86, 0.084],
    [0.845, 0.123], [0.827, 0.125], [0.816, 0.104], [0.79, 0.093], [0, 0.093],
  ], 80)];
  const gold = [band(0.949, 0.013, 0.093), band(0.802, 0.013, 0.123)];
  const teal = [lathe([[0.84, 0.074], [0.829, 0.109], [0.811, 0.115], [0, 0.115]], 72)];
  // 內圈放射狀的壓花紋和鎏金嵌線，外圈用小花釘固定。
  bronze.push(flower(18, 0.652, 0.107, 6));
  gold.push(band(0.651, 0.011, 0.124));
  gold.push(band(0.669, 0.008, 0.121));
  const head = lathe([[0.045, 0.107], [0.05, 0.138], [0.043, 0.158], [0.019, 0.172], [0, 0.173]], 9);
  const petal = lathe([[0.06, 0.113], [0.064, 0.127], [0.053, 0.137], [0, 0.132]], 8);
  times(18, (i, t) => {
    const x = Math.sin(t) * 0.731;
    const y = Math.cos(t) * 0.731;
    bronze.push(petal.clone().rotateZ(-t).translate(x, y, 0));
    gold.push(head.clone().scale(0.69, 0.69, 1).translate(x, y, 0));
    bronze.push(head.clone().scale(0.54, 0.54, 0.56)
      .translate(Math.sin(t) * 0.89, Math.cos(t) * 0.89, 0));
  });
  gold.push(flower(9, 0.354, 0.181));
  // 中心銷向上偏移，為環底留出落錘的位置。
  bronze.push(lathe([
    [0, 0.124], [0.244, 0.156], [0.245, 0.236], [0.219, 0.254], [0.197, 0.271],
    [0.173, 0.285], [0.168, 0.315], [0.134, 0.341], [0.125, 0.412], [0, 0.422],
  ]).translate(0, 0.178, 0));
  gold.push(band(0.185, 0.018, 0.279, 40).translate(0, 0.178, 0));
  const sleeve = lathe([
    [0.068, -0.147], [0.09, -0.147], [0.104, -0.135], [0.111, -0.122],
    [0.106, -0.095], [0.113, -0.071], [0.113, 0.071], [0.106, 0.095],
    [0.111, 0.122], [0.104, 0.135], [0.09, 0.147], [0.068, 0.147], [0.068, -0.147],
  ], 32);
  bronze.push(sleeve.rotateY(Math.PI / 2).translate(0, 0.178, 0.469));
  sides.forEach((s) => {
    gold.push(band(0.105, 0.011, s * 0.097, 28).rotateY(Math.PI / 2).translate(0, 0.178, 0.469));
  });
  bronze.push(lathe([[0.115, 0.446], [0.125, 0.53], [0.105, 0.557], [0, 0.562]], 28)
    .translate(0, 0.178, 0));
  gold.push(flower(8, 0.17, 0.547).translate(0, 0.178, 0));
  teal.push(head.clone().translate(0, 0.178, 0.47));
  // 梨形拉環靠下漸粗，握位兩邊鏨出三條細溝，中間錯金。
  const outer = [];
  const point = (a) => {
    const t = (1 - Math.cos(a)) / 2;
    const ribs = 0.002 * Math.cos(8 * a) + 0.001 * Math.sin(19 * a);
    const r = 0.389 + 0.058 * t + ribs;
    return [Math.sin(a) * r, 0.178 - 0.872 * t, 0.469 - 0.09 * t];
  };
  times(84, (i, a) => {
    outer.push(new THREE.Vector3(...point(a)));
  });
  const track = new THREE.CatmullRomCurve3(outer, true);
  const grip = new THREE.TubeGeometry(track, 96, 0.06, 14, true);
  const { position, normal } = grip.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const a = (Math.floor(i / 15) / 96) * turn;
    const swell = -0.008 * Math.cos(a) + 0.006 * Math.cos(5 * a) + 0.012 * Math.cos(a) ** 8;
    const delta = swell + 0.003 * Math.sin(i % 15 * turn / 14 * 7 + 2 * a);
    position.setXYZ(i, position.getX(i) + delta * normal.getX(i),
      position.getY(i) + delta * normal.getY(i), position.getZ(i) + delta * normal.getZ(i));
  }
  bronze.push(grip);
  sides.forEach((s) => {
    [0.32, 0.385, 0.68].forEach((t) => {
      const a = 0.5 - s * t / turn;
      const centre = track.getPointAt(a);
      const tangent = track.getTangentAt(a);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
      const ridge = band(0.069, 0.015, 0, 24).applyQuaternion(rotation);
      gold.push(ridge.translate(...centre.toArray()));
    });
  });
  return cast({ bronze, gold, teal });
}

const pull = knocker();
// 兩座主建築隔著長階，各自維持包圍盒，遠離其中一處時可單獨剔除。
const gatePull = pull.map(([metal, geometry]) => [metal, geometry.clone()]);
export function doorPull(b, x, y, z, radius, angle = 0) {
  // 遠處仍保留承托門環的簡單圓銅片。
  b.cyl('bronze', x, y, z + radius * 0.018, radius * 0.963, radius * 0.948,
    radius * 0.052, 24, 0, Math.PI / 2);
  place(b, radius < 0.4 ? gatePull : pull, x, y, z, radius, angle);
}

// 柱礎的鎏金帶、鼓腹和下方的石托使用不同剖面，取消舊式直角交接。
// 下方鐘形帶在每道柱槽中升起，用微小的凹線分隔相鄰的蓮瓣。
function collar() {
  const stone = lathe([
    [1.822, 0.472], [1.84, 0.506], [1.822, 0.557], [1.748, 0.585],
    [1.703, 0.627], [1.614, 0.774], [1.613, 0.817], [1.628, 0.853],
    [1.595, 0.912], [1.508, 0.946],
  ], 64);
  const bronze = lathe([
    [1.571, 0.982], [1.601, 1.012], [1.599, 1.04], [1.561, 1.068],
    [1.548, 1.122], [1.557, 1.172], [1.533, 1.209], [1.502, 1.228],
  ], 64);
  const gold = lathe([
    [1.455, 1.21], [1.52, 1.22], [1.537, 1.245], [1.535, 1.266],
    [1.511, 1.287], [1.477, 1.315], [1.467, 1.361], [1.463, 1.394], [1.36, 1.408],
  ], 64);
  const profile = [
    [1.414, 1.374, 0.012], [1.45, 1.403, 0.011],
    [1.451, 1.45, 0.039], [1.426, 1.494, 0.119],
    [1.399, 1.526, 0.17], [1.348, 1.521, 0.168],
  ];
  const petals = chased(profile, 144, ([r, h, rise], t) => {
    const crest = 0.5 - 0.5 * Math.cos(t * 24);
    const radius = r + 0.018 * (Math.cos(t * 24) - 0.7 * Math.cos(t * 48));
    return [radius * Math.cos(t), radius * Math.sin(t), h + rise * crest];
  });
  const mould = cast({ marble: [stone], bronze: [bronze, petals], gold: [gold] }, 0);
  mould.forEach(([, geometry]) => geometry.rotateX(-Math.PI / 2));
  return mould;
}

const base = collar();
const rivet = lathe([
  [0.094, -0.025], [0.091, 0.027], [0.073, 0.027],
  [0.052, 0.055], [0, 0.068],
], 14);
rivet.userData.detailDistance = 90;

export function flutedBase(b, x, z) {
  place(b, base, x, 0, z, 1);
  times(24, (i, t) => {
    b.add('gold', rivet, x + Math.sin(t) * 1.555, 1.108, z + Math.cos(t) * 1.555, t);
  });
}

// 兩道浪紋相向捲入，收頭各以一枚金釘固定。
function scroll() {
  const path = [];
  times(27, (i) => {
    const t = Math.PI * (0.43 + (i / 26) * 1.89);
    const r = 0.021 + 0.147 * i / 26;
    path.push([Math.cos(t) * r, Math.sin(t) * r, 0.009]);
  });
  path.push([0.185, 0.088, 0.01], [0.265, 0.003, 0.01], [0.391, -0.054, 0.01]);
  const curl = ribbon(path, 0.019, 25).translate(-0.256, 0.018, 0);
  const lower = curl.clone().rotateZ(Math.PI).translate(0, -0.02, 0);
  const cap = lathe([[0.048, 0], [0.044, 0.023], [0.024, 0.037], [0, 0.039]], 12);
  return cast({
    bronze: [curl, lower],
    gold: [cap.clone().translate(-0.256, 0.027, 0), cap.translate(0.256, -0.047, 0)],
  });
}
const ornament = scroll();
export function chasedPanel(b, x, y, z, size, yaw, count) {
  b.group(x, y, z, yaw, () => {
    const width = size * count;
    b.detailBox('bronze', 0, 0, 0, width + 0.043, size * 0.58, 0.048, 0, 0, 0, 0.01);
    b.detailBox('teal', 0, 0, 0.015, width, size * 0.497, 0.036, 0, 0, 0, 0.01);
    sides.forEach((s) => {
      b.detailBox('gold', 0, s * size * 0.241, 0.032, width, size * 0.022, 0.025, 0, 0, 0, 0.006);
    });
    times(count, (i) => {
      const pivot = (i - (count - 1) * 0.5) * size;
      place(b, ornament, pivot, 0, 0.032, size);
    });
  });
}

// 器腹的深色化妝土上以兩道白色波紋留出菱格。沿著器腹曲率成形，
// 俯看與側看都貼底，避免平面花紋和陶胎穿插。
function paintedWaist() {
  const ringAt = (r, y, width, sway = 0, phase = 0) => {
    const rows = [[r - 0.009, -width], [r, -width], [r + 0.003, width], [r - 0.009, width]];
    return chased(rows, sway ? 128 : 48, ([rad, dy], t) => {
      const height = y + dy + sway * Math.cos(10 * t + phase) + 0.002 * Math.sin(3 * t);
      const radius = rad + (height - y) * 0.057;
      return [radius * Math.cos(t), radius * Math.sin(t), height];
    });
  };
  const mould = cast({
    dark: [
      ringAt(0.406, 0.641, 0.078),
      ringAt(0.385, 0.52, 0.009),
      ringAt(0.406, 0.748, 0.01),
      ringAt(0.39, 0.793, 0.017),
      ringAt(0.166, 1.012, 0.008),
    ],
    limestone: [
      ringAt(0.412, 0.646, 0.006, 0.044),
      ringAt(0.413, 0.646, 0.005, 0.044, Math.PI),
      ringAt(0.413, 0.581, 0.004),
      ringAt(0.416, 0.701, 0.004),
    ],
  });
  mould.forEach(([, geometry]) => geometry.rotateX(-Math.PI / 2));
  return mould;
}

const paint = paintedWaist();
export function vasePattern(b, width, height) {
  paint.forEach(([mat, geometry]) => b.add(mat, geometry, 0, 0, 0, 0, 0, 0, width, height, width));
}
