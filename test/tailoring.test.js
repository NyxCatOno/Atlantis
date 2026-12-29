import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { citizenBody, outlines } from '../src/people.js';
import { costume } from '../src/chiton.js';

const bytes = readFileSync(new URL('../src/people.bin', import.meta.url));
const forms = outlines(Uint8Array.from(bytes).buffer);

test('披肩、短袖、腰帶和領口接縫不跨越整幅紋理，人物仍為單一十六位元網格', () => {
  for (const seed of [0, 7, 11, 12, 25, 34, 42, 49, 57]) {
    const deck = seed >= 48;
    const model = citizenBody({ ...costume(seed % 48, deck), deck }, forms);
    const { uv, surface } = model.attributes;
    const ids = model.index.array;
    assert.ok(ids instanceof Uint16Array);
    assert.equal(model.groups.length, 0);
    let material = 0;
    let stitching = 0;
    for (let j = 0; j < ids.length; j += 3) {
      const a = ids[j];
      const b = ids[j + 1];
      const c = ids[j + 2];
      const left = uv.getX(a);
      if (surface.getX(a) === 14 && left > 0) stitching += 1;
      if (left < 1.5) continue;
      const u = [left, uv.getX(b), uv.getX(c)];
      const v = [uv.getY(a), uv.getY(b), uv.getY(c)];
      assert.ok(Math.max(...u) - Math.min(...u) < .08);
      assert.ok(Math.max(...v) - Math.min(...v) < .132);
      material += 1;
    }
    assert.ok(stitching > 300);
    assert.ok(material > 7000);
    model.dispose();
  }
});
