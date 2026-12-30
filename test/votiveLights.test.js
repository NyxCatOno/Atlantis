import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import nightFires, { hearths } from '../src/nightFires.js';
import { skyTime } from '../src/day.js';
import { lampCenter } from '../src/fireShadows.js';
import { templeShadows, votiveFixtures, votiveLamps } from '../src/votiveLights.js';

function builder() {
  const bronze = new THREE.MeshStandardMaterial();
  const gold = new THREE.MeshStandardMaterial();
  return { batches: [], mats: { bronze, gold } };
}

test('主殿前後門、長廊和祭壇兩側的火盆互不重疊，中央通道保持暢通', () => {
  const lamps = votiveLamps();
  assert.equal(lamps.length, 70);
  assert.equal(lamps.filter((lamp) => lamp.row === 'hall').length, 10);
  assert.equal(lamps.filter((lamp) => lamp.row === 'gable').length, 8);
  const positions = new Set(lamps.map(({ x, y, z }) => [x, y, z].join()));
  assert.equal(positions.size, lamps.length);
  for (const { x, y, z, size, strength, row } of lamps) {
    assert.ok(Math.abs(x) >= 3.25 && Math.abs(x) < 25);
    assert.ok(y > 53 && y < 74 && size > 0 && strength > 0);
    assert.ok(lamps.some((p) => p.row === row && Math.abs(p.x + x) < 1e-8 && p.y === y && p.z === z));
  }
});

test('懸燈和簷燈的銅盤與火焰共用位置，懸桿接到天花板', () => {
  const scene = new THREE.Scene();
  const b = builder();
  const lamps = hearths(b);
  votiveFixtures(scene, lamps, b.mats);
  const [pendants, brackets] = scene.getObjectByName('主殿銅燈').children;
  const center = new THREE.Vector3();
  const transform = new THREE.Matrix4();
  const extra = lamps.filter((p) => p.row && !p.holder);
  assert.equal(pendants.count, 32);
  assert.equal(brackets.count + pendants.count, extra.length);
  for (const batch of [pendants, brackets]) {
    batch.geometry.computeBoundingBox();
    for (let i = 0; i < batch.count; i += 1) {
      batch.getMatrixAt(i, transform);
      center.setFromMatrixPosition(transform);
      const lamp = extra.find((p) => center.distanceToSquared(p) < .00001);
      assert.ok(lamp);
      if (batch === pendants) {
        assert.ok(center.y + batch.geometry.boundingBox.max.y > 68.73);
      } else {
        assert.equal(lamp.row, 'gable');
        const root = new THREE.Vector3(0, -.51, -3).applyMatrix4(transform);
        assert.ok(Math.abs(root.z + 21) < 49.5);
      }
    }
  }
});

test('日落前漸次點燈，天亮後淡出，殿內反射和遠景使用同一盞燈的亮度', () => {
  const scene = new THREE.Scene();
  const cover = {};
  const advance = nightFires(scene, builder(), undefined, cover);
  const fire = scene.getObjectByName('王城火焰');
  const camera = new THREE.PerspectiveCamera();
  assert.equal(cover.lampPhase, fire.material.uniforms.afterDark);
  assert.equal(cover.lampPhase, scene.userData.cityGlow.uniforms.afterDark);
  let previous = 0;
  for (let minute = 0; minute <= 180; minute += 1) {
    const hour = 16 + minute / 60;
    const evening = skyTime(hour);
    advance(camera, minute, evening);
    const level = cover.lampPhase.value;
    assert.ok(level >= previous && level - previous < .022);
    assert.ok(Math.abs(level - skyTime(24 - hour).lamplight) < 1e-12);
    if (hour === 16) assert.equal(level, 0);
    if (hour === 17.5) assert.ok(level > .3 && level < .6 && evening.night === 0);
    if (hour === 19) assert.equal(level, 1);
    previous = level;
  }
});

test('白天熄火，午夜從廣場和遠處俯瞰仍保有相同殿燈', () => {
  const scene = new THREE.Scene();
  const advance = nightFires(scene, builder());
  const group = scene.getObjectByName('夜間燈火');
  const fire = scene.getObjectByName('王城火焰');
  const camera = new THREE.PerspectiveCamera();
  for (const location of [[0, 52.75, 3], [6, 56, 98], [147, 128, 309]]) {
    camera.position.set(...location);
    advance(camera, 1, skyTime(9));
    assert.equal(group.visible, false);
    advance(camera, 2, skyTime(0));
    assert.equal(group.visible, true);
    assert.equal(fire.material.uniforms.afterDark.value, 1);
    assert.equal(fire.count, hearths(builder()).length);
  }
});

test('全殿七十八盞燈與實際燈心對齊，陰影槽位改派與清空都不殘留', () => {
  const lamps = hearths(builder()).filter((p) => p.row || p.y === 53.13);
  const centers = lamps.map((p) => lampCenter({ ...p, y: p.y + p.holder * .449 }));
  assert.equal(centers.length, 78);
  const { slots, update } = templeShadows();
  const lengths = [4, 8, 7, 4, 7, 5, 4].flatMap((n) => [n, n]);
  const unpack = () => lengths.flatMap((count, bank) => (
    Array.from({ length: count }, (_, i) => (slots[bank] >> (3 * i)) & 7)
  ));
  const lights = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0));
  centers.forEach(({ x, y, z }, index) => {
    const slot = index % lights.length;
    lights[slot].set(x, y, z, index % 2 ? 1 : -1);
    update(lights);
    const expected = centers.map((p) => {
      const first = lights.findIndex((l) => l.w && p.distanceToSquared(l) <= .008);
      return first === -1 ? lights.length : first;
    });
    assert.deepEqual(unpack(), expected);
  });
  lights.forEach((l) => { l.w = 0; });
  update(lights);
  assert.ok(unpack().every((slot) => slot === lights.length));
});
