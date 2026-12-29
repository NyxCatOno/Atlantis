import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { seeded } from '../src/builder.js';
import galleries, { gallerySite } from '../src/houseGallery.js';
import { loggiaPlan } from '../src/roofTerrace.js';
import { terraceRoom } from '../src/outerCity.js';
import outerJoinery from '../src/outerJoinery.js';

const bays = [
  { door: true, x: .2, y: 0, w: .105, h: .37 },
  { x: .22, y: .706, w: .074, h: .18 },
  { x: .4, y: .688, w: .061, h: .2 },
];

test('The drying gallery stays above the door hood and its brackets meet the wall in both LODs', () => {
  assert.equal(gallerySite(bays, 17, 6.1), null);
  assert.equal(gallerySite([bays[0]], 17, 9), null);
  const site = gallerySite(bays, 17, 8.13);
  assert.ok(site.y - 1.03 > 8.13 * bays[0].h + .65);
  assert.ok(site.x + site.width / 2 < (bays[2].x - bays[2].w / 2) * 17);
  const decks = [];
  const b = {
    group(x, y, z, yaw, build) { build(); },
    add(material, geometry) { if (material === 'wood') decks.push(geometry); },
  };
  galleries(b, { fabrics: [{}] })({ userData: { openings: bays } },
    28.14, 8.13, 16.87, { x: -10.13, z: -1675.39 }, false, false);
  assert.equal(decks.length, 2);
  const { distant } = decks[0].userData;
  for (const geometry of [decks[0], distant]) {
    geometry.computeBoundingBox();
    assert.ok(geometry.boundingBox.min.z < 0);
    assert.ok(geometry.boundingBox.max.z > 1.1);
  }
  assert.ok(distant.index.count < decks[0].index.count / 2);
});

test('The loggia roof stays inside the terrace and the front hatch can still open', () => {
  const random = seeded(719);
  assert.equal(loggiaPlan(11, 20, 1, random), null);
  let rooms = 0;
  for (let i = 0; i < 500; i += 1) {
    const w = 13 + 16 * random();
    const d = 13 + 8 * random();
    const room = loggiaPlan(w, d, i % 2 ? 1 : -1, random);
    if (!room) continue;
    rooms += 1;
    assert.ok(Math.abs(room.x) + room.width * .55 < w / 2 - .38);
    assert.ok(Math.abs(room.z) + room.depth * .55 < d / 2 - .38);
    assert.ok(room.z + room.depth * .55 < d * .19 - 1.13);
  }
  assert.ok(rooms > 200 && rooms < 450);
});

test('Rooftop extensions follow the rotated footprint, with eaves inside the parapet', () => {
  const random = seeded(395);
  const quadrants = new Set();
  for (let i = 0; i < 512; i += 1) {
    const x = 1234 * random();
    const z = 3571 * random();
    const w = 9 + random() * 18;
    const d = 8 + random() * 20;
    const turn = random() * Math.PI * 2;
    const room = terraceRoom(x, z, w, d, turn);
    const u = (room.x - x) * Math.cos(turn) - (room.z - z) * Math.sin(turn);
    const v = (room.x - x) * Math.sin(turn) + (room.z - z) * Math.cos(turn);
    quadrants.add(Math.sign(u) + 2 * Math.sign(v));
    const rotated = room.angle !== turn;
    assert.ok(Math.abs(u) + (rotated ? room.d : room.w) * .5 < w * .468);
    assert.ok(Math.abs(v) + (rotated ? room.w : room.d) * .5 < d * .468);
  }
  assert.equal(quadrants.size, 4);
});

test('Outer shutters remain hinged as they transition back to a flat silhouette', () => {
  const scene = new THREE.Scene();
  const joinery = outerJoinery(scene, {});
  const home = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 1);
  home.setMatrixAt(0, new THREE.Matrix4().makeScale(25, 20, 20).setPosition(23, 10, 2901));
  home.setColorAt(0, new THREE.Color(0xffffff));
  joinery.register(home, false);
  const mesh = scene.getObjectByName('外城木作');
  function angle(depth) {
    joinery.update(new THREE.Vector3(23, 20, 2901 + depth));
    const matrix = new THREE.Matrix4();
    let count = 0;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      const e = matrix.elements;
      if (Math.abs(e[2]) > .005 && Math.abs(e[0]) > .005) count += 1;
    }
    return count;
  }
  assert.ok(angle(23) > 0);
  assert.equal(angle(106), 0);
});
