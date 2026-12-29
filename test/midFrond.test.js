import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { frondPattern, midCost, patchCost, unfold, unfoldMid } from '../src/frondPattern.js';

function sample(species) {
  const texture = new THREE.Texture();
  const pose = { a: 1, b: 0, c: 0, d: 1, e: 192, f: 192 };
  const pen = { getTransform: () => pose, fillStyle: '#678246' };
  const pattern = frondPattern(pen, 384, species);
  const sign = species === 'grove' ? 1 : -1;
  pattern.twig(sign * 125, 3, 2);
  for (let j = 0; j < 10; j += 1) {
    pose.e = 28 + j * 36;
    pose.f = 192;
    pattern.twig(sign * 35, 1, 1, j, 3);
    for (let k = 0; k < 12; k += 1) {
      pose.f += sign * 2.8;
      pattern.blade(2 + k * .05, sign * (8 + j * .56), k % 2 ? .43 : -.52, j + k * .24);
    }
  }
  pattern.attach(texture);
  const card = new THREE.PlaneGeometry(1, 1, 2, 2);
  card.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(27).fill(.8), 3));
  card.setAttribute('shelter', new THREE.Int8BufferAttribute(new Int8Array(27).fill(38), 3, true));
  return { card, texture };
}

test('Mid canopies keep three-dimensional folds and budget complete partial shoots', () => {
  for (const species of ['olive', 'grove', 'cypress']) {
    const { card, texture } = sample(species);
    const mesh = unfoldMid(texture, card);
    const cost = midCost(texture, card);
    assert.ok(cost < patchCost(texture, card) / 10);
    assert.equal(cost * 3, mesh.index.count);
    const { uv, position, bladeUV, twigOffset } = mesh.attributes;
    const point = (i) => new THREE.Vector3().fromBufferAttribute(position, i);
    let folds = 0;
    for (let i = 0; i < position.count; i += 1) {
      assert.ok(Math.abs(Math.abs(uv.getY(i) - .5) - .08) < 1e-6);
      if (bladeUV.getY(i) !== 1) continue;
      const root = point(i - 3);
      const area = point(i - 1).sub(root).cross(point(i - 2).sub(root));
      assert.ok(Math.abs(area.dot(point(i).sub(root))) > 1e-10);
      if (species !== 'olive') assert.notEqual(twigOffset.getZ(i), twigOffset.getZ(i - 3));
      folds += 1;
    }
    assert.equal(folds, species === 'olive' ? 60 : 10);
    const eye = point(position.count - 1);
    const near = unfoldMid(texture, card, eye, .15);
    assert.equal(near.index.count, midCost(texture, card, eye, .15) * 3);
    assert.ok(near.index.count > 0 && near.index.count < mesh.index.count);
    assert.ok(near.index.array.every((i) => i < near.attributes.position.count));
    assert.deepEqual(position.array, unfoldMid(texture, card).attributes.position.array);
  }
});

test('Retained olive tips coincide with their fine counterparts on a curved fan', () => {
  const { texture, card } = sample('olive');
  const { position } = card.attributes;
  for (let i = 0; i < position.count; i += 1) position.setZ(i, .17 * Math.cos(2.18 * i));
  card.rotateY(1.2).rotateX(.66);
  function tips({ attributes }) {
    const list = [];
    for (let i = 0; i < attributes.position.count; i += 1) {
      if (attributes.bladeUV.getY(i) !== 1) continue;
      const tip = new THREE.Vector3().fromBufferAttribute(attributes.position, i);
      list.push(tip.add(new THREE.Vector3().fromBufferAttribute(attributes.twigOffset, i)));
    }
    return list;
  }
  const fine = tips(unfold(texture, card));
  const mid = tips(unfoldMid(texture, card));
  assert.equal(mid.length, fine.length / 2);
  for (const tip of mid) assert.ok(fine.some((p) => p.distanceTo(tip) < .000001));
});

test('The cypress spine has a raised centre and stays continuous when viewed edge-on', () => {
  const { card, texture } = sample('cypress');
  const { position, uv } = unfoldMid(texture, card).attributes;
  const point = (i) => new THREE.Vector3().fromBufferAttribute(position, i);
  let rows = 0;
  for (let i = 0; i < position.count && uv.getY(i) > .5; i += 3) {
    const mid = point(i + 1);
    const left = point(i).sub(mid);
    const right = point(i + 2).sub(mid);
    assert.ok(left.cross(right).length() > 1e-6);
    if (i) assert.ok(mid.y > point(i - 2).y);
    rows += 1;
  }
  assert.ok(rows > 2);
});
