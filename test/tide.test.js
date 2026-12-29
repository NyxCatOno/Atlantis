import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { surfaceGrid } from '../src/tide.js';

[false, true].forEach((mobile) => {
  test(`${mobile ? '觸控' : '桌機'}水面從相機正下方連續延伸至遠裁面，波面朝上`, () => {
    const grid = surfaceGrid(mobile);
    const { position, normal } = grid.attributes;
    const side = Math.sqrt(position.count);
    const center = (position.count - 1) / 2;
    assert.equal(position.getX(center), 0);
    assert.equal(position.getY(center), 0);
    assert.ok(position.getX(center + 1) < .35);
    assert.ok(position.getX(side - 1) > 14500);
    assert.equal(grid.index.count, 6 * (side - 1) ** 2);
    for (let i = 0; i < position.count; i += 1) {
      assert.ok(normal.getZ(i) > .99);
      if (i % side) assert.ok(position.getX(i) > position.getX(i - 1));
      if (i >= side) assert.ok(position.getY(i) > position.getY(i - side));
    }
    for (const attr of [grid.index, position, normal]) {
      const { count } = attr;
      attr.onUploadCallback();
      assert.equal(attr.array, null);
      assert.equal(attr.count, count);
    }
    assert.ok(grid.boundingBox && grid.boundingSphere);
    grid.dispose();
  });
});

test('主像有烘焙頂點色，足底落在車板，頭頂至梁下的距離小於半個單位', async () => {
  const bytes = await readFile(new URL('../public/sculpture/driver.glb', import.meta.url));
  const source = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { scene } = await new GLTFLoader().parseAsync(source, '');
  const { geometry } = scene.getObjectByProperty('isMesh', true);
  const { color, normal, position } = geometry.attributes;
  assert.equal(color.count, position.count);
  assert.equal(normal.count, position.count);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  assert.ok(Math.abs(min.y) < .015);
  assert.ok(max.y + 55.59 < 68.1);
  assert.ok(max.y + 55.59 > 67.6);
});
