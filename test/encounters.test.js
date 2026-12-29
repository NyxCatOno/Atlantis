import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { spray, updateSpray } from '../src/surf.js';
import { launches } from '../src/parcelLaunch.js';
import sprayBurst from '../src/sprayBurst.js';

function bankView() {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(154.707, .732, 6383.023);
  camera.userData.quality = { percent: 50 };
  const time = { value: 0 };
  const group = spray({ time });
  const drops = group.children[1].children[1];
  const { collisionTable, hasCollisions } = group.userData.encounters.uniforms;
  const read = (t) => {
    time.value = t;
    updateSpray(group, camera, true);
    return collisionTable.value?.image.data;
  };
  return { camera, group, drops, read, collisionTable, hasCollisions };
}

test('A real jetty merger consumes one slot and retains the two incoming volumes and axis', () => {
  const { drops, read, collisionTable, hasCollisions } = bankView();
  const { attributes } = drops.geometry;
  const site = { x: 156, y: .61, z: 6384 };
  const events = sprayBurst(attributes, site, 8);
  const index = events.findIndex(({ row }) => row[11] === 2 && row[1] > .7 && row[7] > .018);
  assert.ok(index >= 0);
  const { time, slot } = events[index];
  const absorbed = events[index + 1];
  assert.equal(time, absorbed.time);
  const before = read(time - .001);
  assert.equal(before[slot * 16 + 11], 0);
  assert.equal(before[absorbed.slot * 16 + 11], 0);
  const data = read(time + .001);
  const start = slot * 16;
  assert.equal(data[start + 11], 2);
  assert.equal(data[absorbed.slot * 16 + 11], -1);
  assert.equal(drops.material.uniforms.collisionTable, collisionTable);
  assert.equal(hasCollisions.value, true);
  assert.ok(Math.abs(1 - Math.hypot(...data.slice(start + 12, start + 15))) < 1e-6);
  const seeds = launches(attributes, site, 5.5, 9);
  const volume = (i) => seeds.find((p) => p.id % attributes.origin.count === i
    && Math.abs(p.time - data[16 * i + 10]) < .001).diameter ** 3;
  const total = volume(slot) + volume(absorbed.slot);
  assert.ok(Math.abs(data[start + 7] ** 3 - total) < 1e-11);
  assert.ok(Math.abs(data[start + 15] - volume(absorbed.slot) / total) < 1e-6);
});

test('Seeking, changing bank and dropping to low power never carry a previous packet forward', () => {
  const { camera, read, collisionTable, hasCollisions } = bankView();
  const snapshot = read(8.34).slice();
  const { version } = collisionTable.value;
  read(8.34);
  assert.equal(collisionTable.value.version, version);
  read(8.93);
  assert.deepEqual(read(8.34), snapshot);
  camera.position.x *= -1;
  assert.notDeepEqual(read(8.34), snapshot);
  camera.position.x *= -1;
  assert.deepEqual(read(8.34), snapshot);
  let disposed = false;
  collisionTable.value.addEventListener('dispose', () => { disposed = true; });
  camera.userData.quality.percent = 25;
  assert.equal(read(8.34), undefined);
  assert.equal(disposed, true);
  assert.equal(hasCollisions.value, false);
  camera.userData.quality.percent = 100;
  assert.deepEqual(read(8.34), snapshot);
  camera.position.y = 66;
  assert.equal(read(8.34), undefined);
});

test('Near-water lens reads a bounded region only in the main view and releases it at medium', () => {
  const { camera, drops, read } = bankView();
  const target = { width: 3840, height: 2160, texture: { type: THREE.HalfFloatType } };
  const scene = { userData: { isBeautyTarget: (view) => view === target } };
  const copies = [];
  const renderer = {
    getCurrentViewport: (out) => out.set(0, 0, target.width, target.height),
    getRenderTarget: () => target,
    copyFramebufferToTexture: (buffer, at) => copies.push([buffer.image.width, buffer.image.height, ...at]),
  };
  camera.userData.quality.percent = 100;
  read(8.34);
  drops.onBeforeRender(renderer, scene, camera);
  assert.deepEqual(copies, [[1440, 960, 1200, 600]]);
  assert.equal(drops.material.uniforms.sprayWindow.value.z, 1);
  drops.onBeforeRender(renderer, { userData: {} }, camera);
  assert.equal(copies.length, 1);
  assert.equal(drops.material.uniforms.sprayWindow.value.z, 0);
  camera.userData.quality.percent = 50;
  read(8.34);
  assert.equal(drops.material.uniforms.behindSpray.value, null);
});

test('A sampled jetty collision keeps all four post-impact states across a prediction boundary', () => {
  const { drops, read } = bankView();
  const site = { x: 156, y: .61, z: 6384 };
  const { attributes } = drops.geometry;
  const collision = (second) => sprayBurst(attributes, site, second)
    .filter(({ time }) => Math.abs(time - 30.61426) < .00002);
  const first = collision(30);
  const second = collision(31);
  assert.deepEqual(first.map(({ row }) => row[11]), [3, 3, 6, 6]);
  assert.equal(second.length, first.length);
  const t = first[0].time;
  const before = read(t - .001).slice();
  const after = read(t + .001).slice();
  for (const [i, { slot, row }] of first.entries()) {
    assert.ok(slot < drops.geometry.instanceCount);
    assert.equal(attributes.origin.getY(slot), i < 2 ? 0 : 1);
    assert.equal(after[slot * 16 + 11], i < 2 ? 3 : 6);
    if (i >= 2) assert.equal(before[slot * 16 + 11], 0);
    assert.ok(row.every((v, k) => Math.abs(v - second[i].row[k]) < 1e-8));
  }
  read(31.1);
  assert.deepEqual(read(t + .001), after);
  assert.deepEqual(read(t - .001), before);
});

test('The two products of a real sheet pinch retain their launch volume and momentum', () => {
  const { drops } = bankView();
  const { attributes } = drops.geometry;
  const site = { x: 156, y: .61, z: 6384 };
  const events = sprayBurst(attributes, site, 30);
  const i = events.findIndex(({ row }) => row[11] === 4);
  assert.ok(i >= 0);
  const { time, slot, row } = events[i];
  const daughter = events[i + 1].row;
  assert.equal(daughter[11], 5);
  assert.equal(time, daughter[3]);
  const initial = launches(attributes, site, 27.5, 31)
    .find((p) => p.id % attributes.origin.count === slot && p.time === time);
  const v = row[7] ** 3;
  const w = daughter[7] ** 3;
  assert.ok(Math.abs(v + w - initial.diameter ** 3) < 1e-16);
  for (const [k, axis] of ['vx', 'vy', 'vz'].entries()) {
    assert.ok(Math.abs((v * row[4 + k] + w * daughter[4 + k]) / (v + w) - initial[axis]) < 1e-10);
  }
});
