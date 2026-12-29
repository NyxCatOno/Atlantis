import assert from 'node:assert/strict';
import test from 'node:test';
import { channelBed } from '../src/breakwater.js';
import { sandLevel } from '../src/navigation.js';
import { lagoon } from '../src/tide.js';

// 比較遠處透光用的剖面與實際碰撞網格。網格另有五層短波沙紋。
const relief = .74 + .4 + .22 + .057 + .028;

test('三環護岸的平均水深與游泳時的沙床一致，不會在牆腳變成淺灘', () => {
  const { depth, bankRise, bankWidth } = channelBed;
  for (const radius of [250, 350, 550, 750, 1050, 1350]) {
    const side = [250, 550, 1050].includes(radius) ? 1 : -1;
    for (let offset = 0; offset <= 48; offset += 1) {
      const bank = Math.max(0, 1 - offset / bankWidth);
      const profile = depth - bankRise * bank ** 2;
      assert.ok(profile > 9);
      const r = radius + offset * side;
      for (let i = 0; i < 72; i += 1) {
        const theta = Math.PI * (i + .5) / 36;
        const floor = sandLevel(r * Math.sin(theta), r * Math.cos(theta));
        assert.ok(Math.abs(profile + floor) <= relief);
      }
    }
  }
});

test('運河保留中央沖刷和兩岸沉積，透光係數使用同一組剖面參數', () => {
  const { depth, bankRise, bankWidth, scour, halfRun, bend, frequency } = channelBed;
  for (let z = 1350; z < 6320; z += 19) {
    const axis = bend * Math.sin(frequency * z);
    for (let x = -25; x <= 25; x += 1) {
      const bank = Math.max(0, 1 - (25 - Math.abs(x)) / bankWidth);
      const trough = Math.max(0, 1 - Math.abs(x - axis) / halfRun);
      const profile = depth + scour * trough ** 2 - bankRise * bank ** 2;
      assert.ok(Math.abs(profile + sandLevel(x, z)) <= relief);
    }
  }
  assert.ok(lagoon.includes(`shore/${bankWidth.toFixed(1)}`));
  assert.ok(lagoon.includes(`${bend}*sin(p.y*${frequency}))/${halfRun.toFixed(1)}`));
  assert.ok(lagoon.includes(`${depth} + ${scour}*trough*trough*cut - ${bankRise}*bank*bank`));
});
