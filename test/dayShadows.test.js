import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { skyTime } from '../src/day.js';
import dayShadows, { alignShadow, collectCasters, solarRadius } from '../src/dayShadows.js';
import movingDepth from '../src/movingDepth.js';
import { characterMaterial, identity } from '../src/identity.js';
import { costume } from '../src/chiton.js';
import fleet, { routes, sailing } from '../src/fleet.js';
import { vesselSize } from '../src/shipyard.js';

const model = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());

test('日月陰影連續擴張，相機平移時對齊光源像素而非地面網格', () => {
  let previous = solarRadius(0);
  for (let height = .125; height < 2022; height += .125) {
    const width = solarRadius(height);
    assert.ok(width >= previous && width - previous < .56);
    previous = width;
  }
  assert.equal(previous, 2070);
  const origin = new THREE.Vector3(-113.7, 13.356, 1432);
  for (let hour = 0; hour < 24; hour += .25) {
    const { sun, moon } = skyTime(hour);
    const dir = sun.y > 0 ? sun : moon;
    const x = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    const y = new THREE.Vector3().crossVectors(dir, x);
    const pitch = solarRadius(origin.y) / 2048;
    const shifted = alignShadow(origin.clone(), dir, pitch);
    assert.ok(shifted.distanceTo(origin) < pitch);
    for (const axis of [x, y]) {
      const pos = shifted.dot(axis) / pitch;
      assert.ok(Math.abs(pos - Math.round(pos)) < 1e-8);
    }
  }
});

test('日影與火盆共用當下世界座標，依主相機選乘客模型並剔除舊平面影', () => {
  const camera = new THREE.PerspectiveCamera();
  const ship = new THREE.Group();
  ship.name = '環港船隊';
  const lod = new THREE.LOD();
  const far = model();
  const near = model();
  lod.addLevel(near, 0);
  lod.addLevel(far, 5);
  lod.position.x = 1;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShadowMaterial());
  const fleet = new THREE.InstancedMesh(far.geometry, far.material, 7);
  ship.add(lod, plane, fleet);
  const live = [];
  const distant = [];
  const slots = { live, fleet: distant, boats: [], crowds: [] };
  const update = () => collectCasters([ship], camera, slots, () => {});
  ship.position.x = 1;
  update();
  assert.equal(live.length, 1);
  assert.equal(live[0], near);
  assert.equal(live[0].matrixWorld.elements[12], 2);
  assert.equal(distant[0], fleet);
  ship.position.x = 21;
  update();
  assert.equal(live.length, 1);
  assert.equal(live[0], far);
  assert.equal(live[0].matrixWorld.elements[12], 22);
  ship.visible = false;
  update();
  assert.equal(live.length + distant.length, 0);
});

test('同一深度材質切換人物身形、入場淡變、船帆、輪軸時不繼承上一件的姿態', () => {
  const material = movingDepth();
  const { uniforms } = material;
  const mesh = model();
  const body = identity(26, costume(3));
  mesh.material = characterMaterial(mesh.material, body);
  mesh.material.opacity = .65;
  const draw = () => material.onBeforeRender(null, null, null, null, mesh);
  draw();
  assert.ok(uniforms.hasBody.value);
  assert.equal(uniforms.attendance.value, .65);
  assert.equal(uniforms.features.value, body.profile);
  assert.equal(uniforms.drape.value, body.fold);
  mesh.material = new THREE.MeshStandardMaterial();
  mesh.material.userData.sailClock = { value: 6 };
  draw();
  assert.equal(uniforms.hasBody.value, false);
  assert.equal(uniforms.attendance.value, 1);
  assert.equal(uniforms.clock.value, 6);
  assert.equal(uniforms.hasSail.value, true);
  mesh.material = new THREE.MeshStandardMaterial();
  draw();
  assert.equal(uniforms.hasSail.value, false);
  mesh.material.userData.crowdClock = { value: 3.5 };
  draw();
  assert.ok(uniforms.hasCrowd.value);
  assert.equal(uniforms.applause.value, 3.5);
  mesh.material = new THREE.ShadowMaterial();
  draw();
  assert.equal(uniforms.hasCrowd.value, false);
  assert.equal(uniforms.attendance.value, 0);
});

