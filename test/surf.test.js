import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { fragmentSlots } from '../src/parcelLaunch.js';
import { seaEdge } from '../src/tide.js';
import {
  dropPhysics, nearSpray, spray, sprayFlight, sprayGeometry, updateSpray, waveSurface,
} from '../src/surf.js';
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

test('Adjacent splash sections share one edge and contain their release anchors', () => {
  const { centerX, headZ, radius } = breakwater;
  const group = spray({});
  for (const bank of group.children) {
    const [sheet] = bank.children;
    const { origin, launch } = sheet.geometry.attributes;
    const ends = new Map();
    for (let i = 0; i < origin.count; i += 1) {
      const arc = launch.getY(i);
      const start = launch.getZ(i);
      const end = launch.getW(i);
      assert.ok(end > start);
      if (ends.has(arc)) assert.equal(start, ends.get(arc));
      ends.set(arc, end);
      const dx = Math.abs(origin.getX(i)) - centerX;
      const dz = origin.getZ(i) - headZ;
      const distance = arc ? radius * Math.atan2(dx, dz) : -dz;
      assert.ok(distance >= start - .001 && distance <= end + .001);
    }
    assert.equal(ends.size, 2);
    assert.ok(ends.get(1) > .5 * Math.PI * radius);
    assert.ok(ends.get(0) > .85 * (headZ - breakwater.fromZ));
  }
});

test('Airborne drops have reproducible per-parcel seeds and a moving water surface', () => {
  const group = spray({});
  const second = spray({});
  for (const bank of group.children) {
    const [, drops] = bank.children;
    const twin = second.children.find((node) => node.userData.side === bank.userData.side).children[1];
    const { launch, origin } = drops.geometry.attributes;
    assert.deepEqual(origin.array, twin.geometry.attributes.origin.array);
    assert.deepEqual(launch.array, twin.geometry.attributes.launch.array);
    const seeds = new Set();
    for (let i = 0; i < launch.count; i += 1) {
      const seed = launch.getW(i);
      assert.ok(seed >= 0 && seed < 1);
      seeds.add(seed);
    }
    assert.ok(seeds.size > launch.count * .999);
    const { vertexShader } = drops.material;
    assert.ok(vertexShader.includes(sprayFlight));
    assert.ok(vertexShader.includes(waveSurface));
    assert.ok(vertexShader.includes(dropPhysics));
  }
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

test('Only the nearer jetty submits its sheet and velocity-stretched spray', () => {
  const time = { value: 1.22 };
  const normalSampler = { value: new THREE.Texture() };
  const distantSky = { value: new THREE.Texture() };
  const group = spray({ time, normalSampler, distantSky });
  const camera = new THREE.PerspectiveCamera();
  camera.userData.quality = { percent: 50 };
  const { centerX, headZ } = breakwater;
  for (const side of [-1, 1]) {
    camera.position.set(side * centerX, 1.3, headZ + 13);
    updateSpray(group, camera, true);
    const visible = [];
    group.traverseVisible((node) => {
      if (node.isMesh) visible.push(node);
    });
    assert.equal(visible.length, 2);
    const [sheet, drops] = visible;
    assert.equal(sheet.material.uniforms.normalSampler, normalSampler);
    assert.equal(sheet.material.uniforms.distantSky, distantSky);
    assert.equal(drops.material.uniforms.distantSky, distantSky);
    assert.ok(sheet.material.forceSinglePass);
    assert.ok(sheet.geometry.index.count > 100);
    assert.ok(sheet.geometry.instanceCount < 200);
    assert.equal(drops.geometry.index.count, 6);
    const regular = drops.geometry.attributes.origin.count - fragmentSlots;
    assert.ok(regular < 18000);
    assert.ok(drops.geometry.instanceCount > regular);
    assert.ok(sheet.renderOrder < drops.renderOrder);
    const viewport = { getCurrentViewport: (out) => out.set(0, 0, 911, 502) };
    drops.onBeforeRender(viewport);
    assert.equal(drops.material.uniforms.imageHeight.value, 502);
    for (const { material, geometry } of visible) {
      assert.equal(material.uniforms.time, time);
      assert.ok(!material.depthWrite);
      const { origin, launch } = geometry.attributes;
      assert.ok(origin.isInstancedBufferAttribute && launch.isInstancedBufferAttribute);
      assert.equal(origin.count, launch.count);
      assert.ok(geometry.instanceCount <= origin.count);
      if (geometry === sheet.geometry) assert.equal(origin.count, geometry.instanceCount);
      else {
        assert.equal(origin.getY(regular - 1), 0);
        assert.equal(origin.getY(regular), 1);
      }
      assert.ok(geometry.boundingSphere.radius < 64);
      for (let i = 0; i < origin.count; i += 1) {
        assert.ok(origin.getX(i) * side > 130);
      }
    }
  }
  camera.userData.quality.percent = 0;
  updateSpray(group, camera, true);
  assert.ok(!group.visible);
});
