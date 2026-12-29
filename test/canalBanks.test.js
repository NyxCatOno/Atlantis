import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { breakwater, canalLamps, landings } from '../src/breakwater.js';
import { buildBridges } from '../src/bridges.js';
import createBuilder from '../src/builder.js';
import { buildLand } from '../src/land.js';

const batches = [];
before(() => {
  const original = globalThis.document;
  const context = new Proxy({}, { get: () => () => context });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  try {
    const materials = new Map();
    const mats = new Proxy({}, {
      get(_, name) {
        if (!materials.has(name)) materials.set(name, new THREE.MeshStandardMaterial({ name }));
        return materials.get(name);
      },
    });
    const b = createBuilder(new THREE.Scene(), mats);
    buildLand(b);
    buildBridges(b);
    b.flush();
    batches.push(...b.batches);
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});

// 直接檢查建造後的實例矩陣。若裝飾、護舷、墩腳或拱底侵入船道即失敗。
function assertClear(low, high) {
  const clear = new THREE.Box3(new THREE.Vector3(...low), new THREE.Vector3(...high));
  const shape = new THREE.Box3();
  const matrix = new THREE.Matrix4();
  const tri = new THREE.Triangle();
  for (const mesh of batches) {
    if (!clear.intersectsSphere(mesh.boundingSphere)) continue;
    const { geometry } = mesh;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { position } = geometry.attributes;
    const ix = geometry.index;
    const point = (v, i) => v.fromBufferAttribute(position, ix ? ix.getX(i) : i).applyMatrix4(matrix);
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      shape.copy(geometry.boundingBox).applyMatrix4(matrix);
      if (!clear.intersectsBox(shape)) continue;
      const count = ix ? ix.count : position.count;
      for (let j = 0; j < count; j += 3) {
        point(tri.a, j);
        point(tri.b, j + 1);
        point(tri.c, j + 2);
        if (clear.intersectsTriangle(tri)) {
          assert.fail([mesh.name, low, high, tri.a.toArray()].join(' '));
        }
      }
    }
  }
}

test('南橋末段讓出迴船水域，外港側孔在八米三以下保留九米六雙向淨寬', () => {
  assertClear([-21, -.42, 1313], [21, 8.3, 1346]);
  for (const side of [-1, 1]) {
    const x = side * 15.4;
    assertClear([x - 4.8, -.42, 1346], [x + 4.8, 8.3, 1378]);
  }
  assertClear([-19.3, -.42, 1378], [19.3, 12, 6490]);
});

test('裝卸碼頭保留走道、同高臺面及實際的上岸階梯，燈座下均有實體承托', () => {
  const above = new THREE.Vector3(0, -1, 0);
  const ray = new THREE.Raycaster();
  const targets = batches.filter(({ name }) => ['ashlar', 'flagstone', 'limestone'].includes(name));
  const support = (x, y, z) => {
    ray.set(new THREE.Vector3(x, y + .06, z), above);
    const surface = ray.intersectObjects(targets, false)[0]?.point.y;
    assert.ok(Math.abs(y - surface) < .002, [x, y, z, surface].join(' '));
  };
  for (const { side, z, length, edge } of landings) {
    const x = side * (edge + 1.29);
    support(x, 1.84, z);
    support(side * (edge + 2.89), 12, z + side * (length / 2 - 1));
    assertClear([x - .51, 1.88, z - length / 2 + 2.2],
      [x + .51, 3.78, z + length / 2 - 2.2]);
  }
  const lamps = canalLamps();
  assert.equal(lamps.length, 2 * landings.length + 8);
  for (const { x, y, z } of lamps) support(x, y, z);
  for (const s of [-1, 1]) {
    support(s * breakwater.centerX, 2.68, 6423);
  }
});
