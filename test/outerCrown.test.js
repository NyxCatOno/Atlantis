import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, Group, InstancedMesh, Matrix4, Texture, Vector3 } from 'three';
import outerBranches, { leafMap, trunks } from '../src/outerBranches.js';
import canopy from '../src/outerCrown.js';

function coverage(texture, side, column, row, inner = 0, outer = 2) {
  const { width, data } = texture.image;
  let count = 0;
  let leaves = 0;
  for (let i = 0; i < side; i += 1) {
    for (let j = 0; j < side; j += 1) {
      const d = Math.hypot(i / side - .5, j / side - .5);
      if (d < inner || d > outer) continue;
      const index = (j + row * side) * width + i + column * side;
      if (data[index * 4 + 3]) leaves += 1;
      count += 1;
    }
  }
  return leaves / count;
}

test('Leaf sprays have porous edges and a dense center at the original texture size', () => {
  assert.equal(leafMap.image.width, 384);
  for (const row of [0, 1]) {
    for (const column of [0, 1]) {
      const full = coverage(leafMap, 192, column, row);
      assert.ok(full > .30 && full < .48);
      assert.ok(coverage(leafMap, 192, column, row, 0, .25) > .72);
      assert.ok(coverage(leafMap, 192, column, row, .41) < .12);
    }
  }
});

test('Canal trees keep visible trunks and distinct side and aerial profiles within the mesh budget', () => {
  const { material, geometry } = canopy(new Texture());
  assert.equal(geometry.index.count, 12);
  trunks.forEach((tree, species) => {
    assert.ok(tree.index.count <= (species < 5 ? 2688 : 2130));
    const { light, position } = tree.attributes;
    for (let j = 0; j < position.count; j += 1) {
      if (light.getX(j) > 0) assert.ok(position.getY(j) > .12);
    }
    for (let view = 0; view < 5; view += 1) {
      const ratio = coverage(material.map, 128, species, view);
      assert.ok(ratio > (view === 4 ? .35 : .23) && ratio < .61);
    }
  });
});

test('Outer trees use arched foliage fans with a raised centre', () => {
  for (const tree of trunks) {
    const { position, light } = tree.attributes;
    const point = (i) => new Vector3().fromBufferAttribute(position, i);
    let fans = 0;
    for (let i = 0; i < position.count; i += 1) {
      if (light.getX(i) < 0) continue;
      const a = point(i);
      const axis = point(i + 1).sub(a).cross(point(i + 2).sub(a)).normalize();
      const rise = Math.abs(point(i + 4).sub(a).dot(axis));
      assert.ok(Number.isFinite(rise) && rise > .001);
      fans += 1;
      i += 4;
    }
    assert.ok(fans >= 90);
  }
});

test('Returning to a canal view restores the same local trees without allocating new batches', () => {
  const scene = new Group();
  const grove = outerBranches(scene);
  const source = new InstancedMesh(undefined, undefined, 2);
  [2, 6].forEach((radius, i) => {
    const transform = new Matrix4().makeScale(radius, 15, radius).setPosition(38, 12, 2100 + i * 24);
    source.setMatrixAt(i, transform);
    source.setColorAt(i, new Color(0x536543));
  });
  grove.add(source);
  const eye = new Vector3(0, 25, 2093);
  grove.update(eye);
  const nearby = scene.children.slice();
  assert.equal(nearby.length, 2);
  const matrix = new Matrix4();
  const transforms = () => nearby.map((tree) => {
    tree.getMatrixAt(0, matrix);
    return matrix.toArray();
  });
  const before = transforms();
  grove.update(new Vector3(0, 1450, 2093));
  assert.ok(nearby.every((tree) => tree.count === 0));
  grove.update(eye);
  assert.equal(scene.children.length, nearby.length);
  assert.ok(nearby.every((tree) => tree.count === 1));
  assert.deepEqual(transforms(), before);
});
