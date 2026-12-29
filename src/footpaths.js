import { towpathLife } from './towpathLife.js';
import islandLife from './islandLife.js';
import wharfLife from './wharfLife.js';
import districtLife from './districtLife.js';
import { sequence, tau } from './peopleMesh.js';

const { PI, sin, cos } = Math;

// 封閉的小徑由雙向步行帶與兩端半圓組成。相同路段維持隊伍間距，
// 每個人依身高和步幅調整腳步頻率，兩端轉身時朝向跟著切線移動。
function path(x, y, z, end, radius, east, speed) {
  const length = end - (east ? x : z);
  const half = length + radius * PI;
  const sample = (person, time) => {
    const offset = (person.offset + speed * time) % (2 * half);
    const returning = offset >= half;
    const d = offset % half;
    const side = returning ? -1 : 1;
    const a = Math.max(0, (d - length) / radius);
    const dx = -side * radius * cos(a);
    const dz = (returning ? length : 0) + side * (Math.min(length, d) + radius * sin(a));
    const p = person.position;
    p.x = x + (east ? dz : dx);
    p.z = z + (east ? -dx : dz);
    p.y = y;
    person.yaw = a + (returning ? PI : 0) + (east ? PI / 2 : 0);
  };
  return { sample, half, speed };
}

