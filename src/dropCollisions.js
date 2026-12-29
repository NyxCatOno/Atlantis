// Same constant-wind drag law and SI units as flightAt in surf.js.
const drag = (drop) => .155 + .0032 / drop.diameter;

function motion(drop, time) {
  const dt = time - drop.time;
  const k = drag(drop);
  const gravity = -9.81 / k;
  const change = Math.expm1(-k * dt);
  const scale = -change / k;
  return {
    time,
    x: drop.x + drop.wx * dt + (drop.vx - drop.wx) * scale,
    y: drop.y + gravity * dt + (drop.vy - gravity) * scale,
    z: drop.z + drop.wz * dt + (drop.vz - drop.wz) * scale,
    vx: drop.vx + (drop.vx - drop.wx) * change,
    vy: drop.vy + (drop.vy - gravity) * change,
    vz: drop.vz + (drop.vz - drop.wz) * change,
  };
}

export function advanceDrop(drop, time) {
  return { ...drop, ...motion(drop, time) };
}

// Subdivide *time* for broad phase only. A drag trajectory's acceleration
// decays exponentially, so the chord misses by at most |a(start)| dt² / 8.
function swept(drop, start, stop, previous) {
  const lo = Math.max(drop.time, start);
  const hi = Math.min(drop.end, stop);
  const a = previous ?? motion(drop, lo);
  const b = motion(drop, hi);
  const k = drag(drop);
  const sag = (hi - lo) ** 2 / 8;
  const radius = drop.diameter / 2;
  // Each velocity component is monotone. Its coordinate can only overshoot
  // the endpoint box if the component changes sign in this interval.
  const rx = radius + (a.vx * b.vx < 0 ? sag * Math.abs(k * (a.vx - drop.wx)) : 0);
  const ry = radius + (a.vy * b.vy < 0 ? sag * Math.abs(9.81 + k * a.vy) : 0);
  const rz = radius + (a.vz * b.vz < 0 ? sag * Math.abs(k * (a.vz - drop.wz)) : 0);
  return {
    drop, start: a, stop: b, k, dead: false, seen: 0,
    x0: Math.min(a.x, b.x) - rx, x1: Math.max(a.x, b.x) + rx,
    y0: Math.min(a.y, b.y) - ry, y1: Math.max(a.y, b.y) + ry,
    z0: Math.min(a.z, b.z) - rz, z1: Math.max(a.z, b.z) + rz,
  };
}

function relative(a, b) {
  return { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
}

// Find the first entry of the relative trajectory into the contact sphere.
// Prune entire intervals by the chord bound, then solve the line/sphere
// quadratic on submicron chords. Neither endpoint needs to be inside.
function entry(a, b, lo, hi, start, stop, radius, acceleration) {
  const dx = stop.x - start.x;
  const dy = stop.y - start.y;
  const dz = stop.z - start.z;
  const length2 = dx * dx + dy * dy + dz * dz;
  const approach = -(dx * start.x + dy * start.y + dz * start.z);
  const near = length2 ? Math.max(0, Math.min(1, approach / length2)) : 0;
  const dist2 = (start.x + dx * near) ** 2 + (start.y + dy * near) ** 2
    + (start.z + dz * near) ** 2;
  const sag = acceleration * (hi - lo) ** 2 / 8;
  if (dist2 > (radius + sag) ** 2) return null;
  const mid = (lo + hi) / 2;
  if (sag < 2e-8 || mid === lo || mid === hi) {
    if (approach <= 0 || dist2 > radius ** 2) return null;
    const c = start.x ** 2 + start.y ** 2 + start.z ** 2 - radius ** 2;
    if (c <= 0) return lo;
    const root = Math.sqrt(Math.max(0, approach ** 2 - length2 * c));
    return lo + (hi - lo) * c / (approach + root);
  }
  const center = relative(motion(a, mid), motion(b, mid));
  return entry(a, b, lo, mid, start, center, radius, acceleration)
    ?? entry(a, b, mid, hi, center, stop, radius, acceleration);
}

function candidate(p, q, queue) {
  if (p.x0 > q.x1 || p.x1 < q.x0 || p.y0 > q.y1 || p.y1 < q.y0
    || p.z0 > q.z1 || p.z1 < q.z0 || p.drop.id === q.drop.id) return;
  const [a, b] = p.drop.id < q.drop.id ? [p, q] : [q, p];
  const lo = Math.max(a.start.time, b.start.time);
  const hi = Math.min(a.stop.time, b.stop.time);
  if (lo >= hi) return;
  const l = a.start.time === lo ? a.start : motion(a.drop, lo);
  const r = b.start.time === lo ? b.start : motion(b.drop, lo);
  const start = relative(l, r);
  const stop = relative(a.stop.time === hi ? a.stop : motion(a.drop, hi),
    b.stop.time === hi ? b.stop : motion(b.drop, hi));
  const radius = (a.drop.diameter + b.drop.diameter) / 2;
  // Gravity cancels initially. Bound the additional drift between the
  // two exponentially decaying accelerations by |k1-k2| dt |a2|.
  const ax = a.k * (a.drop.wx - l.vx);
  const ay = -9.81 - a.k * l.vy;
  const az = a.k * (a.drop.wz - l.vz);
  const bx = b.k * (b.drop.wx - r.vx);
  const by = -9.81 - b.k * r.vy;
  const bz = b.k * (b.drop.wz - r.vz);
  const acceleration = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2)
    + Math.abs(a.k - b.k) * (hi - lo) * Math.sqrt(bx ** 2 + by ** 2 + bz ** 2);
  const time = entry(a.drop, b.drop, lo, hi, start, stop, radius, acceleration);
  if (time !== null && time < a.drop.end && time < b.drop.end) queue.push({ time, a, b });
}

