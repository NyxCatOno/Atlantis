import assert from 'node:assert/strict';
import test from 'node:test';
import { groundPlan } from '../src/outskirts.js';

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
