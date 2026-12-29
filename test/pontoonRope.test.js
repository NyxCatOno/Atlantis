import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshStandardMaterial } from 'three';
import { pontoon } from '../src/dockwork.js';

function sample() {
  const fittings = [];
  const frames = [];
  const mats = { dockwood: new MeshStandardMaterial() };
  pontoon({
    mats,
    box() {},
    cyl() {},
    detailBox(material,x,y,z,w,h,d) {
      if (y < .6) frames.push({ x, y, z, w, h, d });
    },
    add(material, shape, x, y, z, yaw = 0) {
      if (material === 'hemp' || material === mats.pileOak) {
        fittings.push({ material, shape, x, y, z, yaw });
      }
    },
  },94);
  return { fittings, frames, mats };
}

test('繫纜與銅環留有間距，盤繩貼板且不進入候船走道，遠景省去纜尾散股', () => {
  const { fittings } = sample();
  const lines = fittings.filter(({ material }) => material === 'hemp');
  assert.equal(new Set(lines.map(({ shape }) => shape)).size, 2);
  for (const { shape, x, y, yaw } of lines) {
    assert.ok(shape.index.count < 8300 * 3);
    assert.ok(shape.userData.distant.index.count < shape.index.count / 4);
    const p = shape.attributes.position;
    let bottom = Infinity;
    for (let i = 0; i < p.count; i += 1) {
      const u = p.getX(i);
      const h = p.getY(i) + y;
      const v = p.getZ(i);
      bottom = Math.min(bottom,h);
      const across = x + u*Math.cos(yaw) + v*Math.sin(yaw);
      assert.ok(Math.abs(across) > 1);
      if (y === .73) continue;
      const eye = Math.hypot(h-1.041,v);
      assert.ok(Math.hypot(u-.292,eye-.103) > .019);
      assert.ok(Math.hypot(h-1.129, Math.hypot(u-.27,v)-.043) > .016);
      assert.ok(Math.hypot(u,v) > .2389);
    }
    if (y === .73) assert.ok(Math.abs(bottom-.73) < .001);
  }
});

test('原有潛泳淨空與棧板高度不變，八根繫柱共用一個圓木材質及近遠幾何', () => {
  const { fittings, frames, mats } = sample();
  const posts = fittings.filter(({ material }) => material === mats.pileOak);
  assert.equal(posts.length,8);
  assert.equal(new Set(posts.map(({ shape }) => shape)).size,1);
  assert.notEqual(mats.pileOak,mats.dockwood);
  const { shape } = posts[0];
  assert.ok(shape.userData.distant.index.count < shape.index.count * .5);
  assert.ok(Math.abs(Math.min(...frames.map(({ y,h }) => y-h/2))-.18) < .0001);
  assert.ok(frames.every(({ x,z,w,y,h,d }) =>
    Math.abs(x)+w/2 < 1.88 && z-d/2 >= 0 && z+d/2 <= 14.4 && y+h/2 <= .5585));
});
