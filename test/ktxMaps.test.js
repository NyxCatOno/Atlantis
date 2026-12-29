import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CompressedTexture, NoColorSpace, RGBA_ASTC_4x4_Format, RGBA_BPTC_Format, SRGBColorSpace,
} from 'three';
import {
  KHR_DF_MODEL_UASTC, KHR_DF_TRANSFER_LINEAR, KHR_DF_TRANSFER_SRGB, KHR_SUPERCOMPRESSION_ZSTD, read,
} from 'three/addons/libs/ktx-parse.module.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import approved from '../src/ktxManifest.js';
import loadKtxMaps from '../src/ktxMaps.js';
import { qualityBudget } from '../src/quality.js';
import { registerTexture, setTextureBudget } from '../src/textureBudget.js';

test('核准的 KTX2 皆為 UASTC、Zstd、含完整層級，保留原圖與本機轉碼器', () => {
  const asset = (path) => new URL(`../public/${path}`, import.meta.url);
  for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
    const bundled = new URL(`../node_modules/three/examples/jsm/libs/basis/${file}`, import.meta.url);
    assert.deepEqual(readFileSync(asset(`basis/${file}`)), readFileSync(bundled));
  }
  assert.ok(approved.length > 0);
  assert.equal(new Set(approved).size, approved.length);
  assert.equal(approved.includes('rough_wood_nor_gl'), false);
  for (const name of approved) {
    assert.ok(existsSync(asset(`textures/${name}.jpg`)), name);
    const data = read(readFileSync(asset(`textures/${name}.ktx2`)));
    const [descriptor] = data.dataFormatDescriptor;
    assert.equal(data.supercompressionScheme, KHR_SUPERCOMPRESSION_ZSTD, name);
    assert.equal(descriptor.colorModel, KHR_DF_MODEL_UASTC, name);
    const transfer = name.endsWith('_diff') ? KHR_DF_TRANSFER_SRGB : KHR_DF_TRANSFER_LINEAR;
    assert.equal(descriptor.transferFunction, transfer, name);
    const { pixelWidth, pixelHeight, levels } = data;
    assert.equal(levels.length, Math.floor(Math.log2(Math.max(pixelWidth, pixelHeight))) + 1, name);
    levels.forEach(({ uncompressedByteLength }, i) => {
      const blocksX = Math.ceil(Math.max(1, pixelWidth >> i) / 4);
      const blocksY = Math.ceil(Math.max(1, pixelHeight >> i) / 4);
      assert.equal(uncompressedByteLength, blocksX * blocksY * 16, name);
    });
  }
});

function compressedMap(format) {
  const levels = Array.from({ length: 12 }, (_, i) => ({
    width: 2048 >> i,
    height: Math.max(1, 1024 >> i),
    data: new Uint8Array([i]),
  }));
  return new CompressedTexture(levels, 2048, 1024, format);
}

test('ASTC、BC7 兩次換檔都從原始 mip 切片，原尺寸與位元組可完全復原', () => {
  for (const format of [RGBA_ASTC_4x4_Format, RGBA_BPTC_Format]) {
    setTextureBudget(qualityBudget(100));
    const texture = compressedMap(format);
    const { mipmaps, image } = texture;
    texture.anisotropy = 4;
    const disposed = [];
    texture.addEventListener('dispose', () => disposed.push(texture.image.width));
    registerTexture(texture);
    for (const percent of [0, 100, 50, 25, 75, 0, 100]) {
      const budget = qualityBudget(percent);
      setTextureBudget(budget);
      const width = Math.min(2048, budget.edge);
      const start = Math.log2(2048 / width);
      assert.equal(texture.image.width, width);
      assert.equal(texture.image.height, width / 2);
      assert.equal(texture.mipmaps[0], mipmaps[start]);
      assert.equal(texture.mipmaps.length, mipmaps.length - start);
      assert.equal(texture.mipmaps[0].data[0], start);
      assert.equal(texture.anisotropy, Math.min(4, budget.aniso));
    }
    assert.equal(texture.image, image);
    assert.equal(texture.mipmaps, mipmaps);
    assert.deepEqual(disposed, [2048, 128, 2048, 512, 256, 1024, 128]);
  }
});

test('無壓縮格式時不建立轉碼器，個別失敗保留 JPG 退路，結束後釋放 Worker', async (t) => {
  const { Worker } = globalThis;
  t.after(() => { globalThis.Worker = Worker; });
  globalThis.Worker = class {};
  const unsupported = { extensions: { has: () => false } };
  assert.equal((await loadKtxMaps(unsupported)).size, 0);
  const renderer = { extensions: { has: (name) => name === 'EXT_texture_compression_bptc' } };
  const dispose = t.mock.method(KTX2Loader.prototype, 'dispose', () => {});
  t.mock.method(KTX2Loader.prototype, 'init', async () => {});
  const load = t.mock.method(KTX2Loader.prototype, 'loadAsync', async (url) => {
    if (url === `./textures/${approved[0]}.ktx2`) throw new Error('missing file');
    return compressedMap(RGBA_BPTC_Format);
  });
  const result = await loadKtxMaps(renderer);
  assert.equal(load.mock.callCount(), approved.length);
  assert.equal(result.size, approved.length - 1);
  assert.ok(!result.has(approved[0]));
  for (const [name, texture] of result) {
    assert.equal(texture.colorSpace, name.endsWith('_diff') ? SRGBColorSpace : NoColorSpace);
    assert.equal(texture.flipY, false);
    assert.equal(texture.generateMipmaps, false);
  }
  assert.equal(dispose.mock.callCount(), 1);
});
