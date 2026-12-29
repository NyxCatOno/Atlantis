import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { outlines } from '../src/people.js';
import { passenger, passengerPortraits } from '../src/passenger.js';
import shipyard, { vesselSize } from '../src/shipyard.js';

const data = readFileSync(new URL('../src/people.bin', import.meta.url));
const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
const clock = { value: 0 };
const sail = new THREE.MeshBasicMaterial();
sail.userData.sailClock = clock;
const camera = new THREE.PerspectiveCamera();
const point = new THREE.Vector3();
passengerPortraits(outlines(Uint8Array.from(data).buffer), material);

const berths = [[0, .807, -4.36, .21], [-.64, .705, 1.62, .35], [.39, .697, 3.76, -.27],
  [-.54, .698, -1.83, -.3], [.54, .698, -1.86, -.15]];

function board(ship, berth, seed) {
  const [x, y, z, facing] = berths[berth];
  const group = passenger(seed, berth === 2 ? 'seated' : 'standing');
  group.position.set(x, y, z);
  group.rotation.y = facing;
  ship.add(group);
  const [high, low] = group.levels.map((entry) => entry.object);
  assert.equal(low.skeleton, high.skeleton);
  assert.equal(low.position.y, high.position.y);
  return group;
}

function tick(ship, group, time) {
  clock.value = time;
  ship.updateMatrixWorld(true);
  group.update(camera);
  ship.updateMatrixWorld(true);
}

test('四款船身共十四個席位的鞋底貼合各自甲板，身體與雙腳不穿透座板', () => {
  for (let type = 0; type < 4; type += 1) {
    const ship = shipyard(type, { sail, planks: material }, true);
    const { long } = vesselSize(type);
    for (let b = 0; b < (type === 3 ? 5 : 3); b += 1) {
      const group = board(ship, b, type + b * 3);
      const high = group.levels[0].object;
      const { position, surface, skinIndex } = high.geometry.attributes;
      const sole = [];
      for (let i = 0; i < position.count; i += 1) {
        if (position.getY(i) < .001 && surface.getX(i) === 14) sole.push(i);
      }
      assert.ok(sole.length > 60);
      for (const t of [0, 1.75, 6.83]) {
        tick(ship, group, t);
        for (const i of sole) {
          high.applyBoneTransform(i, point.fromBufferAttribute(position, i));
          high.localToWorld(point);
          const k = Math.round(point.z / (long * .066));
          const level = .741 + .49 * (.066 * k) ** 4;
          assert.ok(Math.abs(point.y - level) < .0001);
          assert.ok(Math.abs(point.z - k * long * .066) < long * .0325);
        }
      }
      if (b === 2) {
        let low = Infinity;
        for (let i = 0; i < position.count; i += 1) {
          high.applyBoneTransform(i, point.fromBufferAttribute(position, i));
          high.localToWorld(point);
          if (Math.abs(point.z - 3.77) >= .217) continue;
          if (skinIndex.getX(i) === 0) low = Math.min(low, point.y);
          assert.ok(point.y < 1.109 || point.y >= 1.2069);
        }
        assert.ok(Math.abs(low - 1.207) < .0001);
      }
      ship.remove(group);
    }
  }
});

test('坐姿手指與掌心貼近衣褶表面，同款乘員重用烘焙後的網格', () => {
  const ship = shipyard(0, { sail, planks: material }, true);
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  for (const seed of [0, 3, 6]) {
    const group = board(ship, 2, seed);
    const high = group.levels[0].object;
    const body = high.geometry;
    const again = board(ship, 2, seed + 18);
    assert.equal(again.levels[0].object.geometry, body);
    ship.remove(again);
    const { position, surface, skinIndex } = body.attributes;
    const cloth = new THREE.BufferGeometry();
    cloth.setAttribute('position', position);
    cloth.setIndex(new THREE.BufferAttribute(body.index.array.filter((id) => id >= body.userData.fixed), 1));
    const lap = new THREE.Mesh(cloth, material);
    lap.position.y = -.4;
    lap.updateMatrixWorld();
    const fingers = [];
    for (let i = 0; i < body.userData.fixed; i += 1) {
      if (surface.getX(i) === 4 && [7, 12].includes(skinIndex.getY(i))
        && position.getY(i) < .83) fingers.push(i);
    }
    assert.ok(fingers.length > 1500);
    for (const t of [.15, 3, 13]) {
      tick(ship, group, t);
      const distances = [Infinity, Infinity];
      for (let i = 0; i < fingers.length; i += 23) {
        const j = fingers[i];
        high.applyBoneTransform(j, point.fromBufferAttribute(position, j));
        ray.ray.origin.set(point.x, 1, point.z);
        const [hit] = ray.intersectObject(lap);
        assert.ok(hit);
        const gap = point.y - hit.point.y;
        assert.ok(gap >= 0);
        const side = point.x < 0 ? 0 : 1;
        distances[side] = Math.min(distances[side], gap);
      }
      assert.ok(Math.max(...distances) < .005);
    }
    ship.remove(group);
  }
});
