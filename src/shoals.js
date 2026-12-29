import * as THREE from 'three';
import { seeded } from './builder.js';
import fishForm, { fishTypes } from './fishForm.js';
import fishSkin from './fishSkin.js';
import { footings } from './navigation.js';
import { landings } from './breakwater.js';
import { landscapeHeight } from './flight.js';
import offshoreShoals from './offshoreShoals.js';

const tau = 2 * Math.PI;
const { clamp, smoothstep } = THREE.MathUtils;

// 放樣及每幀游動只查詢所在格及鄰格，保留原先的順序以便重現魚群相互避讓。
function vicinity(points, pitch) {
  const bins = new Map();
  const empty = [];
  const key = (x, z) => x * 1024 + z;
  for (const point of points) {
    const a = Math.floor(point.x / pitch);
    const b = Math.floor(point.z / pitch);
    for (let i = a - 1; i <= a + 1; i += 1) {
      for (let j = b - 1; j <= b + 1; j += 1) {
        const id = key(i, j);
        if (!bins.has(id)) bins.set(id, []);
        bins.get(id).push(point);
      }
    }
  }
  return (x, z) => bins.get(key(Math.floor(x / pitch), Math.floor(z / pitch))) || empty;
}

const obstacles = vicinity(footings.filter((p) => p.kind !== 'deck'), 80);

// 在局部切線與半徑方向上保留整群魚的游程、尾鰭和避讓空間。只在放樣時調整，
// 魚接近石牆時能自然完成橢圓轉身，不會被逐幀拉回或突然消失。
function mooringClearance(area, inside, outside) {
  const { cos, sin, x, z } = area;
  const width = area.length + area.width * 1.12 + 1.56;
  const depth = area.depth + area.breadth * 1.12 + 1.56;
  const nearby = obstacles(x, z);
  const free = (a, b) => nearby.every((p) => {
    const dx = a - p.x;
    const dz = b - p.z;
    const c = Math.abs(cos * p.cos - sin * p.sin);
    const s = Math.abs(sin * p.cos + cos * p.sin);
    const w = p.halfW + .9;
    const d = p.halfD + .9;
    return Math.abs(dx * p.cos - dz * p.sin) > w + width * c + depth * s
      || Math.abs(dx * p.sin + dz * p.cos) > d + width * s + depth * c
      || Math.abs(dx * cos + dz * sin) > width + w * c + d * s
      || Math.abs(dx * sin - dz * cos) > depth + w * s + d * c;
  });
  if (free(x, z)) return area;
  if (inside === undefined) return null;
  for (let r = 2; r < 42; r += 2) {
    for (let i = 0; i < 24; i += 1) {
      const direction = i * tau / 24;
      const a = x + r * Math.sin(direction);
      const b = z + r * Math.cos(direction);
      const radius = Math.hypot(a, b);
      if (b > 0 && Math.abs(a) < 24) continue;
      if (radius > inside + depth + 4 && radius < outside - depth - 4 && free(a, b)) {
        return { ...area, x: a, z: b };
      }
    }
  }
  throw new Error('找不到足供整群魚回轉的港內水域');
}

// 靠近碼頭的小群沿堤側覓食，縱向游過木樁與塊石。由附近的既有魚群選取。
function reefShoals(areas) {
  const moved = new Set();
  for (const p of footings) {
    if (p.kind !== 'quay') continue;
    const u = p.halfW + 4.87;
    const v = p.halfD - .63;
    const x = p.x + u * p.cos + v * p.sin;
    const z = p.z - u * p.sin + v * p.cos;
    let distance = 34;
    let closest;
    for (const group of areas) {
      if (group.count > 49 || group.count < 8 || moved.has(group)) continue;
      const d = Math.hypot(group.x - x, group.z - z);
      if (d >= distance) continue;
      distance = d;
      closest = group;
    }
    if (!closest) continue;
    const adjusted = {
      ...closest, x, y: -4.8 - (p.seed % 7) * .19, z, cos: p.sin, sin: p.cos,
      length: 2.66, width: 1.94, depth: .69, breadth: .68, height: .73,
    };
    if (!mooringClearance(adjusted)) continue;
    Object.assign(closest, adjusted);
    moved.add(closest);
  }
}

