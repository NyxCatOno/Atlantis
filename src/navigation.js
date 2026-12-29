import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { breakwater, channelBed, landings } from './breakwater.js';
import { seeded } from './builder.js';
import { highlands } from './hinterland.js';
import { shipSheds, waterfront } from './seafront.js';

const bands = [[250, 350], [550, 750], [1050, 1350]];
const shores = bands.flat();
const sides = [-1, 1];
const cell = (n) => Math.floor(n / 24);
const key = (i, j) => i * 1024 + j;
const grid = new Map();
const noise = new ImprovedNoise();
export const footings = [];

// 與 b.group 使用相同的 +Z 軸和角度。top 接進原有石座內，底面埋在最深海床下。
function dock(x, z, yaw) {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return (kind, u, v, width, depth, top, deck) => {
    const block = {
      kind, yaw, sin, cos, top, deck, halfW: width / 2, halfD: depth / 2,
      x: x + u * cos + v * sin, z: z - u * sin + v * cos, seed: footings.length + 1539,
    };
    footings.push(block);
    const w = Math.abs(cos) * block.halfW + Math.abs(sin) * block.halfD + 4;
    const d = Math.abs(sin) * block.halfW + Math.abs(cos) * block.halfD + 4;
    for (let i = cell(block.x - w); i <= cell(block.x + w); i += 1) {
      for (let j = cell(block.z - d); j <= cell(block.z + d); j += 1) {
        const id = key(i, j);
        if (!grid.has(id)) grid.set(id, []);
        grid.get(id).push(block);
      }
    }
  };
}

waterfront.forEach(({ x, z, yaw, reach, near, w, main, piers, warehouse }) => {
  const add = dock(x, z, yaw);
  if (reach) {
    add('quay', 0, near + reach / 2, w + 3, reach, -1.12, 1.8);
    piers.forEach((length, i) => {
      if (i && !main) return;
      const u = sides[i] * (w * .5 + .62);
      add('deck', u, near + reach + length / 2, 2.54, length, 1.11, 1.57);
      sides.forEach((q) => {
        for (let j = 0; j <= 3; j += 1) {
          add('pile', u + q * 1.28, near + reach + j * length / 3, .48, .48, -1.39, 2.27);
        }
      });
    });
  }
  if (!reach || main || warehouse) {
    sides.forEach((s) => add('tower', s * w * .46, 1.63, 2.38, 8.65, -.24, 12.12));
  }
});

shipSheds.forEach(({ angle, length }) => {
  const radius = 1049.5 + length;
  const add = dock(Math.sin(angle) * radius, Math.cos(angle) * radius, angle);
  [-15.91, 0, 15.91].forEach((u) => add('shed', u, -length / 2, 3.27, length + 1.12, -1.38, 12));
  if (length === 26) {
    add('deck', 0, 8.63, 3.76, 14.4, .18, .73);
    sides.forEach((s) => [1.1, 5.1, 9.1, 13.1].forEach((v) => {
      add('pile', s * 1.88, 1.43 + v, .48, .48, -1.61, 1.81);
    }));
  }
});

const bridge = dock(0, 0, 0);
sides.forEach((s) => {
  bands.forEach(([a, b]) => {
    for (let z = a; z <= b; z += 20) {
      if (z !== 1330) bridge('pier', 6.96 * s, z, 3.75, 4.64, -1.04, 12);
    }
  });
  bridge('gate', s * 7.91, 1359.44, 3.82, 21.2, -2.56, 12);
  bridge('gate', s * 23.39, 1359.44, 4.82, 21.2, -2.56, 12);
});

landings.forEach(({ side, z, edge, length }) => {
  bridge('landing', side * (25 + edge) / 2, z, 25 - edge, length, -.94, 1.84);
});

// 堤身接到圓形燈臺，兩側鏡像。魚群用整條游徑的外接圓預留空間。
export function breakwaterDistance(x, z) {
  const { centerX, fromZ, toZ, width, headZ, radius } = breakwater;
  const dx = Math.abs(x) - centerX;
  const edge = Math.max(0, Math.abs(dx) - width / 2);
  const end = Math.max(0, fromZ - z, z - toZ);
  return Math.min(Math.hypot(edge, end), Math.hypot(dx, z - headZ) - radius);
}

// 可游範圍依渲染地形三角面判斷。地形沿整條運河留空，中央的 0 是缺口，
// 不能當作水深；端塔外側另有伸出海岸的矩形石臺及弧牆基座。
export function coastLevel(x, z, terrain) {
  if (z < 5700 || Math.abs(x) < 25) return -Infinity;
  return terrain ? terrain(x, z) : highlands(x, z, Math.hypot(x, z));
}

