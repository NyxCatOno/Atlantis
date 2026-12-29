// Run against a production preview. Count the last draw to the default framebuffer,
// not animation callbacks, CSS frames, or the FPS counter being tested.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { places } from '../src/places.js';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
const base = process.argv[2] || 'http://127.0.0.1:4186/';
const settings = { shadows: 25, scale: 65, texture: 512 };
// Exercise a custom override in switch tests, and the live fleet and carriages in benchmarks.
const density = process.env.BENCH ? '50' : '34';
const cinematic = process.env.BENCH === 'cinematic';
if (!process.env.BENCH) settings.carriages = false;

function observe() {
  const proto = WebGL2RenderingContext.prototype;
  const bind = proto.bindFramebuffer;
  const draw = proto.drawArrays;
  const blit = proto.blitFramebuffer;
  let offscreen = false;
  window.framesDrawn = 0;
  proto.bindFramebuffer = function bindTarget(target, buffer) {
    if (this.canvas.id === 'world' && target !== this.READ_FRAMEBUFFER) offscreen = Boolean(buffer);
    return bind.call(this, target, buffer);
  };
  proto.drawArrays = function drawQuad(mode, first, count) {
    const value = draw.call(this, mode, first, count);
    if (!offscreen && this.canvas.id === 'world') window.framesDrawn += 1;
    return value;
  };
  // Cinematic presents the resolved history buffer with a blit, Performance draws a quad.
  proto.blitFramebuffer = function present(...args) {
    const value = blit.apply(this, args);
    if (!offscreen && this.canvas.id === 'world' && (args[8] & this.COLOR_BUFFER_BIT)) {
      window.framesDrawn += 1;
    }
    return value;
  };
}

async function benchmark(page) {
  if (process.env.LIVE) await page.keyboard.press('p');
  const defaults = cinematic ? [70, 71, 72, 73, 186, 21, 178, 188] : [1, 3, 8, 35, 44, 69, 154, 172];
  const views = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : defaults;
  for (const id of views) {
    await page.evaluate((index) => document.querySelectorAll('#menu button')[index - 1].click(), id);
    // Walking past the speaker would remove the close facial geometry from the sample.
    if (!cinematic) await page.keyboard.down('w');
    const stats = await page.evaluate(async (duration) => {
      const next = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const start = await next();
      let now = start;
      while (now - start < 1000) now = await next();
      const t0 = now;
      const count = window.framesDrawn;
      const intervals = [];
      while (now - t0 < duration) {
        const stamp = await next();
        intervals.push(stamp - now);
        now = stamp;
      }
      const gl = document.getElementById('world').getContext('webgl2');
      intervals.sort((a, b) => a - b);
      return {
        size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        fps: +((window.framesDrawn - count) * 1000 / (now - t0)).toFixed(1),
        p90: +intervals[Math.floor(intervals.length * .9)].toFixed(1),
        error: gl.getError(), lost: gl.isContextLost(),
      };
    }, Number(process.env.DURATION) || 3000);
    if (!cinematic) await page.keyboard.up('w');
    console.log(id, places[id - 1].english, stats.fps, 'FPS, p90 rAF', stats.p90, 'ms');
    assert.deepEqual(stats.size, cinematic ? [1920, 1080] : [2560, 1440]);
    assert.equal(stats.lost, false);
    assert.equal(stats.error, 0);
    assert.ok(stats.fps > 0);
  }
}

