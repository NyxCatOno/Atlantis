// Check both first-visit defaults, the quality levels, the voyage and saved preferences.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { passageEnd, seaMouth } from '../src/canal.js';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const base = process.argv[2] || 'http://127.0.0.1:4186/';
const output = process.env.SHOTS;
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
const page = await browser.newPage({
  viewport: { width: 990, height: 594 }, reducedMotion: 'reduce',
});
page.setDefaultTimeout(65000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (msg) => {
  if (msg.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(msg.text())) errors.push(msg.text());
});
async function capture(name) {
  if (output) await page.screenshot({ path: output + '/' + name + '.jpg', quality: 93 });
}
async function loaded() {
  await page.waitForFunction(() => document.getElementById('status').hidden
    || !document.querySelector('#status button').hidden);
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#status').isHidden(), true);
}
async function stats() {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const info = await page.evaluate(() => {
    const canvas = document.getElementById('world');
    const gl = canvas.getContext('webgl2');
    return [canvas.width, canvas.height, gl.getError(), gl.isContextLost()];
  });
  assert.deepEqual(info.slice(-2), [0, false]);
  assert.deepEqual(errors, []);
  return info[0] * info[1];
}
const progress = () => page.locator('#passage').evaluate((slider) => slider.valueAsNumber);
async function heading() {
  await stats();
  return page.locator('#needle').evaluate((needle) => parseFloat(needle.style.transform.slice(7)));
}

async function checkDragLook() {
  await page.mouse.move(420, 250);
  const start = await heading();
  await page.mouse.move(520, 250);
  assert.equal(await heading(), start);
  await page.mouse.down();
  await page.mouse.move(620, 250);
  await page.mouse.up();
  const right = await heading();
  assert.ok(right < start - .1);
  await page.mouse.move(430, 250);
  assert.equal(await heading(), right);
  await page.mouse.down();
  await page.mouse.move(330, 250);
  await page.mouse.up();
  assert.ok(Math.abs(await heading() - start) < .001);
  assert.equal(await page.locator('#voyage').isVisible(), true);
  assert.equal(await progress(), 0);
}

try {
  const url = new URL('?view=159&hour=10&hold=1', base);
  await page.goto(url.href);
  await loaded();
  for (const setting of ['quality', 'density']) {
    assert.equal(await page.locator('#' + setting).inputValue(), '50');
    assert.equal(await page.locator('#' + setting + '-value').textContent(), '50%');
    const selected = page.locator(`[data-${setting}][aria-pressed="true"]`);
    assert.equal(await selected.getAttribute('data-' + setting), '50');
  }
  assert.equal(await progress(), 0);
  const settings = page.getByRole('button', { name: /^Settings/ });
  assert.equal(await settings.locator('use').getAttribute('href'), '#settings');
  await capture('passage');
  const medium = await stats();
  await checkDragLook();
  await settings.click();
  const fixed = await heading();
  await page.mouse.move(400, 250);
  await page.mouse.move(530, 250);
  assert.equal(await heading(), fixed);
  await capture('settings');
  const results = [];
  for (const n of [0, 100, 50, 25, 75, 0]) {
    await page.locator('#quality').evaluate((slider, value) => {
      slider.value = value;
      slider.dispatchEvent(new Event('input'));
    }, n);
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#quality-value').textContent(), n + '%');
    results.push([n, await stats()]);
    if (n === 100) {
      await page.keyboard.press('Escape');
      await capture('full');
      await page.click('#population');
    }
  }
  const min = results[0][1];
  assert.ok(min < medium && medium < results[1][1]);
  assert.equal(results.at(-1)[1], min);
  assert.ok(results[1][1] > 2 * min);
  console.log('Rendered pixels', results);
  await page.click('[data-density="0"]');
  await page.keyboard.press('Escape');
  await capture('empty');
  await page.click('#seaward');
  await stats();
  assert.ok(Math.abs(await progress() - seaMouth + 15) < .01);
  await page.click('#population');
  await page.click('[data-density="100"]');
  await page.keyboard.press('Escape');
  await capture('arrival');
  await page.click('#rate');
  await page.click('#rate');
  await page.click('#sail');
  await page.waitForFunction((mouth) => document.getElementById('passage').valueAsNumber > mouth + 1, seaMouth);
  await page.click('#sail');
  assert.ok(await progress() > seaMouth);
  await capture('sea');
  await page.focus('#passage');
  await page.keyboard.press('End');
  await stats();
  assert.ok(Math.abs(await progress() - passageEnd) < .01);
  await capture('offshore');
  assert.equal(await page.locator('#sail').getAttribute('aria-label'), 'Start a new voyage');
  await page.click('#sail');
  await page.waitForFunction(() => document.getElementById('passage').valueAsNumber < 100);
  await page.click('#sail');
  await stats();
  await page.focus('#world');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#voyage').isVisible(), true);
  await page.keyboard.down('KeyW');
  await page.waitForSelector('#voyage', { state: 'hidden' });
  await page.keyboard.up('KeyW');
  await page.click('#current');
  await page.click('#board');
  await page.keyboard.press('KeyB');
  await page.waitForSelector('#voyage');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('portrait');
  await page.click('#population');
  await page.click('[data-density="50"]');
  await page.click('[data-quality="50"]');
  await page.waitForTimeout(400);
  await capture('portrait-settings');
  await page.click('[data-density="0"]');
  await page.click('[data-quality="0"]');
  await page.waitForTimeout(320);
  await page.reload();
  await loaded();
  assert.equal(await page.locator('#quality').inputValue(), '0');
  assert.equal(await page.locator('#density').inputValue(), '0');
  await page.setViewportSize({ width: 760, height: 360 });
  await page.click('#population');
  await page.click('[data-quality="0"]');
  await page.waitForTimeout(320);
  await capture('landscape');
  await stats();
  console.log('OK — drag to look, voyage, density, quality, persistence');
} finally {
  await browser.close();
}
