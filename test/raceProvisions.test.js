import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { burnish, earthenware } from '../src/marketFinish.js';
import raceProvisions from '../src/raceProvisions.js';

function stall() {
  const stock = new THREE.Texture();
  const mats = {
    plaster: { map: stock },
    glaze: burnish(new THREE.Texture(), stock),
    slipware: earthenware(stock),
    bronze: new THREE.MeshStandardMaterial(),
  };
  const parts = [];
  const add = (mat, shape, x, y, z, yaw = 0, pitch = 0, roll = 0, w = 1, h = 1, d = 1) => {
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    matrix.scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z);
    parts.push({ mat, shape, center: new THREE.Vector3(x, y, z), matrix });
  };
  return { ...raceProvisions({ mats, add }), mats, parts };
}

test('補給桌每盤十一顆，傾斜後底層貼盤，頂層由三顆支撐', () => {
  const { serve, mats, parts } = stall();
  for (const red of [false, true]) {
    for (const angle of [.151, 1.782, 3.554, 6.11]) {
      parts.length = 0;
      serve(0, .9525, 0, red, angle);
      const [plate, ...fruit] = parts;
      assert.equal(fruit.length, 11);
      assert.equal(plate.mat.map, mats.slipware.map);
      assert.equal(plate.mat.vertexColors, true);
      assert.equal(mats.slipware.vertexColors, false);
      const profile = plate.shape.parameters.points;
      const base = profile.at(-1).y + plate.center.y;
      assert.equal(Math.min(...profile.map(({ y }) => y)), 0);
      for (const { shape, center, mat, matrix } of fruit) {
        assert.equal(mat.map, mats.plaster.map);
        assert.equal(shape, fruit[0].shape);
        assert.ok(shape.index.count / 3 < 1000);
        assert.ok(shape.userData.detailDistance <= 72);
        assert.ok(shape.attributes.normal.array.every(Number.isFinite));
        const vertices = shape.attributes.position;
        let low = Infinity;
        for (let i = 0; i < vertices.count; i += 1) {
          const point = new THREE.Vector3().fromBufferAttribute(vertices, i).applyMatrix4(matrix);
          low = Math.min(low, point.y);
          assert.ok(Math.hypot(point.x, point.z) < .34);
        }
        if (center.y < base + .1) {
          assert.ok(Math.abs(low - base) < .00001);
        } else {
          const support = fruit.filter((other) => other.center.y < base + .1
            && Math.abs(center.distanceTo(other.center) - .171) < .005);
          assert.equal(support.length, 3);
        }
      }
    }
  }
});

test('賽場雙耳壺沿用市集釉料和銅材，近遠兩層均保留圈足與原高度', () => {
  const { amphora, mats, parts } = stall();
  const batches = new Set();
  [.876, .534, 1.31, 1.413].forEach((size, row) => {
    parts.length = 0;
    amphora(.3, 0, .2, size, row);
    const [body, left, right] = parts;
    assert.equal(left.shape, right.shape);
    assert.equal(left.mat, row === 3 ? mats.bronze : mats.glaze);
    assert.equal(body.mat, left.mat);
    for (const part of parts) batches.add(part.shape);
    const far = body.shape.userData.distant;
    assert.ok(far.index.count / 3 <= 320);
    for (const shape of [body.shape, far]) {
      assert.equal(shape.type, 'LatheGeometry');
      const { position, uv } = shape.attributes;
      let low = Infinity;
      let high = -Infinity;
      for (let i = 0; i < position.count; i += 1) {
        const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(body.matrix);
        low = Math.min(low, point.y);
        high = Math.max(high, point.y);
        assert.equal(Math.floor(4 * (1 - uv.getY(i))), row);
      }
      assert.equal(low, 0);
      assert.ok(Math.abs(high - .75 * size) < .002);
      assert.equal(Math.max(...shape.parameters.points.map(({ x }) => x)), .22);
    }
  });
  assert.equal(batches.size, 8);
});
