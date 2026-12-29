// 選用的離線工具。先啟動 npm run dev，在備有 Chrome 及 playwright-core 的開發環境執行
// node scripts/bakeSilver.mjs http://127.0.0.1:5173
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const base = process.argv[2] || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 512, height: 288 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.text().startsWith('Captured')) console.log(message.text());
  });
  // 隔離開發伺服器自動重載，整批曝光使用同一版本的場景。
  await page.route('**/@vite/client*', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: 'export const createHotContext = () => ({}); export function updateStyle(){} export function removeStyle(){}',
  }));
  page.setDefaultTimeout(90000);
  await page.route('**/src/main.js*', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace('  enter();', '  window.probeScene = view;');
    await route.fulfill({ response, body });
  });
  await page.goto(base + '/?view=12&hour=10&hold=1&population=0');
  await page.waitForFunction(() => window.probeScene || !document.querySelector('#status button').hidden);
  const result = await page.evaluate(async () => {
    const { default: generate } = await import('/scripts/silverPanorama.js');
    return generate(window.probeScene);
  });
  if (errors.length) throw errors[0];
  await writeFile('public/light/portico.png', Buffer.from(result, 'base64'));
} finally {
  await browser.close();
}
