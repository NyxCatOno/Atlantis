import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { harborGround } from '../src/harborGround.js';

test('外港地表跨南端接縫，樹下覆土、屋腳、商路及聚落密度可以重疊', () => {
  const stone = new THREE.MeshStandardMaterial();
  const place = harborGround(stone, (x) => ({ street: Math.abs(x), density: .5 }));
  const map = stone.userData.harbor;
  assert.equal(map.wrapS, THREE.RepeatWrapping);
  assert.equal(map.format, THREE.RGBAFormat);
  assert.ok(map.generateMipmaps);
  const { width, height, data } = map.image;
  const at = (i, offset = 0) => {
    const k = 4 * ((height / 2 + offset) * width + (i + width) % width);
    return Array.from(data.subarray(k, k + 4));
  };
  place(0, 1555, 0, 20, 12);
  assert.deepEqual(at(0).slice(0, 2), at(-1).slice(0, 2));
  assert.ok(at(0)[0] > 140);
  assert.equal(at(0)[1], 0);
  assert.ok(at(0)[2] < 20 && at(18)[2] > 248);
  assert.equal(at(0)[3], 127);
  const before = at(0)[0];
  place(0, 1555, 0, 15, 12, true);
  assert.equal(at(0)[0], before);
  assert.ok(at(0)[1] > 245);
  assert.equal(at(0, 12)[1], 0);
  assert.equal(at(11)[1], 0);
  assert.equal(at(0, -height / 2)[0], 0);
});
