import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Vector3 } from 'three';
import { behindTemple, templeScreens } from '../src/templeScreen.js';

function hidden(eye, min, max) {
  const box = new Box3(new Vector3(...min), new Vector3(...max));
  return behindTemple(box, templeScreens(new Vector3(...eye)));
}

test('主像背板遮住後排龕位，保留從側邊、頂部或背面可見的雕像', () => {
  const eye = [0, 52.75, 3];
  const niche = [[5, 54, -46], [6.3, 56, -45]];
  assert.ok(hidden(eye, ...niche));
  assert.ok(!hidden(eye, niche[0], [7, 56, -45]));
  assert.ok(!hidden(eye, niche[0], [6.3, 69, -45]));
  assert.ok(!hidden(eye, niche[0], [6.3, 56, -43.4]));
  assert.ok(!hidden([11, 54, -38], ...niche));
  assert.ok(!hidden([0, 54, -44], ...niche));
  assert.ok(!hidden([0, 54, 16], ...niche));
});

test('神馬臺座只擋住低處的整件物體，靠近臺座或越過臺緣時放行', () => {
  const eye = [0, 52.75, -2];
  const low = [[-7.9, 52, -40.1], [-7.2, 53.4, -39.5]];
  assert.ok(hidden(eye, ...low));
  assert.ok(!hidden(eye, low[0], [-7.2, 54.3, -39.5]));
  assert.ok(!hidden([0, 60, 7.1], ...low));
  assert.ok(!hidden([0, 52.75, -26.5], ...low));
  assert.ok(!hidden(eye, [-.5, 52, -62], [.5, 53, -60]));
});
