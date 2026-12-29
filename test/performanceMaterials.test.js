import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import performanceMaterials from '../src/performanceMaterials.js';

function batch(scene, material, flags = { staticBatch: true }) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, 1);
  mesh.setColorAt(0, new THREE.Color(0xeac190));
  Object.assign(mesh.userData, flags);
  scene.add(mesh);
  return mesh;
}

test('同一石材共用輕量著色器和原圖，切回時恢復舊材質和自訂編譯', () => {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  const sky = new THREE.HemisphereLight();
  const direction = new THREE.Vector3(0, 1, 0);
  const night = { value: 0 };
  const surface = new THREE.MeshStandardMaterial({
    color: 0xffd59c, map: new THREE.Texture(), metalness: .81, vertexColors: true,
  });
  surface.userData.scan = [.51, 2.4, .76];
  const compile = () => {};
  surface.onBeforeCompile = compile;
  const a = batch(scene, surface);
  const b = batch(scene, surface);
  const dynamic = batch(scene, surface, { dynamic: true });
  const transparent = batch(scene, surface.clone());
  transparent.material.transparent = true;
  const update = performanceMaterials(scene, sun, sky, direction, night);
  update(true);
  const simple = a.material;
  assert.equal(simple.isShaderMaterial, true);
  assert.equal(simple.vertexColors, true);
  assert.equal(simple.uniforms.tint.value, surface.color);
  assert.equal(simple.uniforms.metal.value, surface.metalness);
  assert.deepEqual(simple.uniforms.scan.value.toArray(), surface.userData.scan);
  assert.equal(simple.uniforms.lightDir.value, direction);
  assert.equal(simple.uniforms.night, night);
  const version = surface.map.version;
  for (let i = 0; i < 4; i += 1) {
    update(false);
    assert.equal(a.material, surface);
    assert.equal(b.material, surface);
    assert.equal(a.material.onBeforeCompile, compile);
    sun.intensity = i;
    update(true);
    assert.equal(a.material, simple);
    assert.equal(b.material, simple);
    assert.equal(simple.uniforms.albedo.value, surface.map);
    assert.equal(surface.map.version, version);
    assert.equal(simple.uniforms.sunlight.value.r, i / Math.PI);
    assert.equal(dynamic.material, surface);
    assert.equal(transparent.material.isMeshStandardMaterial, true);
  }
});

test('外城住宅和內殿嵌花使用各自的紋理座標，其他外城植栽不替換', () => {
  const scene = new THREE.Scene();
  const house = new THREE.MeshLambertMaterial({ vertexColors: true });
  const dwelling = batch(scene, house, { suburb: true });
  dwelling.geometry.setAttribute('roofJoints', dwelling.geometry.getAttribute('position'));
  const foliage = batch(scene, new THREE.MeshLambertMaterial(), { suburb: true });
  const floor = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  floor.userData.scan = [.34, 1.87, .76];
  floor.userData.inlayPattern = new THREE.Texture();
  const mosaic = batch(scene, floor);
  const update = performanceMaterials(scene, new THREE.DirectionalLight(),
    new THREE.HemisphereLight(), new THREE.Vector3(0, 1, 0), { value: 0 });
  update(true);
  assert.equal(dwelling.material.defines.HOUSE, 1);
  assert.equal(mosaic.material.defines.INLAY, 1);
  assert.equal(mosaic.material.uniforms.albedo.value, floor.userData.inlayPattern);
  assert.equal(foliage.material.isMeshLambertMaterial, true);
  update(false);
  assert.equal(dwelling.material, house);
  assert.equal(mosaic.material, floor);
});
