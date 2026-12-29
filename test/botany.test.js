import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { seeded } from '../src/builder.js';
import { bark, limb } from '../src/botany.js';
import groves from '../src/groves.js';
import createTrees from '../src/trees.js';

const variants = new Map();
const draws = [];
const builder = {
  add(material, geometry, ...matrix) {
    if (!variants.has(material.name)) variants.set(material.name, new Set());
    variants.get(material.name).add(geometry);
    draws.push({ material, geometry, matrix });
  },
};

// 只略過 Canvas 的像素繪製，沿用花園的區間亂數、樹幹和葉簇生成。
before(() => {
  const original = globalThis.document;
  const pen = new Proxy({
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  }, { get: (ctx, k) => ctx[k] ?? (() => pen) });
  globalThis.document = { createElement: () => ({ getContext: () => pen }) };
  try {
    const rng = seeded(497511);
    const grove = groves(builder, (a, b) => a + rng() * (b - a));
    const tree = createTrees(builder);
    for (let i = 0; i < 20; i += 1) {
      grove(i, 0, 10);
      tree(i, 0, 0, 10, 'olive');
      tree(i, 0, 0, 10);
    }
    // 此亂數也用於植穴位置。枝葉細分不能改變之後的街道配置。
    assert.equal(rng(), 0.1574427045416087);
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});

test('庭園、柏樹和橄欖樹都有兩種共享樹形，樹根觸地且枝葉與主幹同向', () => {
  assert.equal(draws.length, 120);
  ['grove', 'olive', 'cypress'].forEach((key) => assert.equal(variants.get(key).size, 2));
  assert.equal(variants.get(bark.name).size, 6);
  for (let i = 0; i < draws.length; i += 2) {
    const { geometry, matrix, material } = draws[i];
    const crown = draws[i + 1];
    assert.equal(material, bark);
    assert.ok(matrix.every(Number.isFinite) && crown.matrix.every(Number.isFinite));
    [0, 2, 3].forEach((k) => assert.equal(crown.matrix[k], matrix[k]));
    if (crown.material.name === 'grove') assert.equal(geometry.type, 'CylinderGeometry');
    [geometry, geometry.userData.distant].forEach((shape) => {
      shape.computeBoundingBox();
      assert.ok(shape.boundingBox.min.y * matrix[7] + matrix[1] < 0);
      assert.ok(shape.boundingBox.max.y * matrix[7] + matrix[1] > 5);
    });
  }
});

test('近遠樹冠與枝條索引有效、法線為單位向量，遠景沿用近景輪廓並簡化', () => {
  const n = new THREE.Vector3();
  variants.forEach((models, species) => models.forEach((near) => {
    const far = near.userData.distant;
    [near, far].forEach((shape) => {
      const { position, normal, uv } = shape.attributes;
      assert.equal(uv.count, position.count);
      assert.equal(normal.count, position.count);
      assert.ok(uv.array.every(Number.isFinite));
      assert.ok(position.array.every(Number.isFinite));
      assert.ok(shape.index.array.every((i) => i < position.count));
      for (let i = 0; i < normal.count; i += 1) {
        assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
      }
      shape.computeBoundingBox();
    });
    assert.ok(far.index.count <= near.index.count * 0.22);
    if (species === bark.name) return;
    ['min', 'max'].forEach((side) => {
      const change = far.boundingBox[side].clone().sub(near.boundingBox[side]);
      assert.ok(change.toArray().every((v) => Math.abs(v) < 0.1), species);
    });
  }));
});

test('Grove leaf clusters grow at the actual woody tips after trunk rescaling', () => {
  const point = new THREE.Vector3();
  for (let i = 0; i < draws.length; i += 2) {
    const { geometry, matrix } = draws[i];
    const crown = draws[i + 1];
    if (crown.material.name !== 'grove') continue;
    const { tips } = geometry.userData;
    assert.equal(tips.length, 32);
    const scale = new THREE.Vector3(...crown.matrix.slice(6));
    tips.forEach(([x, y, z], j) => {
      const anchor = new THREE.Vector3(x * matrix[6] / .038,
        (y - .286) * matrix[7] / .58 + matrix[1], z * matrix[8] / .038);
      point.fromBufferAttribute(crown.geometry.attributes.position, j * 18 + 4).multiply(scale);
      assert.ok(point.distanceTo(anchor) < 1e-5);
    });
  }
});

test('彎曲枝幹的樹皮接縫共用位置、法線及等價的環繞座標', () => {
  const geo = limb([[0, 0, 0], [0.16, 0.42, 0.17], [0.72, 0.61, 0.18]],
    [0.125, 0.069, 0.032], 9);
  const { position, normal, uv } = geo.attributes;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let j = 0; j < position.count; j += 10) {
    [normal, position].forEach((attribute) => {
      a.fromBufferAttribute(attribute, j);
      b.fromBufferAttribute(attribute, j + 9);
      assert.ok(a.distanceTo(b) < 1e-6);
    });
    assert.equal(uv.getY(j), uv.getY(j + 9));
    assert.ok(Number.isInteger(uv.getX(j + 9) - uv.getX(j)));
  }
});
