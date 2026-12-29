import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import eyeFocus from '../src/eyeFocus.js';
import { rig } from '../src/peopleMesh.js';

const looks = {
  traits: new THREE.Vector4(0, 0, 0, .02961),
  profile: new THREE.Vector4(0, 0, 0, 0),
  body: new THREE.Vector4(0, 0, 0, 0),
};

test('近眼焦平面跟隨轉頭、身高和相機姿勢，眨眼不改變焦距', () => {
  const focus = eyeFocus();
  const camera = new THREE.PerspectiveCamera(33, 16 / 9, .05, 100);
  const person = rig(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  for (const angle of [-.37, .33]) {
    const scale = 1.08;
    person.scale.setScalar(scale);
    person.skeleton.bones[2].rotation.y = angle;
    person.position.set(4, 3, 7);
    person.rotation.y = Math.PI / 2;
    camera.position.set(5, 3 + 1.6265 * scale, 7);
    camera.rotation.y = Math.PI / 2;
    camera.updateMatrixWorld();
    focus.begin(camera);
    focus.consider(camera, person, looks, 1);
    const point = camera.userData.eyeFocus.clone();
    const depth = .008 + Math.cos(angle) * (.0977 - .008) + Math.abs(Math.sin(angle)) * .02961;
    assert.ok(Math.abs(point.z - (1 - depth * scale)) < 1e-6);
    assert.ok(point.w === 1 && Math.abs(point.y - .5) < 1e-6);
    person.skeleton.bones[13].rotation.x = .482;
    focus.begin(camera);
    focus.consider(camera, person, looks, 1);
    assert.deepEqual(camera.userData.eyeFocus, point);
    person.skeleton.bones[13].rotation.x = 0;
  }
});

test('背影、畫面外的臉和無人鏡頭不沿用焦點，多人出現優先採用清楚的臉', () => {
  const focus = eyeFocus();
  const camera = new THREE.PerspectiveCamera(30, 1, .05, 100);
  const person = rig(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  camera.position.set(0, 1.6265, 1);
  camera.updateMatrixWorld();
  focus.begin(camera);
  const point = camera.userData.eyeFocus;
  person.rotation.y = Math.PI;
  focus.consider(camera, person, looks, 1);
  assert.equal(point.w, 0);
  person.rotation.y = 0;
  person.position.x = .45;
  focus.consider(camera, person, looks, 1);
  assert.equal(point.w, 0);
  person.position.x = 0;
  focus.consider(camera, person, looks, .91);
  person.position.z = -.3;
  focus.consider(camera, person, looks, .62);
  assert.equal(point.w, .91);
  assert.ok(Math.abs(point.z - .9023) < 1e-6);
  focus.begin(camera);
  assert.equal(point.w, 0);
});
