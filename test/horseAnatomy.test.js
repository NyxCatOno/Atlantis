import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import steed, { horse } from '../src/steed.js';
import coat from '../src/horseCoat.js';
import { finish } from '../src/saddlery.js';

test('步行和快步時，眼瞼、角膜和鼻孔均與頭骨同步', () => {
  const high = horse(false);
  const { position, normal, craft, skinIndex, skinWeight } = high.attributes;
  const detail = new Map();
  for (let i = 0; i < craft.count; i += 1) {
    const kind = craft.getZ(i);
    if (kind >= 0) continue;
    assert.equal(skinIndex.getX(i), 1);
    assert.equal(skinWeight.getX(i), 1);
    const n = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
    assert.ok(Math.abs(n - 1) < 1e-5);
    detail.set([kind, Math.sign(position.getX(i))].join(), i);
  }
  assert.equal(detail.size, 6);
  const point = new THREE.Vector3();
  const bit = new THREE.Vector3(0, 1.615, 1.245);
  for (const trot of [true, false]) {
    const model = steed(2, trot, () => ({}), () => new THREE.Group());
    const mesh = model.group.children[0];
    for (let i = 0; i < 12; i += 1) {
      model.animate(i * .217, true, true);
      assert.equal(mesh.geometry, high);
      mesh.updateMatrixWorld(true);
      for (const j of detail.values()) {
        point.fromBufferAttribute(position, j);
        const distance = point.distanceTo(bit);
        mesh.applyBoneTransform(j, point);
        assert.ok(Math.abs(point.distanceTo(model.bit) - distance) < 1e-5);
      }
    }
    model.animate(5, false, true);
    assert.equal(mesh.geometry, horse(true));
  }
});

test('馬身和臉部共用既有紋理與單一網格，近景仍使用十六位索引', () => {
  const material = coat(0x9e5432);
  assert.equal(material.map, finish().map);
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.deepEqual(Object.keys(shader.uniforms), ['pigment']);
  assert.ok(horse(false).index.array instanceof Uint16Array);
  assert.equal(horse(false).groups.length, 0);
  assert.ok(horse(false).index.count / 3 < 100000);
  assert.ok(horse(true).index.count / 3 < 7500);
});

test('常步四拍與快步對角著地時蹄底鎖地，承重時球節下沉而蹄壁不變形', () => {
  const point = new THREE.Vector3();
  for (const trot of [false, true]) {
    const model = steed(0, trot, () => ({}), () => new THREE.Group());
    const mesh = model.group.children[0];
    const cycle = trot ? 2.19 : 1.447;
    const stance = trot ? .414 : .601;
    const { position, skinIndex, skinWeight, craft } = horse(false).attributes;
    const soles = [];
    for (let i = 0; i < position.count; i += 1) {
      if (craft.getZ(i) === 8) soles.push(i);
    }
    assert.ok(soles.length > 1000);
    for (let frame = 0; frame <= 160; frame += 1) {
      const phase = frame / 160;
      model.animate(cycle * phase, true, true);
      mesh.updateMatrixWorld(true);
      for (const i of soles) {
        const leg = skinIndex.getW(i) - 19;
        assert.equal(skinWeight.getW(i), 1);
        const start = leg < 2 ? 0 : (trot ? .5 : .235);
        const beat = (phase + .5 * (leg % 2) + start) % 1;
        point.fromBufferAttribute(position, i);
        mesh.applyBoneTransform(i, point);
        assert.ok(point.y >= 0);
        if (beat <= stance) {
          assert.ok(Math.abs(point.y - position.getY(i)) < 1e-6);
          assert.ok(Math.abs(point.z + beat * cycle - position.getZ(i) - stance * cycle / 2) < 1e-6);
        }
      }
    }
    model.animate(cycle * stance / 2, true, true);
    const { bones } = mesh.skeleton;
    const ankle = point.set(-.141, .16, .571).applyMatrix4(bones[6].matrix);
    assert.ok(ankle.y < .154 && ankle.y > .13);
    const pose = bones.map((joint) => joint.matrix.toArray());
    model.animate(831.52, false, false);
    model.animate(cycle * stance / 2, true, true);
    assert.deepEqual(bones.map((joint) => joint.matrix.toArray()), pose);
  }
});
