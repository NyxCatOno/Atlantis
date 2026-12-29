import { flightFloor, landscapeHeight } from '../src/flight.js';
import { highlands } from '../src/hinterland.js';
import footpaths from '../src/footpaths.js';
import strolling from '../src/strolling.js';
import streetView from '../src/streetView.js';
import cartClearance from '../src/cartClearance.js';
import pedestrianMap from '../src/pedestrianMap.js';
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import createBuilder from '../src/builder.js';
import { buildLand, buildLandscape } from '../src/land.js';
import { buildPalace } from '../src/palace.js';
import { buildCity } from '../src/city.js';
import { buildBridges } from '../src/bridges.js';
import royalGardens from '../src/royalGardens.js';
import { landing, places, walkStep } from '../src/places.js';
import { createWalk } from '../src/walking.js';
import { seaEdge } from '../src/tide.js';

// 只替代貼圖繪製，保留與瀏覽器相同的城郭、柱列、樓梯與分批矩陣。
function canvas() {
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const context = new Proxy({
    createImageData: pixels,
    getImageData: (x, y, w, h) => pixels(w, h),
  }, {
    get: (ctx, name) => ctx[name] ?? (() => context),
  });
  return { getContext: () => context };
}

let walk;
let coast;
before(() => {
  const original = globalThis.document;
  globalThis.document = { createElement: canvas };
  try {
    const materials = new Map();
    const palette = new Proxy({}, {
      get(target, name) {
        if (!materials.has(name)) materials.set(name, new THREE.MeshStandardMaterial({ name }));
        return materials.get(name);
      },
    });
    const builder = createBuilder(new THREE.Scene(), palette);
    [buildLand, buildPalace, buildCity, buildBridges, buildLandscape, royalGardens].forEach((build) => {
      build(builder);
    });
    builder.flush();
    coast = builder.scene.getObjectByName('coastal plain').geometry;
    walk = createWalk(builder.batches);
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});

const near = (actual, expected) => {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);
};

test('運河兩岸不反摺，保留五十公尺航道，海口兩端的牆基直抵海邊', () => {
  const { position } = coast.attributes;
  const { thetaSegments } = coast.parameters;
  for (let i = thetaSegments * .75; i < position.count; i += thetaSegments + 1) {
    near(position.getX(i - 1), -25);
    near(position.getX(i), 25);
    for (let j = -3; j < 3; j += 1) {
      assert.ok(position.getX(i + j) < position.getX(i + j + 1));
    }
    if (position.getZ(i) > 6400) assert.ok(position.getY(i) < 0);
  }
  const triangles = coast.index.array;
  for (let i = 0; i < triangles.length; i += 3) {
    const vertex = triangles[i];
    if (position.getZ(vertex) < 1700 || Math.abs(position.getX(vertex)) > 26) continue;
    const side = Math.sign(position.getX(vertex));
    assert.ok(position.getX(triangles[i + 1]) * side >= 25);
    assert.ok(position.getX(triangles[i + 2]) * side >= 25);
  }
  const { data, width } = seaEdge(coast).image;
  for (const side of [-1, 1]) {
    const k = 2 * Math.floor(width / 2 + side * 68 / 4);
    const edge = (data[k] * 256 + data[k + 1]) / 4;
    assert.ok(Math.abs(edge - 6350) < 4, `岸線在 ${edge} 公尺`);
    assert.ok(walk.blocked(side * 38.6, 13.75, 6350));
    assert.ok(walk.blocked(side * 72, 13.75, 6350));
  }
});

test('三座橋、四層平台和神殿的眼高與踏階一致', () => {
  [
    [1200, 12], [650, 12], [300, 12], [189.1, 12], [188.8, 12 + (1 / 6)],
    [157.5, 21], [121.5, 30], [86, 39], [45.6, 48], [36.6, 48 + (1 / 6)], [24, 51],
  ].forEach(([z, ground]) => near(walk.floor(0, z), ground + 1.75));
});

test('主軸可穿越六座城門、登階入殿並原路返回', () => {
  const eye = new THREE.Vector3(0, 13.75, 1350);
  walkStep(eye, 0, -1350, walk);
  near(eye.z, 0);
  near(walk.floor(eye.x, eye.z), 52.75);
  walkStep(eye, 0, 1350, walk);
  near(eye.z, 1350);
});

