import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import hippodromeSand, { trackGrain } from '../src/hippodromeSand.js';

test('蹄印在兩匹馬的足跡範圍內凹陷並揚起沙緣，貼圖可跨圈重現', () => {
  const grain = trackGrain();
  const { data, width, height } = grain.image;
  assert.equal(width, height);
  assert.ok(width <= 512);
  assert.equal(grain.wrapS, THREE.RepeatWrapping);
  assert.equal(grain.wrapT, THREE.RepeatWrapping);
  assert.ok(grain.generateMipmaps);
  assert.ok(Buffer.from(data).equals(trackGrain().image.data));
  const hollows = [0, 0];
  const rims = [0, 0];
  for (let row = 0; row < height; row += 1) {
    const distance = 4.4 * (row / height - .5);
    const side = Number(distance > 0);
    for (let col = 0; col < width; col += 1) {
      const mark = data[4 * (row * width + col) + 2];
      if (mark === 128) continue;
      assert.ok(Math.abs(distance) < .86 && Math.abs(distance) > .11);
      if (mark < 85) hollows[side] += 1;
      if (mark > 154) rims[side] += 1;
    }
  }
  assert.ok(hollows.every((n) => n > 1e3));
  assert.ok(rims.every((n) => n > 1e3));
});

test('競技場沿用砂地紋理單元與日夜光照，重編譯時維持同一張地表', () => {
  const sand = new THREE.MeshStandardMaterial();
  const clock = { value: .3 };
  sand.onBeforeCompile = (shader) => {
    shader.uniforms.finish = { value: new THREE.Vector4(1 / 11, 3.5, .9, .84) };
    shader.uniforms.substrate = { value: new THREE.Vector3(0, 0, 1) };
    shader.uniforms.nightLight = clock;
    shader.uniforms.displacement = { value: null };
  };
  const { fragmentShader } = THREE.ShaderLib.standard;
  const samplers = (s) => s.match(/uniform\s+sampler[^;]+;/g);
  hippodromeSand(sand);
  const compile = () => {
    const shader = { uniforms: {}, fragmentShader };
    sand.onBeforeCompile(shader);
    assert.equal(shader.uniforms.nightLight, clock);
    assert.equal(shader.uniforms.substrate.value.z, 0);
    assert.ok(shader.uniforms.displacement.value.isDataTexture);
    assert.deepEqual(samplers(shader.fragmentShader), samplers(fragmentShader));
    assert.match(shader.fragmentShader, /textureGrad\(displacement,/);
    assert.match(shader.fragmentShader, /groundNormal = addRelief/);
    return shader.uniforms.displacement.value;
  };
  assert.equal(compile(), compile());
});
