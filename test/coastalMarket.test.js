import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { coastalMarket, landing, shadeTrees } from '../src/coastalMarket.js';
import outerCity, { landUse } from '../src/outerCity.js';
import { streetHeight } from '../src/hinterland.js';

test('The coastal square leaves both street axes and nearby residential plots open', () => {
  const scene = new THREE.Scene();
  outerCity(scene);
  const plots = scene.children.filter((mesh) => ['外城里坊', '外城露臺'].includes(mesh.name));
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const point = new THREE.Vector3();
  const spots = [[landing.x, landing.z, 5.62], ...shadeTrees.map(([x, z, , w]) => [x, z, w])];
  for (const [x, z, radius] of spots) {
    assert.ok(x - radius > 65 && landUse(x, z).street > radius + 6);
    for (const homes of plots) {
      for (let i = 0; i < homes.count; i += 1) {
        homes.getMatrixAt(i, matrix);
        const e = matrix.elements;
        if (Math.abs(e[12] - x) > 62 || Math.abs(e[14] - z) > 62) continue;
        scale.setFromMatrixScale(matrix);
        point.set(x, 0, z).applyMatrix4(matrix.invert());
        const dx = Math.max(0, Math.abs(point.x) - .5) * scale.x;
        const dz = Math.max(0, Math.abs(point.z) - .5) * scale.z;
        assert.ok(Math.hypot(dx, dz) >= radius + 1.5, `No passage around ${x}, ${z}`);
      }
    }
  }
});

test('The stall ridge meets both sails, pottery has clearance and the entire display retires', () => {
  function setup(y) {
    const pieces = [];
    const record = (kind) => (x, py, z, yaw, size) => pieces.push({ kind, x, y: py, z, yaw, size });
    const timber = record('timber');
    const goods = {
      shade: Array(3).fill(record('shade')),
      drape: Array(3).fill(record('linen')),
      vessel: record('clay'),
    };
    coastalMarket({ x: landing.x, y, z: landing.z }, timber, record('stone'), goods);
    return pieces;
  }
  const near = setup(13.7);
  assert.ok(near.every(({ x, z }) => (x < 242 || x > 252)
    && (z > 6270 || z < 6263)));
  const [one, two] = near.filter(({ kind }) => kind === 'shade');
  assert.equal(one.x, two.x);
  assert.equal(one.z, two.z);
  assert.equal(Math.abs(one.yaw - two.yaw), Math.PI);
  assert.ok(one.y - streetHeight(one.x, one.z) > 3.5);
  const pots = near.filter(({ kind }) => kind === 'clay');
  assert.equal(pots.length, 11);
  for (const [i, a] of pots.entries()) {
    for (const b of pots.slice(i + 1)) {
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > .41 * (a.size + b.size));
    }
  }
  assert.ok(setup(120).every(({ kind }) => kind !== 'clay'));
  assert.equal(setup(202).length, 0);
});
