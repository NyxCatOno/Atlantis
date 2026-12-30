// 從開發伺服器的場景逐幀拍攝。重建方式見 README，沒有在發行網頁公開偵錯介面。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { places } from '../src/places.js';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const [, , origin = 'http://127.0.0.1:5173/', folder = 'frames'] = process.argv;
const fps = 24;
const preview = process.env.SAMPLE === '1';
// 視點、當地時刻、幀數、鏡頭位移、注視點位移、變焦角度、人口比例、日照時差。
const closeUp = process.env.PORTRAITS === 'close';
const portraits = closeUp || process.env.PORTRAITS === '1';
const details = !portraits && ['1', 'study', 'stills', 'groves'].includes(process.env.DETAILS);
const canal = !portraits && !details && process.env.CANAL === '1';
const still = [0, 0, 0];
const tours = canal ? [
  // 航道短片，末兩項為運河專用的起始秒數及播放倍率。其他物件依原來鐘速活動。
  [168, 8.1, 60, [-3, .21, 2.2], [-1, .41, .1], -2],
  [159, 9.3, 72, still, still, 0, 100, 0, 14, 5],
  [163, 10.22, 48, [-.12, -.14, .02], [.04, 0, 0], -2],
  [167, 10, 54, [-.49, 0, 3.5], [.1, -.08, 1.8], -4],
  [162, 15.2, 52, [-.48, .12, 2.4], [-.3, 0, 1], -1],
  [170, 9.1, 64, [-1.45, -.64, 3.7], [1, 0, 1.8], -2],
  [160, 8.45, 72, [-.41, .75, -1.5], [.2, 0, 2], 1, 100, 0, 12.5, 5],
  [161, 10.2, 72, [-19, 9, 7], [0, 0, 6], 0],
  [164, 18.89, 66, [-4.1, 1.45, 2.9], [0, -.3, 0], -1],
  [171, 9.7, 92, [-26, 15, 28], [0, 0, 80], 0, 100, 0, 0, 32],
] : [
  [9, 7.55, 76, [125, -82, -91], [27, -5, -72], -2],
  [15, 8.68, 80, [38, -14, -29], [5, 2, 3], -1],
  [103, 9.55, 56, [1.42, -5.7, -4.2], [-0.16, 0, -0.11], -1],
  [47, 10.35, 63, [-1.72, 0.32, -0.78], [-1, 0.08, 0.33], -2],
  [126, 10.47, 48, [-.23, -.24, -.35], [-.67, -.55, -.15], -3],
  [130, 10.55, 55, [-1.09, -0.1, 0.71], [-0.14, 0.25, 0.53], -2],
  [131, 10.65, 52, [1.02, 0.38, -0.26], [0.52, 0.12, 0.31], -0.8],
  [134, 10.81, 57, [-0.135, -0.38, -0.54], [0.064, -0.08, 0.21], -2],
  [136, 10.92, 40, [0.06, -0.076, -0.116], [0.061, -0.023, -0.05], -1],
  [97, 11.13, 64, [-1.2, -0.04, -0.18], [0.4, 0.08, 0.26], -1],
  [111, 11.51, 41, [-0.042, 0.16, 0.225], [0, 0.03, -0.1], 1, 0],
  [119, 11.62, 48, [0.12, 0.082, -0.18], [0.1, 0.04, -0.08], -1, 0],
  [148, 11.67, 44, [0.21, 0.25, -0.325], [0.037, -0.21, 0.019], -1, 0],
  [115, 11.8, 99, [-1.09, -6.28, -1.18], [0.74, -2.38, -1.78], 15],
  [44, 10.31, 62, [0.84, 0.13, -0.7], [1, 0.12, 1.83], -5],
  [117, 10.47, 44, [0.055, -0.026, 0.192], [0.14, -0.16, 0.04], -1],
  [147, 11.34, 51, [1.21, 0.31, 0.46], [0.13, 0.4, 0.02], -2, 0],
  [75, 11.8, 66, [0.82, 1.11, -0.53], [0.63, 0.73, 0.44], -6],
  [49, 10.22, 61, [-0.22, 0.24, 0.27], [0.07, 0.16, -0.44], 1],
  [155, 10.34, 47, [2.54, -0.13, -3.45], [0.81, -0.045, 0.08], -2, 0],
  [51, 10.05, 58, [0.22, 0.13, -0.185], [-0.15, 0.06, 0.19], 2],
  [72, 10, 46, [0.061, -0.029, -0.077], [-0.018, -0.011, -0.026], 1],
  [109, 9.55, 50, [-0.082, -0.025, 0.29], [0.006, 0.09, 0.18], 2, 0],
  [110, 9.8, 51, [0.043, 0.038, -0.245], [0, 0.012, 0.22], 1, 0],
  [128, 10, 39, [-0.125, 0.053, -0.012], [0.009, -0.002, -0.004], -1, 0],
  [78, 10, 70, [-0.139, 0.037, -0.227], [0.018, 0.019, -0.077], 2, 0],
  [123, 14.75, 70, [1.24, 0.68, 1.13], [-0.08, 0.25, 0.04], -4],
  [12, 15.65, 72, [-6.4, -1.4, -3.52], [0.55, -0.17, -1.69], -4],
  [3, 16.24, 71, [-0.93, -0.09, -0.31], [2.1, 3.6, -0.42], 1],
  [129, 17.27, 94, [-30, -5, -30], [7, 24, 84], -2, 100, 0.47],
  [118, 19.15, 62, [0.36, 0.11, 0.18], [0.1, 0.32, -0.26], -1],
  [122, 19.22, 61, [-0.12, 0.27, -0.037], [0.08, 0.42, 0], 1, 0],
  [144, 19.34, 45, [-0.096, 0.016, -0.049], [-0.039, 0.002, 0.033], -1, 0],
  [38, 19.52, 57, [0.24, 0.039, 0.27], [0, 0.28, 0.139], -3, 0],
  [156, 19.57, 49, [0.058, 0.043, 0.114], [0.048, 0.055, 0.088], -2, 0],
  [69, 20.5, 111, [0, 0.22, -3.97], [0, 1.14, -0.8], -6, 0],
];

