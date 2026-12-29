import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import { finish, isDeck } from '../src/marineFinish.js';
import shipyard, { vesselSize } from '../src/shipyard.js';

const materials = {
  sail: new THREE.MeshStandardMaterial(),
  planks: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }),
};
const boat = shipyard(2, materials, true);
const hull = boat.children.find((part) => part.material === materials.planks);
const { position, boatFinish } = hull.geometry.attributes;
const { half, long } = vesselSize(2);

test('航行及繫泊船的踏板區分漁、貨、客用途，漁具保留各自的局部紋理座標', () => {
  const tackle = [finish.bob, finish.net, finish.wicker];
  for (const docked of [false, true]) {
    for (const [type, deck] of [[2, finish.fishingDeck], [0, finish.cargoDeck], [3, finish.deck]]) {
      const vessel = shipyard(type, materials, true, docked, docked);
      const body = vessel.children.find((part) => part.material === materials.planks);
      const { boatFinish: kinds, uv } = body.geometry.attributes;
      const bounds = new Map(tackle.map((kind) => [kind, new THREE.Box2()]));
      const point = new THREE.Vector2();
      let boards = 0;
      for (let i = 0; i < kinds.count; i += 1) {
        const kind = kinds.getX(i);
        point.fromBufferAttribute(uv, i);
        if (isDeck(kind) && point.x < 0) {
          assert.equal(kind, deck);
          assert.ok(point.y >= -1e-6 && point.y <= 1 + 1e-6);
          boards += 1;
        }
        bounds.get(kind)?.expandByPoint(point);
      }
      assert.ok(boards > 0);
      for (const [kind, box] of bounds) {
        if (type !== 2) assert.ok(box.isEmpty());
        else {
          // 浮子的 U 座標依序展開，網身和藤片各用一個週期。
          const span = box.getSize(point);
          assert.ok(box.min.x >= 0 && box.max.x <= (kind === finish.bob ? 4 : 1));
          assert.ok(box.min.y >= 0 && box.max.y <= 1);
          assert.ok(span.x > (kind === finish.bob ? 3 : .9) && span.y > .7);
        }
      }
    }
  }
});

test('近景漁具併入船身並維持十六位索引，沒有貨船的陶罐', () => {
  assert.equal(boat.children.length, shipyard(2, materials, false).children.length);
  assert.equal(boat.children.filter((part) => part.material === materials.planks).length, 1);
  assert.ok(position.count < 65536);
  assert.ok(hull.geometry.index.array instanceof Uint16Array);
  assert.ok(!boatFinish.array.includes(finish.clay));
});

test('魚籠、線桶和網卷各自接觸甲板，中央走道與繩梯底部淨空', () => {
  const contact = [Infinity, Infinity, Infinity];
  for (let i = 0; i < position.count; i += 1) {
    const x = Math.abs(position.getX(i));
    const y = position.getY(i);
    const z = position.getZ(i);
    // 只量桅杆和後排座板之間的艙內配件，略過甲板板材和固定釘。
    if (z < -2.6 || z > -.71 || x > 1.18 || y < .706 || y > 1.68) continue;
    const kind = boatFinish.getX(i);
    if (isDeck(kind) || kind === finish.iron) continue;
    const gap = y - (.741 + .49 * (.066 * Math.round(z / (.066 * long))) ** 4);
    assert.ok(gap > -.0001);
    const beam = half * (1 - (z / long) ** 2) ** .665;
    assert.ok(x >= .4 && x < beam * .89);
    const item = position.getX(i) > 0 ? 0 : z < -1.68 ? 1 : 2;
    contact[item] = Math.min(contact[item], gap);
  }
  for (const gap of contact) assert.ok(gap < .002);
});

test('魚籠口能透視至實底，網卷的兩道綁索各自束緊網身', () => {
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1.5);
  const height = (x) => {
    ray.ray.origin.set(x, 1.72, -1.261);
    return ray.intersectObject(hull)[0].point.y;
  };
  const bottom = height(-.8);
  assert.ok(bottom > .76 && bottom < .81);
  assert.ok(height(-.62) > 1.44);
  const width = (z) => {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < position.count; i += 1) {
      // 量捲芯，排除外層綁繩和垂下來的繩結。
      if (boatFinish.getX(i) !== finish.net || Math.abs(z - position.getZ(i)) > .032) continue;
      const x = position.getX(i);
      if (x < .4 || x > 1.12 || position.getY(i) > 1.37) continue;
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
    assert.ok(min < max);
    return max - min;
  };
  const loose = width(-1.839);
  assert.ok(loose > .3);
  for (const at of [-2.087, -1.232]) assert.ok(width(at) < loose - .035);
});