test('固定時鐘及鏡位時逐幀更新動態深度，空場不讀上一幀，跳時刷新建築', () => {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  sun.shadow.mapSize.setScalar(4096);
  sun.shadow.camera.far = 5200;
  const street = new THREE.Group();
  street.name = '行人';
  const person = model();
  person.position.set(0, 12, -2);
  person.receiveShadow = true;
  street.add(person);
  scene.add(sun, street);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 13.8, 0);
  camera.updateMatrixWorld();
  let target = null;
  const passes = [];
  const renderer = {
    capabilities: { maxTextureSize: 4096 },
    getRenderTarget: () => target,
    setRenderTarget: (next) => { target = next; },
    clearDepth() {},
    render() { passes.push(target.scissor.x); },
    autoClear: true,
    shadowMap: { needsUpdate: false },
  };
  const solar = dayShadows(renderer, scene, sun, false);
  const frame = (direction) => {
    solar.advance(camera, direction);
    solar.draw(camera, direction);
    assert.equal(target, null);
    assert.ok(renderer.autoClear);
  };
  frame(skyTime(9).sun);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  person.material.onBeforeCompile(shader, renderer);
  assert.match(shader.fragmentShader, /cityShadow\(shadowCoord.xyz,shadow\)/);
  assert.match(shader.vertexShader, /movingSun \* \(worldPosition/);
  assert.deepEqual(passes, [1536, 0]);
  assert.ok(renderer.shadowMap.needsUpdate);
  renderer.shadowMap.needsUpdate = false;
  person.position.x = 3.77;
  frame(skyTime(9).sun);
  assert.equal(renderer.shadowMap.needsUpdate, false);
  assert.deepEqual(passes, [1536, 0, 0]);
  assert.equal(scene.userData.movingCasters[0].matrixWorld.elements[12], 3.77);
  street.visible = false;
  frame(skyTime(9).sun);
  assert.equal(shader.uniforms.sunBlend.value.x, 0);
  assert.deepEqual(passes, [1536, 0, 0]);
  frame(skyTime(1).moon);
  assert.ok(renderer.shadowMap.needsUpdate);
  assert.deepEqual(passes, [1536, 0, 0, 1536]);
});

