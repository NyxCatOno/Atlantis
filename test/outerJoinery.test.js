import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import joinery, { openings } from '../src/outerJoinery.js';

test('外城民宅的門不會開到頂層、側牆或牆角外，窗臺均在過樑下方', () => {
  for (let i = 1; i < 788; i += 1) {
    const width = 8 + 19 * Math.abs(Math.sin(i));
    const height = 4 + 21 * Math.abs(Math.cos(1.3 * i));
    const upper = i % 3 === 0;
    const front = i % 2 === 0;
    let doors = 0;
    openings(width, height, (i * .72) % 1, (i * .31) % 1, front, upper, (u, low, top, r, door) => {
      assert.ok(top > low && low >= 0);
      assert.ok(top <= height * .806);
      assert.ok(Math.abs(u) + r < .477 * width);
      if (door) doors += 1;
    });
    assert.equal(doors, Number(front && !upper));
  }
});

test('海口門廊、陽臺織物和花甕的矩陣可逆，遠離後全部退出繪製', () => {
  const scene = new THREE.Scene();
  const clay = new THREE.MeshStandardMaterial();
  const fittings = joinery(scene, {
    streetware: clay, marketDye0: clay, marketDye1: clay, marketDye2: clay,
  });
  const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), clay, 5);
  for (let i = 0; i < batch.count; i += 1) {
    const matrix = new THREE.Matrix4().makeRotationY(-.13338124);
    matrix.scale(new THREE.Vector3(27.97166, 26.41902, 28.70034));
    batch.setMatrixAt(i, matrix.setPosition(212.84612 + 32 * i, 10.7, 6289.12256));
    batch.setColorAt(i, new THREE.Color(0xffffff));
  }
  fittings.register(batch, false);
  const original = batch.instanceMatrix.array.slice();
  const matrix = new THREE.Matrix4();
  fittings.update(new THREE.Vector3(207, 22, 6316));
  const drawn = new Set();
  scene.traverse((mesh) => {
    if (!mesh.isInstancedMesh || !mesh.visible) return;
    assert.ok(mesh.count > 0 && mesh.count <= mesh.instanceMatrix.count);
    drawn.add(mesh.name);
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      assert.ok(matrix.elements.every(Number.isFinite));
      assert.ok(matrix.determinant() > 1e-7, mesh.name);
    }
  });
  for (const label of ['外城木作', '外城石作', '外城花枝', '外城水甕', '外城晾布']) {
    assert.ok(drawn.has(label), label);
  }
  fittings.update(new THREE.Vector3(0, 1280, -1350));
  assert.deepEqual(batch.instanceMatrix.array, original);
  scene.traverse((mesh) => {
    if (mesh.isInstancedMesh) assert.ok(!mesh.visible && mesh.count === 0);
  });
});
