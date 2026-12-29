// 使用本機 Chrome 讀取真正完成著色的畫面。減少動態讓每次選取視點恰好重畫一幀。
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { places } from '../src/places.js';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const base = process.argv[2] || 'http://127.0.0.1:4186/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });

async function sweep(width, height, hour, density, indices) {
  const mobile = width < height;
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: 'reduce',
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(msg.text())) errors.push(msg.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url());
  });
  const url = new URL(base);
  url.search = new URLSearchParams({ view: 1, hour, hold: 1, population: density, quality: mobile ? 0 : 100 });
  if (process.env.MODE === 'performance') url.searchParams.set('mode', 'performance');
  await page.goto(url.href);
  await page.waitForFunction(() => document.getElementById('status').hidden
    || !document.querySelector('#status button').hidden, null, { timeout: 90000 });
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#menu button').count(), places.length);
  assert.equal(await page.locator('#density-value').textContent(), density + '%');
  const compact = !await page.locator('.brand .project-link').first().isVisible();
  if (compact) await page.click('#guide');
  const sourceLink = page.getByRole('link', { name: /Atlantis on GitHub/ });
  assert.equal(await sourceLink.count(), 1);
  assert.equal(await sourceLink.getAttribute('href'), 'https://github.com/NyxCatOno/Atlantis');
  assert.equal(await sourceLink.getAttribute('target'), '_blank');
  assert.match(await sourceLink.getAttribute('rel'), /\bnoopener\b/);
  // Check hit testing without leaving the local preview.
  await sourceLink.click({ trial: true, timeout: 4000 });
  const siteLink = page.getByRole('link', { name: /luckyfish\.app/ });
  assert.equal(await siteLink.count(), 1);
  assert.equal(await siteLink.getAttribute('href'), 'https://www.luckyfish.app/');
  assert.equal(await siteLink.getAttribute('target'), '_blank');
  assert.match(await siteLink.getAttribute('rel'), /\bnoopener\b/);
  await siteLink.click({ trial: true, timeout: 4000 });
  const [repo, site] = await Promise.all([sourceLink.boundingBox(), siteLink.boundingBox()]);
  assert.ok(repo.x + repo.width + 8 <= site.x && site.height >= 44);
  assert.ok(site.x + site.width <= width);
  if (process.env.SHOTS) {
    await page.screenshot({ path: process.env.SHOTS + '/github-' + width + '.jpg', quality: 94 });
  }
  if (compact) await page.click('#close');
  const horizonView = places.findIndex(({ english }) => english === 'Olive Grove and Mountains') + 1;
  const checks = await page.evaluate(async ({ views, horizon }) => {
    const source = document.getElementById('world');
    const list = document.getElementById('menu').children;
    const gl = source.getContext('webgl2');
    const check = document.createElement('canvas');
    check.width = 64;
    check.height = 36;
    const pen = check.getContext('2d', { willReadFrequently: true });
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const results = [];
    for (const id of views) {
      await next();
      const item = list[id - 1];
      item.click();
      // 必須與 Three.js 在同一個動畫幀內讀取，不要求 preserveDrawingBuffer。
      await next();
      pen.drawImage(source, 0, 0, check.width, check.height);
      const { data } = pen.getImageData(0, 0, check.width, check.height);
      let total = 0;
      let squares = 0;
      for (let j = 0; j < data.length; j += 4) {
        const v = (.21 * data[j] + .72 * data[j + 1] + .07 * data[j + 2]);
        total += v;
        squares += v * v;
      }
      const n = data.length / 4;
      const mean = total / n;
      const deviation = Math.sqrt(Math.max(0, squares / n - mean * mean));
      // 此機位右上角是遠平面。只測日間橫幅，避免重演半解析度 AO 壓黑天空。
      if (id === horizon) {
        let sky = 0;
        for (let y = 1; y <= 4; y += 1) {
          for (let x = 52; x < 62; x += 1) {
            const i = (y * check.width + x) * 4;
            sky += .21 * data[i] + .72 * data[i + 1] + .07 * data[i + 2];
          }
        }
        if (sky / 40 < 150) throw new Error(`Daylight sky too dark in view ${id}: ${sky / 40}`);
      }
      results.push({
        id, mean, deviation, error: gl.getError(), lost: gl.isContextLost(),
        selected: item.getAttribute('aria-current') === 'true',
      });
    }
    return results;
  }, { views: indices, horizon: !mobile && hour === 10 ? horizonView : 0 });
  const failed = checks.filter((v) => v.lost || v.error || !v.selected || v.deviation < .65);
  const lowest = checks.reduce((a, b) => (a.deviation < b.deviation ? a : b));
  console.log({ width, height, hour, density, views: checks.length, lowest, failed });
  assert.deepEqual(errors, []);
  assert.deepEqual(failed, []);
  await page.close();
}
try {
  const views = places.map((_, i) => i + 1);
  const probe = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : views;
  await sweep(1240, 700, 10, 100, probe);
  await sweep(390, 844, 19.3, 0, probe);
} finally {
  await browser.close();
}