// 16 秒的連續動作檢查。保留步行時的速度與每個機位的起始動作。
const harbor = [
  [186, 15.3, 57, [-.054, -.009, -.025], [-.028, -.009, .003], -1],
  // 反打商人，保持同一攤位的交談進度。
  [71, 15.3, 72, [.044, .011, -.092], [.041, .008, -.008], -5,
    100, 0, 0, 1, places[185].startTime + 57 / fps],
  [187, 10, 150, [.67, .093, -.48], [.89, .021, .1], -1],
  [188, 15.8, 105, [-41, -17, 4], [-18, -9, -26], 1.8],
];
// 19 秒。兩個攤位各自使用連續時間，讓前一鏡中的聆聽接到反打的答話。
// 第十一項覆寫對話起始秒數，第十二項只調整取景，不更改可遊玩的預設鏡位。
const market = [
  [21, 9.1, 60, [9, -5, -18], [5, 0, -9], -2],
  [96, 10, 54, [-3.12, .013, .063], [-1.4, -.17, .15], -1],
  [186, 15.3, 66, [-.052, -.007, -.015], [-.028, -.014, .002], -2, 100, 0, 0, 1, 4.76, 20],
  [71, 15.3, 60, [.029, .012, -.044], [.021, .012, .006], -2, 100, 0, 0, 1, 7.51, 22],
  [73, 10, 48, [.017, .015, .012], [.012, -.013, 0], -1, 100, 0, 0, 1, 3.96, 21],
  [72, 10, 60, [-.029, .009, -.015], [-.018, .008, -.004], -2, 100, 0, 0, 1, 5.96, 20],
  [178, 10.15, 48, [4, 4, -8], [-3, 1, -6], 2],
  [188, 16.33, 60, [-29, 12, 6], [-24, 3, -14], 1.5],
];
// 兩次正反打之間不重設表情的時間。先留出足夠畫幅給額頭和下顎，
// 再徐徐推近。20 秒，首尾分別在住宅街口及外港。
const closeShots = [
  [96, 10, 48, [-2.12, .015, .18], [-1.5, .44, .56], -2],
  [72, 10, 84, [-.016, .004, -.012], [-.012, .006, -.004], -1.15, 100, 0, 0, 1, 1, 16.8],
  [73, 10, 60, [.018, .008, .014], [.013, -.005, -.002], -1, 100, 0, 0, 1, 4.5, 18.5],
  [21, 15.3, 48, [12, -4, -11], [11, -2, 4], -2],
  [186, 15.3, 72, [-.033, -.01, .005], [-.027, -.017, .004], -2.2, 100, 0, 0, 1, 4.6, 19.4],
  [71, 15.3, 60, [.019, .008, -.032], [.012, .009, .002], -.8, 100, 0, 0, 1, 7.6, 19],
  [178, 11.3, 48, [-7, 1.5, 5.5], [-3, .5, -1], 1],
  [188, 15.7, 60, [13, 15, -22], [-5, 8, -7], 2.5],
];
// SUNLIGHT=1 依序拍攝外港、街市、神殿與住宅街。只加速日照，
// 人物、樹葉和水面都沿用鏡頭的 24 fps 時間軸。
const sunlight = [
  [188, 15.33, 96, [-24, -6, -11], [-20, -3, -13], -1.4, 81, .77],
  [96, 15.94, 96, [-3, .04, .17], [-2, .1, 1.1], -1, 72, .7],
  [12, 16.46, 96, [-4.5, -.25, 1.1], [1, 0, 0], -1.5, 68, .62],
  [95, 16.73, 96, [-2.5, 0, -.12], [-2, -.23, .93], -.65, 66, .7],
];
// 外港到市集，兩次極近拍分別保留明處與遮蔭處的膚色。
const detailStudy = [
  [188, 16.52, 72, [-25, -6, -9], [-15, -3, -6], -1.8, 78],
  [142, 15.82, 72, [16, -4, 10], [13, -2, 8], -1.5, 65],
  [80, 10, 72, [.31, .075, -.1], [.15, .1, -.08], -1.3, 70],
  [72, 10, 72, [.023, 0, .003], still, -2, 100, 0, .1, 1, .1, 21],
  [186, 15.3, 72, [-.014, .003, .002], still, -1.2, 100, 0, 3.5, 1, 3.5, 16],
];
// 對照時固定時刻、眼位和動作相位，單張照片取五次子曝光。
const studyStills = [
  [72, 10, 2.6, 16], [186, 12, 5.12, 12], [71, 11.3, 8.15, 17], [73, 11.7, 4.5, 17],
  [188, 10], [178, 10], [41, 10], [21, 17], [142, 10], [82, 10], [80, 10], [182, 9],
].map(([id, hour, time = 0, fov]) => [id, hour, 1, still, still, 0, 100, 0, time, 1, time, fov]);

