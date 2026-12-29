import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { resolveBudget } from '../src/advancedSettings.js';
import breakerVolume from '../src/breakerVolume.js';
import caustics from '../src/caustics.js';
import flowerbeds from '../src/flowerbeds.js';
import groundCover from '../src/groundCover.js';
import impactField from '../src/impactField.js';
import { canopy } from '../src/innerCanopy.js';
import outerBranches from '../src/outerBranches.js';
import reflection from '../src/reflection.js';
import refraction from '../src/refraction.js';
import { waterMirror } from '../src/sea.js';
import { nearSpray, spray, updateSpray } from '../src/surf.js';
import visibility from '../src/visibility.js';

function recorder() {
  return {
    target: null, draws: 0, shadowMap: {}, xr: {}, autoClear: true,
    state: { buffers: { depth: { setMask() {} } } },
    extensions: { has: () => true },
    getRenderTarget() { return this.target; },
    setRenderTarget(target) { this.target = target; },
    render() { this.draws += 1; },
    getClearColor() {}, setClearColor() {}, getClearAlpha() { return 1; }, clear() {},
  };
}

test('Grass and flowers release their draws only once and repopulate at a fixed eye', () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 12.53, 0);
  const scene = new THREE.Scene();
  const grass = new THREE.MeshStandardMaterial();
  const bed = new THREE.InstancedMesh(new THREE.BoxGeometry(), grass, 1);
  bed.setMatrixAt(0, new THREE.Matrix4().makeScale(6, .1, 22).setPosition(0, 12, -13));
  const grasses = groundCover({ scene, batches: [bed], mats: { grass } });
  const plants = flowerbeds({ geometry: new THREE.PlaneGeometry(), mat: grass });
  for (let i = 0; i < 22; i += 1) plants.plant(3, 0, 12, -1 + .03 * i, 0, 1, 1);
  const flowers = plants.install(scene);
  const lawn = scene.getObjectByName('樹下短草');
  const buds = scene.getObjectByName('御苑與港岸花草');
  let freed = 0;
  lawn.children[0].geometry.addEventListener('dispose', () => { freed += 1; });
  function show(flora, count) {
    camera.userData.quality = resolveBudget(0, { flora });
    flowers(camera);
    grasses(camera);
    assert.equal(lawn.visible, flora !== 0);
    assert.equal(buds.visible, flora !== 0);
    const detail = buds.children.filter((mesh) => mesh.name === 'Leaf and petal detail');
    assert.equal(detail.reduce((n, mesh) => n + mesh.count, 0), count);
    return lawn.children.reduce((n, mesh) => n + mesh.count, 0);
  }
  const full = show(100, 18);
  assert.ok(full > show(50, 10));
  assert.equal(show(0, 0), 0);
  show(0, 0);
  assert.equal(freed, 1);
  assert.equal(show(100, 18), full);
  assert.ok(show(undefined, 0) > 0);
});

test('Simple canopy switches to the distant crown and releases close branches independently of the preset', () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 6, 0);
  const scene = new THREE.Scene();
  const leaves = Array.from({ length: 12 }, (_, i) => {
    const geo = new THREE.PlaneGeometry(.2, .2, 2, 2).translate(.03 * i, .5, 0);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(27).fill(1), 3));
    return geo;
  });
  const crown = canopy(leaves, 'olive');
  const tree = new THREE.InstancedMesh(crown, undefined, 9);
  for (let i = 0; i < 9; i += 1) {
    tree.setMatrixAt(i, new THREE.Matrix4().makeScale(6, 10, 6).setPosition(i, 0, -4));
  }
  tree.computeBoundingSphere();
  scene.add(tree);
  const update = visibility(scene);
  let released = false;
  function show(value) {
    camera.userData.quality = resolveBudget(0, { canopy: value });
    update(camera.position, camera.fov, 0, camera);
    return scene.getObjectByName('Leaf tips');
  }
  const tips = show(100);
  assert.equal(tips.count, 8);
  tips.geometry.addEventListener('dispose', () => { released = true; });
  assert.equal(show(0), undefined);
  assert.equal(released, true);
  assert.equal(tree.geometry, crown.userData.distant);
  assert.equal(show(50).count, 4);
  assert.equal(tree.geometry, crown);

  const outer = new THREE.Scene();
  const branches = outerBranches(outer);
  const source = new THREE.InstancedMesh(new THREE.PlaneGeometry(), undefined, 1);
  source.material.userData.groveRange = { value: 0 };
  source.setMatrixAt(0, new THREE.Matrix4().makeScale(6, 10, 6).setPosition(0, 0, -50));
  source.setColorAt(0, new THREE.Color(0xffffff));
  branches.add(source);
  branches.update(camera.position, 0);
  assert.equal(outer.children.length, 1);
  branches.update(camera.position, 0, true);
  assert.equal(outer.children.length, 0);
  assert.ok(source.material.userData.groveRange.value < 0);
  branches.update(camera.position, 0);
  assert.equal(outer.children.length, 1);
});

