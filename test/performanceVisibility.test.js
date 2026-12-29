import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import visibility from '../src/visibility.js';
import { distantSculpture, distantTerrain } from '../src/performanceGeometry.js';

function row(scene, positions, geometry = new THREE.BoxGeometry(), y = 10) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial(), positions.length);
  mesh.userData.staticBatch = true;
  positions.forEach(([z, scale], i) => {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(scale, scale, scale).setPosition(0, y, z));
    mesh.setColorAt(i, new THREE.Color(i / 8, .5, 1));
  });
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return mesh;
}

function instances(scene) {
  const records = [];
  for (const mesh of scene.children) {
    if (!mesh.visible) continue;
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      mesh.getColorAt(i, color);
      records.push([matrix.elements[14], color.r]);
    }
  }
  return records;
}

test('同一視角切換時，街區及單一攤位的小件會剔除再原色復原，房屋仍可見', () => {
  const scene = new THREE.Scene();
  row(scene, [[-6, .1], [-125, .1], [-245, 10]]);
  row(scene, [[-32, .05], [-4, .05]]);
  const camera = new THREE.PerspectiveCamera(60, 16 / 9);
  camera.position.y = 10;
  const update = visibility(scene);
  const draw = (performance) => {
    camera.userData.quality = { canopy: 0, performance };
    update(camera.position, camera.fov, 0, camera);
    return instances(scene);
  };
  const original = draw(false);
  for (let j = 0; j < 2; j += 1) {
    assert.deepEqual(draw(true), [[-6, 0], [-245, .25], [-4, .125]]);
    assert.deepEqual(draw(false), original);
  }
  camera.position.y = 750;
  assert.deepEqual(draw(true), [[-245, .25]]);
});

test('快速模式保留遠端海仙女及坐騎，近看時才切回原有精雕層', () => {
  const scene = new THREE.Scene();
  const portrait = new THREE.BoxGeometry();
  portrait.userData = { portrait: true, detailDistance: 95 };
  portrait.refine = () => new THREE.SphereGeometry();
  const rider = row(scene, [[-45, 1]], portrait, 52);
  const mount = new THREE.BoxGeometry();
  mount.userData = { statuary: true, detailDistance: 95 };
  row(scene, [[-31, .5], [-45, .5]], mount, 52);
  const camera = new THREE.PerspectiveCamera();
  camera.position.y = 52;
  camera.userData.quality = { performance: true };
  const update = visibility(scene);
  update(camera.position, camera.fov, 0, camera);
  assert.equal(instances(scene).length, 3);
  assert.equal(rider.geometry, portrait);
  camera.position.set(0, 52, -44);
  camera.userData.quality.performance = false;
  update(camera.position, camera.fov, 0, camera);
  assert.notEqual(rider.geometry, portrait);
  camera.userData.quality.performance = true;
  update(camera.position, camera.fov, 0, camera);
  assert.equal(rider.geometry, portrait);
});

test('殿外透過兩扇門看群像，街區快取命中時仍逐幀更新遮擋', () => {
  const scene = new THREE.Scene();
  const figures = [-7.5, 7.5].map((x) => {
    const geometry = new THREE.BoxGeometry();
    geometry.userData = { portrait: true, detailDistance: 95 };
    const mesh = row(scene, [[-21, 1]], geometry, 53);
    mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, 53, -21));
    mesh.computeBoundingSphere();
    return mesh;
  });
  const camera = new THREE.PerspectiveCamera();
  const update = visibility(scene);
  const visible = (x, z, fast = true) => {
    camera.position.set(x, 53, z);
    camera.userData.quality = { performance: fast };
    camera.lookAt(0, 53, -21);
    update(camera.position, camera.fov, 50, camera);
    return figures.map((mesh) => mesh.visible);
  };
  assert.deepEqual(visible(5, 29), [true, false]);
  assert.deepEqual(visible(3.15, 29), [true, true]);
  assert.deepEqual(visible(-5, -71), [false, true]);
  assert.deepEqual(visible(17, -21), [false, false]);
  assert.deepEqual(visible(0, 12), [true, true]);
  assert.deepEqual(visible(5, 29, false), [true, true]);
});

test('遠景地形保留運河缺口與雙岸，原始索引及雕像頂點不改寫', () => {
  const land = new THREE.RingGeometry(1755, 14300, 64, 8);
  const index = land.index.array;
  land.setIndex(Array.from(index.filter((v, i) => Math.floor(i / 6) % 64 !== 47)));
  const original = land.index.array.slice();
  const low = distantTerrain(land);
  assert.ok(low.index.count < land.index.count / 2);
  assert.deepEqual(land.index.array, original);
  for (let i = 0; i < low.index.count; i += 3) {
    const columns = Array.from(low.index.array.slice(i, i + 3), (v) => v % 65);
    assert.ok(Math.max(...columns) <= 47 || Math.min(...columns) >= 48);
  }
  for (let i = 0; i <= 8; i += 1) {
    assert.ok(low.index.array.includes(65 * i + 47));
    assert.ok(low.index.array.includes(65 * i + 48));
  }
  const cast = new THREE.SphereGeometry(1, 120, 110);
  const proxy = distantSculpture(cast);
  assert.ok(proxy.index.count < cast.index.count && proxy.index.count > 0);
  assert.equal(proxy.attributes.position, cast.attributes.position);
  assert.equal(proxy.attributes.normal, cast.attributes.normal);
});
