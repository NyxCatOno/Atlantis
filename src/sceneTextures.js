import { registerTexture } from './textureBudget.js';
import { LoadingManager, TextureLoader } from 'three';

const manager = new LoadingManager();
const loader = new TextureLoader(manager);
let batch = Promise.resolve();
let failure;

// 樹皮在模組匯入時就開始載入，船木可能到下一批才加入。保留所有批次的第一個錯誤。
manager.onStart = () => {
  batch = new Promise((resolve) => {
    manager.onLoad = resolve;
  });
};
manager.onError = (url) => {
  failure ??= new Error(`Could not load texture ${url}`);
};

export function sceneTexture(url) {
  return loader.load(url, registerTexture);
}

export async function texturesReady() {
  await batch;
  if (failure) throw failure;
}
