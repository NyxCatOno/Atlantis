import { active, activityDensity } from './activity.js';
import { hitch } from './coachwork.js';
import { deliveryRoutes } from './freight.js';

const harness = hitch(false);
const profile = [[-.85, .69], [0, .94], [1.17, .5], [harness, .43], [harness + 1.22, .27]];

// 每車只建立一組可重用的鄰近障礙。用車軸的世界座標和朝向求出車尾、輪軸、
// 車轅、馬肩與馬頭，轉彎時馬頭的橫向速度和車身不同。
export default function cartClearance() {
  const carts = deliveryRoutes().map(({ seed, at }) => ({
    seed, at, last: -Infinity,
    points: profile.map(([offset, radius]) => ({
      cart: true, offset, radius,
      position: { x: 0, y: 12.003, z: 0 },
      journey: { vx: 0, vz: 0, wait: Infinity, next: null },
    })),
  }));

  return (eye, seconds, cycle, add) => {
    if (activityDensity('freight', cycle) === 0 || !Number.isFinite(seconds)
      || Math.abs(eye.x) > 125 || eye.y > 130
      || eye.z < 75 || eye.z > 1454) return;
    for (const cart of carts) {
      if (!active('freight', cart.seed, cycle)) continue;
      cart.at(seconds, (x, z, yaw, distance, turn, vx, vz) => {
        if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > 121 ** 2) return;
        const dx = Math.sin(yaw);
        const dz = Math.cos(yaw);
        const dt = seconds - cart.last;
        const moving = dt > .001 && dt < .25;
        for (const point of cart.points) {
          const { position, journey, offset } = point;
          const u = x + dx * offset;
          const v = z + dz * offset;
          journey.vx = moving ? (u - position.x) / dt : vx;
          journey.vz = moving ? (v - position.z) / dt : vz;
          position.x = u;
          position.z = v;
          add(point);
        }
        cart.last = seconds;
      });
    }
  };
}
