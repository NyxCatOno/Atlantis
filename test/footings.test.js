import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import footings, { collectBases } from '../src/footings.js';
import { jar } from '../src/streetJars.js';
import visibility from '../src/visibility.js';

function batch(geometry, points) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial(), points.length);
  points.forEach(([x, y, z, w, h, d, yaw = 0, tilt = 0], i) => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ'));
    mesh.setMatrixAt(i, m.scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z));
  });
  return mesh;
}

test('wall contact respects the ground plane, yaw, canals and the nearest edge of a quay', () => {
  const walls = batch(new THREE.BoxGeometry(), [
    [11, 12.28, 430, .36, .56, .48, .714],
    [12, 12.26, 430, 1, .52, .6, 0, .07],
    [12, 12.34, 430, 1, .52, .6],
    ...[249, 330, 749, 906, 1100, 1410].map((z) => [0, 12.5, z, 7, 1, 3]),
  ]);
  const bases = collectBases([walls]);
  assert.equal(bases.length, 1);
  const [base] = bases;
  assert.equal(base.round, false);
  assert.equal(base.y, 12);
  assert.ok(Math.abs(base.yaw - .714) < 1e-6);
  assert.ok(Math.abs(base.w - .18) < 1e-6);
  assert.ok(Math.abs(base.d - .24) < 1e-6);
});

test('round feet follow a vessel between detail cells without taking its belly radius', () => {
  const batches = [batch(jar(true, true), [
    [1, 12, 430, .7, .86, .7],
    [1, 12.88, 800, .47, .35, .47],
    [115, 12, 1450, .8, .8, .8],
  ])];
  const bases = collectBases(batches);
  assert.equal(bases.length, 3);
  assert.ok(bases[1].margin <= .061);
  const mesh = footings(batches);
  assert.equal(mesh.castShadow, false);
  assert.equal(mesh.material.depthWrite, false);
  const scene = new THREE.Scene();
  scene.add(mesh);
  const update = visibility(scene);
  const profile = new THREE.Color();
  for (const [z, width] of [[430, .7], [800, .47], [430, .7]]) {
    update(new THREE.Vector3(1, 14, z), 55);
    assert.equal(mesh.count, 1);
    mesh.getColorAt(0, profile);
    assert.ok(Math.abs(profile.r - width * .186) < .00001);
    assert.ok(profile.b < 0);
  }
});
