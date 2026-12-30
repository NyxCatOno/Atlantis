import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { grade } from '../src/atmosphere.js';
import inspection from '../src/focus.js';

test('TAA 快門與無歷史幀分流，仍以暗角和顆粒之前的色差識別水面', () => {
  assert.ok(grade.indexOf('float blueBias = rgb.b-rgb.r;') < grade.indexOf('vec2 fromCenter'));
  assert.match(grade, /shutter == 1\.[\s\S]+retention == 0\. && !reuseFrame[\s\S]+texture2D\(viewDepth/);
  assert.match(grade, /smoothstep\(\.022,\.08,blueBias\)[\s\S]+movingWater < \.01[\s\S]+movingAverage/);
});

test('測距使用每幀同一張深度圖與固定三點，景深遮擋仍逐像素檢查', () => {
  const source = { beautyRenderTarget: { depthTexture: new THREE.DepthTexture(640, 360) } };
  const pass = inspection(new THREE.PerspectiveCamera(), source);
  const { vertexShader, fragmentShader } = pass.material;
  assert.match(vertexShader, /flat varying vec3 vLens/);
  assert.match(vertexShader, /opticalPower\(vec2\(\.492,\.502\)\)[\s\S]+opticalPower\(vec2\(\.508,\.498\)\)/);
  assert.match(vertexShader, /opticalPower\(eyeFocus.xy\)[\s\S]+vLens = vec3\(focus,lens,tracking\)/);
  assert.match(fragmentShader, /float pixel = opticalPower\(vUv\)[\s\S]+i<25[\s\S]+float other = opticalPower\(uv\)/);
  assert.equal(pass.uniforms.iris.value.z, 15);
  pass.dispose();
});
