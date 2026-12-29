import assert from 'node:assert/strict';
import test from 'node:test';
import { Texture } from 'three';
import { initialQuality, saveQuality, qualityBudget, qualityPercent } from '../src/quality.js';
import { registerTexture, setTextureBudget } from '../src/textureBudget.js';

test('Texture quality starts at Medium, respects overrides and remembers Minimum', () => {
  const values = new Map();
  const browser = {
    location: new URL('http://localhost/?population=20&view=159'),
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
    history: { replaceState: (state, title, url) => { browser.location = url; } },
  };
  assert.equal(initialQuality(browser), 50);
  saveQuality(25, browser);
  assert.equal(initialQuality(browser), 25);
  browser.location.searchParams.set('quality', '100');
  assert.equal(initialQuality(browser), 100);
  assert.equal(values.get('atlantis.quality'), '25');
  saveQuality(0, browser);
  assert.equal(browser.location.search, '?population=20&view=159&quality=0');
  assert.equal(initialQuality(browser), 0);
  browser.location.search = '';
  assert.equal(initialQuality(browser), 0);
  browser.localStorage.getItem = () => { throw Error('Storage disabled'); };
  assert.equal(initialQuality(browser), 50);
  browser.location.search = '?quality=0';
  assert.equal(initialQuality(browser), 0);
  assert.deepEqual([-1, '', 'NaN', 26, 60, 78, 110].map(qualityPercent), [0, 50, 50, 25, 50, 75, 100]);
  for (const mobile of [true, false]) {
    const low = qualityBudget(0, mobile);
    const high = qualityBudget(100, mobile);
    for (const k of ['edge', 'pixels', 'scale', 'ao', 'shadow', 'refraction', 'movingRate']) {
      assert.ok(low[k] < high[k]);
    }
    assert.equal(low.mirror, 0);
  }
});

test('換檔會先釋放舊紋理，再以原始影像重建，兩次往返不累積模糊', (t) => {
  const source = { width: 2048, height: 1024 };
  const texture = new Texture(source);
  texture.anisotropy = 8;
  let disposed = 0;
  let resized = 0;
  texture.addEventListener('dispose', () => { disposed += 1; });
  const original = globalThis.document;
  t.after(() => { globalThis.document = original; });
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        drawImage(image) {
          assert.equal(image, source);
          resized += 1;
        },
      }),
    }),
  };
  const budget = qualityBudget(100);
  registerTexture(texture);
  for (const level of [50, 0, 100, 25, 75, 100]) {
    Object.assign(budget, qualityBudget(level));
    setTextureBudget(budget);
    const expected = Math.min(budget.edge, 2048);
    assert.deepEqual([texture.image.width, texture.image.height], [expected, expected / 2]);
    assert.equal(texture.anisotropy, Math.min(8, budget.aniso));
    if (level === 100) assert.equal(texture.image, source);
  }
  assert.deepEqual([disposed, resized], [6, 4]);
});
