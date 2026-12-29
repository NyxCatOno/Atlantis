import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { seeded } from '../src/builder.js';
import { frontage } from '../src/thresholds.js';
import { pocket } from '../src/wayside.js';
import { landUse } from '../src/outerCity.js';
import Haze from '../src/haze.js';

test('遮陽棚不突出牆角，盆栽避開三級門階，晾布避開門楣', () => {
  const random = seeded(17);
  for (const bays of [3, 4, 5, 6]) {
    for (let i = 1; i < bays - 1; i += 1) {
      const openings = [{ x: (i + .5) / bays - .5, w: .53 / bays, h: .38, door: true }];
      for (let k = 0; k < bays; k += 1) {
        openings.push({ x: (k + .5) / bays - .5, y: .65, w: .37 / bays });
      }
      for (const span of [8, 12, 20, 32]) {
        const { center, rail, canopy, side, mount, upper, space } = frontage(openings, span, 9, random);
        assert.ok(Math.abs(center) + canopy * .5 <= span * .5 - .32);
        assert.ok(mount - .86 > 2.3);
        const edge = center + side * rail;
        assert.ok(Math.abs(edge + space * side - side * span / 2) < 1e-10);
        assert.ok(upper.every((bay) => Math.abs(bay.x * span - center) > .61 * canopy));
      }
    }
  }
});

test('路旁樹蔭和公井只落在商路側方，避開道路和過小的宅地', () => {
  const site = { angle: 3.13074, span: 23.7, x: 18.197, z: -1677.259 };
  const stop = pocket(site, landUse);
  assert.ok(stop.well && stop.bench);
  assert.deepEqual(stop, pocket(site, landUse));
  assert.equal(pocket({ ...site, span: 11 }, landUse), null);
  assert.equal(pocket(site, () => ({ street: 2 })), null);
  const { x, z, yaw } = stop;
  for (const [u, v] of [[.25, 3.04], [-.23, 4.52], [2.98, 2.64], [-3.46, 2.21]]) {
    const px = x + Math.cos(yaw) * u + Math.sin(yaw) * v;
    const pz = z - Math.sin(yaw) * u + Math.cos(yaw) * v;
    assert.ok(landUse(px, pz).street > 5);
  }
});

test('熄日照時仍計算火光反射和接觸陰影，日出後恢復日照深度圖', () => {
  const camera = new THREE.PerspectiveCamera(55, 1.7, .16, 14500);
  camera.position.set(2, 13.75, 4);
  camera.updateMatrixWorld();
  const sun = new THREE.DirectionalLight();
  const night = { value: 1 };
  const depths = new THREE.DepthTexture(930, 523);
  const source = { beautyRenderTarget: { depthTexture: depths } };
  const pass = new Haze(source, sun, new THREE.Vector3(.4, .85, .1), camera, false, night);
  const input = { texture: new THREE.Texture() };
  const draws = [];
  const renderer = { setRenderTarget() {}, render(mesh) { draws.push(mesh.material); } };
  pass.setSize(930, 523);
  assert.equal(pass.gi.width, 310);
  assert.equal(pass.gi.height, 175);
  pass.lightStrength = 0;
  pass.render(renderer, {}, input);
  const mix = pass.mix.material.uniforms;
  assert.deepEqual(draws, [
    pass.beams.material, pass.bounce.material, pass.indirect.material, pass.mix.material,
  ]);
  const indirect = pass.indirect.material.uniforms;
  assert.equal(indirect.image.value, input.texture);
  assert.equal(indirect.firstLight.value, pass.gi.texture);
  assert.notEqual(indirect.firstLight.value, mix.irradiance.value);
  assert.equal(mix.irradiance.value, pass.returnLight.texture);
  assert.equal(pass.returnLight.width, 310);
  assert.equal(pass.returnLight.height, 175);
  assert.equal(mix.sunlight.value, 0);
  assert.equal(mix.density.value, 0);
  assert.equal(mix.airMix.value, 1);
  assert.ok(mix.relief.value > 0);
  assert.equal(pass.bounce.material.uniforms.surfaceDepth.value, depths);
  assert.equal(pass.bounce.material.uniforms.image.value, input.texture);
  night.value = 0;
  pass.lightStrength = .77;
  sun.shadow.map = { texture: new THREE.Texture() };
  pass.render(renderer, {}, input);
  assert.equal(pass.beams.material.uniforms.sunDepth.value, sun.shadow.map.texture);
  assert.equal(pass.beams.material.uniforms.night.value, 0);
  assert.equal(mix.sunlight.value, .77);
  assert.ok(mix.density.value > 0);
  camera.position.y = 116;
  draws.length = 0;
  pass.render(renderer, {}, input);
  assert.equal(draws.length, 3);
  assert.equal(mix.irradiance.value, pass.gi.texture);
});
