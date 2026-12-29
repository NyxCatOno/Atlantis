import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { templeAtlas } from '../src/templeOcclusion.js';

const load = (name) => readFileSync(new URL('../public/light/' + name + '.bin', import.meta.url));
const hall = load('hall');
const shadows = load('temple');
const field = templeAtlas(hall, shadows);

test('內殿體積紋理完整保留原有日間與黃昏的每一列光照', () => {
  assert.equal(field.length, 76 * 40 * 240 * 4);
  for (const time of [0, 1]) {
    for (let z = 0; z < 80; z += 1) {
      for (let y = 0; y < 20; y += 1) {
        const a = ((z + time * 80) * 20 + y) * 38 * 4;
        const b = (((z + 160) * 40 + y) * 76 + time * 38) * 4;
        assert.deepEqual(field.subarray(b, b + 152), new Uint8Array(hall.subarray(a, a + 152)));
      }
    }
  }
});

test('中央走道看得到兩側的懸燈，神像內部和龕後的石牆會擋光', () => {
  const at = (x, y, z) => {
    const start = ((z * 40 + y) * 76 + x) * 4;
    return [...field.subarray(start, start + 4)];
  };
  const high = (x, y, z) => at((x + 19) * 2, (y - 50) * 2, (z + 61) * 2);
  const oil = (x, y, z) => at(x + 19, y - 30, z + 221);
  const reach = (x, y, z) => at(x + 57, y - 30, z + 221)[3];
  assert.deepEqual(high(0, 52, -8), [255, 255, 255, 255]);
  assert.deepEqual(high(0, 66, -37), [0, 0, 0, 0]);
  assert.deepEqual(oil(0, 54, -22), [255, 255, 255, 255]);
  assert.deepEqual(oil(8, 54, -21), [0, 0, 0, 0]);
  assert.ok(reach(0, 54, -22) > reach(8, 54, -21));
});