// 水域中的巡游中心。前三個同心港口保留岸邊棧橋、中央拱橋的墩柱和下方水道。
export function grounds() {
  const random = seeded(51846);
  const areas = [];
  function add(x, y, z, species, count, angle, length, depth, pace, start, width, height, breadth) {
    areas.push({
      x, y, z, species, count, length, depth, pace, start, width, height, breadth,
      cos: Math.cos(angle), sin: Math.sin(angle), seed: Math.floor(random() * 1e7),
    });
  }

  // 內港深淺兩層的魚群同時通過。較近水面的沙丁魚轉向較快、背光下反射成銀色。
  add(59, -4.02, 290, 0, 37, .79, 3.48, 1.77, .229, 1.32, 2.74, 1.02, 1.53);
  add(60.4, -4.63, 288.8, 0, 24, .86, 4.5, 2.18, .197, 4.43, 2.93, .8, 1.76);
  add(55.86, -4.64, 293.36, 1, 7, .73, 2.53, 1.21, -.26, 1.92, 1.77, .71, .86);
  add(63, -2.79, 286.22, 2, 85, .61, 5.86, 2.17, -.205, 3.79, 3.4, .73, 1.5);
  add(57.68, -5.92, 291.53, 3, 4, .68, 2.4, 1.51, .177, .76, 1.26, .31, .81);
  add(34, -3.35, 291, 2, 53, 1.41, 4.21, 2.6, .25, 1.2, 2.85, .84, 1.61);

  // 淺層小魚沿水面散聚，深層大魚從船底越過。分層避免單一視平面擠滿魚。
  add(65.4, -2.72, 287, 2, 177, .91, 5.11, 2.09, .225, 2.09, 4.9, .74, 1.92);
  add(62.3, -5.45, 285.7, 1, 32, .83, 3.99, 2.8, -.14, .12, 3.6, .9, 1.55);
  add(71.5, -4.2, 279.95, 0, 87, 1.76, 6.5, 3.78, .199, 5.2, 4.4, 1.87, 2.83);
  add(62, -6.12, 300, 3, 32, .88, 3.94, 2.43, -.163, 3.4, 3.4, .49, 1.92);
  add(18, -4.82, 294, 0, 26, 1.45, 2.38, 1.68, .191, 1.2, 2.18, .88, 1.83);

  for (const [inside, outside] of [[250, 350], [550, 750], [1050, 1350]]) {
    const lanes = Math.round((outside - inside) / 32);
    for (let i = 0; i < lanes; i += 1) {
      const r = inside + (i + .5) * (outside - inside) / lanes;
      const cells = Math.round(tau * r / 31);
      for (let j = 0; j < cells; j += 1) {
        const a = (j + .49 * (i % 2) + .59 * random()) * tau / cells;
        const radius = r + (random() - .5) * 12;
        const x = radius * Math.sin(a);
        const z = radius * Math.cos(a);
        if ((z > 0 && Math.abs(x) < 25) || Math.hypot(x - 56, z - 290) < 32) continue;
        const t = random();
        const kind = t < .35 ? 0 : t < .58 ? 1 : t < .88 ? 2 : 3;
        const count = Math.floor([27, 12, 59, 8][kind] * (.79 + 1.29 * random()));
        const sign = random() < .5 ? -1 : 1;
        const y = kind === 3 ? -5.8 : -2.68 - 2.96 * random();
        add(x, y, z, kind, count, -a, 4.6 + random() * 3, 1.9 + random() * 1.72,
          sign * (.119 + .072 * random()), random() * tau, 3.4, .76, 1.87);
        const last = areas.length - 1;
        areas[last] = mooringClearance(areas[last], inside, outside);
      }
    }
  }
  reefShoals(areas);
  // 水下拱廊的淨寬不足十二公尺，游徑保持在中央。海口往外按鏡頭所在海域配置。
  for (const [a, b] of [[250, 1340], [1375, 6335]]) {
    const narrow = a < 300;
    for (let z = a + 20; z < b; z += 18 + random() * 11) {
      const kind = Math.floor(random() * 4);
      const x = narrow ? 0 : (random() - .5) * 23;
      add(x, -2.96 - 2.36 * random(), z, kind, [23, 14, 81, 9][kind],
        Math.PI * .5, 6, narrow ? 1.7 : 3.8, random() < .5 ? -.17 : .125,
        random() * tau, 2.9, .7, narrow ? .84 : 1.93);
    }
  }
  // 內港的淺礁邊有兩批魚折返，主群轉向時仍能在近處看見牠們。
  add(56.53, -4.96, 292.51, 3, 8, .78, 1.54, .82, .28, .32, 1.36, .41, .79);
  add(58.24, -3.98, 291.21, 0, 14, .73, 1.72, .95, -.284, 5.38, 1.84, .69, 1.16);
  // 兩側拱洞的魚群在船底下方折返。階梯下的小魚沿每處石基覓食，留出轉身空間。
  for (const side of [-1, 1]) {
    add(side * 15.4, -4.4, 1359, 2, 52, Math.PI / 2, 8.4, 1.21, side * .162,
      random() * tau, 3.41, .69, 1.04);
    add(side * 7.2, -5.6, 1331, 0, 27, .27, 6.21, 2.6, side * .148,
      random() * tau, 2.1, .53, 1.46);
  }
  for (const { side, z, edge, length } of landings) {
    const species = random() < .56 ? 1 : 2;
    add(side * (edge - 5.1), -3.35 - random() * 2.6, z + (random() - .5) * length * .6,
      species, species === 1 ? 12 : 36, Math.PI / 2 + (random() - .5) * .22,
      2.46 + random() * 1.82, .82, side * (.146 + .077 * random()),
      random() * tau, 1.57, .54, .74);
  }
  return areas;
}

