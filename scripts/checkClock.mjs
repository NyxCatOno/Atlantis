// Real wall-clock test. Let Chrome run one full cycle without advancing fake timers.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const url = new URL(process.argv[2] ?? 'http://127.0.0.1:4186/');
url.search = new URLSearchParams({
  mode: 'cinematic', hour: 6, hold: 1, population: 0, quality: 0, view: 1,
});
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 720, height: 405 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url.href);
  await page.waitForSelector('#status[hidden]', { state: 'attached', timeout: 90000 });
  assert.equal(await page.textContent('#hour'), '06:00');
  await page.waitForTimeout(2000);
  assert.equal(await page.textContent('#hour'), '06:00');
  await page.evaluate(() => {
    const clock = document.getElementById('clock');
    const display = document.getElementById('hour');
    const start = performance.now();
    let prior = 0;
    let next = 360;
    window.milestones = [];
    const observer = new MutationObserver(() => {
      const [h, m] = display.textContent.split(':').map(Number);
      const minutes = ((h - 6) * 60 + m + 1440) % 1440;
      const passed = minutes < prior ? minutes + 1440 : minutes;
      prior = minutes;
      if (passed >= next) {
        window.milestones.push({ hour: display.textContent, seconds: (performance.now() - start) / 1000 });
        next += 360;
        if (next > 1440) observer.disconnect();
      }
    });
    observer.observe(display, { childList: true });
    clock.click();
  });
  for (let i = 1; i <= 4; i += 1) {
    await page.waitForFunction((n) => window.milestones.length >= n, i, { timeout: 85000 });
    const mark = await page.evaluate((n) => window.milestones[n - 1], i);
    console.log(mark.hour, mark.seconds.toFixed(3), 's');
    assert.ok(Math.abs(mark.seconds - i * 75) < 1);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
