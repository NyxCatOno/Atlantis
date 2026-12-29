import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { routes, sailing } from '../src/fleet.js';
import { vesselSize } from '../src/shipyard.js';
import { followVessel } from '../src/pilotage.js';
import { voyagePeriod, seaMouth, departure, passageEnd } from '../src/canal.js';
import { swimRoom, sandLevel } from '../src/navigation.js';
import { landings } from '../src/breakwater.js';
import footpaths from '../src/footpaths.js';
import { places } from '../src/places.js';
import { presence } from '../src/activity.js';

const ships = routes();
const fleet = ships.filter((ship) => ship.passage);
const camera = places.find((p) => p.voyage);
const lead = ships[camera.vessel];
const near = (a, b, tolerance = 1e-7) => assert.ok(Math.abs(a - b) < tolerance, [a, b].join(' ≠ '));

const turn = Math.PI * 15.4 / (lead.speed * .46);
const { sin, cos, abs, hypot } = Math;

test('The lead ship fades in offshore, turns below the harbour bridge and sails away past the breakwaters', () => {
  assert.equal(fleet.length, 104);
  assert.equal(lead, fleet[0]);
  for (const [time, x, z] of [
    [-turn - departure, -10, 6430], [-turn - seaMouth, -10, 6350],
    [-turn, -15.4, 1335.4], [-turn / 2, 0, 1320], [0, 15.4, 1335.4],
    [seaMouth, 10, 6350], [departure, 10, 6430],
  ]) {
    const [u, v] = sailing(lead, time);
    near(u, x);
    near(v, z);
  }
  const [endX, endZ] = sailing(lead, passageEnd);
  near(hypot(endX - 10, endZ - 6430), 322);
  const point = new THREE.Vector3(...camera.eye);
  const last = new THREE.Vector3();
  const step = .25;
  for (let t = 0; t < passageEnd; t += step) {
    last.copy(point);
    followVessel(point, lead, t, step);
    assert.ok(point.distanceTo(last) < 1.1);
  }
  const first = -(voyagePeriod + turn) / 2;
  let previous = sailing(lead, first);
  assert.equal(previous[5], 0);
  let fades = 0;
  for (let t = first + step; t < first + voyagePeriod; t += step) {
    const pose = sailing(lead, t);
    const [x, z, yaw, speed, , alpha] = pose;
    assert.ok(alpha >= 0 && alpha <= 1);
    if (alpha > 0 || previous[5] > 0) {
      const dx = x - previous[0];
      const dz = z - previous[1];
      assert.ok(hypot(dx, dz) < 1 && dx * sin(yaw) + dz * cos(yaw) > 0);
      assert.ok(speed > 1 && speed < 3.5);
      assert.ok(hypot(x, z) < 8100 && swimRoom(x, z) && sandLevel(x, z) < -3);
      if (t < -turn) assert.ok(dz < 0 && alpha >= previous[5]);
      if (t > 0) assert.ok(dz > 0 && alpha <= previous[5]);
      if (z <= 6466) assert.equal(alpha, 1);
      if (alpha > 0 && alpha < 1) fades += 1;
      assert.ok(abs(alpha - previous[5]) < .02);
    }
    previous = pose;
  }
  assert.equal(previous[5], 0);
  assert.ok(fades > 300);
});

// 從兩座端塔向海取樣。入港船逆時間採樣，離港船順時間採樣。
function checkSeaLeg(ship, epoch, side) {
  const start = epoch + side * departure - (side < 0 ? turn : 0);
  let previous = sailing(ship, start);
  let faded = false;
  for (let dt = 2; dt < (voyagePeriod - turn) / 2 - departure; dt += 2) {
    const pose = sailing(ship, start + side * dt);
    const [x, z, yaw, , , alpha] = pose;
    assert.ok(alpha >= 0 && alpha <= previous[5]);
    assert.ok(previous[5] - alpha < .09);
    if (alpha > 0) {
      assert.ok(z > previous[1] && side * cos(yaw) > 0);
      assert.ok(hypot(x - previous[0], z - previous[1]) < 6.1);
      assert.ok(swimRoom(x, z) && sandLevel(x, z) < -3);
      if (alpha < 1) faded = true;
    }
    previous = pose;
  }
  assert.ok(faded && previous[5] === 0);
}

test('Voyages use varied bearings, change only out of sight and replay from the same seed', () => {
  const replay = routes(6317).filter((ship) => ship.passage);
  const other = routes(1729).filter((ship) => ship.passage);
  assert.notEqual(sailing(other[0], passageEnd)[2], sailing(lead, passageEnd)[2]);
  const inbound = new Set();
  const outbound = new Set();
  fleet.forEach((ship, i) => {
    const epoch = -ship.passage.offset / ship.speed;
    for (const side of [-1, 1]) {
      checkSeaLeg(ship, epoch, side);
      const t = epoch + side * passageEnd - (side < 0 ? turn : 0);
      const pose = sailing(ship, t);
      assert.equal(pose[5], 1);
      (side > 0 ? outbound : inbound).add(Math.floor(pose[2] * 5));
      const next = sailing(ship, t + voyagePeriod);
      assert.notEqual(pose[2], next[2]);
      assert.deepEqual(next, sailing(replay[i], t + voyagePeriod));
      assert.deepEqual(pose, sailing(replay[i], t));
    }
    const change = epoch + (voyagePeriod - turn) / 2;
    const before = sailing(ship, change - .01);
    const after = sailing(ship, change + .01);
    assert.equal(before[5] + after[5], 0);
    assert.equal(before[6] + 1, after[6]);
  });
  assert.ok(inbound.size >= 9 && outbound.size >= 9);
});

