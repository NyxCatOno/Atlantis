import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import forestFrustum from '../src/forestFrustum.js';

function forest(points) {
  const batch = new THREE.InstancedMesh(new THREE.PlaneGeometry(),
    new THREE.MeshLambertMaterial(), points.length);
  points.forEach(([x, z, w = 5], i) => {
    batch.setMatrixAt(i, new THREE.Matrix4().makeScale(w, 12, w).setPosition(x, 0, z));
  });
  return batch;
}

test('水鏡沿用外城樹冠淡出，保留岸邊、山林和過渡帶，矩陣順序不變', () => {
  const eye = new THREE.Vector3(0, 134, 0);
  const trees = forest([[0, 500], [0, 1500], [0, 6348], [0, 6349], [0, 8790], [0, 800]]);
  const original = trees.instanceMatrix.array.slice();
  const frustum = { intersectsSphere: () => true };
  assert.deepEqual(forestFrustum(trees, eye, frustum, false), { ranges: [], removed: 0 });
  assert.deepEqual(forestFrustum(trees, eye, frustum, true), { ranges: [1, 3], removed: 2 });
  assert.deepEqual(original, trees.instanceMatrix.array);
});

test('視錐外的連續山林實例合併成範圍，山區密度只檢查目前的實例數', () => {
  const trees = forest([[0, -7000], [7100, 1000], [7400, 1200], [7400, 1200, 20], [7000, 7000], [7100, 7100]]);
  const camera = new THREE.PerspectiveCamera(60, 1, .1, 20000);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  trees.count = 5;
  assert.deepEqual(forestFrustum(trees, camera.position, frustum, false), {
    ranges: [1, 3, 4, 5], removed: 3,
  });
});
