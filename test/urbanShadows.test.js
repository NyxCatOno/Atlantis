import assert from 'node:assert/strict';
import test from 'node:test';
import { groundPlan } from '../src/outskirts.js';
import fieldPaths from '../src/fieldPaths.js';

test('樹影從樹心向冠緣降低，格點之間的柏樹仍遮蔽地面', () => {
  const { height, tex } = groundPlan();
  const { data, width } = tex.image;
  const at = (i, j) => data[((width / 2 + j) * width + width / 2 + i) * 4 + 3];
  height(0, 0, 2.6, 2.6, 0, 13, true);
  assert.ok(at(0, 0) > 0 && at(0, 0) < 65);
  assert.equal(at(0, 0), at(-1, -1));
  assert.equal(at(1, 0), 0);
  height(0, 0, 22, 22, 0, 21, true);
  assert.ok(at(0, 0) > at(1, 0) && at(1, 0) > at(1, 1));
  const peak = at(0, 0);
  height(0, 0, 18, 18, 0, 4);
  assert.equal(at(0, 0), peak);
  tex.dispose();
});

test('跨格土徑只穿過空地，避開庭樹與房基，並保留耕地、遮蔽和高度通道', () => {
  const width = 64;
  const cells = new Uint8Array(width * width * 4);
  for (let k = 0; k < cells.length; k += 4) cells.set([255, 92, 255, 0], k);
  for (let row = 0; row < width; row += 1) {
    cells.set([155, 231, 215, 0], (row * width + 18) * 4);
    cells.set([255, 83, 255, 44], (row * width + 22) * 4);
  }
  const plain = cells.slice();
  fieldPaths(cells, width, [14, 26, 29, 26, 54, 42]);
  const trail = [];
  for (let i = 0; i < cells.length; i += 1) {
    if (cells[i] === plain[i]) continue;
    const x = (i / 4) % width;
    assert.equal(i % 4, 0);
    assert.ok(x >= 14 && x <= 29 && x !== 18 && x !== 22);
    trail.push(x);
  }
  assert.ok(trail.includes(17) && trail.includes(25));
  const replay = cells.slice();
  fieldPaths(cells, width, [14, 26, 29, 26, 54, 42]);
  assert.deepEqual(cells, replay);
});

test('街屋接觸陰影與高度圖以同一個像素中心落地，且在世界原點兩側對稱', () => {
  const { height, mark, tex } = groundPlan();
  const { data, width } = tex.image;
  const pitch = 12800 / width;
  const center = width / 2;
  const sample = (x, z) => {
    const i = ((z + center) * width + x + center) * 4;
    return [...data.subarray(i, i + 4)];
  };
  height(0, 0, 12, 12, 0, 17);
  mark(0, 0, 9);
  const origin = sample(0, 0);
  assert.equal(origin[3], 85);
  assert.ok(origin[0] < 255 && origin[2] < 255);
  assert.deepEqual(sample(-1, 0), origin);
  assert.deepEqual(sample(0, -1), origin);
  assert.deepEqual(sample(-1, -1), origin);
  assert.equal(sample(1, 0)[3], 0);

  // 一格寬的獨立塔樓不應橫跨相鄰像素。
  const x = pitch * 746.5;
  const z = -pitch * 73.5;
  height(x, z, 5, 5, Math.PI / 3, 24);
  mark(x, z, 3);
  assert.deepEqual(sample(746, -74), [0, 0, 122, 120]);
  assert.equal(sample(747, -74)[3], 0);
  assert.equal(sample(746, -73)[3], 0);
  tex.dispose();
});
