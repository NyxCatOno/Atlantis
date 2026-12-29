import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { seeded } from '../src/builder.js';
import shipyard from '../src/shipyard.js';
import spindrift from '../src/spindrift.js';
import { oarWaterline } from '../src/steeringOar.js';
import draught from '../src/draught.js';

test('四種船型橫搖與縱搖時，兩舷水花在各浪高下都切過槳身', () => {
  const materials = { planks: new THREE.MeshStandardMaterial(), sail: new THREE.MeshStandardMaterial() };
  const intercept = new THREE.Vector4();
  for (const type of [0, 1, 2, 3]) {
    const boat = shipyard(type, materials, false);
    assert.equal(boat.userData.oars.length, 2);
    for (const phase of [0, 1.34, 3.7, 5.28]) {
      boat.position.set(328, .06 * Math.sin(phase), -903);
      boat.rotation.set(.009 * Math.cos(phase), phase, .023 * Math.sin(phase * 1.29), 'YXZ');
      boat.updateMatrixWorld();
      for (const line of boat.userData.oars) {
        oarWaterline(intercept, boat, line);
        const a = line.pivot.clone().applyMatrix4(boat.matrixWorld);
        const b = line.tip.clone().applyMatrix4(boat.matrixWorld);
        for (const height of [-.25, 0, .25]) {
          const t = (height - a.y) / (b.y - a.y);
          assert.ok(t > 0 && t < 1);
          const point = a.clone().lerp(b, t);
          const x = boat.position.x + intercept.x + height * intercept.z;
          const z = boat.position.z + intercept.y + height * intercept.w;
          assert.ok(Math.hypot(point.x - x, point.z - z) < 1e-9);
        }
      }
    }
  }
});

test('泡沫只寫入共用貼圖的透明度通道，重載保持同樣分布', () => {
  const size = 128;
  const a = new Uint8Array(4 * size * size).fill(79);
  const b = a.slice();
  spindrift(a, size, seeded(712));
  spindrift(b, size, seeded(712));
  assert.deepEqual(a, b);
  assert.ok(a.every((value, i) => i % 4 === 3 || value === 79));
  const alpha = a.filter((value, i) => i % 4 === 3);
  assert.ok(alpha.some((v) => v < 10) && alpha.some((v) => v > 245));
});

test('透水層沿用近船的頂點，航船離場或夜間停繪時清空可見船底', () => {
  const material = new THREE.MeshStandardMaterial();
  const boat = shipyard(1, { planks: material, sail: material }, true);
  const model = boat.children.find((item) => item.material === material && item.geometry.attributes.boatFinish);
  const fleet = new THREE.Group();
  const pool = new THREE.Group();
  const update = draught(fleet, pool, 5, material);
  const eye = new THREE.Vector3(0, 2, 0);
  boat.position.set(-2, .041, 3);
  boat.rotation.y = 1.27;
  fleet.add(boat);
  update(eye);
  const [wet] = pool.children;
  assert.ok(wet.layers.isEnabled(5) && !wet.layers.isEnabled(0));
  assert.equal(wet.geometry.attributes.position, model.geometry.attributes.position);
  assert.ok(wet.geometry.index.count > 0 && wet.geometry.index.count < model.geometry.index.count);
  assert.ok(wet.matrix.equals(boat.matrix));
  boat.visible = false;
  update(eye);
  assert.ok(!wet.visible);
  boat.visible = true;
  update(eye);
  assert.ok(wet.visible);
  update(null);
  assert.ok(!wet.visible);
  eye.x = 90;
  update(eye);
  assert.ok(!wet.visible);
  assert.equal(pool.children.length, 1);
});
