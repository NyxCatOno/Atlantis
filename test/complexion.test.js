import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { costume } from '../src/chiton.js';
import { outlines, skin } from '../src/people.js';
import { Figure } from '../src/peopleMesh.js';

const data = (name) => Uint8Array.from(readFileSync(new URL(`../src/${name}.bin`, import.meta.url))).buffer;
const forms = outlines(data('people'), data('visages'), data('portraitShade'));

test('六種頭型的下頜混合面共用膚色，還原紋理座標後只取樣原本的臉部色塊', () => {
  const tiles = new Set();
  forms.forEach(({ face }, seed) => {
    const style = costume(seed);
    const g = new Figure(true);
    skin(g, style, face);
    const tile = Math.floor(4 * g.uv[2 * g.fabric.indexOf(3)]);
    tiles.add(tile);
    let count = 0;
    const weights = [.17, .27, .56];
    for (let i = 0; i < g.indices.length; i += 3) {
      const vertices = g.indices.slice(i, i + 3);
      const scanned = vertices.filter((j) => g.fabric[j] === 3);
      if (scanned.length === 0 || scanned.length === 3) continue;
      count += 1;
      vertices.forEach((j) => {
        const [red, green, blue] = g.colors.slice(j * 3, j * 3 + 3);
        assert.ok(Math.abs(red * style.skin.g - green * style.skin.r) < 1e-9);
        assert.ok(Math.abs(red * style.skin.b - blue * style.skin.r) < 1e-9);
        if (g.fabric[j] === 4) assert.deepEqual(g.uv.slice(j * 2, j * 2 + 2), [0, 0]);
      });
      const interpolate = (read) => vertices.reduce((sum, j, k) => sum + read(j) * weights[k], 0);
      const weight = 4 - interpolate((j) => g.fabric[j]);
      const u = interpolate((j) => g.uv[2 * j]) / weight;
      const v = interpolate((j) => g.uv[2 * j + 1]) / weight;
      assert.equal(Math.floor(4 * u + 1e-8), tile);
      assert.ok(v >= 0 && v <= 1 + 1e-8);
    }
    assert.ok(count > 0);
  });
  assert.equal(tiles.size, 4);
});
