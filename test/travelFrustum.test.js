import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import travelFrustum from '../src/travelFrustum.js';

test('移動中四角射線均留在主相機與鏡像取樣護邊內，快速變焦放行', () => {
  const camera = new THREE.PerspectiveCamera(49, 16 / 9, .16, 14500);
  camera.position.set(871, 134, 1614);
  camera.lookAt(40, 0, 100);
  camera.updateMatrixWorld();
  const lists = [];
  const travel = travelFrustum(camera, (frustum) => {
    lists.push(frustum);
    return [];
  });
  travel.update();
  const ray = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (let step = 1; step <= 8; step += 1) {
    camera.rotateY(.003);
    camera.position.x += 1;
    camera.position.y -= .5;
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] += (-1) ** step * .00049;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    assert.ok(travel.update());
    travel.reflected();
    assert.equal(lists.length, 2);
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        ray.set(x, y, .5).unproject(camera).sub(camera.position).normalize();
        for (const d of [.2, 12, 400, 2500, 12000]) {
          point.copy(camera.position).addScaledVector(ray, d);
          assert.ok(lists[0].containsPoint(point));
          point.y *= -1;
          assert.ok(lists[1].containsPoint(point));
        }
      }
    }
  }
  camera.fov = 95;
  camera.updateProjectionMatrix();
  assert.equal(travel.update(), null);
});

test('主視圖與水鏡共用各自的靜止緩衝池，回到移動時必須重建舊索引', () => {
  const eye = new THREE.PerspectiveCamera(55, 1.5, .1, 1500);
  const main = new WeakMap();
  const mirror = new WeakMap();
  const stores = [];
  const travel = travelFrustum(eye, (view, pool) => {
    stores.push(pool);
    return [];
  }, main, mirror);
  travel.update();
  travel.reflected();
  travel.update();
  travel.reflected();
  assert.deepEqual(stores, [main, mirror]);
  travel.reset();
  travel.update();
  travel.reflected();
  assert.equal(stores.length, 4);
  assert.equal(stores[2], main);
  assert.equal(stores[3], mirror);
});