test('神殿門口和外柱廊可直接落地，沿北向走十米', () => {
  [[1.4, 19], [7.4, 29]].forEach(([x, z]) => {
    const eye = new THREE.Vector3(x, 52.75, z);
    assert.deepEqual(landing(eye, walk), eye.toArray());
    walkStep(eye, 0, -10, walk);
    near(eye.z, z - 10);
  });
});

test('王島兩側銅鼎和前庭陶壺擋住去路，仍可在旁邊落地', () => {
  [-1, 1].forEach((side) => {
    [[6.39, 247.57, 0], [10.31, 192.65, 8.5]].forEach(([x, z, start]) => {
      const eye = { x: side * start, z };
      assert.equal(walk.blocked(x * side, 13.75, z), true);
      walkStep(eye, side * (x + 1 - start), 0, walk);
      assert.ok(Math.abs(eye.x) > start && Math.abs(eye.x) < x - 0.5);
      const [px, y, pz] = landing({ x: side * x, z }, walk);
      assert.equal(walk.blocked(px, y, pz), false);
      assert.ok(Math.hypot(px - side * x, pz - z) < 3);
    });
  });
});

test('市集中央能往返，向兩邊攤位走時會避開陶罐和藤籃', () => {
  const eye = { x: 85.3, z: 385 };
  walkStep(eye, 0, 102, walk);
  near(eye.z, 487);
  walkStep(eye, 0, -102, walk);
  near(eye.z, 385);
  [[83.16, 388.05], [86.87, 395.73]].forEach(([x, z]) => {
    const shopper = { x: eye.x, z };
    assert.equal(walk.blocked(x, 13.75, z), true);
    walkStep(shopper, 2 * (x - eye.x), 0, walk);
    const fraction = (shopper.x - eye.x) / (x - eye.x);
    assert.ok(fraction > 0 && fraction < 1);
  });
});

test('東西階梯能登頂，不能從側面跨上或跳下九米擋土牆', () => {
  [-1, 1].forEach((s) => {
    const eye = { x: s * 182, z: 0 };
    walkStep(eye, -s * 147, 0, walk);
    near(eye.x, s * 35);
    near(walk.floor(eye.x, eye.z), 49.75);
    const x = s * 50;
    assert.equal(walk.blocked(x, walk.floor(x, 163), 161), true);
    assert.equal(walk.blocked(x, walk.floor(x, 161), 163), true);
  });
});

test('長距離步進不穿過神殿柱、牆或橋欄，碰壁可平行移動', () => {
  const entry = { x: 0, z: 26 };
  walkStep(entry, 7, 0, walk);
  assert.ok(entry.x > 0 && entry.x < 2);
  const hall = { x: 0, z: 0 };
  walkStep(hall, 80, 4, walk);
  assert.ok(hall.x > 10 && hall.x < 14.5);
  near(hall.z, 4);
  const bridge = { x: 0, z: 310 };
  walkStep(bridge, 32, 0, walk);
  assert.ok(bridge.x > 6 && bridge.x < 8);
});

test('斜牆跨格後仍擋住牆內位置，空出的街角可通行', () => {
  const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(), undefined, 1);
  const matrix = new THREE.Matrix4().makeRotationY(Math.PI / 4);
  matrix.scale(new THREE.Vector3(40, 4, 1)).setPosition(-20, 14, 400);
  wall.setMatrixAt(0, matrix);
  const street = createWalk([wall]);
  assert.equal(street.blocked(-8, 13.75, 388), true);
  assert.equal(street.blocked(-32, 13.75, 412), true);
  assert.equal(street.blocked(-8, 13.75, 412), false);
});

test('跨過格線仍會碰到圓柱，圓柱外接方形的角落可通過', () => {
  const pillar = new THREE.InstancedMesh(new THREE.CylinderGeometry(), undefined, 1);
  const matrix = new THREE.Matrix4().makeScale(2, 4, 2).setPosition(-15, 14, 400);
  pillar.setMatrixAt(0, matrix);
  const street = createWalk([pillar]);
  assert.equal(street.blocked(-17.1, 13.75, 400), true);
  assert.equal(street.blocked(-17, 13.75, 402), false);
});

test('三環水面與泉池不可站立，從水上切換步行會就近著陸', () => {
  [[0, -300], [0, -650], [0, -1200], [135.5, 79]].forEach(([x, z]) => {
    assert.equal(walk.blocked(x, walk.floor(x, z), z), true);
    const [px, y, pz] = landing({ x, z }, walk);
    assert.ok(Math.hypot(px - x, pz - z) <= 171);
    assert.ok(y > 12);
    near(y, walk.floor(px, pz));
    assert.equal(walk.blocked(px, y, pz), false);
  });
});

