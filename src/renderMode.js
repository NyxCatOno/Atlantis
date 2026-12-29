// 效能版只暫時替換渲染預算，不能將簡化值寫入原有的畫質與人口設定。
export const modeKey = 'atlantis.mode';

function normalize(value) {
  return value === 'performance' ? 'performance' : 'cinematic';
}

export function initialMode(browser) {
  const query = new URLSearchParams(browser?.location?.search);
  if (query.has('mode')) return normalize(query.get('mode'));
  try {
    return normalize(browser.localStorage.getItem(modeKey));
  } catch {
    return 'cinematic';
  }
}

export function saveMode(browser, value) {
  const mode = normalize(value);
  try {
    browser.localStorage.setItem(modeKey, mode);
  } catch {
    // 禁用儲存時仍可在本頁切換。
  }
  const url = new URL(browser.location.href);
  if (url.searchParams.has('mode')) {
    url.searchParams.set('mode', mode);
    browser.history.replaceState(browser.history.state, '', url);
  }
  return mode;
}

// 鏡頭雖然停住，近處臉部仍在說話。只在全畫質且臉部入鏡時提高靜止幀率。
export function frameRateFor(quality, moving, portrait) {
  if (moving) return quality.movingRate;
  if (quality.percent === 100 && !quality.performance && portrait > .04) return 30;
  return quality.idleRate;
}

// 保留上一幀等候垂直同步的餘數。否則在 60 Hz 螢幕上，逐幀從零
// 計時會把 24 FPS 降到 20。長時間停留在背景時不追趕舊幀。
export function nextFrameTime(now, due, rate) {
  const period = 1000 / rate;
  return (now < due - .5 || now - due >= period ? now : due) + period;
}
