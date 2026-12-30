import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import countryside, { courtStone } from '../src/countryside.js';
import landUse, { streetDistance } from '../src/landUse.js';
import { qualityBudget } from '../src/quality.js';

test('Paving color and relief share their gradients and respect the texture budget', (t) => {
  const ctx = {
    save() {}, restore() {}, translate() {}, transform() {}, fillRect() {},
    createLinearGradient() { return { addColorStop() {} }; },
  };
  const previous = globalThis.document;
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  const mats = Object.fromEntries(['flagstone', 'rock', 'hedge', 'grass'].map((name) => [
    name, { map: new THREE.Texture(), normalMap: new THREE.Texture() },
  ]));
  const streets = new THREE.Texture();
  const material = countryside({ mats }, () => .5, streets, new THREE.Texture());
  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.urbanMap.value, streets);
  assert.equal(shader.uniforms.wornRoad.value, mats.flagstone.map);
  assert.equal(shader.uniforms.roadRelief.value, mats.flagstone.normalMap);
  assert.ok(shader.fragmentShader.includes(courtStone));
  assert.ok(shader.fragmentShader.includes(streetDistance));
  assert.match(shader.fragmentShader, /streetDistance\(p,r\)/);
  assert.match(shader.fragmentShader, /textureLod\(urbanMap,/);
  assert.ok(shader.fragmentShader.includes(`textureSize(wornRoad,0).x > ${qualityBudget(0).edge}`));
  assert.ok(shader.fragmentShader.includes('texture2D(wornRoad,cheap)'));
  assert.ok(shader.fragmentShader.includes('texture2D(roadRelief,cheap)'));
  assert.ok(courtStone.includes('textureGrad(wornRoad,uv,du,dv)'));
  assert.ok(courtStone.includes('transpose(turn)*(textureGrad(roadRelief,uv,du,dv)'));
  assert.doesNotMatch(courtStone, /sampler|texture2D/);
});

test('Painted road axes agree with the house setbacks on both sides of the port', () => {
  const axes = Array.from(streetDistance.matchAll(/vec2\(([-.\d]+),([-.\d]+)\)/g),
    ([, x, z]) => [Number(x), Number(z)]);
  assert.equal(axes.length, 9);
  for (const [sin, cos] of axes) {
    for (const r of [1980, 2570, 3720, 5730]) {
      // Move across the right of way until the curved centreline is found.
      // These four radii all clear the market roads crossing the main routes.
      let x = r * sin;
      let z = r * cos;
      for (let i = 0; i < 12; i += 1) {
        const bend = 111 * Math.sin(r * .0027 + x * .0012) + 22 * Math.sin(r * .0064 + z * .0021);
        const along = Math.sqrt(r ** 2 - bend ** 2);
        x = sin * along - cos * bend;
        z = cos * along + sin * bend;
      }
      assert.ok(landUse(x, z).street < .001);
      assert.ok(landUse(x + 8 * cos, z - 8 * sin).street > 5);
    }
  }
});

test('Adjacent triangles give the same paving weights along all three shared edges', () => {
  // Compare by global anchor, even when neighbours list the points in reverse.
  function weights(x, y, u, v, upper) {
    const i = upper ? 1 - u : u;
    const j = upper ? 1 - v : v;
    const points = [[upper, upper], [1 - upper, upper], [upper, 1 - upper]];
    const raw = [1 - i - j, i, j].map((weight) => Math.max(0, weight) ** 4);
    const total = raw.reduce((sum, weight) => sum + weight);
    assert.ok(total > 0);
    return new Map(points.map(([a, b], k) => [`${x + a}/${y + b}`, raw[k] / total])
      .filter(([, weight]) => weight > 1e-10));
  }
  for (let k = 0; k <= 64; k += 1) {
    const u = k / 64;
    assert.deepEqual(weights(-3, 2, u, 1 - u, 1), weights(-3, 2, u, 1 - u, 0));
    assert.deepEqual(weights(-3, 2, u, 0, 0), weights(-3, 1, u, 1, 1));
    assert.deepEqual(weights(-3, 2, 0, u, 0), weights(-4, 2, 1, u, 1));
  }
});
