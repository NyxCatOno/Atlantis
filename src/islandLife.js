import { palaceHeight } from './palace.js';
import { sequence, sides } from './peopleMesh.js';

const { PI, sin, cos } = Math;
const seawall = 241.63;

// 東側街段的兩個折返中心、轉彎半徑及約略人數。西側共用淨空，
// 兩邊分別抽取人數、步調與相對位置，長廊留出能穿越的空段。
const lanes = [
  // 城門兩翼的棕櫚、垂幕柱廊和南側宮舍。
  [9.73, 196, 9.76, 222, .54, 8], [27, 193, 27.9, 234, 1.04, 13],
  [21, 181, 51, 179, 1.35, 9], [53, 225, 70, 222, .82, 6],
  [73.5, 173, 73.3, 199, .78, 6], [80, 172.45, 114, 172.5, .58, 7],
  [123, 177, 123.2, 197, 1.05, 5], [131, 179, 154, 179, .83, 6],
  // 東西兩側的門庭、海牆內街、橄欖園與工坊。
  [165, 106, 166, 150, 1.1, 10], [189, 74, 189, 125, .98, 13],
  [194.7, 13, 194.5, 68, .68, 10], [218, 2, 214, -16, .86, 5],
  [156.3, 15, 157.4, 100, .67, 12], [172, 15, 192, 14, .87, 5],
  [168, -102, 170, -50, 1.2, 10], [201.35, -85, 201.45, -52, .55, 7],
  [158, -153, 157, -103, .61, 8], [167, -14, 190, -13, 1.23, 5],
  // 北庭及後殿蓄水池。
  [68.3, -212, 68.4, -166, .68, 12], [121.6, -178, 121.4, -201, .58, 5],
  [41.3, -207, 41.2, -168, .89, 9], [38, -219, 73, -219, 1.05, 7],
  [82, -198, 117, -198, .58, 6], [77, -173, 120, -173, .78, 9],
  // 第一層平台及浴場旁的外廊。
  [116, 129, 149, 126, 1.49, 9], [122.9, 42, 123, 115, .58, 14],
  [148.52, 39, 148.52, 115, .58, 17], [126, 36, 148, 36.5, 1.02, 7],
  [21, 151.9, 58, 151.8, .78, 12], [61, 128.5, 107, 129, .57, 10],
  [122.3, -106, 122.4, -13, .73, 15], [151.6, -124, 151.6, -14, .71, 16],
  [116, -154, 146, -153, 1.05, 6],
  // 第二層中庭、北側迴廊與宮牆之間的小巷。
  [15, 123.6, 106, 123.7, .82, 19], [116.8, 16, 116, 81, .86, 11],
  [117.2, -119, 117.4, -9, .73, 16], [53, -104, 102, -104, .8, 7],
  [39.9, -129, 40.4, -104, .58, 6],
  // 第三層金牆聖所、柏樹林、神殿外庭和上層泉池。
  [28.1, 59, 28.7, 80, .89, 8], [58.2, -73, 58.1, -9, .74, 10],
  [82, -89, 81.8, -8, .77, 12], [59, 8, 80, 8, .98, 5],
  [34.3, 2, 34.4, 34, .65, 7], [34.3, -71, 34.2, -11, .54, 10],
  [28, -76, 49, -75, .82, 5],
];

// 停留點貼著泉池、樹蔭、門廊與石牆，一側或兩側使用。
// 第三欄為面向景物的角度，沒指定時供同行者駐足交談。
const gathering = [
  [14.2, 209, 1.54], [21, 204, -1.72], [21.6, 219], [24, 238], [31, 223, 1.54],
  [33.5, 211, 1.44], [33.8, 194.3], [57, 194, .18], [67, 191.8], [94, 204],
  [99, 199, .08], [128, 168], [117, 155], [62, 139, -1.41], [39, 135.8, 0],
  [24, 135.6, .61], [104, 152.9], [118, 138], [139, 119.6, PI], [132, 119.8, -2.64],
  [144.2, 94, -1.41], [144.5, 82, -1.67], [144.3, 65, -1.69], [144.3, 48, -1.54],
  [152.4, 26], [128, 13], [147.8, -20], [134, -54.4], [144, -106.9, PI],
  [103.9, -140.7], [72.4, -146], [28, -144], [39, -132], [49.7, -126, 1.47],
  [74, -133.9], [87, -85], [95, -12], [101, 16.8, 0], [80, 93], [48, 117],
  [17.9, 112, 1.56], [22, 99, .53], [35, 116.8, -2.93], [24, 58], [51, 59],
  [69, 50.9], [46, 51], [36.4, 25, 1.65], [40.3, 35.7, PI], [51, -72],
  [188, 8], [160, 74], [181, 93], [181.4, 121], [198, 115], [203, 69],
  [228, 56], [212, -3], [207, -14.5], [195, -44, PI], [177, -51.2], [159, -30],
  [181.7, -110], [174, -153], [144, -163.5], [110, -204], [86, -213], [52, -211.6],
  [37, -231], [19, -217], [3, -221], [8, -164.6, PI], [28, -164.7, PI],
];

// 浴場及聖域跟殿內作息，散場後巷道與岸邊仍有少數市民。
function schedule(x, z, floor) {
  const baths = Math.abs(x) >= 120 && Math.abs(x) <= 153 && z >= 34 && z <= 120;
  return baths || floor >= 39 ? 'temple' : 'street';
}

