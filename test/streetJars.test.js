import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { burnish } from '../src/marketFinish.js';
import streetJars from '../src/streetJars.js';
import visibility from '../src/visibility.js';
import { createWalk } from '../src/walking.js';

function shop() {
  const scene = new THREE.Scene();
  const glaze = burnish(new THREE.Texture(), new THREE.Texture());
  const mats = { glaze };
  const add = (material, geometry, x, y, z, yaw, rx, rz, w, h, d) => {
    const mesh = new THREE.InstancedMesh(geometry, material, 3);
    [-140, 0, 140].forEach((offset, i) => {
      const matrix = new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(w, h, d));
      mesh.setMatrixAt(i, matrix.setPosition(x, 12 + y, z + offset));
      mesh.setColorAt(i, new THREE.Color(1,1,1));
    });
    mesh.computeBoundingSphere();
    scene.add(mesh);
  };
  const pot = streetJars({ mats, add }, glaze);
  pot(0, 0, 1);
  pot(2, 0, 1, true);
  return { scene, mats, batches: [...scene.children] };
}

test('素甕和彩甕與東市共用陶衣圖集，近遠兩層都貼地且不超出原本半徑', () => {
  const { batches, mats } = shop();
  assert.equal(batches.length, 2);
  for (const { geometry, count, material } of batches) {
    assert.equal(count, 3);
    assert.equal(material.map, mats.glaze.map);
    assert.notEqual(material, mats.glaze);
    assert.equal(geometry.type, 'LatheGeometry');
    const low = geometry.userData.distant;
    assert.ok(low.index.count / 3 <= 288);
    for (const shape of [geometry, low]) {
      const { position, uv } = shape.attributes;
      let base = Infinity;
      let radius = 0;
      let top = 0;
      for (let j = 0; j < position.count; j += 1) {
        base = Math.min(base, position.getY(j));
        top = Math.max(top, position.getY(j));
        radius = Math.max(radius, Math.hypot(position.getX(j), position.getZ(j)));
        assert.ok(uv.getY(j) > 0 && uv.getY(j) < 1);
      }
      assert.equal(base, 0);
      assert.ok(Math.abs(radius - .41) < .0001);
      assert.ok(Math.abs(top - 1) < .002);
    }
  }
});

test('街市甕的碰撞半徑維持 41 公分，移動相機時鄰近與遠景實例交接不重疊', () => {
  const { scene, batches } = shop();
  const walk = createWalk(batches);
  const update = visibility(scene);
  const camera = new THREE.Vector3();
  for (const z of [0, -140, 140, 0]) {
    update(camera.set(0, 13.75, z), 55);
    const jars = scene.children.filter((mesh) => mesh.visible);
    const shown = jars.reduce((sum, mesh) => sum + mesh.count, 0);
    assert.equal(shown, 6);
    for (const mesh of batches) {
      assert.equal(mesh.count, 1);
      assert.equal(mesh.instanceMatrix.array[14], z);
      const x = mesh.instanceMatrix.array[12];
      assert.equal(walk.obstructed(x + .409, 12, z, 0), true);
      assert.equal(walk.obstructed(x + .411, 12, z, 0), false);
    }
  }
  update(camera.set(0, 186, 140), 55);
  assert.ok(batches.every((mesh) => !mesh.visible));
});
