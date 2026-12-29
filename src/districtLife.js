import { sequence, tau, sides } from './peopleMesh.js';
import { harborLot } from './harborLots.js';
import landUse from './landUse.js';

const { PI, sin, cos, abs, floor, hypot } = Math;

// 浴場地磚及嵌石盤的高度同時用於最初站位與後續自由走動。
export function courtLevel(u, z) {
  if (z > 385.5 && z < 514.5 && u > 20.5 && u < 72.5) {
    const mosaic = hypot(u - 29.5, z - 450);
    if (mosaic < 5.1) return 12.225;
    if (mosaic < 6.05) return 12.19;
    return 12.106;
  }
  return 12.006;
}

// 離水留出岸牆和繫纜柱的寬度。主路與陶市已有自己的步行帶，
// 賽場的兩道觀眾席之間只留給原有的車隊、攤販和觀賽人群。
function ground(x, z, margin = 0) {
  const r = hypot(x, z);
  const u = abs(x);
  if (z > 0 && u < margin + (r > 1300 ? 27 : 10.5)) return 0;
  if (r > 352.1 + margin && r < 548 - margin) {
    if (x > 80 - margin && x < 90 + margin && z > 383 - margin && z < 487 + margin) return 0;
    return courtLevel(u, z);
  }
  if ((r > 752 + margin && r < 844 - margin) || (r > 956 + margin && r < 1047.8 - margin)) return 12.006;
  return r > 1352.2 + margin && r < 1742 - margin ? 12.006 : 0;
}

// 只在開城時使用。以稀疏格網記住已劃出的折返帶和交談空間，
// 避免兩條相交的路線在同一個路口反覆穿過彼此。
function reservations() {
  const cells = new Map();
  const key = (x, z) => floor(x / 6) * 1024 + floor(z / 6);
  const reserve = (x, z, radius) => {
    const margin = radius + 1.6;
    const cell = { x, z, radius };
    for (let i = floor((x - margin) / 6); i <= floor((x + margin) / 6); i += 1) {
      for (let j = floor((z - margin) / 6); j <= floor((z + margin) / 6); j += 1) {
        const id = i * 1024 + j;
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(cell);
      }
    }
  };
  const taken = (x, z, radius) => {
    const entries = cells.get(key(x, z));
    if (!entries) return false;
    return entries.some((spot) => (
      (spot.x - x) ** 2 + (spot.z - z) ** 2 < (radius + spot.radius) ** 2
    ));
  };
  return { reserve, taken };
}

