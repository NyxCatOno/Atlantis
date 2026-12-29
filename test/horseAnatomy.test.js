import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import steed, { horse } from '../src/steed.js';
import coat from '../src/horseCoat.js';
import { finish } from '../src/saddlery.js';

test('步行和快步時，眼瞼、角膜和鼻孔均與頭骨同步', () => {
  const high = horse(false);
  const { position, normal, craft, skinIndex, skinWeight } = high.attributes;
  const detail = new Map();
  for (let i = 0; i < craft.count; i += 1) {
    const kind = craft.getZ(i);
    if (kind >= 0) continue;
    assert.equal(skinIndex.getX(i), 1);
    assert.equal(skinWeight.getX(i), 1);
    const n = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
    assert.ok(Math.abs(n - 1) < 1e-5);
    detail.set([kind, Math.sign(position.getX(i))].join(), i);
  }
  assert.equal(detail.size, 6);
  const point = new THREE.Vector3();
  const bit = new THREE.Vector3(0, 1.615, 1.245);
  for (const trot of [true, false]) {
    const model = steed(2, trot, () => ({}), () => new THREE.Group());
    const mesh = model.group.children[0];
    for (let i = 0; i < 12; i += 1) {
      model.animate(i * .217, true, true);
      assert.equal(mesh.geometry, high);
      mesh.updateMatrixWorld(true);
      for (const j of detail.values()) {
        point.fromBufferAttribute(position, j);
        const distance = point.distanceTo(bit);
        mesh.applyBoneTransform(j, point);
        assert.ok(Math.abs(point.distanceTo(model.bit) - distance) < 1e-5);
      }
    }
    model.animate(5, false, true);
    assert.equal(mesh.geometry, horse(true));
  }
});

test('馬身和臉部共用既有紋理與單一網格，近景仍使用十六位索引', () => {
  const material = coat(0x9e5432);
  assert.equal(material.map, finish().map);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.deepEqual(Object.keys(shader.uniforms), ['pigment']);
  assert.ok(horse(false).index.array instanceof Uint16Array);
  assert.equal(horse(false).groups.length, 0);
  assert.ok(horse(false).index.count / 3 < 100000);
  assert.ok(horse(true).index.count / 3 < 7500);
});
