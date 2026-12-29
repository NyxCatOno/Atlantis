import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import secondaryView from '../src/secondaryView.js';

test('倒影與投影沿用人物姿勢，主相機保留全部細節，繪製中斷仍恢復原始網格', () => {
  const scene = new THREE.Scene();
  const people = new THREE.Group();
  people.name = '行人';
  const detail = new THREE.BoxGeometry();
  const proxy = new THREE.SphereGeometry();
  const actor = new THREE.Mesh(detail);
  actor.userData.silhouette = proxy;
  people.add(actor);
  const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(), undefined, 1);
  wall.geometry.userData.distant = proxy;
  const original = wall.geometry;
  const inlay = new THREE.InstancedMesh(new THREE.BoxGeometry(), undefined, 1);
  inlay.name = '石嵌飾';
  scene.add(people, wall, inlay);
  secondaryView(scene);
  scene.userData.withSilhouettes(() => {
    assert.equal(actor.geometry, proxy);
    assert.equal(wall.geometry, original);
    assert.ok(inlay.visible);
  });
  assert.equal(actor.geometry, detail);
  assert.throws(() => scene.userData.withSilhouettes(() => {
    assert.equal(actor.geometry, proxy);
    assert.equal(wall.geometry, proxy);
    assert.ok(!inlay.visible);
    throw new Error('interrupted');
  }, 'floor'), /interrupted/);
  assert.equal(actor.geometry, detail);
  assert.equal(wall.geometry, original);
  assert.ok(inlay.visible);
});
