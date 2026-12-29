import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { citizenBody, outlines } from '../src/people.js';
import { costume } from '../src/chiton.js';
import { identity } from '../src/identity.js';

const bytes = (name) => Uint8Array.from(readFileSync(new URL('../src/' + name, import.meta.url))).buffer;
const heads = bytes('people.bin');
const faces = bytes('visages.bin');
const shade = bytes('portraitShade.bin');
const shapes = outlines(heads, faces, shade);

test('臉部資料與人物頭型的頂點數相符，拒絕截斷的位移表', () => {
  assert.throws(() => outlines(heads, faces.slice(0, -3)), /portrait/);
  for (const { face } of shapes) {
    assert.equal(face.blends.length, 8);
    for (const occlusion of face.shadows.values()) {
      assert.equal(occlusion.length, face.points.length / 10);
      assert.ok(occlusion.some((v) => v > 123));
      assert.ok(occlusion.some((v) => v < 12));
    }
    for (const offsets of face.blends) assert.equal(offsets.length, face.points.length * 3 / 10);
  }
});

test('48 款造型在毫米尺度上有不同的臉部幾何，眼睛沒有被眉骨遮住', () => {
  const signatures = new Set();
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, 0, -1);
  for (let i = 0; i < 48; i += 1) {
    const style = costume(i);
    const { face, eye } = shapes[style.type];
    const body = citizenBody(style, shapes);
    const { position, surface, skinWeight } = body.attributes;
    const mesh = new THREE.Mesh(body, material);
    const sample = [];
    for (let j = 0; j < face.points.length / 10; j += 13) {
      const z = position.getZ(j);
      if (z > .052) sample.push(Math.round(z * 1000));
    }
    signatures.add(sample.join('/'));
    for (const side of [-1, 1]) {
      ray.ray.origin.set(side * eye, 1.626, .19);
      const [hit] = ray.intersectObject(mesh);
      assert.equal(surface.getX(hit.face.a), 7, 'eye ' + side + ', model ' + i);
    }
    assert.ok(position.array.every(Number.isFinite));
    const weights = skinWeight.array;
    for (let j = 0; j < weights.length; j += 4) {
      assert.equal(weights[j] + weights[j + 1] + weights[j + 2] + weights[j + 3], 65535);
    }
    body.dispose();
  }
  material.dispose();
  assert.equal(signatures.size, 48);
});

test('重用同一套衣服時保留每個人的五官、膚色、髮色與皺紋參數', () => {
  const outfit = costume(23);
  const first = identity(88, outfit);
  const next = identity(136, outfit);
  assert.deepEqual(first, identity(88, outfit));
  for (const name of ['profile', 'skin', 'traits', 'body']) assert.notDeepEqual(first[name], next[name]);
});