async function verify(mobile) {
  const page = await browser.newPage(cinematic ? {
    viewport: { width: 1574, height: 885 }, deviceScaleFactor: 1, reducedMotion: 'no-preference',
  } : {
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 2,
  });
  const failures = [];
  page.setDefaultTimeout(90000);
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(msg.text())) failures.push(msg.text());
  });
  await page.addInitScript(observe);
  if (cinematic) {
    const url = new URL(base);
    url.search = new URLSearchParams({
      mode: 'cinematic', view: 72, hour: process.env.HOUR || 10, hold: 1, quality: 100, population: density,
    });
    await page.goto(url.href);
    await page.waitForSelector('#status[hidden]', { state: 'attached' });
    assert.equal(await page.getAttribute('[data-mode][aria-pressed=true]', 'data-mode'), 'cinematic');
    await benchmark(page);
    assert.deepEqual(failures, []);
    await page.close();
    return;
  }
  await page.addInitScript(({ profile, population }) => {
    if (localStorage.getItem('atlantis.settings')) return;
    localStorage.setItem('atlantis.settings', JSON.stringify(profile));
    localStorage.setItem('atlantis.population', population);
    localStorage.setItem('atlantis.quality', '50');
  }, { profile: settings, population: density });
  const url = new URL(base);
  url.search = new URLSearchParams({ view: 1, hour: process.env.HOUR || 10, hold: 1 });
  await page.goto(url.href);
  const ready = () => page.waitForSelector('#status[hidden]', { state: 'attached' });
  await ready();
  const current = () => page.locator('#current').textContent();
  const hour = () => page.locator('#hour').textContent();
  const initial = [await current(), await hour()];
  const pressed = () => page.getAttribute('[data-mode][aria-pressed=true]', 'data-mode');
  assert.equal(await pressed(), 'cinematic');
  await page.click('#population');
  await page.evaluate(() => {
    window.originalGL = document.getElementById('world').getContext('webgl2');
    window.delays = [];
    const time = () => {
      const t = performance.now();
      requestAnimationFrame(() => requestAnimationFrame(() => window.delays.push(Math.round(performance.now() - t))));
    };
    document.addEventListener('click', (e) => { if (e.target.closest('[data-mode]')) time(); }, true);
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyM') time(); }, true);
  });
  for (let i = 0; i < 5; i += 1) {
    const performanceMode = i % 2 === 0;
    const mode = performanceMode ? 'performance' : 'cinematic';
    if (i < 2) await page.click(`[data-mode="${mode}"]`);
    else await page.keyboard.press('m');
    await page.waitForFunction((n) => window.delays.length === n, i + 1);
    assert.equal(await pressed(), mode);
    assert.equal(await page.isVisible('#performance-panel'), performanceMode);
    assert.equal(await page.isVisible('#density'), !performanceMode);
    assert.deepEqual([await current(), await hour()], initial);
    const snapshot = await page.evaluate(() => {
      const gl = window.originalGL;
      const panel = document.getElementById('population-panel');
      const rect = panel.getBoundingClientRect();
      return {
        gl: gl === document.getElementById('world').getContext('webgl2') && !gl.isContextLost() && !gl.getError(),
        panel: rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
          && rect.top >= 0 && panel.scrollWidth <= panel.clientWidth + 1,
        size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        prefs: JSON.parse(localStorage.getItem('atlantis.settings')),
        values: ['quality', 'density'].map((name) => document.getElementById(name).value),
        mode: localStorage.getItem('atlantis.mode'),
      };
    });
    assert.ok(snapshot.gl && snapshot.panel, JSON.stringify(snapshot));
    assert.deepEqual(snapshot.values, ['50', density]);
    assert.deepEqual(snapshot.prefs, settings);
    assert.equal(snapshot.mode, mode);
    if (!mobile) assert.deepEqual(snapshot.size, performanceMode ? [2560, 1440] : [1664, 936]);
    if (process.env.SHOTS && i < 2) {
      await page.screenshot({ path: `${process.env.SHOTS}/${mode}-${mobile ? 'mobile' : 'desktop'}.jpg`, quality: 95 });
    }
  }
  console.log(mobile ? 'Mobile' : 'Desktop', 'switch → two animation frames (ms)', await page.evaluate(() => window.delays));
  await page.click('#performance-fps');
  assert.equal(await page.getAttribute('#performance-fps', 'aria-checked'), 'true');
  await page.waitForSelector('#fps');
  await page.keyboard.press('Escape');
  if (!mobile) {
    const photo = page.waitForEvent('download');
    await page.keyboard.press('c');
    const png = await readFile(await (await photo).path());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [2560, 1440]);
    assert.equal(await pressed(), 'performance');
  }
  await page.reload();
  await ready();
  assert.equal(await pressed(), 'performance');
  await page.waitForSelector('#fps');
  if (!mobile && process.env.BENCH) await benchmark(page);
  const restored = await page.evaluate(async () => {
    const gl = document.getElementById('world').getContext('webgl2');
    const start = performance.now();
    document.getElementById('population').click();
    document.querySelector('[data-mode=cinematic]').click();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return [Math.round(performance.now() - start), gl.getError(), gl.isContextLost()];
  });
  console.log('Performance start → Cinematic (ms)', restored[0]);
  assert.deepEqual(restored.slice(1), [0, false]);
  assert.equal(await pressed(), 'cinematic');
  assert.equal(await page.getAttribute('#setting-fps', 'aria-checked'), 'true');
  assert.deepEqual(failures, []);
  await page.close();
}

try {
  await verify(false);
  if (!cinematic) await verify(true);
} finally {
  await browser.close();
}
