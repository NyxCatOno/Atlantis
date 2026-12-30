import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { skyTime, solarBeam } from '../src/day.js';
import celestial from '../src/celestial.js';
import airColumn from '../src/airColumn.js';

test('Solar transmission changes continuously and is symmetric around noon', () => {
  const tint = new THREE.Color();
  const dusk = new THREE.Color();
  let previous = new THREE.Color(0, 0, 0);
  for (let tick = 0; tick <= 720; tick += 1) {
    const hour = tick / 60;
    const energy = solarBeam(skyTime(hour).sun.y, tint);
    const reverse = solarBeam(skyTime(24 - hour).sun.y, dusk);
    assert.ok(energy >= 0 && energy <= 1 && Math.abs(energy - reverse) < 1e-10);
    assert.ok(tint.r >= tint.g && tint.g >= tint.b && tint.b > 0);
    const radiance = tint.clone().multiplyScalar(energy);
    for (const channel of ['r', 'g', 'b']) {
      const change = radiance[channel] - previous[channel];
      assert.ok(change > -1e-8 && change < .05);
    }
    if (hour < 5.83) assert.equal(energy, 0);
    previous = radiance;
  }
  assert.ok(Math.abs(previous.r - 1) < 1e-9);
  assert.ok(previous.b > .8);
});

test('The sky disc and the pre-ACES glare use the live beam, including at grazing angles', () => {
  const scene = new THREE.Scene();
  const clouds = new THREE.Texture();
  const sky = celestial(scene, clouds);
  const { uniforms } = scene.children[0].material;
  const cycle = skyTime(12);
  const tint = new THREE.Color();
  const depth = new THREE.DepthTexture(640, 360);
  const frame = { viewDepth: { value: depth } };
  const post = airColumn(frame, clouds, sky.field, cycle.sun, tint);
  for (const hour of [6.03, 9, 12, 16.9, 17.97, 22, 0]) {
    skyTime(hour, cycle);
    solarBeam(cycle.sun.y, tint);
    sky.update(hour, cycle);
    assert.deepEqual(uniforms.solarTint.value, tint);
    assert.equal(post.uniforms.beamTint.value, tint);
    assert.equal(post.uniforms.solarRay.value, cycle.sun);
  }
  assert.equal(post.uniforms.viewDepth, frame.viewDepth);
  const { fragmentShader } = post.material;
  assert.match(fragmentShader, /step\(1\.,textureLod\(viewDepth,center\+radius\*offset/);
  assert.ok(fragmentShader.indexOf('+ sunVeil(vUv)') < fragmentShader.indexOf('gl_FragColor.rgb = ACESFilmicToneMapping('));
  post.dispose();
  clouds.dispose();
  depth.dispose();
});
