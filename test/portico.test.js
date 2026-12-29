import { strict as assert } from 'node:assert';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { probeFrame, probeHours, porticos } from '../src/portico.js';
import { loadMaterials } from '../src/materials.js';

test('柱廊的四方反照在全部採樣點連續，深夜繞回第一格', () => {
  const png = readFileSync('public/light/portico.png');
  assert.equal(png.readUInt32BE(16), porticos.length * 256);
  assert.equal(png.readUInt32BE(20), probeHours.length * 128);
  assert.equal(probeHours.length, 16);
  assert.equal(porticos.length, 4);
  for (const [i, t] of probeHours.entries()) {
    assert.equal(probeFrame(t), i);
    assert.equal(probeFrame((t + (probeHours[i+1] ?? 24)) / 2).toFixed(4), (i+.5).toFixed(4));
    const old = t > 0 ? probeFrame(t-.00001) : probeFrame(23.99999) - 16;
    assert.ok(Math.abs(old-i) < .0001);
  }
});

test('柱廊取代原材質的鏽蝕槽，不影響銅件、石階或室內反射', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async (src) => new THREE.Texture({ src }));
  const time = { value: 7.3 };
  const mats = await loadMaterials({ silverTime: time }, () => {});
  const compile = (m) => {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    m.onBeforeCompile(shader);
    return shader.uniforms;
  };
  const silver = compile(mats.argent);
  const bronze = compile(mats.bronze);
  assert.equal(silver.silverTime, time);
  assert.equal(silver.surface.value.y, 0);
  assert.equal(silver.craft.value, 14);
  assert.equal(silver.cavities.value.image.src, './light/portico.png');
  assert.equal(silver.cavities.value.wrapT, THREE.RepeatWrapping);
  assert.equal(silver.cavities.value.flipY, false);
  assert.equal(silver.cavities.value.colorSpace, THREE.NoColorSpace);
  assert.equal(bronze.surface.value.y, 1);
  assert.equal(bronze.cavities.value.image.src, './textures/rust_coarse_01_arm.jpg');
  assert.equal(compile(mats.silver).craft.value, 6);
  assert.equal(compile(mats.marble).craft.value, 3);
});
