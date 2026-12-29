import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { active, presence } from '../src/activity.js';
import footfall from '../src/footfall.js';
import footpaths from '../src/footpaths.js';
import audience from '../src/spectators.js';

const kinds = ['freight', 'fleet', 'street', 'market', 'temple', 'circuit', 'racing', 'audience'];

test('各地日間到齊，午夜淨空，晨昏漸變且觀眾先於競車抵達、晚於競車散場', () => {
  for (let seed = 0; seed < 64; seed += 1) {
    for (const kind of kinds) {
      assert.equal(active(kind, seed), true);
      let previous = 0;
      for (let i = 0; i <= 960; i += 1) {
        const cycle = { hour: i / 40 };
        const amount = presence(kind, seed, cycle);
        assert.equal(active(kind, seed, cycle), amount > 0);
        if (cycle.hour >= 9 && cycle.hour <= 16) assert.equal(amount, 1);
        if (cycle.hour >= 23 || cycle.hour <= 4) assert.equal(amount, 0);
        assert.ok(Math.abs(amount - previous) < .24);
        assert.ok(cycle.hour <= 12 ? amount >= previous : amount <= previous);
        if (kind === 'racing') assert.ok(amount <= presence('audience', seed, cycle));
        previous = amount;
      }
    }
  }
});

test('同伴一起抵達，街道與遠景座席支援倒帶、逐人淡出與隔日復原', () => {
  const walkers = footpaths();
  assert.equal(walkers[618].arrival, walkers[619].arrival);
  assert.ok(walkers.every((p) => kinds.includes(p.activity) && Number.isInteger(p.arrival)));
  const scene = new THREE.Scene();
  const render = audience(scene);
  const camera = new THREE.PerspectiveCamera(54, 1.7, .19, 15000);
  camera.position.y = 1660;
  camera.rotation.x = -Math.PI / 2;
  function sample(cycle) {
    render(camera, 7, cycle);
    let count = 0;
    let fading = 0;
    for (const m of scene.getObjectByName('Θεαταί').children) {
      if (!m.visible || !m.isInstancedMesh) continue;
      count += m.count;
      const weights = m.geometry.attributes.turnout;
      for (let i = 0; i < m.count; i += 1) {
        const w = weights.getX(i);
        assert.ok(w > 0 && w <= 1);
        if (w < 1) fading += 1;
      }
    }
    return { count, fading };
  }
  const full = sample();
  const dusk = sample({ hour: 18 });
  assert.ok(full.count > 10000 && !full.fading);
  assert.ok(dusk.fading > 0 && dusk.count < full.count);
  assert.deepEqual(sample({ hour: 0 }), { count: 0, fading: 0 });
  assert.deepEqual(sample({ hour: 18 }), dusk);
  assert.deepEqual(sample({ hour: 12 }), full);
});

test('足底接觸影與投影同步淡出，離場時停止繪製', () => {
  const scene = new THREE.Scene();
  const shadows = footfall(scene, scene, 1);
  const mesh = scene.children[0];
  function sample(opacity) {
    shadows.begin();
    if (opacity) shadows.stamp({ position: new THREE.Vector3(), scale: { y: 1 }, material: { opacity } }, false);
    shadows.end();
    return mesh.geometry.attributes.strength.array.slice(0, 8);
  }
  const full = sample(1);
  assert.ok(full[0] < 0 && full[4] > 0);
  assert.deepEqual(sample(.25), full.map((w) => .25 * w));
  sample(0);
  assert.equal(mesh.visible, false);
  assert.equal(mesh.geometry.drawRange.count, 0);
});
