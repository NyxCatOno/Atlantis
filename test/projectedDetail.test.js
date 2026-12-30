import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import blockLibrary from '../src/chamfer.js';
import visibility from '../src/visibility.js';
import { projectedShape } from '../src/projectedDetail.js';

const origin = new THREE.Vector3();
function instance(shape, distance) {
  const mesh = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial(), 1);
  mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -distance));
  return mesh;
}

test('細密飾物的遠景索引共用原頂點、法線及 UV，近景和主像不降階', () => {
  const shape = new THREE.SphereGeometry(1, 64, 64);
  const mesh = instance(shape, 1100);
  const far = projectedShape(shape, mesh, origin, 1000);
  assert.ok(far.index.count > 0 && far.index.count < shape.index.count / 2);
  for (const key of ['position', 'normal', 'uv']) {
    assert.equal(far.attributes[key], shape.attributes[key]);
  }
  assert.equal(projectedShape(shape, mesh, origin, 1000), far);
  assert.equal(projectedShape(shape, instance(shape, 5), origin, 1000), shape);
  shape.userData.statuary = true;
  assert.equal(projectedShape(shape, mesh, origin, 1000), shape);
});

test('距離很遠的陶器僅減少角向樣本，器口、瓶頸及底緣仍取原始剖面', () => {
  const profile = [new THREE.Vector2(.22, 0), new THREE.Vector2(.35, .1),
    new THREE.Vector2(.12, .5), new THREE.Vector2(.17, .55)];
  const shape = new THREE.LatheGeometry(profile, 64);
  const far = projectedShape(shape, instance(shape, 400), origin, 1000);
  assert.ok(far.index.count < shape.index.count / 2);
  assert.equal(new Set(far.index.array.map((i) => i % profile.length)).size, profile.length);
});

test('細柱保留上下端面，近景、變焦、4K 拍照優先保留完整柱身及倒角', () => {
  const scene = new THREE.Scene();
  const cylinder = new THREE.CylinderGeometry(.6, 1, 1, 32);
  cylinder.userData.roundShaft = true;
  const chamfer = blockLibrary()(.6, 1, .6, .025);
  const column = instance(cylinder, 370);
  const stone = instance(chamfer, 370);
  column.setMatrixAt(0, new THREE.Matrix4().makeScale(.2, 3.5, .2).setPosition(0, 0, -370));
  stone.setMatrixAt(0, new THREE.Matrix4().makeScale(.6, 1, .6).setPosition(.5, 0, -370));
  for (const mesh of [column, stone]) {
    mesh.setColorAt(0, new THREE.Color(.3, .4, .5));
    mesh.userData.staticBatch = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
  const matrices = column.instanceMatrix.array.slice();
  const colours = column.instanceColor.array.slice();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9);
  const update = visibility(scene);
  const draw = (height, fov = 60) => {
    camera.userData.rasterWidth = height * 16 / 9;
    camera.userData.rasterHeight = height;
    update(camera.position, fov, 100, camera);
  };
  draw(1080);
  const proxy = column.geometry;
  assert.ok(proxy.index.count < cylinder.index.count);
  assert.equal(stone.geometry.index.count, 36);
  const { normal } = proxy.attributes;
  const caps = new Set(proxy.index.array.filter((i) => Math.abs(normal.getY(i)) === 1)
    .map((i) => 1 + normal.getY(i)));
  assert.equal(caps.size, 2);
  draw(1080, 3);
  assert.equal(column.geometry, cylinder);
  assert.equal(stone.geometry, chamfer);
  draw(1080);
  assert.equal(column.geometry, proxy);
  draw(2160);
  assert.equal(column.geometry, cylinder);
  assert.equal(stone.geometry, chamfer);
  draw(1080);
  camera.position.z = -369;
  draw(1080);
  assert.equal(column.geometry, cylinder);
  assert.equal(stone.geometry, chamfer);
  assert.deepEqual(column.instanceMatrix.array, matrices);
  assert.deepEqual(column.instanceColor.array, colours);
});
