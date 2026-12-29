import { strict as assert } from 'node:assert';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { loadMaterials } from '../src/materials.js';
import { craft } from '../src/workshop.js';
import { initialDensity, populationPercent } from '../src/populationControl.js';
import { photoSize } from '../src/photograph.js';
import { active } from '../src/activity.js';
import fleet, { routes } from '../src/fleet.js';
import { carriages } from '../src/carriages.js';
import { jetty, pontoon } from '../src/dockwork.js';
import { shedShade, shipSheds } from '../src/seafront.js';

test('Population starts at Half and URL overrides preserve a saved zero', () => {
  const browser = {
    location: new URL('http://localhost/'),
    localStorage: { getItem: () => null },
  };
  assert.equal(initialDensity(browser), 50);
  browser.localStorage.getItem = (key) => (key === 'atlantis.population' ? '0' : null);
  assert.equal(initialDensity(browser), 0);
  browser.location.search = '?population=82&quality=25';
  assert.equal(initialDensity(browser), 82);
  browser.location.search = '';
  assert.equal(initialDensity(browser), 0);
  browser.localStorage.getItem = () => { throw Error('Storage disabled'); };
  assert.equal(initialDensity(browser), 50);
  browser.location.search = '?population=0';
  assert.equal(initialDensity(browser), 0);
});

test('Population preserves explicit zero and defaults to Half for missing or invalid inputs', () => {
  for (const value of [0, '0', -42]) assert.equal(populationPercent(value), 0);
  for (const value of [undefined, null, '', 'abc', '   ', Infinity]) {
    assert.equal(populationPercent(value), 50);
  }
  assert.equal(populationPercent(102), 100);
  assert.equal(populationPercent('47.7'), 48);
  for (const kind of ['freight', 'racing', 'fleet']) {
    for (let i = 0; i < 50; i += 1) {
      assert.equal(active(kind, i, { hour: 9, population: 0 }), false);
      assert.equal(active(kind, i, { hour: 12 }), true);
      assert.equal(active(kind, i, { hour: 0, population: 1 }), false);
    }
  }
});

test('清空人口時暫停車隊，清除航船和尾流，僅保留繫泊空船', (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(80, 1.8, .19, 14500);
  const wave = () => Array.from({ length: 8 }, () => new THREE.Vector4());
  const sea = { wake: wave(), vesselForms: wave(), time: { value: 0 }, wakeLimit: {} };
  const sail = fleet(scene, sea);
  const drive = carriages(scene);
  const vessels = scene.getObjectByName('環港船隊');
  function sample(population, low) {
    camera.position.set(0, low ? 6 : 2100, low ? 314 : 0);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const day = { hour: 10, population };
    sail(camera, 0, day);
    if (!low) drive(camera, 0, day);
    return vessels.children.reduce((sum, o) => sum + (o.visible ? o.count ?? 1 : 0), 0);
  }
  sample(1, true);
  assert.ok(vessels.children.some((o) => o.isGroup));
  assert.ok(sea.wake.some((v) => v.x < 90000));
  sample(0, true);
  assert.ok(vessels.children.every((o) => o.isInstancedMesh));
  assert.ok(sea.wake.every((v) => v.x === 90000));
  const full = sample(1, false);
  const half = sample(.5, false);
  const empty = sample(0, false);
  const visible = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  const docks = routes().filter((v) => v.shed || (v.anchor && visible.intersectsSphere(
    new THREE.Sphere(new THREE.Vector3(v.x, 0, v.z), 14),
  )));
  assert.equal(empty, docks.length * 2);
  assert.ok(full > half && half > empty);
  const vehicles = scene.getObjectByName('carriages');
  assert.equal(vehicles.visible, false);
  assert.equal(sample(1, false), full);
  assert.equal(vehicles.visible, true);
});

test('照片保留橫直比例並受裝置紋理與記憶體預算限制', () => {
  assert.deepEqual(photoSize(1280, 720), [3840, 2160]);
  assert.deepEqual(photoSize(720, 1280, true), [1080, 1920]);
  assert.deepEqual(photoSize(4096, 4096, false, 2048), [2048, 2048]);
  for (const [w, h] of [[390, 844], [1000, 1500], [800, 600], [1700, 877]]) {
    const [x, y] = photoSize(w, h);
    assert.ok(Math.abs((x / y) / (w / h) - 1) < .002);
    assert.ok(x <= 3840 && y <= 3840 && x * y <= 8300000);
  }
});

test('工藝細節為線性無縫貼圖，地面仍取獨立的高度，載入計數包含兩者', async (t) => {
  const png = readFileSync(new URL('../public/textures/workshop.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 1536);
  assert.equal(png.readUInt32BE(20), 1536);
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async (src) => new THREE.Texture({ src }));
  const seen = [];
  const mats = await loadMaterials({}, (n) => seen.push(n));
  assert.ok(seen.length > 25 && seen.every((n) => n === seen.length));
  for (const name of [...Object.keys(craft), 'paving', 'flagstone']) {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    mats[name].onBeforeCompile(shader);
    const { displacement, craft: code } = shader.uniforms;
    assert.equal(code.value, craft[name] ?? 0);
    const map = displacement.value;
    assert.equal(map.wrapT, THREE.RepeatWrapping);
    assert.equal(map.wrapS, THREE.RepeatWrapping);
    assert.equal(map.colorSpace, THREE.NoColorSpace);
    assert.match(map.image.src, code.value ? /workshop\.png$/ : /_disp\.jpg$/);
    assert.match(shader.fragmentShader, /vec3 sawnNormal/);
    assert.match(shader.vertexShader, /vStock =/);
  }
});

test('浮台甕底和棧橋木板對齊行走面，拱下曝光在室外與水下歸零', () => {
  const jars = [];
  const planks = [];
  const b = {
    box() {}, detailBox() {}, cyl() {},
    add(name, geometry, x, y, z, ry, rx, rz, sx, sy) {
      if (geometry.type === 'LatheGeometry') jars.push({ geometry, y, sy });
      if (name === 'dockwood') planks.push(y + sy * .5);
    },
  };
  pontoon(b, 94);
  assert.equal(jars.length, 4);
  for (const { geometry, y, sy } of jars) {
    geometry.computeBoundingBox();
    assert.ok(Math.abs(geometry.boundingBox.min.y * sy + y - .73) < .006);
    assert.ok(geometry.boundingBox.max.x <= .53);
  }
  jetty(b, 3, 5, 17);
  assert.ok(planks.length > 50 && planks.every((y) => Math.abs(y - 1.57) < .0001));
  for (const { angle } of shipSheds) {
    const at = (r, y) => shedShade({ x: r * Math.sin(angle), z: r * Math.cos(angle), y });
    assert.equal(at(1060, 1.5), 1);
    assert.equal(at(1060, 12), 0);
    assert.equal(at(1060, -1), 0);
    assert.equal(at(1090, 2), 0);
  }
});
