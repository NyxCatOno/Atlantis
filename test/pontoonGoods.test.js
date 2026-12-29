import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import footpaths from '../src/footpaths.js';
import pontoonGoods from '../src/pontoonGoods.js';
import { shipSheds } from '../src/seafront.js';

test('八座浮台共用貨物批次，木箱與麻袋緊貼板面，避開陶甕與候船人', () => {
  const people = footpaths().filter(({ position }) => Math.abs(position.y - .73) < .01);
  assert.ok(people.length);
  const groups = new Set();
  const mats = { cloth: new THREE.MeshStandardMaterial() };
  const origin = new THREE.Matrix4();
  const point = new THREE.Vector3();
  let sites = 0;
  for (const { length, angle } of shipSheds) {
    if (length !== 26) continue;
    sites += 1;
    const crate = new THREE.Box3();
    const bags = [new THREE.Box3(), new THREE.Box3()];
    const builder = {
      mats,
      group(x, y, z, yaw, draw) {
        origin.makeRotationY(yaw).setPosition(x, y, z);
        draw();
        origin.identity();
      },
      add(mat, geometry, x, y, z, yaw = 0, rx, rz, sx = 1, sy = 1, sz = 1) {
        groups.add(geometry.id + '/' + (mat.id || mat));
        const local = new THREE.Matrix4().makeRotationY(yaw).scale({ x: sx, y: sy, z: sz })
          .setPosition(x, y, z).premultiply(origin);
        const bounds = z < 5 ? crate : bags[Number(z > 6.5)];
        const { position } = geometry.attributes;
        for (let i = 0; i < position.count; i += 1) {
          bounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(local));
        }
      },
    };
    pontoonGoods(builder, Math.round(Math.abs(angle) * 1000));
    assert.ok(!bags[0].intersectsBox(bags[1]));
    for (const bounds of [crate, ...bags]) {
      assert.ok(Math.abs(bounds.min.y - .73) < .0001);
      assert.ok(bounds.min.x > -1.52 && bounds.max.x < 1.52);
      assert.ok(bounds.min.x > .5 || bounds.max.x < -.5);
      for (const [x,z] of [[-.6,2.8], [.76,6], [.38,7.4], [-.74,11.09]]) {
        assert.ok(bounds.distanceToPoint(point.set(x, .73, z)) > .53);
      }
      for (const actor of people) {
        const { x, z } = actor.position;
        const u = x * Math.cos(angle) - z * Math.sin(angle);
        const v = x * Math.sin(angle) + z * Math.cos(angle) - 1076.93;
        assert.ok(bounds.distanceToPoint(point.set(u, .73, v)) > .5);
      }
    }
  }
  assert.equal(sites, 8);
  assert.ok(groups.size <= 6);
});
