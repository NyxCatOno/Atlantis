import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { overhang, undergrowth, wildflowers } from '../src/wildflowers.js';
import flowerbeds from '../src/flowerbeds.js';

test('Crocus blades start at soil level and differ in span from the anemone leaves', () => {
  const nearBudget = [14398, 14070, 15458, 13380];
  for (const variant of [0, 1]) {
    nearBudget.forEach((ceiling, kind) => {
      const mesh = wildflowers(kind, variant);
      const { ribs, position, pigment } = mesh.attributes;
      const roots = [];
      const spans = [];
      const edge = new THREE.Vector3();
      const opposite = new THREE.Vector3();
      for (let i = 0; i < position.count; i += 1) {
        if (ribs.getZ(i) !== 1 && ribs.getZ(i) !== 3) continue;
        assert.equal(pigment.getX(i), kind + 1);
        if (!ribs.getX(i) && !ribs.getY(i)) roots.push(position.getY(i));
        if (ribs.getX(i) !== -1) continue;
        edge.fromBufferAttribute(position, i);
        opposite.fromBufferAttribute(position, i + 2);
        spans.push(edge.distanceTo(opposite));
      }
      assert.ok(mesh.index.count <= ceiling * 3);
      assert.equal(roots.length, 71);
      if (kind === 3) {
        assert.ok(roots.every((y) => Math.abs(y) < .01));
        assert.ok(Math.max(...spans) < .025);
      } else {
        assert.ok(roots.some((y) => y > .36));
        assert.ok(Math.max(...spans) > .07);
      }
    });
  }
});

test('Distant lavender keeps the same floret attachments as the close-up', () => {
  function florets(level) {
    const mesh = undergrowth(1, level);
    const { ribs, position, pigment } = mesh.attributes;
    const points = [];
    for (let i = 0; i < position.count; i += 1) {
      if (ribs.getZ(i) !== 2 || ribs.getX(i) !== -1 || ribs.getY(i) !== 0) continue;
      assert.equal(pigment.getX(i), 4);
      points.push(new THREE.Vector3().fromBufferAttribute(position, i));
    }
    assert.ok(mesh.index.count / 3 <= (level ? 1504 : 10448));
    return points;
  }
  const close = florets(0);
  const mid = florets(1);
  assert.equal(close.length, 8 * 13);
  assert.equal(mid.length, 8 * 6);
  for (const root of mid) assert.ok(close.some((point) => point.equals(root)));
});

test('花蕾、半開與全開花朵共用著生座標，近處有花瓣曲率和立體花心', () => {
  for (let kind = 0; kind < 4; kind += 1) {
    const close = wildflowers(kind);
    const mid = wildflowers(kind, 0, 1);
    const far = wildflowers(kind, 0, 2);
    const heads = close.userData.blooms;
    assert.deepEqual(heads, mid.userData.blooms);
    assert.deepEqual(heads, far.userData.blooms);
    assert.notDeepEqual(heads, wildflowers(kind, 1).userData.blooms);
    assert.ok(heads.some((p) => p[3] < .2));
    assert.ok(heads.some((p) => p[3] > .4 && p[3] < .6));
    assert.ok(heads.some((p) => p[3] > .75));
    const { ribs, normal } = close.attributes;
    const n = new THREE.Vector3();
    const from = new THREE.Vector3();
    let curvature = 0;
    for (let j = 0; j < ribs.count; j += 1) {
      if (ribs.getZ(j) !== 2) continue;
      n.fromBufferAttribute(normal, j);
      if (ribs.getY(j) === 0) from.copy(n);
      else curvature = Math.max(curvature, from.angleTo(n));
    }
    assert.ok(curvature > .45);
    assert.ok(mid.index.count < close.index.count * .18);
    assert.ok(far.index.count < mid.index.count * .2);
  }
});

test('四種葉形和綠籬枝條具有有效法線、葉脈和分級細節', () => {
  for (const kind of [0, 1, 2, 3, 4]) {
    const plant = (level) => (kind === 4 ? overhang(level) : undergrowth(kind, level));
    const close = plant(0);
    const far = plant(1);
    for (const attr of Object.values(close.attributes)) {
      assert.ok(attr.array.every(Number.isFinite));
    }
    const { ribs, position } = close.attributes;
    assert.equal(ribs.count, position.count);
    assert.ok(close.index.array.every((i) => i < position.count));
    assert.ok(close.index.count > far.index.count * 2);
    assert.ok(close.boundingSphere.radius > .14 && close.boundingSphere.radius < 1.2);
  }
});

test('花叢與灌木切換遠近各保留單一實例，縮放及高空俯瞰不重疊', () => {
  const scene = new THREE.Scene();
  const herbs = { geometry: new THREE.PlaneGeometry(), mat: new THREE.MeshLambertMaterial() };
  const beds = flowerbeds(herbs);
  const camera = new THREE.PerspectiveCamera(54, 1.7, .16, 14500);
  beds.plant(0, 8, 12.9, 202, .71, .6, .8);
  beds.plant(9, 9, 12.9, 202, 1.32, .7, .6);
  const advance = beds.install(scene);
  const group = scene.children[0];
  for (const z of [203, 210, 236, 203]) {
    camera.position.set(8, 13.75, z);
    advance(camera);
    const visible = group.children.filter((p) => p.visible);
    assert.equal(visible.length, 2);
    assert.equal(visible.reduce((count, p) => count + p.count, 0), 2);
    if (z === 203) assert.ok(visible.every((p) => p.geometry.attributes.ribs));
    if (z === 236) assert.ok(visible.some((p) => p.geometry === herbs.geometry));
  }
  camera.position.y = 400;
  advance(camera);
  assert.ok(!group.visible);
});