function resolve(a, b, time, endAt) {
  const p = advanceDrop(a, time);
  const q = advanceDrop(b, time);
  const mass = p.diameter ** 3 + q.diameter ** 3;
  const share = q.diameter ** 3 / mass;
  const { x, y, z } = relative(p, q);
  const dx = q.vx - p.vx;
  const dy = q.vy - p.vy;
  const dz = q.vz - p.vz;
  const speed2 = dx * dx + dy * dy + dz * dz;
  const distance = Math.hypot(x, y, z);
  const normal = -(dx * x + dy * y + dz * z) / distance;
  if (!(normal > 0)) return null;
  // Approximate regime boundary, using water's density and surface tension.
  // Fast impacts and grazing contacts shed energy but keep two parcels.
  const weber = 1000 * Math.min(p.diameter, q.diameter) * speed2 / .072;
  const incidence = normal ** 2 / speed2;
  const merged = weber < 8 + 78 * incidence;
  let left;
  let right = null;
  if (merged) {
    left = {
      ...p,
      diameter: Math.cbrt(mass),
      x: p.x + share * x, y: p.y + share * y, z: p.z + share * z,
      vx: p.vx + share * dx, vy: p.vy + share * dy, vz: p.vz + share * dz,
      wx: p.wx + share * (q.wx - p.wx), wz: p.wz + share * (q.wz - p.wz),
      end: Math.max(p.end, q.end),
    };
  } else {
    const gap = Math.max(0, (p.diameter + q.diameter) / 2 - distance + 1e-7);
    const restitution = .22 + .27 * (1 - incidence);
    function rebound(drop, weight) {
      const jump = gap * weight / distance;
      const impulse = (1 + restitution) * normal * weight / distance;
      return {
        ...drop,
        x: drop.x + x * jump, y: drop.y + y * jump, z: drop.z + z * jump,
        vx: drop.vx + x * impulse, vy: drop.vy + y * impulse, vz: drop.vz + z * impulse,
      };
    }
    left = rebound(p, -share);
    right = rebound(q, 1 - share);
  }
  if (endAt) {
    left.end = endAt(left);
    if (right) right.end = endAt(right);
  }
  // The merger is rendered in the original contact plane. Store the
  // direction from p to q and q's share of the combined volume.
  const axis = [x / distance, y / distance, z / distance, share];
  return { time, a: a.id, b: b.id, merged, left, right, axis };
}

const latest = (p, q) => q.time - p.time || q.a.drop.id - p.a.drop.id || q.b.drop.id - p.b.drop.id;

// Work in absolute time. A new trajectory invalidates every predicted
// collision involving the old one, including later contacts in this slab.
export function collideDrops(particles, endAt, validateContact) {
  const events = [];
  const pending = particles.slice().sort((a, b) => b.time - a.time);
  const active = [];
  // Hash horizontal sweeps into 9 cm cells. The exact box check also
  // rejects hash aliases and vertically separated droplets.
  const heads = new Int32Array(16384);
  const boxes = [];
  const links = [];
  let serial = 0;
  let start = 0;
  while (pending.length + active.length > 1) {
    if (!active.length) start = pending[pending.length - 1].time;
    const stop = start + .08;
    const queue = [];
    heads.fill(0);
    let count = 0;
    function add(box) {
      serial += 1;
      const x0 = Math.floor(box.x0 * 11);
      const z0 = Math.floor(box.z0 * 11);
      const x1 = Math.min(x0 + 127, Math.floor(box.x1 * 11));
      const z1 = Math.min(z0 + 127, Math.floor(box.z1 * 11));
      for (let x = x0; x <= x1; x += 1) {
        for (let z = z0; z <= z1; z += 1) {
          const index = (x & 127) * 128 + (z & 127);
          for (let j = heads[index]; j; j = links[j]) {
            const other = boxes[j];
            if (!other.dead && other.seen !== serial) {
              other.seen = serial;
              candidate(box, other, queue);
            }
          }
          count += 1;
          boxes[count] = box;
          links[count] = heads[index];
          heads[index] = count;
        }
      }
    }
    let kept = 0;
    for (const box of active) {
      if (!box.dead && box.drop.end > start) {
        const next = swept(box.drop, start, stop, box.stop);
        active[kept] = next;
        kept += 1;
        add(next);
      }
    }
    active.length = kept;
    while (pending.length && pending[pending.length - 1].time < stop) {
      const p = pending.pop();
      if (p.end <= p.time) continue;
      const box = swept(p, start, stop);
      active.push(box);
      add(box);
    }
    while (queue.length) {
      queue.sort(latest);
      const { time, a, b } = queue.pop();
      if (a.dead || b.dead) continue;
      if (validateContact && !validateContact(a.drop, b.drop, time)) continue;
      const event = resolve(a.drop, b.drop, time, endAt);
      if (!event) continue;
      events.push(event);
      a.dead = true;
      b.dead = true;
      for (const p of [event.left, event.right]) {
        if (!p || p.end <= time) continue;
        const box = swept(p, time, stop);
        active.push(box);
        add(box);
      }
    }
    start = stop;
  }
  return events;
}
