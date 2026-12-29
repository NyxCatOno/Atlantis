import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import breakerVolume, { patch } from '../src/breakerVolume.js';

const direction = new THREE.Vector3(0, 0, 1);

test('The local grid follows exposed walls and lighthouse heads on both banks', () => {
  for (const sign of [1, -1]) {
    const wall = new THREE.Vector3(sign * 154.97, .79, 6386.76);
    const head = new THREE.Vector3(sign * 148, 1, 6467);
    for (const eye of [wall, head]) {
      const region = patch(eye, direction, 50);
      const fine = patch(eye, direction, 100);
      assert.equal(region.widthCells, 48);
      assert.equal(fine.widthCells, 64);
      assert.equal(region.widthCells * region.spacing, fine.widthCells * fine.spacing);
      assert.ok(Number.isInteger(region.x) && Number.isInteger(region.z));
      for (const q of [0, 25]) assert.equal(patch(eye, direction, q), null);
    }
    for (const [x, y, z] of [[154, 10, 6387], [154, .21, 6387], [78, 1, 6395],
      [142, 1, 6387], [148, 1, 6456], [173, 1, 6387], [154, 1, 4100]]) {
      assert.equal(patch(new THREE.Vector3(sign * x, y, z), direction, 50), null);
    }
  }
});

function setup() {
  const scene = new THREE.Scene();
  const time = { value: .5 };
  const advance = breakerVolume(scene, { time });
  const mesh = scene.getObjectByName('Breaking water');
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(154.97, .79, 6386.76);
  camera.userData.quality = { percent: 50 };
  const original = {};
  let target = original;
  const passes = [];
  const renderer = {
    autoClear: true, shadowMap: { needsUpdate: true },
    extensions: { has: () => true },
    getRenderTarget: () => target,
    setRenderTarget(value) { target = value; },
    render(quad) {
      const { uniforms } = quad.material;
      assert.equal(renderer.shadowMap.needsUpdate, false);
      assert.equal(renderer.autoClear, false);
      passes.push({ target, time: uniforms.time.value, scroll: uniforms.scrollOnly.value });
    },
  };
  const restored = () => {
    assert.equal(renderer.getRenderTarget(), original);
    assert.equal(renderer.shadowMap.needsUpdate, true);
    assert.equal(renderer.autoClear, true);
  };
  return { mesh, camera, renderer, passes, time, restored, draw: () => advance(renderer, camera, true) };
}

test('A paused camera retains its grid while a change of lens height can refresh only the wave datum', () => {
  const { mesh, camera, passes, time, restored, draw } = setup();
  const { fluid, bed, net } = mesh.material.uniforms;
  draw();
  restored();
  const steps = () => passes.filter((pass) => pass.target.texture === fluid.value);
  assert.equal(steps().length, 6);
  assert.equal(passes.at(-1).target.texture, net.value);
  assert.equal(mesh.visible, true);
  assert.ok(mesh.geometry.instanceCount > 0 && mesh.geometry.instanceCount < 48 * 48 * 24);
  passes.length = 0;
  draw();
  assert.equal(passes.length, 0);
  camera.position.y = .45;
  draw();
  assert.equal(passes.length, 1);
  assert.equal(passes[0].target.texture, bed.value);
  camera.position.z += .22;
  draw();
  assert.equal(steps().length, 1);
  assert.equal(steps()[0].scroll, true);
  passes.length = 0;
  time.value += .05;
  draw();
  assert.equal(steps().length, 2);
  assert.equal(steps()[1].scroll, false);
  camera.userData.quality.percent = 100;
  draw();
  assert.equal(fluid.value.renderTarget.width, 512);
  assert.equal(fluid.value.renderTarget.height, 256);
  assert.ok(mesh.geometry.instanceCount < 64 * 64 * 32);
  camera.userData.quality.percent = 25;
  draw();
  assert.equal(mesh.visible, false);
  for (const texture of [net, fluid, bed]) assert.equal(texture.value.renderTarget.width, 1);
  restored();
});

test('An unavailable half-float target or an interrupted draw cannot corrupt the main view', () => {
  const { draw, renderer, mesh, restored } = setup();
  renderer.extensions.has = () => false;
  draw();
  assert.equal(mesh.visible, false);
  renderer.extensions.has = () => true;
  renderer.render = () => { throw new Error('Interrupted'); };
  assert.throws(draw, /Interrupted/);
  assert.equal(mesh.visible, false);
  restored();
});
