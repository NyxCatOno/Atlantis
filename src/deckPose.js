import * as THREE from 'three';
import { sides } from './peopleMesh.js';
import { isDeck } from './marineFinish.js';

const { min, max, sin, cos, acos, atan2, hypot, PI } = Math;
const { clamp } = THREE.MathUtils;
const boards = new WeakMap();

// 由實際木板的頂面取樣，一個船型只讀一次。排除貨架兩端窄木條和帆桁。
function planks(hull) {
  if (!boards.has(hull)) {
    const { position, normal, boatFinish } = hull.attributes;
    const rows = new Map();
    for (let i = 0; i < position.count; i += 1) {
      if (!isDeck(boatFinish.getX(i)) || normal.getY(i) < .99) continue;
      const y = position.getY(i);
      if (y < .7 || y > 1.26) continue;
      const z = position.getZ(i);
      const key = y * Math.sign(z);
      if (!rows.has(key)) rows.set(key, { y, min: Infinity, max: -Infinity });
      const r = rows.get(key);
      r.min = min(r.min, z);
      r.max = max(r.max, z);
    }
    boards.set(hull, [...rows.values()].filter((r) => r.max - r.min > .3));
  }
  return boards.get(hull);
}

function boardAt(rows, z, bench = false) {
  let best;
  let gap = Infinity;
  for (const row of rows) {
    if ((row.y > 1.1) !== bench) continue;
    // 在同一塊踏板內為後跟、腳尖和腳掌外旋各留餘裕。
    const distance = max(row.min + .088 - z, z + .223 - row.max, 0);
    if (distance < gap) {
      best = row;
      gap = distance;
    }
  }
  return best;
}

// 先解兩段腿長，再將腳掌轉回甲板水平。船跟乘員共用船體座標，
// 所以靠船時只要求一次，搖晃時不須逐幀對船身做射線檢測。
export function stance(group, hull, seated, bones, seed) {
  const rows = planks(hull);
  const { z } = group.position;
  const yaw = group.rotation.y;
  const level = boardAt(rows, z, seated).y - (seated ? .414 : 0);
  let hip = seated ? .535 : .919;
  const targets = sides.map((s, i) => {
    const id = 3 + i * 5;
    const x = s * (seated ? .123 : .14 + .013 * sin(seed));
    const stride = (seated ? .454 : -.006) + s * (.079 + .026 * cos(seed));
    const center = z - sin(yaw) * x;
    const target = center + cos(yaw) * stride;
    const row = boardAt(rows, target);
    const dz = (clamp(target, row.min + .088, row.max - .223) - center) / cos(yaw);
    const ankle = row.y + .09 - level;
    const dx = x - bones[id].position.x;
    const a = -bones[id + 1].position.y;
    const b = -bones[id + 2].position.y;
    const reach = Math.sqrt((a + b - .002) ** 2 - dx ** 2 - dz ** 2);
    hip = min(hip, ankle + reach);
    return { id, s, dx, dz, ankle, a, b };
  });
  const legs = targets.map(({ id, s, dx, dz, ankle, a, b }) => {
    const dy = hip - ankle;
    const d = hypot(dx, dy, dz);
    const alpha = acos((d * d + a * a - b * b) / (2 * d * a));
    const beta = PI - acos((a * a + b * b - d * d) / (2 * a * b));
    const thigh = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      -atan2(dz, hypot(dx, dy)) - alpha, 0, atan2(dx, dy), 'ZXY',
    ));
    const shin = new THREE.Quaternion().setFromEuler(new THREE.Euler(beta, 0, 0));
    const foot = thigh.clone().multiply(shin).invert().multiply(
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s * .101, 0)),
    );
    return { id, thigh, shin, foot };
  });
  return {
    height: level - group.position.y,
    apply() {
      bones[0].position.set(0, hip, 0);
      bones[0].rotation.set(0, 0, 0);
      for (const { id, thigh, shin, foot } of legs) {
        bones[id].quaternion.copy(thigh);
        bones[id + 1].quaternion.copy(shin);
        bones[id + 2].quaternion.copy(foot);
      }
    },
  };
}

// 腰以下隨船體起伏，坐姿的手也隨膝蓋移動。手腕只在呼吸時有微幅轉動。
export function rest(bones, seed, breath = 0) {
  bones[1].rotation.set(.113 + .0005 * breath, -.0003 * breath, .0002 * breath);
  sides.forEach((s, i) => {
    const arm = 6 + i * 5;
    const sway = sin(seed + i * 3.18);
    bones[arm].rotation.set(-.261 + .035 * sway, -.061 * s, s * .052);
    bones[arm + 1].rotation.set(-1.189 - .04 * sway, -.169 * s, -.059 * s, 'YXZ');
  });
}

