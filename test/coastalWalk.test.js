import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { landing as stall, shadeTrees } from '../src/coastalMarket.js';
import outerCity from '../src/outerCity.js';
import { landing, places, walkStep } from '../src/places.js';
import { createWalk } from '../src/walking.js';

const c = Math.cos(stall.yaw);
const s = Math.sin(stall.yaw);
const point = (u, v) => [stall.x + c * u + s * v, stall.z - s * u + c * v];
const find = (name) => places.find(({ english }) => english === name);
const scene = new THREE.Scene();
const ceramic = new THREE.MeshStandardMaterial();
const update = outerCity(scene, {
  streetware: ceramic, marketDye0: ceramic, marketDye1: ceramic, marketDye2: ceramic,
});
const walk = createWalk([], scene);
const blocked = (x, z) => walk.blocked(x, walk.floor(x, z), z);

test('Coastal Lane and Balcony land on their own street and remain inside the coastal district', () => {
  for (const name of ['Coastal Lane', 'Balcony', 'Coastal Market']) {
    const [x, y, z] = find(name).eye;
    assert.deepEqual(landing({ x, y, z }, walk), [x, 13.66, z]);
  }
  const p = new THREE.Vector3(...find('Coastal Lane').eye);
  p.fromArray(landing(p, walk));
  walkStep(p, 0, 90, walk);
  assert.ok(p.z > 6321 && p.z <= 6322);
  walkStep(p, 0, -180, walk);
  assert.ok(p.z >= 6240 && p.z < 6241);
  assert.ok(!blocked(p.x, p.z));
  assert.deepEqual(landing({ x: 249, z: 6460 }, walk), places[1].eye);
});

test('Walking toward the vendor stops a shoulder from the counter in either camera LOD', () => {
  const market = find('Coastal Market');
  for (const camera of [market.eye, [0, 1700, 2500]]) {
    update(new THREE.Vector3(...camera));
    const p = new THREE.Vector3(...market.eye);
    walkStep(p, market.aim[0] - p.x, market.aim[2] - p.z, walk);
    const u = (p.x - stall.x) * c - (p.z - stall.z) * s;
    const v = (p.x - stall.x) * s + (p.z - stall.z) * c;
    assert.ok(u >= -1.69 && u <= 2.31);
    assert.ok(v >= 2.35 && v < 2.56);
    assert.ok(!blocked(p.x, p.z));
    assert.ok(blocked(...point(u, 2.31)));
  }
});

test('The market grid includes rotated homes, ceramic vessels, awning posts, tree wells and benches', () => {
  const obstacles = [
    [212.85, 6289.12], [209.7, 6303.08], [214.42, 6303.81],
    point(-3.19, 2.08), point(-2.31, 1.44), point(2.92, .327), point(1.85, -1.33),
    ...shadeTrees,
  ];
  for (const [x, z] of obstacles) {
    assert.ok(blocked(x, z), `Missing the obstacle at ${x}, ${z}`);
    const [px, py, pz] = landing({ x, z }, walk);
    assert.ok(walk.atMarket(px, pz) && !walk.blocked(px, py, pz));
  }
  assert.equal(blocked(...point(0, .15)), false);
  assert.equal(createWalk([]).atMarket(stall.x, stall.z), false);
});
