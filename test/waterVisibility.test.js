import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import waterVisibility from '../src/waterVisibility.js';

function setup() {
  let available = false;
  const log = [];
  const camera = new THREE.PerspectiveCamera(60, 16 / 9);
  camera.position.y = 32;
  camera.updateMatrixWorld();
  const gl = {
    drawingBufferHeight: 1080,
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    getQuery: () => null,
    createQuery: () => ({}),
    beginQuery() { log.push('begin'); },
    endQuery() { log.push('end'); },
    deleteQuery() { log.push('delete'); },
    getQueryParameter(query, key) {
      if (key === 1) return available;
      assert.ok(available, '不可在結果未送達時讀取');
      return false;
    },
  };
  const renderer = {
    autoClear: true,
    getContext: () => gl,
    render(mesh) {
      assert.equal(this.autoClear, false);
      assert.equal(mesh.material.colorWrite, false);
      assert.equal(mesh.material.depthWrite, false);
      assert.ok(mesh.position.y > 1);
      log.push('draw');
    },
  };
  const probe = waterVisibility(renderer);
  return { probe, camera, log, renderer, ready() { available = true; } };
}

test('只在水面確定看不見時省略倒影，平移、改焦或降至水邊立即恢復', () => {
  const { camera, log, probe, ready } = setup();
  assert.equal(probe.sample(camera, true), false);
  assert.equal(probe.sample(camera, false), false);
  ready();
  assert.equal(probe.sample(camera, false), true);
  assert.deepEqual(log, ['begin', 'draw', 'end', 'delete']);
  camera.position.x += .02;
  camera.updateMatrixWorld();
  assert.equal(probe.sample(camera, false), false);
  probe.sample(camera, true);
  assert.equal(probe.sample(camera, false), true);
  camera.fov -= 1;
  assert.equal(probe.sample(camera, false), false);
  probe.sample(camera, true);
  camera.position.y = .8;
  assert.equal(probe.sample(camera, false), false);
  assert.equal(log.at(-1), 'delete');
});

test('測試水面時即使繪製失敗也結束查詢，恢復原繪製狀態', () => {
  const { camera, log, renderer, probe } = setup();
  renderer.render = () => { throw new Error('interrupted'); };
  assert.throws(() => probe.sample(camera, true), /interrupted/);
  assert.ok(renderer.autoClear);
  probe.reset();
  assert.deepEqual(log, ['begin', 'end', 'delete']);
});
