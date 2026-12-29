import assert from 'node:assert/strict';
import test from 'node:test';
import cartClearance from '../src/cartClearance.js';
import { hitch } from '../src/coachwork.js';
import { deliveryRoutes } from '../src/freight.js';
import { active } from '../src/activity.js';

test('車身、馬肩與馬頭沿運貨車的轉角前進，遠離街道與夜裡不留下障礙', () => {
  const update = cartClearance();
  const carts = deliveryRoutes();
  const route = carts[0];
  const eye = { x: 0, y: 13.75, z: 818 };
  const sensors = (time, hour) => {
    const points = [];
    update(eye, time, { hour }, (p) => points.push(p));
    const visible = carts.filter((cart) => {
      if (!active('freight', cart.seed, { hour })) return false;
      let nearby;
      cart.at(time, (x, z) => {
        nearby = eye.y < 130 && Math.hypot(x - eye.x, z - eye.z) < 121;
      });
      return nearby;
    });
    assert.equal(points.length, visible.length * 5);
    return points;
  };

  // 第一輛貨車無行速脈動，以半圈轉角為取樣點。
  const middle = (818 - 205 + Math.PI * 3.79 / 2 - 38.4) / 1.49;
  const before = sensors(middle - .05, 12).slice(0, 5).map(({ position }) => ({ ...position }));
  const current = sensors(middle, 12).slice(0, 5);
  route.at(middle, (x, z, angle) => {
    const offsets = [-.85, 0, 1.17, hitch(false), hitch(false) + 1.22];
    current.forEach(({ position, cart, journey }, i) => {
      assert.ok(cart);
      assert.equal(position.y, 12.003);
      assert.equal(position.x, x + Math.sin(angle) * offsets[i]);
      assert.equal(position.z, z + Math.cos(angle) * offsets[i]);
      assert.ok(Math.abs(journey.vx * .05 - position.x + before[i].x) < 1e-9);
      assert.ok(Math.abs(journey.vz * .05 - position.z + before[i].z) < 1e-9);
    });
    assert.ok(Math.abs(current[1].journey.vz - current[4].journey.vz) > 1);
  });
  assert.ok(sensors(middle, 7).length < sensors(middle, 12).length);
  assert.equal(sensors(middle, 0).length, 0);
  eye.y = 440;
  assert.equal(sensors(middle, 12).length, 0);
});
