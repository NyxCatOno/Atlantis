import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import groundCover from '../src/groundCover.js';

test('樹下草叢依實際旋轉植穴取樣，收起遠景後返回仍在原位', () => {
  const grass = new THREE.MeshStandardMaterial();
  const scene = new THREE.Scene();
  const b = { scene, batches: [], mats: { grass } };
  const tick = groundCover(b);
  const plots = [new THREE.BoxGeometry(), new THREE.CylinderGeometry(), new THREE.CircleGeometry()];
  const point = new THREE.Vector3();
  const model = new THREE.Matrix4();
  const local = plots.map((geometry, index) => {
    const bed = new THREE.InstancedMesh(geometry, grass, 1);
    const size = index ? new THREE.Vector3(2, .1, 2) : new THREE.Vector3(5, .1, 9);
    const matrix = new THREE.Matrix4().makeRotationY(1.221).scale(size).setPosition(index * 10, 12, 0);
    bed.setMatrixAt(0, matrix);
    b.batches.push(bed);
    return matrix.invert();
  });
  const position = new THREE.Vector3(10, 13, 1);
  tick({ position });
  const root = scene.getObjectByName('樹下短草');
  const total = [0, 0, 0];
  const original = root.children.map((draw) => {
    assert.ok(draw.count <= draw.instanceMatrix.count);
    for (let i = 0; i < draw.count; i += 1) {
      draw.getMatrixAt(i, model);
      const index = Math.round(model.elements[12] / 10);
      total[index] += 1;
      model.premultiply(local[index]);
      const { position: vertices } = draw.geometry.attributes;
      for (let k = 0; k < vertices.count; k += 1) {
        point.fromBufferAttribute(vertices, k).applyMatrix4(model);
        if (index) assert.ok(Math.hypot(point.x, point.z) <= (index === 1 ? 1 : .89));
        else assert.ok(Math.max(Math.abs(point.x), Math.abs(point.z)) < .5);
      }
    }
    return draw.instanceMatrix.array.slice(0, draw.count * 16);
  });
  assert.ok(total.every((v) => v > 0));
  tick({ position: new THREE.Vector3(0, 185, 0) });
  assert.equal(root.visible, false);
  tick({ position });
  root.children.forEach((mesh, i) => {
    assert.deepEqual(mesh.instanceMatrix.array.slice(0, mesh.count * 16), original[i]);
  });
});
