import { wind, windSize } from './texturePixels.js';

// 預先產生的資料只交付一次，建立貼圖後不再由此處持有。
const prepared = new Map();

export function takeTexture(name) {
  const value = prepared.get(name);
  prepared.delete(name);
  return value;
}

export async function prepareTextures(crownInputs, paintSlip, cache) {
  if (typeof Worker === 'undefined') return;

  // 海面在下載材質前就需要這個物件。首幀會等候所有像素填妥。
  const image = { data: null, width: windSize, height: windSize };
  prepared.set('wind', image);
  let worker;
  let timeout;
  try {
    const snapshot = cache && await cache.read();
    if (snapshot) {
      const { slip, roads, foliage } = snapshot.maps;
      const canvas = document.createElement('canvas');
      canvas.width = 1536;
      canvas.height = 2048;
      canvas.getContext('2d').putImageData(new ImageData(slip, canvas.width, canvas.height), 0, 0);
      // 拆開長期持有的資料，任何單張貼圖都不應延長整座城市的快取壽命。
      image.data = snapshot.maps.wind.slice();
      prepared.set('slip', canvas);
      prepared.set('harbor', roads.slice());
      prepared.set('foliage', { ...foliage, data: foliage.data.slice() });
      return;
    }
    worker = new Worker(new URL('./textureWorker.js', import.meta.url), { type: 'module' });
    const { canvas, data, seed } = paintSlip();
    const { width, height } = data;
    const result = await new Promise((resolve, reject) => {
      worker.onmessage = (event) => resolve(event.data);
      worker.onmessageerror = reject;
      worker.onerror = (event) => {
        event.preventDefault();
        reject(event);
      };
      timeout = setTimeout(reject, 5000);
      const slip = { data: data.data, width, height };
      worker.postMessage({ crown: crownInputs(), slip, seed }, [slip.data.buffer]);
    });
    canvas.getContext('2d').putImageData(new ImageData(result.slip, width, height), 0, 0);
    // roads 在 buildCity 完成地塊遮蔽後才寫入，重訪時直接使用最終貼圖。
    if (cache?.draft) cache.draft.maps = result;
    image.data = result.wind;
    prepared.set('slip', canvas);
    prepared.set('roads', result.roads);
    prepared.set('foliage', result.foliage);
  } catch {
    if (cache) {
      cache.saved = null;
      cache.draft = null;
    }
    // 若 Worker 載入或傳輸失敗，補上已建立的水面法線。其餘貼圖照原路徑即時建立。
    if (!prepared.delete('wind')) image.data = wind();
  } finally {
    clearTimeout(timeout);
    worker?.terminate();
  }
}
