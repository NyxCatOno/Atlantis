import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import refraction, { transmission } from '../src/refraction.js';
import tieShip, { cleat, fairlead } from '../src/moorings.js';
import { routes, sailing } from '../src/fleet.js';
import { vesselSize } from '../src/shipyard.js';
import { shoals } from '../src/shoals.js';
import { resolveBudget } from '../src/advancedSettings.js';

test('效能模式的近水魚群隨高度淡出，切回電影模式恢復原折射範圍和手動開關', () => {
  const scene = new THREE.Scene();
  const pool = new THREE.Group();
  pool.name = '水下世界';
  scene.add(pool);
  const uniforms = { nightLight: { value: 0 } };
  const pass = refraction(scene, false, uniforms);
  pass.prepare();
  const camera = new THREE.PerspectiveCamera();
  const sample = (height) => {
    camera.position.set(300, height, 0);
    pass.update(camera, true);
    return uniforms.clarity.value;
  };
  camera.userData.quality = resolveBudget(50, {}, false, 'performance');
  assert.equal(sample(3), 1);
  assert.equal(sample(5.5), .5);
  assert.equal(sample(7), 0);
  assert.equal(pool.userData.throughSurface, false);
  camera.userData.quality = resolveBudget(50, {});
  assert.equal(sample(7), 1);
  camera.userData.quality = resolveBudget(50, { water: 0 });
  assert.equal(sample(3), 0);
});

test('水面下方、全夜、宮殿腹地和俯瞰時略過折射，水環和運河邊漸入', () => {
  const see = (r, y, n = 0) => transmission({ x: r, y, z: 0 }, n);
  for (const r of [250, 317, 619, 1072, 1357]) {
    assert.equal(see(r, 3), 1);
    for (const height of [-1.3, .06, 23, 220]) assert.equal(see(r, height), 0);
    assert.ok(see(r, .12) > 0 && see(r, .12) < 1);
    assert.equal(see(r, .18), 1);
    assert.equal(see(r, 1, 1), 0);
    assert.ok(see(r, 17) > 0 && see(r, 17) < 1);
  }
  for (const r of [17, 410, 930, 1704]) assert.equal(see(r, 5), 0);
  assert.equal(transmission({ x: 20, y: 1, z: 2801 }, 0), 1);
  const atSea = { x: -420, y: 1.53, z: 7062 };
  assert.equal(transmission(atSea, 0, () => -28), 1);
  assert.equal(transmission(atSea, 0, () => 14), 0);
  assert.equal(transmission(atSea, 1, () => -28), 0);
});

test('船首和船尾兩舷的繩圈跟著船動，無論波相都繫在同一個船塢側樁', () => {
  const tracks = routes().filter(({ shed }) => shed);
  assert.equal(tracks.length, 22);
  const vertical = new THREE.Vector3(0, 1, 0);
  const material = new THREE.MeshStandardMaterial();
  for (const track of tracks) {
    const ship = new THREE.Group();
    const { length, angle } = track.shed;
    const { type } = track;
    const size = vesselSize(type);
    const update = tieShip(ship, track, size, material);
    const { position } = ship.children[0].geometry.attributes;
    const span = position.count / 4;
    const [x, z, yaw] = sailing(track, 0);
    const pt = new THREE.Vector3();
    for (const factor of [-1, 0, 1]) {
      ship.position.set(x, factor * .065, z);
      ship.rotation.set(factor * .009, yaw, factor * .023, 'YXZ');
      ship.updateMatrixWorld();
      update();
      let n = 0;
      for (const s of [-1, 1]) {
        for (const end of [-1, 1]) {
          const pin = cleat(s, end, length);
          pin.z += length + 1049.5;
          pin.applyAxisAngle(vertical, angle);
          const post = fairlead(s, end, size);
          pt.fromBufferAttribute(position, n * span);
          assert.ok(pt.distanceTo(post) < .18);
          pt.fromBufferAttribute(position, (n + 1) * span - 1).applyMatrix4(ship.matrixWorld);
          assert.ok(pt.distanceTo(pin) < .20);
          for (let i = n * span; i < (n + 1) * span; i += 9) {
            pt.fromBufferAttribute(position, i).applyMatrix4(ship.matrixWorld);
            assert.ok(pt.y > .65 && pt.y < 1.99);
          }
          n += 1;
        }
      }
    }
  }
});

test('折射涵蓋多材質魚身和鰭，渲染失敗也會還原日照、畫布和水下可見性', () => {
  const scene = new THREE.Scene();
  const pool = new THREE.Group();
  pool.name = '水下世界';
  scene.add(pool);
  const move = shoals(pool);
  const camera = new THREE.PerspectiveCamera(48, 1.78, .16, 9300);
  camera.position.set(58, 3.46, 295.7);
  camera.lookAt(57.7, -4, 290);
  camera.updateMatrixWorld();
  const uniforms = { nightLight: { value: 0 }, sunDirection: { value: new THREE.Vector3() } };
  const pass = refraction(scene, true, uniforms);
  pass.prepare();
  pool.visible = false;
  pass.update(camera, true);
  move(camera, 0);
  assert.ok(pool.children.some((fish) => Array.isArray(fish.material) && fish.count > 3));
  scene.background = new THREE.Color(0x345678);
  const renderer = {
    target: 'main', shadowMap: { needsUpdate: true },
    getRenderTarget() { return this.target; },
    setRenderTarget(t) { this.target = t; },
    getClearColor() {}, getClearAlpha() { return 1; }, setClearColor() {}, clear() {},
    render(world, view) {
      assert.equal(pool.visible, true);
      for (const fish of pool.children) {
        assert.ok(view.layers.test(fish.layers));
        assert.ok(fish.material.every((part) => part.defines.SUBMERGED_RECEIVER === 1));
        const fin = fish.material[1];
        assert.equal(fin.blending, THREE.NoBlending);
        assert.equal(fin.depthWrite, true);
      }
      throw new Error('Interrupted');
    },
  };
  assert.throws(() => pass.draw(renderer, camera, 0), /Interrupted/);
  assert.equal(scene.background.getHex(), 0x345678);
  assert.equal(renderer.target, 'main');
  for (const { material } of pool.children) {
    assert.equal(material[1].blending, THREE.NormalBlending);
    assert.equal(material[1].depthWrite, false);
  }
  assert.equal(renderer.shadowMap.needsUpdate, true);
  assert.equal(pool.visible, false);
  pass.update(camera, false);
  assert.equal(pool.userData.throughSurface, false);
});