test('Water overrides control spray and 3D grid dimensions, including release and cold restart', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(154.97, .79, 6386.76);
  const draw = breakerVolume(scene, { time: { value: 1 } });
  const renderer = recorder();
  const mesh = scene.getObjectByName('Breaking water');
  const { dim, bed, fluid, net } = mesh.material.uniforms;
  for (const [preset, water, cells] of [[0, 50, 48], [0, 100, 64], [100, 0, 0], [0, 100, 64]]) {
    camera.userData.quality = resolveBudget(preset, { water });
    renderer.draws = 0;
    draw(renderer, camera, true);
    assert.equal(nearSpray(camera, true), cells > 0);
    assert.equal(mesh.visible, cells > 0);
    assert.equal(renderer.draws > 0, cells > 0);
    if (cells) assert.deepEqual(dim.value.toArray(), [cells, cells / 2, cells]);
    else for (const uniform of [bed, fluid, net]) assert.equal(uniform.value.renderTarget.width, 1);
  }
});

test('Repeated Full to Basic switches free spray geometry, collision tables and contact targets', () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(154.62, 1.39, 6387.6);
  const uniforms = { time: { value: .28 } };
  const group = spray(uniforms);
  const contacts = impactField(group, uniforms);
  const renderer = recorder();
  const field = uniforms.dropField.value.renderTarget;
  const { collisionTable } = group.userData.encounters.uniforms;
  let releases = 0;
  let archives = 0;
  group.children[1].children[1].geometry.addEventListener('dispose', () => { releases += 1; });
  function draw(water) {
    camera.userData.quality = resolveBudget(water ? 0 : 100, { water });
    updateSpray(group, camera, true);
    contacts(renderer, camera);
  }
  for (let i = 1; i <= 3; i += 1) {
    draw(100);
    assert.equal(renderer.draws, i);
    assert.equal(field.width, 1024);
    collisionTable.value.addEventListener('dispose', () => { archives += 1; });
    draw(0);
    draw(0);
    assert.equal(group.visible, false);
    assert.equal(collisionTable.value, null);
    assert.equal(field.width, 1);
    assert.equal(archives, i);
    assert.equal(releases, i);
  }
});

test('Basic water retires refraction and caustics, then restores both at the original time', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, 300);
  const renderer = recorder();
  const pool = new THREE.Group();
  pool.name = '水下世界';
  scene.add(pool);
  const uniforms = { nightLight: { value: 0 }, sunDirection: { value: new THREE.Vector3(0, 1, 0) } };
  const light = caustics(true, uniforms.sunDirection, uniforms.nightLight);
  const lens = refraction(scene, true, uniforms, light.uniforms);
  lens.prepare();
  function draw(water, expected) {
    camera.userData.quality = resolveBudget(100, { water }, true);
    renderer.draws = 0;
    lens.update(camera, true);
    light.update(renderer, 10, true, water);
    lens.draw(renderer, camera, 10);
    assert.equal(renderer.draws, expected);
    assert.equal(pool.userData.throughSurface, water > 0);
    assert.equal(uniforms.below.value.renderTarget.width, { 0: 1, 50: 608, 100: 1152 }[water]);
    assert.equal(light.uniforms.lightSheet.value.renderTarget.width, { 0: 1, 50: 320, 100: 512 }[water]);
  }
  draw(100, 2);
  draw(0, 0);
  draw(50, 2);
  draw(50, 0);
  camera.userData.settingsRevision = 1;
  draw(50, 1);
  for (let i = 0; i < 3; i += 1) {
    draw(0, 0);
    draw(100, 2);
  }
});

test('Sea and temple mirrors release both targets, redraw after changes, and preserve legacy low presets', () => {
  const scene = new THREE.Scene();
  scene.userData.withSilhouettes = (draw) => draw();
  const renderer = recorder();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 53, -21);
  camera.updateMatrixWorld();
  const water = new Water(new THREE.PlaneGeometry());
  water.rotation.x = -Math.PI / 2;
  water.updateMatrixWorld();
  const { uniforms } = water.material;
  uniforms.mirrorsEnabled = { value: true };
  const sea = waterMirror(water, { update() {} }, false, {});
  const floor = reflection(renderer, scene, false);
  const ocean = uniforms.mirrorSampler.value.renderTarget;
  function draw(mirror, expected) {
    camera.userData.quality = resolveBudget(0, { mirror });
    renderer.draws = 0;
    floor.refresh(camera, 'paused');
    sea(renderer, scene, camera);
    assert.equal(renderer.draws, expected);
    assert.equal(uniforms.mirrorsEnabled.value, Boolean(mirror));
    assert.equal(ocean.width, mirror ? 1280 * mirror / 100 : 1);
    return floor.uniforms.polishedMap.value?.renderTarget;
  }
  const hall = draw(100, 2);
  assert.equal(hall.width, 768);
  draw(100, 0);
  camera.userData.settingsRevision = 1;
  draw(100, 2);
  assert.equal(draw(0, 0), undefined);
  assert.equal(hall.width, 1);
  assert.equal(draw(50, 2).width, 384);
  assert.equal(draw(undefined, 1).width, 768);
  for (let i = 0; i < 3; i += 1) {
    assert.equal(draw(0, 0), undefined);
    assert.equal(draw(100, 2).width, 768);
  }
});
