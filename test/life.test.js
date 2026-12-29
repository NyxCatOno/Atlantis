import test from 'node:test';
import assert from 'node:assert/strict';
import { routes, sailing } from '../src/fleet.js';
import { swimRoom, sandLevel } from '../src/navigation.js';
import { places } from '../src/places.js';
import { sculptureView } from '../src/nereids.js';
import { features, likeness, pose } from '../src/portraits.js';
import footpaths from '../src/footpaths.js';

test('海仙女的臉型、肩髖與膝踝在雕像自身座標上兩兩不同', () => {
  const faces = new Set();
  const poses = new Set();
  const cameras = new Set();
  const mm = (values) => values.flat().map((x) => Math.round(x * 1000)).join('/');
  for (let i = 0; i < 100; i += 1) {
    const p = likeness(i);
    // 刻意不讀雕像編號、底模、裝飾或頭部旋轉。比較毫米級的幾何位移。
    const face = [[0,.101,.141],[.04,.136,.12],[.065,.091,.12],[.036,.067,.131],[.05,.031,.094]];
    const body = [[-.16,1.398,0],[.14,1.365,0],[.033,1.12,.43],[-.023,.51,.342]];
    faces.add(mm(face.map((point) => features(point, p))));
    poses.add(mm(body.map((point) => pose(...point, p))));
    cameras.add(mm(sculptureView(i + 1).eye));
  }
  assert.equal(faces.size, 100);
  assert.equal(poses.size, 100);
  assert.equal(cameras.size, 100);
});

test('水下機位、水道與橋孔可通行，岸牆和橋墩不能穿過', () => {
  const dive = places.filter((p) => p.eye[1] < 0);
  assert.ok(dive.length >= 4);
  for (const { eye: [x, y, z] } of dive) {
    assert.ok(swimRoom(x, z));
    assert.ok(y > sandLevel(x, z) + .9);
  }
  for (const [x, z] of [[0, 300], [6.96, 300], [6.96, 1390], [710, 12], [-1150, 12]]) {
    assert.ok(swimRoom(x, z));
  }
  for (const [x, z] of [[0, 0], [6.96, 310], [120, 3], [349.88, 0], [25.3, 1590]]) {
    assert.ok(!swimRoom(x, z));
  }
});

test('船隊以各自航道的平均速度前進，航向與切線一致，過橋避開橋墩', () => {
  const ships = routes();
  const lanes = new Map();
  for (const vessel of ships) {
    const [x, z, yaw] = sailing(vessel, 0);
    const [a, b] = sailing(vessel, 1);
    if (!vessel.speed) {
      assert.deepEqual([x, z], [a, b]);
      continue;
    }
    if (vessel.passage) continue;
    if (!vessel.channel || (z > 0 && Math.abs(x) < 23)) {
      assert.ok(Math.abs(Math.hypot(x, z) - vessel.r) < .00001);
    }
    const movement = Math.hypot(a - x, b - z);
    assert.ok(movement > .6 && movement < 3.6);
    assert.ok((a - x) * Math.sin(yaw) + (b - z) * Math.cos(yaw) > .999 * movement);
    for (const offset of [-4.4, 0, 4.4]) {
      assert.ok(swimRoom(x + Math.cos(yaw) * offset, z - Math.sin(yaw) * offset));
    }
    for (const offset of [-4.4, 0, 4.4]) assert.ok(swimRoom(7, vessel.r + offset));
    if (!lanes.has(vessel.r)) lanes.set(vessel.r, []);
    const lane = lanes.get(vessel.r);
    for (const other of lane) {
      assert.equal(vessel.speed, other.speed);
      const [px, pz] = sailing(other, 0);
      assert.ok(Math.hypot(px - x, pz - z) > 18);
    }
    lane.push(vessel);
  }
});

test('希臘文與英文地名成對，行人路徑、往返及靜止姿態皆有效', () => {
  for (const place of places) {
    assert.match(place.name, /\p{Script=Greek}/u);
    assert.match(place.english, /[A-Za-z]/);
  }
  const actors = footpaths();
  assert.ok(actors.some((p) => p.talk));
  assert.ok(actors.some((p) => p.sample));
  for (let t = 0; t < 120; t += .5) {
    for (const actor of actors) {
      if (actor.sample) actor.sample(actor, t);
      const { x, y, z } = actor.position;
      assert.ok([x, y, z, actor.yaw, actor.scale].every(Number.isFinite));
    }
  }
});
