import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import caustics from '../src/caustics.js';
import { WaterPass } from '../src/waterLight.js';

test('水面折射每個波面只繪一次，入夜與離水後停算，例外時還原陰影和清屏設定', () => {
  const source = { value: new THREE.Vector3(.6,.8,0) };
  const night = { value: 0 };
  const { uniforms, update } = caustics(false, source, night);
  const background = new THREE.Color(0x919496);
  const canvas = {};
  let active = canvas;
  let count = 0;
  let fail = false;
  const color = background.clone();
  let opacity = .84;
  const renderer = {
    getClearColor: (c) => c.copy(color),
    getClearAlpha: () => opacity,
    setClearColor(c, alpha) { color.set(c); opacity = alpha; },
    getRenderTarget: () => active,
    setRenderTarget(target) { active = target; },
    shadowMap: { needsUpdate: true },
    render(sheet) {
      assert.equal(active.texture, uniforms.lightSheet.value);
      assert.equal(color.getHex(), 0);
      assert.equal(opacity, 0);
      assert.equal(this.shadowMap.needsUpdate, false);
      assert.equal(sheet.material.uniforms.lightSource, source);
      if (fail) throw Error('draw failure');
      count += 1;
    },
  };
  const restored = () => {
    assert.equal(active, canvas);
    assert.ok(color.equals(background));
    assert.equal(opacity,.84);
    assert.equal(renderer.shadowMap.needsUpdate,true);
  };
  update(renderer, 0, false);
  assert.equal(count, 0);
  update(renderer, 0, true);
  update(renderer, 0, true);
  assert.equal(count, 1);
  assert.equal(uniforms.lightPower.value, 1);
  restored();
  source.value.set(.8,.6,0);
  update(renderer, 0, true);
  assert.equal(count, 2);
  night.value = 1;
  update(renderer, 1, true);
  assert.equal(uniforms.lightPower.value, 0);
  assert.equal(count, 2);
  night.value = 0;
  fail = true;
  assert.throws(() => update(renderer, 1, true), /draw failure/);
  restored();
  fail = false;
  update(renderer, 1, true);
  assert.equal(count, 3);
  update(renderer, 2, false);
  assert.equal(uniforms.lightPower.value, 0);
});

test('水中光程和散射共用半解析度緩衝，直橫切換保留邊緣像素，夜間只合成', () => {
  for (const mobile of [true,false]) {
    const pass = new WaterPass('',mobile);
    const light = { value: 1 };
    pass.uniforms.lightPower = light;
    const dest = {};
    const calls = [];
    const renderer = { render() {}, setRenderTarget: (t) => calls.push(t) };
    pass.render(renderer,dest,{width: 389, height: 843,texture: {}});
    assert.deepEqual(calls, [pass.field,dest]);
    assert.equal(pass.scatter.material.uniforms.lightPower, light);
    assert.deepEqual([pass.field.width,pass.field.height],[195,422]);
    const texture = pass.field.texture;
    pass.render(renderer,dest,{width: 3840, height: 2160,texture: {}});
    assert.equal(pass.field.texture,texture);
    assert.deepEqual([pass.field.width,pass.field.height],[1920,1080]);
    calls.length = 0;
    light.value = 0;
    pass.render(renderer,dest,{width: 399, height: 813,texture: {}});
    assert.deepEqual(calls,[dest]);
    pass.dispose();
  }
});