export default function districtLife({ path, stop, setKind }, walk) {
  const random = sequence(417039);
  const { reserve, taken } = reservations();
  const clear = (x, z, margin) => ground(x, z, margin)
    && !walk.crowded(x, z, margin) && !taken(x, z, margin);

  function gathering(x, z, angle) {
    const count = 1 + Number(random() > .31) + Number(random() < .18);
    const radius = count === 1 ? 0 : .62 + random() * .29;
    if (!clear(x, z, .52 + radius)) return;
    let first;
    for (let i = 0; i < count; i += 1) {
      const a = angle + tau * i / count + (random() - .5) * .34;
      const px = x - sin(a) * radius;
      const pz = z - cos(a) * radius;
      const y = ground(px, pz);
      if (!y) continue;
      const p = stop(px, y, pz, a + (random() - .5) * .64, undefined, count > 1, count === 1);
      first ??= p.arrival;
      p.arrival = first;
    }
    reserve(x, z, .56 + radius);
  }

  function procession(x, z, angle, length, radius, density) {
    const sx = sin(angle);
    const sz = cos(angle);
    const speed = .78 + random() * .61;
    const road = path(0, 0, 0, length, radius, false, speed);
    const perimeter = 2 * road.half;
    const count = Math.max(1, Math.round(length * density * (.57 + random() * .86)));
    // 一至三人同行。短步距的同伴同時出發，兩組之間留出較長空檔。
    const gaps = [];
    let followers = 0;
    let weight = 0;
    for (let i = 0; i < count; i += 1) {
      const together = i < count - 1 && followers < 2 && random() < .36;
      followers = together ? followers + 1 : 0;
      gaps.push(together ? .035 : .33 + random() ** 2 * 1.52);
      weight += gaps[i];
    }
    const unit = (perimeter - count * 1.22) / weight;
    const sample = (p, time) => {
      road.sample(p, time);
      const pos = p.position;
      const along = pos.z;
      const a = p.phase + along * .32;
      const across = pos.x + .073 * sin(a);
      pos.x = x + sx * along + sz * across;
      pos.z = z + sz * along - sx * across;
      pos.y = ground(pos.x, pos.z);
      p.yaw += angle + Math.atan(.02336 * cos(a) * cos(p.yaw) ** 2);
    };
    let offset = random() * perimeter;
    let arrival;
    for (let i = 0; i < count; i += 1) {
      const p = stop(x, 12, z, angle);
      if (gaps[i - 1] === .035) p.arrival = arrival;
      arrival = p.arrival;
      p.range = length + radius * 2 + .25;
      p.offset = offset;
      p.sample = sample;
      p.speed = speed;
      sample(p, 0);
      offset += 1.22 + unit * gaps[i];
    }
    for (let d = 0; d <= length; d += 1) reserve(x + sx * d, z + sz * d, radius + .7);
    for (let d = 2 + random() * 6; d < length; d += 7 + random() * 12) {
      const shift = (random() > .5 ? 1 : -1) * (2.94 + 1.6 * random());
      gathering(x + sx * d + sz * shift, z + sz * d - sx * shift, angle + random() * PI);
    }
  }

  // 沿街廓的切線取樣，遇到柱腳、門廊、樹叢、泉池或轉角就截短。
  // 半徑再加 0.76 m 能容納行人身寬、步態偏移及相鄰取樣點間的空隙。
  function lane(x, z, angle, length, density) {
    const sx = sin(angle);
    const sz = cos(angle);
    const r = .46 + random() * .216;
    let start = 0;
    const end = floor(length);
    for (let d = 0; d <= end; d += 1) {
      const px = x + sx * d;
      const pz = z + sz * d;
      if (d < end && clear(px, pz, r + .76)) continue;
      const span = d - start - 1;
      if (span >= 8) {
        procession(x + sx * start, z + sz * start, angle, span, r, density);
      } else if (span >= 2 && random() < .43) {
        const mid = start + span / 2;
        gathering(x + sx * mid, z + sz * mid, angle + random() * PI);
      }
      start = d + 1;
    }
  }

  // 浴場、陶市後街、橋頭廣場與通海運河。避開既有的攤位和大道。
  setKind('market');
  for (const side of sides) {
    for (const u of [15.3, 31.1, 54.3, 76.5, 96, 104.8]) {
      lane(u * side, 369, (random() - .5) * .021, 163, .295);
    }
    for (const z of [365, 381, 399, 422, 432, 450, 469, 489, 520, 535]) {
      lane(11.8 * side, z, side * PI / 2 + (random() - .5) * .04, 100, .32);
    }
    for (const z of [757, 968]) {
      for (const u of [14, 26, 48, 56]) lane(side * u, z, .012 * side, 73, .24);
    }
    setKind('fleet');
    for (const u of [30.1, 55.1, 86.5]) {
      for (let z = 1356; z < 1718; z += 75) lane(side * u, z, random() * .016, 71, .203);
    }
    setKind('market');
  }

  // 與 city.street 的宅地列距、放射巷角度一致。住宅由內到外變稀，岸邊更熱鬧。
  setKind('street');
  const strips = [
    [352, 548, 8, [354, 382.5, 409.5, 437, 464.5, 491.5, 518.5, 546], .208],
    [752, 844, 17, [754, 778.5, 801, 823.5], .176],
    [956, 1048, 17, [977, 1000, 1022, 1046], .176],
    [1352, 1742, 17, [1354, ...Array.from({ length: 13 }, (_, i) => 1383 + i * 28)], .14],
  ];
  for (const [inner, outer, spokes, streets, density] of strips) {
    for (let i = 1; i < spokes * 2; i += 1) {
      const a = i * PI / spokes;
      for (let r = inner + 2; r < outer - 9; r += 65) {
        lane(sin(a) * r, cos(a) * r, a, Math.min(62, outer - r - 1), density);
      }
    }
    streets.forEach((radius) => {
      const shore = radius - inner < 5 || outer - radius < 5;
      const count = Math.ceil(tau * radius / (shore ? 69 : 43));
      const span = tau * radius / count;
      for (let i = 0; i < count; i += 1) {
        const a = (i + .5) * tau / count;
        const bend = 1.84 * sin(a * 17) + 1.13 * sin(a * 9 + .73);
        const tilt = shore ? 0 : (31.28 * cos(a * 17) + 10.17 * cos(a * 9 + .73)) / radius;
        const block = !shore && radius > 1369
          ? harborLot(a, radius, span, landUse(sin(a) * radius, cos(a) * radius).street) : null;
        const r = radius + (shore ? 0 : bend) + (block?.offset ?? 0) + (random() - .5) * 1.22;
        const heading = a + PI / 2 - tilt + (block?.bend ?? 0) + (random() - .5) * .037;
        const x = sin(a) * r;
        const z = cos(a) * r;
        const half = span * .484;
        lane(x - sin(heading) * half, z - cos(heading) * half, heading,
          half * 2, shore ? .242 : density);
        // 橫巷優先填入有人出入的門前、小院與沿岸空地。
        const cross = a + (random() - .5) * .32;
        lane(x - sin(cross) * 12, z - cos(cross) * 12, cross, 24, density);
      }
    });
  }
}
