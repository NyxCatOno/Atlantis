import { advanceDrop, collideDrops } from './dropCollisions.js';
import { launches, waterHeight } from './parcelLaunch.js';

// A particle is eligible for another hit only while still in the air.
// Evaluate the expensive wave inverse at possible contacts, never on
// every frame of every trajectory.
export default function sprayBurst(attributes, eye, second) {
  const drops = launches(attributes, eye, second - 2.5, second + 1);
  const births = new Map(drops.map((p) => [p.id, p.time]));
  const endAt = (p) => births.get(p.id) + 1.72;
  function inAir(p, t) {
    const q = advanceDrop(p, t);
    return q.y > waterHeight(q.x, q.z, t, eye);
  }
  const events = collideDrops(drops, endAt, (a, b, t) => inAir(a, t) && inAir(b, t));
  const changes = [];
  function record(time, id, result, outcome, axis) {
    const birth = births.get(id);
    if (birth + 2.22 < second) return;
    const row = [
      result.x, result.y, result.z, time,
      result.vx, result.vy, result.vz, result.diameter,
      result.wx, result.wz, birth, outcome, ...axis,
    ];
    changes.push({ slot: id % attributes.origin.count, time, row });
  }
  for (const { time, a, b, left, right, merged, axis } of events) {
    if (time >= second + 1) break;
    record(time, a, left, merged ? 2 : 1, axis);
    // A consumed particle is removed from both render passes, including
    // the foam source. Its surviving partner carries the combined volume.
    record(time, b, right || left, merged ? -1 : 1, axis);
  }
  return changes;
}
