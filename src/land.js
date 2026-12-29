import * as THREE from 'three';
import seafront from './seafront.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import outerCity, { cityRadius } from './outerCity.js';
import countryside from './countryside.js';
import { streetHeight, highlands } from './hinterland.js';
import { seeded } from './builder.js';
import { mooring, quayFinish } from './quayWall.js';
import { harbourWorks } from './seaDefences.js';
import canalBanks from './canalBanks.js';

const tau = Math.PI * 2;
const canalHalf = 25;

// A scene stade is 100 units. All six shorelines share the same +Z approach.
export const shores = [250, 350, 550, 750, 1050, 1350];
export function altitude(x, z, palaceHeight) {
  const r = Math.hypot(x, z);
  if (r <= 250) return palaceHeight(x, z);
  if (z > 0 && Math.abs(x) < 8.4 && z < 1370) return 12;
  if (r >= 1350) return z > 0 && Math.abs(x) < 25 ? 0 : 12;
  return (r >= 350 && r <= 550) || (r >= 750 && r <= 1050) ? 12 : 0;
}

function ground(b, start, end, material, elevation, cut = 0) {
  const segments = 768;
  const vertices = [];
  const ix = [];
  [start || .001, end].forEach((r) => {
    const a = Math.asin(cut / r);
    for (let i = 0; i <= segments; i += 1) {
      const t = a + (i / segments) * (tau - 2 * a);
      vertices.push(r * Math.sin(t), elevation, r * Math.cos(t));
    }
  });
  for (let i = 0; i < segments; i += 1) {
    const j = segments + 1 + i;
    ix.push(i, j, j + 1, i, j + 1, i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(ix);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, b.mats[material]);
  mesh.receiveShadow = true;
  mesh.name = 'island';
  b.scene.add(mesh);
}

function rampart(b, r, outside, metal) {
  const sign = outside ? 1 : -1;
  const opening = r === 1350 ? 25 : 16;
  const a = Math.asin(opening / r);
  const n = Math.round(r * 1.3);
  const units = Math.round((r * (tau - 2 * a)) / 6);
  const facing = quayFinish(b.mats[metal], units);
  const pier = quayFinish(b.mats[metal]);
  const strip = (bottom, top, delta, material) => {
    const radius = r + sign * delta;
    const geo = new THREE.CylinderGeometry(radius, radius, top - bottom, n, 1, true, a, tau - 2 * a);
    if (!outside) {
      const idx = geo.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
      }
      geo.computeVertexNormals();
    }
    b.add(material, geo, 0, (top + bottom) / 2, 0);
  };
  strip(-3, 12, -.05, quayFinish(b.mats.foundation, units));
  strip(1.4, 1.89, .09, 'dark');
  strip(2.05, 10.48, .01, facing);
  strip(9.09, 9.36, .07, 'dark');
  strip(9.37, 9.52, .09, 'gold');
  strip(10.5, 11.28, .06, 'ashlar');
  strip(11.28, 11.47, .15, metal);
  const step = (tau - 2 * a) / units;
  for (let i = 0; i < units; i += 1) {
    const t = a + ((i + .5) * step);
    const x = Math.sin(t);
    const z = Math.cos(t);
    const p = (mat, y, delta, w, h, d) => {
      const dist = r + sign * delta;
      b.box(mat, x * dist, y, z * dist, w, h, d, t);
    };
    p('limestone', 11.77, -.46, (step * r) + .05, .48, 1.48);
    if (i % 4 === 0) {
      p('dark', 5.62, .21, 2, 11.22, 1.43);
      p(pier, 6.66, .72, 1.67, 9.5, .86);
      const front = r + sign * 1.15;
      b.add('bronze', mooring, x * front, 2.9, z * front, outside ? t : t + Math.PI);
      p('limestone', 11.66, .47, 2.02, .66, 1.91);
      p(metal, 2, .59, 2.13, .36, 1.76);
      p('gold', 10.73, .84, 1.78, .21, .99);
      p('dark', 12.5, -.49, .85, .99, .87);
      p('limestone', 13.06, -.49, 1.07, .21, 1.07);
    } else if (r < 1350) {
      p(metal, 5.51, .035, .12, 7.18, .19);
    }
  }
}

