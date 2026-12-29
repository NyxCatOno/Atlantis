import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { datePalm, palmStem } from '../src/gardenPlants.js';
import palmLeaf from '../src/palmLeaf.js';

test('王島棕櫚的殘葉鞘與幹體同一批，遠景樹幹輪廓保持根部高度', () => {
  const stem = palmStem();
  const distant = stem.userData.distant;
  assert.ok(distant.index.count < .2 * stem.index.count);
  const n = new THREE.Vector3();
  for (const geometry of [stem, distant]) {
    const { position, normal, uv } = geometry.attributes;
    assert.equal(uv.count, position.count);
    assert.ok(geometry.index.array.every((i) => i < position.count));
    for (let i = 0; i < normal.count; i += 1) {
      assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < .0001);
    }
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    assert.ok(Math.abs(min.y) < .002);
    assert.ok(Math.abs(max.y - 1) < .018);
  }
});

test('三種棕櫚樹冠從直立新梢到下垂老葉各有獨立葉序，逆光使用套用遮蔽的方向光', () => {
  const counts = new Set();
  for (let seed = 0; seed < 3; seed += 1) {
    const crown = datePalm(seed);
    const { position, pinna } = crown.attributes;
    let low = 1;
    let high = -1;
    let count = 0;
    for (let i = 0; i < position.count; i += 1) {
      if (pinna.getZ(i) >= 0 || pinna.getX(i) !== 0 || pinna.getY(i) !== 1) continue;
      count += 1;
      low = Math.min(low, position.getY(i));
      high = Math.max(high, position.getY(i));
    }
    counts.add(count);
    assert.ok(low < -.2 && high > .25);
    assert.ok(crown.index.count < 19000 * 3);
  }
  assert.equal(counts.size, 3);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  palmLeaf().onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /#include <lights_fragment_begin>[\s\S]*directLight.color/);
  assert.deepEqual(shader.uniforms, {});
});
