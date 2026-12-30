import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import createHiZ, { occluded } from '../src/occlusionHiZ.js';
import { gem } from '../src/dolphinDetail.js';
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

test('1080p 高空定點只擷取一次 8 KiB，原地小轉可重用，平移後立即放行', () => {
  const { camera, gl, reads, target, frame, hiZ } = setup();
  camera.position.y = 134;
  camera.lookAt(0, 14, -200);
  target.width = 1920;
  target.height = 1080;
  gl.bufferData = (kind, bytes) => assert.equal(bytes, 8192);
  frame();
  frame();
  frame();
  assert.deepEqual(reads, [[0, 0, 32, 64, 2, 3, 0]]);
  gl.status = 1;
  frame(() => assert.ok(hiZ.stats.active));
  camera.rotateY(.0005);
  frame(() => assert.ok(hiZ.stats.active));
  assert.equal(reads.length, 1);
  camera.position.x += .01;
  frame(() => assert.equal(hiZ.stats.active, false));
  hiZ.dispose();
});

test('全景不讀回遠距深度，僅裁掉同一批內畫面外的固定實例，反射取回完整陣列', () => {
  const { camera, gl, reads, frame, district, scene } = setup();
  camera.position.set(0, 330, 0);
  camera.lookAt(0, 14, -150);
  district.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3000, 14, -88));
  district.computeBoundingSphere();
  gl.status = 1;
  frame();
  frame();
  frame(() => {
    assert.equal(district.count, 3);
    assert.equal(district.instanceColor.getX(0), .25);
    scene.userData.withSilhouettes(() => assert.equal(district.count, 4), 'sea');
    assert.equal(district.count, 3);
  });
  assert.equal(reads.length, 0);
});

test('門廊處實心石牆後的群像僅在主鏡頭剔除，門洞與門緣的可見部位保留', () => {
  const { camera, gl, scene, district, frame, tower } = setup();
  camera.position.set(7.4, 52.75, 29);
  camera.lookAt(0, 57, 15);
  const points = [[7, 53, -21], [-5, 53, -21], [-2, 53, -21], [7, 53, 22]];
  points.forEach((p, i) => district.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...p)));
  district.computeBoundingSphere();
  tower.setMatrixAt(0, new THREE.Matrix4().makeTranslation(7, 54, -8));
  tower.computeBoundingSphere();
  gl.status = 1;
  gl.getBufferSubData = (kind, offset, out) => out.fill(255);
  frame();
  frame();
  frame();
  frame(() => {
    assert.equal(district.count, 3);
    assert.equal(district.instanceColor.getX(0), .25);
    assert.equal(tower.visible, false);
    scene.userData.withSilhouettes(() => {
      assert.equal(district.count, 4);
      assert.equal(tower.visible, true);
    }, 'sea');
  });
});

test('連續移動只重用寬視錐，快速轉頭、批次變動、攝影與陰影立即放行', () => {
  const { camera, frame, hiZ, scene, district, renderer, reads } = setup();
  const original = district.instanceMatrix;
  district.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1000, 14, -88));
  district.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 14, -7));
  district.computeBoundingSphere();
  const move = (fn, exposure) => {
    camera.position.z += .1;
    frame(fn, exposure);
  };
  const full = () => {
    assert.equal(district.count, 4);
    assert.equal(district.instanceMatrix, original);
  };
  let compacted;
  frame(full);
  move(full);
  move(() => {
    assert.equal(hiZ.stats.active, false);
    assert.equal(district.count, 3);
    compacted = district.instanceMatrix;
    scene.userData.withSilhouettes(() => {
      full();
      hiZ.reflectedDraw(() => {
        assert.equal(district.count, 1);
        assert.notEqual(district.instanceMatrix, compacted);
      });
      full();
    }, 'sea');
    assert.equal(district.instanceMatrix, compacted);
  });
  move(() => assert.equal(district.instanceMatrix, compacted));
  renderer.shadowMap.needsUpdate = true;
  move(full);
  renderer.shadowMap.needsUpdate = false;
  move(() => assert.equal(district.instanceMatrix, compacted));
  district.instanceMatrix.needsUpdate = true;
  move(full);
  camera.rotateY(Math.PI);
  move(full);
  move(full, 0);
  assert.equal(reads.length, 0);
});

test('只有註記的遠層樹冠可被牆面遮蔽，近葉與投影保持原始實例', () => {
  const { gl, scene, frame } = setup();
  const leaves = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: .38 });
  const crown = (farCanopy) => {
    const shape = new THREE.BoxGeometry();
    shape.userData.farCanopy = farCanopy;
    const mesh = new THREE.InstancedMesh(shape, leaves, 3);
    mesh.userData.staticBatch = true;
    mesh.castShadow = true;
    [-200, -20, -35].forEach((z, i) => {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 3, 14, z));
      mesh.setColorAt(i, new THREE.Color(.25 * i, 1, 1));
    });
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  };
  const far = crown(true);
  const near = crown(false);
  gl.status = 1;
  frame();
  frame();
  frame();
  frame(() => {
    assert.equal(far.count, 2);
    assert.equal(far.instanceColor.getX(0), .25);
    assert.equal(near.count, 3);
    assert.equal(far.layers.isEnabled(6), false);
    scene.userData.withSilhouettes(() => assert.equal(far.count, 3), 'sea');
  });
  assert.equal(far.count, 3);
  assert.equal(far.instanceColor.getX(0), 0);
});