// 海口的一對端塔是復原想像。牆身接到外城最靠近缺口的兩段弧牆，
// 石臺向下伸過水線，兩塔之間保留整條半斯塔迪亞的航道。
function seaGate(b, side, works) {
  const foot = (x, y, z, w, h, d, finish) => {
    b.box(finish, side * x, y, cityRadius + z, w, h, d);
  };
  for (let j = 0; j < 8; j += 1) {
    const x = 45.3 + j * 40;
    const a = Math.asin(x / cityRadius);
    const z = Math.cos(a) * cityRadius;
    b.add(works.rock, works.foot, side * x, .3, z, side * a, 0, 0, 40.3, 22.9, 18);
    b.box('limestone', side * x, 11.47, z, 40.3, 1.12, 18.45, side * a);
    b.box('dark', side * x, 2.04, z + 9, 40.3, .63, .59, side * a);
  }
  b.add(works.rock, works.curtain, side * 70, 21, cityRadius - .42, 0, 0, 0, 46, 19, 12);
  b.add(works.rock, works.wing, side * 70, 0, cityRadius - .42);
  foot(70, 29.73, -.42, 46, 1.58, 12.9, 'limestone');
  foot(70, 27.99, -.42, 46, .39, 12.5, 'red');
  for (const x of [51, 64, 77, 90]) {
    foot(x, 15, 5.76, 1.65, 26, 1.74, 'foundation');
  }
  b.group(side * 38.6, 0, cityRadius - .3, 0, () => {
    b.add(works.rock, works.foot, 0, .9, 0, 0, 0, 0, 27, 22, 28);
    b.box('dark', 0, 2.45, 0, 27.15, .87, 28.55);
    b.box('limestone', 0, 11.88, 0, 27.14, .93, 28.5);
    b.box('ashlar', 0, 24, 0, 23, 23.81, 23);
    b.box('red', 0, 16.23, 0, 23.53, 1.12, 23.53);
    b.box('limestone', 0, 34.8, 0, 24.19, 2.13, 24.19);
    b.box('bronze', 0, 35.84, 0, 24.63, .38, 24.63);
    b.box('dark', 0, 39.94, 0, 14, 7.9, 14);
    b.box('wood', 0, 44, 0, 24.53, .67, 24.53);
    b.add(works.rock, works.gate);
    b.box('bronze', 0, 44.19, 0, 25.26, .15, 25.26);
    for (let j = 0; j < 4; j += 1) {
      b.group(0, 0, 0, j * Math.PI / 2, () => {
        b.box('red', 11.22, 25.35, 11.22, 1.58, 16.69, 1.58);
        for (const u of [-6, 0, 6]) {
          b.box('shadow', u, 27.7, 11.54, 1.07, 3.53, .15);
          b.box('limestone', u, 25.92, 11.92, 2.23, .53, .87);
        }
        for (let i = -2; i < 2; i += 1) {
          b.cyl('paint', i * 5.1, 39.74, 10.2, .54, .68, 7.78, 9);
          b.box('marble', i * 5.1, 43.28, 10.2, 1.67, .76, 1.67);
        }
      });
    }
  });
}

export function buildLand(b) {
  ground(b, 0, 250, 'paving', 12);
  ground(b, 350, 550, 'flagstone', 12);
  ground(b, 750, 1050, 'flagstone', 12);
  ground(b, 1350, 1760, 'flagstone', 12, canalHalf);
  seafront(b);
  const metals = ['copper', 'tin', 'tin', 'bronze', 'bronze', 'ashlar'];
  shores.forEach((r, i) => rampart(b, r, i % 2 === 0, metals[i]));
  const works = harbourWorks(b.mats);
  [-1, 1].forEach((s) => {
    const length = cityRadius - 1350;
    const mid = cityRadius - length / 2;
    // 各岸保持一整塊，避免與街屋短牆同批時，兩端因中心點距離太遠而消失。
    b.add(works.rock, works.bank, s * (canalHalf + 1.5), 5.7, mid, 0, 0, 0, 3, 12.5, length);
    b.add('limestone', works.cap, s * (canalHalf + 1.5), 11.63, mid, 0, 0, 0, 3.1, .74, length);
    // 外城地面比石岸低九公分，補上連到岸邊花台的石路。
    b.add('flagstone', works.cap, s * 29.95, 11.86, 4047.5, 0, 0, 0, 3.82, .28, 4575);
    seaGate(b, s, works);
  });
  canalBanks(b, works);
}

