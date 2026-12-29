import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { chippedBlock } from '../src/spalling.js';

const trims = [
  [0.015625, 0.03125, 0.0625],
  [0.015625, 0.095, 0.0625],
  [0.0625, 0.0625, 0.0625],
];
const variants = [0, 1, 2, 3, 4];
const samples = trims.flatMap((trim) => variants.map((variant) => ({
  trim,
  variant,
  label: `倒角 [${trim}]，變體 ${variant}`,
  geometry: chippedBlock(trim, variant),
})));

function vectors(attribute) {
  return Array.from({ length: attribute.count }, (_, i) => (
    new Vector3().fromBufferAttribute(attribute, i)
  ));
}

test('崩角石塊依座標焊合後，每條稜正反各一次，頂點周圍皆為單一閉環', () => {
  samples.forEach(({ geometry, label }) => {
    // 平面、崩口與端角為了法線分開存放。以原始浮點座標辨識交點，不容許縫隙。
    const points = new Map();
    const ids = vectors(geometry.attributes.position).map((p) => {
      const key = p.toArray().join(',');
      if (!points.has(key)) points.set(key, points.size);
      return points.get(key);
    });
    const links = Array.from({ length: points.size }, () => new Map());
    const indices = geometry.index.array;
    assert.ok(points.size > 0 && indices.length > 0, label);
    assert.ok(indices.every((id) => id < ids.length), `${label}，索引超出頂點範圍`);
    assert.equal(indices.length % 3, 0, label);
    for (let i = 0; i < indices.length; i += 3) {
      const face = [ids[indices[i]], ids[indices[i + 1]], ids[indices[i + 2]]];
      assert.equal(new Set(face).size, 3, `${label}，三角形 ${i / 3} 重複頂點`);
      // 面 (a,b,c) 在 a 的鄰點環上留下 b→c，同一條有向稜 a→b 不可重複。
      face.forEach((a, j) => {
        const b = face[(j + 1) % 3];
        assert.equal(links[a].has(b), false, `${label}，有向稜 ${a}→${b} 重複`);
        links[a].set(b, face[(j + 2) % 3]);
      });
    }
    // Set 會依新增順序走訪，逐層擴展到所有相連的頂點。
    const connected = new Set([0]);
    connected.forEach((a) => {
      const ring = links[a];
      assert.ok(ring.size >= 3, `${label}，頂點 ${a} 缺少鄰面`);
      const start = ring.keys().next().value;
      const visited = new Set();
      let b = start;
      while (!visited.has(b)) {
        assert.ok(ring.has(b) && links[b].has(a), `${label}，稜 ${a}→${b} 缺少鄰面`);
        visited.add(b);
        connected.add(b);
        b = ring.get(b);
      }
      assert.equal(b, start, `${label}，頂點 ${a} 的鄰面無法閉合`);
      assert.equal(visited.size, ring.size, `${label}，頂點 ${a} 有多個面扇`);
    });
    assert.equal(connected.size, points.size, `${label}，存在分離的面或頂點`);
    assert.equal(points.size - indices.length / 2 + indices.length / 3, 2, label);
  });
});

test('崩角石塊保留單位盒六界，三角形有面積且法線與外向繞序一致', () => {
  samples.forEach(({ geometry, label }) => {
    geometry.computeBoundingBox();
    assert.deepEqual(geometry.boundingBox.min.toArray(), [-0.5, -0.5, -0.5], label);
    assert.deepEqual(geometry.boundingBox.max.toArray(), [0.5, 0.5, 0.5], label);
    const points = vectors(geometry.attributes.position);
    const normals = vectors(geometry.attributes.normal);
    assert.equal(normals.length, points.length, label);
    normals.forEach((n, i) => {
      assert.ok(Math.abs(n.length() - 1) < 1e-6, `${label}，頂點 ${i} 法線長度異常`);
    });

    const indices = geometry.index.array;
    let volume = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.subarray(i, i + 3);
      const ab = new Vector3().subVectors(points[b], points[a]);
      const ac = new Vector3().subVectors(points[c], points[a]);
      const cross = ab.cross(ac);
      const face = `${label}，三角形 ${i / 3}`;
      assert.ok(cross.lengthSq() > 1e-18, `${face} 面積為零`);
      const normal = normals[a].clone().add(normals[b]).add(normals[c]);
      assert.ok(cross.dot(normal) > 0, `${face} 法線與繞序相反`);
      // 崩口是凹面，以整個封閉體的有號體積分辨內外。
      volume += cross.dot(points[a]) / 6;
    }
    assert.ok(volume > 0 && volume < 1, `${label}，有號體積 ${volume}`);
  });
});

test('相同倒角與變體可重建相同網格，五種變體的缺角輪廓各異', () => {
  samples.forEach(({ trim, variant, label, geometry }) => {
    const copy = chippedBlock(trim, variant);
    assert.deepEqual(copy.index.array, geometry.index.array, label);
    assert.equal(geometry.attributes.uv.count, geometry.attributes.position.count, label);
    ['position', 'normal', 'uv'].forEach((name) => {
      assert.ok(geometry.attributes[name].array.every(Number.isFinite), `${label}，${name} 數值異常`);
      assert.deepEqual(copy.attributes[name].array, geometry.attributes[name].array, label);
    });
    samples.filter((other) => other.trim === trim && other.variant < variant).forEach((other) => {
      const previous = other.geometry.attributes.position.array;
      assert.notDeepEqual(geometry.attributes.position.array, previous, label);
    });
  });
});
