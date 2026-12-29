import { MathUtils } from 'three';

const { abs, atan2, cos, floor, hypot, max, min, PI, sin } = Math;
const { clamp } = MathUtils;
const difference = (a, b) => atan2(sin(a - b), cos(a - b));
const key = (x, z) => floor(x / 4) * 4096 + floor(z / 4);

// 每人獨立取樣，畫面內外增減行人不會改變別人的決定。
function draw(s) {
  s.seed = Math.imul(s.seed, 1664525) + 1013904223;
  return (s.seed >>> 0) / 4294967296;
}

function start(p, i) {
  const { x, z, y } = p.position;
  const s = {
    seed: Math.imul(i + 13, 0x9e3779b1), distance: 0, wait: 0, attention: 0,
    stride: p.speed ? 1 : 0, speed: p.speed, pace: p.speed, bearing: p.yaw, x, z, linger: 0, blocked: 0,
    vx: 0, vy: 0, vz: 0, left: 0, gaze: null, next: null, escort: -1, follow: 0,
  };
  s.pace = (p.speed || 1.06) * (.82 + draw(s) * .36);
  s.speed = p.speed ? s.pace : 0;
  const length = 1.1 + 6 * draw(s);
  const leader = p.companion?.journey;
  if (leader && p.speed) {
    s.speed = leader.speed;
    s.pace = leader.pace;
  }
  s.x += length * sin(p.yaw);
  s.z += length * cos(p.yaw);
  s.linger = 5 + 20 * draw(s);
  // 市集掌櫃、低浮台上的候船人留在原處，其餘停留者會在交談或看風景後離開。
  if (!p.speed) {
    s.wait = p.stationed || y < .9 ? Infinity : 6 + draw(s) * 28;
    if (leader && Number.isFinite(leader.wait)) s.wait = leader.wait;
    s.x = x;
    s.z = z;
  }
  s.left = .26 * draw(s);
  p.journey = s;
}

// 先考慮上一段的方向與附近街道的主軸，路口另有機會轉向左右支巷。
// 每次決定都由腳下出發，試走的線段需連續通過樹幹、台階和車道檢查。
function destination(p, map, close) {
  const { journey: s, position: { x, y, z } } = p;
  s.escort = -1;
  const side = draw(s) > .5 ? 1 : -1;
  let forward = map.bearing(x, z, y);
  if (cos(forward - s.bearing) < 0) forward += PI;
  const turn = draw(s) < .27 ? side * PI / 2 : 0;
  const length = 3.6 + draw(s) * 6;
  const bend = (draw(s) - .5) * .38;
  const choices = [
    forward + bend + turn, s.bearing + bend * .4, forward,
    forward + side * PI / 2, forward - side * PI / 2, forward + PI,
    s.bearing + .77, s.bearing - .77, p.yaw + PI,
  ];
  for (let i = 0; i < choices.length; i += 1) {
    const a = choices[i];
    const fallback = i < 6 ? 3.1 : 1.13;
    const step = i < 3 ? length : fallback;
    const tx = x + sin(a) * step;
    const tz = z + cos(a) * step;
    // 高空遠景逐步驗證下一落點，避免一次掃過數萬人的整條候選路。
    if (close && !map.reachable(x, y, z, tx, tz, .34)) continue;
    if (!close && !map.height(x + sin(a) * .3, z + cos(a) * .3, y, .34)) continue;
    s.bearing = a;
    s.x = tx;
    s.z = tz;
    s.blocked = 0;
    return;
  }
  s.wait = .86 + draw(s) * 1.4;
  s.x = x;
  s.z = z;
  s.bearing = p.yaw + 2 * draw(s) - 1;
}

function nearby(p, neighbors, observer) {
  const { position: eye } = observer;
  const { x, y, z } = p.position;
  const id = key(x, z);
  const list = [];
  for (let i = id - 4096; i <= id + 4096; i += 4096) {
    for (let j = i - 1; j <= i + 1; j += 1) {
      let q = neighbors.get(j);
      while (q) {
        const position = q.position;
        if (p !== q && abs(position.y - y) < .91
          && (position.x - x) ** 2 + (position.z - z) ** 2 < 12.25) list.push(q);
        q = q.journey.next;
      }
    }
  }
  if (eye.y > y + .1 && eye.y < y + 2.35 && (eye.x - x) ** 2 + (eye.z - z) ** 2 < 12.25) {
    list.push(observer);
  }
  return list;
}