function terrainGrid(rnd) {
  const noise = new ImprovedNoise();
  const height = (x, z) => {
    const radius = Math.hypot(x, z);
    return radius < cityRadius ? streetHeight(x, z, radius) : highlands(x, z, radius);
  };
  const geo = new THREE.RingGeometry(1755, 14300, 976, 192);
  geo.rotateX(-Math.PI / 2);
  const { thetaSegments } = geo.parameters;
  const slope = Math.sin(3 * tau / thetaSegments);
  const pos = geo.attributes.position;
  const cs = [];
  const tint = new THREE.Color();
  const loam = new THREE.Color(0x887c5d);
  const rock = new THREE.Color(0x9b8e7d);
  const peaks = new THREE.Color(0xc9b9a0);
  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i);
    let z = pos.getZ(i);
    const column = i % (thetaSegments + 1) - thetaSegments * .75;
    if (Math.abs(column) < 3) {
      // 用未變形的第三列當錨點。內港的弧線較短，等比例內插可避免岸緣翻摺。
      const r = Math.hypot(x, z);
      const t = column < 0 ? (-column - 1) / 2 : column / 3;
      x = (column < 0 ? -1 : 1) * THREE.MathUtils.lerp(canalHalf, r * slope, t);
      z = Math.sqrt(r * r - x * x);
    }
    const y = height(x, z);
    pos.setXYZ(i, x, y, z);
    tint.setHex(0x77824a).lerp(loam, THREE.MathUtils.smoothstep(y, 50, 310))
      .lerp(rock, THREE.MathUtils.smoothstep(y, 250, 710))
      .lerp(peaks, THREE.MathUtils.smoothstep(y, 890, 1250));
    tint.multiplyScalar(Math.max(.32, .8 + (.26 * noise.noise(x / 110, z / 120, 31)) + rnd() * .23));
    cs.push(...tint.toArray());
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  const idx = geo.index.array;
  const visible = [];
  for (let i = 0; i < idx.length; i += 3) {
    const tri = [idx[i], idx[i + 1], idx[i + 2]];
    const canal = pos.getZ(idx[i]) > 0 && tri.some((v) => pos.getX(v) > 0)
      && tri.some((v) => pos.getX(v) < 0);
    if (!canal) visible.push(...tri);
  }
  geo.setIndex(visible);
  geo.computeVertexNormals();
  return geo;
}

// 保存實際網格而非另一份近似高度圖，讓航道、碰撞和水下的查詢一致。
function restoreGrid(grid) {
  const geo = new THREE.BufferGeometry();
  geo.parameters = grid.parameters;
  for (const [name, { array, itemSize }] of Object.entries(grid.attributes)) {
    // 長期使用的幾何獨立複製，避免其他已上傳的貼圖被整塊快取引用。
    geo.setAttribute(name, new THREE.BufferAttribute(array.slice(), itemSize));
  }
  geo.setIndex(new THREE.BufferAttribute(grid.index.slice(), 1));
  return geo;
}

export function buildLandscape(b, cache) {
  const grid = cache?.saved?.grid;
  const rnd = seeded(grid?.seed ?? 601);
  const geo = grid ? restoreGrid(grid) : terrainGrid(rnd);
  const updateCity = outerCity(b.scene, b.mats, geo, cache);
  if (cache?.draft) {
    const attributes = {};
    for (const [name, { array, itemSize }] of Object.entries(geo.attributes)) {
      attributes[name] = { array, itemSize };
    }
    cache.draft.grid = {
      parameters: geo.parameters, attributes, index: geo.index.array, seed: rnd.state(),
    };
  }
  const terrain = new THREE.Mesh(geo, countryside(b, rnd, updateCity.streets, updateCity.woodland));
  terrain.name = 'coastal plain';
  b.scene.add(terrain);
  terrain.receiveShadow = true;
  b.scene.userData.updateCity = updateCity;
}
