import { advanceDrop, collideDrops, pinch } from './dropCollisions.js';
import { fragmentSlots, launches, waterHeight } from './parcelLaunch.js';

export default function sprayBurst(attributes, eye, second) {
  const drops = launches(attributes, eye, second - 2.5, second + 1);
  const births = new Map(drops.map((p) => [p.id, p.time]));
  const count = attributes.origin.count;
  const first = count - fragmentSlots;
  let free = first >= 0 && attributes.origin.getY(first) > .5 ? first : count;
  // The parity bit of a wall launch occupies the next count ids. A fresh
  // fragment gets its own texture slot, independent of either parent.
  function allocate(t) {
    if (free >= count) return null;
    const id = 2 * count + free;
    free += 1;
    births.set(id, t);
    return id;
  }
  const changes = [];
  function record(time, id, result, outcome, axis) {
    const birth = births.get(id);
    if (birth + 2.22 < second) return;
    const row = [
      result.x, result.y, result.z, time,
      result.vx, result.vy, result.vz, result.diameter,
      result.wx, result.wz, birth, outcome, ...axis,
    ];
    changes.push({ slot: id % count, time, row });
  }
  // Resolve rim necks before entering the broad phase. Each child can
  // subsequently collide, merge, break up or produce its own water impulse.
  const parents = drops.length;
  for (let i = 0; i < parents; i += 1) {
    const p = drops[i];
    if (!p.strain) continue;
    const angle = p.id * 2.399963;
    const axis = [Math.cos(angle), 0, Math.sin(angle)];
    const pair = pinch(p, axis, .19 + .06 * Math.cos(3 * angle), p.strain, allocate);
    if (!pair) continue;
    const [core, child] = pair;
    drops[i] = core;
    drops.push(child);
    record(p.time, p.id, core, 4, [...axis, 0]);
    record(p.time, child.id, child, 5, [...axis, 0]);
  }

  // Evaluate the expensive wave inverse at possible contacts, never on
  // every frame of every trajectory.
  const endAt = (p) => births.get(p.id) + 1.72;
  function inAir(p, t) {
    const q = advanceDrop(p, t);
    return q.y > waterHeight(q.x, q.z, t, eye);
  }
  const events = collideDrops(drops, endAt, (a, b, t) => inAir(a, t) && inAir(b, t), allocate);
  for (const { time, a, b, left, right, merged, axis, fragments } of events) {
    if (time >= second + 1) break;
    const kind = fragments.length ? 3 : 1;
    record(time, a, left, merged ? 2 : kind, axis);
    record(time, b, right || left, merged ? -1 : kind, axis);
    for (const child of fragments) record(time, child.id, child, 6, axis);
  }
  return changes.sort((a, b) => a.time - b.time);
}
