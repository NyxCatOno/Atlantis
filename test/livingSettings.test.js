import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as THREE from 'three';
import { active } from '../src/activity.js';
import { resolvePopulation } from '../src/advancedSettings.js';
import { carriages } from '../src/carriages.js';
import cartClearance from '../src/cartClearance.js';
import { citizens } from '../src/citizens.js';
import fleet from '../src/fleet.js';
import footpaths from '../src/footpaths.js';
import { places } from '../src/places.js';
import audience from '../src/spectators.js';

const day = { hour: 12, population: 1 };

function port(t) {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 1.7, .1, 15000);
  const vectors = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const sea = {
    wake: vectors(8), oars: vectors(16), vesselForms: vectors(8), time: { value: 0 }, wakeLimit: {},
  };
  const sail = fleet(scene, sea);
  return { scene, camera, sea, sail };
}

test('城邦生態分項沿用舊密度、固定抽樣與日夜時段，倍率為零時不回退到總人口', () => {
  for (const [key, kinds] of Object.entries({
    people: ['audience', 'street', 'market', 'temple', 'circuit'],
    carriages: ['racing', 'freight'],
    ships: ['fleet'],
  })) {
    for (const kind of kinds) {
      for (let i = 0; i < 50; i += 1) {
        assert.equal(active(kind, i, { ...day, [key]: 0 }), false);
        assert.equal(active(kind, i, { ...day, [key]: .5 }),
          active(kind, i, { ...day, population: .5 }));
        assert.equal(active(kind, i, { hour: 0, [key]: 1 }), false);
      }
    }
  }
});

test('單獨關閉後只釋放該類實例，其他類別維持原數量，保留泊船且能重複切換', (t) => {
  const { scene, camera, sail } = port(t);
  const drive = carriages(scene);
  const seats = audience(scene);
  camera.position.set(0, 1660, 0);
  camera.rotation.x = -Math.PI / 2;
  camera.updateMatrixWorld();
  const groups = {
    people: scene.getObjectByName('Θεαταί'),
    ships: scene.getObjectByName('環港船隊'),
    carriages: scene.getObjectByName('carriages'),
  };
  const released = { people: 0, ships: 0, carriages: 0 };
  for (const [key, group] of Object.entries(groups)) {
    for (const mesh of group.children) {
      if (mesh.isInstancedMesh) {
        mesh.addEventListener('dispose', () => { released[key] += 1; });
      }
    }
  }
  function sample(options, population = 1) {
    const cycle = { ...day, population, ...resolvePopulation(population, options) };
    sail(camera, 0, cycle);
    drive(camera, 0, cycle);
    seats(camera, 0, cycle);
    const counts = {};
    for (const [key, group] of Object.entries(groups)) {
      counts[key] = group.children.reduce((sum, m) => sum + (m.visible ? m.count ?? 1 : 0), 0);
    }
    return counts;
  }
  const full = sample();
  const empty = sample({}, 0);
  assert.ok(full.people > 10000 && full.carriages && full.ships > empty.ships);
  assert.ok(empty.ships > 0 && !empty.people && !empty.carriages);
  assert.deepEqual(sample(), full);
  for (const key of Object.keys(groups)) {
    const before = { ...released };
    const off = { ...full, [key]: empty[key] };
    assert.deepEqual(sample({ [key]: false }), off);
    assert.ok(released[key] > before[key]);
    const after = { ...before, [key]: released[key] };
    assert.deepEqual(sample({ [key]: false }), off);
    assert.deepEqual(released, after);
    assert.deepEqual(sample(), full);
  }
});

test('只關投影時保留蹄下、車底和遠車接觸影，重開後恢復原斜影', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 1.7, .1, 15000);
  camera.position.set(0, 15, 818);
  camera.lookAt(0, 13.75, 730);
  const drive = carriages(scene);
  const distant = scene.getObjectByName('車馬斜影');
  const shader = { ...THREE.ShaderLib.shadow, uniforms: {} };
  distant.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /if \(projectShadow\)/);
  function sample(shadow) {
    camera.userData.quality = { shadow };
    drive(camera, 10, day);
    let projections = 0;
    let contact = 0;
    scene.traverseVisible((mesh) => {
      if (!mesh.material?.visible || mesh === distant) return;
      if (mesh.material.isShadowMaterial) projections += 1;
      if (mesh.isInstancedMesh && mesh.material.isMeshBasicMaterial) contact += mesh.count;
    });
    return { projections, contact, far: distant.count, cast: shader.uniforms.projectShadow.value };
  }
  const defaults = sample();
  assert.ok(defaults.projections && defaults.contact && defaults.far && defaults.cast);
  assert.deepEqual(sample(0), { ...defaults, projections: 0, cast: false });
  assert.deepEqual(sample(1024), defaults);
});

