import { seeded } from './builder.js';

const { PI, sin, cos, atan, hypot } = Math;
const arch = 15.4;
const start = 1335.4;
const cruise = 2.8;
const idle = .46;
const approach = 220;
// 在外港緩行。以等速航行的里程作時間參數，加速區的實際位移為速度的積分。
const lost = approach * (1 - idle) / 2;
const harborArc = PI * arch / idle;
const roads = 6430;
const throat = roads - start + lost;
const horizon = 1500;
// The eastern headland projects into the last 300 metres of the longest passages.
// Keep a narrow clear course to starboard in case all sampled headings conflict.
const eastLimit = 1.19;
const bearing = (random) => -1.41 + random() * 2.59;
const maxShift = 112;
const minBend = 215;
// 一個繪製名額對應若干獨立航次，中間有一段船已完全退場的空檔。
const windowSize = 2 * (throat + horizon) + harborArc + 270;
export const voyagePeriod = windowSize / cruise;
export const seaMouth = (6350 - start + lost) / cruise;
export const passageEnd = (throat + 322) / cruise;
export const departure = throat / cruise;

function distance(run) {
  if (run >= approach) return [run - lost, 1];
  const t = run / approach;
  return [
    run * (idle + (1 - idle) * t * t * (1 - .5 * t)),
    idle + (1 - idle) * t * t * (3 - 2 * t),
  ];
}

// 航道寬度與一、二階導數。兩端切線平行於堤岸，海口外才向兩側展開。
function ease(z, a, b) {
  if (z <= a) return [0, 0, 0];
  if (z >= b) return [1, 0, 0];
  const t = (z - a) / (b - a);
  return [
    t ** 3 * (10 - 15 * t + 6 * t * t),
    30 * (t * (1 - t)) ** 2 / (b - a),
    60 * t * (1 - t) * (1 - 2 * t) / (b - a) ** 2,
  ];
}

// 近岸裝卸帶。平緩離開船孔，沿途會因操舵、繫泊船和側風向中央或岸邊靠攏。
function width(z, phase, berths) {
  if (z >= 6350) return [10, 0, 0];
  const [v, d, dd] = ease(z, 1380, 1470);
  const [out, slope, curvature] = ease(z, 6150, 6344);
  const wave = z * .027 + phase;
  const bias = 2.54 * sin(wave) + 1.66 * sin(phase);
  const rate = .027 * 2.54 * cos(wave);
  const second = -(.027 ** 2) * 2.54 * sin(wave);
  const weight = v - out;
  const x = arch - 5.4 * v + weight * bias;
  const dx = -5.4 * d + weight * rate + (d - slope) * bias;
  const ddx = -5.4 * dd + weight * second + 2 * (d - slope) * rate + (dd - curvature) * bias;
  for (const berth of berths) {
    const delta = z - berth;
    if (Math.abs(delta) > 100) continue;
    const [f, df, ddf] = ease(Math.abs(delta), 28, 100);
    const dfz = Math.sign(delta) * df;
    const inset = 7.54 + .36 * sin(phase);
    return [inset + (x - inset) * f, dx * f + (x - inset) * dfz,
      ddx * f + 2 * dx * dfz + (x - inset) * ddf];
  }
  return [x, dx, ddx];
}

// 每個航次各有獨立的來向、去向及可見距離。與日照、攝影機、畫面更新率無關。
function manifest(track, serial) {
  if (track.cache.has(serial)) return track.cache.get(serial);
  const random = seeded(track.seed ^ Math.imul(serial, 0x639ad13b));
  const entry = {
    shift: serial === 0 ? 0 : (2 * random() - 1) * track.slack,
    from: bearing(random),
    startAt: 560 + random() * 914,
    endAt: 610 + random() * 860,
    phase: random() * 2 * PI,
    headingSeed: Math.floor(random() * 1e9),
    inboundBend: minBend + 142 * random(),
    outboundBend: minBend + 142 * random(),
    fadeIn: 122 + 75 * random(),
    fadeOut: 122 + 75 * random(),
    wind: .015 + random() * .017,
    gust: 3.5 + 3.2 * random(),
  };
  if (track.cache.size >= 5) track.cache.delete(track.cache.keys().next().value);
  track.cache.set(serial, entry);
  return entry;
}

// 海面以離開兩條引航線的距離算方位。兩船只可能在同一離岸距離附近相遇。
// 僅在選擇離港方位時檢查同期迎面的航船，無須在每幀掃描其他船。
const bend = (s, heading, length) => heading * s / (s + length);
function crossing(heading, length, other, gap) {
  const mid = gap * .5;
  if (mid < 0) return false;
  for (let d = -18; d <= 18; d += 2) {
    const a = mid + d;
    const b = mid - d;
    if (a < 0 || b < 0) continue;
    const u = bend(a, heading, length);
    const v = bend(b, other.from, other.inboundBend);
    const dx = 20 + a * sin(u) - b * sin(v);
    const dz = a * cos(u) - b * cos(v);
    if (dx * dx + dz * dz < 17 ** 2) return true;
  }
  return false;
}