test('殿內定點只測視錐與實牆，保留門洞並於開門、拍照和陰影更新時還原', () => {
  const { camera, scene, district, frame, renderer, hiZ, reads } = setup();
  camera.position.set(0, 53, -8);
  camera.userData.templeSealed = true;
  const points = [[0, 53, 0], [-8, 54, -61], [0, 53, -61], [6, 54, -23]];
  points.forEach((p, i) => district.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...p)));
  district.computeBoundingSphere();
  const full = () => assert.equal(district.count, 4);
  frame(full);
  frame(full);
  frame(() => {
    assert.ok(hiZ.stats.active);
    assert.equal(district.count, 2);
    assert.equal(district.instanceColor.getX(0), .5);
    assert.equal(district.instanceColor.getX(1), .75);
    scene.userData.withSilhouettes(full, 'sea');
  });
  assert.equal(reads.length, 0);
  renderer.shadowMap.needsUpdate = true;
  frame(full);
  renderer.shadowMap.needsUpdate = false;
  frame(full, 0);
  frame(full);
  frame(full);
  frame(() => assert.equal(district.count, 2));
  camera.userData.templeSealed = false;
  frame(full);
  frame(full);
  frame(full);
  assert.equal(reads.length, 1);
});

test('鏡像光心在石板下，門框下方的射線不受地板前障礙遮蔽，版本改變和中斷皆還原', () => {
  const { camera, district, hiZ, renderer } = setup();
  camera.position.set(7, 53, 17);
  camera.updateMatrixWorld();
  const points = [[7, 57, 10], [7, 53, -24], [7, 48, -10], [7, 52, 19]];
  points.forEach((p, i) => district.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...p)));
  district.computeBoundingSphere();
  const { instanceMatrix, instanceColor } = district;
  const full = () => {
    assert.equal(district.count, 4);
    assert.equal(district.instanceMatrix, instanceMatrix);
    assert.equal(district.instanceColor, instanceColor);
  };
  const clipped = () => {
    assert.equal(district.count, 1);
    assert.equal(district.instanceColor.getX(0), .25);
  };
  hiZ.floorDraw(full);
  hiZ.floorDraw(clipped);
  full();
  assert.throws(() => hiZ.floorDraw(() => { throw new Error('interrupted'); }), /interrupted/);
  full();
  renderer.shadowMap.needsUpdate = true;
  hiZ.floorDraw(full);
  renderer.shadowMap.needsUpdate = false;
  camera.userData.rasterWidth = 3840;
  hiZ.floorDraw(full);
  camera.userData.rasterWidth = 1920;
  hiZ.floorDraw(clipped);
  instanceColor.needsUpdate = true;
  hiZ.floorDraw(full);
  hiZ.invalidate();
  hiZ.floorDraw(clipped);
  camera.position.x += .3;
  camera.updateMatrixWorld();
  hiZ.floorDraw(full);
});

test('殿內雙面衣褶與眼鑲石依獨立鏡像篩選，不改預通，保留無標記的雙面物件', () => {
  const { camera, district, scene, hiZ, frame, renderer } = setup();
  camera.position.set(0, 53, 0);
  camera.userData.templeSealed = true;
  district.material.side = THREE.DoubleSide;
  district.geometry.userData.statuary = true;
  const points = [[0, 53, -20], [0, 53, 5], [0, 53, -3], [0, 53, -12]];
  points.forEach((point, i) => district.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...point)));
  district.computeBoundingSphere();
  const eyes = district.clone();
  eyes.material = gem;
  const unknown = district.clone();
  unknown.geometry = new THREE.BoxGeometry();
  scene.add(eyes, unknown);
  const verify = (count) => {
    assert.equal(unknown.count, 4);
    for (const mesh of [eyes, district]) {
      assert.equal(mesh.count, count);
      assert.equal(mesh.layers.isEnabled(6), false);
      assert.equal(mesh.instanceColor.getX(count - 1), .75);
    }
  };
  const full = () => verify(4);
  frame(full);
  frame(full);
  frame(() => verify(3));
  hiZ.floorDraw(full);
  hiZ.floorDraw(() => verify(2));
  full();
  renderer.shadowMap.needsUpdate = true;
  frame(full);
  renderer.shadowMap.needsUpdate = false;
  district.instanceMatrix.needsUpdate = true;
  eyes.instanceColor.needsUpdate = true;
  frame(full);
  hiZ.floorDraw(full);
});
