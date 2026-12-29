import { landings } from './breakwater.js';
import { sequence, sides } from './peopleMesh.js';
import { shipSheds, waterfront } from './seafront.js';

const { PI, cos, sin, floor } = Math;
const stone = 1.799;
const wood = 1.574;
const terrace = 11.974;

// 棧橋與階梯共用 seafront 的座標，局部 +Z 一律朝向水面。
// 在局部平面上安排動線，折返的切線方向也要跟著整座碼頭旋轉。
function crew({ stop, pair, walkers, path }, random, x, z, yaw) {
  const c = cos(yaw);
  const s = sin(yaw);
  const seed = () => floor(random() * 12);
  function wait(u, y, v, angle, look = false, id = seed()) {
    stop(x + u * c + v * s, y, z - u * s + v * c, yaw + angle, id, false, look);
  }
  function chat(u, y, v, angle) {
    const a = seed();
    const b = (a + 1 + floor(random() * 11)) % 12;
    pair(x + u * c + v * s, y, z - u * s + v * c, yaw + angle, a, b);
  }
  function carry(u, y, v, end, radius, across = false, drift = 0) {
    const speed = .84 + random() * .41;
    const road = path(u, y, v, end, radius, across, speed);
    const length = end - (across ? u : v);
    const count = Math.max(1, floor(road.half * 2 / (5.4 + random() * 4.9)));
    const sample = (person, seconds) => {
      road.sample(person, seconds);
      const p = person.position;
      // 寬闊處各人走不同弧度，在兩端收回原切線。狹窄木棧橋保持筆直。
      const t = (across ? p.x - u : p.z - v) / length;
      if (drift && t > 0 && t < 1) {
        const side = Math.sign(across ? p.z - v : p.x - u);
        const arc = side * drift * (.53 + .47 * sin(person.phase * 5.16));
        const offset = arc * sin(PI * t) ** 2;
        if (across) p.z += offset;
        else p.x += offset;
        const slope = arc * PI / length * sin(2 * PI * t);
        person.yaw += Math.atan(across ? -slope : slope);
      }
      const localX = p.x;
      p.x = x + localX * c + p.z * s;
      p.z = z - localX * s + p.z * c;
      person.yaw += yaw;
    };
    // 首人多為提籃或抱甕的搬運者，同行者沿用城內步道的錯開間距。
    const porter = [1, 7, 10, seed()][floor(random() * 4)];
    walkers({ ...road, sample }, count, random() * road.half * 2, porter);
  }
  return { wait, chat, carry };
}

function quay(api, dock, random) {
  const { x, z, yaw, near, reach, piers, w, main, warehouse } = dock;
  const { wait, chat, carry } = crew(api, random, x, z, yaw);
  const end = near + reach;
  const side = random() < .5 ? -1 : 1;
  // 階梯護欄外緣為 .37w + .34，石台邊線為 .5w + 1.585。
  const lane = .435 * w + .96;
  const radius = Math.min(.065 * w + .087, .62);
  const drift = Math.min(.065 * w + .087 - radius, (reach - 7) * .045);
  const start = 7.36 + random();
  const stop = end - 1.52;
  api.setKind('freight');
  carry(side * lane, stone, start, stop, radius, false, drift);
  if (reach > 22 && random() < .35) {
    carry(-side * lane, stone, 7.7, stop - random() * 3, radius, false, drift);
  } else {
    const v = start + (stop - start) * (.3 + random() * .4);
    if (warehouse || random() < .58) chat(-side * lane, stone, v, random() * 1.2 - .6);
    else wait(-side * lane, stone, v, -side * (1.16 + random() * .57), true);
  }
  // 只有伸出階梯末端的寬平台可橫向搬運，兩邊留出與縱向通道的會車空間。
  if (end > 31) {
    api.setKind(warehouse ? 'market' : 'fleet');
    const span = .29 * w - .43;
    if (warehouse || random() < .51) {
      carry(-span, stone, 29 + random() * (end - 30.5), span, .59, true);
    } else {
      chat((random() - .5) * span, stone, end - 1.9, 1 + random());
      if (end > 34) wait(-.7 * span, stone, end - 4.6, -.31, true);
    }
  }

  api.setKind('fleet');
  sides.forEach((s, i) => {
    if (s > 0 && !main) return;
    const length = piers[i];
    const u = s * (.5 * w + .62);
    const edge = end + length;
    // 木棧橋兩側各四根繫纜樁，窄處留給等船的人，長橋才安排來回搬運。
    if (length > 10 && random() < .77) {
      carry(u, wood, end + 1.57, edge - 4.41, .55);
    }
    if (random() < .4) {
      chat(u, wood, edge - 1.88, random() * 1.19 - .595);
    } else {
      wait(u + s * (.16 + .28 * random()), wood, edge - 1 - random() * 1.17,
        s * (.17 + random() * 1.34), random() < .56);
    }
  });
}

function shipyard(api, { angle, length }, random) {
  const r = 1049.5 + length;
  const { wait, chat, carry } = crew(api, random, r * sin(angle), r * cos(angle), angle);
  api.setKind('freight');
  carry(-14.7 + random() * 5, terrace, -length + 4.3 + random() * 3, 14.7, .79, true, 1.32);
  carry(-14.7, terrace, -6.5 - random() * 2.1, 11.8 + random() * 3.1, .62, true, .49);
  api.setKind('fleet');
  sides.forEach((side) => {
    chat(side * (3.9 + random() * 7.6), terrace, -2.5 - random(), PI * random());
    wait(side * (13.65 + random() * 2.1), terrace, -.93 - random(), side * .52, true);
    // 船槽內的繫纜台只有窄窄一帶露在石壁外。靠泊的船一律在右槽。
    wait(side * 2.42, .813, -1.08 - random() * 2.6, side * 1.48, true, 2 * floor(random() * 5));
  });
  // 26 米船塢才有木浮台。前六座已有等船者，陶甕之間另留一個停靠位。
  if (length === 26) {
    wait(.12 + random() * .4, .731, 5.49, 1.1 + random(), true);
    if (Math.abs(angle) === 2.77) {
      chat(.09, .731, 10.82, 1.39);
      wait(.41, .731, 14.28, -.47, true);
    }
  }
}

export default function wharfLife(api) {
  const random = sequence(80524);
  waterfront.forEach((dock) => {
    if (dock.reach) quay(api, dock, random);
  });
  shipSheds.forEach((shed) => shipyard(api, shed, random));
  // 低岸臺只沿水側走。靠牆的另一半由起重架、陶甕和上岸階梯使用。
  for (const { side, z, edge, length } of landings) {
    const { carry, wait } = crew(api, random, side * (edge + 1.29), z, side > 0 ? 0 : PI);
    const end = length / 2 - 4;
    api.setKind('freight');
    carry(0, 1.841, -end, end - 3, .31, false, .066);
    api.setKind('fleet');
    wait(.04, 1.841, end - 1.03, -1.65 + .47 * random(), true);
  }
}
