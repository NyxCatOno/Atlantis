import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import crepis from '../src/crepis.js';

const blocks = new Set();
crepis({
  add(name, shape) { blocks.add(shape); },
  box() {},
}, {
  count: 2, run: .4, rise: 3 / 18, centerZ: -21, halfWidth: 26, halfLength: 51, base: 48,
});

test('階石只有前緣崩缺，背面與承重面保留，遠景共用原本的方石', () => {
  const scars = new Set();
  const distant = new Set();
  for (const shape of blocks) {
    const { position, uv } = shape.attributes;
    let broken = false;
    let bottom = 0;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      if (z > .4) bottom = Math.min(bottom, y);
      if (y < 0 && z > 0) assert.ok(z > .46);
      if (uv.getX(i) < -3) {
        assert.ok(uv.getX(i) >= -4 && z > .25 && y > .15);
        if (Math.abs(x) < .45 && y < .42 && uv.getX(i) < -3.4) {
          broken = true;
          scars.add(Math.round(x * 10));
        }
      }
    }
    assert.ok(broken);
    assert.ok(bottom < -.54 && bottom > -.56);
    assert.ok(shape.index.count / 3 <= 600);
    distant.add(shape.userData.distant);
  }
  assert.ok(scars.size >= 4);
  assert.equal(distant.size, 1);
});

test('階石斷面與端蓋封閉，避免接縫漏光和退化三角形', () => {
  for (const { attributes, index } of blocks) {
    // 封口與踏面共點、不同法線。按位置合併後，每條邊應恰有一條反向邊。
    const points = Array.from({ length: attributes.position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(attributes.position, i));
    const edges = new Set();
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => points[index.getX(i + j)]);
      assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() > 1e-13);
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        edges.add([p.toArray(), q.toArray()].join('/'));
      }
    }
    assert.equal(edges.size, index.count);
    for (const edge of edges) assert.ok(edges.has(edge.split('/').reverse().join('/')));
  }
});
