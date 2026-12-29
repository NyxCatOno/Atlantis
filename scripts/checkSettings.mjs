// Inspect the real, presented WebGL frame independently of the HTML settings overlay.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { photoSize } from '../src/photograph.js';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const base = process.argv[2] || 'http://127.0.0.1:4197/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });

function observeFrames() {
  const proto = WebGL2RenderingContext.prototype;
  const sample = document.createElement('canvas');
  sample.width = 256;
  sample.height = 144;
  const pen = sample.getContext('2d', { willReadFrequently: true });
  let draws = 0;
  let textures = 0;
  let count = 0;
  for (const op of ['drawArrays', 'drawElements', 'drawElementsInstanced', 'drawArraysInstanced',
    'createTexture', 'deleteTexture', 'blitFramebuffer']) {
    const run = proto[op];
    proto[op] = function observe(...args) {
      const result = run.apply(this, args);
      if (this.canvas.id !== 'world') return result;
      if (op === 'createTexture') textures += 1;
      if (op === 'deleteTexture' && args[0]) textures -= 1;
      if (op.startsWith('draw')) draws += 1;
      if (op === 'blitFramebuffer' && !this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)) {
        pen.drawImage(this.canvas, 0, 0, sample.width, sample.height);
        const { data } = pen.getImageData(0, 0, sample.width, sample.height);
        let hash = 0;
        let min = 255;
        let max = 0;
        for (let i = 0; i < data.length; i += 4) {
          min = Math.min(min, data[i]);
          max = Math.max(max, data[i]);
          hash = (Math.imul(hash, 31) + data[i] * 65536 + data[i + 1] * 256 + data[i + 2]) | 0;
        }
        count += 1;
        window.lastFrame = { count, draws, hash, textures, contrast: max - min };
        draws = 0;
      }
      return result;
    };
  }
}

