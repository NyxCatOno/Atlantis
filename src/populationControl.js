import { initialQuality, qualityPercent, saveQuality } from './quality.js';
import { initialMode, modeKey, saveMode } from './renderMode.js';
import { initialSettings, resetSettings, saveSettings, settingsKey } from './advancedSettings.js';
import advancedControls from './advancedControls.js';

const key = 'atlantis.population';
const half = 50;

export function populationPercent(value) {
  if (value == null || String(value).trim() === '') return half;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : half;
}

export function initialDensity(browser) {
  if (!browser) return half;
  const query = new URLSearchParams(browser.location.search);
  if (query.has('population')) return populationPercent(query.get('population'));
  try {
    return populationPercent(browser.localStorage.getItem(key));
  } catch {
    return half;
  }
}

export default function populationControl(camera, onOpen, onChange, applyQuality) {
  const button = document.getElementById('population');
  const panel = document.getElementById('population-panel');
  const modeButtons = panel.querySelectorAll('[data-mode]');
  const cinematic = panel.querySelector('[data-mode="cinematic"]');
  const performancePanel = document.getElementById('performance-panel');
  const basics = panel.querySelector('.settings-presets');
  const actions = panel.querySelector('.settings-actions');
  const slider = document.getElementById('density');
  const output = document.getElementById('density-value');
  const presets = panel.querySelectorAll('[data-density]');

  const detail = document.getElementById('quality');
  const percentage = document.getElementById('quality-value');
  const levels = panel.querySelectorAll('[data-quality]');
  const toggle = document.getElementById('advanced-toggle');
  const advanced = document.getElementById('advanced-panel');
  const reset = document.getElementById('settings-reset');
  const custom = document.getElementById('settings-custom');
  let settings = camera.userData.settings ?? initialSettings(window);
  let mode = initialMode(window);
  let timer;

  function updateTitle() {
    const badge = custom.hidden ? '' : ' · Custom';
    button.title = mode === 'performance'
      ? 'Settings · Performance · 60 FPS target'
      : `Settings · Cinematic · Population ${slider.value}% / Quality ${detail.value}%${badge}`;
  }
  function apply() {
    window.clearTimeout(timer);
    timer = null;
    applyQuality(detail.valueAsNumber, settings, mode);
    onChange();
  }
  function flushQuality() {
    if (timer != null) apply();
  }
  function schedule() {
    // 拖曳時先更新刻度，等手指停下再一次換掉所有貼圖。
    window.clearTimeout(timer);
    timer = window.setTimeout(flushQuality, 140);
  }

  const paint = advancedControls((name, value) => {
    settings = saveSettings(window, { ...settings, [name]: value });
    refresh();
    if (name === 'texture') schedule();
    else apply();
  });
  function refresh() {
    paint(settings);
    const automatic = Object.keys(settings).length === 0;
    custom.hidden = automatic;
    reset.hidden = automatic;
    updateTitle();
  }
  function paintMode() {
    const fast = mode === 'performance';
    const focused = document.activeElement;
    const hidingFocus = fast
      ? basics.contains(focused) || actions.contains(focused) || advanced.contains(focused)
      : performancePanel.contains(focused);
    modeButtons.forEach((choice) => {
      const selected = choice.dataset.mode === mode;
      choice.setAttribute('aria-pressed', String(selected));
      if (selected && hidingFocus) choice.focus({ preventScroll: true });
    });
    if (fast && !advanced.hidden) expand(false);
    basics.hidden = fast;
    actions.hidden = fast;
    performancePanel.hidden = !fast;
    if (!panel.hidden) panel.scrollTo({ top: 0, behavior: 'instant' });
    updateTitle();
  }

  // 另一分頁更新後，避免用舊值蓋掉它的選項。關閉面板時不打斷取景或拍照。
  let staleSettings = false;
  let staleMode = false;
  function syncSettings() {
    if (panel.hidden || (!staleSettings && !staleMode)) return;
    if (staleSettings) settings = initialSettings(window);
    if (staleMode) {
      const next = initialMode(window);
      if (mode !== next) {
        mode = next;
        paintMode();
      }
    }
    staleSettings = false;
    staleMode = false;
    refresh();
    apply();
  }
  window.addEventListener('storage', (event) => {
    if (event.key !== settingsKey && event.key !== modeKey && event.key !== null) return;
    if (event.storageArea !== window.localStorage) return;
    if (event.key === settingsKey || event.key === null) staleSettings = true;
    if (event.key === modeKey || event.key === null) staleMode = true;
    syncSettings();
  });
  function switchMode(next) {
    if (mode === next) return mode;
    staleMode = false;
    mode = saveMode(window, next);
    paintMode();
    apply();
    return mode;
  }
  function toggleMode() {
    return switchMode(mode === 'performance' ? 'cinematic' : 'performance');
  }
  modeButtons.forEach((choice) => {
    choice.onclick = () => switchMode(choice.dataset.mode);
  });
  reset.onclick = () => {
    settings = saveSettings(window, resetSettings(settings));
    toggle.focus({ preventScroll: true });
    refresh();
    apply();
  };
  function expand(open) {
    advanced.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (panel.hidden) return;
    const top = open ? toggle.offsetTop - 12 : 0;
    panel.scrollTo({ top: Math.max(0, top) });
  }
  toggle.onclick = () => expand(advanced.hidden);
  window.addEventListener('resize', () => paint(settings));
  panel.addEventListener('keydown', (event) => {
    if (event.target.tagName !== 'SELECT' || event.key === 'Escape'
      || event.ctrlKey || event.altKey || event.metaKey) return;
    // 焦點留在選單時，移動鍵不可觸發原生字首跳選（A → Auto、S → Standard）。
    const shortcut = event.code === 'KeyH' || event.code === 'KeyC';
    if (shortcut || /^Key[WASDQEZM]$/.test(event.code)) event.preventDefault();
    if (!shortcut) event.stopPropagation();
  });

  function quality(value, save = true) {
    const n = qualityPercent(value);
    detail.value = n;
    percentage.value = `${n}%`;
    detail.setAttribute('aria-valuetext', n ? `${n}%` : '0% · Minimum');
    levels.forEach((level) => {
      level.setAttribute('aria-pressed', String(level.dataset.quality === detail.value));
    });
    if (save) {
      // 主畫質只改變 Auto 項目的基準，手動值留到逐項選 Auto 或按 Reset。
      saveQuality(n, window);
      schedule();
    }
    refresh();
  }
  detail.oninput = () => quality(detail.value);
  levels.forEach((level) => {
    level.onclick = () => quality(level.dataset.quality);
  });

  function set(value, save = true) {
    const percent = populationPercent(value);
    camera.userData.population = percent / 100;
    slider.value = percent;
    const label = percent ? `${percent}%` : '0% · No people';
    slider.setAttribute('aria-valuetext', label);
    output.value = `${percent}%`;
    presets.forEach((preset) => {
      preset.setAttribute('aria-pressed', String(preset.dataset.density === slider.value));
    });
    updateTitle();
    if (!save) return;
    onChange();
    try {
      window.localStorage.setItem(key, slider.value);
    } catch {
      // 瀏覽器若禁用儲存，仍可調整本頁的人口。
    }
    const url = new URL(window.location.href);
    if (url.searchParams.has('population')) {
      url.searchParams.set('population', slider.value);
      window.history.replaceState(window.history.state, '', url);
    }
  }

  function close(restoreFocus = false) {
    if (panel.hidden) return;
    panel.hidden = true;
    expand(false);
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) button.focus({ preventScroll: true });
  }

  button.onclick = () => {
    if (!panel.hidden) {
      close(true);
      return;
    }
    onOpen();
    panel.hidden = false;
    syncSettings();
    panel.scrollTo({ top: 0, behavior: 'instant' });
    button.setAttribute('aria-expanded', 'true');
    const first = mode === 'performance' ? cinematic : slider;
    first.focus({ preventScroll: true });
  };
  slider.oninput = () => set(slider.value);
  presets.forEach((preset) => {
    preset.onclick = () => set(preset.dataset.density);
  });
  function outside({ target }) {
    if (!panel.hidden && !panel.contains(target) && !button.contains(target)) close();
  }
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);
  set(initialDensity(window), false);
  quality(initialQuality(window), false);
  paintMode();
  return { close, panel, flushQuality, toggleMode };
}