test('近處行人、足影與遠處人群一同退場，隱藏的貨車不再留下避障點', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new Response(await readFile(url)));
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(54, 1.7, .1, 15000);
  const update = await citizens(scene, footpaths());
  const { crowd } = update;
  const group = scene.getObjectByName('行人');
  const shade = group.children.find((mesh) => mesh.material?.isShadowMaterial);
  camera.position.fromArray(places[0].eye);
  camera.lookAt(...places[0].aim);
  const clearance = cartClearance();
  function sample(options) {
    const cycle = { ...day, ...options };
    update(camera, 5, cycle);
    const points = [];
    clearance({ x: 0, y: 13.75, z: 818 }, 10, cycle, (p) => points.push(p));
    return [crowd.near.length, crowd.distant.length, points.length];
  }
  const full = sample();
  assert.ok(full.every((n) => n > 0));
  const strength = () => shade.geometry.attributes.strength.array.slice(
    0, shade.geometry.drawRange.count * 4 / 6,
  );
  const lit = strength();
  assert.ok(lit.some((w) => w > 0));
  camera.userData.quality = { shadow: 0 };
  assert.deepEqual(sample(), full);
  assert.deepEqual(strength(), lit.filter((w) => w < 0));
  camera.userData.quality.shadow = 2048;
  assert.deepEqual(sample(), full);
  assert.deepEqual(strength(), lit);
  const { skeleton } = group.children.find((mesh) => mesh.isSkinnedMesh);
  skeleton.computeBoneTexture();
  assert.ok(skeleton.boneTexture && shade.geometry.drawRange.count);
  assert.deepEqual(sample({ people: 0 }), [0, 0, full[2]]);
  assert.equal(skeleton.boneTexture, null);
  assert.equal(shade.geometry.drawRange.count, 0);
  assert.ok(!group.visible && !shade.visible);
  assert.deepEqual(sample({ carriages: 0 }), [full[0], full[1], 0]);
  assert.ok(group.visible && shade.visible && shade.geometry.drawRange.count);
  assert.deepEqual(sample({ ships: 0 }), full);
});

test('兩種畫質都保留跟拍目標，收航、手動關閉或人口為零仍優先', () => {
  for (const [kind, seed] of [['fleet', 873], ['fleet', 6], ['freight', 0], ['racing', 51]]) {
    const featured = { [kind]: seed };
    for (const performance of [false, true]) {
      const cycle = { hour: 10, performance, featured, population: .01 };
      assert.ok(active(kind, seed, cycle));
      assert.ok(!active(kind, seed, { ...cycle, population: 0 }));
      assert.ok(!active(kind, seed, { ...cycle, hour: 0 }));
      assert.ok(!active(kind, seed, { ...cycle, ships: 0, carriages: 0 }));
    }
  }
});

test('效能船隊在同一條航線上移動，尾流在兩種模式來回切換後恢復', (t) => {
  const { camera, sea, sail } = port(t);
  camera.position.set(0, 6, 314);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  function sample(fast, time, hour = 10, density = .5) {
    const { total, ships } = resolvePopulation(density, {}, fast);
    camera.userData.quality = { performance: fast, percent: fast ? 0 : 50 };
    sail(camera, time, { hour, population: total, ships });
    return sea.wake.filter((v) => v.x < 9e4).map((v) => v.toArray());
  }
  const full = sample(false, 0);
  assert.ok(full.length > 4);
  const fast = sample(true, 0);
  assert.deepEqual(fast, full.slice(0, 4));
  assert.ok(sea.oars.every((v) => v.x === 9e4));
  assert.notDeepEqual(sample(true, 2), fast);
  assert.deepEqual(sample(false, 0), full);
  assert.ok(sea.oars.some((v) => v.x < 9e4));
  assert.deepEqual(sample(true, 0, 23), []);
  assert.deepEqual(sample(true, 0, 12, 0), []);
  assert.deepEqual(sample(true, 0), fast);
});

test('停航即清除船影、尾流與划槳水線，159 搭船仍保留自己的航程', (t) => {
  const { scene, camera, sea, sail } = port(t);
  camera.position.set(0, 6, 314);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  sail(camera, 0, { ...day, people: 0 });
  const afloat = () => sea.wake.filter((v) => v.x < 9e4).length;
  assert.ok(afloat() > 1 && sea.oars.some((v) => v.x < 9e4));
  const off = { ...day, ships: 0 };
  sail(camera, 0, off);
  assert.equal(afloat(), 0);
  assert.ok(sea.oars.every((v) => v.x === 9e4));
  assert.ok(sea.vesselForms.every((v) => v.z === 0));
  assert.ok(scene.getObjectByName('環港船隊').children.every((m) => m.isInstancedMesh));
  const { eye, aim, vessel } = places[158];
  camera.position.fromArray(eye);
  camera.lookAt(...aim);
  sea.passage.board();
  sea.passage.aboard = vessel;
  sea.follow(camera.position, vessel, 0, 1);
  assert.ok(camera.position.distanceTo(new THREE.Vector3(...eye)) > .1);
  camera.updateMatrixWorld();
  sail(camera, 1, off);
  assert.equal(afloat(), 1);
  assert.ok(sea.vesselForms[0].z > 0);
  sea.passage.aboard = null;
  sail(camera, 1, off);
  assert.equal(afloat(), 0);
  sail(camera, 1, day);
  assert.ok(afloat() > 1);
});
