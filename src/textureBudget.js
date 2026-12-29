import { initialQuality, qualityBudget } from './quality.js';

// 一般影像以原圖縮放，壓縮貼圖沿用預先算好的各級資料。
const assets = new Map();
let budget = qualityBudget(initialQuality(globalThis.window));

function update(texture, { image, anisotropy, mipmaps }) {
  const aniso = Math.min(budget.aniso, anisotropy);
  if (mipmaps) {
    // 直接挑選第一個符合邊長的層級，保留所有來源供下次升檔，絕不畫到 Canvas。
    const index = mipmaps.findIndex((level) => Math.max(level.width, level.height) <= budget.edge);
    const first = index < 0 ? mipmaps.length - 1 : index;
    const base = mipmaps[first];
    if (texture.mipmaps[0] !== base || texture.anisotropy !== aniso) {
      texture.dispose();
      texture.mipmaps = first ? mipmaps.slice(first) : mipmaps;
      texture.image = first ? { width: base.width, height: base.height } : image;
      texture.anisotropy = aniso;
      texture.needsUpdate = true;
    }
    return;
  }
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
  if (texture.image !== level || texture.anisotropy !== aniso) {
    texture.dispose();
    if (texture.image !== image) {
      texture.image.width = 0;
      texture.image.height = 0;
    }
    texture.image = level;
    texture.anisotropy = aniso;
    texture.needsUpdate = true;
  }
}

export function registerTexture(texture) {
  if (!texture?.image?.width || !texture.image.height) return texture;
  if (!assets.has(texture)) {
    const { image, anisotropy } = texture;
    const mipmaps = texture.isCompressedTexture ? texture.mipmaps : null;
    if (mipmaps && !mipmaps.length) return texture;
    assets.set(texture, { image, anisotropy, mipmaps });
    update(texture, assets.get(texture));
  }
  return texture;
}

export function setTextureBudget(next) {
  if (next.edge === budget.edge && next.aniso === budget.aniso) return;
  budget = { ...next };
  assets.forEach((asset, texture) => update(texture, asset));
}

// 僅由一次性產生、沒有 CPU 讀者的資料貼圖明確指定。Three 已完成上傳與 mipmap
// 才會通知，保留尺寸和來源物件；畫質切換會重採樣的貼圖則永遠保留原圖。
export function releaseStaticPixels(texture) {
  if ((!texture.isDataTexture && !texture.isData3DTexture) || texture.onUpdate) return;
  texture.onUpdate = (uploaded) => {
    if (!assets.has(uploaded)) uploaded.image.data = null;
    uploaded.onUpdate = null;
  };
}