// 膝面每道衣褶的高度，由成衣頂面的三角形內插，避免把雙膝當成同一片平板。
function clothSurface(geometry) {
  const { position: p } = geometry.attributes;
  const indices = geometry.index.array;
  const triangles = [];
  for (let j = indices.length - 3; j >= 0; j -= 3) {
    const a = indices[j];
    if (a < geometry.userData.fixed) break;
    const b = indices[j + 1];
    const c = indices[j + 2];
    const x = p.getX(a);
    const z = p.getZ(a);
    const x1 = p.getX(b) - x;
    const z1 = p.getZ(b) - z;
    const x2 = p.getX(c) - x;
    const z2 = p.getZ(c) - z;
    const det = x1 * z2 - x2 * z1;
    const end = z + max(0, z1, z2);
    if (end < .24 || det > -.0000001 || p.getY(a) < .88) continue;
    const y = p.getY(a);
    const triangle = {
      x, y: y - .4, z, x1, z1, x2, z2, y1: p.getY(b) - y, y2: p.getY(c) - y, det,
    };
    const start = z + min(0, z1, z2);
    for (let i = Math.floor(start * 48); i <= Math.floor(end * 48); i += 1) {
      if (!triangles[i]) triangles[i] = [];
      triangles[i].push(triangle);
    }
  }
  return (x, z) => {
    let height = .46;
    const band = triangles[Math.floor(z * 48)];
    if (!band) return height;
    for (const t of band) {
      const a = ((x - t.x) * t.z2 - (z - t.z) * t.x2) / t.det;
      const b = ((z - t.z) * t.x1 - (x - t.x) * t.z1) / t.det;
      if (a >= 0 && b >= 0 && a + b <= 1) height = max(height, t.y + a * t.y1 + b * t.y2);
    }
    return height;
  };
}

// 在共用的坐姿模型上只做一次。由掌心和指腹的最低點調整手勢，
// 附近的手背、指甲保留原厚度，手腕向手肘逐漸淡出。
export function settleHands(person, seed) {
  const { geometry, skeleton } = person;
  if (geometry.userData.rest) return;
  const { bones, boneInverses } = skeleton;
  bones[0].position.y = .535;
  rest(bones, seed);
  person.updateMatrixWorld(true);
  const cloth = clothSurface(geometry);
  const { position: p, color, skinIndex, surface } = geometry.attributes;
  const shade = (j, k) => color.setXYZ(j, color.getX(j) * k, color.getY(j) * k, color.getZ(j) * k);
  const point = new THREE.Vector3();
  for (const forearm of [7, 12]) {
    const matrix = bones[forearm].matrixWorld.clone().multiply(boneInverses[forearm]);
    const undo = matrix.clone().invert();
    const hand = [];
    const low = new Map();
    for (let j = 0; j < geometry.userData.fixed; j += 1) {
      if (surface.getX(j) !== 4 || skinIndex.getY(j) !== forearm || p.getY(j) >= .947) continue;
      const { x, y, z } = point.fromBufferAttribute(p, j).applyMatrix4(matrix);
      const gap = y - max(cloth(x, z), cloth(x - .0006, z + .0003), cloth(x + .0006, z - .0003));
      const sample = { j, x, y, z, gap };
      hand.push(sample);
      const key = Math.round(x * 132) * 100 + Math.round(z * 132);
      if (!low.has(key) || low.get(key).gap > gap) low.set(key, sample);
    }
    const pads = [...low.values()];
    for (const { j, x, y, z, gap } of hand) {
      let delta = min(gap, .054);
      for (const pad of pads) {
        const r = (pad.x - x) ** 2 + (pad.z - z) ** 2;
        delta = min(delta, pad.gap + 21 * r);
      }
      const press = (delta - .0023) * THREE.MathUtils.smoothstep(z, .242, .339);
      point.set(x, y - press, z).applyMatrix4(undo);
      p.setXYZ(j, point.x, point.y, point.z);
      shade(j, .62 + .38 * THREE.MathUtils.smoothstep(gap - press, .001, .028));
    }
    for (let j = geometry.userData.fixed; j < p.count; j += 1) {
      const x = p.getX(j);
      const z = p.getZ(j);
      if (p.getY(j) < .87 || z < .24 || x * (forearm === 7 ? -1 : 1) < 0) continue;
      let r = .01;
      for (const pad of pads) r = min(r, (pad.x - x) ** 2 + (pad.z - z) ** 2);
      shade(j, .38 + .62 * THREE.MathUtils.smoothstep(r, 0, .0056));
    }
  }
  geometry.computeVertexNormals();
  geometry.userData.rest = true;
}
