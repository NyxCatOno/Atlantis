import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { breakwater, landings } from './breakwater.js';
import { seeded } from './builder.js';
import { finish } from './marineFinish.js';
import { fairlead } from './moorings.js';

const { PI, cos, sin, abs, sign } = Math;
const vertical = new THREE.Vector3(0, 1, 0);
const facets = 6;
const stride = facets + 1;

// 只選部分卸貨臺，靠泊方向、選用的繫柱和前後留量分別安排。
// 欄位依次為岸臺中點、船型、距中線距離、艏向、第一支繫柱、縱向餘量。
const berths = [
  [1548, 3, 17.94, PI + .11, 2, .66],
  [1628, 2, 17.54, PI - .12, 4, -.94],
  [2173, 3, 18.1, .076, 2, -.55],
  [2481, 2, 16.99, .097, 2, .87],
  [2957, 2, 17.29, PI + .14, 4, .19],
  [3206, 3, 17.32, -.167, 2, 1.27],
  [4148, 3, 17.881, PI + .039, 4, .34],
  [4767, 2, 17.945, .181, 2, -.21],
  [5627, 2, 17.811, PI - .077, 2, .27],
  [5974, 3, 17.81, -.031, 4, -.46],
  [6141, 2, 17.06, PI + .081, 2, -.8],
];

function moor(x, yaw, type, posts, trim, square = false) {
  const z = (posts[0].z + posts[1].z) / 2 + trim;
  const ordered = (posts[1].z - posts[0].z) * cos(yaw) < 0 ? [...posts].reverse() : posts;
  return { x, z, yaw, type, speed: 0, anchor: { posts: ordered, square } };
}

function pier(side, type, offset, yaw, start, trim) {
  const x = side * (breakwater.centerX - 4.8);
  const posts = [start, start + 15].map((z) => new THREE.Vector3(x, 3.04, z));
  return moor(x - side * offset, yaw, type, posts, trim, true);
}

function dockAssignments(random) {
  const available = landings.filter(({ z }) => z >= 1520 && z <= 6225);
  const picked = [];
  const assignments = [];
  while (picked.length < berths.length) {
    const [site] = available.splice(Math.floor(random() * available.length), 1);
    const { side, edge, z } = site;
    // Each vessel needs a clear 100 m steering transition to either side.
    if (picked.some((p) => p.side === side && abs(z - p.z) < 220)) continue;
    picked.push(site);
    const fishing = random() < .47;
    const direction = random() < .5 ? 1 : -1;
    // Allow the longer steering oars to swing away from the stones.
    const angle = side * direction * (random() * (fishing ? .255 : .215) - .035);
    const yaw = (direction > 0 ? 0 : PI) + angle;
    const inner = fishing ? 16.54 : 17.38;
    const outer = edge - (fishing ? 2.44 : 2.56);
    const x = inner + random() * (outer - inner);
    const first = z < 6210 && random() < .5 ? 2 : 4;
    assignments.push([z, fishing ? 2 : 3, x, yaw, first, random() * 2.36 - 1.18]);
  }
  return assignments;
}

function pierAssignments(random) {
  const crowded = random() < .5 ? -1 : 1;
  const start = Math.floor(random() * 7);
  const end = start + 5 + Math.floor(random() * (7 - start));
  function occupy(side, index) {
    const fishing = random() < .53;
    const offset = (fishing ? 4.87 : 5.73) + random() * 1.38;
    const yaw = (random() < .5 ? PI : 0) + (random() - .5) * .422;
    return pier(side, fishing ? 2 : 3, offset, yaw, 6369 + 5 * index, random() * 2.34 - 1.17);
  }
  return [
    occupy(crowded, start), occupy(-crowded, Math.floor(random() * 12)), occupy(crowded, end),
  ];
}

export function anchorages(seed = 6317) {
  const random = seeded(Math.imul(seed ^ 0x5147ab1b, 0x9e3779b1));
  const assignments = seed === 6317 ? berths : dockAssignments(random);
  const fleet = assignments.map(([site, type, x, yaw, first, trim]) => {
    const { side, edge, z, length } = landings.find((p) => p.z === site);
    const interval = (length - 2.3) / 8;
    // 避開已有盤繩的 1、5、6 號柱及兩個火盆。2、4、7 是空出的實際木柱。
    const posts = [first, first === 2 ? 4 : 7].map((i) => (
      new THREE.Vector3(side * (edge + .208), 2.205, z + side * (i - 4) * interval)
    ));
    return moor(x * side, yaw, type, posts, trim);
  });
  if (seed !== 6317) return fleet.concat(pierAssignments(random));
  fleet.push(
    pier(-1, 3, 6.14, PI + .191, 6369, .74),
    pier(1, 2, 5.122, -.198, 6384, -1.04),
    pier(-1, 2, 5.764, -.082, 6419, 1.05),
  );
  return fleet;
}

// 緊密的繞圈和較疏的懸索分段取樣。保留原節點以便逐圈固定岸側或船側。
class MooringCurve extends THREE.CatmullRomCurve3 {
  getPointAt(u, target) { return this.getPoint(u, target); }

  getTangentAt(u, target) { return this.getTangent(u, target); }
}

