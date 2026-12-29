// 在獨立的瀏覽器環境中延後及阻斷一次木材法線貼圖，檢查載入遮罩、重試和尺寸改變。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const origin = process.argv[2] || 'http://127.0.0.1:4186/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const blocked = Promise.withResolvers();
  const resume = Promise.withResolvers();
  await page.route('**/textures/rough_wood_nor_gl.jpg', async (route) => {
    blocked.resolve();
    await resume.promise;
    await route.abort('failed');
  }, { times: 1 });
  const url = new URL('?view=136&hour=10&population=100&hold=1', origin);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await Promise.race([
    blocked.promise,
    page.waitForSelector('#status[hidden]', { state: 'attached' })
      .then(() => { throw new Error('Entered before loading the timber texture'); }),
  ]);
  const covered = () => page.evaluate(() => {
    const canvas = document.getElementById('world');
    return !document.getElementById('status').hidden && canvas.inert && document.getElementById('hud').hidden;
  });
  assert.ok(await covered());
  console.log('Texture pending, scene covered');
  resume.resolve();
  const reload = page.getByRole('button', { name: 'Reload', exact: true });
  await reload.waitFor();
  assert.ok(await covered());
  console.log('Texture failed, scene covered and reload available');
  await reload.click();
  await page.waitForFunction(() => document.querySelector('.track').getAttribute('aria-valuenow') >= 67);
  await page.setViewportSize({ width: 810, height: 1040 });
  await page.waitForSelector('#status[hidden]', { state: 'attached' });
  const result = await page.evaluate(() => {
    const canvas = document.getElementById('world');
    const gl = canvas.getContext('webgl2');
    return {
      ready: document.querySelector('.track').getAttribute('aria-valuenow'),
      inert: canvas.inert,
      busy: canvas.getAttribute('aria-busy'),
      view: document.getElementById('english').textContent,
      portrait: gl.drawingBufferWidth < gl.drawingBufferHeight,
      lost: gl.isContextLost(),
      error: gl.getError(),
    };
  });
  assert.deepEqual(result, {
    ready: '100', inert: false, busy: 'false', view: 'Fishing Net', portrait: true, lost: false, error: 0,
  });
  assert.deepEqual(errors, []);
  console.log(result);
} finally {
  await browser.close();
}
