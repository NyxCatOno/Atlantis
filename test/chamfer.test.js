import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import blockLibrary from '../src/chamfer.js';

test('薄飾帶和厚砌石的倒角皆封閉，三角形法線向外且外接盒不變', () => {
  const block = blockLibrary();
  [[.005, 1, .4], [23, .16, .5], [1.8, 1, 2]].forEach(([w, h, d]) => {
    const geometry = block(w, h, d, .025);
    const edges = new Map();
    geometry.computeBoundingBox();
    assert.deepEqual(geometry.boundingBox.getSize(new THREE.Vector3()).toArray(), [1, 1, 1]);
    const ids = geometry.index.array;
    for (let i = 0; i < ids.length; i += 3) {
      const v = [ids[i], ids[i + 1], ids[i + 2]];
      const [a, b, c] = v.map((id) => new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, id));
      assert.ok(b.sub(a).cross(c.sub(a)).dot(a) > 0);
      v.forEach((id, n) => {
        const key = [id, v[(n + 1) % 3]].sort((j, k) => j - k).join('|');
        edges.set(key, (edges.get(key) ?? 0) + 1);
      });
    }
    edges.forEach((uses) => assert.equal(uses, 2));
  });
});
