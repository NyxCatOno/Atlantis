import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import staticCache, { packCity, unpackCity } from '../src/staticCache.js';
import { buildLandscape } from '../src/land.js';
import { prepareTextures, takeTexture } from '../src/textureBake.js';
import { harborGround } from '../src/harborGround.js';
import landUse from '../src/landUse.js';
import config from '../vite.config.js';

function replace(t, key, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, key, previous);
    else delete globalThis[key];
  });
}

function memoryStore() {
  const records = new Map();
  const storage = {
    records,
    open() {
      const request = {
        result: {
          close() {},
          transaction() {
            let pending;
            const operation = {
              abort() {},
              objectStore: () => ({
                clear() {},
                get: (key) => ({ result: records.get(key) }),
                put: (data, key) => {
                  pending = [key, data];
                  return { result: key };
                },
              }),
            };
            queueMicrotask(() => {
              if (pending && storage.full) operation.onabort();
              else {
                if (pending) {
                  records.clear();
                  records.set(...pending);
                }
                operation.oncomplete();
              }
            });
            return operation;
          },
        },
      };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  return storage;
}

test('同一建置可重複取得一致版本，熱更新時停用', () => {
  const version = (command) => config({ command }).define.__ATLANTIS_STATIC_VERSION__;
  assert.match(JSON.parse(version('build')), /^[a-f0-9]{64}$/);
  assert.equal(version('build'), version('build'));
  assert.equal(version('serve'), undefined);
});

test('二進位快取保留資料類型、視圖範圍及精度，拒絕錯版或截斷紀錄', () => {
  const input = {
    wind: new Uint8Array([1, 2, 3, 4]).subarray(1, 4),
    slip: new Uint8ClampedArray([76, 67]),
    geometry: [new Uint32Array([78601]), new Float32Array([.125, -7.48])],
  };
  const bytes = packCity(input, 'Ἀτλαντὶς');
  assert.deepEqual(unpackCity(bytes, 'Ἀτλαντὶς'), input);
  assert.equal(unpackCity(bytes, 'v2'), null);
  assert.equal(unpackCity(bytes.slice(0, -1), 'Ἀτλαντὶς'), null);
  new Uint32Array(bytes)[1] = 0xffffffff;
  assert.equal(unpackCity(bytes, 'Ἀτλαντὶς'), null);
});

test('停用 IndexedDB、私密模式、開啟被阻擋或逾時皆可正常建城', async (t) => {
  replace(t, 'indexedDB', undefined);
  assert.equal(staticCache('v1'), null);
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    get() { throw new DOMException('Private', 'SecurityError'); },
  });
  assert.equal(staticCache('v1'), null);
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true, writable: true, value: { open() { throw new Error('Storage denied'); } },
  });
  assert.equal(await staticCache('v1').read(), null);
  const request = {};
  globalThis.indexedDB = { open: () => request };
  const blocked = staticCache('v1').read();
  request.onblocked();
  assert.equal(await blocked, null);
  const cache = staticCache('v1', 5);
  assert.equal(await cache.read(), null);
  assert.equal(await cache.save(), false);
  let closed = false;
  request.result = { close() { closed = true; } };
  request.onsuccess();
  assert.ok(closed);
});

