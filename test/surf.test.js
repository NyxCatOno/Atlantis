import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { seaEdge } from '../src/tide.js';
import { nearSpray, sprayGeometry } from '../src/surf.js';
import { breakwater } from '../src/breakwater.js';
import { breakwaterDistance } from '../src/navigation.js';
import { harbourWorks } from '../src/seaDefences.js';

test('Shoreline at half a texel interpolates to zero on both sides of a headland', () => {
  const terrain = new THREE.BufferGeometry();
  const points = [];
  for (const [y, z] of [[-8, 6340], [8, 6404], [-8, 6468]]) {
    points.push(640, y, z, 820, y, z);
  }
  terrain.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  terrain.setIndex([0, 2, 1, 2, 3, 1, 2, 4, 3, 4, 5, 3]);
  const atlas = seaEdge(terrain);
  const { data, width } = atlas.image;
  function at(x, z) {
    const offset = 2 * ((1 + (z - 5952) / 8) * width + (width - 1) / 2 + x / 4);
    return (data[offset] * 256 + data[offset + 1] - 32768) / 128;
  }
  for (const x of [698, 782]) {
    assert.equal(at(x, 6368), 4);
    assert.equal(at(x, 6376), -4);
    assert.equal(at(x, 6432), -4);
    assert.equal(at(x, 6440), 4);
  }
  atlas.dispose();
  terrain.dispose();
});

test('Both breakwaters release spray from the stone face, outside the channel', () => {
  const geometry = sprayGeometry();
  const { position, launch } = geometry.attributes;
  assert.equal(position.count, launch.count);
  const sides = new Set();
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    sides.add(Math.sign(x));
    assert.ok(Math.abs(x) > 130);
    assert.ok(Math.abs(breakwaterDistance(x, z)) < .09);
    assert.ok(Math.abs(Math.hypot(launch.getX(i), launch.getY(i)) - 1) < 1e-6);
  }
  assert.equal(sides.size, 2);
  geometry.dispose();
});

test('Spray only draws in a nearby surface view on medium quality or higher', () => {
  const { centerX, headZ } = breakwater;
  function visible(percent, y, z = headZ, water = true) {
    return nearSpray({ position: { x: centerX, y, z }, userData: { quality: { percent } } }, water);
  }
  assert.ok(visible(50, 8));
  assert.ok(visible(100, 12));
  assert.ok(!visible(0, 8));
  assert.ok(!visible(25, 8));
  assert.ok(!visible(50, -.4));
  assert.ok(!visible(100, 6, 1440));
  assert.ok(!visible(100, 6, headZ, false));
  assert.ok(!visible(100, 180));
});

test('Interlocking beacon courses stay inside the swim clearance', () => {
  const { beaconFoot } = harbourWorks({});
  const { position } = beaconFoot.attributes;
  assert.ok(beaconFoot.userData.detailDistance < 200);
  assert.ok(beaconFoot.index.count / 3 < 3600);
  for (let i = 0; i < position.count; i += 1) {
    const r = Math.hypot(position.getX(i), position.getZ(i));
    assert.ok(Math.abs(r - breakwater.radius) < .29);
  }
});