async function check(width, height) {
  const mobile = width < height;
  const page = await browser.newPage({
    viewport: { width, height }, reducedMotion: 'reduce', hasTouch: mobile,
    isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1,
  });
  await page.addInitScript(observeFrames);
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(msg.text())) errors.push(msg.text());
  });
  const press = (key) => page.keyboard.press(key);
  const visible = (id) => page.locator(id).isVisible();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('atlantis.settings')));
  const click = (id) => page.locator(id).click({ timeout: 6000 });
  async function shot(name) {
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + width + '-' + name + '.png' });
  }
  async function frame(after = 0) {
    await page.waitForFunction((n) => window.lastFrame?.count > n, after, { timeout: 15000 });
    const result = await page.evaluate(() => {
      const canvas = document.getElementById('world');
      const gl = canvas.getContext('webgl2');
      return { ...window.lastFrame, size: [canvas.width, canvas.height], error: gl.getError(), lost: gl.isContextLost() };
    });
    assert.deepEqual(errors, []);
    assert.equal(result.lost, false);
    assert.equal(result.error, 0);
    assert.ok(result.contrast > 6, JSON.stringify(result));
    return result;
  }
  async function loaded() {
    await page.waitForFunction(() => document.getElementById('status').hidden
      || !document.querySelector('#status button').hidden);
    assert.deepEqual(errors, []);
    assert.ok(!await visible('#status'));
    return frame();
  }
  async function layout() {
    const issues = await page.evaluate(() => {
      const panel = document.getElementById('population-panel');
      const box = panel.getBoundingClientRect();
      const failures = [];
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight
        || panel.scrollWidth > panel.clientWidth + 1) failures.push('panel overflow');
      for (const item of document.querySelectorAll('#population, #population-panel :is(button, input, select)')) {
        const rect = item.getBoundingClientRect();
        if (rect.width && (rect.width < 44 || rect.height < 44
          || rect.left < 0 || rect.right > innerWidth)) failures.push([item.outerHTML, rect.toJSON()]);
      }
      return failures;
    });
    assert.deepEqual(issues, []);
  }
  async function open() {
    if (!await visible('#population-panel')) await click('#population');
    if (!await visible('#advanced-panel')) await click('#advanced-toggle');
  }
  async function change(name, value) {
    const before = await frame();
    const selector = '#setting-' + name;
    if (value === undefined) await click(selector);
    else await page.selectOption(selector, String(value));
    return frame(before.count);
  }
  async function visit(index) {
    const before = await frame();
    await page.evaluate((n) => document.getElementById('menu').children[n - 1].click(), index);
    await frame(before.count);
    await open();
  }

  await page.goto(new URL('?quality=50&population=100&view=1&hour=10&hold=1', base).href);
  const original = await loaded();
  await click('#population');
  assert.equal(await visible('#advanced-panel'), false);
  assert.equal(await visible('#settings-reset'), false);
  await layout();
  await shot('presets');
  for (let i = 0; i < 8; i += 1) await press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'advanced-toggle');
  await press('Enter');
  assert.equal(await page.getAttribute('#advanced-toggle', 'aria-expanded'), 'true');
  const settings = page.locator('#population-panel');
  assert.equal(await settings.locator('[lang="grc"]').count(), 0);
  assert.doesNotMatch(await settings.textContent(), /\p{Script=Greek}/u);
  const headings = await settings.locator('h2').allTextContents();
  assert.deepEqual(headings.map((text) => text.trim()), [
    'Rendering & Lighting', 'Flora & Ocean', 'Living City',
  ]);
  await layout();
  await shot('advanced');
  const names = await page.locator('[data-setting]').evaluateAll((items) => items.map((item) => item.id));
  assert.equal(names.length, 12);
  for (const id of names) {
    await press('Tab');
    const focus = await page.evaluate(() => {
      const item = document.activeElement;
      const rect = item.getBoundingClientRect();
      return [item.id, document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === item];
    });
    assert.deepEqual(focus, [id, true]);
  }
  await press('Space');
  assert.equal(await page.getAttribute('#setting-ships', 'aria-checked'), 'false');
  await layout();
  await shot('traffic');
  await press('Enter');
  await press('Escape');
  assert.equal(await visible('#population-panel'), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'population');
  await open();
  assert.equal(await page.locator('#setting-scale option[value="125"]').count(), mobile ? 0 : 1);
  for (const scale of mobile ? [50, 100] : [50, 100, 125]) {
    const actual = await change('scale', scale);
    const expected = [width, height].map((px) => Math.round(px * (mobile ? 2 : 1) * scale / 200) * 2);
    assert.deepEqual(actual.size, expected);
    console.log(width, scale + '%', actual.size);
  }
  assert.ok(await visible('#settings-custom'));
  await layout();
  await shot('custom');
  const prior = await frame();
  await click('#settings-reset');
  assert.deepEqual((await frame(prior.count)).size, original.size);
  assert.equal(await saved(), null);
  if (!mobile) {
    // Compare each pass at a view where the relevant feature actually appears.
    for (const [view, name, high, low] of [
      [1, 'shadows', 100, 0], [3, 'haze', true, false], [3, 'texture', 2048, 128],
      [3, 'mirror', 100, 0], [172, 'mirror', 100, 0], [108, 'flora', 100, 0], [184, 'canopy', 100, 0],
      [183, 'water', 100, 0], [51, 'people'], [49, 'carriages'], [165, 'ships'],
    ]) {
      await visit(view);
      const on = high === undefined ? await frame() : await change(name, high);
      const off = await change(name, low);
      console.log(name, 'draws', on.draws, off.draws, 'textures', on.textures, off.textures);
      assert.notEqual(on.hash, off.hash, name + ' should change the presented frame');
      if (name === 'people') assert.equal(await page.getAttribute('#setting-ships', 'aria-checked'), 'true');
      if (name !== 'texture') assert.ok(off.draws < on.draws, name + ' should skip work');
      await change(name, high === undefined ? undefined : '');
    }
    await visit(115);
    await change('shadows', 0);
    await change('water', 100);
    await change('water', 0);
    await change('water', '');
    await visit(3);
    // Exercise fire shadow disposal and restore while the sun is down.
    await press('Escape');
    for (let i = 0; i < 3; i += 1) {
      const before = await frame();
      await click('#light');
      await frame(before.count);
    }
    await open();
    const counts = [];
    for (let i = 0; i < 3; i += 1) {
      await change('shadows', 50);
      await change('haze', true);
      await change('shadows', 0);
      counts.push((await change('haze', false)).textures);
    }
    assert.ok(counts[2] <= counts[1], 'texture growth on repeated toggles ' + counts);
    console.log('Light cycles', counts);
  } else {
    await visit(183);
    const spray = await change('water', 100);
    const basic = await change('water', 0);
    assert.ok(spray.draws > basic.draws);
    await change('water', '');
    await change('shadows', 0);
    await change('haze', true);
  }
  await change('scale', 50);
  await change('people');
  await change('ships');
  await change('water', 0);
  await change('fps');
  const custom = await saved();
  assert.ok(custom.fps && custom.people === false && custom.ships === false);
  // A focused native select must not interpret movement keys as Auto or Standard.
  await page.locator('#setting-water').press('a');
  assert.equal(await page.inputValue('#setting-water'), '0');
  await page.locator('#setting-water').press('s');
  assert.equal(await page.inputValue('#setting-water'), '0');
  await page.locator('#quality').press('ArrowRight');
  assert.equal(await page.inputValue('#quality'), '75');
  assert.deepEqual(await saved(), custom);
  await click('[data-quality="50"]');
  assert.deepEqual(await saved(), custom);
  await page.reload();
  const restored = await loaded();
  assert.deepEqual(await saved(), custom);
  assert.match(await page.textContent('#fps'), new RegExp('FPS · ' + restored.size.join(' × ')));
  await open();
  assert.equal(await page.inputValue('#setting-scale'), '50');
  assert.equal(await page.getAttribute('#setting-people', 'aria-checked'), 'false');
  await layout();
  await shot('restored');
  await press('h');
  assert.equal(await visible('#fps'), false);
  await press('h');
  assert.equal(await visible('#fps'), true);
  if (!mobile) {
    await open();
    const photo = page.waitForEvent('download');
    await press('c');
    assert.equal(await visible('#fps'), false);
    assert.equal(await visible('#population-panel'), false);
    const bytes = await readFile(await (await photo).path());
    const small = await page.evaluate(() => navigator.deviceMemory <= 4);
    const size = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    assert.deepEqual(size, photoSize(width, height, small));
    assert.deepEqual((await frame()).size, restored.size);
    assert.deepEqual(await saved(), custom);
    assert.ok(await visible('#fps'));
    console.log('Photo', size, 'restored', restored.size);
  }
  await press('b');
  await page.waitForSelector('#voyage:visible');
  await click('#seaward');
  await page.waitForFunction(() => document.getElementById('passage').valueAsNumber > 0);
  await frame();
  await open();
  // Presets update the base values without replacing any manual choices.
  await click('[data-quality="0"]');
  await page.waitForTimeout(250);
  assert.deepEqual((await frame()).size, restored.size);
  assert.deepEqual(await saved(), custom);
  await click('[data-quality="50"]');
  await page.focus('#density');
  await press('ArrowLeft');
  assert.equal(await page.inputValue('#density'), '99');
  assert.deepEqual(await saved(), custom);
  await click('[data-density="50"]');
  assert.deepEqual(await saved(), custom);
  assert.equal(await page.inputValue('#setting-water'), '0');
  assert.equal(await page.getAttribute('#setting-ships', 'aria-checked'), 'false');
  assert.ok(await visible('#settings-custom'));
  const automatic = await change('scale', '');
  assert.deepEqual(automatic.size, original.size);
  const remaining = { ...custom };
  delete remaining.scale;
  assert.deepEqual(await saved(), remaining);
  // A second same-origin document can update settings while the panel is closed.
  await press('Escape');
  await page.evaluate((next) => new Promise((resolve) => {
    const other = document.createElement('iframe');
    other.hidden = true;
    document.body.appendChild(other);
    window.addEventListener('storage', () => {
      other.remove();
      resolve();
    }, { once: true });
    other.contentWindow.localStorage.setItem('atlantis.settings', JSON.stringify(next));
  }), { ...remaining, flora: 100 });
  await open();
  assert.equal(await page.inputValue('#setting-flora'), '100');
  await change('mirror', 0);
  assert.deepEqual(await saved(), { ...remaining, flora: 100, mirror: 0 });
  await click('#settings-reset');
  assert.equal(await saved(), null);
  await page.locator('#fps').waitFor({ state: 'hidden', timeout: 3000 });
  await frame();
  console.log(width, 'layout, keyboard, restore, voyage, presets and WebGL OK');
  await page.close();
}

try {
  await check(1280, 720);
  await check(390, 844);
} finally {
  await browser.close();
}
