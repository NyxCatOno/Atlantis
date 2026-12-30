import test from 'node:test';
import assert from 'node:assert/strict';
import { frameRateFor, initialMode, modeKey, nextFrameTime, saveMode } from '../src/renderMode.js';
import { renderSize, resolveBudget, resolvePopulation } from '../src/advancedSettings.js';

function session(search = '') {
  const entries = new Map();
  const location = new URL(`https://example.org/city/${search}`);
  const history = {
    state: { visit: 7 },
    replaceState(state, title, url) {
      assert.equal(state, this.state);
      location.href = url;
    },
  };
  return {
    location, history,
    localStorage: { getItem: (key) => entries.get(key), setItem: (key, v) => entries.set(key, v) },
  };
}

test('Cinematic remains the default and remembers explicit mode changes independently', () => {
  const page = session('?view=8#harbor');
  assert.equal(initialMode(page), 'cinematic');
  page.localStorage.setItem('atlantis.quality', '75');
  assert.equal(saveMode(page, 'performance'), 'performance');
  assert.equal(initialMode(page), 'performance');
  assert.equal(page.localStorage.getItem('atlantis.quality'), '75');
  assert.equal(page.location.search, '?view=8');
  page.localStorage.setItem(modeKey, 'invalid');
  assert.equal(initialMode(page), 'cinematic');
});

test('mode links override storage for this visit and preserve the current view on a manual switch', () => {
  const page = session('?view=35&mode=performance&hold=1#dusk');
  assert.equal(initialMode(page), 'performance');
  assert.equal(page.localStorage.getItem(modeKey), undefined);
  saveMode(page, 'cinematic');
  assert.equal(page.location.href, 'https://example.org/city/?view=35&mode=cinematic&hold=1#dusk');
  assert.equal(initialMode(page), 'cinematic');
});

test('storage denial does not block switching', () => {
  const page = session();
  Object.defineProperty(page, 'localStorage', { get() { throw new Error('disabled'); } });
  assert.equal(initialMode(page), 'cinematic');
  assert.equal(saveMode(page, 'performance'), 'performance');
});

test('Performance keeps native desktop pixels up to QHD without upscaling small screens', () => {
  const budget = resolveBudget(25, { scale: 50 }, false, 'performance');
  for (const [w, h, dpr, expected] of [
    [1280, 720, 2, [2560, 1440]], [2560, 1440, 1, [2560, 1440]],
    [3840, 2160, 1, [2560, 1440]], [1920, 1080, 1, [1920, 1080]],
  ]) assert.deepEqual(renderSize(w, h, dpr, budget), expected);
  const mobile = resolveBudget(100, {}, true, 'performance');
  const [x, y] = renderSize(390, 844, 3, mobile);
  assert.ok(x * y <= 1122000);
  assert.equal(budget.idleRate, 60);
  assert.equal(budget.movingRate, 60);
});

test('固定視角仍有海浪、船隻與光影，僅在減少動態且暫停時停止重畫', () => {
  for (const mode of ['cinematic', 'performance']) {
    for (const percent of [0, 25, 50, 75, 100]) {
      const budget = resolveBudget(percent, {}, false, mode);
      assert.equal(frameRateFor(budget, false, false, false), budget.movingRate);
      assert.equal(frameRateFor(budget, false, false, true), budget.movingRate);
      assert.equal(frameRateFor(budget, false, true, false), budget.movingRate);
      assert.equal(frameRateFor(budget, false, true, true), 0);
      assert.equal(frameRateFor(budget, true, true, true), budget.movingRate);
    }
  }
});

test('全畫質跟隨螢幕更新，從省電恢復或切換檔位不繼承舊期限', () => {
  const full = resolveBudget(100, {}, false, 'cinematic');
  const rate = frameRateFor(full, false, false, true);
  assert.equal(rate, Infinity);
  for (const now of [0, 4, 16.7, 10000]) assert.equal(nextFrameTime(now, 80, rate), now);
});

test('有限幀率會保留等候垂直同步的餘數', () => {
  for (const rate of [21, 24, 30, 40, 60]) {
    let due = 0;
    let frames = 0;
    for (let tick = 0; tick < 300; tick += 1) {
      const now = tick * 1000 / 60;
      if (now + .5 < due) continue;
      due = nextFrameTime(now, due, rate);
      frames += 1;
    }
    assert.equal(frames, 5 * rate);
  }
});

test('frame pacing keeps fractional v-sync intervals and discards long pauses', () => {
  for (const hz of [60, 75, 90, 120, 144, 165, 240]) {
    let due = 0;
    let frames = 0;
    for (let tick = 0; tick < hz * 5; tick += 1) {
      const now = tick * 1000 / hz;
      if (now + .5 < due) continue;
      due = nextFrameTime(now, due, 60);
      frames += 1;
    }
    assert.equal(frames, 300, `${hz} Hz`);
    assert.equal(nextFrameTime(20000, due, 60), 20000 + 1000 / 60);
  }
});

test('Performance suspends manual choices without overwriting the Cinematic profile', () => {
  const prefs = Object.freeze({
    scale: 125, texture: 2048, shadows: 100, haze: true, water: 100, mirror: 100,
    canopy: 100, flora: 100, people: false, carriages: true, ships: true, fps: true,
  });
  const full = resolveBudget(75, prefs);
  const fast = resolveBudget(75, prefs, false, 'performance');
  assert.equal(fast.refraction, 384);
  for (const option of ['ao', 'shadow', 'planar', 'mirror', 'water', 'flora', 'canopy']) {
    assert.equal(fast[option], 0);
  }
  assert.equal(fast.haze, false);
  assert.deepEqual(resolvePopulation(.7, prefs, fast.performance),
    { total: .7, people: 0, carriages: .12, ships: .5 });
  assert.deepEqual(resolveBudget(75, prefs, false, 'cinematic'), full);
  assert.deepEqual(resolvePopulation(.7, prefs), { total: .7, people: 0, carriages: .7, ships: .7 });
});

test('效能模式保留少量人車、半數船隊，尊重人口下限和手動停用', () => {
  const active = { total: .5, people: .1, carriages: .12, ships: .5 };
  assert.deepEqual(resolvePopulation(.5, {}, true), active);
  for (const key of ['people', 'carriages', 'ships']) {
    assert.deepEqual(resolvePopulation(.5, { [key]: false }, true), { ...active, [key]: 0 });
  }
  for (const value of [0, .03, .1]) {
    assert.deepEqual(resolvePopulation(value, {}, true),
      { total: value, people: value, carriages: value, ships: value });
  }
});
