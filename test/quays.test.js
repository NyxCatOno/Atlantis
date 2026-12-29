import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { shipSheds, waterfront } from '../src/seafront.js';
import { apron, footings, quayLimits, sandLevel, swimFloor, swimRoom, swimStep } from '../src/navigation.js';
import quayStone from '../src/quayStone.js';
import { grounds, shoals } from '../src/shoals.js';
import { places } from '../src/places.js';

test('逐一檢查碼頭、船塢、橋墩及木樁的水下實例從石座延伸到海床以下', () => {
  const root = new THREE.Group();
  const refresh = quayStone(root, () => {});
  const quays = footings.filter((p) => p.kind === 'quay');
  assert.equal(quays.length, waterfront.filter((p) => p.reach).length);
  assert.equal(footings.filter((p) => p.kind === 'shed').length, shipSheds.length * 3);
  const tiles = new Map();
  for (const p of footings) {
    if (p.kind === 'deck') continue;
    assert.equal(swimRoom(p.x, p.z), false);
    const key = [Math.round(p.x / 16) * 16, Math.round(p.z / 16) * 16].join(',');
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(p);
  }
  const matrix = new THREE.Matrix4();
  for (const [id, group] of tiles) {
    refresh(...id.split(',').map(Number));
    group.forEach((p) => {
      const mesh = root.getObjectByName(p.kind === 'pile' ? '棧橋木樁' : '沉箱石心');
      let found = false;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, matrix);
        const m = matrix.elements;
        if (Math.hypot(m[12] - p.x, m[14] - p.z) > .002) continue;
        assert.ok(m[13] - .5 * m[5] < sandLevel(p.x, p.z) - .9);
        assert.ok(Math.abs(m[13] + .5 * m[5] - p.top) < .002);
        found = true;
        break;
      }
      assert.ok(found, p.kind + ' ' + id);
    });
  }
});

test('俯衝停在石階或棧板上，水下能從木樁間穿行，不能上浮穿過棧板', () => {
  for (const p of footings) {
    if (p.kind === 'deck') {
      assert.ok(swimRoom(p.x, p.z));
      assert.ok(quayLimits(p.x, p.z, 9)[0] > p.deck + .4);
      assert.ok(quayLimits(p.x, p.z, -3)[1] < p.top - .3);
    }
    if (p.kind === 'quay') {
      assert.ok(quayLimits(p.x, p.z, 14)[0] > p.deck + .4);
      const x = p.x - p.sin * (p.halfD - 1.9);
      const z = p.z - p.cos * (p.halfD - 1.9);
      assert.ok(quayLimits(x, z, 14)[0] > 9);
      const rocky = apron(p).find((r) => r.h > .61 && swimRoom(r.x, r.z));
      if (rocky) assert.ok(swimFloor(rocky.x, rocky.z) > rocky.y + rocky.h + .4);
    }
  }
  const pos = { x: 0, z: 290 };
  swimStep(pos, 30, 0);
  assert.ok(pos.x > 3.9 && pos.x < 5);
  swimStep(pos, 0, 10);
  swimStep(pos, 30, 0);
  assert.ok(pos.x > 33);
  for (const { eye: [x, y, z] } of places.filter((p) => p.eye[1] < 0)) {
    assert.ok(swimRoom(x, z) && y >= swimFloor(x, z));
  }
});

test('魚群轉彎與扭身時，實際繪製的魚身留在碼頭、船塢和橋墩外', () => {
  const scene = new THREE.Group();
  const move = shoals(scene);
  const camera = new THREE.PerspectiveCamera();
  const schools = grounds();
  assert.ok(schools.reduce((n, p) => n + p.count, 0) >= 145743);
  let samples = 0;
  for (const p of footings) {
    if (!['quay', 'shed', 'pier', 'gate', 'landing'].includes(p.kind)) continue;
    camera.position.set(p.x + (p.halfW + 9) * p.cos + p.halfD * p.sin, -4.5,
      p.z - (p.halfW + 9) * p.sin + p.halfD * p.cos);
    camera.lookAt(p.x, -4.5, p.z);
    for (const t of [0, 6.1, 19.4]) {
      move(camera, t);
      for (const mesh of scene.children) {
        const a = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count * 16; i += 16) {
          const x = a[i + 12];
          const y = a[i + 13];
          const z = a[i + 14];
          const r = .6 * Math.hypot(a[i], a[i + 1], a[i + 2]);
          assert.ok(swimRoom(x + r, z) && swimRoom(x - r, z));
          assert.ok(swimRoom(x, z + r) && swimRoom(x, z - r));
          assert.ok(y - r > sandLevel(x, z) + .9);
          samples += 1;
        }
      }
    }
  }
  assert.ok(samples > 10000);
});
