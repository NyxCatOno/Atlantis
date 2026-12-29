import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as THREE from 'three';
import { citizens } from '../src/citizens.js';
import footpaths from '../src/footpaths.js';
import { places } from '../src/places.js';
import audience from '../src/spectators.js';

test('效能模式保留街道近景和運河雙岸人影，略過觀眾席，切回後可復原', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new Response(await readFile(url)));
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, .1, 15000);
  const scene = new THREE.Scene();
  const walk = await citizens(scene, footpaths());
  const { crowd } = walk;
  const draw = audience(scene, crowd);
  const group = scene.getObjectByName('Θεαταί');
  function sample(view, performance, people = .1, hour = 10) {
    const { eye, aim, fov } = places[view - 1];
    camera.position.fromArray(eye);
    camera.lookAt(...aim);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.userData.quality = { performance, percent: 0, shadow: 0 };
    const cycle = { hour, people };
    walk(camera, 0, cycle);
    draw(camera, 0, cycle);
    return group.children.reduce((n, mesh) => n + (mesh.visible ? mesh.count ?? 1 : 0), 0);
  }

  sample(1, true);
  assert.ok(crowd.near.length > 0 && scene.getObjectByName('行人').visible);
  assert.ok(sample(172, true) > 0);
  for (const side of [-1, 1]) {
    assert.ok(crowd.distant.some((actor) => actor.towpath && Math.sign(actor.position.x) === side));
  }
  const full = sample(35, false);
  assert.ok(full > crowd.distant.length);
  const light = sample(35, true);
  assert.ok(light > 0 && light < full);
  assert.equal(light, crowd.distant.length);
  assert.equal(sample(35, false), full);
  assert.equal(sample(172, true, 0), 0);
  assert.equal(sample(172, true, .1, 0), 0);
  assert.equal(group.visible, false);
  assert.ok(sample(172, true) > 0);
});
