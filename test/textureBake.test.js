import assert from 'node:assert/strict';
import test from 'node:test';
import { Texture } from 'three';
import { harborGround } from '../src/harborGround.js';
import { landUse } from '../src/outerCity.js';
import canopy, { crownInputs } from '../src/outerCrown.js';
import { prepareTextures, takeTexture } from '../src/textureBake.js';
import { foliageAtlas, tradeRoads, weatherSlip, wind } from '../src/texturePixels.js';
import seeded from '../src/seeded.js';

test('四張貼圖經 Worker 移交後和同步計算逐位元組相同，原始枝葉仍可使用', async (t) => {
  const { self, ImageData, Worker } = globalThis;
  t.after(() => Object.assign(globalThis, { self, ImageData, Worker }));
  const scope = {};
  globalThis.self = scope;
  await import('../src/textureWorker.js');
  let detached;
  let terminated = false;
  globalThis.Worker = class {
    postMessage(input, transfer) {
      scope.postMessage = (output, buffers) => {
        this.onmessage({ data: structuredClone(output, { transfer: buffers }) });
        detached = buffers.map((buffer) => buffer.byteLength);
      };
      scope.onmessage({ data: structuredClone(input, { transfer }) });
    }

    terminate() { terminated = true; }
  };
  globalThis.ImageData = class {
    constructor(data) { this.data = data; }
  };

  const random = seeded(28231);
  random();
  const seed = random.state();
  assert.equal(seeded(seed)(), random());
  const data = { width: 32, height: 16, data: new Uint8ClampedArray(32 * 16 * 4).fill(135) };
  const expected = weatherSlip(structuredClone(data), seed);
  let clay;
  const canvas = { getContext: () => ({ putImageData(image) { clay = image.data; } }) };
  const baking = prepareTextures(crownInputs, () => ({ canvas, data, seed }));
  const normals = takeTexture('wind');
  assert.equal(normals.data, null);
  await baking;

  assert.equal(data.data.byteLength, 0);
  assert.deepEqual(detached, [0, 0, 0, 0]);
  assert.ok(terminated);
  assert.deepEqual(normals.data, wind());
  assert.equal(takeTexture('slip'), canvas);
  assert.deepEqual(clay, expected.data);
  const trees = crownInputs();
  assert.ok(trees.trees.every((tree) => tree.posArr.byteLength > 0));
  assert.ok(trees.leaves.data.byteLength > 0);
  assert.deepEqual(canopy(new Texture()).material.map.image, foliageAtlas(trees));
  const material = { userData: {} };
  harborGround(material, landUse);
  assert.deepEqual(material.userData.harbor.image.data, tradeRoads(landUse));
  for (const name of ['wind', 'foliage', 'roads', 'slip']) {
    assert.equal(takeTexture(name), undefined);
  }
});

test('無 Worker 或載入失敗時回到同步計算，已建立的海面也有完整法線', async (t) => {
  const { Worker } = globalThis;
  t.after(() => { globalThis.Worker = Worker; });
  globalThis.Worker = undefined;
  await prepareTextures();
  assert.equal(takeTexture('wind'), undefined);
  globalThis.Worker = class {
    postMessage() { this.onerror({ preventDefault() {} }); }

    terminate() {}
  };
  const baking = prepareTextures(crownInputs, () => ({ data: { data: new Uint8ClampedArray(4) } }));
  const image = takeTexture('wind');
  await baking;
  assert.deepEqual(image.data, wind());
  assert.equal(takeTexture('foliage'), undefined);
});
