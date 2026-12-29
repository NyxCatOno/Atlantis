import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import createBuilder from '../src/builder.js';
import { buildLand } from '../src/land.js';
import { cityRadius } from '../src/outerCity.js';
import { harbourWorks, outerDefences } from '../src/seaDefences.js';
import visibility from '../src/visibility.js';

function cast(geometry, origin, direction) {
  const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction));
  return ray.intersectObject(new THREE.Mesh(geometry))[0]?.point;
}

test('望樓近遠兩層均由實心塔座托住樓廊，側門與巡道等高，臨海面沒有門', () => {
  const sectors = [];
  const lod = new Map();
  const place = (data, ...v) => data.push(v);
  outerDefences(cityRadius, {}, place, (data) => sectors.push(data), lod);
  assert.equal(sectors.flat().length, 430);
  assert.equal(lod.size, 1);
  const [[far, near]] = lod;
  assert.ok(far.index.count / 3 < 600);
  assert.ok(near.index.count / 3 < 1600);
  for (const shape of [near, far]) {
    for (let i = 0; i < 18; i += 1) {
      const surface = cast(shape, [1, 37.3 + i * .083, 32], [0, 0, -1]);
      assert.ok(surface?.z > 9);
    }
    const { position, uv } = shape.attributes;
    const doors = [];
    for (let i = 0; i < position.count; i += 1) {
      if (uv.getX(i) === 1 && position.getY(i) < 37) {
        assert.ok(Math.abs(position.getZ(i)) < 1.1);
        assert.ok(Math.abs(position.getX(i)) > 10.46);
        doors.push(position.getY(i));
      }
    }
    if (shape === near) {
      const deck = cast(shape, [12, 39, 0], [0, -1, 0]);
      assert.ok(Math.abs(Math.min(...doors) - deck.y) < .001);
    }
  }
});

test('端塔的三座瞭望口有內凹開孔，窗框及過梁在牆面外側', () => {
  const { gate } = harbourWorks({});
  for (const x of [-6, 0, 6]) {
    const front = (dx, y) => cast(gate, [x + dx, y, 30], [0, 0, -1]);
    assert.ok(!front(0, 27.6) || front(0, 27.6).z < 11.5);
    assert.ok(front(.64, 27.6).z > 12);
    assert.ok(front(0, 29.72).z > 12);
    assert.ok(front(0, 24).z > 11.7);
  }
});

test('往返海口與環港時運河兩岸不被裁去，護岸水線處相距五十公尺', () => {
  const original = globalThis.document;
  const context = new Proxy({}, { get: () => () => context });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  try {
    const scene = new THREE.Scene();
    const mats = new Proxy({}, {
      get(target, name) {
        if (!target[name]) target[name] = new THREE.MeshStandardMaterial({ name });
        return target[name];
      },
    });
    const builder = createBuilder(scene, mats);
    buildLand(builder);
    builder.flush();
    const banks = builder.batches.filter((batch) => batch.count === 2
      && Math.abs(batch.instanceMatrix.array[10]) === 5000);
    assert.equal(banks.length, 2);
    const update = visibility(scene);
    for (const z of [1351, 2370, 4188, 5711, 6399, 6348, 1351]) {
      update(new THREE.Vector3(0, 3.3, z), 57);
      for (const mesh of banks) {
        assert.equal(mesh.count, 2);
        assert.ok(mesh.visible);
        for (let i = 0; i < 2; i += 1) {
          const matrix = new THREE.Matrix4();
          mesh.getMatrixAt(i, matrix);
          const e = matrix.elements;
          assert.equal(e[14] - e[10] / 2, 1350);
          assert.equal(e[14] + e[10] / 2, cityRadius);
          if (e[13] < 10) assert.equal(Math.abs(e[12]) - e[0] / 2, 25);
        }
      }
    }
  } finally {
    if (original) globalThis.document = original;
    else delete globalThis.document;
  }
});
