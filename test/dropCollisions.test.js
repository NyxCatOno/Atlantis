import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceDrop, collideDrops } from '../src/dropCollisions.js';

function drop(id, changes) {
  return {
    id, time: 12, end: 13, x: 139, y: .41, z: 6444,
    vx: 0, vy: 3, vz: 0, diameter: .01, wx: .33, wz: -.19,
    ...changes,
  };
}

function close(value, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(value - expected) <= tolerance, `${value} ≠ ${expected}`);
}

function conserved(event, particles) {
  const before = particles.map((p) => advanceDrop(p, event.time));
  const after = [event.left, event.right].filter(Boolean);
  function sum(group, field) {
    return group.reduce((total, p) => total + p.diameter ** 3 * (field ? p[field] : 1), 0);
  }
  for (const field of [null, 'vx', 'vy', 'vz', 'x', 'y', 'z']) {
    close(sum(before, field), sum(after, field), 1e-14);
  }
}

test('Constant-wind flight agrees with the analytic shader solution at absolute times', () => {
  const p = Object.freeze(drop(8, { vx: -1.4, vz: 1.1, diameter: .0021 }));
  const k = .155 + .0032 / p.diameter;
  const q = advanceDrop(p, 12.75);
  const decay = Math.exp(-k * .75);
  for (const [axis, drift] of [['x', p.wx], ['y', -9.81 / k], ['z', p.wz]]) {
    const v = `v${axis}`;
    const delta = p[v] - drift;
    close(q[axis], p[axis] + drift * .75 + delta * (1 - decay) / k);
    close(q[v], drift + delta * decay);
    close(q[axis], advanceDrop(advanceDrop(p, 12.17), 12.75)[axis]);
  }
});

test('A fast crossing between samples rebounds at first contact without tunnelling', () => {
  const a = drop(11, { vx: 8 });
  const b = drop(12, { vx: -8, x: 139.433 });
  const events = collideDrops([a, b]);
  assert.equal(events.length, 1);
  const [event] = events;
  const k = .155 + .0032 / a.diameter;
  close(event.time, 12 - Math.log1p(-k * .423 / 16) / k, 1e-8);
  assert.equal(event.merged, false);
  assert.ok(event.left.vx < event.right.vx);
  assert.ok(Math.abs(event.left.vx - event.right.vx) < 16);
  conserved(event, [a, b]);
  // Both drops traverse the same x range but miss by 20 micrometres along z.
  assert.deepEqual(collideDrops([a, { ...b, z: a.z + .01002 }]), []);
});

test('Unequal drops coalesce by volume and momentum, while a glancing hit separates', () => {
  const a = Object.freeze(drop(11, { vx: .3, diameter: .007 }));
  const b = Object.freeze(drop(9, { vx: -.3, x: 139.03 }));
  const [event] = collideDrops([a, b]);
  assert.equal(event.merged, true);
  assert.equal(event.left.id, 9);
  assert.equal(event.right, null);
  conserved(event, [a, b]);
  const glancing = { ...b, z: b.z + .0082 };
  const [graze] = collideDrops([a, glancing]);
  assert.equal(graze.merged, false);
  conserved(graze, [a, glancing]);
});

test('A merged drop can hit a third. Superseded trajectories disappear regardless of order', () => {
  const particles = [drop(21, { vx: .5 }), drop(9, { x: 139.03 }), drop(6, { x: 139.044 })];
  const events = collideDrops(particles);
  assert.deepEqual(events.map(({ a, b, merged }) => [a, b, merged]), [[9, 21, true], [6, 9, true]]);
  assert.ok(events[0].time < events[1].time);
  conserved(events[1], [particles[2], events[0].left]);
  assert.deepEqual(collideDrops(particles.reverse()), events);
  const shortened = collideDrops(particles, (p) => p.time + .0001);
  assert.equal(shortened.length, 1);
});

test('No contact outside the shared airborne interval or after the moving water intercepts', () => {
  const a = drop(5, { vx: .3 });
  const b = drop(8, { x: 139.023 });
  assert.deepEqual(collideDrops([a, { ...b, end: 12.01 }]), []);
  assert.deepEqual(collideDrops([a, { ...b, time: 12.6 }]), []);
  assert.deepEqual(collideDrops([a, a]), []);
  assert.deepEqual(collideDrops([a, { ...b, x: 138.995 }]), []);
  let checks = 0;
  const events = collideDrops([a, b], null, (left, right, time) => {
    assert.equal(left, a);
    assert.equal(right, b);
    assert.ok(time > a.time);
    checks += 1;
    return false;
  });
  assert.equal(checks, 1);
  assert.deepEqual(events, []);
});

test('Different drag curves intersect even when their relative endpoint chord misses', () => {
  const a = drop(1, { end: 12.08, wx: 0, wz: 0, vy: 6, diameter: .002 });
  const b = { ...a, id: 2, y: a.y + .013, vy: 5.69, diameter: .02 };
  const separation = (t) => advanceDrop(b, t).y - advanceDrop(a, t).y;
  const radius = (a.diameter + b.diameter) / 2;
  assert.ok(separation(a.time) > radius);
  assert.ok(separation(a.end) > radius);
  assert.ok(separation(12.04) < radius);
  const [event] = collideDrops([a, b]);
  assert.ok(event.time < 12.04);
  close(separation(event.time), radius, 2e-8);
});

test('Simultaneous impacts are stable across input order, grid boundaries and hash aliases', () => {
  const particles = [];
  for (let i = 0; i < 24; i += 1) {
    const z = 6444 - i * 128 / 11;
    particles.push(drop(2 * i, { x: -.025, z, vx: .3 }));
    particles.push(drop(2 * i + 1, { x: .025, z, vx: -.3 }));
  }
  const events = collideDrops(particles);
  assert.equal(events.length, 24);
  assert.deepEqual(events, collideDrops(particles.reverse()));
  for (const [i, event] of events.entries()) {
    assert.equal(event.a, 2 * i);
    assert.equal(event.b, 2 * i + 1);
  }
});