// 以橢球內的間隔取樣安排魚群，而非把所有魚等距排列。每條魚有自己的前後距離、
// 深度、尾擺節奏與追趕延遲，離開視野再回來時可用同一時刻重建牠的位置。
function shoal(group) {
  const random = seeded(group.seed);
  const fish = [];
  const profile = fishTypes[group.species];
  // 同一魚群採一種體色。兩種海鯛共用輪廓，以種子符號區分，不新增材質批次。
  const gilt = group.species === 1 && group.seed % 2 === 0;
  for (let i = 0; i < group.count; i += 1) {
    let x;
    let y;
    let z;
    const length = profile.size * (.804 + random() * .53);
    for (let t = 0; t < 40; t += 1) {
      x = (random() - .5) * 2;
      y = (random() - .5) * 2;
      z = (random() - .5) * 2;
      if (x * x + y * y + z * z > 1 && t < 39) continue;
      x *= group.width;
      y *= group.height;
      z *= group.breadth;
      if (fish.every((p) => (x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2
        > (.54 * (length + p.length)) ** 2)) break;
    }
    const seed = random() * tau;
    const beat = tau * profile.rate * (.871 + random() * .283);
    fish.push({
      x, y, z, length, seed, beat, delay: (random() - .5) * .221, species: group.species,
      marking: gilt ? -seed : seed, lag: .57 * x - .43 * z + .13 * seed,
      rhythm: 1.37 + .22 * Math.cos(seed),
      position: new THREE.Vector3(), heading: new THREE.Vector3(),
    });
  }
  return fish;
}

function schoolMesh(scene, species, material, close) {
  const capacity = close ? 512 : 1024;
  const geo = fishForm(species, close);
  const gait = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  gait.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('gait', gait);
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = fishTypes[species].name + (close ? '近游' : '遠游');
  mesh.userData.dynamic = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

export function shoals(scene) {
  const schools = grounds();
  const nearbySchools = vicinity(schools, 55);
  const lastCanal = schools.reduce((max, g) => Math.max(max, g.z + 55), 0);
  const coast = scene.parent?.getObjectByName('coastal plain')?.geometry;
  const offshore = offshoreShoals(coast && landscapeHeight(coast));
  const clock = { value: 0 };
  const batches = fishTypes.map((_, i) => {
    const material = [fishSkin(i, clock), fishSkin(i, clock, true)];
    return [schoolMesh(scene, i, material, false), schoolMesh(scene, i, material, true)];
  });
  const object = new THREE.Object3D();
  const forward = new THREE.Vector3();
  const sight = new THREE.Vector3();
  const side = new THREE.Vector3();
  const nearby = [];
  let closeRange;
  let coneSquared;
  let limit;

  function swim(group, eye, seconds) {
    const school = group;
    school.fish ??= shoal(school);
    const { sin, cos, pace, length, depth, start, x, y, z } = school;
    const track = start + seconds * pace + .117 * Math.sin(.393 * seconds + start);
    const speed = pace + .117 * .393 * Math.cos(.393 * seconds + start);
    const pulse = .118 * Math.sin(.44 * seconds + start);
    const spread = .118 * .44 * Math.cos(.44 * seconds + start);
    const drift = .053 * (1 - Math.cos(.714 * seconds));
    const driftRate = .053 * .714 * Math.sin(.714 * seconds);
    const direction = Math.sign(pace);
    for (let i = 0; i < school.fish.length; i += 1) {
      const f = school.fish[i];
      const tick = f.seed + seconds * .67;
      const phase = track + f.delay + .036 * Math.cos(tick);
      const c = Math.cos(phase);
      const s = Math.sin(phase);
      // 轉向沿魚群前後傳遞。兩翼略微收攏再展開，每條魚保有自己在群內的位置。
      const lag = phase * 2.7 - f.lag;
      const lean = Math.sin(lag);
      const sweep = Math.cos(lag);
      const u = length * c + f.x * (1 + pulse) + .135 * Math.sin(tick) + drift * lean;
      const v = depth * s + f.z * (1 - pulse) + .148 * Math.cos(tick * .91) + drift * sweep;
      const lift = .268 * Math.sin(1.92 * phase + start) + .105 * Math.sin(tick * 1.32);
      const { position, heading } = f;
      position.set(x + u * cos - v * sin, y + f.y + lift, z + u * sin + v * cos);
      sight.subVectors(position, eye);
      if (sight.lengthSq() > limit || sight.dot(forward) < -1.4) continue;

      // 以每條魚實際的游速向量帶動轉身、俯仰和擺尾。快轉彎時魚身略向內傾。
      const rate = speed - .036 * .67 * Math.sin(tick);
      const du = -length * s * rate + f.x * spread + .135 * .67 * Math.cos(tick)
        + driftRate * lean + drift * 2.7 * rate * sweep;
      const dv = depth * c * rate - f.z * spread - .148 * .91 * .67 * Math.sin(tick * .91)
        + driftRate * sweep - drift * 2.7 * rate * lean;
      const dy = .514 * rate * Math.cos(1.92 * phase + start) + .093 * Math.cos(tick * 1.32);
      const velocity = Math.hypot(du, dv);
      heading.set(du * cos - dv * sin, clamp(dy, -.32 * velocity, .32 * velocity),
        du * sin + dv * cos).normalize();
      const distance = sight.length();
      if (distance < 1.45) {
        const ease = 1 - smoothstep(distance, .32, 1.45);
        side.copy(sight).addScaledVector(heading, -sight.dot(heading)).normalize();
        position.addScaledVector(side, .72 * ease);
        heading.addScaledVector(side, .87 * ease).normalize();
      }
      f.roll = direction * .136 * c * c + .054 * Math.sin(tick);
      // 以擺尾頻率的積分算相位，衝刺與滑行交替，跳轉時刻仍能重建同一尾姿。
      const burst = f.rhythm * seconds + f.seed;
      const thrust = .5 + .5 * Math.cos(burst);
      f.stroke = f.seed + f.beat * (seconds + .26 / f.rhythm * (Math.sin(burst) - Math.sin(f.seed)));
      f.effort = clamp(velocity * 1.63, .44, 1.41) * (.47 + .67 * thrust);
      f.turn = direction * (.12 + .53 * c * c);
      if (distance < 17) nearby.push(f);
      else draw(f, distance, eye);
    }
  }

  function draw(f, distance, eye) {
    if (distance >= 42) return;
    const { position, heading } = f;
    object.position.copy(position);
    object.position.y = clamp(position.y, -6.68, -1.84);
    // 讓位計算完成後再剔除視野外魚隻。保留折射所需的額外範圍。
    if (coneSquared > 0) {
      const ahead = sight.subVectors(object.position, eye).dot(forward) + .65;
      if (ahead < 0 || ahead * ahead < sight.lengthSq() * coneSquared) return;
    }
    const batch = batches[f.species][Number(distance < f.length * closeRange)];
    const index = batch.count;
    if (index >= batch.instanceMatrix.count) return;
    object.rotation.set(f.roll, -Math.atan2(heading.z, heading.x), Math.asin(heading.y), 'YZX');
    object.scale.setScalar(f.length * (1 - smoothstep(distance, 34, 42)));
    object.updateMatrix();
    batch.setMatrixAt(index, object.matrix);
    batch.geometry.attributes.gait.setXYZW(index, f.marking, f.stroke, f.effort, f.turn);
    batch.count += 1;
  }

  // 穿插時相鄰魚體彼此讓位。局部迭代不保存前一幀狀態，跳轉時間和直接游來所見相同。
  function separate() {
    for (let i = 1; i < nearby.length; i += 1) {
      const a = nearby[i];
      for (let j = 0; j < i; j += 1) {
        const b = nearby[j];
        const gap = (a.length + b.length) * .543;
        const square = a.position.distanceToSquared(b.position);
        if (square >= gap * gap || square < .000001) continue;
        side.subVectors(a.position, b.position).multiplyScalar(.5 * (gap / Math.sqrt(square) - 1));
        a.position.add(side);
        b.position.sub(side);
      }
    }
  }

  return (camera, seconds) => {
    if (!scene.userData.throughSurface && (!scene.visible || camera.position.y >= .31)) return;
    clock.value = seconds;
    camera.getWorldDirection(forward);
    const eye = camera.position;
    const compact = scene.userData.throughSurface && eye.y > .31 && camera.userData.quality?.percent === 0;
    limit = compact ? 32 * 32 : 43 * 43;
    const focal = camera.projectionMatrix.elements[5];
    closeRange = clamp(focal * 9, 16, 36);
    coneSquared = scene.userData.throughSurface ? 0 : focal ** 2 / (focal ** 2 + 1 + camera.aspect ** 2);
    nearby.length = 0;
    batches.forEach((pair) => pair.forEach((batch) => { batch.count = 0; }));
    if (eye.z < lastCanal) {
      for (const g of nearbySchools(eye.x, eye.z)) {
        if ((eye.x - g.x) ** 2 + (eye.z - g.z) ** 2 < 55 * 55) swim(g, eye, seconds);
      }
    }
    if (eye.z > 5700) {
      for (const g of offshore(eye.x, eye.z)) {
        if ((eye.x - g.x) ** 2 + (eye.z - g.z) ** 2 < 60 * 60) swim(g, eye, seconds);
      }
    }
    separate();
    separate();
    nearby.forEach((f) => draw(f, f.position.distanceTo(eye), eye));
    batches.forEach((pair) => pair.forEach((batch) => {
      batch.visible = batch.count > 0;
      if (!batch.visible) return;
      for (const attr of [batch.instanceMatrix, batch.geometry.attributes.gait]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, attr.itemSize * batch.count);
        attr.needsUpdate = true;
      }
    }));
  };
}
