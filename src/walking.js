import { bark, husk } from './botany.js';
import { altitude } from './land.js';
import { palaceHeight } from './palace.js';
import { marketLane } from './coastalMarket.js';
import { streetHeight } from './hinterland.js';

const EYE = 1.75;
const RADIUS = 0.33;
const STEP = 0.42;
const MAX_CLEARANCE = 1.5;
const CELL = 16;
const cell = (n) => Math.floor(n / CELL);
const key = (i, j) => (i * 1024) + j;

// 旋製陶器與石鼓的原點在器底，從剖面讀出高度和最寬處，每批只算一次。
function latheBounds(geometry) {
  const { points } = geometry.parameters;
  let low = Infinity;
  let high = -Infinity;
  let radius = 0;
  points.forEach(({ x, y }) => {
    radius = Math.max(radius, Math.abs(x));
    low = Math.min(low, y);
    high = Math.max(high, y);
  });
  return { low, high, radius };
}

// 城內建築只在載入時建一次索引。查詢時只檢查相機所在的格子。
export function createWalk(batches, scene = batches[0]?.parent) {
  const indexMarket = scene?.userData?.indexMarket;
  const atMarket = (x, z) => Boolean(indexMarket) && marketLane(x, z);
  const floor = (x, z) => (atMarket(x, z) ? streetHeight(x, z) : altitude(x, z, palaceHeight)) + EYE;
  const cells = new Map();
  const insert = (shape, w, d) => {
    const x0 = cell(shape.x - w - MAX_CLEARANCE);
    const x1 = cell(shape.x + w + MAX_CLEARANCE);
    const z0 = cell(shape.z - d - MAX_CLEARANCE);
    const z1 = cell(shape.z + d + MAX_CLEARANCE);
    for (let i = x0; i <= x1; i += 1) {
      for (let j = z0; j <= z1; j += 1) {
        const id = key(i, j);
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(shape);
      }
    }
  };

  // The outer district is independent of the builder. Preserve the same
  // oriented box test for houses, vendor counters, supports and streetware.
  if (indexMarket) {
    function box(x, y, z, turn, pitch, width, height, depth) {
      if (pitch || !marketLane(x, z, 30)) return;
      const bottom = y - height / 2;
      const top = y + height / 2;
      if (bottom >= 14 || top <= 12) return;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      const w = width / 2;
      const d = depth / 2;
      insert({ x, z, bottom, top, cos, sin, w, d },
        Math.abs(w * cos) + Math.abs(d * sin), Math.abs(w * sin) + Math.abs(d * cos));
    }
    function round(x, z, radius) {
      const bottom = streetHeight(x, z);
      insert({ x, z, bottom, top: bottom + EYE, radius }, radius, radius);
    }
    indexMarket(box, round);
  }
  batches.forEach(({ geometry, material, instanceMatrix, count }) => {
    // 樹幹的兩種建模方式分別使用整棵樹、主幹半徑作為水平縮放量。
    if (material === bark || material === husk) {
      const m = instanceMatrix.array;
      for (let i = 0; i < count * 16; i += 16) {
        const size = Math.hypot(m[i], m[i + 2]);
        const radius = size < 1 ? size : size * .036;
        const bottom = m[i + 13] - (size < 1 ? m[i + 5] * .5 : 0);
        const top = bottom + m[i + 5];
        insert({ x: m[i + 12], z: m[i + 14], bottom, top, radius, tree: true }, radius, radius);
      }
      return;
    }
    const lathe = geometry.type === 'LatheGeometry' ? latheBounds(geometry) : null;
    const round = lathe !== null || geometry.type === 'CylinderGeometry';
    if (!round && geometry.type !== 'BoxGeometry' && !geometry.userData?.chamfer) return;
    if (round && geometry.parameters.openEnded) return;
    const m = instanceMatrix.array;
    for (let i = 0; i < count * 16; i += 16) {
      // 梁架、斜頂、斜坡和水面下的基座都不在行走層。
      if (Math.abs(m[i + 4]) + Math.abs(m[i + 6]) > 0.001) continue;
      const h = Math.abs(m[i + 5]);
      const y = m[i + 13];
      const bottom = y + h * (lathe ? lathe.low : -0.5);
      const top = y + h * (lathe ? lathe.high : 0.5);
      if (top < 12 + STEP || bottom > 53 || top - bottom < 0.1) continue;
      const x = m[i + 12];
      const z = m[i + 14];
      if (bottom > 14 && (Math.abs(x) > 250 || Math.abs(z) > 250)) continue;
      const width = Math.hypot(m[i], m[i + 2]);
      const depth = Math.hypot(m[i + 8], m[i + 10]);
      if (width < 0.08 || depth < 0.08) continue;
      if (round) {
        const r = Math.max(width, depth) * (lathe ? lathe.radius : 1);
        // 小油燈、器身彩帶等不另加一圈碰撞範圍。
        if (lathe && (r < 0.18 || top - bottom < 0.31)) continue;
        insert({ x, z, bottom, top, radius: r }, r, r);
      } else {
        const cos = m[i] / width;
        const sin = -m[i + 2] / width;
        const w = width / 2;
        const d = depth / 2;
        insert({ x, z, bottom, top, cos, sin, w, d },
          Math.abs(w * cos) + Math.abs(d * sin), Math.abs(w * sin) + Math.abs(d * cos));
      }
    }
  });

  // y 是出發點的眼高。目的地依實際階面判斷淨空，不受鏡頭平滑插值影響。
  function blocked(x, y, z) {
    const eye = floor(x, z);
    if (eye <= EYE || Math.abs(eye - y) > 0.85) return true;
    return occupied(x, z, eye);
  }

  // 配置行人時預留折返和並肩的寬度。玩家行走仍保留原有樹下穿行範圍。
  function occupied(x, z, eye, margin = RADIUS, trees = false) {
    const list = cells.get(key(cell(x), cell(z)));
    if (!list) return false;
    const ankle = eye - EYE + STEP;
    for (let i = 0; i < list.length; i += 1) {
      const o = list[i];
      if ((!trees && o.tree) || o.top <= ankle || o.bottom >= eye + 0.15) continue;
      const dx = x - o.x;
      const dz = z - o.z;
      if (o.radius) {
        if ((dx * dx) + (dz * dz) < (o.radius + margin) ** 2) return true;
      } else {
        // 將相機圓截面換算到建築局部座標，保留環狀街廓的斜角與轉角。
        const u = Math.max(0, Math.abs((dx * o.cos) - (dz * o.sin)) - o.w);
        const v = Math.max(0, Math.abs((dx * o.sin) + (dz * o.cos)) - o.d);
        if ((u * u) + (v * v) < margin * margin) return true;
      }
    }
    return false;
  }
  const crowded = (x, z, margin) => occupied(x, z, 12 + EYE, margin, true);
  // 移動中的居民也要避開上層庭院的樹幹。沿用同一索引，免再掃過建築。
  const obstructed = (x, y, z, margin) => occupied(x, z, y + EYE, margin, true);
  return { blocked, floor, crowded, obstructed, atMarket };
}