function line(deck, bollard, square, yaw, side) {
  const points = [];
  const weights = [];
  const turn = -sign(side * (bollard.z - deck.z)) || 1;
  const bearing = Math.atan2(bollard.z - deck.z, bollard.x - deck.x) - turn * PI / 2;
  const coils = 40;
  const spans = 18;
  function wrap(origin, shore, t) {
    const a = bearing + turn * 4 * PI * t;
    const dx = cos(a);
    const dz = sin(a);
    let r = shore ? .206 : .076;
    // 防波堤是方木柱，先在世界座標包住四面，再轉回船的局部座標。
    if (shore && square) {
      const world = a - yaw;
      r = .222 / Math.max(abs(cos(world)), abs(sin(world))) + .037;
    }
    return new THREE.Vector3(dx * r, t * .113, dz * r).add(origin);
  }
  for (let i = -coils; i <= 0; i += 1) {
    points.push(wrap(deck, false, i / coils));
    weights.push(0);
  }
  const a = points.at(-1);
  const b = wrap(bollard, true, 0);
  const sag = Math.min(.46, .083 * a.distanceTo(b));
  // 防波堤的繫柱後退近一公尺。鬆索會搭在臨水的石脣上，在接觸處分成
  // 兩段，外段隨船搖動，短尾連同貼柱的繞線固定在岸上。
  const across = (p) => p.x * cos(yaw) + p.z * sin(yaw);
  const edge = across(bollard) - sign(across(bollard)) * (square ? 1.18 : .35);
  const contact = (edge - across(a)) / (across(b) - across(a));
  const height = square ? 2.718 : 1.897;
  const lip = a.clone().lerp(b, contact);
  const drape = contact > 0 && contact < 1
    && lip.y - 4 * sag * contact * (1 - contact) < height + .093;
  lip.y = height;
  const target = drape ? lip : b;
  for (let i = 1; i < spans; i += 1) {
    const t = i / spans;
    const p = a.clone().lerp(target, t);
    p.y -= 4 * sag * (drape ? contact : 1) * t * (1 - t);
    points.push(p);
    weights.push(t);
  }
  if (drape) {
    points.push(lip, lip.clone().lerp(b, .5));
    weights.push(1, 1);
  }
  for (let i = 0; i <= coils; i += 1) {
    points.push(wrap(bollard, true, i / coils));
    weights.push(1);
  }
  const tube = new THREE.TubeGeometry(new MooringCurve(points), points.length - 1, .024, facets);
  const { position, uv } = tube.attributes;
  const tint = new THREE.Color(turn > 0 ? 0xc6a572 : 0xb59066);
  const rgb = new Float32Array(position.count * 3);
  const strand = new Uint8Array(position.count).fill(finish.rope);
  let distance = 0;
  for (let j = 0; j < points.length; j += 1) {
    if (j) distance += points[j].distanceTo(points[j - 1]);
    for (let k = 0; k < stride; k += 1) {
      const i = stride * j + k;
      tint.toArray(rgb, i * 3);
      uv.setX(i, distance * .52);
    }
  }
  tube.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  tube.setAttribute('boatFinish', new THREE.BufferAttribute(strand, 1));
  tube.setAttribute('owner', new THREE.Uint8BufferAttribute(new Uint8Array(position.count), 1));
  return { tube, weights };
}

// 一船兩索共一次繪製。從初始船姿反推繫柱在當幀的相對位置，連同方柱四角
// 的繞線一起保持在原位。僅在懸索上混合兩端位移，隨橫搖和俯仰調整鬆緊。
export function secureBoat(ship, track, size, material) {
  const { x, z, yaw, anchor: { posts, square } } = track;
  const home = new THREE.Vector3(x, 0, z);
  const side = sign(x * cos(yaw));
  const lines = posts.map((post, i) => {
    const end = i === 0 ? -1 : 1;
    const local = post.clone().sub(home).applyAxisAngle(vertical, -yaw);
    return line(fairlead(side, end, size), local, square, yaw, side);
  });
  const geometry = mergeGeometries(lines.map(({ tube }) => tube));
  const weights = lines.flatMap((l) => l.weights);
  const rope = new THREE.Mesh(geometry, material);
  rope.castShadow = true;
  rope.receiveShadow = true;
  rope.name = 'Πείσματα';
  ship.add(rope);
  const { position } = geometry.attributes;
  position.setUsage(THREE.DynamicDrawUsage);
  const rest = position.array.slice();
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .6;
  const start = new THREE.Quaternion().setFromAxisAngle(vertical, yaw);
  const inverse = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  const point = new THREE.Vector3();
  return () => {
    inverse.copy(ship.quaternion).invert();
    point.copy(home).sub(ship.position).applyQuaternion(inverse);
    matrix.makeRotationFromQuaternion(inverse.multiply(start)).setPosition(point);
    for (let j = 0; j < weights.length; j += 1) {
      if (!weights[j]) continue;
      for (let i = j * stride; i < (j + 1) * stride; i += 1) {
        point.fromArray(rest, 3 * i).applyMatrix4(matrix);
        position.setXYZ(i,
          THREE.MathUtils.lerp(rest[3 * i], point.x, weights[j]),
          THREE.MathUtils.lerp(rest[3 * i + 1], point.y, weights[j]),
          THREE.MathUtils.lerp(rest[3 * i + 2], point.z, weights[j]));
      }
    }
    position.needsUpdate = true;
  };
}
