import { MathUtils } from 'three';
import { sequence } from './peopleMesh.js';

const { sin, cos, PI, abs, min, atan2 } = Math;
const { lerp, smoothstep } = MathUtils;
const radius = 3.79;
const step = 0.16;
const bend = PI * radius;

function heading(before, p, after) {
  const tangent = atan2(after.x - before.x, after.z - before.z);
  return p.turn + atan2(sin(tangent - p.turn), cos(tangent - p.turn));
}

// 閉合道路上以車身長度、緩衝和快慢變化的最大振幅保底，剩餘路長分給車群之間的空檔。
export default function road(start, end, count, seed, speed) {
  const run = end - start;
  const leg = run + bend;
  const random = sequence(74591 + seed * 71);
  const fleet = Array.from({ length: count }, (_, i) => {
    const tracked = seed + i === 0;
    const stroke = tracked ? 0 : 1.26 + random() * 2.09;
    return {
      seed: seed + i, trot: false, stroke,
      pace: 0.186 + 0.127 * random(), phase: random() * 2 * PI,
      rest: tracked ? 1.44 : 0.14 + random() * 1.84,
      verge: tracked ? 1.47 : 1.21 + 0.99 * random(),
      meander: tracked ? 0.14 : 0.24 + 0.22 * random(),
      gap: random() ** 3.45, trace: [{}, {}, {}],
    };
  });
  const fixed = 8.6 * count + fleet.reduce((sum, c) => sum + 2 * c.stroke, 0);
  const scale = (2 * leg - fixed) / fleet.reduce((sum, c) => sum + c.gap, 0);
  let offset = seed === 0 ? 38.4 : 16.85;
  fleet.forEach((cart, i) => {
    cart.origin = offset;
    offset += 8.6 + cart.stroke + fleet[(i + 1) % count].stroke + scale * cart.gap;
  });

  function position(cart, time, p) {
    p.distance = cart.origin + time * speed + cart.stroke * sin(time * cart.pace + cart.phase);
    const lap = Math.floor(p.distance / leg);
    const d = p.distance - lap * leg;
    const arc = Math.max(0, (d - run) / radius);
    p.sign = lap % 2 === 0 ? 1 : -1;
    p.turn = lap * PI + arc;
    p.edge = min(d, run - d);
    p.z = (p.sign > 0 ? start : end) + p.sign * (min(d, run) + radius * sin(arc));
    return p;
  }

  const passingCart = {};
  function laneAt(cart, time, p, frame) {
    if (p.edge <= 0) return -cos(p.turn) * radius;
    let free = 1;
    for (const other of fleet) {
      const q = frame === undefined ? position(other, time, passingCart) : other.trace[frame];
      if (q.sign === p.sign) continue;
      const distance = abs(q.z - p.z);
      if (distance >= 29) continue;
      free *= smoothstep(distance, 10, 29);
      if (!free) break;
    }
    const drift = cart.meander * (0.73 * sin(p.distance / 10.5 + cart.phase)
      + 0.27 * sin(p.distance / 4.94 - cart.phase));
    const passing = MathUtils.clamp(cart.verge + drift * 0.62, 1.2, 2.24);
    const lane = lerp(passing, cart.rest + drift, free);
    return -cos(p.turn) * lerp(radius, lane, smoothstep(p.edge, 0, 24));
  }

  // 先取得全段道路上所有車的位置，再判斷對向來車。鏡頭外的車也參與讓路。
  function sample(time, frame) {
    for (const cart of fleet) position(cart, time, cart.trace[frame]);
    for (const cart of fleet) {
      const p = cart.trace[frame];
      p.x = laneAt(cart, time, p, frame);
    }
  }

  // 支撐中點在路徑上有固定里程。反求時刻，沿用當時的讓路與轉向，
  // 既不依賴上一幀，也不改寫給行人和車隊共用的當前軌跡。
  const trace = [{}, {}, {}];
  function anchor(cart, distance, target) {
    const { origin, stroke, pace, phase } = cart;
    let time = (distance - origin) / speed;
    for (let i = 0; stroke && i < 6; i += 1) {
      const angle = time * pace + phase;
      const delta = origin + time * speed + stroke * sin(angle) - distance;
      if (abs(delta) < 1e-8) break;
      time -= delta / (speed + stroke * pace * cos(angle));
    }
    for (let i = 0; i < 3; i += 1) {
      const t = time + (i - 1) * step;
      const p = position(cart, t, trace[i]);
      p.x = laneAt(cart, t, p);
    }
    target.x = trace[1].x;
    target.z = trace[1].z;
    target.yaw = heading(...trace);
  }
  let last = NaN;
  for (const cart of fleet) {
    cart.at = (seconds, show) => {
      if (last !== seconds) {
        sample(seconds - step, 0);
        sample(seconds, 1);
        sample(seconds + step, 2);
        last = seconds;
      }
      const [before, p, after] = cart.trace;
      const yaw = heading(before, p, after);
      const vx = (after.x - before.x) / (2 * step);
      const vz = (after.z - before.z) / (2 * step);
      show(p.x, p.z, yaw, p.distance, yaw, vx, vz);
    };
    cart.anchor = (distance, target) => anchor(cart, distance, target);
    cart.leg = leg;
  }
  return fleet;
}

// 同一時刻的人群與馬車共用計算過的三份軌跡。車身模型和染色各自保存，
// 多個場景不會互相移走對方的車子。
const carts = [...road(205, 818, 52, 0, 1.49), ...road(982, 1324, 30, 52, 1.58)];
export function deliveryRoutes() {
  return carts.map(({ seed, trot, at, anchor, leg }) => ({ seed, trot, at, anchor, leg }));
}

export { bend };
