import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { seeded } from '../src/builder.js';
import { ceramicMap } from '../src/ceramic.js';
import { streetside } from '../src/outskirts.js';
import { datePalm } from '../src/gardenPlants.js';

test('街屋與外城共用陶瓦，產圖後保留原街廓亂數，筒瓦兩側法線相反', () => {
  const mats = {};
  const source = seeded(51621);
  const check = seeded(51621);
  const tile = ceramicMap(mats, (a, b) => a + (b - a) * source());
  for (let i = 0; i < 64 + 512 * 512; i += 1) check();
  assert.equal(source(), check());
  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} };
  streetside(mats).onBeforeCompile(shader);
  assert.equal(shader.uniforms.claySheet.value, tile);
  assert.equal(tile.generateMipmaps, true);
  assert.equal(tile.wrapS, THREE.RepeatWrapping);
  assert.equal(tile.wrapT, THREE.RepeatWrapping);
  const { data, width } = tile.image;
  const channel = (x, y, n) => data[(y * width + x) * 4 + n];
  assert.ok(channel(26, 31, 2) < 100);
  assert.ok(channel(37, 31, 2) > 156);
  assert.ok(channel(10, 62, 0) < channel(10, 21, 0));
});

test('棕櫚羽片近遠層都有葉色和脈絡，抽稀後保留樹冠外形', () => {
  const point = new THREE.Vector3();
  [0, 1, 2].forEach((seed) => {
    const near = datePalm(seed);
    const far = near.userData.distant;
    assert.ok(far.index.count * 2 < near.index.count);
    [near, far].forEach((geometry) => {
      geometry.computeBoundingBox();
      const { pinna, normal, position, color } = geometry.attributes;
      assert.equal(pinna.count, position.count);
      assert.equal(color.count, position.count);
      assert.ok(pinna.array.every(Number.isFinite));
      for (let i = 0; i < normal.count; i += 1) {
        assert.ok(Math.abs(point.fromBufferAttribute(normal, i).length() - 1) < .001);
      }
    });
    ['min', 'max'].forEach((edge) => {
      assert.ok(near.boundingBox[edge].distanceTo(far.boundingBox[edge]) < .04);
    });
  });
});
