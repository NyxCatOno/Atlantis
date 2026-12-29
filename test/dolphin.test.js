import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import dolphin from '../src/dolphin.js';

function pieces(variant, alloy) {
  const models = new Map();
  dolphin({ add(m, g) { models.set(m.name || m, { material: m, geometry: g }); } }, variant, alloy);
  return models;
}

test('三種海豚都保留騎座與山牆輪廓，殿內金像只增加近景網格', () => {
  const alloy = new THREE.MeshStandardMaterial({ name: 'dolphin gold' });
  const compile = alloy.onBeforeCompile;
  const v = new THREE.Vector3();
  for (let i = 0; i < 3; i += 1) {
    const pediment = pieces(i);
    const gallery = pieces(i, alloy);
    assert.equal(gallery.size, 4);
    const gold = gallery.get(alloy.name);
    assert.notEqual(gold.material, alloy);
    assert.equal(gold.material, pieces(i, alloy).get(alloy.name).material);
    assert.equal(alloy.onBeforeCompile, compile);
    for (const [name, { geometry: g }] of gallery) {
      const old = pediment.get(name === alloy.name ? 'gold' : name).geometry;
      const far = g.userData.distant;
      assert.equal(g.userData.nearDistance, 12);
      assert.deepEqual(far.attributes.position.array, old.userData.distant.attributes.position.array);
      assert.deepEqual(far.index.array, old.userData.distant.index.array);
      const { normal, position } = g.attributes;
      assert.ok(position.array.every(Number.isFinite));
      assert.ok(g.index.array.every((index) => index < position.count));
      for (let j = 0; j < normal.count; j += 1) {
        assert.ok(Math.abs(v.fromBufferAttribute(normal, j).lengthSq() - 1) < .00001);
      }
    }
    const saddle = new THREE.Vector3(0, .84, 0);
    const { position } = gold.geometry.attributes;
    let closest = Infinity;
    for (let j = 0; j < position.count; j += 1) {
      closest = Math.min(closest, v.fromBufferAttribute(position, j).distanceTo(saddle));
    }
    assert.ok(closest < 1e-5);
    const { geometry: eye } = gallery.get('海豚眼鑲石');
    for (const layer of [eye, eye.userData.distant]) {
      assert.equal(layer.attributes.inlay.count, layer.attributes.position.count);
      assert.ok(layer.attributes.inlay.array.every(Number.isFinite));
    }
    assert.equal(pediment.get('海豚眼鑲石').geometry.attributes.inlay, undefined);
  }
});