export function basin(x, z, terrain) {
  const r = Math.hypot(x, z);
  // 飛行時會將相機投影回半徑 8100，容許正規化產生的浮點誤差。
  if (r > 8100 + 1e-8) return false;
  if (z > 232 && Math.abs(x) < (z > 1348 ? 24.1 : 5.36)) return true;
  if (z > 5700 && r > 6350) {
    if (breakwaterDistance(x, z) < .86) return false;
    if (Math.abs(x) < 53 && z < 6364.7) return false;
    if (Math.abs(x) < 347 && r < 6360) return false;
    return coastLevel(x, z, terrain) < -1.05;
  }
  return bands.some(([a, b]) => r > a + 1.3 && r < b - 1.3);
}

const empty = [];
const local = (x, z) => grid.get(key(cell(x), cell(z))) || empty;

function inside(p, x, z, gap) {
  const dx = x - p.x;
  const dz = z - p.z;
  return Math.abs(dx * p.cos - dz * p.sin) < p.halfW + gap
    && Math.abs(dx * p.sin + dz * p.cos) < p.halfD + gap;
}

export function swimRoom(x, z, terrain) {
  if (!basin(x, z, terrain)) return false;
  if (z > 235 && z < 1314 && Math.abs(x) >= 4.76 && Math.abs(x) <= 9.5
    && !bands.some(([a, b]) => z > a && z < b && Math.abs((z - a) % 20 - 10) < 7.1)) return false;
  return !local(x, z).some((p) => p.kind !== 'deck'
    && inside(p, x, z, p.kind === 'pile' ? .44 : .78));
}

// 進入水面時不可落入碼頭內。棧板下方可游泳，上浮時留在板底。
export function quayLimits(x, z, previousY) {
  let floor = -Infinity;
  let ceiling = Infinity;
  if (z > breakwater.fromZ - .5 && breakwaterDistance(x, z) < .44) {
    const head = Math.hypot(Math.abs(x) - breakwater.centerX, z - breakwater.headZ);
    floor = (head < breakwater.radius + .44 ? 3.1 : 3.55) + .47;
  }
  for (const p of local(x, z)) {
    if (!inside(p, x, z, p.kind === 'deck' ? .4 : .44)) continue;
    if (p.kind === 'deck' && previousY < Math.max(.54, p.top)) {
      ceiling = Math.min(ceiling, p.top - .39);
      continue;
    }
    floor = Math.max(floor, p.deck + .47);
    if (p.kind === 'quay') {
      const u = (x - p.x) * p.cos - (z - p.z) * p.sin;
      const v = (x - p.x) * p.sin + (z - p.z) * p.cos + p.halfD;
      const tread = Math.min(23, 2 * p.halfD) / 21;
      const row = Math.max(0, Math.floor((v - .8) / tread + .5));
      if (Math.abs(u) < (2 * p.halfW - 3) * .32 + .48 && row < 21) {
        floor = Math.max(floor, 2.24 + 10.2 * (1 - row / 21));
      }
    }
  }
  return [floor, ceiling];
}

// 逐段測試避免斜向加速穿過細木樁。分軸移動使鏡頭沿牆滑行。
export function swimStep(position, dx, dz, terrain) {
  const steps = Math.ceil(Math.hypot(dx, dz) / .28);
  for (let i = 0; i < steps; i += 1) {
    const x = position.x + dx / steps;
    if (swimRoom(x, position.z, terrain)) position.x = x;
    const z = position.z + dz / steps;
    if (swimRoom(position.x, z, terrain)) position.z = z;
  }
}

// 三條水道的沙洲，攝影機與網格共用同一高度函數。
export function sandLevel(x, z) {
  let bank = Infinity;
  let scour = 0;
  const width = Math.abs(x);
  if (z > 1300 && z < 6391 && width < 52) {
    // 護岸旁的沉積層沿兩岸堆高，轉過港角再伸入海中，避免沙脊橫穿入口。
    const end = Math.max(1350 - z, z - 6364, 0);
    bank = Math.hypot(Math.max(0, 25 - width), end);
    const bend = channelBed.bend * Math.sin(z * channelBed.frequency);
    const center = Math.min(1, Math.max(0, 1 - Math.abs(x - bend) / channelBed.halfRun));
    scour = channelBed.scour * center ** 2 * Math.max(0, 1 - end / channelBed.bankWidth);
  } else if (z < 1377) {
    const r = Math.hypot(x, z);
    for (const shore of shores) bank = Math.min(bank, Math.abs(r - shore));
  }
  const shallow = Math.max(0, 1 - bank / channelBed.bankWidth);
  const floor = -channelBed.depth - scour + channelBed.bankRise * shallow * shallow
    + .74 * Math.sin(z * .206 + Math.sin(x * .25))
    + .4 * Math.sin(x * .46 + z * .126) + .22 * Math.cos(z * .67 - x * .294)
    + .057 * Math.sin(x * 3.77 + z * 2.23 + Math.cos(x * .911)) + .028 * Math.cos(z * 5.3);
  if (z < 6320) return floor;
  // 海門基腳前堆積的沙洲蓋住運河切口側緣，出海後逐漸轉入有高低起伏的陸棚。
  const ledge = Math.max(0, 1 - Math.abs(z - 6363) / 16)
    * Math.max(0, Math.min(1, (width - 13) / 11, (160 - width) / 45));
  const shelf = Math.min(1, (z - 6320) / 225);
  return floor + ledge * (-8.85 - floor)
    + shelf * shelf * (3 - 2 * shelf) * (.81 * Math.sin(x * .081 + z * .054)
      + .62 * Math.sin(z * .129 + 1.3 * Math.cos(x * .055)) - 1.55);
}

