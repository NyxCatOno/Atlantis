import { passagePosition } from './canal.js';
import { seeded } from './builder.js';

const { PI, sin, cos, abs, atan2, sign } = Math;
const tau = PI * 2;
// These camera positions depend on both the route and the deck layout.
const closeUpTypes = new Map([[1, 1], [2, 3], [6, 2]]); // Foresail, awning, fishing tackle

// 橋孔外的航道可重新分配空間。三個值為離開拱橋後的平均半徑、
// 各船可自行選擇的左右餘量、受岸形與水流影響的共同偏移幅度。
// 同一角度下，兩條相鄰航道的中心距，扣除兩船餘量與共同偏移之差，仍超過十公尺。
const fairways = new Map([
  [280, [282.25, 2.15, 0]], [300, [300, 5.13, 0]], [320, [318.9, 3, 0]],
  [620, [620, 4.6, 2.8]], [640, [640, 4.4, 3.45]], [660, [660, 4.4, 3.45]],
  [680, [680, 4.1, 2.7]],
  [1120, [1124, 5.1, 3.3]], [1140, [1149.5, 5.1, 7.8]], [1180, [1175, 5.1, 12.3]],
  [1200, [1200.5, 5.1, 16.8]], [1240, [1226, 5.1, 12.3]], [1260, [1251.5, 5.1, 7.8]],
  [1280, [1277, 5.1, 3.3]],
]);

export function passages(radius, count, lane, seed = 6317) {
  const session = Math.imul(seed ^ 6317, 0x7feb352d);
  // 拍攝用的內環首列保留原始取樣序列，其餘航船重開時重新選擇船距、速度與尺度。
  const random = seeded((40391 + 191 * lane) ^ (radius === 300 ? 0 : session));
  const traffic = seeded((82103 + 571 * lane) ^ session);
  const [center, width, swing] = fairways.get(radius);
  let reference = 300;
  if (radius > 1050) reference = 1200;
  else if (radius > 550) reference = 650;
  const minimum = 27.52;
  // 內港攝影船沿用原先的間隔與種子。其餘航道偶有兩三艘結伴，後面留出較長空水。
  const weights = Array.from({ length: count }, () => {
    const gap = -.45 * Math.log(.009 + .991 * random()) + 1.16 * random() ** 4;
    return radius === 300 ? gap : gap * (.126 + traffic() ** 2.65);
  });
  const scale = (tau * radius - count * minimum) / weights.reduce((sum, w) => sum + w, 0);
  const gaps = weights.map((weight) => minimum + weight * scale);
  let run = 0;
  return gaps.map((gap, i) => {
    const fixedType = radius === 300 ? closeUpTypes.get(i) : undefined;
    const fixed = fixedType !== undefined;
    const offset = run / radius;
    run += gap;
    const bias = 2 * random() - 1;
    const phase = random() * tau;
    const chop = random() * tau;
    const span = random();
    const drift = .086 + .044 * random();
    const rate = .031 + .013 * random();
    if (i === 0 && radius <= 300) return null;
    // 任一艘的進退幅度受前後較小空檔限制，包含一圈首尾相接處。速度有快慢，
    // 但相位偏移有界，不會因時間累積而趕上前船。
    const room = Math.min(gap, gaps[(i + count - 1) % count]);
    const slippage = Math.min(9.1, .47 * (room - 21.8));
    return {
      offset, width, swing, bias, phase, chop, fixed, fixedType, drift, rate,
      reference,
      centre: center - radius,
      count: Math.round(radius / (fixed ? 24 + 19 * span : 19 + 19 * span)),
      scale: fixed || i === 0 ? 1 : .79 + .21 * traffic(),
      slippage,
      pulse: (.14 + .248 * traffic()) / slippage,
    };
  });
}

