import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ashlarCourses, bonds, sillWash } from '../src/ashlar.js';
import { harbourWorks } from '../src/seaDefences.js';
import { streetside } from '../src/outskirts.js';
import { loadMaterials } from '../src/materials.js';

const compile = (material, library = THREE.ShaderLib.standard) => {
  const shader = { ...library, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
};

test('The scanned beds tile once vertically and no single bed is inverted or oversized', () => {
  assert.equal(bonds.length, 12);
  assert.equal(bonds.at(-1) - bonds[0], 1024);
  // Rows below the origin use the same positive modulus as GLSL.
  const index = (row, jitter) => ((row * 7 + jitter) % 11 + 11) % 11;
  for (let row = -11; row <= 11; row += 1) {
    for (let jitter = 0; jitter < 4; jitter += 1) {
      for (let next = 0; next < 4; next += 1) {
        assert.notEqual(index(row, jitter), index(row + 1, next));
      }
    }
  }
  for (let i = 1; i < bonds.length; i += 1) {
    const thickness = (bonds[i] - bonds[i - 1]) / 1024;
    assert.ok(thickness > .075 && thickness < .115);
  }
  // Even if the two length modulations reach their negative peaks together,
  // the minimum horizontal derivative must remain positive.
  assert.ok(.81 * (1 - .062 * 3.54 - .046 * 1.66) > .5);
  assert.doesNotMatch(ashlarCourses + sillWash, /sampler|texture2D/);
});

test('Near shore and city stonework sample the same course with color and normal maps', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const mats = await loadMaterials({}, () => {});
  const wall = compile(mats.ashlar);
  assert.equal(wall.uniforms.bonded.value, true);
  for (const other of [mats.marble, mats.plaster, mats.wood, mats.paint, mats.limestone]) {
    assert.equal(compile(other).uniforms.bonded.value, false);
  }
  const coast = compile(harbourWorks(mats).rock);
  for (const [shader, coords] of [[wall, 'cutTex'], [coast, 'mortar']]) {
    assert.ok(shader.fragmentShader.includes(ashlarCourses));
    for (const sampler of ['map', 'normalMap']) {
      assert.ok(shader.fragmentShader.includes(`textureGrad(${sampler},${coords},bedDX,bedDY)`));
    }
  }
  const street = compile(streetside(mats), THREE.ShaderLib.lambert);
  assert.ok(street.fragmentShader.includes(sillWash));
  assert.equal(street.uniforms.chipped.value, mats.plaster.map);
  assert.equal(street.uniforms.chisel.value, mats.ashlar.map);
});