function course(track, entry, serial) {
  const random = seeded(entry.headingSeed);
  const traffic = [];
  for (const other of track.traffic) {
    const relative = track.offset + entry.shift - other.offset - 2 * throat - harborArc;
    const shift = Math.round((horizon - relative) / windowSize);
    const when = relative + shift * windowSize;
    if (when < -maxShift || when > entry.endAt + horizon + maxShift) continue;
    const incoming = manifest(other, serial + shift);
    const gap = when - incoming.shift;
    if (gap > 0 && gap < 2 * Math.min(entry.endAt, incoming.startAt) + 38) {
      traffic.push([incoming, gap]);
    }
  }
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const heading = bearing(random);
    if (!traffic.some(([other, gap]) => crossing(heading, entry.outboundBend, other, gap))) return heading;
  }
  entry.outboundBend = minBend;
  return eastLimit;
}

function ocean(s, side, entry, serial) {
  const heading = side > 0 ? entry.to : entry.from;
  const radius = side > 0 ? entry.endAt : entry.startAt;
  const length = side > 0 ? entry.outboundBend : entry.inboundBend;
  const a = bend(s, heading, length);
  const da = heading * length / (s + length) ** 2;
  const scale = hypot(1, s * da);
  const yaw = a + atan(s * da) + (side < 0 ? PI : 0);
  const curve = side * (da + (da - 2 * s * da / (s + length)) / scale ** 2) / scale;
  // 先在一百多公尺內逐漸淡出船和尾流，再回收這個名額。沒有外海折返段。
  const fade = side > 0 ? entry.fadeOut : entry.fadeIn;
  const opacity = 1 - ease(s, radius - fade, radius)[0];
  return [side * 10 + s * sin(a), roads + s * cos(a), yaw, cruise * scale, curve, opacity, serial];
}

export function passagePosition(track, time) {
  const run = track.offset + cruise * time;
  const serial = Math.floor((run + horizon + throat + harborArc + 135) / windowSize);
  const entry = manifest(track, serial);
  const t = run - serial * windowSize + entry.shift;
  if (t < 0 && t > -harborArc) {
    const a = t * idle / arch;
    return [arch * cos(a), start + arch * sin(a), -a, cruise * idle, -1 / arch, 1, serial];
  }
  const side = t >= 0 ? 1 : -1;
  const leg = t >= 0 ? t : -t - harborArc;
  if (leg >= throat) {
    if (side > 0) entry.to ??= course(track, entry, serial);
    return ocean(leg - throat, side, entry, serial);
  }
  const [travel, speed] = distance(leg);
  const phase = entry.phase + side;
  // Each crossing gets a distinct gust period and speed profile, tapering at both gates.
  const [mask, fade] = ease(leg, 220, 390);
  const [end, fall] = ease(leg, 4680, 4970);
  const pulse = leg * entry.wind + phase;
  const drift = entry.gust * sin(pulse);
  const z = start + travel + drift * (mask - end);
  const rate = speed + entry.gust * entry.wind * cos(pulse) * (mask - end) + drift * (fade - fall);
  const [x, dx, ddx] = width(z, phase, track.berths[side]);
  const scale = hypot(1, dx);
  const yaw = (side < 0 ? PI : 0) + side * atan(dx);
  return [side * x, z, yaw, cruise * rate * scale, ddx / scale ** 3, 1, serial];
}

export function voyages(seed = 6317, anchors = []) {
  const random = seeded(seed);
  const at = (z) => z - start + lost;
  const schedule = seeded(seed ^ 0x639ad13b);
  const offsets = [0, at(6308), -harborArc - at(6317 + 43 * schedule()),
    at(1448 + 65 * schedule()), at(3080 + 80 * schedule()), -harborArc - at(1483 + 63 * schedule())];
  // 先形成疏密不一的小組，再在其間留出長空檔。最窄處即使兩船同時減速也能錯開。
  for (let attempt = 0; attempt < 3000 && offsets.length < 104; attempt += 1) {
    const leader = offsets[Math.floor(random() * offsets.length)];
    const pair = attempt < 210 && random() < .54;
    const candidate = pair ? leader + 67 + 29 * random() : (random() - .5) * windowSize;
    if (Math.abs(candidate) >= windowSize / 2) continue;
    if (offsets.every((other) => {
      const gap = Math.abs(other - candidate);
      return Math.min(gap, windowSize - gap) > 66;
    })) offsets.push(candidate);
  }
  const berths = { 1: [], '-1': [] };
  for (const ship of anchors) {
    if (ship.z < 6350) berths[Math.sign(ship.x)].push(ship.z);
  }
  const traffic = offsets.map((offset, i) => ({
    scale: i < 4 ? 1 : .79 + random() * .21,
    offset, seed: Math.floor(random() * 1e9), cache: new Map(), berths,
  }));
  // Each neighbour can spend at most half the free interval. Preserve that margin
  // across the boundary where the last departure meets the next day's first one.
  const order = [...traffic].sort((a, b) => a.offset - b.offset);
  order.forEach((track, i) => {
    const before = order[i - 1]?.offset ?? order.at(-1).offset - windowSize;
    const after = order[i + 1]?.offset ?? order[0].offset + windowSize;
    const room = Math.min(track.offset - before, after - track.offset);
    track.slack = Math.min(maxShift, (room - 54) / 2);
    Object.defineProperty(track, 'traffic', { value: traffic });
  });
  return traffic.map((passage, i) => ({
    passage, speed: cruise,
    type: i < 4 ? [0, 1, 3, 2][i] : Math.floor(4 * random()),
  }));
}
