import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { bedClearance, plantStreetBeds, streetBed } from '../src/streetBeds.js';
import outerCity from '../src/outerCity.js';

test('外港樹穴和植栽不越過石板路，石緣低於行走門檻', () => {
  const plots = [];
  const b = {
    add(material, geometry, x, y, z, ry, rx, rz, width, height, depth) {
      assert.equal(material, 'grass');
      assert.ok(geometry.userData.cornerCut > 0);
      assert.equal(y + height / 2, .08);
      plots.push({ x, z, w: width / 2, d: depth / 2 });
    },
    box(material, x, y, z, width, height, depth, yaw) {
      assert.equal(material, 'ashlar');
      assert.ok(y + height / 2 < .42);
      const c = Math.abs(Math.cos(yaw));
      const s = Math.abs(Math.sin(yaw));
      assert.ok(Math.abs(x) + (width * c + depth * s) / 2 <= 12);
      assert.ok(Math.abs(z) + (width * s + depth * c) / 2 <= 9.35);
    },
  };
  const trees = [[-10.08, -7], [10.08, 7], [7, -3]];
  const yaw = 2.83;
  streetBed(b, trees, 24, 582, 1322, yaw);
  const [{ x, z, w, d }] = plots;
  for (const [tx, tz] of trees) assert.ok(bedClearance(tx - x, tz - z, w, d) > .37);
  let count = 0;
  plantStreetBeds(b, (kind, cx, y, cz) => {
    const dx = (cx - 582) * Math.cos(yaw) - (cz - 1322) * Math.sin(yaw);
    const dz = (cx - 582) * Math.sin(yaw) + (cz - 1322) * Math.cos(yaw);
    assert.ok(kind < 12 && kind >= 0);
    assert.ok(bedClearance(dx - x, dz - z, w, d) >= .54);
    assert.ok(trees.every(([u, v]) => Math.hypot(dx - u, dz - v) >= .84));
    count += 1;
  });
  assert.ok(count > 0 && count <= 75);
  assert.equal(b.streetBeds, undefined);
});

test('沿運河接近郊區時才投射即時日影，遠近切換不挪動房舍', () => {
  const scene = new THREE.Scene();
  const update = outerCity(scene);
  const houses = scene.children.filter((mesh) => mesh.userData.localSun && mesh.name === '外城里坊');
  const eye = new THREE.Vector3(129, 42, 6253);
  const near = houses.find((mesh) => mesh.boundingSphere.distanceToPoint(eye) < 0);
  assert.ok(near);
  const original = near.instanceMatrix.array.slice();
  const upper = near.instanceColor.array.filter((tone) => tone < 0);
  assert.ok(upper.length && upper.length < near.count * 3);
  update(eye);
  assert.ok(near.castShadow && near.receiveShadow);
  assert.ok(houses.some((mesh) => !mesh.castShadow));
  update(eye.set(0, 1460, -1200));
  assert.ok(houses.every((mesh) => !mesh.castShadow));
  assert.deepEqual(near.instanceMatrix.array, original);
});
