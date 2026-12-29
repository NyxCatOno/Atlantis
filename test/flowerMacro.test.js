import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import flowerbeds from '../src/flowerbeds.js';
import { overhang, undergrowth, wildflowers } from '../src/wildflowers.js';

test('Close-up plant detail keeps all flower centres and produces bounded, finite curved surfaces', () => {
  const petalPhases = ({ attributes: { ribs, pigment } }) => {
    const phases = [];
    for (let i = 0; i < ribs.count; i += 1) {
      if (ribs.getX(i) === -1 && ribs.getY(i) === 0 && ribs.getZ(i) === 2) {
        phases.push(pigment.getY(i));
      }
    }
    return phases;
  };
  const check = (crop, ordinary) => {
    const { normal, position, pigment, ribs } = crop.attributes;
    assert.ok(crop.index.count > ordinary.index.count);
    assert.ok(crop.index.count / 3 <= 41000);
    assert.equal(position.count, pigment.count);
    assert.equal(position.count, ribs.count);
    assert.ok(crop.index.array.every((index) => index < position.count));
    assert.ok(position.array.every(Number.isFinite));
    const n = new THREE.Vector3();
    for (let i = 0; i < normal.count; i += 1) {
      assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < .00001);
    }
  };
  for (let kind = 0; kind < 4; kind += 1) {
    for (const variation of [0, 1]) {
      const crop = wildflowers(kind, variation, -1);
      const ordinary = wildflowers(kind, variation);
      assert.deepEqual(crop.userData.blooms, ordinary.userData.blooms);
      assert.deepEqual(petalPhases(crop), petalPhases(ordinary));
      check(crop, ordinary);
    }
    check(undergrowth(kind, -1), undergrowth(kind));
  }
  check(overhang(-1), overhang());
});

test('A coarse pointer caps the closest foliage at four plants even at full quality', (t) => {
  const original = globalThis.matchMedia;
  t.after(() => {
    if (original === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = original;
  });
  globalThis.matchMedia = (query) => ({ matches: query === '(pointer: coarse)' });
  const scene = new THREE.Scene();
  const beds = flowerbeds({ geometry: new THREE.PlaneGeometry(), mat: new THREE.MeshLambertMaterial() });
  const eye = new THREE.PerspectiveCamera(46, .65, .16, 14500);
  for (let i = 0; i < 9; i += 1) beds.plant(12, .1 * i, 12, -.3, 0, 1, 1);
  const update = beds.install(scene);
  eye.position.set(0, 12.53, 0);
  eye.userData.quality = { percent: 100 };
  update(eye);
  assert.equal(scene.getObjectByName('Leaf and petal detail').count, 4);
});

test('Extreme close-ups select only the nearest plants and retire immediately when quality drops', () => {
  const scene = new THREE.Scene();
  const beds = flowerbeds({ geometry: new THREE.PlaneGeometry(), mat: new THREE.MeshLambertMaterial() });
  const camera = new THREE.PerspectiveCamera(46, 1.7, .16, 14500);
  const count = 24;
  // Deliberately insert the most distant plants first.
  for (let i = 0; i < count; i += 1) beds.plant(3, 0, 12, -1 + .03 * i, 0, 1, 1);
  const update = beds.install(scene);
  camera.position.set(0, 12.53, 0);
  const group = scene.children[0];
  for (const [percent, expected] of [[0, 0], [50, 10], [100, 18], [25, 0], [50, 10]]) {
    camera.userData.quality = { percent };
    update(camera);
    const models = group.children.filter((mesh) => mesh.visible);
    const detailed = models.filter((mesh) => mesh.name === 'Leaf and petal detail');
    assert.equal(detailed.reduce((n, mesh) => n + mesh.count, 0), expected);
    assert.equal(models.reduce((n, mesh) => n + mesh.count, 0), count);
    const depth = new Set();
    for (const mesh of models) {
      for (let i = 0; i < mesh.count; i += 1) {
        const z = mesh.instanceMatrix.array[i * 16 + 14];
        depth.add(z);
        if (detailed.includes(mesh)) assert.ok(z > -.99);
      }
    }
    assert.equal(depth.size, count);
  }
  camera.position.z = 6;
  update(camera);
  assert.ok(group.children.every((mesh) => !mesh.visible || mesh.name !== 'Leaf and petal detail'));
});
