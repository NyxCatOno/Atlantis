import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { capRoof, roofPlan } from '../src/ridgeTiles.js';

test('ridge and vent are repeatable and fitted to the actual plane of the pan tiles', () => {
  const profiles = new Set();
  let vents = 0;
  for (let i = 0; i < 200; i += 1) {
    const d = 9 + i * .041;
    const w = d + i % 7;
    const h = d * (.128 + (i % 15) * .01);
    const plan = roofPlan(w, d, h);
    const { x, y, z, offset, ridge, vent } = plan;
    profiles.add(ridge);
    assert.deepEqual(plan, roofPlan(w, d, h));
    const side = Math.sign(z - d * offset);
    const t = (z / d - offset) / (side * .5 - offset);
    const span = (ridge * (1 - t) + .5 * t) * w;
    assert.ok(Math.abs(x) + .62 < span);
    assert.ok(Math.abs(y - h * (1 - t)) < 1e-10);
    if (vent) {
      vents += 1;
      assert.ok(Math.abs(z) + .55 < .5 * d);
    }
  }
  assert.equal(profiles.size, 4);
  assert.ok(vents > 25 && vents < 110);
  assert.equal(roofPlan(8, 6, 1.2).vent, false);
});

test('all four hip covers reach the eaves and either end of the roof ridge', () => {
  const w = 20.387;
  const d = 15.322;
  const h = 3.006;
  const plan = roofPlan(w, d, h);
  const pieces = [];
  capRoof({ add(...args) { pieces.push(args); } }, plan, w, d, h);
  assert.equal(pieces.length, plan.vent ? 8 : 5);
  const endpoints = [];
  for (const [, geometry, x, y, z, yaw, tilt, roll, , length] of pieces.slice(0, 5)) {
    const mid = new THREE.Vector3(x, y - .024, z);
    const axis = new THREE.Vector3(0, (length - .14) / 2, 0)
      .applyEuler(new THREE.Euler(tilt, yaw, roll, 'YXZ'));
    endpoints.push(mid.clone().sub(axis), mid.add(axis));
    assert.ok(geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(geometry.userData.distant.index.count < geometry.index.count);
  }
  function joins(x, y, z) {
    const p = new THREE.Vector3(x, y, z);
    return endpoints.filter((a) => a.distanceTo(p) < 1e-6).length;
  }
  for (const side of [-1, 1]) {
    assert.equal(joins(side * w * plan.ridge, h, plan.offset * d), 3);
    for (const end of [-1, 1]) assert.equal(joins(side * w / 2, 0, end * d / 2), 1);
  }
});
