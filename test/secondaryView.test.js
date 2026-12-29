import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import secondaryView from '../src/secondaryView.js';
import { waterMirror } from '../src/sea.js';

test('倒影與投影沿用人物姿勢，主相機保留全部細節，繪製中斷仍恢復原始網格', () => {
  const scene = new THREE.Scene();
  const people = new THREE.Group();
  people.name = '行人';
  const detail = new THREE.BoxGeometry();
  const proxy = new THREE.SphereGeometry();
  const actor = new THREE.Mesh(detail);
  actor.userData.silhouette = proxy;
  people.add(actor);
  const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(), undefined, 1);
  wall.geometry.userData.distant = proxy;
  const original = wall.geometry;
  const inlay = new THREE.InstancedMesh(new THREE.BoxGeometry(), undefined, 1);
  inlay.name = '石嵌飾';
  scene.add(people, wall, inlay);
  secondaryView(scene);
  scene.userData.withSilhouettes(() => {
    assert.equal(actor.geometry, proxy);
    assert.equal(wall.geometry, original);
    assert.ok(inlay.visible);
  });
  assert.equal(actor.geometry, detail);
  assert.throws(() => scene.userData.withSilhouettes(() => {
    assert.equal(actor.geometry, proxy);
    assert.equal(wall.geometry, proxy);
    assert.ok(!inlay.visible);
    throw new Error('interrupted');
  }, 'floor'), /interrupted/);
  assert.equal(actor.geometry, detail);
  assert.equal(wall.geometry, original);
  assert.ok(inlay.visible);
});

test('水面倒影在動畫中沿用投影，保留快門取樣，航程、日照或觀景條件改變時即時重繪', () => {
  const scene = new THREE.Scene();
  const water = new Water(new THREE.PlaneGeometry());
  water.rotation.x = -Math.PI / 2;
  water.updateMatrixWorld();
  scene.add(water);
  secondaryView(scene);
  const { uniforms } = water.material;
  uniforms.mirrorsEnabled = { value: true };
  const camera = new THREE.PerspectiveCamera(55, 1.78);
  camera.position.set(.213, 34.986, 139.7);
  camera.lookAt(-18, 4, 58);
  camera.updateMatrixWorld();
  camera.userData.quality = { mirror: 1, percent: 100 };
  const passage = { offset: 0, aboard: null };
  const render = waterMirror(water, { update() {} }, false, { passage });
  let draws = 0;
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget() {},
    xr: { enabled: false },
    shadowMap: { autoUpdate: false },
    state: { buffers: { depth: { setMask() {} } } },
    render() { draws += 1; },
  };
  function frame(time, expected) {
    uniforms.time.value = time;
    render(renderer, scene, camera);
    assert.equal(draws, expected);
  }
  frame(0, 1);
  frame(0, 1);
  const projection = uniforms.textureMatrix.value.clone();
  camera.projectionMatrix.elements[8] += .00032;
  camera.projectionMatrix.elements[9] -= .00053;
  uniforms.sunDirection.value.y += .0005;
  frame(.016, 1);
  assert.ok(projection.equals(uniforms.textureMatrix.value));
  frame(.068, 2);
  passage.offset = 3;
  frame(.068, 3);
  passage.aboard = 6;
  frame(.068, 4);
  uniforms.sunDirection.value.y -= .5;
  frame(.069, 5);
  uniforms.sunDirection.value.z += .0001;
  frame(.069, 6);
  frame(.067, 7);
  camera.position.x += .000001;
  camera.updateMatrixWorld();
  frame(.067, 8);
  camera.userData.population = 0;
  frame(.067, 9);
  camera.userData.quality = { mirror: .5, percent: 50 };
  frame(.067, 10);
  const target = uniforms.mirrorSampler.value.renderTarget;
  assert.deepEqual([target.width, target.height], [640, 384]);
  camera.userData.quality = { mirror: 0, percent: 0 };
  frame(.067, 10);
  camera.userData.quality = { mirror: 1, percent: 100 };
  frame(.067, 11);
  assert.deepEqual([target.width, target.height], [1280, 768]);
  for (let i = 0; i < 8; i += 1) {
    camera.projectionMatrix.elements[8] += .00001;
    frame(.067, 12 + i);
  }
  frame(.067, 19);
  camera.position.set(5, 3, 1550);
  camera.updateMatrixWorld();
  frame(.08, 20);
  camera.projectionMatrix.elements[9] += .00015;
  frame(.09, 21);
  frame(.09, 21);
});
