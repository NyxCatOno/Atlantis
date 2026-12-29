import test from 'node:test';
import assert from 'node:assert/strict';
import footpaths from '../src/footpaths.js';

const paths = [
  [-1, 230, 791, 199, 1.153], [1, 230, 791, 218, 1.28],
  [-1, 1007, 1298, 94, 1.22], [1, 1007, 1298, 107, 1.172],
];

test('大道有結伴的短間隔與開闊空段，四段人數、步速和市集起點保持不變', () => {
  const walkers = footpaths();
  let index = 0;
  for (const [, start, end, count, speed] of paths) {
    const group = walkers.slice(index, index + count);
    const length = 2 * (end - start + .66 * Math.PI);
    const gaps = group.map((p, i) => {
      assert.equal(p.speed, speed);
      return (group[(i + 1) % count].offset - p.offset + length) % length;
    });
    assert.ok(Math.min(...gaps) > 1.2);
    assert.ok(gaps.filter((v) => v < 2.4).length > count / 4);
    assert.ok(gaps.filter((v) => v > 11).length > count / 12);
    index += count;
  }
  assert.equal(index, 618);
  assert.equal(walkers[index].speed, 0);
  assert.equal(walkers[636].seed, 7);
  assert.deepEqual(walkers[636].position, { x: 84.684, y: 12.003, z: 437.6 });
});

test('四段大道往返時避開運貨車道、水槽與王門銅鼎，側移時面朝前進方向', () => {
  const walkers = footpaths();
  let index = 0;
  for (const [side, start, end, count, speed] of paths) {
    const group = walkers.slice(index, index + count);
    const period = 2 * (end - start + .66 * Math.PI) / speed;
    let width = 0;
    for (const p of group) {
      const initial = { ...p.position };
      for (let s = 0; s < period; s += 1.83) {
        p.sample(p, s);
        const { x, z } = p.position;
        const { yaw } = p;
        assert.ok(side * x >= 3.67 && side * x < 5.32);
        assert.ok(z > start - .67 && z < end + .67);
        if (Math.abs(z - 247.57) < 2) assert.ok(Math.abs(x) < 5.04);
        if (Math.abs(x) < 4.39 && z > start + 10 && z < end - 10) {
          width = Math.max(width, Math.abs(x) - 3.73);
        }
        p.sample(p, s + .01);
        const dx = p.position.x - x;
        const dz = p.position.z - z;
        assert.ok(Math.abs(Math.hypot(dx, dz) / .01 - speed) < .006);
        assert.ok((dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.hypot(dx, dz) > .9998);
      }
      p.sample(p, period);
      assert.ok(Math.hypot(p.position.x - initial.x, p.position.z - initial.z) < 1e-8);
    }
    assert.ok(width > .26);
    index += count;
  }
});
