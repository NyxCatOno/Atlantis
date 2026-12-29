import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from 'three';
import strolling from '../src/strolling.js';
import streetView from '../src/streetView.js';
import footpaths from '../src/footpaths.js';
import { places } from '../src/places.js';

const road = {
  height: () => 12, reachable: () => 12, bearing: () => 0,
};
const walker = (x, z, yaw = 0) => ({
  position: { x, y: 12, z }, yaw, speed: 1.13, coverage: 1, distance: 1,
  sample() { assert.fail('移動時不可呼叫出生點的固定路徑'); },
});
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const away = { x: 1000, z: 1000, y: 100 };

test('迎面交會與相機擋路會側身讓行，途中維持肩寬，步相沿實際步距累積', () => {
  for (const camera of [false, true]) {
    const people = [walker(0, -2.4)];
    const eye = camera ? { x: 0, y: 13.75, z: 0 } : away;
    if (!camera) people.push(walker(0, 2.4, Math.PI));
    const move = strolling(people, road);
    const [p, q] = people;
    const target = q?.position ?? eye;
    let path = 0;
    for (const person of people) {
      person.journey.z = -4 * person.position.z;
      person.journey.linger = 30;
    }
    for (let t = 0; t < 180; t += 1) {
      const before = { ...p.position };
      move(people, 1 / 30, eye);
      const step = distance(p.position, before);
      assert.ok(step < .06);
      path += step;
      assert.ok(distance(p.position, target) >= (camera ? .74 : .64));
    }
    assert.ok(p.position.z > 1 && target.z <= 0);
    assert.ok(Math.abs(p.journey.distance - path) < 1e-6);
  }
});

test('在街口遇見的兩位居民會停步相視，再各自選路離開', () => {
  const people = [walker(0, 0), walker(1.62, 0)];
  const move = strolling(people, road);
  const [a, b] = people;
  a.journey.linger = 0;
  for (let t = 0; t < 30; t += 1) move(people, 1 / 30, away);
  assert.equal(a.journey.gaze, b);
  assert.equal(b.journey.gaze, a);
  assert.ok(a.talk && b.talk && !a.speed && !b.speed);
  assert.ok(Math.sin(a.yaw) > .98 && Math.sin(b.yaw) < -.98);
  for (let t = 0; t < 240; t += 1) move(people, 1 / 30, away);
  assert.ok(!a.talk && !b.talk && a.speed > 0 && b.speed > 0);
  assert.ok(a.journey.distance > 1 && b.journey.distance > 1);
});

test('熟人可以在寬路並肩，無法穿過牆壁去追逐同行者', () => {
  const [a, b] = [walker(0, 0), walker(1.1, -.2)];
  b.companion = a;
  let divider = false;
  const map = {
    ...road, reachable: (x, y, z, tx) => (divider && (x - .5) * (tx - .5) < 0 ? 0 : 12),
  };
  const move = strolling([a, b], map);
  a.journey.z = 13;
  for (let t = 0; t < 80; t += 1) move([a, b], 1 / 30, away);
  assert.ok(b.journey.escort > 0);
  assert.ok(Math.abs(a.position.z - b.position.z) < .5);
  divider = true;
  for (let t = 0; t < 15; t += 1) move([a, b], 1 / 30, away);
  assert.equal(b.journey.escort, -1);
});

test('遠近景與街區邊界接力時不重置位置，畫面外近鄰保留投影，午夜確實退場', () => {
  const a = walker(440, -65);
  const camera = new PerspectiveCamera(54, 1.7, .1, 8000);
  const crowd = streetView([a], 2, { obstructed: () => false });
  camera.position.set(440, 13.75, -70);
  crowd.update(camera, 0, { hour: 11 });
  assert.equal(crowd.near[0], a);
  const start = a.cell;
  for (let i = 1; i <= 60; i += 1) crowd.update(camera, i / 30, { hour: 11 });
  assert.ok(a.cell !== start);
  assert.ok(!start.people.has(a));
  const prev = { ...a.position };
  camera.position.set(440, 405, 45);
  camera.lookAt(440, 12, -63);
  crowd.update(camera, 2.03, { hour: 11 });
  assert.equal(crowd.distant[0], a);
  assert.ok(distance(prev, a.position) < .06);
  crowd.update(camera, 3, { hour: 0 });
  assert.equal(crowd.near.length + crowd.distant.length, 0);
});

test('看見馬頭與輪軸逼近時向外讓路，再回到通行方向', () => {
  const p = walker(4, 252);
  const traffic = {
    position: { x: 3.1, y: 12, z: 255 }, radius: .67, cart: true,
    journey: { vx: 0, vz: -1.5, next: null },
  };
  const move = strolling([p], road, (eye, time, cycle, add) => {
    traffic.position.z = 255 - time * 1.5;
    add(traffic);
  });
  p.journey.z = 265;
  let clearance = Infinity;
  for (let i = 0; i < 120; i += 1) {
    move([p], 1 / 30, away, i / 30, { hour: 9 });
    clearance = Math.min(clearance, distance(p.position, traffic.position) - traffic.radius);
  }
  assert.ok(clearance > .54);
  assert.ok(p.position.z > 254 && Math.cos(p.yaw) > .85);
  assert.ok(!p.talk);
});

test('第 70 至 73 號人像的主角在市場留守，切換機位後仍面向同伴', () => {
  const vendors = footpaths().filter((p) => p.stationed);
  const crowd = streetView(vendors, 158, { obstructed: () => false });
  const camera = new PerspectiveCamera(54, 1.5, .1, 8000);
  const records = vendors.map((p) => ({ position: { ...p.position }, yaw: p.yaw }));
  for (let i = 0; i <= 480; i += 1) {
    const { eye, aim } = places[69 + i % 4];
    camera.position.fromArray(eye);
    camera.lookAt(...aim);
    crowd.update(camera, i / 10, { hour: 12 });
    assert.ok(crowd.near.some((p) => distance(p.position, { x: aim[0], z: aim[2] }) < .13));
  }
  vendors.forEach((p, i) => {
    assert.equal(p.yaw, records[i].yaw);
    assert.deepEqual(p.position, records[i].position);
  });
});
