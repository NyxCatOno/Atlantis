import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import createHiZ, { occluded } from '../src/occlusionHiZ.js';
import secondaryView from '../src/secondaryView.js';

function viewpoint() {
  const camera = new THREE.PerspectiveCamera(60, 2, .16, 14500);
  camera.position.y = 14;
  camera.updateMatrixWorld();
  return camera;
}

test('遮擋測試採最前方頂點、最遠深度及兩格護邊，近景、投影區和螢幕邊緣永遠保留', () => {
  const camera = viewpoint();
  const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const depth = new Uint8Array(64 * 32).fill(5);
  const check = (x, z, reach) => {
    const box = new THREE.Box3(
      new THREE.Vector3(x - 1, 13, z - 1), new THREE.Vector3(x + 1, 15, z + 1),
    );
    return occluded(box, camera.position, matrix, depth, reach);
  };
  assert.equal(check(0, -150), true);
  assert.equal(check(0, -45), false);
  assert.equal(check(0, -62), true);
  assert.equal(check(0, -62, 116), false);
  assert.equal(check(112, -100), false);
  assert.equal(check(0, 155), false);
  depth[16 * 64 + 34] = 255;
  assert.equal(check(0, -150), false);
  depth[16 * 64 + 34] = 37;
  assert.equal(check(0, -152), false);
  assert.equal(check(0, -155), true);
});

function setup() {
  const camera = viewpoint();
  const scene = new THREE.Scene();
  const surface = new THREE.MeshStandardMaterial();
  surface.userData.zPrepass = true;
  function buildings(points) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), surface, points.length);
    mesh.castShadow = true;
    mesh.userData.staticBatch = true;
    points.forEach((z, i) => {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 14, z));
      mesh.setColorAt(i, new THREE.Color(i / 4, 1, 1));
    });
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  }
  const district = buildings([-88, -195, -14, -256]);
  const tower = buildings([-292]);
  const actor = buildings([-186]);
  actor.userData.dynamic = true;
  secondaryView(scene);
  const reads = [];
  const target = { depthTexture: {}, width: 1562, height: 878 };
  const gl = {
    PIXEL_PACK_BUFFER: 1, RGBA: 2, UNSIGNED_BYTE: 3, TIMEOUT_EXPIRED: 4, WAIT_FAILED: 5,
    createBuffer: () => ({}),
    bindBuffer(kind, buffer) { assert.equal(kind, 1); this.bound = buffer; },
    bufferData(kind, bytes) { assert.equal(bytes, 2048); },
    readPixels(...args) { assert.ok(this.bound); reads.push(args); },
    fenceSync: () => ({}),
    clientWaitSync(fence, flags, timeout) {
      assert.equal(flags, 0);
      assert.equal(timeout, 0);
      return this.status;
    },
    status: 4,
    deleteSync() {},
    getBufferSubData(kind, offset, out) {
      assert.ok(this.bound);
      assert.equal(this.status, 1);
      out.fill(4);
    },
    flush() {},
    deleteBuffer() {},
  };
  const renderer = {
    shadowMap: { needsUpdate: false, autoUpdate: false },
    getContext: () => gl,
    setRenderTarget(t) { this.target = t; },
    render() {},
  };
  const hiZ = createHiZ(renderer, scene, camera);
  function frame(verify = () => {}, exposure = -1) {
    camera.updateMatrixWorld();
    hiZ.render(target, exposure, new THREE.Vector3(0, 1, 0), () => {
      hiZ.capture(target);
      verify();
    });
    assert.equal(district.count, 4);
    assert.ok(tower.visible);
  }
  return { camera, district, tower, actor, scene, gl, renderer, reads, target, hiZ, frame };
}

test('深度讀回只用 PBO 和零等待柵欄，主視圖移除遮擋街廓而保留原始顏色、鏡像及燈影', () => {
  const { district, tower, actor, scene, gl, renderer, reads, target, hiZ, frame } = setup();
  const { instanceMatrix, instanceColor } = district;
  const original = () => {
    assert.equal(district.instanceMatrix, instanceMatrix);
    assert.equal(district.instanceColor, instanceColor);
    assert.equal(district.count, 4);
    assert.ok(tower.visible);
  };
  frame(original);
  frame(original);
  assert.equal(reads.length, 0);
  frame(original);
  frame(original);
  assert.deepEqual(reads, [[0, 0, 16, 32, 2, 3, 0]]);
  assert.equal(gl.bound, null);
  assert.equal(renderer.target, target);
  gl.status = 1;
  frame(() => {
    assert.ok(hiZ.stats.active);
    assert.equal(hiZ.stats.instances, 3);
    assert.equal(hiZ.stats.triangles, 36);
    assert.equal(hiZ.stats.batches, 1);
    assert.equal(district.count, 2);
    assert.equal(district.instanceColor.getX(1), .5);
    assert.equal(district.instanceMatrix.array[30], -14);
    assert.equal(tower.visible, false);
    assert.ok(actor.visible);
    scene.userData.withSilhouettes(original, 'sea');
    assert.equal(tower.visible, false);
  });
  original();
  renderer.shadowMap.needsUpdate = true;
  frame(original);
  renderer.shadowMap.needsUpdate = false;
  assert.throws(() => frame(() => {
    scene.userData.withSilhouettes(() => { throw new Error('interrupted'); }, 'sea');
  }), /interrupted/);
  original();
  frame(original, 0);
  assert.equal(gl.bound, null);
  assert.equal(reads.length, 1);
  hiZ.dispose();
});

test('轉身、瞬移、換畫質和拍照使上一次深度失效，柵欄失敗仍可繪製整座城', () => {
  const { frame, camera, gl, hiZ, target, tower } = setup();
  const full = () => assert.equal(tower.visible, true);
  gl.status = 1;
  for (const change of [
    () => camera.rotateY(Math.PI),
    () => camera.position.set(14, 14, 0),
    () => { target.width = 1216; },
    () => { camera.userData.quality = { percent: 50 }; },
  ]) {
    frame(full);
    frame(full);
    frame(full);
    change();
  }
  frame(full);
  frame(full);
  frame(full);
  gl.status = gl.WAIT_FAILED;
  frame(full);
  assert.equal(hiZ.enabled, false);
  frame(full);
});

test('外城只在擷取深度時加入固定住宅，透明植被不入列，攝影與陰影恢復原圖層', () => {
  const { camera, district, tower, frame } = setup();
  camera.position.z = 1625;
  for (const mesh of [district, tower]) {
    mesh.material = new THREE.MeshLambertMaterial();
    mesh.userData.suburb = true;
    mesh.name = '外城里坊';
  }
  tower.material.alphaTest = .25;
  frame(() => assert.equal(district.layers.isEnabled(6), false));
  frame(() => assert.equal(district.layers.isEnabled(6), false));
  frame(() => {
    assert.ok(district.layers.isEnabled(6));
    assert.equal(tower.layers.isEnabled(6), false);
  });
  assert.equal(district.layers.isEnabled(6), false);
  frame(() => assert.equal(district.layers.isEnabled(6), false), 0);
  frame();
  frame();
  assert.throws(() => frame(() => { throw new Error('cancel'); }), /cancel/);
  assert.equal(district.layers.isEnabled(6), false);
});
