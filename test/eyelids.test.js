import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Figure } from '../src/peopleMesh.js';
import { citizenBody, outlines, portrait } from '../src/people.js';
import { costume } from '../src/chiton.js';

const bytes = (name) => Uint8Array.from(readFileSync(new URL('../src/' + name, import.meta.url))).buffer;
const forms = outlines(bytes('people.bin'), bytes('visages.bin'), bytes('portraitShade.bin'));

test('六種頭形的上睫毛貼合各自的角膜並跟隨眼瞼骨骼', () => {
  const heights = new Set();
  forms.forEach(({ eye }, seed) => {
    const g = new Figure(true);
    portrait(g, costume(seed), forms);
    const lids = [[], []];
    for (let i = 0; i < g.fabric.length; i += 1) {
      if (g.fabric[i] !== 0 || g.joints[i * 4] !== 13) continue;
      const [x, y, z] = g.positions.slice(3 * i, 3 * i + 3);
      const dx = Math.abs(x) - eye;
      const dy = y - 1.6265;
      assert.ok(Math.abs(dx) < .018 && Math.abs(dy) < .012);
      const surface = .0826 + .0151 * Math.sqrt(Math.max(0, 1 - (dx / .0158) ** 2 - (dy / .0155) ** 2));
      if (Math.abs(z - surface) < .0009) lids[Number(x > 0)].push(y);
    }
    lids.forEach((rim) => {
      assert.ok(rim.length > 36, '睫毛根部與角膜相接');
      heights.add(Math.round(1000 * Math.max(...rim)));
    });
  });
  assert.ok(heights.size >= 3, '依各頭型的睜眼高度取樣');
});

test('髮辮和提籃同時出現的高細節人物仍使用 16 位元索引', () => {
  for (const seed of [7, 25]) {
    const body = citizenBody(costume(seed), forms);
    assert.ok(body.getIndex().array instanceof Uint16Array);
    assert.ok(body.getAttribute('normal').array.every(Number.isFinite));
    body.dispose();
  }
});
