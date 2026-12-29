import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { identity, streetDye } from '../src/identity.js';
import { costume } from '../src/chiton.js';
import streetView from '../src/streetView.js';
import processionLight from '../src/processionLight.js';
import windowLight from '../src/windowLight.js';
import shoreLights from '../src/shoreLights.js';
import { waterfront, shipSheds } from '../src/seafront.js';

test('住宅街超過骨架上限仍保留遠景人物，同一人只畫一次，午夜不殘留', () => {
  const actors = Array.from({ length: 300 }, (_, i) => ({
    position: { x: 1510, y: 12, z: i - 360 }, activity: 'street', arrival: i,
  }));
  const { update, near, distant } = streetView(actors, 20);
  const camera = new THREE.PerspectiveCamera(54, 1.7, .1, 3000);
  camera.position.set(1510, 13.75, 0);
  update(camera, 13, { hour: 11 });
  assert.equal(near.length, 20);
  assert.equal(distant.length, 280);
  assert.equal(new Set([...near, ...distant]).size, 300);
  assert.equal(near[0], actors.at(-1));
  update(camera, 13, { hour: 0 });
  assert.equal(near.length + distant.length, 0);
  camera.rotation.y = Math.PI;
  update(camera, 13, { hour: 11 });
  assert.equal(near.length + distant.length, 0);
});

test('衣料在前後景之間保留同一個人的顏色', () => {
  for (let i = 0; i < 48; i += 1) {
    const dress = costume(i);
    const seed = 3 + i * 113;
    const near = identity(seed, dress).base;
    const far = streetDye(seed, dress);
    assert.ok(Math.abs(dress.base.r * near.x - far.r) < 1e-8);
    assert.ok(Math.abs(dress.base.g * near.y - far.g) < 1e-8);
    assert.ok(Math.abs(dress.base.b * near.z - far.b) < 1e-8);
  }
});

test('橋燈在分區接縫兩邊持續照亮地面，各個碼頭及船塢有獨立燈具', () => {
  const lamps = [270, 290, 310, 330].map((z) => ({
    x: 7.98, y: 13.83, z, strength: 8.7, size: .88,
  }));
  const fire = processionLight(lamps);
  fire.update(4, 1);
  const { torchReach, torchPos } = fire.uniforms;
  for (let z = 250; z < 350; z += .47) {
    const bounds = torchReach.value[Math.floor(z / 40)];
    const [start, end] = z % 40 < 20 ? [bounds.x, bounds.y] : [bounds.z, bounds.w];
    torchPos.value.forEach((p, index) => {
      if (Math.abs(p.z - z) < 18) assert.ok(p.w > 0 && start <= index && end > index);
    });
  }
  const lights = shoreLights();
  assert.equal(lights.filter((p) => p.y === 2.265).length, waterfront.filter((p) => p.reach).length);
  assert.equal(lights.filter((p) => p.y === 2.495).length, shipSheds.length * 2);
  assert.equal(lights.filter((p) => p.y === 1.89).length, shipSheds.filter((p) => p.length === 26).length);
});

test('雙泉的八座噴泉兩側各一盞燈，底座落在池緣正中', () => {
  const lamps = shoreLights().filter((p) => p.y === 21.885);
  assert.equal(lamps.length, 16);
  for (const center of [-135.5, 135.5]) {
    for (const z of [49, 69, 89, 109]) {
      const pair = lamps.filter((p) => p.z === z && p.x * center > 0);
      assert.deepEqual(pair.map((p) => p.x - center).sort((a, b) => a - b), [-7.5, 7.5]);
    }
  }
});

test('開窗時只從立面外側取光，住宅熄燈後移除光暈', () => {
  const room = windowLight();
  room.add(new THREE.Matrix4().makeTranslation(0, 16, 0));
  const eye = new THREE.Vector3(0, 13, 4);
  const count = room.uniforms.roomCount;
  room.update(eye, 1, 0, 2);
  assert.equal(count.value, 1);
  room.update(eye, 1, 1, 2);
  assert.equal(count.value, 0);
  eye.z = -4;
  room.update(eye, 1, 0, 2);
  assert.equal(count.value, 0);
});