// 曲線以整數諧波封閉。導數相對於極角，船首、槳影和弧形尾流跟著實際切線一起轉動。
function bend(angle, channel) {
  const { count, phase, chop, centre, width, swing, bias, fixed, reference } = channel;
  const slow = angle * count + phase;
  const high = fixed ? count + 4 : Math.round(count * 1.63);
  const quick = angle * high + chop;
  const a = fixed ? .37 : .54;
  const b = fixed ? .12 : .22;
  const s = a * sin(slow);
  const c = b * cos(quick);
  let shift = centre + width * ((1 - a - b) * bias + s + c);
  let first = width * (a * count * cos(slow) - b * high * sin(quick));
  let second = -width * (count ** 2 * s + high ** 2 * c);
  // 外港在拱洞間的分配較窄，繞到寬闊水域時兩側散開，中間再順著同一股水流轉向。
  if (swing) {
    const crest = 11 * angle + .73;
    const trough = 16 * angle - 1.82;
    const m = .61 * sin(crest);
    const n = .39 * cos(trough);
    shift += swing * (m + n);
    first += swing * (11 * .61 * cos(crest) - 16 * .39 * sin(trough));
    second -= swing * (121 * m + 256 * n);
  }
  // 同一水環各船按相同角度進入引航區，從而保留航道之間的橫距。
  const x = sin(angle) * reference;
  const start = fixed ? 24 : 30;
  const reach = fixed ? 90 : 146;
  if (cos(angle) <= 0 || abs(x) >= start + reach) return [shift, first, second];
  if (abs(x) <= start) return [0, 0, 0];
  const u = (abs(x) - start) / reach;
  const du = sign(x) * cos(angle) * reference / reach;
  const mask = u * u * (3 - 2 * u);
  const dm = 6 * u * (1 - u) * du;
  const d2m = 6 * ((1 - 2 * u) * du * du - u * (1 - u) * abs(x) / reach);
  return [mask * shift, dm * shift + mask * first, d2m * shift + 2 * dm * first + mask * second];
}

export function sailing(track, time) {
  if (track.anchor) return [track.x, track.z, track.yaw, 0, 0];
  if (track.passage) return passagePosition(track.passage, time);
  const { r, speed, a, channel } = track;
  const direction = sign(speed);
  const run = speed * time;
  if (!channel) {
    const angle = a + run / r;
    return [sin(angle) * r, cos(angle) * r, angle + direction * PI * .5, abs(speed), direction / r];
  }
  const { rate, drift, phase, chop, fixed, slippage, pulse } = channel;
  let travel = run;
  let pace = 1;
  if (fixed) {
    const wind = run * rate + phase;
    travel += drift * (sin(wind) - sin(phase)) / rate;
    pace += drift * cos(wind);
  } else {
    const wind = run * pulse + phase;
    const current = run * pulse * 1.61 + chop;
    travel += slippage * (.65 * sin(wind) + .35 * cos(current));
    pace += slippage * pulse * (.65 * cos(wind) - .35 * 1.61 * sin(current));
  }
  const angle = a + travel / r;
  const [shift, first, second] = bend(angle, channel);
  const d = r + shift;
  const scale = Math.hypot(d, first);
  const yaw = angle + direction * PI * .5 - atan2(first, d);
  const curvature = direction * (d * d + 2 * first * first - d * second) / (scale ** 3);
  const flow = abs(speed) * pace * scale / r;
  return [sin(angle) * d, cos(angle) * d, yaw, flow, curvature];
}

// 只在選看指定航船時跟隨，保留相機原來相對甲板的高度，不跟隨船身橫搖。
export function followVessel(eye, track, time, step) {
  const [x,z,before] = sailing(track,time);
  const [u,v,after] = sailing(track,time+step);
  const delta = after-before;
  const dx = eye.x-x;
  const dz = eye.z-z;
  eye.x = u+dx*cos(delta)+dz*sin(delta);
  eye.z = v-dx*sin(delta)+dz*cos(delta);
  return delta;
}

// 停航時，觀景點仍對準同型船上的同一件物品。船在塢內收帆、無乘客。
export function mooredView(eye, aim, route, berth) {
  const [x, z, yaw] = sailing(route, 0);
  const [u, v, at] = sailing(berth, 0);
  const angle = at - yaw;
  for (const point of [eye, aim]) {
    const dx = point.x - x;
    const dz = point.z - z;
    point.x = u + dx * cos(angle) + dz * sin(angle);
    point.z = v - dx * sin(angle) + dz * cos(angle);
  }
}
