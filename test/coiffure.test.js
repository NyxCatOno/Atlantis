import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { costume } from '../src/chiton.js';
import { outlines, portrait } from '../src/people.js';
import { Figure } from '../src/peopleMesh.js';

const bytes = (name) => Uint8Array.from(readFileSync(new URL('../src/' + name, import.meta.url))).buffer;
const forms = outlines(bytes('people.bin'), bytes('visages.bin'), bytes('portraitShade.bin'));

test('髮流在後腦接縫和雙辮表面延續，沒有跨越整圈的三角面', () => {
  const g = new Figure(true);
  portrait(g, costume(7), forms);
  let scalp = 0;
  let braids = 0;
  for (let i = 0; i < g.indices.length; i += 3) {
    const a = g.indices[i];
    if (g.fabric[a] !== 2) continue;
    const v = g.uv[2 * a + 1];
    if (v > 0) scalp += 1;
    else if (v < -1.05) braids += 1;
    else continue;
    const values = g.indices.slice(i, i + 3).map((index) => g.uv[index * 2]);
    const span = Math.max(...values) - Math.min(...values);
    assert.ok(span < (v > 0 ? .015 : .31));
  }
  assert.ok(scalp > 1000 && braids > 1000);
});

test('下頜的長鬚跟隨下巴，唇鬚與鬢角則留在頭骨', () => {
  for (const seed of [20, 42]) {
    const g = new Figure(true);
    portrait(g, costume(seed), forms);
    let jaw = 0;
    let upper = 0;
    for (let i = 0; i < g.fabric.length; i += 1) {
      if (g.fabric[i] !== 2 || g.uv[i * 2 + 1] !== 0) continue;
      const x = Math.abs(g.positions[3 * i]);
      const y = g.positions[3 * i + 1];
      const z = g.positions[3 * i + 2];
      const joint = g.joints[4 * i];
      if (joint === 14) {
        assert.ok(y > 1.49 && y < 1.59 && x < .054 && z > .03);
        jaw += 1;
      } else if (x < .021 && y > 1.559 && y < 1.57 && z > .072) {
        assert.equal(joint, 2);
        upper += 1;
      }
    }
    assert.ok(jaw > 3000 && upper > 100);
  }
});

test('長短雙辮各有三股交織的髮束，髮梢伸出金箍並留在頭骨上', () => {
  for (const seed of [7, 9, 31]) {
    const g = new Figure(true);
    portrait(g, costume(seed), forms);
    const locks = [[], []];
    const tips = [Infinity, Infinity];
    const cuffs = [Infinity, Infinity];
    for (let i = 0; i < g.fabric.length; i += 1) {
      const [x, y, z] = g.positions.slice(3 * i, 3 * i + 3);
      const side = Number(x > 0);
      if (g.fabric[i] === 2 && g.uv[i * 2 + 1] < -1.05) {
        assert.equal(g.joints[i * 4], 2);
        if (g.uv[i * 2 + 1] > g.uv[i * 2 - 1] + .5 || g.uv[i * 2 - 1] >= -1.05) {
          locks[side].push([]);
        }
        locks[side].at(-1).push(y);
      }
      if (z > -.085 || Math.abs(x) < .059) continue;
      if (g.fabric[i] === 2) tips[side] = Math.min(tips[side], y);
      if (g.fabric[i] === 9) cuffs[side] = Math.min(cuffs[side], y);
    }
    locks.forEach((strands, side) => {
      assert.equal(strands.length, 3);
      for (const strand of strands) {
        assert.ok(Math.max(...strand) > 1.66);
        assert.ok(Math.abs(Math.min(...strand) - cuffs[side]) < .009);
      }
      assert.ok(tips[side] < cuffs[side] - .014);
    });
    assert.notEqual(cuffs[0], cuffs[1]);
  }
});

test('鬢鬚橫跨兩側顳骨，轉頭或張口時同根細鬚保留色澤與蒙皮權重', () => {
  for (const seed of [20, 42]) {
    const g = new Figure(true);
    portrait(g, costume(seed), forms);
    const tones = [new Set(), new Set()];
    for (let i = 0; i < g.fabric.length; i += 1) {
      if (g.fabric[i] !== 2 || g.uv[i * 2] > -1.5 || g.uv[i * 2 + 1] !== 0) continue;
      const root = i;
      // 四個截面，每面兩個頂點。即使根在界線外但梢在界線內也從毛根判斷。
      i += 7;
      const [x, y, z] = g.positions.slice(3 * root, 3 * root + 3);
      if (Math.abs(x) < .055 || y < 1.6 || z > .05) continue;
      const tone = Math.floor(-g.uv[root * 2]);
      tones[Number(x > 0)].add(tone);
      assert.equal(g.joints[root * 4], 2);
      assert.equal(g.joints[root * 4 + 1], 14);
      assert.ok(z > .018);
      assert.equal(Math.floor(-g.uv[i * 2]), tone);
      assert.equal(g.weights[root * 4], g.weights[i * 4]);
    }
    tones.forEach((side) => assert.ok(side.size > 15));
  }
});