// 同伴並肩的空間不足時，讓後方的人跟在斜後方。過遠或隔牆便自行選路。
function together(p, map) {
  const { companion, journey: s, position: { x, y, z } } = p;
  if (!companion?.coverage || !companion.journey) return false;
  const { x: tx, z: tz } = companion.position;
  const d = hypot(tx - x, tz - z);
  if (d > 4.5 || !map.reachable(x, y, z, tx, tz, .31)) return false;
  const { yaw } = companion;
  const dx = sin(yaw);
  const dz = cos(yaw);
  const side = (x - tx) * dz - (z - tz) * dx < 0 ? -1 : 1;
  const u = tx + side * dz * 1.07 + .67 * dx;
  const v = tz - side * dx * 1.07 + .67 * dz;
  const wide = map.reachable(x, y, z, u, v, .36);
  s.x = wide ? u : tx;
  s.z = wide ? v : tz;
  s.bearing = yaw;
  s.escort = wide ? max(0, companion.journey.speed + (hypot(u - x, v - z) - .67) * 1.5)
    : max(0, (d - .97) * 1.85);
  s.follow = .32;
  return true;
}

function rest(p, list, map) {
  const { journey: s, position: { x, y, z } } = p;
  const partner = list?.find((q) => {
    if (q.cart || !q.journey || q.journey.wait || q.coverage < .8 || p.coverage < .8) return false;
    const { x: u, z: v } = q.position;
    const span = (u - x) ** 2 + (v - z) ** 2;
    return span > 1.44 && span < 4.5 && map.reachable(x, y, z, u, v, .33);
  });
  s.gaze = partner ?? null;
  s.wait = (partner ? 3.1 : 1.1) + draw(s) * 3.6;
  if (partner) {
    const other = partner.journey;
    other.gaze = p;
    other.wait = s.wait;
    other.linger = 10 + draw(other) * 29;
    partner.talk = true;
    partner.look = false;
  }
  s.linger = 10 + draw(s) * 29;
  p.talk = !!partner;
  p.look = !partner && draw(s) < .41;
}

