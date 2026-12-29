import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import shipyard, { riggingMaterials } from '../src/shipyard.js';
import { rigVertex, settings } from '../src/sailTrim.js';
import movingDepth from '../src/movingDepth.js';

const materials = { planks: new THREE.MeshStandardMaterial(), sail: new THREE.MeshStandardMaterial() };

// 以實際量化後的繫點重建幾何，檢查所有船籍的極值與帆腳索，不需 WebGL。
function trimmed({ position, rigTie }, i, [yaw, rake, reef, lift]) {
  const x = rigTie.getX(i) * .001;
  const y = rigTie.getY(i) * .001;
  const z = rigTie.getZ(i) * .001;
  const weight = rigTie.getW(i) * .001;
  const amount = reef + lift * THREE.MathUtils.clamp(x * .29, -1, 1);
  const drop = .95 * reef ** 2 + Math.abs(rake) * 1.1;
  const gap = Math.abs(x * 1.173 - Math.floor(x * 1.173 + .5));
  const fold = 4 * gap * (1 - gap) * amount ** 2 * THREE.MathUtils.smoothstep(-y, .1, 2.3);
  const depth = z * (1 - .89 * amount) + .081 * fold;
  const c = Math.sqrt(1 - yaw ** 2);
  return new THREE.Vector3(
    position.getX(i) + weight * (x * (c - 1) + yaw * depth),
    position.getY(i) + weight * (-y * amount + rake * x - drop - .303 * fold),
    position.getZ(i) + weight * (depth * c - yaw * x - z),
  );
}

function checkRig(type, detailed) {
  const group = shipyard(type, materials, detailed);
  const [sail, hull] = group.children.map((m) => m.geometry.attributes);
  const corners = [];
  const ropes = [];
  const fittings = [];
  for (let i = 0; i < hull.position.count; i += 1) {
    const w = hull.rigTie.getW(i);
    if (w === 0) continue;
    assert.ok(hull.position.getY(i) > 1.17, '只能移動帆桁和上方索具');
    fittings.push(i);
    if (w === 1000 && hull.uv.getX(i) === 0) ropes.push(i);
  }
  for (let i = 0; i < sail.position.count; i += 1) {
    const u = sail.uv.getX(i);
    assert.equal(sail.rigTie.getW(i), u <= 1 ? 1000 : 0);
    if ((u === 0 || u === 1) && sail.uv.getY(i) === 0) corners.push(i);
  }
  assert.equal(corners.length, 2);
  const heights = [];
  const at = settings.map((plan) => {
    const edge = corners.map((id) => trimmed(sail, id, plan));
    const box = new THREE.Box3();
    for (let i = 0; i < sail.position.count; i += 1) {
      if (sail.uv.getX(i) > 1) continue;
      box.expandByPoint(trimmed(sail, i, plan));
    }
    assert.ok(box.min.y > 2.38, '帆腳必須高過水手');
    heights.push(box.max.y - box.min.y);
    for (const i of fittings) box.expandByPoint(trimmed(hull, i, plan));
    assert.ok(box.max.y <= (type === 2 ? 6.7 : 7.81), '不可超出桅頂');
    const width = type === 2 ? 3.37 : 4.28;
    assert.ok(Math.max(-box.min.x, box.max.x) <= width, '不可超出原桁寬');
    const pins = ropes.map((i) => trimmed(hull, i, plan));
    for (const corner of edge) {
      assert.ok(pins.some((p) => p.distanceTo(corner) < .026), '帆腳與繩索須相接');
    }
    return edge;
  });
  assert.ok(Math.max(...heights) > 2.5 * Math.min(...heights));
  return at;
}

test('四款船各有多種帆高及斜桁，三十二個船籍貼合帆腳、不穿橋面，切換遠近帆角不跳動', () => {
  assert.equal(settings.length, 32);
  for (const type of [0, 1, 2, 3]) {
    const far = checkRig(type, false);
    const close = checkRig(type, true);
    far.forEach((ends, i) => ends.forEach((p, k) => assert.ok(p.distanceTo(close[i][k]) < .001)));
    const dock = shipyard(type, materials, true, true, true);
    for (const mesh of dock.children) assert.ok(mesh.geometry.attributes.rigTie.array.every((v) => !v));
  }
});

test('移動陰影與船體共用收帆程式，船身與帆面一致使用外海淡出遮罩', (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const { planks, sail } = riggingMaterials({ value: 1 });
  for (const mat of [planks, sail]) {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    mat.onBeforeCompile(shader);
    assert.ok(shader.vertexShader.includes(rigVertex));
    assert.ok(shader.vertexShader.includes('setRig(fitted,objectNormal,owner)'));
    assert.ok(shader.fragmentShader.includes('void main() {\n seaFade();'));
  }
  assert.ok(movingDepth().vertexShader.includes(rigVertex));
});

test('The head of the mainsail sits on the yard at every lashing and sags between them', () => {
  for (const type of [0, 1, 2, 3]) {
    const ship = shipyard(type, materials, true);
    const { uv, position } = ship.children[0].geometry.attributes;
    const pins = [];
    const loose = [];
    for (let i = 0; i < uv.count; i += 1) {
      if (uv.getY(i) !== 1 || uv.getX(i) > 1) continue;
      const u = uv.getX(i) * 12;
      if (Math.abs(u - Math.round(u)) < 1e-5) pins.push(position.getY(i));
      if (Math.abs(u - Math.floor(u) - .5) < 1e-5) loose.push(position.getY(i));
    }
    assert.equal(pins.length, 13);
    assert.equal(loose.length, 12);
    assert.equal(Math.max(...pins), Math.min(...pins));
    const sag = loose.map((y) => pins[0] - y);
    assert.ok(sag.every((depth) => depth > .03 && depth < .062));
    assert.ok(Math.max(...sag) - Math.min(...sag) > .02);
  }
});

test('The rig, its depth pass and hull reflections use the same wave clock', (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const time = { value: 9 };
  const { planks, sail } = riggingMaterials(time);
  const hull = { ...THREE.ShaderLib.standard, uniforms: {} };
  const linen = { ...THREE.ShaderLib.standard, uniforms: {} };
  planks.onBeforeCompile(hull);
  sail.onBeforeCompile(linen);
  assert.equal(hull.uniforms.washTime, time);
  assert.equal(linen.uniforms.clock, time);
  const pass = movingDepth();
  pass.onBeforeRender(null, null, null, null, { material: sail });
  assert.equal(pass.uniforms.clock.value, time.value);
  time.value = 17.1;
  pass.onBeforeRender(null, null, null, null, { material: sail });
  assert.equal(pass.uniforms.clock.value, hull.uniforms.washTime.value);
  assert.equal(pass.uniforms.clock.value, linen.uniforms.clock.value);
  assert.equal(pass.uniforms.hasSail.value, true);
  pass.onBeforeRender(null, null, null, null, { material: planks });
  assert.equal(pass.uniforms.hasSail.value, false);
});
