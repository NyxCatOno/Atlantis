import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceDrop, collideDrops, pinch } from '../src/dropCollisions.js';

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
  const after = [event.left, event.right, ...event.fragments].filter(Boolean);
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

test('A fast crossing between samples breaks up at first contact without tunnelling', () => {
  const a = drop(11, { vx: 8 });
  const b = drop(12, { vx: -8, x: 139.433 });
  const events = collideDrops([a, b]);
  assert.equal(events.length, 1);
  const [event] = events;
  const k = .155 + .0032 / a.diameter;
  close(event.time, 12 - Math.log1p(-k * .423 / 16) / k, 1e-8);
  assert.equal(event.merged, false);
  assert.equal(event.fragments.length, 2);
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

// Translational and surface energy, both divided by rho*pi/12.
function energy(drops) {
  return drops.reduce((total, p) => total + p.diameter ** 3
    * (p.vx ** 2 + p.vy ** 2 + p.vz ** 2) + .000864 * p.diameter ** 2, 0);
}

test('Sheet rupture must pay for a new surface and reserve a daughter before shrinking the core', () => {
  const p = Object.freeze(drop(4, { vx: 1.2, vy: 4.8, vz: -.3 }));
  const axis = [.6, 0, -.8];
  const budget = .18;
  assert.equal(pinch(p, axis, .22, .0001, () => assert.fail()), null);
  assert.equal(pinch(p, axis, .22, budget, () => null), null);
  const [left, right] = pinch(p, axis, .22, budget, () => 8);
  assert.equal(left.id, p.id);
  assert.equal(right.id, 8);
  conserved({ time: p.time, left, right, fragments: [] }, [p]);
  const added = energy([left, right]) - energy([p]);
  assert.ok(added > 0 && added <= budget * p.diameter ** 3);
  assert.ok(right.vx > left.vx && right.vz < left.vz);
});

test('High normal energy produces independent fragments, with no creation of energy', () => {
  const a = drop(1, { vx: 1.8, diameter: .013 });
  const b = drop(2, { vx: -1.3, x: 139.13, diameter: .008 });
  const [event] = collideDrops([a, b]);
  const { left, right, fragments, time } = event;
  assert.equal(fragments.length, 2);
  conserved(event, [a, b]);
  const after = [left, right, ...fragments];
  assert.ok(energy(after) < energy([advanceDrop(a, time), advanceDrop(b, time)]));
  assert.equal(new Set(after.map((p) => p.id)).size, 4);
  assert.ok(after.every((p) => p.time === time && p.diameter > 0));
  const [bounded] = collideDrops([a, b], null, null, () => null);
  assert.equal(bounded.fragments.length, 0);
  assert.equal(bounded.merged, false);
  conserved(bounded, [a, b]);
});

test('A detached lobe re-enters the broad phase and collides with a later launch', () => {
  const a = drop(1, { vx: 5 });
  const b = drop(2, { vx: -5, x: 139.12 });
  const [initial] = collideDrops([a, b]);
  const target = advanceDrop(initial.fragments[1], initial.time + .04);
  const c = { ...target, id: 3, y: target.y + .007, vy: target.vy - .35 };
  const [first, second] = collideDrops([a, b, c]);
  assert.equal(second.b, first.fragments[1].id);
  assert.equal(second.a, c.id);
  assert.ok(second.time > c.time);
  assert.equal(second.merged, true);
  conserved(second, [first.fragments[1], c]);
});
