import test from 'node:test';
import assert from 'node:assert/strict';
import dayClock, { skyTime, wrapHour } from '../src/day.js';
import road from '../src/freight.js';
import { active } from '../src/activity.js';

test('不同幀率的 120 秒都走完一日，暫停與跳時不影響後續速度', () => {
  for (const rate of [12, 24, 60, 120]) {
    const clock = dayClock();
    for (let i = 0; i < 120 * rate; i += 1) clock.advance(1 / rate);
    assert.ok(Math.abs(clock.cycle.hour - 9) < 1e-8);
    clock.paused = true;
    clock.set(23);
    assert.equal(clock.advance(10).hour, 23);
    clock.paused = false;
    assert.equal(clock.advance(10).hour, 1);
  }
  assert.equal(wrapHour(-3), 21);
});

test('日月方向連續，晨昏光量有界，深夜無客貨車與賽事', () => {
  for (let i = 0; i < 1440; i += 1) {
    const a = skyTime(i / 60);
    const b = skyTime((i + 1) / 60);
    for (const axis of ['sun', 'moon']) {
      assert.ok(Math.abs(a[axis].length() - 1) < 1e-6);
      assert.ok(a[axis].angleTo(b[axis]) < 0.011);
    }
    for (const term of ['night', 'daylight', 'dusk']) assert.ok(a[term] >= 0 && a[term] <= 1);
    if (a.hour >= 23 || a.hour < 4) {
      for (const mode of ['street', 'fleet', 'racing', 'freight', 'audience', 'market']) {
        assert.equal(active(mode, i, a), false);
      }
    }
  }
  assert.ok(skyTime(6).sun.x > .99);
  assert.ok(skyTime(18).sun.x < -.99);
  assert.ok(skyTime(0).moon.y > .6);
});

test('貨車一圈中的間距不等，車輪前進，會車與掉頭皆有安全空間', () => {
  for (const args of [[205, 818, 52, 0, 1.49], [982, 1324, 30, 52, 1.58]]) {
    const carts = road(...args);
    const positions = carts.map(() => ({ mileage: -Infinity }));
    const gaps = new Set();
    for (let i = 0; i < 3700; i += 1) {
      carts.forEach((cart, j) => {
        const p = positions[j];
        cart.at(i * .25, (x, z, yaw, mileage) => {
          assert.ok(mileage > p.mileage);
          Object.assign(p, { x, z, yaw, mileage });
          if (j) {
            const gap = mileage - positions[j - 1].mileage;
            assert.ok(gap >= 8.599);
            if (i === 0) gaps.add(Math.round(gap));
          }
        });
      });
      for (let a = 0; a < positions.length; a += 1) {
        for (let b = a + 1; b < positions.length; b += 1) {
          const p = positions[a];
          const q = positions[b];
          if (Math.abs(p.z - q.z) > 8) continue;
          assert.ok((p.x - q.x) ** 2 + (p.z - q.z) ** 2 > 2.25 ** 2);
        }
      }
    }
    assert.ok(gaps.size > 10);
  }
});
