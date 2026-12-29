import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import nightFires, { hearths } from '../src/nightFires.js';
import clearBrazierLeaves, { gardenHedge } from '../src/brazierClearance.js';
import { skyTime } from '../src/day.js';

test('碼頭和庭園的炭床、腳架與原燈位對齊，白天可見且不點火，離場後剔除', () => {
  const scene = new THREE.Scene();
  const bronze = new THREE.MeshStandardMaterial();
  const b = { batches: [], mats: { bronze, gold: bronze } };
  const lamps = hearths(b);
  const advance = nightFires(scene, b);
  const flame = scene.getObjectByName('王城火焰');
  const coal = scene.getObjectByName('火盆餘燼');
  const stand = scene.getObjectByName('火盆曲腳與銅耳');
  const camera = new THREE.PerspectiveCamera();
  const transform = new THREE.Matrix4();
  const center = new THREE.Vector3();
  const aligns = (mesh, pos) => {
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, transform);
      if (center.setFromMatrixPosition(transform).distanceToSquared(pos) < 1e-6) return true;
    }
    return false;
  };
  assert.equal(flame.count, lamps.length);
  assert.equal(coal.material.transparent, false);
  assert.equal(coal.geometry.attributes.fiber.count, coal.geometry.attributes.position.count);
  assert.ok(coal.geometry.attributes.position.array.every(Number.isFinite));
  for (const base of [2.265, 12.81, 13.08, 14.58]) {
    const lamp = lamps.find((p) => p.y === base);
    const bed = { ...lamp, y: lamp.y + .449 * lamp.holder };
    camera.position.copy(lamp);
    advance(camera, 1, skyTime(11));
    assert.ok(stand.visible && coal.visible);
    assert.ok(aligns(stand, lamp) && aligns(coal, bed) && aligns(flame, bed));
    assert.equal(flame.parent.visible, false);
    const version = coal.instanceMatrix.version;
    advance(camera, 2, skyTime(21));
    assert.equal(flame.parent.visible, true);
    assert.equal(coal.instanceMatrix.version, version);
    assert.ok(aligns(stand, lamp) && aligns(coal, bed));
  }
  camera.position.set(0, 427, 0);
  advance(camera, 3, skyTime(21));
  assert.ok(!stand.visible && !coal.visible);
});

test('只修剪火盆周邊的綠籬，避開火焰的枝葉保持尺寸及植株總數', () => {
  let trimmed;
  let untouched;
  const b = {
    add(name, geo) { trimmed = geo; },
    box(name, ...dims) { untouched = dims; },
  };
  gardenHedge(b, 52, 13.03, 196.46, 33.75, 1);
  assert.deepEqual(untouched, [52, 13.03, 196.46, 33.75, .55, 1]);
  gardenHedge(b, 52, 13.03, 219.54, 33.75, 1);
  const { position } = trimmed.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const dx = 52 + position.getX(i) * 33.75 - 53.3;
    const dz = 219.54 + position.getZ(i) - 220.06;
    assert.ok(Math.hypot(dx, dz) > .405);
    if (Math.abs(dx - 2) < .65) assert.equal(Math.abs(position.getZ(i)), .5);
  }
  const entries = [53.3, 54.11].map((x) => ({
    x, z: 220, variety: 0, transform: new THREE.Matrix4().makeTranslation(x, 13, 220),
  }));
  const cells = [{ u: 48, v: 224, entries }];
  const meshes = [{ geometry: new THREE.BoxGeometry(.1, .1, .1) }];
  clearBrazierLeaves(cells, [meshes]);
  assert.equal(entries.length, 2);
  assert.ok(entries[0].z < 219.8);
  assert.equal(entries[0].transform.elements[14], entries[0].z);
  assert.equal(entries[0].transform.determinant(), 1);
  assert.equal(entries[1].z, 220);
});
