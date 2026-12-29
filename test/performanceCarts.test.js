import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { active } from '../src/activity.js';
import { carriages } from '../src/carriages.js';
import cartClearance from '../src/cartClearance.js';
import { deliveryRoutes } from '../src/freight.js';
import { places } from '../src/places.js';

const day = { performance: true, hour: 12, population: .5, carriages: .12 };

test('少量車馬保留跟拍主車及行人避讓，隨夜間、關閉與人口歸零停駛', () => {
  for (const [kind, seed] of [['freight', 0], ['racing', 51]]) {
    assert.ok(active(kind, seed, day));
    assert.equal(active(kind, seed, { ...day, performance: false }), false);
    assert.equal(active(kind, seed, { ...day, hour: 0 }), false);
    assert.equal(active(kind, seed, { ...day, carriages: 0 }), false);
    assert.equal(active(kind, seed, { performance: true, hour: 12, population: 0 }), false);
  }
  const query = cartClearance();
  const points = [];
  deliveryRoutes()[0].at(0, (x, z) => {
    query({ x, y: 14, z }, 0, day, (point) => points.push(point));
    assert.ok(points.some(({ position }) => position.x === x && position.z === z));
  });
});

test('效能版保留近車及蹄影，減少遠車批次，切回電影版恢復車隊與揚沙', () => {
  const scene = new THREE.Scene();
  const update = carriages(scene);
  const carts = scene.getObjectByName('carriages');
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, .1, 15000);
  function show(name, cycle) {
    const { eye, aim, fov } = places.find((view) => view.english === name);
    camera.position.fromArray(eye);
    camera.lookAt(...aim);
    camera.fov = fov;
    camera.userData.quality = { performance: cycle.performance, shadow: 0 };
    update(camera, 0, cycle);
    return carts.children.filter((child) => carts.visible && child.visible);
  }
  for (const [name, team] of [['Horse Cart', '運貨馬車'], ['Chariot Race', '雙馬競車']]) {
    assert.ok(show(name, day).some((child) => child.name === team));
    assert.deepEqual(show(name, { ...day, carriages: 0 }), []);
    assert.deepEqual(show(name, { ...day, hour: 0 }), []);
  }
  function counts(cycle) {
    const result = {};
    for (const item of show('Rings and Mountains', cycle)) {
      result[item.name] = (result[item.name] || 0) + item.count;
    }
    return result;
  }
  const original = { ...day, performance: false, carriages: .5 };
  const full = counts(original);
  const lite = counts(day);
  for (const name of ['運貨車隊', '競車隊', '車馬斜影']) {
    assert.ok(lite[name] > 0 && lite[name] < full[name]);
  }
  assert.ok(full['馬場揚沙'] > 0);
  assert.equal(lite['馬場揚沙'], undefined);
  assert.deepEqual(counts(original), full);
});
