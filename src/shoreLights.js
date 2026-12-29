import { canalLamps } from './breakwater.js';
import { shipSheds, waterfront } from './seafront.js';
import { seeded } from './builder.js';

// 石砌花台、浴場樹池、木樁和泊位檻柱的頂面，與建造時使用的局部座標相同。
export default function shoreLights() {
  const lights = [];
  const random = seeded(37621);
  function lamp(x, y, z, holder, strength) {
    lights.push({ x, y, z, holder, strength, size: .91 * holder });
  }
  for (const sign of [-1, 1]) {
    // 冷熱雙泉各四座，每座兩盞。石緣高 21 + .68 + .41 / 2，寬 .96。
    for (const z of [49, 69, 89, 109]) {
      lamp(128 * sign, 21.885, z, 1.04, 11.6);
      lamp(143 * sign, 21.885, z, 1.04, 11.6);
    }
    for (const z of [427, 409, 473, 500]) {
      lamp(24.08 * sign, 13.08, z + 1.38, .89, 9);
    }
    for (const z of [438.42, 443.05, 456.95, 461.58]) lamp(43.72 * sign, 14.58, z, 1.12, 11);
    for (const x of [35.1, 53.3, 68.9]) {
      lamp(x * sign, 12.81, 220.06, .63, 4.9);
    }
    lamp(46.8 * sign, 12.81, 228.02, .69, 5.3);
    lamp(68.1 * sign, 12.81, 228.02, .58, 4.5);
    lamp(96.6 * sign, 12.81, 214.64, .77, 6.2);
  }
  for (const { x, z, yaw, near, reach, w, piers, main } of waterfront) {
    if (!reach) continue;
    const u = -(w * .5 + .62 + 1.28);
    const v = near + reach + piers[0] * (main ? 1 : 2 / 3);
    lamp(x + Math.cos(yaw) * u + Math.sin(yaw) * v, 2.265,
      z - Math.sin(yaw) * u + Math.cos(yaw) * v, .59 + .16 * random(), main ? 6.4 : 4.3);
  }
  for (const { angle, length } of shipSheds) {
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    for (const side of [-1, 1]) {
      const u = side * 13.94;
      const v = 1049.5 + length + 2.86;
      lamp(x * v + z * u, 2.495, z * v - x * u, .81, 8.4);
      // 每道拱下的第一支托木。與船塢的放樣同心，火盤留在側邊、不懸在船道上。
      const arm = side * (7.95 - 5.963 + .98);
      const rib = 1049.5 + length * .88;
      lamp(x * rib + z * arm, 4.563, z * rib - x * arm, .92, 14.4);
    }
    if (length === 26) {
      const post = 1049.5 + length + 10.53;
      lamp(x * post + z * 1.88, 1.89, z * post - x * 1.88, .69, 5.2);
    }
    const v = 1049.5 + length + .71;
    const u = angle < 0 ? 2.1 : -2.1;
    lamp(x * v + z * u, 13.72, z * v - x * u, .81, 9.6);
  }
  return lights.concat(canalLamps());
}
