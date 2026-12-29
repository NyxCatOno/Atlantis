import { onTowpath } from './towpathLife.js';
import { harborBend } from './harborLots.js';
import landUse from './landUse.js';
import { landings } from './breakwater.js';
import { courtLevel } from './districtLife.js';
import { palaceHeight } from './palace.js';
import { shipSheds, waterfront } from './seafront.js';

const { abs, atan2, cos, floor, min, PI, sin, sqrt } = Math;
const tile = (v) => floor(v / 32);
const key = (i, j) => i * 128 + j;
const docks = new Map();

// 碼頭低於城牆，與城內建築的碰撞高度不同。只將每座碼頭的局部座標
// 和範圍登記一次，在相鄰的水面格子裡再精確區分石階、繫纜柱及木板。
function index(site, width, start, end) {
  const { x, z, yaw } = site;
  const c = cos(yaw);
  const s = sin(yaw);
  const u = x + (start + end) * .5 * s;
  const v = z + (start + end) * .5 * c;
  const w = width * abs(c) + (end - start) * .5 * abs(s);
  const d = width * abs(s) + (end - start) * .5 * abs(c);
  const entry = { ...site, c, s };
  for (let i = tile(u - w); i <= tile(u + w); i += 1) {
    for (let j = tile(v - d); j <= tile(v + d); j += 1) {
      const id = key(i, j);
      if (!docks.has(id)) docks.set(id, []);
      docks.get(id).push(entry);
    }
  }
}

waterfront.forEach((dock) => {
  if (dock.reach) index(dock, dock.w / 2 + 2, 5.95, dock.near + dock.reach + Math.max(...dock.piers));
});
shipSheds.forEach(({ angle, length }) => {
  const r = 1049.5 + length;
  index({ x: r * sin(angle), z: r * cos(angle), yaw: angle, length }, 18, -length - 2, 0);
});

function landing(x, z, low, margin, heading = false) {
  if (z > 1380 && low) {
    if (heading) return 0;
    const onDock = landings.some((site) => site.side * x > site.edge + .535 + margin
      && site.side * x < site.edge + 2.12 - margin
      && Math.abs(z - site.z) < site.length / 2 - 2.3 - margin);
    return onDock ? 1.841 : 0;
  }
  const sites = docks.get(key(tile(x), tile(z)));
  if (!sites) return 0;
  for (const site of sites) {
    const { c, s, length, reach, w, yaw } = site;
    if (low !== Boolean(reach)) continue;
    const u = (x - site.x) * c - (z - site.z) * s;
    const v = (x - site.x) * s + (z - site.z) * c;
    if (length) {
      if (abs(u) < 17.1 - margin && v > -length - 1.26 && v < .25 - margin) {
        return heading ? yaw + PI / 2 : 11.974;
      }
      continue;
    }
    if (v < 5.96 + margin) continue;
    const end = site.near + reach;
    const stairEnd = 4.45 + min(23, reach);
    if (v < stairEnd + margin && abs(u) < w * .37 + .34 + margin) continue;
    // 保留木樁內緣 1.04 m 的半寬，可從石台跨上木板，不能由側方踏空。
    const plank = (u < 0 || site.main) && abs(abs(u) - w / 2 - .62) < 1.04 - margin;
    if (v >= end) {
      if (plank && v < end + site.piers[Number(u > 0)] - margin) return heading ? yaw : 1.574;
    } else if (abs(u) < .5 * w + 1.585 - margin && (v < end - margin || plank)) {
      if (heading) return yaw + (v > stairEnd + 1 && !plank ? PI / 2 : 0);
      return 1.799;
    }
  }
  return 0;
}

// 兩段運貨車道的折返半徑為 3.79 m。轉彎處另留車轅、馬頭掃過的空間。
function carriageWidth(z) {
  const edge = z < 900 ? min(z - 205, 818 - z) : min(z - 982, 1324 - z);
  if (edge < -7) return 0;
  if (edge < 5) return 6.14;
  if (edge < 14) return 6.85;
  if (edge < 21) return 3.27 + 3.58 * (21 - edge) / 7;
  return 3.27;
}

