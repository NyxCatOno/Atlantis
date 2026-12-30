import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { costume } from '../src/chiton.js';
import closeFaces, { refine } from '../src/faceSurface.js';
import { citizenBody, outlines, skin } from '../src/people.js';
import { Figure } from '../src/peopleMesh.js';

const bytes = (name) => Uint8Array.from(readFileSync(new URL('../src/' + name, import.meta.url))).buffer;
const forms = outlines(bytes('people.bin'), bytes('visages.bin'), bytes('portraitShade.bin'));

function boundary(geometry, length) {
  const ids = geometry.index.array;
  const edges = new Set();
  for (let i = 0; i < length; i += 1) {
    const a = ids[i];
    const b = ids[i % 3 === 2 ? i - 2 : i + 1];
    if (!edges.delete(b * 100000 + a)) edges.add(a * 100000 + b);
  }
  return edges;
}

test('極近臉部細分保留六種頭形的眼唇邊界、原始蒙皮與完整三角面連接', () => {
  const vector = new THREE.Vector3();
  for (const [seed, { face }] of forms.entries()) {
    const figure = new Figure(true);
    skin(figure, costume(seed), face);
    const coarse = figure.finish();
    const fine = refine(coarse, face.order.length);
    const first = coarse.attributes.position.count;
    const { position, skinIndex, skinWeight, normal, color, surface } = fine.attributes;
    assert.ok(position.count > first + 2000);
    assert.equal(fine.index.count - coarse.index.count, (position.count - first) * 6);
    assert.deepEqual(boundary(coarse, coarse.index.count), boundary(fine, fine.index.count));
    for (const [key, attr] of Object.entries(coarse.attributes)) {
      assert.deepEqual(fine.attributes[key].array.subarray(0, attr.array.length), attr.array);
    }
    let transition = 0;
    for (let i = first; i < position.count; i += 1) {
      assert.equal(surface.getX(i), 3);
      assert.ok(Math.abs(vector.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
      assert.ok(Number.isFinite(vector.fromBufferAttribute(position, i).length()));
      assert.ok(color.getX(i) > 0 && color.getX(i) < 3);
      const neck = skinWeight.getZ(i);
      assert.ok(Math.abs(skinWeight.getX(i) + skinWeight.getY(i) + neck - 1) < 1e-6);
      if (neck) {
        assert.deepEqual([skinIndex.getX(i), skinIndex.getY(i), skinIndex.getZ(i)], [2, 14, 1]);
        assert.ok(neck <= .501 && skinWeight.getY(i) <= .501);
        assert.ok(position.getY(i) < 1.564);
        transition += 1;
      }
    }
    assert.ok(transition > 0 && transition < 64);
    coarse.dispose();
    fine.dispose();
  }
});

test('近拍下巴只平滑下頜，保留原網格、眼睛、唇緣及服飾', () => {
  const choose = closeFaces();
  for (const [seed, { face }] of forms.entries()) {
    const figure = new Figure(true);
    skin(figure, costume(seed), face);
    const source = figure.finish();
    const original = source.attributes.position.clone();
    const close = choose(source, face.order.length);
    const { position } = close.attributes;
    let moved = 0;
    for (let i = 0; i < original.count; i += 1) {
      const p = new THREE.Vector3().fromBufferAttribute(original, i);
      const delta = p.distanceTo(new THREE.Vector3().fromBufferAttribute(position, i));
      if (!delta) continue;
      assert.ok(delta < .000581 && p.z > .04 && p.y >= 1.495 && p.y < 1.558);
      assert.ok(Math.abs(p.x) > .023 || p.y < 1.544);
      moved += 1;
    }
    assert.ok(moved > 20);
    assert.deepEqual(source.attributes.position.array, original.array);
    source.dispose();
  }
});

test('近拍只鬆開前額髮根的急折，髮帶、髮辮、散髮及衣物保留原位', () => {
  const choose = closeFaces();
  for (const seed of [1, 7, 20, 42]) {
    const style = costume(seed);
    const source = citizenBody(style, forms);
    const face = forms[style.type].face;
    const { position, surface, uv } = source.attributes;
    const target = choose(source, face.order.length).attributes.position;
    let before = 0;
    let after = 0;
    const bend = (p, i) => Math.abs(p.getY(i - 1) + p.getY(i + 1) - 2 * p.getY(i));
    for (let i = face.points.length / 10; i < position.count; i += 1) {
      if (target.getX(i) === position.getX(i) && target.getY(i) === position.getY(i)
        && target.getZ(i) === position.getZ(i)) continue;
      assert.equal(surface.getX(i), 2);
      assert.ok(position.getZ(i) > .008 && uv.getY(i) > 0 && uv.getY(i) < .16);
      assert.ok(Math.abs(target.getY(i) - position.getY(i)) < .001601);
      before += bend(position, i);
      after += bend(target, i);
    }
    assert.ok(after < before);
    source.dispose();
  }
});

test('超過十六位元的極近網格只擴充索引，原本的髮辮、提籃、衣物與鞋底保持原狀', () => {
  const style = costume(7);
  const coarse = citizenBody(style, forms);
  const count = forms[style.type].face.order.length;
  const fine = refine(coarse, count);
  assert.ok(coarse.index.array instanceof Uint16Array);
  assert.ok(fine.index.array instanceof Uint32Array);
  assert.equal(fine.userData.sole, coarse.userData.sole);
  assert.deepEqual(fine.index.array.slice(count + fine.index.count - coarse.index.count),
    Uint32Array.from(coarse.index.array.subarray(count)));
  assert.ok(fine.index.array.every((id) => id < fine.attributes.position.count));
  coarse.dispose();
  fine.dispose();
});

test('近拍重用網格，超出四組的額度時釋放最久未使用的一組', () => {
  const choose = closeFaces();
  const old = forms.slice(0, 5).map(({ face }, i) => {
    const g = new Figure(true);
    skin(g, costume(i), face);
    return g.finish();
  });
  const load = (n) => choose(old[n], old[n].index.count);
  const first = load(0);
  const disposed = [];
  load(1).addEventListener('dispose', () => disposed.push(1));
  load(2);
  load(3);
  assert.equal(load(0), first);
  assert.deepEqual(disposed, []);
  load(4);
  assert.deepEqual(disposed, [1]);
  assert.equal(load(0), first);
  old.forEach((g) => g.dispose());
});
