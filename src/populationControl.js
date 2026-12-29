import { qualityPercent, saveQuality } from './quality.js';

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
  const slider = document.getElementById('density');
  const output = document.getElementById('density-value');
  const presets = panel.querySelectorAll('[data-density]');

  const detail = document.getElementById('quality');
  const percentage = document.getElementById('quality-value');
  const levels = panel.querySelectorAll('[data-quality]');
  let timer;
  function flushQuality() {
    if (timer == null) return;
    window.clearTimeout(timer);
    timer = null;
    applyQuality(detail.valueAsNumber);
    onChange();
  }
  function quality(value, save = true) {
    const n = qualityPercent(value);
    detail.value = n;
    percentage.value = `${n}%`;
    detail.setAttribute('aria-valuetext', n ? `${n}%` : '0% · Minimum');
    button.title = `Settings · Population ${slider.value}% / Texture quality · ${n}%`;
    levels.forEach((level) => {
      level.setAttribute('aria-pressed', String(level.dataset.quality === detail.value));
    });
    if (!save) return;
    saveQuality(n, window);
    // 拖曳時先更新刻度，等手指停下再一次換掉所有貼圖。
    window.clearTimeout(timer);
    timer = window.setTimeout(flushQuality, 140);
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
    button.title = `Settings · Population ${label} / Texture quality · ${detail.value}%`;
    output.value = `${percent}%`;
    presets.forEach((preset) => {
      preset.setAttribute('aria-pressed', String(preset.dataset.density === slider.value));
    });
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
    button.setAttribute('aria-expanded', 'true');
    slider.focus({ preventScroll: true });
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
  quality(camera.userData.quality.percent, false);
  return { close, panel, flushQuality };
}
