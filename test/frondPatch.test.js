import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { frondPattern, patchCost, unfold } from '../src/frondPattern.js';

function plant() {
  const texture = new THREE.Texture();
  const pose = { a: 1, b: 0, c: 0, d: 1, e: 192, f: 192 };
  const pen = { getTransform: () => pose, fillStyle: '#637448' };
  const pattern = frondPattern(pen, 384);
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      pose.e = 24 + x * 48;
      pose.f = 28 + y * 48;
      pattern.twig(-11, 1.4, 1, x - y, 4);
      pattern.blade(2 + y * .1, -15 - x, Math.sin(x - y), x - y);
    }
  }
  pattern.attach(texture);
  const card = new THREE.PlaneGeometry(1, 1, 2, 2);
  card.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(27).fill(.8), 3));
  card.setAttribute('shelter', new THREE.Int8BufferAttribute(new Int8Array(27).fill(44), 3, true));
  const { position } = card.attributes;
  for (let i = 0; i < position.count; i += 1) position.setZ(i, .26 * Math.sin(2.37 * i));
  card.rotateY(1.23).rotateX(.79);
  return { card, texture };
}

test('A folded crown patch preserves complete blades, indices and every nearby sample', () => {
  const { texture, card } = plant();
  const full = unfold(texture, card);
  const point = new THREE.Vector3();
  const at = (mesh, i) => point.fromBufferAttribute(mesh.attributes.position, i);
  const size = patchCost(texture, card);
  assert.equal(full.index.count, size * 3);
  for (const index of [0, 90, 521, 810, full.attributes.position.count - 1]) {
    const center = at(full, index).clone();
    const mesh = unfold(texture, card, center, .13);
    const cost = patchCost(texture, card, center, .13);
    assert.ok(cost > 0 && cost < size * .5);
    assert.equal(mesh.index.count, cost * 3);
    const { position, normal, bladeUV, uv } = mesh.attributes;
    assert.ok(mesh.index.array.every((n) => n < position.count));
    assert.ok(normal.array.every(Number.isFinite));
    const vertices = new Set();
    let starts = 0;
    let tips = 0;
    for (let i = 0; i < position.count; i += 1) {
      vertices.add(at(mesh, i).toArray().join(','));
      if (uv.getY(i) < .5 && bladeUV.getY(i) === 0) starts += 1;
      if (bladeUV.getY(i) === 1) tips += 1;
    }
    assert.equal(starts, tips);
    for (let i = 0; i < full.attributes.position.count; i += 1) {
      if (at(full, i).distanceTo(center) <= .13) {
        assert.ok(vertices.has(point.toArray().join(',')));
      }
    }
  }
  const far = new THREE.Vector3(8, 5, 3);
  assert.equal(patchCost(texture, card, far, .04), 0);
  assert.equal(unfold(texture, card, far, .04).index.count, 0);
});

test('A repeated pattern varies branch splay with the fork but stays deterministic', () => {
  const { card, texture } = plant();
  const a = unfold(texture, card);
  const b = unfold(texture, card.clone().translate(.09, .12, .03));
  const again = unfold(texture, card);
  assert.deepEqual(a.attributes.uv.array, again.attributes.uv.array);
  assert.notDeepEqual(a.attributes.uv.array, b.attributes.uv.array);
  assert.deepEqual(a.attributes.twigOffset.array, again.attributes.twigOffset.array);
  assert.notDeepEqual(a.attributes.twigOffset.array, b.attributes.twigOffset.array);
  assert.deepEqual(a.attributes.bladeUV.array, b.attributes.bladeUV.array);
  assert.equal(a.index.count, b.index.count);
});

test('Olive shoulders enclose the cubic edge between rows and taper at both ends', () => {
  const { card, texture } = plant();
  const { uv, bladeUV } = unfold(texture, card).attributes;
  let checked = 0;
  for (let i = 0; i < uv.count; i += 1) {
    if (uv.getY(i) > .5 || bladeUV.getY(i) !== 0) continue;
    let t = 0;
    let span = 0;
    for (let j = i + 2; j < uv.count && uv.getY(j) < .5; j += 3) {
      const end = bladeUV.getY(j);
      const width = bladeUV.getX(j);
      assert.equal(width, -bladeUV.getX(j + 1));
      const mid = (t + end) / 2;
      assert.ok((span + width) / 2 > 3 * mid * (1 - mid) * (1 + .255 * mid));
      if (end < .1 || end > .9) assert.ok(width < .32);
      t = end;
      span = width;
      checked += 1;
    }
  }
  assert.equal(checked, 64 * 6);
});

test('Each leaf keeps one wear pattern across patch boundaries and twigs have continuous bark', () => {
  const { texture, card } = plant();
  const full = unfold(texture, card);
  function leafSeeds(mesh) {
    const { position, uv, bladeUV } = mesh.attributes;
    const seeds = new Map();
    const wood = new Set();
    let key;
    for (let i = 0; i < uv.count; i += 1) {
      if (uv.getY(i) > .5) {
        wood.add(bladeUV.getX(i));
        assert.ok(Math.abs(bladeUV.getY(i)) < .9);
      } else {
        if (bladeUV.getY(i) === 0) {
          key = uv.getX(i);
          assert.ok(key >= 2 && key <= 3);
          seeds.set(key, new THREE.Vector3().fromBufferAttribute(position, i));
        }
        assert.equal(uv.getX(i), key);
      }
    }
    assert.ok(wood.has(0) && wood.has(1));
    return seeds;
  }
  const seeds = leafSeeds(full);
  assert.equal(seeds.size, 64);
  const center = [...seeds.values()][35];
  const nearby = leafSeeds(unfold(texture, card, center, .15));
  assert.ok(nearby.size > 0 && nearby.size < seeds.size);
  nearby.forEach((p, key) => assert.deepEqual(p, seeds.get(key)));
});
