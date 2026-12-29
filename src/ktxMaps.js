import {
  LoadingManager, NoColorSpace, RGBA_ASTC_4x4_Format, RGBA_BPTC_Format, SRGBColorSpace,
} from 'three';
import approved from './ktxManifest.js';

// 整批共用一個轉碼器。沒有 ASTC／BC7 的裝置直接用原圖，避免解碼成較低精度的格式。
export default async function loadKtxMaps(renderer) {
  const maps = new Map();
  if (!approved.length || !renderer || typeof Worker === 'undefined'
    || typeof WebAssembly === 'undefined') return maps;
  const { extensions } = renderer;
  if (!extensions.has('WEBGL_compressed_texture_astc')
    && !extensions.has('EXT_texture_compression_bptc')) return maps;

  let loader;
  let timer;
  try {
    const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
    const manager = new LoadingManager();
    loader = new KTX2Loader(manager).setTranscoderPath('./basis/').setWorkerLimit(2).detectSupport(renderer);
    // 個別檔案損毀或無法取得時，僅該張退回 JPEG。Worker 遭 CSP 阻擋也不能卡住首屏。
    const jobs = approved.map(async (name) => {
      const texture = await loader.loadAsync(`./textures/${name}.ktx2`);
      if (texture.isCompressedTexture && texture.mipmaps.length > 1
        && [RGBA_ASTC_4x4_Format, RGBA_BPTC_Format].includes(texture.format)) {
        texture.colorSpace = name.endsWith('_diff') ? SRGBColorSpace : NoColorSpace;
        maps.set(name, texture);
      } else {
        texture.dispose();
      }
    });
    await Promise.race([
      Promise.allSettled([loader.init(), ...jobs]),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          manager.abort();
          resolve();
        }, 12000);
      }),
    ]);
  } catch {
    // 動態模組載入失敗時保留原本的材質載入路徑。
  } finally {
    clearTimeout(timer);
    loader?.dispose();
  }
  return maps;
}