test('側街公井有井壁與桶身碰撞，路中央可連續走過井邊', () => {
  assert.ok(walk.blocked(20.61, 13.75, -1677.75));
  assert.ok(walk.blocked(22.12, 13.75, -1677.38));
  for (let x = 9; x <= 46; x += .125) {
    assert.equal(walk.blocked(x, 13.75, -1662), false);
  }
});

test('各觀景點切換步行可安全站立，遠海回到橋面', () => {
  places.forEach(({ eye, name, walk: onFoot }) => {
    const [x, , z] = eye;
    const destination = landing({ x, z }, walk);
    const [px, y, pz] = destination;
    assert.equal(walk.blocked(px, y, pz), false, name);
    near(y, walk.floor(px, pz));
    if (onFoot) assert.deepEqual(destination, eye, name);
  });
  assert.deepEqual(landing({ x: 0, z: 3200 }, walk), [26.54, 13.75, 3200]);
  assert.deepEqual(landing({ x: 0, z: 7400 }, walk), places[1].eye);
});

test('起始機位沿視線前進可以登階穿過前柱進入殿內', () => {
  const { eye, aim } = places[0];
  const position = { x: eye[0], z: eye[2] };
  const dz = 3 - position.z;
  walkStep(position, (aim[0] - eye[0]) * dz / (aim[2] - eye[2]), dz, walk);
  near(position.z, 3);
  near(walk.floor(position.x, position.z), 52.75);
});

test('從金像觀景點沿中央走道能走到前台座，不能穿過馬蹄下的石基', () => {
  const { eye } = places.find(({ name }) => name === 'Ἄγαλμα Ποσειδῶνος');
  const position = { x: eye[0], z: eye[2] };
  walkStep(position, 0, -29, walk);
  assert.ok(position.z < -24 && position.z > -27);
  near(walk.floor(position.x, position.z), 52.75);
});

test('王島、浴場和四個住宅區的行人全程避開實際建物及水道', () => {
  const base = footpaths();
  const people = footpaths(walk);
  const newer = people.filter((p) => !p.towpath).slice(base.filter((p) => !p.towpath).length);
  const island = people.filter((p) => p.island);
  assert.ok(newer.some((p) => p.talk));
  assert.ok(newer.some((p) => p.look));
  const sectors = Array.from({ length: 4 }, () => new Uint32Array(16));
  for (const p of [...island, ...newer]) {
    const { x, z } = p.position;
    if (!p.island) {
      const r = Math.hypot(x, z);
      const strip = [550, 850, 1050, 1760].findIndex((end) => end > r);
      const index = Math.floor(8 * Math.atan2(x, z) / Math.PI + 16) % 16;
      sectors[strip][index] += 1;
    }
    for (const time of [0, 1.49, 7, 16.73, 23, 31.5, 42.1, 54, 76, 97.27, 119.8, 135.4]) {
      p.sample?.(p, time);
      const { x: u, y, z: v } = p.position;
      assert.ok(y >= 12 && Number.isFinite(p.yaw));
      assert.ok(Math.abs(y + 1.75 - walk.floor(u, v)) < .35);
      assert.ok(!walk.blocked(u, walk.floor(u, v), v), [u, v, time].join(','));
      if (p.range) assert.ok(Math.hypot(u - x, v - z) <= p.range);
    }
  }
  for (const strip of sectors) assert.ok(strip.every((n) => n > 75));
  assert.ok(newer.filter(({ position }) => position.x < -25 && position.x > -65
    && position.z > 391 && position.z < 508).length > 25);
});