// 依海床格子決定礁石與海草。碰撞與幾何使用相同的位置和高度，保留最近的九乘九格。
const tiles = new Map();
export function seabedTile(i, j) {
  const id = key(i, j);
  if (tiles.has(id)) return tiles.get(id);
  const items = [];
  const rand = seeded(Math.imul(i + 18931, 7841) ^ Math.imul(j, 9345857));
  for (let k = 0; k < 22; k += 1) {
    const x = 16 * i + rand() * 16 - 8;
    const z = 16 * j + rand() * 16 - 8;
    const f = .5 + noise.noise(x * .153, z * .155, 4);
    const grass = k > 12;
    const w = grass ? .31 + rand() * 1.08 : .084 + Math.max(.03, f) * rand() ** 2 * 2.58;
    const y = sandLevel(x, z) - (grass ? 0 : .18 * w);
    const h = grass ? w : Math.min(w * (.38 + rand() * .57), (-7.32 - y) / 1.2);
    const d = w * (.55 + rand() * .5);
    const yaw = rand() * 6.28;
    if (grass && f < .44) continue;
    items.push({ x, y, z, w, h, d, yaw, grass, shade: .46 + rand() * .85 });
  }
  if (tiles.size >= 81) tiles.delete(tiles.keys().next().value);
  tiles.set(id, items);
  return items;
}

// 塊石堆在基腳前，水流較強的遠端只留下碎礫。
const reefs = new WeakMap();
export function apron(block) {
  if (reefs.has(block)) return reefs.get(block);
  const fragments = [];
  const rand = seeded(block.seed * 2791);
  for (let side = 0; side < 4; side += 1) {
    const yaw = block.yaw + side * Math.PI / 2;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const span = side % 2 ? block.halfD : block.halfW;
    const edge = side % 2 ? block.halfW : block.halfD;
    for (let a = -span; a < span; a += .43 + .62 * rand()) {
      const n = 1 + Math.floor(3 * rand());
      for (let j = 0; j < n; j += 1) {
        const out = .31 + rand() ** 2 * 1.98;
        const u = a + rand() * .47;
        const x = block.x + cos * u + sin * (edge + out);
        const z = block.z - sin * u + cos * (edge + out);
        const w = .096 + rand() ** 2 * 1.11 / (.75 + out * .65);
        const y = sandLevel(x, z) - .14 * w;
        const h = Math.min(w * (.4 + rand() * .47), (-7.32 - y) / 1.2);
        fragments.push({ x, y, z, w, h, d: .81 * w, yaw: rand() * 6.28, shade: .46 + .58 * rand() });
      }
    }
  }
  reefs.set(block, fragments);
  return fragments;
}

function clearance(p, x, z) {
  const range = 1.22 * Math.max(p.w, p.d) + .43;
  const sq = (x - p.x) ** 2 + (z - p.z) ** 2;
  if (sq >= range * range) return -Infinity;
  return p.y + .47 + p.h * 1.22 * Math.sqrt(1 - sq / (range * range));
}

export function swimFloor(x, z, terrain) {
  let ground = Math.max(sandLevel(x, z), coastLevel(x, z, terrain)) + .91;
  for (let i = Math.round((x - 6) / 16); i <= Math.round((x + 6) / 16); i += 1) {
    for (let j = Math.round((z - 6) / 16); j <= Math.round((z + 6) / 16); j += 1) {
      for (const p of seabedTile(i, j)) {
        if (!p.grass) ground = Math.max(ground, clearance(p, x, z));
      }
    }
  }
  for (const p of local(x, z)) {
    if (p.kind === 'pile' || p.kind === 'deck' || !inside(p, x, z, 4)) continue;
    for (const fragment of apron(p)) ground = Math.max(ground, clearance(fragment, x, z));
  }
  return ground;
}
