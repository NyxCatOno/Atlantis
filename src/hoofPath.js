import { MathUtils } from 'three';
import { bend } from './freight.js';

const { sin, cos, floor, abs } = Math;
const { smoothstep, lerp } = MathUtils;
const gather = 1.6;
const extra = 3;

// 車軸繞行半圓時，前方牽引馬走過更長的弧。進彎前收步，出彎後恢復，
// 每一彎多走整數個步週期，直道上近、遠兩層的步相仍相同。
function corner(distance, leg) {
  const next = (floor((distance - gather) / leg) + 1) * leg;
  return distance - next + bend;
}

export function turnSteps(distance, { leg }) {
  if (!leg) return 0;
  const local = corner(distance, leg);
  return extra * (floor((distance - gather) / leg)
    + smoothstep(local, -gather, bend + gather));
}

// 與上式互逆。僅在一隻蹄需要新落點時執行，並用導數保留入彎時的步速。
function station(beat, cycle, leg) {
  if (!leg) return beat * cycle;
  const lap = floor((beat - gather / cycle) / (leg / cycle + extra));
  let distance = (beat - lap * extra) * cycle;
  const start = (lap + 1) * leg - bend - gather;
  if (distance <= start) return distance;
  const width = bend + gather * 2;
  const target = distance;
  for (let i = 0; i < 6; i += 1) {
    const t = MathUtils.clamp((distance - start) / width, 0, 1);
    const delta = distance + extra * cycle * t * t * (3 - 2 * t) - target;
    if (abs(delta) < 1e-10) break;
    distance -= delta / (1 + extra * cycle * 6 * t * (1 - t) / width);
  }
  return distance;
}

export function steering(distance, route) {
  if (!route.leg) return 0;
  const d = corner(distance, route.leg);
  const amount = smoothstep(d, -1.4, .83) * (1 - smoothstep(d, bend - 1.4, bend + .83));
  return amount * (route.direction ?? 1);
}

// 一個支撐期共用一個世界座標與方位。回收期才在兩個落點間移動。
// 車轅、馬身和蹄印同用車軸座標，不能只扣掉車軸前進的距離。
export default function hoofPath(route, cycle, group, phase) {
  const tracks = Array.from({ length: 4 }, () => [{}, {}]);
  const foot = {};
  let baseX;
  let baseZ;
  let yaw;
  let c;
  let s;
  function begin(distance, x, z, angle) {
    c = cos(angle);
    s = sin(angle);
    yaw = angle;
    baseX = x + c * group.position.x + s * group.position.z;
    baseZ = z - s * group.position.x + c * group.position.z;
    return distance / cycle + turnSteps(distance, route);
  }

  function support(target, beat, toe, side) {
    if (target.beat === beat) return;
    target.beat = beat;
    const distance = station(beat - phase, cycle, route.leg);
    route.anchor(distance, target);
    const steer = steering(distance, route);
    // 內側踏短、外側跨遠。蹄尖順轉向擺正，前肩先走、後軀略向外送。
    const x = group.position.x + side + (toe > 0 ? .064 : -.027) * steer;
    const z = group.position.z + toe - side * .57 * steer;
    const ca = cos(target.yaw);
    const sa = sin(target.yaw);
    target.x += ca * x + sa * z;
    target.z += ca * z - sa * x;
    target.yaw += (toe > 0 ? .39 : .26) * steer;
  }

  function place(leg, beat, toe, side, blend) {
    const pair = tracks[leg];
    if (pair[1].beat === beat) pair.reverse();
    const [a, b] = pair;
    support(a, beat, toe, side);
    if (blend > 0) support(b, beat + 1, toe, side);
    const dx = (blend ? lerp(a.x, b.x, blend) : a.x) - baseX;
    const dz = (blend ? lerp(a.z, b.z, blend) : a.z) - baseZ;
    foot.x = c * dx - s * dz;
    foot.z = s * dx + c * dz;
    foot.yaw = (blend ? lerp(a.yaw, b.yaw, blend) : a.yaw) - yaw;
    return foot;
  }
  return { begin, place, steering: (distance) => steering(distance, route) };
}