test('自主行人能走過三橋、東西側階及前殿，不能越過樹叢、攤位、池水或車道', () => {
  const { reachable, height } = pedestrianMap(walk);
  near(reachable(4.33, 12, 230, 4.33, 790), 12.007);
  near(reachable(4.33, 12, 1007, 4.33, 1300), 12.007);
  assert.equal(reachable(4.33, 12, 1300, 4.33, 1310), 0);
  near(reachable(8, 12, 831, 9, 855), 12.055);
  near(reachable(5, 12, 965, 5, 935), 12.055);
  near(reachable(0, 12, 195, 0, 0), 51.035);
  near(reachable(0, 51, 0, 0, 195), 12.008);
  for (const sign of [-1, 1]) {
    near(reachable(182 * sign, 12, 0, 35 * sign, 0), 48.008);
    near(reachable(0, 12, 1367, sign * 31, 1367), 12.006);
    near(height(29.5 * sign, 450, 12), 12.225);
  }
  near(reachable(85.3, 12, 385, 85.3, 487), 12.006);
  assert.equal(reachable(85.3, 12, 388.05, 83.16, 388.05), 0);
  assert.equal(reachable(0, 51, 3, 0, -48), 0);
  assert.equal(reachable(-4.4, 12, 305, 4.4, 305), 0);
  assert.equal(reachable(0, 12, 855, 0, 936), 0);
  assert.equal(reachable(50, 12, 163, 50, 161), 0);
  for (const [x, y, z] of [[0, 12, -300], [-6.74, 12, 306], [0, 12, 1380],
    [135.5, 21, 79], [52, 12, 208], [6.39, 12, 247.57], [-99.47, 12, -226.21]]) {
    assert.equal(height(x, z, y), 0, [x, y, z].join(','));
  }
});

test('城中每位能自由活動的居民都有容納肩寬的起點及有限的街道方向', () => {
  const { bearing, height } = pedestrianMap(walk);
  for (const { position: { x, y, z } } of footpaths(walk)) {
    if (y < .9) continue;
    assert.ok(height(x, z, y) > 0, [x, y, z].join(','));
    assert.ok(Number.isFinite(bearing(x, z, y)));
  }
});

test('城門、廊柱、賽場、浴場、巷道與碼頭的自主行人會轉入新街段，沿途不穿牆踏空', () => {
  const people = footpaths(walk);
  const map = pedestrianMap(walk);
  const move = strolling(people, map, cartClearance());
  let changed = 0;
  let pairs = 0;
  for (const id of [1, 61, 91, 95, 97, 100]) {
    const eye = new THREE.Vector3(...places[id - 1].eye);
    const locals = people.filter((p) => eye.distanceToSquared(p.position) < 44 ** 2);
    const records = locals.map((p) => {
      p.distance = eye.distanceToSquared(p.position);
      p.coverage = 1;
      return { ...p.position, yaw: p.yaw };
    });
    assert.ok(locals.length > 10);
    for (let step = 1; step <= 480; step += 1) {
      move(locals, 1 / 16, eye, step / 16, { hour: 11 });
      locals.forEach((p, i) => {
        const { x, y, z } = p.position;
        const start = records[i];
        assert.ok(Number.isFinite(p.yaw));
        if (y < .9) {
          near(x, start.x);
          near(z, start.z);
          return;
        }
        assert.ok(map.height(x, z, y, .34), [id, x, y, z, step].join(','));
        const cross = (x - start.x) * Math.cos(start.yaw) - (z - start.z) * Math.sin(start.yaw);
        if (step === 480 && Math.abs(cross) > 4 && p.sample) changed += 1;
        if (step === 320 && p.journey.gaze) pairs += 1;
      });
    }
  }
  assert.ok(changed > 30);
  assert.ok(pairs > 1);
});

test('從運河中央看，兩岸人流隨人口與時段變化，最低畫質保留同一批行人', () => {
  const { eye, aim, fov } = places.find((place) => place.english === 'Canal Banks');
  const camera = new THREE.PerspectiveCamera(fov, 1.8, .15, 18000);
  camera.position.fromArray(eye);
  camera.lookAt(...aim);
  const people = footpaths().filter((p) => p.towpath);
  const view = streetView(people, 158);
  function visible(percent, population, hour) {
    camera.userData.quality = { percent };
    view.update(camera, 0, { population, hour });
    assert.ok(view.near.length <= (percent === 0 ? 54 : 158));
    return new Set([...view.near, ...view.distant]);
  }
  const day = visible(100, 1, 10);
  const minimum = visible(0, 1, 10);
  const half = visible(0, .5, 10);
  assert.equal(day.size, minimum.size);
  for (const p of day) assert.ok(minimum.has(p));
  for (const side of [-1, 1]) {
    const bank = [...day].filter(({ position }) => side * position.x > 0);
    assert.ok(bank.some((p) => p.look) && bank.some((p) => p.companion));
    const reduced = bank.filter((p) => half.has(p));
    assert.ok(reduced.length > 10 && reduced.length < bank.length);
  }
  assert.equal(visible(100, 1, 0).size, 0);
  assert.equal(visible(0, 0, 10).size, 0);
});

