import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { loadMaterials } from '../src/materials.js';
import { poseidon } from '../src/poseidon.js';
import { galleryLight } from '../src/radiance.js';
import { votiveLamps } from '../src/votiveLights.js';

test('Reflections of the second pendant pair stay aligned with the flames and their visibility channels', () => {
  const lamps = votiveLamps().filter(({ row }) => row === 'hall');
  for (const [side, channel] of [[-1, 'y'], [1, 'w']]) {
    const lamp = lamps.filter(({ x }) => Math.sign(x) === side)[1];
    const center = [lamp.x, (lamp.y + .39 * lamp.size).toFixed(4), lamp.z];
    assert.ok(galleryLight.includes(`vec3(${center.join(',')})-vStone`));
    assert.ok(galleryLight.includes(`pendantReach.${channel}`));
  }
  assert.doesNotMatch(galleryLight, /sampler|texture\w*\(/);
});

test('The scanned god and drapery have separate finishes and share the gallery light shader', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const mats = await loadMaterials({}, () => {});
  const scan = new THREE.BufferGeometry();
  const pieces = new Map();
  const stock = mats.gold.toJSON();
  poseidon({
    mats,
    add: (material, geometry) => pieces.set(geometry, material),
    group: (...args) => args.at(-1)(),
    sphere() {},
    detailBox() {},
  }, scan);
  const body = pieces.get(scan);
  const skirt = [...pieces.values()].find((m) => m.side === THREE.DoubleSide && m !== mats.teal);
  assert.ok(body.vertexColors && !skirt.vertexColors);
  assert.ok(body.roughness < skirt.roughness && body.metalness > skirt.metalness);
  for (const m of [body, skirt, mats.gold, mats.bronze]) {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    m.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes(galleryLight));
  }
  assert.deepEqual(mats.gold.toJSON(), stock);
});
