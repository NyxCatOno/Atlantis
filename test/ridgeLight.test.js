import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import foothills from '../src/foothills.js';
import { elevation } from '../src/ridgeLight.js';
import { highlands } from '../src/hinterland.js';
import { places } from '../src/places.js';

test('北面主峰與東側鞍部高低有別，四個遠景都保留山頂上方的天空', () => {
  const summit = new THREE.Vector3();
  let saddle = 0;
  for (let x = -4200; x <= 3400; x += 65) {
    for (let z = -13200; z <= -8800; z += 65) {
      const y = highlands(x, z, Math.hypot(x, z));
      if (y > summit.y) summit.set(x, y, z);
      if (x > 1600 && x < 2450) saddle = Math.max(saddle, y);
    }
  }
  assert.ok(summit.y > saddle + 500);
  for (const id of [8, 35, 50, 177]) {
    const { eye, aim, fov } = places[id - 1];
    const camera = new THREE.PerspectiveCamera(fov, 16 / 9, .1, 25000);
    camera.position.fromArray(eye);
    camera.lookAt(...aim);
    camera.updateMatrixWorld();
    const point = summit.clone().project(camera);
    assert.ok(Math.abs(point.x) < .95 && point.y > 0 && point.y < .96, places[id - 1].english);
  }
});

test('山脊遮光貼圖沿原始地形的半徑與角度取樣，不重複首尾接縫', () => {
  const geo = new THREE.RingGeometry(1755, 14300, 65, 9).rotateX(-Math.PI / 2);
  const { position } = geo.attributes;
  for (let i = 0; i < position.count; i += 1) {
    position.setY(i, 352 + position.getX(i) * .037 - position.getZ(i) * .051);
  }
  const { ridgeMap, ridgeLimits } = elevation(geo);
  const { width, height, data } = ridgeMap.value.image;
  assert.equal(width, 65);
  assert.equal(height, 10);
  assert.equal(ridgeMap.value.wrapS, THREE.RepeatWrapping);
  assert.equal(ridgeMap.value.wrapT, THREE.ClampToEdgeWrapping);
  assert.deepEqual(ridgeLimits.value.toArray(), [1755, 14300, .5 / width, .5 / height]);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const actual = THREE.DataUtils.fromHalfFloat(data[y * width + x]);
      assert.ok(Math.abs(actual - position.getY(y * (width + 1) + x)) < 1);
    }
  }
});

test('林線避開海面、外城與運河口，坡地遮蔽與林地計算不移動海岸', () => {
  const geo = new THREE.RingGeometry(1755, 14300, 154, 72).rotateX(-Math.PI / 2);
  const { position } = geo.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const z = position.getZ(i);
    const y = z > 6720 ? -82 : 66 + Math.max(0, -z - 6700) * .14;
    position.setY(i, y);
  }
  geo.computeVertexNormals();
  const before = position.array.slice();
  let trees = 0;
  const canopy = foothills(geo, (zone) => {
    for (let i = 0; i < zone.length; i += 9) {
      const [x, y, z, h] = zone.slice(i, i + 4);
      assert.ok(Math.hypot(x, z) > 6380 && y > 7 && h > 0);
      assert.ok(z < 0 || Math.abs(x) >= 95);
      trees += 1;
    }
  });
  assert.deepEqual(position.array, before);
  assert.ok(trees > 100);
  assert.ok(canopy.image.data.some((v) => v > 0));
  assert.ok(geo.attributes.hollow.array.every((h) => Math.abs(h) <= 1));
  assert.ok(geo.attributes.habitat.array.every((v) => v >= 0 && v <= 1));
});