// 各小徑依實際剩餘長度分配間距。轉向前收回側向擺動，
// 進入半圓時切線連續，提籃同行的人也不必重疊。
function populate(road, count, sample, random, stop) {
  const lap = 2 * road.half;
  const gaps = Array.from({ length: count }, () => .012 + random() ** 2.7);
  const free = (lap - 1.47 * count) / gaps.reduce((sum, gap) => sum + gap, 0);
  let offset = lap * random();
  gaps.forEach((gap) => {
    const walker = stop(0, 0, 0, 0);
    walker.offset = offset;
    walker.speed = road.speed;
    walker.sample = sample;
    sample(walker, 0);
    offset += 1.47 + free * gap;
  });
}

export default function islandLife({ stop, pair, path, setKind }) {
  const random = sequence(921405);
  function route(side, [x, z, endX, endZ, radius, density], coast = false) {
    const length = coast ? (endZ - z) * seawall : Math.hypot(endX - x, endZ - z);
    const angle = Math.atan2(side * (endX - x), endZ - z);
    const dx = sin(angle);
    const dz = cos(angle);
    const floor = coast ? 12 : palaceHeight(x, z);
    const stairs = !coast && floor !== palaceHeight(endX, endZ);
    setKind(schedule(x, z, floor));
    const speed = (.92 + random() * .39) * (stairs ? .78 : 1);
    const road = path(0, floor + .008, 0, length, radius, false, speed);
    const count = Math.round(density * (.72 + random() * .52));
    const sway = Math.min(.48, (radius - .45) * .82);
    function sample(person, seconds) {
      road.sample(person, seconds);
      const { position } = person;
      const along = position.z;
      const edge = Math.min(along, length - along);
      const t = Math.max(0, Math.min(1, edge / 4));
      const phase = .38 * along + person.phase;
      const bend = sway * t * t * (3 - 2 * t);
      const bias = .62 * sin(person.phase * 6) + .38 * sin(phase);
      const cross = position.x + bend * bias;
      const taper = 1.5 * sway * t * (1 - t) * Math.sign(length / 2 - along);
      person.yaw += Math.atan(.38 * .38 * bend * cos(phase) + taper * bias);
      if (coast) {
        const a = side * (z + along / seawall);
        position.x = sin(a) * (seawall - side * cross);
        position.z = cos(a) * (seawall - side * cross);
        person.yaw += a + side * PI / 2;
        return;
      }
      position.x = side * x + along * dx + cross * dz;
      position.z = z + along * dz - cross * dx;
      // 南庭石渠在棕櫚與舊有談話者之間收窄。
      if (x < 10 && z === 196) {
        const u = (position.z - 207) / 1.64;
        const drift = .38 * Math.exp(-u * u);
        position.x += side * drift;
        person.yaw -= side * Math.atan(2 * u * drift / 1.64);
      }
      // 朝聖者分走兩翼，路徑在寬闊的主階上緩慢偏移，保留中央視線。
      if (stairs && x < 8) {
        const wave = position.z * .092 + side;
        position.x += .69 * sin(wave);
        person.yaw += Math.atan(.69 * .092 * cos(wave));
      }
      if (stairs) position.y = palaceHeight(position.x, position.z) + .008;
      person.yaw += angle;
    }
    populate(road, count, sample, random, stop);
  }

  sides.forEach((side) => {
    lanes.forEach((lane) => route(side, lane));
    // 濱水段沿圓弧行進，避開門樓、棧橋樁柱與突出到路邊的花台。
    [[.134, .193, 5], [.312, .443, 8], [.55, 1.18, 28],
      [1.31, 1.93, 33], [2.02, 2.59, 26], [2.73, 3.122, 20]]
      .forEach(([a, b, count]) => route(side, [0, a, 0, b, .56, count], true));
  });
  // 北側宮殿橫向的通道和兩道長廊。
  route(1, [-151, -160.32, 151, -160.32, .56, 47]);
  route(1, [-65, -150, 65, -150, 1.29, 21]);
  route(1, [-43, -86, 43, -86, 1.25, 18]);
  sides.forEach((side) => {
    // 朝聖者從東西兩翼沿側階登殿，避開兩端樓梯欄杆。
    route(side, [50, -.35, 189, .7, 1.24, 36]);
  });
  sides.forEach((side) => {
    gathering.forEach(([cx, z, heading]) => {
      if (random() < .18) return;
      const x = side * cx;
      const y = palaceHeight(x, z) + .008;
      setKind(schedule(x, z, y));
      if (heading === undefined) pair(x, y, z, random() * PI);
      else stop(x, y, z, side * heading, undefined, false, true);
    });
    setKind('street');
    // 海牆邊只有觀船者與等人的小群，留出棧橋口和城門前的空間。
    [.18, .24, .309, .463, .56, .625, .88, .969, 1.07, 1.29, 1.46, 1.71, 1.85,
      1.927, 2.09, 2.176, 2.25, 2.42, 2.56, 2.695, 2.84, 2.97, 3.04].forEach((a) => {
      const angle = side * (a + random() * .022);
      const r = 246.7 + random() * .94;
      const x = r * sin(angle);
      const z = r * cos(angle);
      if (random() < .38) pair(x, 12.008, z, angle + PI / 2);
      else stop(x, 12.008, z, angle + random() * .83 - .415, undefined, false, true);
    });
  });
  route(-1, [4.84, 55.6, 6.5, 191.8, 1.52, 23]);
  route(1, [5.07, 55.8, 5.01, 192.5, 1.45, 23]);
}
