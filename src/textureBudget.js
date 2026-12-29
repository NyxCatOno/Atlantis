import { initialQuality, qualityBudget } from './quality.js';

// 只縮放一般影像貼圖。查表、陰影、環境探針與地形資料仍使用其原始座標。
const assets = new Map();
let budget = qualityBudget(initialQuality(globalThis.window));

function update(texture, { image, anisotropy }) {
  const { width, height } = image;
  const ratio = budget.edge / Math.max(width, height);
  let level = image;
  if (ratio < 1) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    // 縮圖只繪製一次，使用軟體畫布，避免另外佔用全尺寸 GPU 紋理。
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context) {
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      level = canvas;
    }
  }
  // WebGL2 的不可變儲存區不可直接改尺寸。釋放舊層，保留材質所引用的 Texture。
  if (texture.image !== level || texture.anisotropy !== Math.min(budget.aniso, anisotropy)) {
    texture.dispose();
    if (texture.image !== image) {
      texture.image.width = 0;
      texture.image.height = 0;
    }
    texture.image = level;
    texture.anisotropy = Math.min(budget.aniso, anisotropy);
    texture.needsUpdate = true;
  }
}

export function registerTexture(texture) {
  if (!texture?.image?.width || !texture.image.height) return texture;
  if (!assets.has(texture)) {
    const { image, anisotropy } = texture;
    assets.set(texture, { image, anisotropy });
    update(texture, assets.get(texture));
  }
  return texture;
}

export function setTextureBudget(next) {
  if (next.percent === budget.percent) return;
  budget = { ...next };
  assets.forEach((asset, texture) => update(texture, asset));
}