test('橋塔低空視角會逐幀重畫船影，飛高後改由全城圖接手，關閉水面即省略該格', () => {
  const scene = new THREE.Scene();
  const fleet = new THREE.Group();
  fleet.name = '環港船隊';
  const ship = new THREE.Group();
  const sail = model();
  const shipBatch = new THREE.InstancedMesh(sail.geometry, sail.material, 4);
  ship.add(sail);
  ship.position.set(58, 0, 294);
  fleet.add(ship, shipBatch);
  const water = model();
  water.isWater = true;
  water.receiveShadow = true;
  const sun = new THREE.DirectionalLight();
  sun.shadow.mapSize.setScalar(4096);
  sun.shadow.camera.far = 5200;
  const audience = new THREE.Group();
  audience.name = 'Θεαταί';
  const clothes = new THREE.MeshLambertMaterial();
  clothes.userData.crowdClock = { value: 0 };
  const people = new THREE.InstancedMesh(sail.geometry, clothes, 2);
  audience.add(people);
  scene.add(fleet, water, sun, audience);
  const camera = new THREE.PerspectiveCamera();
  const passes = [];
  let target;
  const renderer = {
    capabilities: { maxTextureSize: 4096 },
    getRenderTarget: () => target,
    setRenderTarget: (next) => { target = next; },
    clearDepth() {},
    render(layer, view) {
      const pos = new THREE.Vector3().setFromMatrixPosition(sail.matrixWorld);
      passes.push({
        tile: target.scissor.x, point: pos.project(view), ship: layer.children.includes(sail),
        distant: layer.children.includes(shipBatch), people: layer.children.includes(people),
      });
    },
    autoClear: true,
    shadowMap: { needsUpdate: false },
  };
  const system = dayShadows(renderer, scene, sun, false);
  const solar = skyTime(9).sun;
  const draw = (y) => {
    camera.position.set(80, y, 320);
    camera.lookAt(ship.position);
    system.advance(camera, solar);
    system.draw(camera, solar);
  };
  draw(40);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  water.material.onBeforeCompile(shader, renderer);
  assert.match(shader.fragmentShader, /#define HARBOR_SURFACE/);
  const first = passes.at(-1);
  assert.equal(first.tile, 3072);
  assert.ok(first.ship && first.distant);
  assert.ok(first.point.length() < .13);
  ship.position.x += 3;
  draw(40);
  assert.equal(passes.at(-1).tile, 3072);
  assert.ok(passes.at(-1).point.distanceTo(first.point) > .001);
  // 同一批船可因航行進出水面投影區。空場不能保留上一幀的船影。
  ship.visible = false;
  shipBatch.frustumCulled = false;
  const offscreen = new THREE.Matrix4().makeTranslation(0, 0, 2100);
  for (let i = 0; i < shipBatch.count; i += 1) shipBatch.setMatrixAt(i, offscreen);
  const before = passes.length;
  draw(40);
  assert.equal(passes.length, before);
  assert.equal(shader.uniforms.harborBlend.value.x, 0);
  shipBatch.setMatrixAt(3, new THREE.Matrix4().makeTranslation(58, 0, 294));
  draw(40);
  assert.equal(passes.at(-1).tile, 3072);
  assert.equal(shader.uniforms.harborBlend.value.x, 1);
  assert.equal(shipBatch.count, 4);
  ship.visible = true;
  water.visible = false;
  draw(40);
  assert.equal(shader.uniforms.harborBlend.value.x, 0);
  water.visible = true;
  draw(128);
  assert.ok(passes.findLast((p) => p.tile === 0).people);
  draw(310);
  assert.equal(passes.at(-1).tile, 0);
  assert.ok(passes.at(-1).distant);
  assert.equal(passes.at(-1).people, false);
  assert.equal(shader.uniforms.harborBlend.value.x, 0);
});

test('船影與尾波共用船身位置，按當下航向和曲率偏轉，深夜繫泊船無尾波', (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const scene = new THREE.Scene();
  const vectors = () => Array.from({ length: 8 }, () => new THREE.Vector4());
  const sea = {
    time: { value: 0 }, wake: vectors(), vesselForms: vectors(),
    wakeLimit: { value: 0 }, oars: [...vectors(), ...vectors()],
  };
  const animate = fleet(scene, sea);
  const camera = new THREE.PerspectiveCamera(60, 1.8, .1, 2000);
  const ships = routes();
  for (const speed of [1, -1]) {
    const route = ships.find((track) => Math.sign(track.speed) === speed);
    const [x, z, yaw] = sailing(route, 4);
    camera.position.set(x, 7, z);
    camera.lookAt(x, 0, z);
    camera.updateMatrixWorld();
    animate(camera, 4, skyTime(9));
    const { half, long } = vesselSize(route.type);
    assert.deepEqual(sea.wake[0].toArray(), [x, z, Math.sin(yaw), Math.cos(yaw)]);
    assert.deepEqual(sea.vesselForms[0].toArray(), [half, long, Math.abs(route.speed), speed / route.r]);
    for (const [i, dir] of [-1, 1].entries()) {
      const line = sea.oars[i];
      const across = line.x * Math.cos(yaw) - line.y * Math.sin(yaw);
      const along = line.x * Math.sin(yaw) + line.y * Math.cos(yaw);
      assert.ok(dir * across > half && dir * across < half + .5);
      assert.ok(along < -.75 * long && along > -long);
    }
    assert.ok(sea.wakeLimit.value > 7 && sea.wakeLimit.value <= 390);
  }
  animate(camera, 4, skyTime(0));
  assert.ok(sea.wake.every(({ x }) => x === 9e4));
});