function advance(p, map, dt, neighbors, observer) {
  const { journey: s, position: { x, y, z } } = p;
  const close = !!neighbors;
  const byRoad = abs(x) < 9 && z > 192;
  const list = close && (!s.wait || s.speed || byRoad) ? nearby(p, neighbors, observer) : null;
  if (s.linger <= 0 && !s.wait) rest(p, list, map);
  if (s.wait > 0) {
    s.wait = max(0, s.wait - dt);
    if (s.gaze && (!s.gaze.coverage
      || hypot(s.gaze.position.x - x, s.gaze.position.z - z) > 2.9)) s.wait = 0;
    if (s.wait === 0) {
      s.gaze = null;
      p.talk = false;
      p.look = false;
      destination(p, map, close);
    }
  } else {
    s.linger -= dt;
    s.follow -= dt;
    const join = p.companion && close && s.follow <= 0 && s.blocked < .23;
    if (join) {
      s.follow = .63;
      if (!together(p, map)) s.escort = -1;
    }
    if (s.blocked > .67 || (s.escort < 0 && hypot(s.x - x, s.z - z) < .46)
      || (s.escort >= 0 && !close)) destination(p, map, close);
  }

  let aim = atan2(s.x - x, s.z - z);
  let speed = s.pace;
  let glance = 0;
  if (s.wait > 0) {
    speed = 0;
    aim = s.gaze ? atan2(s.gaze.position.x - x, s.gaze.position.z - z) : p.yaw;
  }
  if (list) {
    if (s.escort >= 0 && !s.wait) speed = min(speed * 1.18, s.escort);
    // 前方優先讓行，避免兩個人迎面時同時改向又立刻相撞。
    const dx = sin(aim);
    const dz = cos(aim);
    let steer = 0;
    let threat = 0;
    for (const neighbor of list) {
      const q = neighbor.position;
      const u = q.x - x;
      const v = q.z - z;
      const vx = neighbor.journey?.vx ?? 0;
      const vz = neighbor.journey?.vz ?? 0;
      // 車輪寬於馬身，車轅轉彎時還會向外掃。以相對速度預看交錯的瞬間，
      // 從後方趕上的車也會讓人先看一眼，再向路側讓開。
      if (neighbor.cart) {
        const rx = vx - speed * dx;
        const rz = vz - speed * dz;
        const t = clamp(-(u * rx + v * rz) / (rx * rx + rz * rz + .001), 0, 1.24);
        const gap = hypot(u + rx * t, v + rz * t) - neighbor.radius;
        if (gap >= 1.43) continue;
        const urgency = clamp((1.43 - gap) / 1.13, 0, 1) * (1 - .32 * t);
        if (urgency > threat) {
          threat = urgency;
          steer = u * dz - v * dx > 0 ? -1 : 1;
          glance = difference(atan2(u, v), p.yaw);
        }
        continue;
      }
      const along = u * dx + v * dz;
      if (s.wait || along < 0 || along > 2.52) continue;
      const closing = speed - vx * dx - vz * dz;
      const ahead = clamp(along / max(.1, closing), 0, .65);
      const across = u * dz - v * dx + ahead * (vx * dz - vz * dx);
      const width = neighbor === observer ? 1.1 : .88;
      if (abs(across) >= width) continue;
      const urgency = (1 - abs(across) / width) * (1 - along / 2.52)
        * clamp(1.85 - along + closing, .11, 1);
      if (urgency > threat) {
        threat = urgency;
        steer = across > .08 ? -1 : 1;
      }
    }
    if (s.wait && glance) {
      aim = p.yaw;
    } else {
      aim += steer * min(1.24, threat * 2.12);
      speed *= 1 - .43 * threat;
    }
  }
  const angle = difference(aim, p.yaw);
  s.attention += (clamp(glance || angle, -.6, .6) - s.attention) * min(1, dt * 6);
  p.yaw += clamp(angle, -dt * 2.84, dt * 2.84);
  speed *= clamp(1.44 - abs(angle) * .91, 0, 1);
  s.speed += clamp(speed - s.speed, -3.53 * dt, 1.77 * dt);
  const step = min(.34, s.speed * dt);
  s.vx = 0;
  s.vy = 0;
  s.vz = 0;
  if (step < .00001) return;
  const tx = x + step * sin(p.yaw);
  const tz = z + step * cos(p.yaw);
  const ty = map.height(tx, tz, y, .34);
  if (!ty || list?.some((neighbor) => {
    const q = neighbor.position;
    const gap = (q.x - tx) ** 2 + (q.z - tz) ** 2;
    const spacing = neighbor === observer ? .74 : .64;
    return gap < (neighbor.cart ? neighbor.radius + .34 : spacing) ** 2
      && gap < (q.x - x) ** 2 + (q.z - z) ** 2;
  })) {
    s.speed = 0;
    s.blocked += dt;
    if (!ty && abs(angle) < .35) s.blocked = .75;
    return;
  }
  s.vx = (tx - x) / dt;
  s.vy = (ty - y) / dt;
  s.vz = (tz - z) / dt;
  s.blocked = 0;
}

export default function strolling(actors, map, traffic) {
  const neighbors = new Map();
  const add = (p) => {
    const id = key(p.position.x, p.position.z);
    p.journey.next = neighbors.get(id);
    neighbors.set(id, p);
  };
  actors.forEach(start);
  return (active, dt, eye, time, cycle) => {
    if (dt <= 0) return;
    const observer = { position: eye };
    neighbors.clear();
    traffic?.(eye, time, cycle, add);
    for (const p of active) {
      if (p.distance <= 116 ** 2) add(p);
    }
    for (const p of active) {
      const { journey: s, position } = p;
      const close = p.distance <= 112 ** 2;
      // 近景逐幀解算。遠處依每人的步調交錯查詢地圖，兩次決定間平滑走完該步。
      let left = dt;
      while (left > 0) {
        if (close) {
          advance(p, map, dt, neighbors, observer);
          s.left = dt;
        } else if (s.left <= 0) {
          s.left = .21 + draw(s) * .051;
          advance(p, map, s.left, null, observer);
        }
        const seconds = min(s.left, left);
        s.left -= seconds;
        left -= seconds;
        position.x += s.vx * seconds;
        position.y += s.vy * seconds;
        position.z += s.vz * seconds;
        s.distance += hypot(s.vx, s.vz) * seconds;
      }
      const stride = min(1, s.speed / .64);
      s.stride += clamp(stride - s.stride, -dt * 4.3, dt * 4.3);
      p.speed = s.speed;
    }
  };
}
