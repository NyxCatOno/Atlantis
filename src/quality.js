// Query overrides apply to this visit. Only manual changes update storage.
const medium = 50;
const key = 'atlantis.quality';
export function qualityPercent(value) {
  if (value == null || String(value).trim() === '') return medium;
  const number = Number(value);
  if (!Number.isFinite(number)) return medium;
  return Math.max(0, Math.min(100, 25 * Math.round(number / 25)));
}

export function initialQuality(browser) {
  if (!browser) return medium;
  const query = new URLSearchParams(browser.location.search);
  if (query.has('quality')) return qualityPercent(query.get('quality'));
  try {
    return qualityPercent(browser.localStorage.getItem(key));
  } catch {
    return medium;
  }
}

export function saveQuality(percent, browser) {
  const value = String(qualityPercent(percent));
  try {
    browser.localStorage.setItem(key, value);
  } catch {
    // 拒絕儲存時仍可在當頁切換。
  }
  const url = new URL(browser.location.href);
  if (url.searchParams.has('quality')) {
    url.searchParams.set('quality', value);
    browser.history.replaceState(browser.history.state, '', url);
  }
}

export function qualityBudget(percent, mobile = false) {
  const i = qualityPercent(percent) / 25;
  // 鏡頭停住時水面和人船仍在移動。兩種視角沿用同一檔更新率。
  const animationRate = [24, 30, 40, 60, Infinity][i];
  return {
    percent: i * 25,
    edge: [128, 256, 512, 1024, Infinity][i],
    aniso: [1, 1, 2, 4, Infinity][i],
    pixels: Math.min([380000, 650000, 1050000, 1620000, 2640000][i], mobile ? 1120000 : Infinity),
    scale: [.68, .8, .95, 1.1, 1.22][i],
    shadow: Math.min([1024, 1536, 2048, 3072, 4096][i], mobile ? 2048 : 4096),
    ao: Math.min([3, 4, 6, 8, 12][i], mobile ? 6 : 12),
    mirror: [0, .3125, .5, .75, 1][i],
    refraction: Math.min([320, 448, 608, 864, 1152][i], mobile ? 608 : 1152),
    idleRate: animationRate,
    movingRate: animationRate,
  };
}