test('Bows, sterns and yards clear both gates and the canal landings', () => {
  for (const ship of fleet) {
    const epoch = -ship.passage.offset / ship.speed;
    const times = [-turn / 2];
    for (const t of [0, 7, 12, 18, 23, 27, 32, 44, 58, 90, 220, seaMouth, seaMouth + 2]) {
      times.push(t, -turn - t);
    }
    for (const t of times) {
      const [x, z, yaw] = sailing(ship, epoch + t);
      for (const a of [-4.4, 4.4]) {
        const u = x + a * Math.cos(yaw);
        const v = z - a * Math.sin(yaw);
        assert.ok(swimRoom(u, v), [u, v].join(','));
      }
      for (const a of [-9, 9]) {
        assert.ok(swimRoom(x + a * Math.sin(yaw), z + a * Math.cos(yaw)));
      }
    }
  }
});

// 以實際船型和縮放計算兩船長軸及橫軸上的投影，包含岸邊船和跨航次相遇的船。
function clear(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const c = abs(a.u * b.u + a.v * b.v);
  const s = abs(a.u * b.v - a.v * b.u);
  return abs(dx * a.u + dz * a.v) > a.long + b.long * c + b.half * s + .5
    || abs(dx * a.v - dz * a.u) > a.half + b.half * c + b.long * s + .5;
}

test('Multiple schedules maintain clearance between passing and moored hulls over a full voyage cycle', () => {
  for (const seed of [6317, 1729, 99541, 327168]) {
    const group = routes(seed).filter((ship) => ship.passage || ship.anchor).map((ship) => {
      const { half, long } = vesselSize(ship.type);
      const scale = ship.passage?.scale ?? 1;
      return { ship, half: half * scale, long: long * scale };
    });
    assert.ok(group.some((boat) => boat.ship.anchor));
    for (let t = 0; t < voyagePeriod; t += 2) {
      for (const boat of group) {
        const [x, z, yaw, , , alpha = 1] = sailing(boat.ship, t);
        Object.assign(boat, { x, z, u: sin(yaw), v: cos(yaw), alpha });
      }
      group.sort((a, b) => a.z - b.z);
      group.forEach((a, i) => {
        if (!a.alpha) return;
        for (let j = i + 1; j < group.length && group[j].z - a.z < 20; j += 1) {
          const b = group[j];
          if (!b.alpha || abs(a.x - b.x) >= 20) continue;
          assert.ok(clear(a, b) || clear(b, a), [seed, t, a.x, a.z, b.x, b.z].join(', '));
        }
      });
    }
  }
});

test('二十三處貨埠有等候者與搬運者，活動限於臺面，午夜收工', () => {
  const workers = footpaths().filter((actor) => actor.position.y === 1.841);
  for (const { side, z, edge, length } of landings) {
    const team = workers.filter((p) => Math.abs(p.position.z - z) < length / 2);
    assert.ok(team.some((actor) => actor.look));
    assert.ok(team.some((actor) => actor.speed > 0));
    for (const p of team) {
      assert.equal(presence(p.activity, p.arrival, { hour: 0 }), 0);
      for (let t = 0; t < 120; t += 1.1) {
        p.sample?.(p, t);
        assert.ok(Math.abs(p.position.z - z) < length / 2 - 2.8);
        near(p.position.x * side, edge + 1.29, .4);
      }
    }
  }
});

test('Fresh boarding changes the sailing schedule while scrubbing preserves a trip', async (t) => {
  const { default: createFleet } = await import('../src/fleet.js');
  const { default: control } = await import('../src/voyageControl.js');
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const original = globalThis.document;
  t.after(() => { globalThis.document = original; });
  const nodes = new Map();
  globalThis.document = {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, { setAttribute() {}, querySelector() { return this; } });
      return nodes.get(id);
    },
  };
  const sea = { time: { value: 0 } };
  createFleet(new THREE.Scene(), sea, 6317);
  const journey = control(sea, { matches: true, addEventListener() {} }, () => {});
  const position = new THREE.Vector3(...camera.eye);
  const initial = position.clone();
  const slider = nodes.get('passage');
  const jump = (seconds) => {
    slider.valueAsNumber = seconds;
    slider.oninput();
    journey.advance(position, 0, 0);
    return position.clone();
  };
  journey.attach(camera);
  const arrival = jump(passageEnd);
  assert.ok(arrival.y > initial.y + 9);
  const end = sea.passage.offset;
  sea.time.value = 30;
  journey.advance(position, .05, .05);
  assert.equal(sea.passage.offset, end);
  assert.deepEqual(position, arrival);
  assert.ok(jump(0).distanceTo(initial) < 1e-6);
  assert.ok(jump(passageEnd).distanceTo(arrival) < 1e-6);
  nodes.get('sail').onclick();
  journey.advance(position, 0, 0);
  assert.ok(position.distanceTo(initial) < 1e-6);
  const second = jump(passageEnd);
  assert.ok(second.distanceTo(arrival) > 1);
  journey.leave();
  journey.attach(camera);
  position.copy(initial);
  assert.ok(jump(passageEnd).distanceTo(second) > 1);
});
