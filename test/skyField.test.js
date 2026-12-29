import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import celestial from '../src/celestial.js';
import { skyTime } from '../src/day.js';
import Haze from '../src/haze.js';

test('the sea and haze follow the same live hemisphere as the camera, including at twilight', () => {
  const scene = new THREE.Scene();
  const sky = celestial(scene, new THREE.Texture());
  const main = scene.getObjectByName('Οὐρανός').material;
  const target = {};
  const sizes = [];
  const renderer = {
    current: target, shadowMap: { needsUpdate: true },
    getRenderTarget() { return this.current; },
    setRenderTarget(next) { this.current = next; },
    render({ material }) {
      assert.equal(this.shadowMap.needsUpdate, false);
      assert.equal(this.current.texture, sky.field.texture);
      assert.equal(material.fragmentShader, main.fragmentShader);
      assert.equal(material.uniforms, main.uniforms);
      assert.equal(material.defines.HEMISPHERE, 1);
      sizes.push([this.current.width, this.current.height]);
    },
  };
  const { field } = sky;
  assert.equal(field.texture.wrapS, THREE.RepeatWrapping);
  assert.equal(field.texture.wrapT, THREE.ClampToEdgeWrapping);
  sky.update(0, skyTime(12));
  field.draw(renderer, 0);
  field.draw(renderer, 0);
  field.draw(renderer, 50);
  field.draw(renderer, 100);
  sky.update(0, skyTime(18.34));
  field.draw(renderer, 100);
  assert.deepEqual(sizes, [[128, 32], [384, 96], [384, 96]]);
  assert.equal(renderer.current, target);
  assert.equal(renderer.shadowMap.needsUpdate, true);
  assert.ok(main.uniforms.darkness.value > 0);
  const sun = new THREE.DirectionalLight();
  const haze = new Haze({}, sun, main.uniforms.sunRay.value, new THREE.PerspectiveCamera(),
    false, main.uniforms.darkness, field);
  const beams = haze.beams.material.uniforms;
  const bounce = haze.bounce.material.uniforms;
  assert.equal(beams.skyLightField.value, field.texture);
  assert.equal(haze.mix.material.uniforms.skyLightField.value, field.texture);
  assert.equal(beams.sunDepth, bounce.sunDepth);
  assert.equal(beams.sunlight, bounce.sunlight);
  assert.equal(bounce.sunSpace.value, sun.shadow.matrix);
  sky.update(.5, skyTime(18.34));
  const draw = renderer.render;
  renderer.render = () => { throw Error('Interrupted'); };
  assert.throws(() => field.draw(renderer, 100), /Interrupted/);
  assert.equal(renderer.current, target);
  assert.equal(renderer.shadowMap.needsUpdate, true);
  renderer.render = draw;
  field.draw(renderer, 100);
  assert.equal(sizes.length, 4);
});