// 從田界一路降到樹下。只在攝影腳本覆寫三個外城機位，保留遊覽選單的視點。
const groves = [
  [41, 11.6, 72, [68, -18, -41], [38, -2, -17], -1.7, 50, 0, 0, 1, 0, 28,
    { eye: [944, 600, 3627], aim: [830, 0, 2813] }],
  [41, 14.9, 72, [-47, -5, 72], [-24, -2, 55], -2, 50, 0, 0, 1, 0, 17,
    { aim: [436, 9, 2920] }],
  [142, 12, 72, [6.1, -1.1, 5.3], [6.4, -.8, 3.2], -1, 50, 0, 0, 1, 0, 34,
    { eye: [-743, 46, 1829], aim: [-653, 13, 1911] }],
  [82, 15.95, 72, [-5.8, -1.9, 1.9], [-2, 1.6, -2], -1.1, 50],
  [80, 15.1, 72, [.79, 0, -.68], [.47, .98, -.1], -2, 50],
];
const cityTour = !canal && process.env.SUNLIGHT === '1' ? sunlight : tours;
const portraitTour = closeUp ? closeShots : market;
const detailTour = { study: detailStudy, stills: studyStills, groves }[process.env.DETAILS] ?? harbor;
const townTour = details ? detailTour : cityTour;
const shots = portraits ? portraitTour : townTour;
const first = Number(process.env.FIRST ?? 0);
const end = Number(process.env.END ?? shots.length);
const errors = [];
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
});
try {
  const page = await browser.newPage({
    viewport: canal ? { width: 787, height: 443 } : { width: 1574, height: 885 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(90000);
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(m.text())) errors.push(m.text());
  });
  await page.route('**/@vite/client*', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: 'export const createHotContext = () => ({}); export function updateStyle(){} export function removeStyle(){}',
  }));
  await page.route('**/src/main.js*', async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    const body = code.replace('  enter();', '  window.tourView = view;')
      .replace('footpaths(walk, Math.floor(Math.random() * 1e9))', 'footpaths(walk, 8296)')
      .replace('fleet(scene, view.sea)', 'fleet(scene, view.sea, 6317)');
    await route.fulfill({ response, body });
  });
  await page.goto(new URL('?view=1&hour=10&hold=1&population=100&quality=100', origin).href);
  await page.waitForFunction(() => window.tourView || !document.querySelector('#status button').hidden);
  assert.deepEqual(errors, []);
  const size = await page.evaluate(({ rate, locations }) => {
    const { render, renderer, sea, camera, clock } = window.tourView;
    const canvas = renderer.domElement;
    camera.userData.clean = true;
    window.tourFrame = (shot, frame, samples) => {
      const [id, hour, frames, track, aim, zoom, population = 100, span = 0] = shot;
      const v = { ...locations[id - 1], ...shot[12] };
      const depart = shot[8] ?? 0;
      const pace = shot[9] ?? 1;
      const fraction = frame / Math.max(1, frames - 1);
      const t = frame / rate;
      const shipTime = depart + pace * t;
      sea.passage.offset = shipTime - t;
      const f = .66 * fraction + .34 * (3 - 2 * fraction) * fraction ** 2;
      const eye = v.eye.map((n, i) => n + track[i] * f);
      const target = v.aim.map((n, i) => n + aim[i] * f);
      const ship = id === 103 ? 0 : v.vessel;
      for (const point of [eye, target]) {
        const [x, , z] = point;
        if (ship != null) {
          const p = { x, z };
          sea.follow(p, ship, 0, shipTime);
          point[0] = p.x;
          point[2] = p.z;
        } else if (v.orbit) {
          const a = v.orbit * t;
          point[0] = x * Math.cos(a) + z * Math.sin(a);
          point[2] = z * Math.cos(a) - x * Math.sin(a);
        }
        if (v.speed) point[2] += v.speed * t;
      }
      camera.userData.featured = v.featured;
      camera.userData.portrait = Number(Boolean(v.featured?.market));
      camera.userData.population = population / 100;
      clock.set(hour + span * f);
      sea.time.value = t + (shot[10] ?? v.startTime ?? 0);
      camera.position.fromArray(eye);
      camera.lookAt(...target);
      camera.fov = (shot[11] ?? v.fov) + f * zoom;
      camera.updateProjectionMatrix();
      if (!samples) {
        for (let i = 0; i < 3; i += 1) render(0, 0);
        return null;
      }
      for (let i = 0; i < samples; i += 1) render(0, 0, i);
      return canvas.toDataURL('image/jpeg', .969).split(',')[1];
    };
    return [canvas.width, canvas.height];
  }, { rate: fps, locations: places });
  assert.deepEqual(size, canal ? [960, 540] : [1920, 1080]);
  const passes = preview ? { city: 1, canal: 4 } : { city: 4, canal: 1 };
  let index = 0;
  for (const [i, shot] of shots.entries()) {
    const [view, , frames] = shot;
    const count = preview ? Math.min(3, frames) : frames;
    const samples = frames === 1 ? 5 : passes[canal ? 'canal' : 'city'];
    if (i >= first && i < end) {
      await page.evaluate((segment) => window.tourFrame(segment, 0, 0), shot);
      for (let k = 0; k < count; k += 1) {
        const number = preview ? Math.round((frames - 1) * k / 2) : k;
        const jpeg = await page.evaluate(([segment, n, passes]) => window.tourFrame(segment, n, passes),
          [shot, number, samples]);
        assert.deepEqual(errors, []);
        const bytes = Buffer.from(jpeg, 'base64');
        assert.ok(bytes.length > (canal ? 6000 : 20000));
        await writeFile(join(folder, (index + k) + '.jpg'), bytes);
      }
      const fault = await page.evaluate(() => window.tourView.renderer.getContext().getError());
      assert.equal(fault, 0);
      console.log({ shot: i, view, firstFrame: index, count });
    }
    index += count;
  }
  console.log({ fps, frames: index, size, preview });
} finally {
  await browser.close();
}
