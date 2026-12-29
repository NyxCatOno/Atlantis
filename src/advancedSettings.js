import { qualityBudget } from './quality.js';

export const settingsKey = 'atlantis.settings';
const detail = [0, 50, 100];
export const settingLevels = {
  scale: [50, 65, 80, 100, 125],
  texture: [128, 256, 512, 1024, 2048],
  shadows: [0, 25, 50, 75, 100],
  mirror: detail,
  flora: detail,
  canopy: detail,
  water: detail,
};
const residents = ['people', 'carriages', 'ships'];
const switches = ['haze', ...residents, 'fps'];

// 僅接收明列的欄位。數字限制在兩端，區間內不認得的檔位回到自動。
export function cleanSettings(value) {
  const result = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [name, levels] of Object.entries(settingLevels)) {
    if (!Object.hasOwn(value, name) || !Number.isFinite(value[name])) continue;
    const choice = Math.min(levels.at(-1), Math.max(levels[0], value[name]));
    if (levels.includes(choice)) result[name] = choice;
  }
  for (const name of switches) {
    if (Object.hasOwn(value, name) && typeof value[name] === 'boolean') result[name] = value[name];
  }
  return result;
}

export function initialSettings(browser) {
  try {
    return cleanSettings(JSON.parse(browser.localStorage.getItem(settingsKey)));
  } catch {
    return {};
  }
}

export function saveSettings(browser, overrides) {
  const settings = cleanSettings(overrides);
  try {
    if (Object.keys(settings).length) browser.localStorage.setItem(settingsKey, JSON.stringify(settings));
    else browser.localStorage.removeItem(settingsKey);
  } catch {
    // 私密模式與儲存額度不足時，維持本頁的設定。
  }
  return settings;
}

export function resetSettings(overrides, group) {
  const settings = cleanSettings(overrides);
  if (group === 'quality') {
    for (const name of [...Object.keys(settingLevels), 'haze']) delete settings[name];
  } else if (group === 'population') {
    for (const name of residents) delete settings[name];
  } else return {};
  return settings;
}

export function resolveBudget(percent, overrides, mobile = false, mode = 'cinematic') {
  if (mode === 'performance') {
    return {
      ...qualityBudget(0, mobile),
      performance: true,
      scale: 1,
      pixels: mobile ? 1120000 : 2560 * 1440,
      idleRate: 60,
      movingRate: 60,
      shadow: 0,
      ao: 0,
      haze: false,
      planar: 0,
      mirror: 0,
      refraction: mobile ? 256 : 384,
      water: 0,
      canopy: 0,
      flora: 0,
    };
  }
  const budget = qualityBudget(percent, mobile);
  const options = cleanSettings(overrides);
  if (options.scale !== undefined) {
    budget.scale = Math.min(options.scale, mobile ? 100 : 125) / 100;
    // 獨立檔位以裝置實體像素為基準。桌機超採樣至多 4K，觸控裝置至多 1080p。
    budget.pixels = mobile ? 2073600 : Math.min(8294400, 5760000 * budget.scale ** 2);
  }
  if (options.texture !== undefined) {
    const tier = settingLevels.texture.indexOf(options.texture);
    const { edge, aniso } = qualityBudget(tier * 25);
    Object.assign(budget, { edge, aniso });
  }
  if (options.shadows !== undefined) {
    const tier = options.shadows / 25;
    budget.shadow = [0, 1024, 2048, 3072, 4096][tier];
    budget.ao = [0, 4, 6, 8, 12][tier];
  }
  if (options.mirror !== undefined) {
    budget.planar = options.mirror;
    budget.mirror = options.mirror / 100;
  }
  for (const name of ['haze', 'flora', 'canopy', 'water']) {
    if (options[name] !== undefined) budget[name] = options[name];
  }
  if (options.water !== undefined) {
    budget.refraction = options.water === 0 ? 0 : qualityBudget(options.water).refraction;
  }
  return budget;
}

// 在舊有的 DPR、面積上限和互動倍率之後，等比限制長邊，保留雙數畫素。
export function renderSize(width, height, dpr, budget, multiplier = 1, limit = Infinity) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const ratio = Math.min(dpr * budget.scale, Math.sqrt(budget.pixels / (w * h))) * multiplier;
  const edge = Math.max(2, Math.floor(limit / 2) * 2);
  const scale = Math.min(ratio, edge / Math.max(w, h));
  return [w, h].map((value) => Math.max(2, Math.round(value * scale / 2) * 2));
}

// 進入彩現迴圈的密度已由 0–100% 正規化為 0–1。
export function resolvePopulation(density, overrides, performance = false) {
  const total = Number.isFinite(density) ? Math.min(1, Math.max(0, density)) : 1;
  // 用相同的抽樣順位，只限制各類上限。切換畫質時不會重新抽選航線或住民。
  const limit = (key, cap) => {
    if (overrides?.[key] === false) return 0;
    return performance ? Math.min(total, cap) : total;
  };
  return {
    total,
    people: limit('people', .10),
    carriages: limit('carriages', .12),
    ships: limit('ships', .50),
  };
}
