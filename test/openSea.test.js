import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import createBuilder from '../src/builder.js';
import { breakwater, landings } from '../src/breakwater.js';
import { seaMouth, voyagePeriod } from '../src/canal.js';
import { routes, sailing } from '../src/fleet.js';
import { buildLandscape } from '../src/land.js';
import { landscapeHeight } from '../src/flight.js';
import { quayLimits, sandLevel, swimFloor, swimRoom, swimStep } from '../src/navigation.js';
import offshoreShoals from '../src/offshoreShoals.js';
import { shoals } from '../src/shoals.js';

const scene = new THREE.Scene();
let terrain;
before(() => {
  // 保留真實的地形三角面。Node 環境僅略過製作地表貼圖的繪圖指令。
  const original = globalThis.document;
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const context = new Proxy({
    createImageData: pixels,
    getImageData: (x, y, w, h) => pixels(w, h),
  }, { get: (ctx, key) => ctx[key] ?? (() => context) });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  try {
    const one = new THREE.MeshStandardMaterial();
    buildLandscape(createBuilder(scene, new Proxy({}, { get: () => one })));
    terrain = landscapeHeight(scene.getObjectByName('coastal plain').geometry);
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});

test('運河中央零高程缺口可直達海上界限，通過兩座門塔後才可向兩側游開', () => {
  for (const z of [1600, 6300, 6350, 6364.5, 6399, 7000, 8100]) {
    assert.equal(terrain(0, z), 0);
    assert.ok(swimRoom(0, z, terrain));
    assert.ok(swimFloor(0, z, terrain) < -7);
  }
  assert.ok(!swimRoom(0, 8100.01, terrain));
  assert.ok(!swimRoom(0, -7000, terrain));
  for (const side of [-1, 1]) {
    for (const [x, z] of [[25.3, 6300], [32, 6359], [53.5, 6355], [500, 6400]]) {
      assert.ok(!swimRoom(side * x, z, terrain));
    }
    const p = { x: 0, z: 6356 };
    swimStep(p, side * 96, 0, terrain);
    assert.ok(Math.abs(p.x) > 23.8 && Math.abs(p.x) < 24.1);
    swimStep(p, 0, 43, terrain);
    swimStep(p, side * 105, 0, terrain);
    assert.ok(Math.abs(p.x) > 128);
    swimStep(p, 0, -100, terrain);
    assert.ok(p.z > 6356 && p.z < 6399);
  }
});

test('橋下通往雙側拱洞的迴轉區連通外海，階梯與既有橋墩仍有實體基腳', () => {
  for (const side of [-1, 1]) {
    assert.ok(swimRoom(side * 6.96, 1330, terrain));
    for (const z of [1310, 1350, 1369]) assert.ok(!swimRoom(side * 6.96, z, terrain));
    for (const offset of [-3, 0, 3]) {
      const radius = 15.4 + offset;
      for (let i = 0; i <= 90; i += 1) {
        const angle = Math.PI * i / 180;
        const x = side * radius * Math.cos(angle);
        const z = 1335.4 - radius * Math.sin(angle);
        assert.ok(swimRoom(x, z, terrain));
        assert.ok(swimFloor(x, z, terrain) < -6.5);
      }
      const eye = { x: side * radius, z: 1335.4 };
      swimStep(eye, 0, 5800, terrain);
      assert.ok(Math.abs(eye.z - 7135.4) < 1e-6);
      swimStep(eye, 0, -5800, terrain);
      assert.ok(Math.abs(eye.z - 1335.4) < 1e-6);
    }
  }
  for (const { side, z, edge } of landings) {
    assert.ok(!swimRoom(side * (edge + .1), z, terrain));
    const eye = { x: 0, z };
    swimStep(eye, 30 * side, 0, terrain);
    assert.ok(Math.abs(eye.x) < edge - .77 && Math.abs(eye.x) > edge - 1.08);
    assert.ok(quayLimits(side * (edge + .2), z, 4)[0] > 2);
  }
});

test('兩側長堤與燈臺可從堤外繞過，不能穿越堤身', () => {
  const { centerX, width, headZ, radius } = breakwater;
  for (const side of [-1, 1]) {
    const eye = { x: 0, z: headZ - 32 };
    swimStep(eye, side * 240, 0, terrain);
    const gap = centerX - width / 2 - Math.abs(eye.x);
    assert.ok(gap >= .86 && gap < 1.15);
    eye.x = (centerX - radius - 1.1) * side;
    swimStep(eye, 0, 55, terrain);
    assert.ok(eye.z > headZ + radius + 1);
    swimStep(eye, side * 41, 0, terrain);
    assert.ok(Math.abs(eye.x) > centerX + radius + 1);
    assert.ok(quayLimits(centerX * side, headZ, 10)[0] > 3.3);
  }
});

test('潛泳時符合渲染後的岸線高程並同時避開沙床與坡地', () => {
  let nearBank = 0;
  let open = 0;
  for (let x = -3800; x <= 3800; x += 113) {
    if (Math.abs(x) < 25) continue;
    for (let z = 5840; z <= 7430; z += 17) {
      const h = terrain(x, z);
      const dx = Math.abs(Math.abs(x) - breakwater.centerX);
      if (Math.hypot(dx, z - breakwater.headZ) < breakwater.radius + .86
        || (dx < breakwater.width / 2 + .86 && z >= breakwater.fromZ && z <= breakwater.headZ)) {
        assert.ok(!swimRoom(x, z, terrain));
        continue;
      }
      if (!swimRoom(x, z, terrain)) {
        if (Math.hypot(x, z) <= 8100 && z > 6365) assert.ok(h >= -1.05);
        continue;
      }
      assert.ok(h < -1.05);
      const y = swimFloor(x, z, terrain);
      assert.ok(y >= Math.max(h, sandLevel(x, z)) + .91 && y < 0);
      if (h > -8) nearBank += 1;
      open += 1;
    }
  }
  assert.ok(nearBank > 15 && open > 1000);
});

test('Inbound and outbound hulls clear the rendered headlands until the last visible frame', () => {
  // 超過最長船型的船首、艉槳和兩舷。檢查實際地形三角面，海床高度不含海岬。
  const hull = [[9.25, 2.6], [9.25, -2.6], [-9.25, 2.6], [-9.25, -2.6], [0, 0]];
  const reach = { '-1': 0, 1: 0 };
  for (const seed of [6317, 1729, 99541]) {
    for (const ship of routes(seed).filter((track) => track.passage)) {
      const turn = Math.PI * 15.4 / (ship.speed * .46);
      const epoch = -ship.passage.offset / ship.speed;
      for (const side of [-1, 1]) {
        const start = epoch - (side < 0 ? turn : 0);
        let fading = false;
        for (let t = seaMouth; t < (voyagePeriod - turn) / 2; t += 2) {
          const [x, z, yaw, , , alpha] = sailing(ship, start + side * t);
          if (alpha <= 0) break;
          if (alpha < 1) fading = true;
          reach[side] = Math.max(reach[side], x);
          const u = Math.sin(yaw);
          const v = Math.cos(yaw);
          for (const [along, across] of hull) {
            const a = x + u * along + v * across;
            const b = z + v * along - u * across;
            if (!swimRoom(a, b, terrain) || swimFloor(a, b, terrain) >= -2) {
              assert.fail(`seed ${seed}, direction ${side}, alpha ${alpha}, hull (${a}, ${b})`);
            }
          }
        }
        assert.ok(fading);
      }
    }
  }
  // 兩個方向都包含遠至東岬前方的船，避免僅測中央航道。
  assert.ok(reach[-1] > 1100 && reach[1] > 1100);
});

test('外海魚群跨格不跳動，返回相同位置可由格號還原魚群', () => {
  const around = offshoreShoals(terrain);
  const start = around(1122, 7246);
  assert.ok(start.length > 0 && start.length <= 25);
  assert.equal(around(1123, 7246), start);
  const next = around(1158, 7246);
  assert.ok(next.some((school) => start.includes(school)));
  around(-500, 7200);
  assert.deepEqual(around(1122, 7246), start);
});

test('門塔、淺灘與遠海沿用既有魚群繪製批次，轉向後魚身仍在水中', () => {
  const pool = new THREE.Group();
  scene.add(pool);
  const move = shoals(pool);
  const eye = new THREE.PerspectiveCamera(75, 1.8);
  pool.userData.throughSurface = true;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  assert.equal(pool.children.length, 8);
  for (const [x, z] of [[0, 6354], [0, 6399], [138, 6399], [-129, 6439], [137, 6447],
    [-228, 6900], [1122, 7246], [0, 8030]]) {
    eye.position.set(x, -4.27, z);
    eye.lookAt(x + 3, -5, z - 2);
    let visible = 0;
    for (const t of [0, 4, 18, 29, 51]) {
      move(eye, t);
      for (const batch of pool.children) {
        visible += batch.count;
        for (let i = 0; i < batch.count; i += 1) {
          batch.getMatrixAt(i, matrix);
          position.setFromMatrixPosition(matrix);
          assert.ok(swimRoom(position.x, position.z, terrain));
          assert.ok(position.y > swimFloor(position.x, position.z, terrain));
        }
      }
    }
    assert.ok(visible > 0);
  }
});
