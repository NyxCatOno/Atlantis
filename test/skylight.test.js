import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import skylight, { lightFacade, shareSky } from '../src/skylight.js';
import { streetside } from '../src/outskirts.js';

function fixture(onDraw, mobile = false) {
  const scene = new THREE.Scene();
  const roof = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshLambertMaterial({ color: 0xda7641 }), 1);
  roof.castShadow = true;
  roof.userData.suburb = true;
  roof.geometry.setAttribute('roofJoints', new THREE.BufferAttribute(new Float32Array(72), 3));
  const tree = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 1);
  tree.castShadow = true;
  tree.userData.suburb = true;
  const walker = new THREE.Group();
  walker.userData.dynamic = true;
  const hidden = new THREE.Group();
  hidden.visible = false;
  scene.add(roof, tree, walker, hidden);
  const saved = new THREE.MeshBasicMaterial();
  const sky = new THREE.Color(0x98bbca);
  scene.background = sky;
  scene.overrideMaterial = saved;
  const clear = new THREE.Color(0x332411);
  let target = null;
  let alpha = .6;
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next) => { target = next; },
    getClearColor: (out) => out.copy(clear),
    getClearAlpha: () => alpha,
    setClearColor: (value, opacity) => { clear.set(value); alpha = opacity; },
    shadowMap: { needsUpdate: true },
    render(world, lens) {
      assert.equal(world.background, null);
      assert.equal(this.shadowMap.needsUpdate, false);
      assert.deepEqual(world.children.map((item) => item.visible), [true, false, false, false]);
      const pass = world.overrideMaterial;
      pass.onBeforeRender(this, world, lens, roof.geometry, roof);
      assert.deepEqual(pass.uniforms.pigment.value, roof.material.color);
      onDraw(target, lens);
    },
  };
  const restored = () => {
    assert.deepEqual(scene.children.map((item) => item.visible), [true, true, true, false]);
    assert.equal(scene.background, sky);
    assert.equal(scene.overrideMaterial, saved);
    assert.equal(renderer.shadowMap.needsUpdate, true);
    assert.equal(target, null);
    assert.equal(clear.getHex(), 0x332411);
    assert.equal(alpha, .6);
  };
  return { ...skylight(renderer, scene, mobile), restored };
}

test('The roof pass retains coastal dwellings, updates on a grid and preserves the next sun pass', () => {
  const poses = [];
  const { refresh, restored, uniforms } = fixture((target, camera) => {
    assert.equal(target.texture.format, THREE.RGBAFormat);
    assert.equal(target.width, 1536);
    assert.equal(target.texture, uniforms.roofAtlas.value);
    assert.equal(camera.up.z, -1);
    poses.push(camera.position.toArray());
  });
  const eye = new THREE.Vector3(238, 191, 6277);
  refresh(eye);
  assert.equal(poses.length, 0);
  eye.y = 15;
  refresh(eye);
  restored();
  refresh(eye);
  eye.x += 5;
  refresh(eye);
  assert.deepEqual(poses, [[192, 128, 6240], [288, 128, 6240]]);
  assert.deepEqual(uniforms.roofGrid.value.toArray(), [288, 6240, 1 / 384]);
  uniforms.roofGrid.value.z = 0;
  refresh(eye);
  assert.equal(poses.length, 3);
  restored();
});

test('A failed roof capture is retried, and touch devices retain their one-channel target', () => {
  let calls = 0;
  const { refresh, restored, uniforms } = fixture((target) => {
    assert.equal(target.width, 1024);
    assert.equal(target.texture.format, THREE.RedFormat);
    calls += 1;
    if (calls === 1) throw new Error('Lost frame');
  }, true);
  const eye = new THREE.Vector3(0, 2, 3);
  assert.throws(() => refresh(eye), /Lost frame/);
  restored();
  assert.equal(uniforms.roofGrid.value.z, 0);
  refresh(eye);
  assert.equal(calls, 2);
  assert.equal(uniforms.roofColor.value, false);
  restored();
});

test('Outer wards share one roof atlas with the inner façades but use their own height field', () => {
  const { uniforms } = fixture(() => {});
  const plaster = new THREE.MeshStandardMaterial();
  const plan = new THREE.DataTexture();
  shareSky(plaster, uniforms);
  const city = { ...THREE.ShaderLib.standard, uniforms: {} };
  lightFacade(city, plaster);
  const ward = { ...THREE.ShaderLib.lambert, uniforms: {} };
  streetside({ plaster }, plan).onBeforeCompile(ward);
  for (const { uniforms: maps, fragmentShader } of [city, ward]) {
    assert.equal(maps.roofAtlas, uniforms.roofAtlas);
    assert.equal(maps.roofGrid, uniforms.roofGrid);
    assert.equal(maps.roofColor, uniforms.roofColor);
    assert.match(fragmentShader, /streetSky\(wallPoint,wallSide\)/);
  }
  assert.equal(ward.uniforms.districtPlan.value, plan);
  assert.equal(city.uniforms.districtPlan, undefined);
  assert.doesNotMatch(city.fragmentShader, /vHouse|districtPlan/);
});
