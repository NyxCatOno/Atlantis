import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish } from './marineFinish.js';

const directions = [-1, 1];
const facets = 8;
const turns = 2.25;

// 船上的短樁跟著舷板傾斜，岸上的繫柱永遠固定在拱肋的側梁。
export function cleat(side, end, length) {
  return new THREE.Vector3(7.95 + side * 5.54, 1.47, -length * (end > 0 ? .12 : .76));
}

export function fairlead(side, end, size) {
  const u = end * 9 / 14;
  const width = size.half * (1 - u * u) ** .665 * (.038 + .948 * Math.sin(1.68));
  return new THREE.Vector3(side * (width - .074),
    1.22 + (.74 + .174 * u) * u ** 4 * 1.08 + .118, u * size.long);
}

function lashing(deck, shore, side, end) {
  const along = shore.clone().sub(deck);
  const angle = Math.atan2(along.z, along.x);
  const bearing = angle + side * end * Math.PI / 2;
  const points = [];
  const weights = [];
  const depth = (end > 0 ? .39 : .51) + side * .057;
  // 兩端各繞樁兩圈，逐圈墊高一個繩徑。自由段的切線接續最後一圈。
  function wrap(origin, radius, t, amount) {
    const a = bearing - side * end * (t - amount) * turns * Math.PI * 2;
    points.push(new THREE.Vector3(radius * Math.cos(a), (t - amount) * .121,
      radius * Math.sin(a)).add(origin));
    weights.push(1 - amount);
  }
  for (let j = 0; j <= 32; j += 1) wrap(deck, .078, j / 32, 1);
  const start = points.at(-1);
  const span = shore.clone().add(new THREE.Vector3(.113 * Math.cos(bearing), 0, .113 * Math.sin(bearing)));
  for (let i = 1; i < 20; i += 1) {
    const t = i / 20;
    const p = start.clone().lerp(span, t);
    p.y -= depth * 4 * t * (1 - t);
    points.push(p);
    weights.push(t);
  }
  for (let j = 0; j <= 32; j += 1) wrap(shore, .113, j / 32, 0);
  const curve = new THREE.CatmullRomCurve3(points);
  curve.arcLengthDivisions = 640;
  const steps = 158;
  const tube = new THREE.TubeGeometry(curve, steps, .026, facets);
  const { position, uv } = tube.attributes;
  const count = position.count;
  const tint = new THREE.Color(end > 0 ? 0xc4a06d : 0xb69168);
  const colors = new Float32Array(count * 3);
  const weight = new Float32Array(count);
  for (let i = 0; i <= steps; i += 1) {
    const k = curve.getUtoTmapping(i / steps) * (points.length - 1);
    const t = Math.floor(k);
    for (let j = 0; j <= facets; j += 1) {
      const index = i * (facets + 1) + j;
      weight[index] = THREE.MathUtils.lerp(weights[t], weights[t + 1] ?? 1, k - t);
      tint.toArray(colors, 3 * index);
      uv.setX(index, uv.getX(index) * curve.getLength() * .52);
    }
  }
  tube.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  tube.setAttribute('boatFinish', new THREE.BufferAttribute(new Uint8Array(count).fill(finish.rope), 1));
  return { tube, weight };
}

// 四條繫纜共用一個 draw call。以局部座標保存繩股，俯仰時在兩端之間分攤位移。
export default function tieShip(ship, track, size, material) {
  const { angle, length } = track.shed;
  const axis = new THREE.Vector3(0, 1, 0);
  const edge = new THREE.Vector3(0, 0, 1049.5 + length);
  const home = new THREE.Vector3(0, 0, track.r).applyAxisAngle(axis, track.a);
  const lines = [];
  let offset = 0;
  for (const side of directions) {
    for (const end of directions) {
      const fixed = cleat(side, end, length).add(edge).applyAxisAngle(axis, angle);
      const anchor = fixed.clone().sub(home).applyAxisAngle(axis, -track.a);
      const { tube, weight } = lashing(fairlead(side, end, size), anchor, side, end);
      lines.push({ fixed, anchor, offset, weight, tube });
      offset += weight.length;
    }
  }
  const geometry = mergeGeometries(lines.map((l) => l.tube));
  lines.forEach((l) => { delete l.tube; });
  geometry.setAttribute('owner', new THREE.Uint8BufferAttribute(new Uint8Array(offset), 1));
  const rope = new THREE.Mesh(geometry, material);
  rope.castShadow = true;
  rope.receiveShadow = true;
  rope.name = 'Πείσματα';
  ship.add(rope);
  const { position } = geometry.attributes;
  const rest = position.array.slice();
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .55;
  const inverse = new THREE.Quaternion();
  const delta = new THREE.Vector3();
  return () => {
    inverse.copy(ship.quaternion).invert();
    for (const { fixed, anchor, weight, offset: first } of lines) {
      delta.copy(fixed).sub(ship.position).applyQuaternion(inverse).sub(anchor);
      for (let j = 0; j < weight.length; j += 1) {
        const i = first + j;
        const t = weight[j];
        position.setXYZ(i, rest[3 * i] + t * delta.x, rest[3 * i + 1] + t * delta.y,
          rest[3 * i + 2] + t * delta.z);
      }
    }
    position.needsUpdate = true;
  };
}