function ground(x, z, fromY, margin) {
  if (fromY < 3) return fromY < 1 ? 0 : landing(x, z, true, margin);
  if (onTowpath(x, z, margin)) return 12.006;
  const u = abs(x);
  const r = sqrt(x * x + z * z);
  if (z > 197 && u < 8) {
    const width = carriageWidth(z);
    if (width && u < width + margin) return 0;
  }
  if (r < 249 - margin) {
    const level = palaceHeight(x, z);
    if (level === 51 && u < 14 && z > -61 && z < 13.2) return 51.035;
    return level + .008;
  }
  // 一條橋畔引水渠與兩旁的欄杆。越過城門後可再轉入兩側街巷。
  if (z > 0 && z < 1368 && (z < 844 || z > 956)
    && x > -5.99 + margin && x < 7.66 - margin) return 12.007;
  // 外港拱門橫跨通海運河，上方石板把橋面與兩岸街道接通。
  if (z > 1350 + margin && z < 1369 - margin && u < 28.7) return 11.99;
  if (r > 351 + margin && r < 549 - margin) return courtLevel(u, z);
  if (r > 751 + margin && r < 1049 - margin) {
    // 賽場內外兩圈步道，避開競車、看臺前排與售貨棚。
    if (r > 844 - margin && r < 956 + margin) {
      if (z > 0 && u < 17 - margin && (r < 856.55 - margin || r > 930.15 + margin)) {
        return r > 850 && r < 950 ? 12.055 : 12.006;
      }
      if ((r > 854 + margin && r < 856.55 - margin)
        || (r > 930.15 + margin && r < 938.34 - margin)) return 12.055;
      return 0;
    }
    return 12.006;
  }
  if (r > 1048 && r < 1076) return landing(x, z, false, margin);
  if (r > 1351 + margin && r < 1742 - margin && (z < 0 || u > 28 + margin)) return 12.006;
  return 0;
}

// 只提供街廓的主軸方向，不綁定車道或固定折返點。橫巷入口優先往徑向走，
// 兩排屋之間則順著 city.street 排屋的位移曲線。左右與是否轉彎由行人決定。
function bearing(x, z, y) {
  if (y > 11 && onTowpath(x, z, 0)) return 0;
  if (z > 1365 && z < 1369 && abs(x) < 29) return PI / 2;
  if (y < 2 || y === 11.974) return landing(x, z, y < 2, 0, true);
  const u = abs(x);
  const r = sqrt(x * x + z * z);
  const a = atan2(x, z);
  if (z > 0 && u < 10 && r < 844) return 0;
  if (r < 250) {
    if (r > 238) return a + PI / 2;
    if (abs(z) < 4.25 && u > 34) return PI / 2;
    return u > 10 && ((z > 36 && z < 54) || z > 120 || z < -94) ? PI / 2 : 0;
  }
  if (r > 844 && r < 956) return a + PI / 2;
  if (z > 0 && (u < 98 || (r < 550 && u < 110))) return 0;
  const spokes = r < 550 ? 8 : 17;
  if (abs(sin(a * spokes)) * r < 4.5 * spokes) return a;
  const bend = r > 1369 && r < 1750 ? harborBend(a, r, landUse(x, z).street) : 0;
  return a + PI / 2 - (31.28 * cos(a * 17) + 10.17 * cos(a * 9 + .73)) / r + bend;
}

export default function pedestrianMap(walk) {
  function height(x, z, fromY, margin = .37) {
    const y = ground(x, z, fromY, margin);
    if (!y || abs(y - fromY) >= .55) return 0;
    // 薄鋪面和石盤不會提高可跨越的牆高，碰撞基準與玩家步行相同。
    if (y > 11) {
      const base = y < 12.3 ? 12 : Math.min(51, y - .008);
      if (walk.obstructed(x, base, z, margin)) return 0;
    }
    return y;
  }

  // 任一沿途點不通就換目的地。連續更新踏面高度，整條樓梯皆可通行，
  // 但即使目標在同一層，也不能跳過中途的階差、矮牆和水道。
  function reachable(x, y, z, tx, tz, margin = .37) {
    const dx = tx - x;
    const dz = tz - z;
    const steps = Math.max(1, Math.ceil(sqrt(dx * dx + dz * dz) / .4));
    let level = y;
    for (let i = 1; i <= steps; i += 1) {
      level = height(x + dx * i / steps, z + dz * i / steps, level, margin);
      if (!level) return 0;
    }
    return level;
  }

  return { height, reachable, bearing };
}