test('兩岸堤頂行人能沿水道雙向步行，途中留在石道上層', () => {
  const eye = new THREE.Vector3(0, 25, 2151);
  const locals = footpaths(walk, 371).filter((p) => p.towpath && Math.abs(p.position.z - eye.z) < 100);
  const map = pedestrianMap(walk);
  const move = strolling(locals, map);
  const start = locals.map((p) => {
    p.distance = eye.distanceToSquared(p.position);
    p.coverage = 1;
    return p.position.z;
  });
  for (let step = 1; step <= 192; step += 1) {
    move(locals, 1 / 16, eye, step / 16, { hour: 10 });
    for (const { position: { x, y, z }, yaw } of locals) {
      assert.ok(Number.isFinite(yaw) && Math.abs(y - 12) < .02);
      assert.ok(Math.abs(x) > 25.3 && Math.abs(x) < 27.8 && map.height(x, z, y, .32));
    }
  }
  for (const side of [-1, 1]) {
    const delta = locals.map(({ position: { x, z } }, i) => (side * x > 0 ? z - start[i] : 0));
    assert.ok(Math.min(...delta) < -4 && Math.max(...delta) > 4);
  }
});

test('橋上行人在貨車經過時與馬頭和車輪保持間隔', () => {
  const eye = { x: 5, y: 13.75, z: 304 };
  const locals = footpaths(walk).filter(({ position: { x, z } }) => (
    Math.abs(x) < 15 && Math.abs(z - eye.z) < 81
  ));
  for (const p of locals) {
    p.coverage = 1;
    p.distance = (p.position.x - eye.x) ** 2 + (p.position.z - eye.z) ** 2;
  }
  const traffic = cartClearance();
  const vehicles = [];
  const move = strolling(locals, pedestrianMap(walk), (camera, seconds, cycle, add) => {
    vehicles.length = 0;
    traffic(camera, seconds, cycle, (point) => {
      add(point);
      vehicles.push(point);
    });
  });
  let minimum = Infinity;
  for (let step = 0; step < 480; step += 1) {
    move(locals, 1 / 16, eye, step / 16, { hour: 10 });
    for (const { position, radius } of vehicles) {
      for (const p of locals) {
        const dx = p.position.x - position.x;
        const dz = p.position.z - position.z;
        if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
        minimum = Math.min(minimum, Math.hypot(dx, dz) - radius);
      }
    }
  }
  assert.ok(minimum > .3 && minimum < 1.4);
});

test('海口和兩側海岬按地形三角面實際高度飛行，進出運河不改變水平位置', () => {
  const terrain = landscapeHeight(coast);
  const { position } = coast.attributes;
  const { array } = coast.index;
  let count = 0;
  for (let i = 0; i < array.length; i += 39) {
    const p = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (const [j, w] of [.17, .21, .62].entries()) {
      p.addScaledVector(v.fromBufferAttribute(position, array[i + j]), w);
    }
    const d = Math.hypot(p.x, p.z);
    if (d < 1760 || d > 8100) continue;
    const h = terrain(p.x, p.z);
    assert.ok(Math.abs(h - p.y) < .001, [p.x, p.z, h, p.y].join());
    assert.ok(flightFloor(p, walk, terrain) > p.y);
    count += 1;
  }
  assert.ok(count > 10000);
  for (const z of [1875, 3071, 5820, 6350, 6411]) {
    assert.equal(terrain(0, z), 0);
    const p = { x: 0, y: 19, z };
    assert.equal(flightFloor(p, walk, terrain), 1.26);
    assert.equal(p.z, z);
  }
  const outer = { x: 6000, y: 800, z: -8000 };
  flightFloor(outer, walk, terrain);
  assert.ok(Math.abs(Math.hypot(outer.x, outer.z) - 8100) < .001);
});

test('海岬的山脊在抵達海灣之前降低，東西兩側不再有垂直截面', () => {
  for (const x of [-11200, -8900, -7600, -5420, 5200, 7400, 8900, 10800]) {
    const y = (z) => highlands(x, z, Math.hypot(x, z));
    for (let z = 5790; z < 7200; z += 5) assert.ok(Math.abs(y(z + 5) - y(z)) < 20);
  }
});
