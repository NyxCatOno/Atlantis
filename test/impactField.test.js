import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import impactField from '../src/impactField.js';
import { spray, updateSpray } from '../src/surf.js';

function setup() {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(154.62, 1.39, 6387.6);
  camera.userData.quality = { percent: 50 };
  const uniforms = { time: { value: .28 } };
  const banks = spray(uniforms);
  const renderField = impactField(banks, uniforms);
  const original = { name: 'main' };
  let target = original;
  const color = new THREE.Color(0x325a69);
  let opacity = .86;
  const passes = [];
  const renderer = {
    autoClear: true,
    autoClearColor: true,
    shadowMap: { needsUpdate: true },
    getRenderTarget: () => target,
    setRenderTarget(value) { target = value; },
    getClearColor: (out) => out.copy(color),
    getClearAlpha: () => opacity,
    setClearColor(value, alpha) { color.set(value); opacity = alpha; },
    render(points, eye) {
      assert.equal(eye, camera);
      assert.equal(target.texture, uniforms.dropField.value);
      assert.equal(color.getHex(), 0);
      assert.equal(opacity, 0);
      assert.equal(this.shadowMap.needsUpdate, false);
      passes.push({ points, size: target.width });
    },
  };
  function draw() {
    updateSpray(banks, camera, true);
    renderField(renderer, camera);
  }
  function restored() {
    assert.equal(target, original);
    assert.equal(color.getHex(), 0x325a69);
    assert.equal(opacity, .86);
    assert.equal(renderer.shadowMap.needsUpdate, true);
  }
  return { camera, uniforms, banks, passes, renderer, draw, restored };
}

test('Each bank accumulates one contact per visible spray launch, including stills', () => {
  const { camera, uniforms, banks, passes, draw, restored } = setup();
  draw();
  draw();
  assert.equal(passes.length, 1);
  assert.deepEqual(uniforms.field.value.toArray(), [154.625, 6387.625, .125, 512]);
  camera.position.x *= -1;
  draw();
  assert.equal(passes.length, 2);
  for (const [i, { points }] of passes.entries()) {
    const { geometry } = banks.children[1 - i].children[1];
    const { attributes: source } = geometry;
    assert.equal(points.geometry.drawRange.count, geometry.instanceCount);
    assert.equal(source.origin.getY(geometry.instanceCount - 1), 1);
    assert.equal(points.isPoints, true);
    assert.equal(points.material.uniforms.time, uniforms.time);
    assert.equal(points.geometry.attributes.position.count, source.origin.count);
    for (const name of ['origin', 'launch']) {
      assert.equal(points.geometry.attributes[name].array, source[name].array);
    }
  }
  uniforms.time.value += .02;
  draw();
  assert.equal(passes.length, 3);
  restored();
});

test('Drop fields scale with quality and release their buffer in economy mode', () => {
  const { camera, uniforms, passes, draw, restored } = setup();
  for (const percent of [50, 75, 100, 25, 100]) {
    camera.userData.quality.percent = percent;
    draw();
    assert.equal(uniforms.fieldActive.value, percent >= 50);
    if (percent < 50) assert.equal(uniforms.dropField.value.image.width, 1);
  }
  for (const y of [12, 500, .3, -3]) {
    camera.position.y = y;
    draw();
    assert.equal(uniforms.fieldActive.value, false);
  }
  camera.position.set(45, .9, 6388);
  draw();
  assert.equal(uniforms.fieldActive.value, false);
  assert.deepEqual(passes.map(({ size }) => size), [512, 768, 1024, 1024]);
  restored();
});

test('A failed contact draw restores color, target and pending shadows, then retries', () => {
  const { renderer, uniforms, draw, restored, passes } = setup();
  const { render } = renderer;
  renderer.render = () => { throw new Error('draw failed'); };
  assert.throws(draw, /draw failed/);
  restored();
  assert.equal(uniforms.fieldActive.value, false);
  renderer.render = render;
  draw();
  assert.equal(passes.length, 1);
  assert.equal(uniforms.fieldActive.value, true);
  restored();
});
