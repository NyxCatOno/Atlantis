import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { leafLight } from '../src/innerCanopy.js';

function leafShader(name) {
  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} };
  leafLight(new THREE.MeshLambertMaterial({ name })).onBeforeCompile(shader);
  return shader;
}

test('Fine vascular detail shares the original mipmapped canopy texture across species', () => {
  const grain = leafShader('olive').uniforms.grain.value;
  for (const name of ['grove', 'cypress']) {
    assert.equal(leafShader(name).uniforms.grain.value, grain);
  }
  assert.equal(grain.image.data.byteLength, 128 * 128 * 4);
  assert.equal(grain.wrapS, THREE.RepeatWrapping);
  assert.equal(grain.wrapT, THREE.RepeatWrapping);
  assert.ok(grain.generateMipmaps);
  assert.equal(grain.premultiplyAlpha, false);
  const alpha = grain.image.data.filter((_, i) => i % 4 === 3);
  const ridges = alpha.filter((a) => a > 128).length / alpha.length;
  assert.ok(ridges > .1 && ridges < .25);
  assert.ok(alpha.some((a) => a > 12 && a < 72));
});

test('The vein network crosses each wrapping seam with no empty strip or hard edge', () => {
  const { data, width, height } = leafShader('grove').uniforms.grain.value.image;
  const vein = (x, y) => data[((y % height) * width + (x % width)) * 4 + 3];
  for (const sample of [vein, (x, y) => vein(y, x)]) {
    let across = 0;
    let seam = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const difference = Math.abs(sample(x + 1, y) - sample(x, y));
        across += difference;
        if (x === width - 1) seam += difference;
      }
    }
    const mean = across / width;
    assert.ok(seam > .5 * mean && seam < 1.6 * mean);
  }
});
