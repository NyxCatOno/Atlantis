import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { harbourWorks, outerDefences } from '../src/seaDefences.js';
import visibility from '../src/visibility.js';

function surface(mesh, origin, direction) {
  const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction));
  return ray.intersectObject(mesh)[0]?.point;
}

test('近景望樓兩面各有三個真實凹口，門閂扣在巡道兩端的木門上', () => {
  const lod = new Map();
  outerDefences(6350, {}, () => {}, () => {}, lod);
  const mesh = new THREE.Mesh([...lod.values()][0]);
  for (const s of [-1, 1]) {
    for (const x of [-6.6, 0, 6.6]) {
      const front = (dx, y) => surface(mesh, [x + dx, y, s * 20], [0, 0, -s]).z * s;
      const depth = front(0, 34.7);
      assert.ok(front(1, 34.7) - depth > .7);
      assert.ok(front(.48, 34.7) - depth > 1.1);
      assert.ok(front(0, 33.39) > 10.1);
      assert.ok(front(0, 35.67) - depth > .5);
    }
    const door = (z, y) => surface(mesh, [s * 15, y, z], [-s, 0, 0]).x * s;
    const plank = door(0, 32.74);
    const latch = door(0, 32.08);
    assert.ok(latch > plank + .16);
    for (const side of [-1, 1]) assert.ok(door(side * .52, 32.08) > latch);
  }
});

test('繫纜扣和塔角護石只在朝海側，保留航道寬度且遠離時換回簡化塔', () => {
  const { gate, rock } = harbourWorks({});
  const near = new THREE.Mesh(gate);
  const far = new THREE.Mesh(gate.userData.distant);
  assert.ok(far.geometry.index.count / 3 < 3100);
  assert.ok(gate.index.count / 3 < 11000);
  assert.ok(gate.index.array instanceof Uint16Array);
  for (const x of [-9.43, -.9, 8.82]) {
    const origin = [x, 1.827, 17];
    assert.ok(surface(near, origin, [0, 0, -1]).z > 14.4);
    assert.ok(!surface(far, origin, [0, 0, -1]));
    assert.ok(surface(near, [x, 2.49, 17], [0, 0, -1]).z > 14.5);
  }
  const { position } = gate.attributes;
  for (let i = 0; i < position.count; i += 1) {
    if (position.getY(i) > 11.5) continue;
    assert.ok(Math.abs(position.getX(i)) <= 13.5);
    assert.ok(position.getZ(i) >= 13.92);
  }
  const towers = new THREE.InstancedMesh(gate, rock, 2);
  towers.setMatrixAt(0, new THREE.Matrix4().makeTranslation(38.6, 0, 6349.7));
  towers.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-38.6, 0, 6349.7));
  towers.computeBoundingSphere();
  const select = visibility(new THREE.Scene().add(towers));
  for (const z of [6399, 6580, 6352]) {
    select(new THREE.Vector3(7, 3.3, z), 56);
    assert.equal(towers.geometry, z === 6580 ? far.geometry : gate);
    assert.equal(towers.count, 2);
  }
});
