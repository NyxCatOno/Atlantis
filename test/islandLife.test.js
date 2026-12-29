import assert from 'node:assert/strict';
import test from 'node:test';
import { presence } from '../src/activity.js';
import footpaths from '../src/footpaths.js';
import { palaceHeight } from '../src/palace.js';

function residents() {
  return footpaths().filter((person) => person.island);
}

test('王島四側濱水步道與各層宮舍都有行人、停留者和交談者', () => {
  const people = residents();
  assert.ok(people.filter((person) => person.sample).length > 1000);
  assert.ok(people.filter((person) => person.talk).length > 80);
  assert.ok(people.filter((person) => person.look && !person.sample).length > 40);
  for (const seconds of [0, 27, 72, 119]) {
    const coast = Array(8).fill(0);
    const levels = Array(5).fill(0);
    const stairs = [0, 0];
    for (const person of people) {
      person.sample?.(person, seconds);
      const { x, y, z } = person.position;
      if (Math.hypot(x, z) > 235) {
        const sector = Math.floor((Math.atan2(x, z) + Math.PI) * 4 / Math.PI);
        coast[sector % 8] += 1;
      }
      if (Math.abs(x) > 25) levels[Math.floor((y - 12) / 9)] += 1;
      if (Math.abs(x) < 9 && z > 55 && z < 189 && person.sample) {
        assert.ok(Math.abs(x) > 2.2);
        stairs[Number(x > 0)] += 1;
      }
    }
    assert.ok(coast.every((count) => count >= 15));
    assert.ok(levels.every((count) => count >= 30));
    assert.ok(stairs.every((count) => count >= 10));
  }
});

test('王島小徑及側階依地坪踏高，轉身與會車有淨空', () => {
  const people = residents();
  assert.ok(people.length > 1000);
  const cells = new Map();
  for (let t = 0; t < 120; t += 1.5) {
    cells.clear();
    for (const person of people) {
      person.sample?.(person, t);
      const { x, y, z } = person.position;
      assert.ok(Number.isFinite(person.yaw));
      assert.ok(Math.abs(y - palaceHeight(x, z)) < .02);
      const key = Math.floor(x) * 1024 + Math.floor(z);
      for (let i = -1; i <= 1; i += 1) {
        for (let j = -1; j <= 1; j += 1) {
          const neighbours = cells.get(key + 1024 * i + j);
          if (neighbours) {
            for (const other of neighbours) {
              assert.ok(Math.hypot(x - other.x, y - other.y, z - other.z) > .76);
            }
          }
        }
      }
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(person.position);
    }
  }
});

test('浴場和神殿先閉門，街巷人群入夜陸續散去', () => {
  const people = residents();
  const present = (hour) => people.filter(({ activity, arrival }) => (
    presence(activity, arrival, { hour }) > 0
  ));
  assert.ok(present(12).some((person) => person.activity === 'temple'));
  assert.equal(present(12).length, people.length);
  assert.ok(present(21).length > 0);
  assert.ok(present(21).every((person) => person.activity === 'street'));
  assert.equal(present(0).length, 0);
});
