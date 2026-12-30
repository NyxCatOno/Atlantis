import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { places } from '../src/places.js';
import floorBehindWall from '../src/templeFloorView.js';

function from(eye, aim, fov) {
  const camera = new PerspectiveCamera(fov, 16 / 9, .16, 14000);
  camera.userData = { rasterWidth: 1920, rasterHeight: 1080 };
  camera.position.fromArray(eye);
  camera.lookAt(...aim);
  camera.updateMatrixWorld();
  return camera;
}

test('殿門實牆只有完全遮住地板才可略過，偏轉露出地坪或退到門洞就恢復', () => {
  const { eye, aim, fov } = places.find((place) => place.english === 'Bronze Amphora');
  const camera = from(eye, aim, fov);
  assert.ok(floorBehindWall(camera));
  delete camera.userData.rasterWidth;
  assert.ok(!floorBehindWall(camera));
  camera.userData.rasterWidth = 3840;
  assert.ok(!floorBehindWall(camera));
  camera.userData.rasterWidth = 1920;
  camera.rotateX(-.2);
  camera.updateMatrixWorld();
  assert.ok(!floorBehindWall(camera));
  assert.ok(!floorBehindWall(from([2, 53, 16], [1, 53, 10], 40)));
  assert.ok(!floorBehindWall(from([10, 53, 16], [10, 53, 20], 40)));
  assert.ok(!floorBehindWall(from([0, 53, 0], [0, 57, -26], 57)));
});

test('前後門與左右兩翼對稱，跨越牆邊或近裁切面一律保留', () => {
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const x = side * 10;
      const z = end * 34.5 - 21;
      const eye = [x, 53, z + end * 3];
      assert.ok(floorBehindWall(from(eye, [x, 53, z], 35)));
      assert.ok(!floorBehindWall(from(eye, [side * 15, 53, z], 35)));
      assert.ok(!floorBehindWall(from([x, 53, z + end * .7], [x, 53, z], 35)));
    }
  }
});

test('兩側實牆四角命中才略過，低頭、跨至牆端或靠牆恢復', () => {
  for (const side of [-1, 1]) {
    const eye = [side * 11, 53, -21];
    assert.ok(floorBehindWall(from(eye, [side * 15, 53, -21], 36)));
    assert.ok(!floorBehindWall(from(eye, [side * 15, 51, -21], 36)));
    assert.ok(!floorBehindWall(from([side * 11, 53, 12], [side * 15, 53, 12], 36)));
    assert.ok(!floorBehindWall(from([side * 13.8, 53, -21], [side * 15, 53, -21], 36)));
  }
});
