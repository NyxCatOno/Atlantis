import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Figure } from '../src/peopleMesh.js';
import { citizenBody, outlines, portrait, skin } from '../src/people.js';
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

test('六種頭形的下瞼淚線獨立於飾品材質，沿著角膜下緣而不離開眼球', () => {
  forms.forEach(({ eye }, seed) => {
    const g = new Figure(true);
    portrait(g, costume(seed), forms);
    const rims = [0, 0];
    for (let i = 0; i < g.fabric.length; i += 1) {
      if (g.fabric[i] !== 16) continue;
      const [x, y, z] = g.positions.slice(3 * i, 3 * i + 3);
      const dx = (Math.abs(x) - eye) / .0158;
      const dy = (y - 1.6265) / .0155;
      const depth = .0826 + .0151 * Math.sqrt(1 - dx * dx - dy * dy);
      assert.ok(Math.abs(z - depth) < .00041);
      assert.equal(g.joints[4 * i], 2);
      rims[Number(x > 0)] += 1;
    }
    assert.ok(rims.every((count) => count > 70));
  });
});

test('上睫毛的彎曲量沿著毛幹增加，左右眼的毛根在閉眼時仍貼住上眼皮', () => {
  for (const seed of [0, 1, 2, 3, 4, 5, 7, 25]) {
    const g = new Figure(true);
    portrait(g, costume(seed), forms);
    const lashes = [0, 0];
    for (let i = 0; i < g.fabric.length; i += 1) {
      if (g.joints[i * 4] !== 13 || g.joints[i * 4 + 1] !== 2) continue;
      assert.equal(g.fabric[i], 0);
      const length = g.uv[(i + 9) * 2];
      const curl = g.uv[(i + 9) * 2 + 1];
      assert.ok(length > .0008 && length < .008);
      assert.ok(curl > .17 && curl < .53);
      for (let j = 0; j < 12; j += 1) {
        const at = Math.floor(j / 3) / 3;
        assert.equal(g.uv[(i + j) * 2], length * at);
        assert.equal(g.uv[(i + j) * 2 + 1], curl * at);
      }
      lashes[Number(g.positions[i * 3] > 0)] += 1;
      i += 11;
    }
    assert.ok(lashes.every((count) => count >= 20));
  }
});

test('髮辮和提籃同時出現的高細節人物仍使用 16 位元索引', () => {
  for (const seed of [7, 25]) {
    const body = citizenBody(costume(seed), forms);
    assert.ok(body.getIndex().array instanceof Uint16Array);
    assert.ok(body.getAttribute('normal').array.every(Number.isFinite));
    body.dispose();
  }
});

test('四十八種頭型眨眼時保留眼瞼行程，眉骨不被眼皮拖動', () => {
  for (let seed = 0; seed < 48; seed += 1) {
    const style = costume(seed);
    const g = new Figure(true);
    skin(g, style, forms[style.type].face);
    let moving = 0;
    for (let i = 0; i < g.fabric.length; i += 1) {
      if (g.joints[i * 4 + 1] !== 13) continue;
      const y = g.positions[3 * i + 1];
      const weight = g.weights[4 * i + 1];
      if (y >= 1.6405) assert.equal(weight, 0);
      if (y < 1.633 && weight > .89) moving += 1;
    }
    assert.ok(moving > 8, String(seed));
  }
});
