import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import offerings from '../src/offerings.js';
import { spun } from '../src/votiveMetal.js';

test('旋壓器皿的接縫兩側共用法線與色澤，凹槽仍有起伏', () => {
  const profile = [[.04, 0], [.093, .041, .006], [.107, .074, .004], [.114, .081]];
  const { attributes: { position, normal, color, uv } } = spun(profile, 20);
  const last = position.count - profile.length;
  const sample = (values, i) => new THREE.Vector3().fromBufferAttribute(values, i);
  for (let i = 0; i < profile.length; i += 1) {
    assert.equal(uv.getX(i), 0);
    assert.equal(uv.getX(i + last), 1);
    for (const field of [position, normal, color]) {
      assert.ok(sample(field, i).distanceTo(sample(field, i + last)) < 1e-6);
    }
    assert.ok(sample(normal, i).length() > .999);
  }
  assert.ok(color.getX(1) > color.getX(1 + 3 * profile.length));
  assert.ok(position.getZ(1) > .096);
});

test('雙耳壺、酒杯、果盤共用左右兩座供桌的器物批次與材質', () => {
  const stock = new THREE.MeshStandardMaterial();
  const groups = new Map();
  const metals = new Set();
  offerings({
    mats: { silver: stock, bronze: stock, gold: stock },
    add(material, geometry, x, y) {
      if (material.transparent) return;
      assert.equal(y, 1.383);
      assert.equal(geometry.userData.detailDistance, 90);
      if (!groups.has(geometry)) groups.set(geometry, []);
      groups.get(geometry).push(x);
      if (geometry.attributes.color?.array instanceof Uint8Array) {
        metals.add(material);
        assert.ok(material.vertexColors && geometry.attributes.color.normalized);
        assert.equal(geometry.attributes.color.count, geometry.attributes.position.count);
        assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
      }
    },
  });
  let vertices = 0;
  for (const [geometry, twins] of groups) {
    assert.ok(twins.length === 2 && twins[0] < 0 && twins[1] > 0);
    assert.ok(geometry.index.array instanceof Uint16Array);
    vertices += geometry.attributes.position.count;
  }
  assert.equal(stock.vertexColors, false);
  assert.equal(metals.size, 3);
  assert.equal(groups.size, 15);
  assert.ok(vertices < 67000);
});
