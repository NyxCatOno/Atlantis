import test from 'node:test';
import assert from 'node:assert/strict';
import { CompressedTexture } from 'three';
import { qualityBudget } from '../src/quality.js';
import {
  cleanSettings, initialSettings, renderSize, resetSettings, resolveBudget, resolvePopulation,
  saveSettings, settingLevels,
} from '../src/advancedSettings.js';
import { registerTexture, setTextureBudget } from '../src/textureBudget.js';

const presets = [0, 25, 50, 75, 100];

test('Auto preserves every original field and the five passage drawing buffers', () => {
  for (const mobile of [false, true]) {
    for (const level of presets) {
      for (const custom of [{}, null, undefined, { water: null, scale: undefined, fps: true }]) {
        assert.deepEqual(resolveBudget(level, custom, mobile), qualityBudget(level, mobile));
      }
    }
  }
  const areas = presets.map((level) => {
    const [w, h] = renderSize(990, 594, 1, resolveBudget(level, {}));
    return w * h;
  });
  assert.deepEqual(areas, [272296, 376992, 530160, 712860, 874592]);
});

test('scale follows DPR, the desktop and phone budgets and the narrower GPU limit', () => {
  for (const scale of settingLevels.scale) {
    const budget = resolveBudget(0, { scale });
    assert.deepEqual(renderSize(1280, 720, 1, budget), [12.8 * scale, 7.2 * scale]);
    assert.equal(budget.edge, 128);
  }
  const ultra = resolveBudget(0, { scale: 125 });
  assert.deepEqual(renderSize(3840, 2160, 2, ultra), [3840, 2160]);
  assert.deepEqual(renderSize(4096, 2048, 2, ultra, 1, 2049), [2048, 1024]);
  assert.deepEqual(renderSize(800, 1600, 2, ultra, 1, 1024), [512, 1024]);
  assert.deepEqual(renderSize(1280, 720, 1, ultra, .5), [800, 450]);
  assert.deepEqual(renderSize(0, 0, 1, ultra), [2, 2]);
  const mobile = resolveBudget(100, { scale: 125 }, true);
  assert.equal(mobile.scale, 1);
  assert.deepEqual(renderSize(1080, 1920, 3, mobile), [1080, 1920]);
});

test('texture tiers change mip selection and anisotropy without changing the main preset', () => {
  const levels = [2048, 1024, 512, 256, 128].map((width) => ({ width, height: width }));
  const tile = new CompressedTexture(levels, 2048, 2048);
  tile.anisotropy = 8;
  registerTexture(tile);
  settingLevels.texture.forEach((texture, i) => {
    const budget = resolveBudget(50, { texture });
    const { edge, aniso } = qualityBudget(presets[i]);
    assert.deepEqual(budget, { ...qualityBudget(50), edge, aniso });
    setTextureBudget(budget);
    assert.equal(tile.mipmaps[0], levels[4 - i]);
    assert.equal(tile.anisotropy, Math.min(8, aniso));
    const { version } = tile;
    setTextureBudget({ ...budget, scale: 1 });
    assert.equal(tile.version, version);
  });
  setTextureBudget(qualityBudget(50));
  assert.equal(tile.image.width, 512);
});

test('lighting switches change only their own passes, including explicit zero and false', () => {
  const baseline = qualityBudget(25);
  presets.forEach((shadows, i) => {
    assert.deepEqual(resolveBudget(25, { shadows }), {
      ...baseline, shadow: [0, 1024, 2048, 3072, 4096][i], ao: [0, 4, 6, 8, 12][i],
    });
  });
  for (const haze of [false, true]) {
    assert.deepEqual(resolveBudget(25, { haze }), { ...baseline, haze });
  }
  for (const mirror of [0, 50, 100]) {
    assert.deepEqual(resolveBudget(25, { mirror }), { ...baseline, mirror: mirror / 100, planar: mirror });
  }
});

test('nature budgets can be overridden one at a time even on touch devices', () => {
  const baseline = qualityBudget(75, true);
  for (const name of ['flora', 'canopy', 'water']) {
    [0, 50, 100].forEach((tier, i) => {
      const expected = { ...baseline, [name]: tier };
      if (name === 'water') expected.refraction = [0, 608, 1152][i];
      assert.deepEqual(resolveBudget(75, { [name]: tier }, true), expected);
    });
  }
});

test('city switches gate only one class and never bypass the master density', () => {
  for (const total of [0, .37, 1]) {
    const normal = { total, people: total, ships: total, carriages: total };
    assert.deepEqual(resolvePopulation(total), normal);
    for (const name of ['people', 'ships', 'carriages']) {
      assert.deepEqual(resolvePopulation(total, { [name]: false }), { ...normal, [name]: 0 });
      assert.deepEqual(resolvePopulation(total, { [name]: true }), normal);
    }
  }
  assert.equal(resolvePopulation(-1).total, 0);
  assert.equal(resolvePopulation(23).people, 1);
  assert.equal(resolvePopulation(NaN, { people: 'false' }).people, 1);
});

test('storage rejects malformed, inherited and unlisted values and bounds finite numbers', () => {
  for (const value of ['{', '[]', 'null', '{"__proto__":{"ships":false},"constructor":1}']) {
    assert.deepEqual(initialSettings({ localStorage: { getItem: () => value } }), {});
  }
  assert.deepEqual(cleanSettings(Object.create({ people: false, scale: 125 })), {});
  assert.deepEqual(cleanSettings({
    scale: 260, texture: 3, shadows: -4, mirror: 400, flora: -2, water: 200, canopy: -9,
    people: 'off', ships: 0, fps: {}, haze: true, noise: 4,
  }), { scale: 125, texture: 128, shadows: 0, mirror: 100, flora: 0, water: 100, canopy: 0, haze: true });
  assert.deepEqual(cleanSettings({ scale: 64, texture: Infinity, water: NaN, flora: '50' }), {});
  const blocked = { get localStorage() { throw Error('blocked'); } };
  assert.deepEqual(initialSettings(blocked), {});
  assert.deepEqual(saveSettings(blocked, { ships: false, unused: 4 }), { ships: false });
  assert.deepEqual(saveSettings(blocked, {}), {});
});

test('independent presets and reset keep the two original storage keys intact', () => {
  const store = new Map([['atlantis.quality', '25'], ['atlantis.population', '70']]);
  const browser = { localStorage: {
    setItem: (name, value) => store.set(name, value),
    getItem: (name) => store.get(name),
    removeItem: (name) => store.delete(name),
  } };
  const custom = { fps: true, haze: false, people: false, water: 100, texture: 512 };
  saveSettings(browser, { ...custom, other: -1 });
  assert.deepEqual(initialSettings(browser), custom);
  assert.deepEqual(resetSettings(custom, 'quality'), { people: false, fps: true });
  assert.deepEqual(resetSettings(custom, 'population'), { fps: true, haze: false, water: 100, texture: 512 });
  saveSettings(browser, resetSettings(custom));
  assert.deepEqual(initialSettings(browser), {});
  assert.deepEqual([...store], [['atlantis.quality', '25'], ['atlantis.population', '70']]);
});
