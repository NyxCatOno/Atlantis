import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import staticDraws from '../src/staticDraws.js';

function setup(suburb = false) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, .1, 500);
  const material = new THREE.MeshStandardMaterial();
  material.userData.batchStone = material.id;
  const body = new THREE.BoxGeometry();
  scene.userData.withSilhouettes = (pass) => pass();
  const sources = Array.from({ length: 5 }, (_, i) => {
    const geo = suburb ? body : new THREE.CylinderGeometry(.45, .56, 1, 8 + i);
    const obj = new THREE.InstancedMesh(geo, material, 2);
    obj.name = suburb ? '外城里坊' : 'silver';
    obj.userData.suburb = suburb;
    obj.userData.staticBatch = !suburb;
    obj.matrixAutoUpdate = false;
    obj.layers.enable(6);
    for (let j = 0; j < 2; j += 1) {
      obj.setMatrixAt(j, new THREE.Matrix4().makeTranslation(i, j, -120));
      obj.setColorAt(j, new THREE.Color(.21 * i, .13 * j, .48));
    }
    scene.add(obj);
    return obj;
  });
  return { scene, camera, sources, material };
}

function compare(mesh, target, source, index) {
  const a = new THREE.Matrix4();
  const b = new THREE.Matrix4();
  const tint = new THREE.Color();
  const expected = new THREE.Color();
  mesh.getMatrixAt(target, a);
  source.getMatrixAt(index, b);
  mesh.getColorAt(target, tint);
  source.getColorAt(index, expected);
  assert.deepEqual(a, b);
  assert.deepEqual(tint, expected);
}

test('不同幾何的柱身保留矩陣與原色，水鏡重繪與例外均還原來源', () => {
  const { scene, camera, sources } = setup();
  const draw = staticDraws(scene, true);
  const mesh = scene.children.find((o) => o.isBatchedMesh);
  const original = scene.userData.withSilhouettes;
  sources[1].visible = false;
  sources[2].count = 1;
  draw(camera, () => {
    assert.ok(mesh.visible && mesh.layers.isEnabled(6));
    assert.equal(mesh.getVisibleAt(2), false);
    assert.equal(mesh.getVisibleAt(5), false);
    assert.equal(mesh.getVisibleAt(9), true);
    compare(mesh, 9, sources[4], 1);
    scene.userData.withSilhouettes(() => {
      assert.ok(sources[2].visible && !mesh.visible);
      assert.ok(!sources[1].visible);
    }, 'sea');
    assert.ok(!sources[2].visible && mesh.visible);
  });
  assert.ok(!mesh.visible && sources[0].visible && !sources[1].visible);
  sources[2].count = 2;
  sources[3].geometry = new THREE.BoxGeometry();
  assert.throws(() => draw(camera, () => {
    assert.equal(mesh.getVisibleAt(5), true);
    assert.equal(mesh.getVisibleAt(6), false);
    assert.ok(sources[3].visible);
    throw new Error('stop');
  }), /stop/);
  assert.equal(scene.userData.withSilhouettes, original);
  assert.ok(!mesh.visible && sources[0].visible && !sources[1].visible);
});

test('外城共用幾何只繪製可見實例，恢復被遮擋的宅地不讀取舊緩衝', () => {
  const { scene, camera, sources } = setup(true);
  const draw = staticDraws(scene, false);
  const mesh = scene.children.at(-1);
  const verify = () => {
    const expected = sources.flatMap((source) => (source.visible ? Array(source.count).fill(source) : []));
    draw(camera, () => {
      assert.equal(mesh.count, expected.length);
      expected.forEach((source, i) => compare(mesh, i, source, i - expected.indexOf(source)));
    });
  };
  verify();
  sources[1].visible = false;
  sources[2].count = 1;
  verify();
  sources[1].visible = true;
  sources[2].count = 2;
  verify();
});

test('缺少多繪延伸或深度通道不相容時保留原物件', () => {
  const { scene, sources, material } = setup();
  staticDraws(scene, false);
  assert.equal(scene.children.length, sources.length);
  material.polygonOffset = true;
  staticDraws(scene, true);
  assert.equal(scene.children.length, sources.length);
});

test('近距離金屬和 4K 沿用原材質，移動到遠處才恢復跨幾何合批', () => {
  const { scene, camera, sources } = setup();
  const submit = staticDraws(scene, true);
  const batch = scene.children.find((o) => o.isBatchedMesh);
  const check = (merged) => submit(camera, () => {
    assert.equal(batch.visible, merged);
    for (const item of sources) assert.equal(item.visible, !merged);
  });
  camera.position.z = -100;
  camera.updateMatrixWorld();
  check(false);
  camera.position.z = 0;
  camera.updateMatrixWorld();
  check(true);
  camera.userData.rasterWidth = 3840;
  check(false);
  camera.userData.rasterWidth = 1920;
  check(true);
});
