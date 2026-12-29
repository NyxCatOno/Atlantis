import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import makeFacade from '../src/facade.js';
import { illumination } from '../src/hearth.js';
import { exposure, limework } from '../src/limework.js';
import { loadMaterials } from '../src/materials.js';
import { streetside } from '../src/outskirts.js';
import { shopFinishes, shopWall, shopBoard } from '../src/shopLime.js';
import windowLight from '../src/windowLight.js';

function compile(material) {
  const library = material.isMeshLambertMaterial ? 'lambert' : 'standard';
  const shader = { ...THREE.ShaderLib[library], uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test('Waterfront and inner dwellings share the weather profile without extra samplers', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const mats = await loadMaterials({}, () => {});
  const inner = makeFacade(new THREE.Texture(), [], 2, 5, mats);
  const outer = streetside(mats);
  assert.doesNotMatch(limework + exposure + shopWall + shopBoard, /sampler|texture\w*\(/);
  for (const material of [inner, outer]) {
    const { vertexShader, fragmentShader } = compile(material);
    assert.ok(vertexShader.includes(exposure));
    assert.ok(fragmentShader.includes(limework));
    assert.match(fragmentShader, /vec4 history = limeHistory/);
    assert.match(fragmentShader, /textureSize\(\w+,0\).x>128/);
  }
});

test('Mirrored shops batch their own finishes and preserve exactly one night light pass', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const mats = await loadMaterials({}, () => {});
  const finish = shopFinishes(mats);
  const left = finish('plaster', -1);
  const right = finish('plaster', 1);
  const wood = finish(mats.wood);
  assert.equal(finish(mats.plaster, 1), right);
  assert.equal(finish('wood'), wood);
  assert.notEqual(left, right);
  assert.equal(left.map, mats.plaster.map);
  assert.equal(left.customProgramCacheKey(), right.customProgramCacheKey());
  assert.notEqual(left.customProgramCacheKey(), mats.plaster.customProgramCacheKey());
  illumination(new THREE.Scene(), { batches: [], mats }, {}, [], windowLight());
  for (const [material, side] of [[left, -1], [right, 1], [wood, undefined]]) {
    const { uniforms, fragmentShader } = compile(material);
    assert.equal(uniforms.shopSide?.value, side);
    assert.ok(fragmentShader.includes(side ? shopWall : shopBoard));
    assert.equal(fragmentShader.match(/outgoingLight \+= throughWindows/g).length, 1);
  }
  assert.ok(!compile(mats.plaster).fragmentShader.includes(shopWall));
  assert.ok(!compile(mats.wood).fragmentShader.includes(shopBoard));
});
