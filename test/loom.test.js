import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { seeded } from '../src/builder.js';
import { clothBolt, boltCord, knottedHem, nextDye } from '../src/loom.js';

function curved(path, radius, divisions, sides) {
  const line = path.map((p) => new THREE.Vector3(...p));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), divisions, radius, sides);
}

test('布卷、繩結和經線保留紋理座標，細繩只出現在近景', () => {
  const roll = clothBolt();
  const cord = boltCord(curved);
  const fringe = knottedHem(curved, seeded(8382));
  for (const mesh of [roll, cord, fringe]) {
    const { position, normal, uv } = mesh.attributes;
    for (const a of [position, normal, uv]) {
      assert.equal(a.count, position.count);
      assert.ok(a.array.every(Number.isFinite));
    }
    assert.ok(mesh.index.array instanceof Uint16Array);
    mesh.computeBoundingBox();
  }
  assert.ok(roll.boundingBox.min.x < -.57 && roll.boundingBox.max.x > .57);
  assert.ok(cord.userData.detailDistance <= 24);
  assert.ok(fringe.userData.detailDistance <= 15);
  assert.ok(fringe.boundingBox.min.y < -.052 && fringe.boundingBox.max.z > .33);
});

test('即使連抽同一染料，相鄰四疋布也不重色且不改變色盤', () => {
  const palette = Object.freeze(['navy', 'wheat', 'rust', 'cream', 'olive']);
  const recent = [];
  const sequence = Array.from({ length: 20 }, () => nextDye(palette, 'wheat', recent));
  for (let i = 3; i < sequence.length; i += 1) {
    assert.equal(new Set(sequence.slice(i - 3, i + 1)).size, 4);
  }
  assert.deepEqual(recent, sequence.slice(-3));
});
