import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import outerBranches, { boughs, trunks } from '../src/outerBranches.js';
import canopy from '../src/outerCrown.js';

function orchard(count, start = 2150) {
  const scene = new THREE.Group();
  const group = outerBranches(scene);
  const { geometry, material } = canopy(new THREE.Texture());
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i += 1) {
    const width = i % 3 === 1 ? 2 : 7;
    matrix.makeScale(width, 16, width).setPosition(112 + i % 70 * 3, 11, start + Math.floor(i / 70) * 4);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, new THREE.Color(0x66775f));
  }
  group.add(mesh);
  const batches = () => scene.children.filter((part) => boughs.includes(part.geometry));
  const total = () => batches().reduce((sum, batch) => sum + batch.count, 0);
  return { group, mesh, batches, total };
}

test('Outer tree lobes preserve every fork and each canopy is three-dimensional', () => {
  assert.equal(boughs.length, trunks.length);
  boughs.forEach((model, kind) => {
    const { position, light } = model.attributes;
    const point = (i) => new THREE.Vector3().fromBufferAttribute(position, i);
    const tips = trunks[kind].attributes.light.array.filter((v) => v > 0).length / 5;
    assert.equal((position.count - 6) / 5, tips / 7 + 3);
    assert.ok(model.index.count / 3 <= 82);
    assert.ok(model.index.array.every((i) => i < position.count));
    let sides = 0;
    for (let j = 6; j < position.count; j += 5) {
      const a = point(j);
      const n = point(j + 1).sub(a).cross(point(j + 2).sub(a)).normalize();
      assert.ok(Math.abs(point(j + 4).sub(a).dot(n)) > .001);
      assert.ok(light.getX(j + 4) > 0);
      if (point(j + 4).x > 0) sides += 1;
    }
    assert.ok(sides > 3 && sides < tips / 7);
  });
});

test('Upper broadleaf forks remain separated above the trunk in the merged crown', () => {
  for (const tree of boughs.slice(0, 5)) {
    const { position } = tree.attributes;
    // Skip the trunk and three embedded core lobes. Sample the tips
    // of the five highest main boughs, including the terminal fork.
    const top = [];
    for (let i = position.count - 16; i >= position.count - 36; i -= 5) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i);
      assert.ok(Math.hypot(p.x, p.z) > .2);
      top.push(p);
    }
    assert.ok(top.some((a) => top.some((b) => a.x * b.x + a.z * b.z < -.045)));
  }
});

test('Fixed branches use the original tree axes and release mid-distance draws at low quality', () => {
  const { group, mesh, batches, total } = orchard(1);
  const eye = new THREE.Vector3(112, 180, 1750);
  group.update(eye, 25);
  assert.equal(batches().length, 0);
  group.update(eye, 50);
  assert.equal(total(), 1);
  const model = batches()[0];
  const matrix = new THREE.Matrix4();
  model.getMatrixAt(0, matrix);
  assert.deepEqual(matrix.elements, Array.from(mesh.instanceMatrix.array));
  const renderer = { ...THREE.ShaderLib.lambert, uniforms: {} };
  model.material.onBeforeCompile(renderer);
  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} };
  mesh.material.onBeforeCompile(shader);
  assert.equal(renderer.uniforms.groveRange, shader.uniforms.groveRange);
  group.update(eye, 0);
  assert.equal(total(), 0);
  assert.equal(shader.uniforms.groveRange.value, 0);
  group.update(eye, 100);
  assert.equal(total(), 1);
  assert.equal(batches()[0], model);
  group.update(new THREE.Vector3(112, 1800, 1750), 100);
  assert.equal(total(), 0);
});

test('Dense hillside draws shrink the transition distance before either mesh budget is exceeded', () => {
  const { group, mesh, batches, total } = orchard(5000);
  const eye = new THREE.Vector3(220, 245, 1750);
  for (const [quality, cap] of [[50, 2700], [100, 4200]]) {
    group.update(eye, quality);
    assert.equal(total(), cap);
    const { value } = mesh.material.userData.groveRange;
    assert.ok(value > 20 && value < 48);
    assert.ok(batches().every((batch) => batch.count <= batch.instanceMatrix.count));
    const matrix = new THREE.Matrix4();
    let active = 0;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      const p = new THREE.Vector3().setFromMatrixPosition(matrix);
      p.y += 16 * .61;
      if (eye.distanceTo(p) < 16 * value) active += 1;
    }
    assert.ok(active <= cap && active > 0);
  }
});

test('Tall trees do not disappear when the camera crosses the inner rings', () => {
  const { group, total } = orchard(1, 1590);
  for (const z of [709, 734, 707]) {
    group.update(new THREE.Vector3(0, 60, z), 100);
    assert.equal(total(), 1);
  }
});
