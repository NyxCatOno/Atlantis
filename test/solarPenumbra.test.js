import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import dayShadows, { solarRadius } from '../src/dayShadows.js';
import { solarFilter } from '../src/solarPenumbra.js';

test('日輪半徑依遮擋物到受影面的公尺距離換算，改裁切面仍有相同投影', () => {
  for (const resolution of [2048, 3072, 4096]) {
    const texel = 2 * solarRadius(14) / resolution;
    for (const depth of [1450, 5195]) {
      const profile = solarFilter(resolution, texel, depth, false);
      assert.equal(profile.contact, 1);
      assert.ok(profile.normalBias > 0 && profile.normalBias < texel * .36);
      assert.ok(profile.bias < 0 && -profile.bias * depth < texel * .14);
      for (const span of [.08, 2, 15, 40]) {
        const radius = span / depth * profile.radius * texel;
        assert.ok(Math.abs(radius - span * .00465) < 1e-8);
      }
    }
  }
});

test('由地面升高時連續轉回全幅濾波，低解析度和行動版維持偏移量', () => {
  let last = 1;
  for (let y = 10; y <= 350; y += .125) {
    const texel = 2 * solarRadius(y) / 3072;
    const { contact } = solarFilter(3072, texel, 5195, false);
    assert.ok(contact <= last && last - contact < .01);
    last = contact;
  }
  assert.equal(last, 0);
  for (const [size, mobile] of [[4096, true], [1024, false], [1536, false]]) {
    const pitch = 156 / size;
    const profile = solarFilter(size, pitch, 5195, mobile);
    assert.equal(profile.contact, 0);
    assert.equal(profile.normalBias, .006 + pitch * .48);
    assert.equal(profile.bias, -(.006 + pitch * .18) / 5195);
  }
});

test('固定四行深度樣本同時計算遮擋與接觸陰影，切換解析度與休眠不沿用上一幀的日輪尺度', () => {
  for (const mobile of [false, true]) {
    const renderer = { capabilities: { maxTextureSize: 4096 }, shadowMap: {} };
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    wall.receiveShadow = true;
    scene.add(sun, wall);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 16, 7);
    const direction = new THREE.Vector3(.48, .84, .36).normalize();
    sun.shadow.camera.far = 5200;
    sun.shadow.mapSize.setScalar(4096);
    const solar = dayShadows(renderer, scene, sun, mobile);
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    wall.material.onBeforeCompile(shader, renderer);
    const { fragmentShader: code } = shader;
    if (mobile) assert.doesNotMatch(code, /sunCoverage/);
    else {
      assert.match(code, /shadow = sunCoverage\(shadowMap/);
      assert.equal(code.match(/-solarRow\(depths/g).length, 4);
      assert.equal(code.match(/unpackRGBAToDepth\(texture2D\(depths,base/g).length, 4);
      assert.ok(code.indexOf('cross(dxSun,dySun)') < code.indexOf('if ( frustumTest )'));
    }
    const stamp = shader.uniforms.solarFilter.value;
    solar.advance(camera, direction);
    assert.equal(stamp.x, mobile ? 0 : 1);
    const radius = stamp.y;
    sun.shadow.mapSize.setScalar(1024);
    solar.advance(camera, direction);
    assert.equal(stamp.x, 0);
    assert.equal(stamp.y, radius / 4);
    solar.suspend();
    assert.equal(stamp.length(), 0);
    solar.advance(camera, direction);
    assert.equal(stamp.y, radius / 4);
  }
});
