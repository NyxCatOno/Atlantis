import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { shadowStarts } from '../src/fireShadows.js';
import { illumination } from '../src/hearth.js';

test('近燈搜尋保留槽位的浮點邊界與候選順序，空槽不遮擋', () => {
  const starts = new Int32Array(16);
  const lights = [0, .103, .08, 3, 4, 5].map((z, i) => new THREE.Vector4(5330, 53, z, i ? -1 : 0));
  const sources = [0, 3, 22].map((z) => new THREE.Vector4(5330, 53, z, 1));
  shadowStarts(sources, sources.length, lights, starts);
  assert.deepEqual(Array.from(starts.slice(0, 3)), [1, 3, 6]);
  lights[1].w = 0;
  shadowStarts(sources, sources.length, lights, starts);
  assert.equal(starts[0], 2);
});

test('石材只略過另有照明的殿燈，前十六名不遞補且移動角色仍收到全數燈光', () => {
  const scene = new THREE.Scene();
  const lamps = Array.from({ length: 19 }, (_, i) => ({
    x: i, y: 53, z: -4, size: 1, strength: 4, row: i % 2 === 0,
  }));
  const advance = illumination(scene, { mats: {}, batches: [] },
    { asleep: { value: 0 } }, lamps, { uniforms: {}, update() {} });
  const compile = (fragmentShader) => {
    const mat = new THREE.MeshStandardMaterial();
    scene.userData.lightPedestrian(mat);
    const shader = { uniforms: {}, fragmentShader };
    mat.onBeforeCompile(shader);
    return shader.uniforms;
  };
  const stone = compile('vStone');
  const actor = compile('other');
  advance(lamps, new THREE.Vector3(0, 53, -4), 1, 1);
  scene.userData.indexFireShadows([new THREE.Vector4(3, 53.39, -4, 1)]);
  assert.equal(actor.coalCount.value, 16);
  assert.equal(stone.coalCount.value, 8);
  assert.deepEqual(stone.coals.value.slice(0, 8).map((s) => s.x), [1, 3, 5, 7, 9, 11, 13, 15]);
  assert.equal(stone.coalSlots.value[1], 0);
  assert.equal(actor.coalSlots.value[3], 0);
  advance(lamps, new THREE.Vector3(), 2, 0);
  assert.equal(actor.coalCount.value, 0);
  assert.equal(stone.coalCount.value, 0);
});
