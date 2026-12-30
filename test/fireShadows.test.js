import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import fireShadows, {
  fireCameras, flameDrift, lampCenter, nearestFires,
} from '../src/fireShadows.js';
import { cityAtlas } from '../src/radiance.js';
import { emitters } from '../src/afterglow.js';

const lamp = { x: 6.39, y: 14.985, z: 247.57, size: 1.43, strength: 21 };

test('六個投影方向與火光取樣一致，面與面間留有濾波邊界', () => {
  const directions = [
    [1, .2, .3], [-1, .2, -.3], [.3, 1, .2],
    [.3, -1, -.2], [-.3, .2, 1], [.3, .2, -1],
  ];
  fireCameras().forEach((camera, i) => {
    camera.position.copy(lampCenter(lamp));
    camera.updateMatrixWorld();
    const v = new THREE.Vector3(...directions[i]).multiplyScalar(5).add(camera.position);
    v.project(camera);
    const focal = camera.projectionMatrix.elements[0];
    assert.ok(focal < .94 && focal > .9);
    assert.ok(Math.abs(v.x - .3 * focal) < 1e-6);
    assert.ok(Math.abs(v.y - .2 * focal) < 1e-6);
    const depth = camera.far * (1 - camera.near / 5) / (camera.far - camera.near);
    assert.ok(Math.abs(v.z * .5 + .5 - depth) < 1e-6);
  });
});

test('靜止相機仍會重畫移動角色，有人離開即停用舊影，換區時不沿用舊牆面', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  mesh.position.copy(lampCenter(lamp));
  mesh.updateMatrixWorld();
  scene.userData.movingCasters = [mesh];
  const calls = [];
  const renderer = {
    autoClear: true, shadowMap: { needsUpdate: true },
    getRenderTarget: () => null,
    setRenderTarget(target) { this.target = target; },
    clearDepth() {},
    render(layer, c) { calls.push({ n: layer.children.length, pos: c.position.clone() }); },
  };
  const other = { ...lamp, z: 362.1 };
  const { uniforms, update } = fireShadows(renderer, scene, [], [lamp, other], false);
  camera.position.copy(mesh.position);
  update(camera, { night: 0 }, 0);
  assert.equal(calls.length, 0);
  const idle = uniforms.flameAtlas.value;
  assert.ok(idle.isDepthTexture && idle.version > 0);
  assert.equal(idle.compareFunction, THREE.LessEqualCompare);
  update(camera, { night: 1 }, .1);
  assert.notEqual(uniforms.flameAtlas.value, idle);
  assert.equal(calls.length, 12);
  assert.ok(calls.slice(6).every(({ n }) => n === 1));
  update(camera, { night: 1 }, .2);
  assert.equal(calls.length, 18);
  const drift = calls[12].pos.distanceTo(calls[6].pos);
  assert.ok(drift > .001 && drift < .17);
  scene.userData.movingCasters.length = 0;
  update(camera, { night: 1 }, .3);
  assert.equal(calls.length, 18);
  assert.equal(uniforms.flameSources.value[0].w, -1);
  camera.position.copy(lampCenter(other));
  update(camera, { night: 1 }, .4);
  assert.equal(calls.length, 24);
  assert.equal(uniforms.flameSources.value[0].z, other.z);
  update(camera, { night: 0 }, .5);
  assert.equal(uniforms.activeFires.value, 0);
  assert.ok(renderer.autoClear && renderer.shadowMap.needsUpdate);
  assert.equal(renderer.target, null);
});

test('六盞近燈與三盞觸控近燈依距離淡出，地圖光源和燈焰共用位置', () => {
  const points = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i + 1, 0, 0));
  for (const limit of [3, 6]) {
    const list = nearestFires(points, new THREE.Vector3(), limit);
    assert.deepEqual(list.map((p) => p.point), points.slice(0, limit));
    assert.ok(list.every(({ gain }) => gain > 0));
  }
  assert.equal(nearestFires(points, new THREE.Vector3(90, 0, 0), 6).length, 0);
  const pane = new THREE.InstancedMesh(new THREE.PlaneGeometry(), undefined, 1);
  pane.setMatrixAt(0, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(20, 15, 40));
  const lights = emitters(pane, [lamp]);
  const { emitter, source } = lights.attributes;
  assert.equal(lights.instanceCount, 2);
  assert.equal(lights.index.count, 6);
  assert.ok(emitter.isInstancedBufferAttribute && source.isInstancedBufferAttribute);
  assert.equal(emitter.getZ(0), 40);
  assert.equal(source.getX(0), 1);
  assert.ok(Math.abs(emitter.getY(1) - lampCenter(lamp).y) < .00001);
  assert.equal(source.getZ(1), 21);
  assert.equal(source.getW(1), 0);
  emitter.onUploadCallback();
  source.onUploadCallback();
  assert.equal(emitter.array, null);
  assert.equal(source.array, null);
  assert.ok(pane.instanceMatrix.array);
  assert.ok(flameDrift(lamp, 1.8, new THREE.Vector3()).length() < .1);
});

test('合併紋理時保留王島及環城所有原始日光、斜陽與遮蔽取樣', () => {
  const load = (name) => readFileSync(new URL('../public/light/' + name + '.bin', import.meta.url));
  const island = load('island');
  const rings = load('rings');
  const packed = Buffer.from(cityAtlas(island, rings));
  for (const [data, x, y, start] of [[island, 108, 15, 6], [rings, 184, 6, 0]]) {
    for (let k = 0; k < 2 * x; k += 1) {
      for (let row = 0; row < y; row += 1) {
        const a = (k * 21 + start + row) * 184 * 4;
        const b = (k * y + row) * x * 4;
        assert.ok(packed.subarray(a, a + 4 * x).equals(data.subarray(b, b + 4 * x)));
      }
    }
  }
});

test('火影保留中心在近燈範圍外的大物件，重排角色時逐面沿用當幀順序', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  camera.position.copy(lampCenter(lamp));
  const actors = [23, 4, 24].map((distance) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry());
    mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
    mesh.position.copy(camera.position);
    mesh.position.x += distance;
    mesh.updateMatrixWorld();
    return mesh;
  });
  scene.userData.movingCasters = actors;
  const calls = [];
  const renderer = {
    autoClear: true, shadowMap: { needsUpdate: true },
    getRenderTarget: () => null,
    setRenderTarget() {},
    clearDepth() {},
    render(layer) {
      if (layer.children.length) calls.push(layer.children.map((mesh) => mesh.id));
    },
  };
  const { update } = fireShadows(renderer, scene, [], [lamp], false);
  const [large, close] = actors;
  update(camera, { night: 1 }, .1);
  assert.deepEqual(calls[0], [large.id, close.id]);
  actors.reverse();
  calls.length = 0;
  update(camera, { night: 1 }, .2);
  assert.deepEqual(calls[0], [close.id, large.id]);
});