export default function footpaths(walk, seed = 8296) {
  const random = sequence(34928);
  const actors = [];
  let kind = 'street';
  function actor(seed, talk = false, look = false) {
    const n = seed ?? Math.floor(random() * 12);
    const scale = (n % 2 ? 0.898 : 0.975) + random() * 0.076;
    const phase = 2 + random() * 7;
    const person = { phase, scale, seed: n, talk, look, speed: 0, position: {} };
    person.activity = kind;
    person.arrival = actors.length;
    actors.push(person);
    return person;
  }
  function stop(x, y, z, yaw, seed, talk = false, look = false) {
    const person = actor(seed, talk, look);
    person.position = { x, y, z };
    person.yaw = yaw;
    return person;
  }
  function pair(x, y, z, angle, a, b, stall) {
    const dx = sin(angle) * 0.711;
    const dz = cos(angle) * 0.711;
    const first = stop(x - dx, y, z - dz, angle + 0.163, a, true);
    const other = stop(x + dx, y, z + dz, angle + PI - 0.23, b, true);
    other.arrival = first.arrival;
    if (stall) {
      first.stall = stall;
      other.stall = stall;
    }
  }
  function walkers(road, count, first, seed) {
    const interval = road.half * 2 / count;
    for (let i = 0; i < count; i += 1) {
      const p = actor(i === 0 ? seed : undefined);
      const jitter = i === 0 ? 0 : interval * (random() - 0.5) * 0.72;
      p.offset = first + interval * i + jitter + road.half * 2;
      p.sample = road.sample;
      p.speed = road.speed;
      p.sample(p, 0);
    }
  }

  // 保留原本的角色順序、步速與起點。間距另用獨立亂數，一至三人同行，
  // 小組間留出不同長度的空段，將剩餘路程依權重攤回整個閉環。
  function avenue(side, start, end, speed, count, first, seed) {
    const middle = side * 4.39;
    const road = path(middle, 12.007, start, end, .66, false, speed);
    const begin = actors.length;
    walkers(road, count, first, seed);
    const randomGap = sequence(92774 + seed * 11651);
    let followers = 0;
    const gaps = Array.from({ length: count }, (_, i) => {
      if (i < count - 1 && followers < 2 && randomGap() < .43) {
        followers += 1;
        return .019 + randomGap() * .114;
      }
      followers = 0;
      return .27 + 2.54 * randomGap() ** 2;
    });
    const clearance = 1.23;
    const free = road.half * 2 - clearance * count;
    const unit = free / gaps.reduce((sum, gap) => sum + gap, 0);
    const sample = (person, seconds) => {
      road.sample(person, seconds);
      const { x, z } = person.position;
      // 折返前合回半圓切線。西側水槽與王門兩邊的青銅鼎另留淨空。
      const edge = Math.min(z - start, end - z);
      if (edge <= 0) return;
      const t = Math.min(1, edge / 6);
      const blend = t * t * (3 - 2 * t);
      const gate = Math.max(0, 1 - Math.abs(z - 247.57) / 8);
      const inner = Math.abs(x) < 4.39;
      const phase = .271 * z + person.phase;
      const wave = .068 * sin(phase);
      const bias = (inner ? .133 : .039) + .114 * person.drift + wave;
      const narrow = gate * gate * (3 - 2 * gate);
      const target = inner ? .084 : -.138;
      const shift = bias + (target - bias) * narrow;
      const slope = .068 * .271 * cos(phase) * (1 - narrow)
        + (bias - target) * .75 * gate * (1 - gate) * Math.sign(z - 247.57);
      const turn = t * (1 - t) * Math.sign(start + end - 2 * z);
      person.position.x += side * shift * blend;
      person.yaw += Math.atan(side * (blend * slope + shift * turn));
    };
    let offset = first;
    let drift = 0;
    for (let i = 0; i < count; i += 1) {
      const p = actors[begin + i];
      p.offset = offset;
      drift = gaps[i - 1] < .14 ? -Math.sign(drift) * (.57 + randomGap() * .43)
        : 2 * randomGap() - 1;
      p.drift = drift;
      offset += clearance + unit * gaps[i];
      p.sample = sample;
      p.sample(p, 0);
    }
  }
  avenue(-1, 230, 791, 1.153, 199, 19.3, 1);
  avenue(1, 230, 791, 1.28, 218, 15.86, 8);
  avenue(-1, 1007, 1298, 1.22, 94, 9.6, 3);
  avenue(1, 1007, 1298, 1.172, 107, 4.82, 4);
  pair(6.59, 12.008, 262.23, 0.18, 6, 7);
  pair(6.61, 12.008, 310.5, -0.33, 9, 10);
  pair(6.23, 12.008, 616.9, 0.12, 1, 4);
  pair(6.52, 12.008, 711.3, 0.29, 0, 5);
  pair(6.52, 12.008, 1152.5, -0.38, 4, 6);
  [288, 328, 578, 653, 686, 1086, 1172, 1249].forEach((z) => {
    stop(7.1, 12.009, z, 1.48, undefined, false, true);
  });
  // 市集避開陶罐、編籃、台架，留兩列交錯通行的淨空。
  kind = 'market';
  walkers(path(85.065, 12.003, 386.2, 484.8, 0.381, false, 0.974), 43, 51.4, 7);
  pair(86.565, 12.004, 433.06, -0.206, 8, 1, 'textiles');
  pair(83.795, 12.004, 415.04, 0.156, 3, 2);
  pair(86.51, 12.004, 449.77, -0.275, 5, 10);
  pair(83.582, 12.004, 397.5, 0.036, 7, 6, 'baskets');
  [[83.68, 436.43, 6], [83.66, 428.53, 5], [86.43, 420.24, 9],
    [86.47, 409.69, 4], [83.88, 446.06, 10], [83.78, 463.45, 3],
    [86.51, 479.32, 8], [86.7, 400.2, 11]].forEach(([x, z, seed]) => {
    stop(x, 12.004, z, x < 85 ? -1.402 : 1.715, seed, false, true);
  });

  // 店主留在自己的攤位，其餘人可以向街巷轉進。
  for (const person of actors) {
    if (!person.speed && person.activity === 'market') person.stationed = true;
  }

  // 宮殿前庭、聖殿外柱廊和浴池邊各有不同的步調。
  kind = 'temple';
  walkers(path(-31, 48.008, 40.26, 31, 0.681, true, 1.02), 24, 16.8, 5);
  walkers(path(-27, 48.008, 51.89, 27, 0.727, true, 1.124), 15, 8.6, 8);
  walkers(path(18.39, 51.009, -57, 21, 0.566, false, 0.94), 21, 4, 7);
  walkers(path(-18.39, 51.009, -57, 21, 0.566, false, 0.91), 18, 7, 6);
  walkers(path(126.35, 21.008, 47.7, 114.4, 0.528, false, 0.968), 19, 16.2, 8);
  walkers(path(-126.35, 21.008, 47.7, 114.4, 0.528, false, 1.05), 21, 28.4, 4);
  pair(3.97, 51.008, 22.53, 1.35, 5, 8);
  pair(-7.74, 51.008, 20.47, 1.576, 0, 11);
  pair(-1.89, 51.035, 6.53, 0.58, 2, 5);
  stop(2.62, 51.035, -3.68, -2.696, 6);
  stop(-2.36, 51.04, -9.13, 2.705, 11);
  kind = 'street';
  pair(7.17, 12.004, 229.74, 0.416, 11, 4);
  pair(-7.92, 12.004, 218.54, -0.23, 1, 2);
  pair(7.94, 12.004, 206.22, 0.749, 6, 3);
  pair(47.5, 12.004, 221.46, 1.18, 7, 4);
  pair(-41.3, 12.004, 221.44, -1.54, 0, 1);
  pair(14.26, 48.008, 45.61, 1.21, 1, 4);
  pair(-9.9, 48.008, 47.56, -0.421, 11, 2);
  // 棧橋當地的 +Z 朝水面，避開各處繫纜柱及陶甕。
  kind = 'fleet';
  [0.094, -0.094, 0.62, -0.62, 1.428, -1.428].forEach((angle) => {
    const r = 1086.35;
    const x = sin(angle) * r;
    const z = cos(angle) * r;
    pair(x, 0.731, z, angle + tau * 0.25, 6, 8);
    stop(sin(angle) * (r + 3.65), 0.731, cos(angle) * (r + 3.65), angle - 0.663, 4, false, true);
  });
  // 賽道兩側的通行帶不與馬車並線。正門附近與背側用不同步速，保留錯落的隊形。
  kind = 'circuit';
  for (const [radius, total, speed] of [[855.12, 1063, -1.07], [935.5, 976, 1.29], [936.8, 881, -.96]]) {
    const sample = (p, seconds) => {
      const a = p.offset + speed * seconds / radius;
      p.position.x = sin(a) * radius;
      p.position.z = cos(a) * radius;
      p.position.y = 12.055;
      p.yaw = a + Math.sign(speed) * PI * .5;
    };
    for (let i = 0; i < total; i += 1) {
      const person = actor();
      person.offset = (i + (random() - .5) * .76) * tau / total;
      person.sample = sample;
      person.speed = Math.abs(speed);
      person.circuit = true;
      sample(person, 0);
    }
  }
  const tools = {
    stop, pair, path, walkers,
    setKind: (activity) => { kind = activity; },
  };
  kind = 'street';
  const islandStart = actors.length;
  islandLife(tools);
  for (let i = islandStart; i < actors.length; i += 1) actors[i].island = true;
  kind = 'fleet';
  wharfLife(tools);
  if (walk) districtLife(tools, walk);
  towpathLife(tools, seed);
  // 合用抵達編號的家人、朋友在看得到彼此時一同移動。
  for (let i = 1; i < actors.length; i += 1) {
    const p = actors[i];
    if (p.arrival === actors[i - 1].arrival) p.companion = actors[i - 1];
  }
  return actors;
}
