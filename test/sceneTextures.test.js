import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, ImageLoader, RepeatWrapping, Texture, TextureLoader } from 'three';
import { cloudAtlas } from '../src/atmosphere.js';
import { portraits } from '../src/people.js';
import { sceneTexture, texturesReady } from '../src/sceneTextures.js';
import seabed from '../src/seabed.js';

function delayedImages(t) {
  const requests = [];
  t.mock.method(ImageLoader.prototype, 'load', function load(url, onLoad) {
    this.manager.itemStart(url);
    requests.push({
      url,
      finish: (ok = true) => {
        if (ok) onLoad({ src: url });
        else this.manager.itemError(url);
        this.manager.itemEnd(url);
      },
    });
  });
  return requests;
}

test('海床和碼頭在首次下潛前載妥，進場等待最後一張船木貼圖', async (t) => {
  const requests = delayedImages(t);
  await texturesReady();
  const refresh = seabed(new Group(), { value: 0 });
  assert.ok(requests.some(({ url }) => url.endsWith('sand_01_diff.jpg')));
  assert.ok(requests.some(({ url }) => url.endsWith('sandstone_cracks_nor_gl.jpg')));
  requests.forEach(({ finish }) => finish());
  await texturesReady();
  const count = requests.length;
  refresh({ x: 0, z: 276 });
  assert.equal(requests.length, count);

  const grain = sceneTexture('ship.jpg');
  sceneTexture('moon.jpg');
  let done = false;
  const waiting = texturesReady().then(() => { done = true; });
  requests[count + 1].finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(done, false);
  requests[count].finish();
  await waiting;
  assert.equal(grain.image.src, 'ship.jpg');
});

test('後續貼圖成功不會掩蓋較早的樹皮貼圖錯誤', async (t) => {
  const requests = delayedImages(t);
  sceneTexture('bark.jpg');
  requests[0].finish(false);
  sceneTexture('ship.jpg');
  requests[1].finish();
  await assert.rejects(texturesReady(), /bark\.jpg/);
});

test('海床跨格正反向及斜向移動與整片重算相同，最低檔入水仍能恢復細節', (t) => {
  t.mock.method(TextureLoader.prototype, 'load', () => new Texture());
  const root = new Group();
  const refresh = seabed(root, { value: 0 });
  const sand = root.children.find(({ geometry }) => geometry.type === 'PlaneGeometry');
  const attributes = ['position', 'uv', 'normal', 'color'];
  const origin = { x: 0, z: 4000 };
  refresh(origin);
  const original = attributes.map((key) => sand.geometry.attributes[key].array.slice());
  const counts = () => root.children.filter((mesh) => mesh.isInstancedMesh).map((mesh) => mesh.count);
  const full = counts();
  const check = () => attributes.forEach((key, i) => {
    assert.ok(original[i].every((n, j) => n === sand.geometry.attributes[key].array[j]), key);
  });
  for (const [x, z] of [[16, 4016], [-16, 4016], [0, 4032], [320, 7200]]) {
    refresh({ x, z });
    refresh(origin);
    check();
  }
  root.userData.throughSurface = true;
  refresh(origin, true);
  assert.notDeepEqual(counts(), full);
  root.userData.throughSurface = false;
  refresh(origin);
  assert.deepEqual(counts(), full);
  check();
});

test('人物檔案遇到 HTTP 錯誤時中止載入', async (t) => {
  t.mock.method(TextureLoader.prototype, 'loadAsync', async () => ({}));
  t.mock.method(globalThis, 'fetch', async (url) => new Response(null, {
    status: url.pathname.endsWith('visages.bin') ? 404 : 200,
  }));
  await assert.rejects(portraits(), /visages\.bin.*404/);
});

test('cloud brightness matches on both repeating edges', () => {
  const atlas = cloudAtlas();
  const { data, width, height } = atlas.image;
  assert.equal(atlas.wrapS, RepeatWrapping);
  assert.equal(atlas.wrapT, RepeatWrapping);
  assert.ok(data.some((value) => value !== data[0]));
  const gaps = [];
  for (let x = 0; x < width; x += 1) {
    gaps.push(Math.abs(data[x] - data[(height - 1) * width + x]));
  }
  for (let y = 0; y < height; y += 1) {
    gaps.push(Math.abs(data[y * width] - data[(y + 1) * width - 1]));
  }
  // Each axis can introduce one level of rounding at the shared corners.
  const largest = Math.max(...gaps);
  assert.ok(largest <= 2, `Cloud seam differs by ${largest} levels`);
});

test('diving adds stable seagrass without growing the mesh pool', (t) => {
  t.mock.method(TextureLoader.prototype, 'load', () => new Texture());
  const root = new Group();
  const refresh = seabed(root, { value: 0 });
  const grass = () => root.children.filter((mesh) => mesh.geometry?.attributes.blade);
  const batches = grass();
  assert.equal(batches.length, 2);
  const origin = { x: 0, z: 4000 };
  const visit = (position, compact, diving) => {
    refresh(position, compact, diving);
    const current = grass();
    assert.equal(current.length, batches.length);
    return current.reduce((sum, mesh, index) => {
      assert.equal(mesh, batches[index]);
      assert.ok(mesh.count <= mesh.instanceMatrix.count);
      assert.ok(mesh.count <= mesh.geometry.attributes.bankSlope.count);
      return sum + mesh.count;
    }, 0);
  };
  const compact = visit(origin, true, false);
  const baseline = visit(origin, false, false);
  const full = visit(origin, false, true);
  assert.ok(full > baseline && full > compact);
  const transforms = () => batches.map((mesh) => mesh.instanceMatrix.array.slice(0, mesh.count * 16));
  const before = transforms();
  visit({ x: 320, z: 7200 }, false, true);
  assert.equal(visit(origin, false, true), full);
  assert.deepEqual(transforms(), before);
  assert.equal(visit(origin, false, false), baseline);
});
