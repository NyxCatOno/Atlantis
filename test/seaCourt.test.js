import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { niches, procession, riders } from '../src/nereids.js';
import createBuilder from '../src/builder.js';
import visibility from '../src/visibility.js';

test('每位海仙女配一隻海豚，兩側各五十組，遠近模型不重複顯示', async () => {
  const bytes = await readFile(new URL('../public/sculpture/sea.glb', import.meta.url));
  const source = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(source, '');
  const figures = riders(gltf.scene);
  for (const geometry of figures) {
    for (const model of [geometry, geometry.refine()]) {
      const { position, normal, color } = model.attributes;
      assert.equal(position.count, color.count);
      const n = new THREE.Vector3();
      for (let i = 0; i < normal.count; i += 1) {
        assert.ok(n.fromBufferAttribute(normal, i).lengthSq() > .95);
      }
    }
  }
  const scene = new THREE.Scene();
  const palette = Object.fromEntries(['gold', 'bronze', 'teal', 'copper'].map((key) => [
    key, new THREE.MeshStandardMaterial({ name: key }),
  ]));
  const original = globalThis.document;
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const ctx = new Proxy({ createImageData: pixels, getImageData: (x, y, w, h) => pixels(w, h) }, {
    get: (obj, key) => obj[key] ?? (() => ctx),
  });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  let builder;
  try {
    builder = createBuilder(scene, palette);
  } finally {
    if (original) globalThis.document = original;
    else delete globalThis.document;
  }
  procession(builder, figures);
  builder.flush();
  const update = visibility(scene);
  for (const z of [5, -7, -26, -45, 6]) {
    update(new THREE.Vector3(0, 52.75, z), 51);
    const mounted = new Map();
    const matrix = new THREE.Matrix4();
    for (const mesh of scene.children) {
      if (!mesh.visible) continue;
      const isRider = mesh.material.name === 'nereid';
      if (!isRider && mesh.material.name !== '海豚眼鑲石') continue;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, matrix);
        const [px, py, pz] = matrix.elements.slice(12, 15);
        const bay = niches.find((o) => Math.hypot(o.x - px, o.z - pz) < .08);
        assert.ok(bay);
        const tier = Math.round((py - 51.895) / 2.471);
        assert.ok(tier >= 0 && tier < bay.levels);
        const key = [bay.side, bay.bay, tier].join('/');
        const tally = mounted.get(key) ?? [0, 0];
        tally[Number(isRider)] += 1;
        mounted.set(key, tally);
      }
    }
    assert.equal(mounted.size, 100);
    const left = [...mounted.keys()].filter((id) => id.startsWith('-1/'));
    assert.equal(left.length, 50);
    for (const tally of mounted.values()) assert.deepEqual(tally, [1, 1]);
  }
});

test('三個光照範圍都有互不相同的白晝和斜陽資料', async () => {
  for (const [name, size] of [['hall', 38 * 20 * 80], ['island', 108 * 15 * 108], ['rings', 184 * 6 * 184]]) {
    const field = await readFile(new URL('../public/light/' + name + '.bin', import.meta.url));
    assert.equal(field.length, size * 8);
    const day = field.subarray(0, size * 4);
    const dusk = field.subarray(size * 4);
    assert.ok(!day.equals(dusk));
    assert.ok(day.some((v) => v > 60) && dusk.some((v) => v > 60));
  }
});