test('冷建與快取重建的外城、農田地形、樹林、門窗與市集碰撞一致，配額失敗不覆蓋舊版', async (t) => {
  const storage = memoryStore();
  replace(t, 'indexedDB', storage);
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const context = new Proxy({
    createImageData: pixels,
    getImageData: (x, y, w, h) => pixels(w, h),
  }, { get: (ctx, key) => ctx[key] ?? (() => context) });
  replace(t, 'document', { createElement: () => ({ getContext: () => context }) });
  replace(t, 'Worker', class {
    constructor() { throw new Error('Cache hit must bypass the worker'); }
  });
  replace(t, 'ImageData', class {
    constructor(data) { this.data = data; }
  });
  const material = new THREE.MeshStandardMaterial();
  const mats = new Proxy({}, { get: () => material });
  const cold = staticCache('v1');
  assert.equal(await cold.read(), null);
  const scene = new THREE.Scene();
  buildLandscape({ scene, mats }, cold);
  const maps = {
    wind: new Uint8Array(512 * 512 * 4).fill(29),
    foliage: { data: new Uint8Array(1024 * 640 * 4), width: 1024, height: 640 },
    roads: new Uint8Array(4096 * 256 * 4),
    slip: new Uint8ClampedArray(1536 * 2048 * 4),
  };
  cold.draft.maps = maps;
  const original = cold.draft;
  assert.ok(await cold.save());
  assert.equal(storage.records.size, 1);
  assert.ok(storage.records.get('v1') instanceof ArrayBuffer);
  // 只改動快照標頭，保留正確版本、區段位移與完整二進位資料。
  const bytes = storage.records.get('v1');
  const header = new Uint8Array(bytes, 12, new Uint32Array(bytes, 0, 3)[1]);
  const intact = header.slice();
  const json = new TextDecoder().decode(intact);
  for (const corrupt of [
    ({ suburbs }) => { suburbs.records.find((r) => r.roof).roof = 1; },
    ({ suburbs }) => { suburbs.records.find((r) => r.roof).roof[2] = 9; },
    ({ suburbs }) => { suburbs.records.find((r) => r.court).court[2] = 8; },
    ({ suburbs }) => { suburbs.trunks[0].radius = 0; },
    ({ grid }) => { grid.seed = -1; },
    ({ grid }) => { grid.parameters.innerRadius = 0; },
  ]) {
    const snapshot = JSON.parse(json);
    corrupt(snapshot.city);
    header.fill(32);
    header.set(new TextEncoder().encode(JSON.stringify(snapshot)));
    const damaged = staticCache('v1');
    assert.equal(await damaged.read(), null);
    assert.deepEqual(damaged.draft, {});
  }
  header.set(intact);
  const warm = staticCache('v1');
  const ready = prepareTextures(null, null, warm);
  const image = takeTexture('wind');
  await ready;
  assert.deepEqual(image.data, maps.wind);
  assert.notEqual(image.data.buffer, storage.records.get('v1'));
  assert.ok(takeTexture('slip'));
  const harbor = { userData: {} };
  harborGround(harbor, landUse)(0, 1550, .2, 16, 22);
  assert.deepEqual(harbor.userData.harbor.image.data, maps.roads);
  const replay = new THREE.Scene();
  buildLandscape({ scene: replay, mats }, warm);
  assert.equal(replay.children.length, scene.children.length);
  scene.children.forEach((mesh, i) => {
    const other = replay.children[i];
    assert.equal(other.name, mesh.name);
    if (!mesh.isInstancedMesh) return;
    assert.equal(other.count, mesh.count);
    assert.deepEqual(other.instanceMatrix.array, mesh.instanceMatrix.array);
    assert.deepEqual(other.instanceColor?.array, mesh.instanceColor?.array);
    assert.deepEqual(other.boundingSphere, mesh.boundingSphere);
    assert.notEqual(other.instanceMatrix.array.buffer, storage.records.get('v1'));
  });
  for (const key of ['streets', 'woodland']) {
    const cached = replay.userData.updateCity[key].image.data;
    assert.deepEqual(cached, scene.userData.updateCity[key].image.data);
    assert.notEqual(cached.buffer, storage.records.get('v1'));
  }
  const ground = scene.getObjectByName('coastal plain').geometry;
  const copy = replay.getObjectByName('coastal plain').geometry;
  for (const [name, attribute] of Object.entries(ground.attributes)) {
    assert.deepEqual(copy.attributes[name].array, attribute.array);
  }
  assert.deepEqual(copy.index.array, ground.index.array);
  const market = (surface) => {
    const calls = [];
    const add = (...args) => calls.push(args);
    surface.userData.indexMarket(add, add);
    return calls;
  };
  assert.deepEqual(market(replay), market(scene));
  const newer = staticCache('v2');
  assert.equal(await newer.read(), null);
  newer.draft = original;
  storage.full = true;
  assert.equal(await newer.save(), false);
  assert.ok(storage.records.has('v1'));
});
