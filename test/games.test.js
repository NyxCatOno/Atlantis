import test from 'node:test';
import assert from 'node:assert/strict';
import { seating } from '../src/seafront.js';
import { eventSites } from '../src/raceDistrict.js';
import { spectators } from '../src/spectators.js';
import { routes } from '../src/fleet.js';
import { grounds } from '../src/shoals.js';
import { swimRoom, sandLevel } from '../src/navigation.js';
import { places } from '../src/places.js';
import footpaths from '../src/footpaths.js';

test('看台實際席次有中央通道，觀眾與市集不佔用競賽跑道', () => {
  const stands = seating();
  const sections = spectators();
  assert.equal(sections.length, stands.length + eventSites().length);
  assert.ok(stands.length >= 100);
  let count = 0;
  sections.forEach(({ members }, i) => {
    members.forEach(({ position, sit, matrix }) => {
      const r = Math.hypot(position.x, position.z);
      assert.ok(r < 855 || r > 937);
      assert.ok(matrix.elements.every(Number.isFinite));
      if (sit) {
        const { a, w } = stands[i];
        const side = Math.abs(position.x * Math.cos(a) - position.z * Math.sin(a));
        assert.ok(side >= .839 && side < w / 2 - .999);
      }
      count += 1;
    });
  });
  assert.ok(count > 20000);
});

test('環場人行帶繞城，行走方向符合指定路徑，並與競車分開', () => {
  const actors = footpaths();
  assert.ok(actors.length > 3500);
  for (const p of actors.filter((actor) => actor.circuit)) {
    const { x, z } = p.position;
    const yaw = p.yaw;
    p.sample(p, 1);
    const r = Math.hypot(p.position.x, p.position.z);
    assert.ok(r < 856 || (r > 934 && r < 937.5));
    const forward = (p.position.x - x) * Math.sin(yaw) + (p.position.z - z) * Math.cos(yaw);
    assert.ok(Math.abs(forward - p.speed) < .001);
  }
});

test('魚群中心在水道內並位於海床之上，船隊保留港內停泊船隻', () => {
  const schools = grounds();
  assert.ok(schools.reduce((sum, s) => sum + s.count, 0) > 100000);
  schools.forEach(({ x, y, z, height }) => {
    assert.ok(swimRoom(x, z));
    assert.ok(y - height - .38 > sandLevel(x, z));
  });
  const ships = routes();
  assert.ok(ships.filter((s) => s.speed).length >= 800);
  assert.equal(ships.filter((s) => s.shed).length, 22);
  assert.equal(ships.filter((s) => s.anchor).length, 14);
  assert.ok(places.length >= 69);
  assert.ok(places[52].statue);
});
