import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { canvasThickness, dryingSlope, precincts } from '../src/precincts.js';
import outerCity, { landUse } from '../src/outerCity.js';
import { marketLane } from '../src/coastalMarket.js';

const house = (x, z, yaw = .3, w = 24, d = 22) => [x, 10.7, z, 17, yaw, w, d, 0xc78c63, .96];
const host = Object.freeze(house(127, 2175));
const open = () => ({ street: 100, plaza: false });

function build({ houses = host, roofs = [], stone = [], trees = [], ...options } = {}) {
  const walls = [...stone];
  const plants = [...trees];
  const marks = [];
  const heights = [];
  const courts = [];
  precincts(houses, roofs, walls, plants, {
    start: 1750, end: 2810, sector: 0, count: 20, landUse: open,
    mark: (...args) => marks.push(args),
    height: (...args) => heights.push(args),
    onCourt: (...args) => courts.push(args),
    ...options,
  });
  assert.deepEqual(walls.slice(0, stone.length), stone);
  assert.deepEqual(plants.slice(0, trees.length), trees);
  return {
    walls: walls.slice(stone.length), plants: plants.slice(trees.length), marks, heights, courts,
  };
}

function empty(options) {
  const result = build(options);
  for (const [name, entries] of Object.entries(result)) assert.equal(entries.length, 0, name);
}

test('Fixed house and terrace plots produce the same courts without rewriting their transforms', () => {
  const houses = Object.freeze([...host, ...house(80, 2100)]);
  const roofs = Object.freeze(house(169, 2110));
  const result = build({ houses, roofs });
  assert.deepEqual(result, build({ houses, roofs }));
  const { courts, walls, plants, marks, heights } = result;
  assert.deepEqual(courts, [[127, 2175, 1], [80, 2100, -1], [169, 2110, 0]]);
  assert.equal(plants.length, courts.length * 9);
  assert.equal(marks.length, courts.length * 2);
  assert.equal(heights.length, courts.length);
  assert.ok(heights.every((row) => row[5] > 0 && row.slice(0, 6).every(Number.isFinite)
    && row[6] === true));
  for (const parts of [walls, plants]) {
    assert.equal(parts.length % 9, 0);
    assert.ok(parts.every(Number.isFinite));
    for (let i = 0; i < parts.length; i += 9) {
      assert.ok(parts[i + 3] > 0 && parts[i + 5] > 0 && parts[i + 6] > 0);
    }
  }
});

test('Rotated neighbours across grid cells block courts, while upper rooms do not claim street space', () => {
  const neighbour = house(142, 2176.4, -.68, 4, 7);
  for (const group of ['roofs', 'stone', 'trees']) empty({ [group]: neighbour });
  empty({ houses: [...host, ...neighbour] });
  const loft = [...neighbour];
  loft[8] *= -1;
  assert.deepEqual(build({ roofs: loft }), build());
  assert.deepEqual(build({ stone: house(142, 2191, -.68, 4, 7) }), build());
});

test('Facing homes do not both extend into the shared strip', () => {
  const opposite = house(157, 2165);
  const fromWest = build({ houses: [...host, ...opposite] });
  const fromEast = build({ houses: [...opposite, ...host] });
  assert.deepEqual(fromWest.courts, [[127, 2175, 1]]);
  assert.deepEqual(fromEast.courts, [[157, 2165, -1]]);
});

test('Radial boundaries, sector edges, plazas and street shoulders leave no partial placements', () => {
  assert.equal(build().courts.length, 1);
  empty({ start: 2174 });
  empty({ end: 2177 });
  empty({ count: 96 });
  empty({ landUse: () => ({ street: 100, plaza: true }) });
  empty({ landUse: () => ({ street: 12, plaza: false }) });
  // The plot centre is clear. Only one end of the wall clips the square.
  empty({ landUse: (x) => ({ street: 100, plaza: x > 143 }) });
  empty({ landUse: (x) => ({ street: x > 143 ? 4 : 100, plaza: false }) });
});

test('Turning the same plot away from the canal or the walking market frees its courtyard', () => {
  empty({ houses: house(44, 2231) });
  assert.equal(build({ houses: house(44, 2231, -Math.PI / 2) }).courts.length, 1);
  const gate = { start: 4310, end: 6314 };
  empty({ ...gate, houses: house(190, 6300) });
  assert.equal(build({ ...gate, houses: house(190, 6300, Math.PI / 2) }).courts.length, 1);
});

test('The actual outer districts contain sheltered courts outside the canal, market and avenues', () => {
  const scene = new THREE.Scene();
  outerCity(scene);
  let sides = 0;
  let port = 0;
  let canopies = 0;
  const angles = new Set();
  const dyes = new Set();
  for (const batch of scene.children) {
    if (batch.name !== '外城柱廊') continue;
    const m = batch.instanceMatrix.array;
    for (let i = 0; i < batch.count * 16; i += 16) {
      const thickness = Math.hypot(m[i + 4], m[i + 5], m[i + 6]);
      if (Math.abs(thickness - canvasThickness) < 1e-5) {
        // Both raked edges land on top of their own masonry supports.
        const x = m[i + 12];
        const z = m[i + 14];
        const span = Math.hypot(m[i], m[i + 2]);
        const slope = m[i + 1] / span;
        assert.ok(Math.abs(slope - dryingSlope(x, z)) < .0001);
        angles.add(Math.round(Math.atan2(m[i], m[i + 2]) * 6));
        dyes.add(Math.round(batch.instanceColor.array[i * 3 / 16] * 10));
        for (const k of [i - 32, i - 16]) {
          const u = ((m[k + 12] - x) * m[i] + (m[k + 14] - z) * m[i + 2]) / span;
          assert.ok(Math.abs(u) < span / 2);
          const plate = m[k + 13] + .5 * m[k + 5];
          assert.ok(Math.abs(plate - m[i + 13] - u * slope) < .001);
        }
        for (const a of [-.5, .5]) {
          for (const b of [-.5, .5]) {
            const px = x + a * m[i] + b * m[i + 8];
            const pz = z + a * m[i + 2] + b * m[i + 10];
            const use = landUse(px, pz);
            assert.ok(!use.plaza && use.street > 6.99 && !marketLane(px, pz));
            assert.ok(Math.abs(px) > 49);
          }
        }
        canopies += 1;
        continue;
      }
      // Two narrow coping stones run down the sides of each enclosure.
      if (Math.abs(m[i + 5] - .15) > .001 || Math.abs(Math.hypot(m[i], m[i + 2]) - .56) > .001) continue;
      const x = m[i + 12];
      const z = m[i + 14];
      for (const a of [-.5, .5]) {
        for (const b of [-.5, .5]) {
          const px = x + a * m[i] + b * m[i + 8];
          const pz = z + a * m[i + 2] + b * m[i + 10];
          const use = landUse(px, pz);
          assert.ok(!use.plaza && use.street >= 5 && !marketLane(px, pz), `Obstruction at ${px}, ${pz}`);
          assert.ok(Math.hypot(px, pz) > 1760);
          if (pz > 0) assert.ok(Math.abs(px) > 42);
        }
      }
      if (z > 1750 && Math.abs(x) < 400) port += 1;
      sides += 1;
    }
  }
  assert.equal(sides % 2, 0);
  assert.ok(sides > 2000 && port > 160, `Only ${sides / 2} city and ${port / 2} canal courts`);
  assert.ok(canopies > 300 && angles.size > 12 && dyes.size > 4);
});
