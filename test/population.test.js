import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Scene } from 'three';
import { collectCasters } from '../src/dayShadows.js';
import footpaths from '../src/footpaths.js';
import { places } from '../src/places.js';
import audience, { spectators } from '../src/spectators.js';
import streetView from '../src/streetView.js';

test('人物機位保留一對交談者，人口為零、行人停用或收市後都會退場', () => {
  const crowd = streetView(footpaths(), 158);
  const camera = new PerspectiveCamera(30, 16 / 9, .1, 15000);
  for (const id of [70, 71, 72, 73, 186]) {
    const { eye, aim, featured, startTime = 0, fov } = places[id - 1];
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.fromArray(eye);
    camera.lookAt(...aim);
    const pair = (people, hour = 10) => {
      crowd.update(camera, startTime, { hour, population: .5, people, featured });
      return crowd.near.filter((actor) => actor.stall === featured.market);
    };
    const full = pair(1);
    assert.equal(full.length, 2);
    assert.ok(full.every((person) => person.distance < 3));
    assert.deepEqual(pair(.5), full);
    assert.deepEqual(pair(.1), full);
    assert.deepEqual(pair(.01), full);
    assert.equal(pair(0).length, 0);
    assert.equal(pair(.5, 21).length, 0);
  }
});

test('固定機位增減人口保留同一批居民和同行者，攤主與遠景一併退場', () => {
  const camera = new PerspectiveCamera(54, 1.7, .1, 15000);
  const crowd = streetView(footpaths(), 158);
  function sample(density, hour = 12) {
    camera.userData.population = density;
    crowd.update(camera, 5, { hour });
    return new Set([...crowd.near, ...crowd.distant]);
  }
  for (const { eye, aim } of [places[0], ...places.slice(69, 73)]) {
    camera.position.fromArray(eye);
    camera.lookAt(...aim);
    const full = sample();
    assert.ok(crowd.near.length && crowd.distant.length);
    const half = sample(.5);
    assert.ok(half.size > full.size * .35 && half.size < full.size * .65);
    for (const p of full) {
      if (full.has(p.companion)) assert.equal(half.has(p), half.has(p.companion));
    }
    for (const p of sample(.25)) assert.ok(half.has(p));
    const dusk = sample(.5, 18);
    assert.ok(dusk.size > 0 && dusk.size < half.size);
    for (const p of dusk) assert.ok(half.has(p));
    assert.equal(sample(0).size, 0);
    assert.deepEqual(sample(.5), half);
    assert.deepEqual(sample(1), full);
  }
});

test('密度歸零後暫停移動和避讓，恢復時不追趕停用期間的步數', () => {
  const camera = new PerspectiveCamera(54, 1.7, .1, 15000);
  camera.position.set(440, 13.75, -70);
  const actor = { position: { x: 440, y: 12, z: -65 }, yaw: 0, speed: 1.13, arrival: 1 };
  const crowd = streetView([actor], 2, { obstructed: () => false });
  crowd.update(camera, 0, { hour: 11 });
  crowd.update(camera, .1, { hour: 11 });
  const start = actor.journey.distance;
  assert.ok(start > 0);
  crowd.update(camera, 1, { hour: 11, population: 0 });
  crowd.update(camera, 9, { hour: 11, population: 0 });
  assert.equal(actor.journey.distance, start);
  assert.equal(crowd.near.length + crowd.distant.length, 0);
  crowd.update(camera, 9.01, { hour: 11, population: 1 });
  assert.ok(actor.journey.distance > start && actor.journey.distance < start + .03);
});

test('近看與俯瞰的看台同步清空座席、投影與骨骼更新，再次啟用可復原', (t) => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(54, 1.7, .1, 15000);
  const update = audience(scene);
  const group = scene.getObjectByName('Θεαταί');
  const matrices = t.mock.method(group.children[0], 'updateMatrixWorld');
  const casters = { live: [], fleet: [], boats: [], crowds: [] };
  function sample(population) {
    update(camera, 7, { hour: 12, population });
    scene.updateMatrixWorld(true);
    collectCasters([group], camera, casters, () => {});
    return casters.crowds.reduce((n, m) => n + m.count, casters.live.length);
  }
  const seat = spectators()[0].members[0].position;
  camera.position.copy(seat);
  camera.position.y += 2;
  camera.position.z += 4;
  camera.lookAt(seat);
  for (const close of [true, false]) {
    if (!close) {
      camera.position.set(0, 1660, 0);
      camera.rotation.x = -Math.PI / 2;
    }
    const full = sample(1);
    if (close) assert.ok(casters.live.length > 0);
    else assert.ok(full > 10000);
    const half = sample(.5);
    assert.ok(half > full * .4 && half < full * .6);
    matrices.mock.resetCalls();
    assert.equal(sample(0), 0);
    assert.equal(sample(0), 0);
    assert.equal(matrices.mock.callCount(), 0);
    assert.ok(group.children.every((m) => !m.visible && !m.count));
    assert.equal(sample(1), full);
  }
});
