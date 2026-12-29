import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import fishForm, { fishTypes } from '../src/fishForm.js';
import { shoals } from '../src/shoals.js';

function school() {
  const pool = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(19, 1.6);
  camera.position.set(54.47, -4.41, 294.55);
  camera.lookAt(57.4, -4.07, 287.8);
  const move = shoals(pool);
  function sample(t) {
    move(camera, t);
    const fish = new Map();
    const position = new THREE.Vector3();
    for (const m of pool.children) {
      const { gait } = m.geometry.attributes;
      for (let i = 0; i < m.count; i += 1) {
        const transform = new THREE.Matrix4();
        m.getMatrixAt(i, transform);
        const key = position.setFromMatrixPosition(transform).toArray().join('/');
        fish.set(key, { transform, mark: gait.getX(i), stroke: gait.getY(i), effort: gait.getZ(i) });
      }
    }
    return fish;
  }
  return { pool, camera, sample };
}

test('角膜頂點在接縫與中心具有連續法線，魚身與薄胸鰭共用兩批繪製', () => {
  for (const i of fishTypes.keys()) {
    for (const close of [true, false]) {
      const g = fishForm(i, close);
      const { position, region, normal } = g.attributes;
      const seen = new Map();
      let matches = 0;
      for (let j = 0; j < region.count; j += 1) {
        if (region.getX(j) !== 6) continue;
        if (Math.abs(region.getZ(j)) > 1e-6) continue;
        const key = [position.getZ(j) > 0, region.getY(j).toFixed(5)].join('/');
        const n = new THREE.Vector3().fromBufferAttribute(normal, j);
        assert.ok(Math.abs(n.length() - 1) < 1e-5);
        if (seen.has(key)) {
          assert.ok(n.distanceTo(seen.get(key)) < 1e-5);
          matches += 1;
        }
        seen.set(key, n);
      }
      assert.ok(matches > 8);
      assert.deepEqual(g.groups.map((part) => part.materialIndex), [0, 1]);
      assert.equal(g.groups[0].count + g.groups[1].count, g.index.count);
    }
  }
});

test('魚群以絕對時間重建個別尾擺，鏡頭離開後回到原時刻位置不漂移', () => {
  const { camera, sample } = school();
  const initial = sample(3.2);
  const strokes = new Map([...initial.values()].map((f) => [f.mark, f.stroke]));
  const later = sample(3.25);
  const differences = [];
  for (const f of later.values()) {
    if (strokes.has(f.mark)) differences.push(f.stroke - strokes.get(f.mark));
  }
  assert.ok(differences.length > 20 && Math.min(...differences) > 0);
  assert.ok(Math.max(...differences) - Math.min(...differences) > .1);
  const eye = camera.position.clone();
  camera.position.x += 75;
  sample(62);
  camera.position.copy(eye);
  assert.deepEqual(sample(3.2), initial);
});

test('水下窄視角省略視野外魚群，折射仍保留邊界外的魚', () => {
  const { pool, camera, sample } = school();
  pool.userData.throughSurface = true;
  const expanded = sample(0);
  pool.userData.throughSurface = false;
  const cropped = sample(0);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  let visible = 0;
  for (const [key, f] of expanded) {
    const sphere = new THREE.Sphere(new THREE.Vector3(), .61).applyMatrix4(f.transform);
    if (!frustum.intersectsSphere(sphere)) continue;
    assert.ok(cropped.has(key));
    visible += 1;
  }
  assert.ok(visible > 20 && cropped.size < expanded.size);
});
