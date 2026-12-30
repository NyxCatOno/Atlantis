import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { seeded } from '../src/builder.js';
import { bark, dormantSpur, limb } from '../src/botany.js';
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

test('Leaf fans at both distances sample a two-dimensional patch, never a stretched scanline', () => {
  for (const species of ['grove', 'olive', 'cypress']) {
    for (const near of variants.get(species)) {
      for (const geometry of [near, near.userData.distant]) {
        const { uv, color } = geometry.attributes;
        const { array } = geometry.index;
        assert.ok(color.array.every((value) => Number.isFinite(value) && value > 0));
        for (let i = 0; i < array.length; i += 3) {
          const a = array[i];
          const b = array[i + 1];
          const c = array[i + 2];
          // The inner core, tiny solid leaves and twigs have reserved markers.
          if (Math.abs(uv.getX(a) - .501) < 1e-5 || Math.abs(uv.getX(a) - .51) < 1e-5) continue;
          const u = (k) => uv.getX(k) - uv.getX(a);
          const v = (k) => uv.getY(k) - uv.getY(a);
          assert.ok(Math.abs(u(b) * v(c) - u(c) * v(b)) >= .24, species);
        }
      }
    }
  }
});

test('Garden trees keep curved distant clusters and separate side shoots inside the mesh budget', () => {
  for (const tree of variants.get('grove')) {
    const far = tree.userData.distant;
    assert.ok(tree.index.count / 3 < 2100);
    assert.ok(far.index.count / 3 <= 154);
    const count = (mesh) => {
      const { uv } = mesh.attributes;
      let centers = 0;
      for (let j = 0; j < uv.count; j += 1) {
        if (uv.getX(j) === .5 && uv.getY(j) === .5) centers += 1;
      }
      return centers;
    };
    assert.equal(count(tree), 32 * 3);
    assert.equal(count(far), 32);
  }
});

test('側看時主枝兩側的葉簇仍保留深度，六種樹形沿用原網格額度', () => {
  const budgets = { grove: [1894, 154], olive: [2732, 178], cypress: [664, 132] };
  for (const [species, [near, far]] of Object.entries(budgets)) {
    for (const tree of variants.get(species)) {
      const { position, leafFan } = tree.attributes;
      assert.ok(tree.index.count / 3 <= near);
      assert.ok(tree.userData.distant.index.count / 3 <= far);
      const depth = [];
      for (let start = 0; leafFan.getX(start) > 0; start += 9) {
        // Measure only the depth perpendicular to this fork's local axes.
        // Rotating a flat sheet cannot make it pass the test.
        const point = (i) => new THREE.Vector3().fromBufferAttribute(position, start + i);
        const width = point(5).sub(point(3));
        const stalk = point(1).sub(point(7));
        const axis = new THREE.Vector3().crossVectors(width, stalk).normalize();
        const sides = Array.from({ length: 9 }, (_, i) => point(i).dot(axis));
        const extent = Math.max(...sides) - Math.min(...sides);
        depth.push(extent / Math.sqrt(width.length() * stalk.length()));
      }
      depth.sort((a, b) => a - b);
      assert.ok(depth[0] > .25);
      assert.ok(depth[Math.floor(depth.length / 2)] > .5);
      assert.ok(depth.at(-1) < 1.5);
    }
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

test('Rounding a short fork keeps its socket in the wood and bends the grain with it', () => {
  const anchors = [[0, 0, 0], [.016, .023, .004], [.125, .24, -.07], [.12, .43, .036]];
  const radii = [.026, .023, .015, .005];
  const sides = 8;
  const tree = limb(anchors, radii, sides, .12);
  const { position, uv } = tree.attributes;
  const steps = (anchors.length - 1) * 2;
  assert.equal(tree.index.count, 6 * steps * sides);
  const twists = new Set();
  anchors.forEach((anchor, j) => {
    const first = (steps - j * 2) * (sides + 1);
    const axis = new THREE.Vector3();
    for (let i = 0; i < sides; i += 1) {
      axis.add(new THREE.Vector3().fromBufferAttribute(position, first + i));
    }
    axis.divideScalar(sides);
    assert.ok(axis.distanceTo(new THREE.Vector3(...anchor)) < radii[j] * .65);
    twists.add(uv.getX(first));
    assert.equal(uv.getX(first + sides) - uv.getX(first), 1);
  });
  assert.equal(twists.size, anchors.length);
});

test('Scaffold joints retain their sockets after redistributing the bark rings', () => {
  const nodes = [[0, .18, 0], [.056, .23, .012], [.104, .36, -.03],
    [.171, .57, .015], [.24, .66, .024]];
  const radii = [.031, .024, .016, .009, .002];
  const branch = limb(nodes, radii, 8, .13);
  const { position } = branch.attributes;
  const { radialSegments, heightSegments } = branch.parameters;
  assert.equal(heightSegments, 10);
  assert.ok(branch.index.count / 3 <= 140);
  const center = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (const [joint, row] of [[1, 8], [2, 5], [3, 2]]) {
    const spur = dormantSpur(nodes[joint], .7, radii[joint], -.61);
    assert.equal(spur.index.count, 48);
    center.set(0, 0, 0);
    for (let k = 0; k < radialSegments; k += 1) {
      center.add(point.fromBufferAttribute(position, row * (radialSegments + 1) + k));
    }
    center.divideScalar(radialSegments);
    assert.ok(center.distanceTo(point.fromArray(nodes[joint])) < radii[joint] * .67);
  }
});
