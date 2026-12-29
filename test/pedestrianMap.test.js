import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { bark } from '../src/botany.js';
import pedestrianMap from '../src/pedestrianMap.js';
import { shipSheds, waterfront } from '../src/seafront.js';
import { createWalk } from '../src/walking.js';

const { abs, cos, sin } = Math;

test('六道水岸的石台和木板可以連通，木樁旁和棧橋盡頭不會踏空', () => {
  const { bearing, height, reachable } = pedestrianMap(createWalk([]));
  for (const { reach, near, w, x, z, yaw, piers, main } of waterfront) {
    if (!reach) continue;
    const end = near + reach;
    const world = (u, v) => [x + u * cos(yaw) + v * sin(yaw), z - u * sin(yaw) + v * cos(yaw)];
    assert.equal(height(...world(0, 8), 1.799), 0);
    for (const [i, length] of piers.entries()) {
      const u = (i ? 1 : -1) * (w / 2 + .62);
      const [px, pz] = world(u, end - 1.5);
      const [tx, tz] = world(u, end + length - .75);
      if (!main && i === 1) {
        assert.equal(height(tx, tz, 1.574), 0);
        continue;
      }
      assert.equal(reachable(px, 1.799, pz, tx, tz), 1.574);
      assert.equal(reachable(tx, 1.574, tz, px, pz), 1.799);
      assert.ok(abs(sin(bearing(tx, tz, 1.574) - yaw)) < 1e-6);
      assert.equal(height(...world(u + 1, end + 2), 1.574), 0);
      assert.equal(height(...world(u, end + length - .2), 1.574), 0);
      assert.equal(height(tx, tz, 12), 0);
    }
  }
});

test('船塢頂部可連接岸邊，僅能從屋頂沿石台行走，不能跨過臨海護欄', () => {
  const { height, reachable } = pedestrianMap(createWalk([]));
  for (const { angle, length } of shipSheds) {
    const edge = length + 1049.5;
    const along = (r) => [sin(angle) * r, cos(angle) * r];
    const [x, z] = along(1045);
    const [tx, tz] = along(edge - 2);
    assert.equal(reachable(x, 12, z, tx, tz), 11.974);
    assert.equal(height(...along(edge + .4), 11.974), 0);
    assert.equal(height(tx, tz, .813), 0);
  }
});

test('斜牆與樹幹的檢查涵蓋起終點之間，近處懸樑下可通過', () => {
  const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(), undefined, 2);
  wall.setMatrixAt(0, new THREE.Matrix4().makeRotationY(.77)
    .scale(new THREE.Vector3(5, 4, .1)).setPosition(-30, 50, 42));
  wall.setMatrixAt(1, new THREE.Matrix4().makeScale(7, .25, 9).setPosition(30, 51, 42));
  const tree = new THREE.InstancedMesh(new THREE.CylinderGeometry(), bark, 1);
  tree.setMatrixAt(0, new THREE.Matrix4().makeScale(.5, 8, .5).setPosition(29, 52, 42));
  const { height, reachable } = pedestrianMap(createWalk([wall, tree]));
  for (const x of [-30, 29]) {
    assert.ok(height(x, 38, 48));
    assert.ok(height(x, 46, 48));
    assert.equal(reachable(x, 48, 38, x, 46), 0);
  }
  assert.ok(reachable(30, 48, 38, 30, 46));
});
