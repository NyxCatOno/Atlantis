import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { N8AOPass } from 'n8ao';
import { frameHistory } from '../src/temporal.js';

function fixture() {
  const camera = new THREE.PerspectiveCamera(56, 1.6, .16, 14500);
  camera.position.set(2, 14, 4);
  const ao = {
    beautyRenderTarget: new THREE.WebGLRenderTarget(120, 80, {
      depthTexture: new THREE.DepthTexture(120, 80),
    }),
  };
  const history = frameHistory();
  const light = new THREE.Vector3(.3, .6, .4);
  const step = (moving = true, allowed = true) => {
    camera.updateProjectionMatrix();
    history.begin(camera, ao, light, moving, allowed);
    history.finish(camera);
    return history.uniforms.reuseFrame.value;
  };
  return { camera, ao, history, step, light };
}

test('移動歷史保留無抖動的前幀投影，交替深度附件，重設時只釋放備用圖', () => {
  const { history, ao, camera, step, light } = fixture();
  const { beautyRenderTarget: target } = ao;
  const first = target.depthTexture;
  history.begin(camera, ao, light, true, true);
  const projection = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  camera.projectionMatrix.elements[8] += .002;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  history.finish(camera);
  camera.position.x += .03;
  camera.rotateY(.012);
  camera.updateProjectionMatrix();
  history.begin(camera, ao, light, true, true);
  const { uniforms } = history;
  assert.equal(uniforms.reuseFrame.value, true);
  assert.equal(uniforms.priorSurface.value, first);
  assert.equal(uniforms.priorJitter.value.x, -.001);
  assert.ok(uniforms.previousClip.value.equals(projection.multiply(camera.matrixWorld)));
  history.finish(camera);
  const second = target.depthTexture;
  assert.notEqual(first, second);
  assert.equal(second.type, first.type);
  camera.position.x += .02;
  assert.ok(step());
  assert.equal(target.depthTexture, first);
  assert.equal(uniforms.priorSurface.value, second);
  const released = [];
  [first, second].forEach((map) => map.addEventListener('dispose', () => released.push(map)));
  history.reset();
  assert.deepEqual(released, [second]);
  assert.equal(uniforms.priorSurface.value, null);
  assert.equal(step(), false);
});

test('間接遮蔽只用累積圖 GB 還原法線，保留 alpha 權重並排除掠射角', () => {
  const { ao, step } = fixture();
  const material = new THREE.ShaderMaterial({
    fragmentShader: 'gl_FragColor = vec4(occ, 0.5 + 0.5 * normal);',
  });
  ao.effectShaderQuad = { material };
  ao.accumulationRenderTarget = new THREE.WebGLRenderTarget(60, 40);
  step();
  const version = material.version;
  step();
  assert.equal(material.version, version);
  assert.equal(material.uniforms.priorAO.value, ao.accumulationRenderTarget.texture);
  assert.match(material.fragmentShader, /aoHistory\.gb\*/);
  assert.doesNotMatch(material.fragmentShader, /aoHistory\.\w*a/);
  assert.match(material.fragmentShader, /min\(previousNormal\.z,expectedNormal\.z\)/);
});

test('跳轉、旋轉、改變人口與日照、靜止、下潛及快門均不混入錯誤歷史', () => {
  const { camera, step, light } = fixture();
  assert.equal(step(), false);
  assert.equal(step(false), false);
  camera.position.x += .1;
  assert.ok(step());
  camera.rotateY(.5);
  assert.equal(step(), false);
  camera.position.z -= 4;
  assert.equal(step(), false);
  camera.userData.population = 0;
  assert.equal(step(), false);
  camera.fov = 34;
  assert.equal(step(), false);
  light.negate();
  assert.equal(step(), false);
  assert.equal(step(true, false), false);
  assert.equal(step(), false);
  camera.rotateY(-.01);
  assert.ok(step());
});

test('空拍容許小幅平移，越過街面、切換鏡頭或大幅跳轉即丟棄歷史', () => {
  const { camera, history, step } = fixture();
  const { position } = camera;
  position.y = 340;
  assert.equal(step(false), false);
  position.x += 5;
  assert.ok(step());
  position.y = 1400;
  assert.equal(step(), false);
  position.x += 23;
  assert.equal(step(), false);
  assert.equal(history.uniforms.priorSurface.value, null);
  position.x += 15;
  assert.ok(step());
  camera.zoom = 2;
  assert.equal(step(), false);
  position.y = 15;
  assert.equal(step(), false);
  position.x += 1.4;
  assert.equal(step(), false);
  position.x += .35;
  assert.ok(step());
});

test('切換 AO 取樣檔位後，重建的材質各自保有一次重投影與正確的歷史來源', () => {
  const { camera, history, light } = fixture();
  const ao = new N8AOPass(new THREE.Scene(), camera, 128, 128);
  for (const count of [6, 12, 4, 6]) {
    ao.configuration.aoSamples = count;
    history.reset();
    history.begin(camera, ao, light, true, true);
    const { material } = ao.effectShaderQuad;
    assert.equal(material.fragmentShader.match(/uniform sampler2D priorAO;/g)?.length, 1);
    assert.equal(material.uniforms.priorAO.value, ao.accumulationRenderTarget.texture);
    assert.equal(material.uniforms.previousClip, history.uniforms.previousClip);
  }
  ao.dispose();
});

test('半解析度遮蔽保留天空亮度，重建合成材質後仍只修補一次', () => {
  const { camera, history, light } = fixture();
  const ao = new N8AOPass(new THREE.Scene(), camera, 128, 128);
  for (const halfRes of [true, false, true]) {
    ao.configuration.halfRes = halfRes;
    history.begin(camera, ao, light, false, false);
    const { material } = ao.effectCompositerQuad;
    if (halfRes) {
      assert.match(material.fragmentShader, /vec4 texel = vec4\(0\.0\);\s*if \(depth == 1\.0\) \{\s*texel = vec4\(1\.0\);/);
    }
    const { version } = material;
    history.begin(camera, ao, light, false, false);
    assert.equal(material.version, version);
  }
  ao.dispose();
});
