import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { detailLayer, registerTips } from '../src/crownDetail.js';
import shoots from '../src/shoots.js';

function spray(i) {
  const fan = new THREE.PlaneGeometry(.26, .24, 2, 2);
  fan.rotateX(.35);
  fan.rotateY(i * 2.4);
  fan.translate(.27 * Math.sin(i), .42 + .045 * (i % 10), .28 * Math.cos(i));
  fan.setAttribute('shelter', new THREE.Int8BufferAttribute(new Int8Array(27).fill(21), 3, true));
  return fan;
}

test('Close leaves start on their own stalk, have folded edges and inherit the parent shelter', () => {
  for (const species of ['olive', 'grove', 'cypress']) {
    const sprays = Array.from({ length: 91 }, (_, i) => spray(i));
    const tips = shoots(sprays, species, true);
    const { bladeUV, position, normal, shelter, uv } = tips.attributes;
    const point = (i) => new THREE.Vector3().fromBufferAttribute(position, i);
    assert.ok(tips.index.count / 3 < 14000);
    assert.ok(tips.index.array.every((x) => x < position.count));
    assert.ok(shelter.array.every((v) => v === 21));
    let leaves = 0;
    const stems = new Set();
    for (let i = 0; i < position.count; i += 1) {
      assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-5);
      if (bladeUV.getY(i) !== 1) continue;
      const rows = species === 'cypress' ? (bladeUV.getY(i - 3) < .5 ? 1 : 2) : 3;
      const base = i - 3 * rows - 1;
      assert.equal(bladeUV.getY(base), 0);
      for (let row = base + 1; row < i; row += 3) {
        const center = point(row + 1).lerp(point(row + 2), .5);
        assert.ok(center.distanceTo(point(row)) > 1e-5);
      }
      if (species !== 'cypress') {
        assert.ok(uv.getY(base - 1) > .5);
        const stem = point(base - 4).add(point(base - 3)).add(point(base - 2)).divideScalar(3);
        stems.add(stem.toArray().map((x) => x.toFixed(5)).join());
        assert.ok(point(base - 1).equals(point(base)));
      }
      leaves += 1;
    }
    assert.ok(leaves > 450);
    if (species === 'olive') assert.ok(Math.abs(stems.size - leaves * .5) < 3);
    if (species === 'grove') assert.equal(stems.size, leaves);
  }
});

test('A near tie keeps the same twig layer across repacked source indices', () => {
  const scene = new THREE.Scene();
  const crown = new THREE.SphereGeometry(.5);
  registerTips(crown, [spray(0)], 'olive');
  const source = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial(), 5);
  const plant = (xs) => {
    xs.forEach((x, i) => source.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0)));
    source.computeBoundingSphere();
  };
  plant([-1, 0, 1, -4, 4]);
  const update = detailLayer(scene, source);
  const selected = (x) => {
    update(new THREE.Vector3(x, 0, 0), 50);
    const [tips] = scene.children;
    assert.equal(tips.count, 4);
    return Array.from({ length: 4 }, (_, i) => tips.instanceMatrix.array[16 * i + 12]);
  };
  assert.ok(selected(-.1).includes(-4));
  plant([0, -4, 1, -1, 4]);
  assert.ok(selected(.1).includes(-4));
  assert.ok(selected(.65).includes(4));
});
