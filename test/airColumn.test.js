import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import airColumn from '../src/airColumn.js';

test('aerial haze uses the current depth and sky before display conversion', () => {
  const camera = new THREE.PerspectiveCamera();
  const frame = {
    viewDepth: { value: null },
    eyeToWorld: { value: camera.matrixWorld },
    inverseProjection: { value: camera.projectionMatrixInverse },
    nightLight: { value: 0 },
  };
  const sky = new THREE.WebGLRenderTarget(128, 32);
  const sun = new THREE.Vector3();
  const cloud = new THREE.Texture();
  const pass = airColumn(frame, cloud, sky, sun);
  const { fragmentShader, uniforms } = pass.material;
  const apply = fragmentShader.indexOf('gl_FragColor.rgb = airColumn(');
  assert.ok(apply > fragmentShader.indexOf('void main()'));
  assert.ok(apply < fragmentShader.indexOf('gl_FragColor.rgb = ACESFilmicToneMapping('));
  frame.viewDepth.value = new THREE.DepthTexture(512, 256);
  sky.setSize(384, 96);
  for (const [name, uniform] of Object.entries(frame)) assert.equal(uniforms[name], uniform);
  assert.equal(uniforms.radianceField.value, sky.texture);
  assert.equal(uniforms.atmosphere.value, cloud);
  assert.equal(uniforms.solarRay.value, sun);
  pass.dispose();
  sky.dispose();
});
