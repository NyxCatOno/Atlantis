import assert from 'node:assert/strict';
import test from 'node:test';
import { routes, sailing } from '../src/fleet.js';
import { swimRoom } from '../src/navigation.js';
import { passages } from '../src/pilotage.js';

const ships = routes().filter((p) => p.speed && !p.passage && !p.anchor);
const { sin, cos, abs, hypot } = Math;

test('商船、前帆、船篷、魚具攝影點的起始船位、方向和比例均保留', () => {
  for (const [index, x, z, heading] of [
    [0, 58, 294.33993952571234, 1.7653547756169798],
    [1, 113.46108402568774, 278.50930864082244, 1.9922919845129057],
    [2, 156.60289590543456, 258.1396358671631, 2.204547339365031],
    [6, 299.07381347750606, -36.43467852738601, 3.3197940106345207],
  ]) {
    const ship = ships[index];
    const [u, v, yaw] = sailing(ship, 0);
    assert.ok(hypot(x - u, z - v, yaw - heading) < 1e-8);
    assert.equal(ship.channel?.scale ?? 1, 1);
  }
});

test('每一航道都有不同尺度、快慢、疏密，外港船首跟著彎道轉向', () => {
  const lanes = new Map();
  let turning = 0;
  let spread = 0;
  for (const ship of ships) {
    const { r } = ship;
    if (!lanes.has(r)) lanes.set(r, []);
    const [x, z, yaw, speed] = sailing(ship, 0);
    const size = ship.channel?.scale ?? 1;
    assert.ok(size >= .79 && size <= 1);
    lanes.get(r).push({ x, z, size, speed });
    if (abs(hypot(x, z) - r) > 10) spread += 1;
    if (abs(cos(yaw - Math.atan2(x, z))) > sin(Math.PI / 18)) turning += 1;
  }
  assert.equal(lanes.size, 14);
  assert.ok(spread > 100);
  assert.ok(turning > 40);
  for (const lane of lanes.values()) {
    const speeds = lane.map((p) => p.speed);
    assert.ok(Math.max(...speeds) > 1.45 * Math.min(...speeds));
    assert.ok(lane.some((p) => p.size < .85) && lane.some((p) => p.size > .95));
    const gaps = lane.map((p, i) => {
      const next = lane[(i + 1) % lane.length];
      return hypot(p.x - next.x, p.z - next.z);
    });
    assert.ok(Math.max(...gaps) > Math.min(...gaps) * 4);
  }
});

test('相同航次可重建，新航次改變船距和操舵節奏並保留內港攝影船', () => {
  const first = passages(1200, 84, 12, 31082);
  const second = passages(1200, 84, 12, 81042);
  assert.deepEqual(first, passages(1200, 84, 12, 31082));
  assert.notEqual(first[13].offset, second[13].offset);
  assert.notEqual(first[13].pulse, second[13].pulse);
  const old = passages(300, 35, 0);
  const next = passages(300, 35, 0, 193552);
  for (const i of [0, 1, 2, 6]) {
    const pose = (channel) => sailing({
      channel, r: 300, speed: 1.58, a: Math.asin(58 / 300) + (channel?.offset ?? 0),
    }, 0);
    assert.deepEqual(pose(next[i]), pose(old[i]));
  }
});

// 採兩個有方向的長方形包住最長船體與最寬帆桁，沿兩艘船各自的縱橫軸找分離軸。
// 船首可從別艘船的側邊駛過，不可穿進帆桁或另一艘船的艉槳。
const outlines = [[9.25, 2.6], [1.7, 4.5]];
const clearance = [[9.25, 2.6], [9.25, -2.6], [-9.25, 2.6], [-9.25, -2.6], [0, 4.5], [0, -4.5]];

function separated(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const c = abs(a.u * b.u + a.v * b.v);
  const s = abs(a.u * b.v - a.v * b.u);
  for (const [al, aw] of outlines) {
    for (const [bl, bw] of outlines) {
      if (abs(dx * a.u + dz * a.v) > al + bl * c + bw * s) continue;
      if (abs(dx * a.v - dz * a.u) > aw + bw * c + bl * s) continue;
      if (abs(dx * b.u + dz * b.v) > bl + al * c + aw * s) continue;
      if (abs(dx * b.v - dz * b.u) > bw + aw * c + al * s) continue;
      return false;
    }
  }
  return true;
}

test('跨航道錯船時檢查船體、帆桁與岸樁，涵蓋不同方向與多圈後的會船', () => {
  let meetings = 0;
  for (let i = 0; i < 157; i += 1) {
    const t = i * 79.431 + (i > 140 ? 1e6 : 0);
    const frame = ships.map((ship) => {
      const [x, z, yaw] = sailing(ship, t);
      return { x, z, u: sin(yaw), v: cos(yaw) };
    }).sort((a, b) => a.x - b.x);
    frame.forEach((a, j) => {
      for (const [along, across] of clearance) {
        const x = a.x + along * a.u + across * a.v;
        const z = a.z + along * a.v - across * a.u;
        if (!swimRoom(x, z)) assert.fail(`船身或帆桁碰岸 (${x}, ${z}) t=${t}`);
      }
      for (let k = j + 1; k < frame.length && frame[k].x - a.x < 20; k += 1) {
        const b = frame[k];
        if (abs(b.z - a.z) > 20) continue;
        meetings += 1;
        if (!separated(a, b)) assert.fail(`航船重疊 (${a.x}, ${a.z}) 與 (${b.x}, ${b.z}) t=${t}`);
      }
    });
  }
  assert.ok(meetings > 1000);
});
