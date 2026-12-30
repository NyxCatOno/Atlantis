import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import coastalView from '../src/coastalView.js';

function setup() {
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, .1, 4000);
  camera.position.set(0, 50, 0);
  camera.updateMatrixWorld();
  const source = new THREE.BufferGeometry();
  const positions = [];
  const indices = [];
  // 依序為視野外、主視圖內、水鏡內、畫面後方及尾段不滿整組的三角形。
  for (const [x, y, z] of [[350, 50, -100], [0, 50, -100], [0, -50, -100],
    [0, 50, 100], [3, 50, -99]]) {
    const n = positions.length / 3;
    positions.push(x - 1, y, z, x + 1, y, z, x, y + 1, z);
    for (let j = 0; j < (n === 12 ? 1 : 96); j += 1) indices.push(n, n + 1, n + 2);
  }
  source.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  source.setIndex(indices);
  const terrain = new THREE.Mesh(source, new THREE.MeshBasicMaterial());
  const view = coastalView(terrain);
  const read = () => {
    const { attributes, index, drawRange } = terrain.geometry;
    assert.equal(attributes.position, source.attributes.position);
    return index.array.slice(0, drawRange.count);
  };
  return { source, camera, terrain, view, read };
}

test('地形只選擇可能落在主畫面或水鏡的原面，保留面序與尾段，轉身後換回', () => {
  const { source, camera, terrain, view, read } = setup();
  const initial = view(camera, read);
  const full = [...source.index.array];
  assert.deepEqual([...initial], [...full.slice(288, 864), ...full.slice(-3)]);
  const version = view(camera, () => terrain.geometry.index.version);
  camera.projectionMatrix.elements[8] += .0005;
  assert.equal(view(camera, () => terrain.geometry.index.version), version);
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  assert.deepEqual([...view(camera, read)], full.slice(864, 1152));
  camera.rotation.y = 0;
  camera.updateMatrixWorld();
  assert.deepEqual(view(camera, read), initial);
  assert.equal(terrain.geometry, source);
});

test('地形切換不污染 4K 原網格、效能模式或繪製中斷後的碰撞索引', () => {
  const { source, camera, terrain, view } = setup();
  assert.throws(() => view(camera, () => { throw new Error('interrupted'); }), /interrupted/);
  assert.equal(terrain.geometry, source);
  camera.userData.rasterHeight = 2160;
  assert.equal(view(camera, () => terrain.geometry), source);
  camera.userData.rasterHeight = 1080;
  const alternative = new THREE.BufferGeometry();
  terrain.geometry = alternative;
  assert.equal(view(camera, () => terrain.geometry), alternative);
  assert.equal(terrain.geometry, alternative);
});

test('第一幀整片海岸在身後時不提交地形，轉向後立刻取回完整索引', () => {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, .1, 4000);
  const source = new THREE.PlaneGeometry(12, 12).translate(0, 0, 200);
  const land = new THREE.Mesh(source);
  const render = coastalView(land);
  const count = () => land.geometry.drawRange.count;
  assert.equal(render(camera, count), 0);
  camera.rotateY(Math.PI);
  camera.updateMatrixWorld();
  assert.equal(render(camera, count), source.index.count);
  assert.equal(land.geometry, source);
});
