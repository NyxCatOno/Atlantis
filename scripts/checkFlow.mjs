// Pass the Vite development URL so the probe loads the production shaders.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const url = new URL('/check-flow.html', process.argv[2] || 'http://127.0.0.1:5173/');
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });

try {
  const page = await browser.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text());
  });
  await page.route(url.href, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(url.href);
  const data = await page.evaluate(async () => {
    const { default: readFlow } = await import('/scripts/readFlow.js');
    return readFlow();
  });
  console.dir(data, { depth: null });
  assert.equal(data.gl, 0);
  for (const key of ['pause', 'repeat', 'scroll', 'refit', 'advanced', 'far', 'disabled']) assert.equal(data[key], true, key);
  for (const frame of data.frames) {
    assert.equal(frame.invalid, 0);
    assert.equal(frame.maskErrors, 0);
    assert.ok(frame.wet > 0 && frame.raised > 0 && frame.blocked > 0);
    assert.equal(frame.leakage, 0);
    assert.ok(frame.range.every((span) => span > .001));
    assert.ok(frame.edges.every((count) => count > 0));
    assert.ok(frame.after < frame.before);
  }
} finally {
  await browser.close();
}
