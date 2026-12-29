import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshStandardMaterial } from 'three';
import { finish, isDeck } from '../src/marineFinish.js';
import shipyard, { vesselSize } from '../src/shipyard.js';

const materials = { planks: new MeshStandardMaterial(), sail: new MeshStandardMaterial() };

for (const type of [0, 2]) {
  test(`${type ? '漁船' : '商船'}倒角兩側的捻縫位置連續，兩端釘痕對準實體釘頭`, () => {
    const boat = shipyard(type, materials, true);
    const hull = boat.children.filter((part) => part.material === materials.planks);
    assert.equal(hull.length, 1);
    const { geometry } = hull[0];
    assert.ok(geometry.index.array instanceof Uint16Array);
    const { position, normal, boatFinish, uv } = geometry.attributes;
    const { long } = vesselSize(type);
    const marks = new Set();
    const heads = new Set();
    const key = (x, z) => [x, z].map((v) => Math.round(v * 1000)).join('/');
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const kind = boatFinish.getX(i);
      if (kind === finish.iron && Math.abs(x) > .3) heads.add(key(x, z));
      if (!isDeck(kind) || uv.getX(i) >= 0) continue;
      const row = Math.round(z / (.066 * long));
      const center = row * .066 * long;
      assert.ok(Math.abs(z - center - (uv.getY(i) - .5) * .065 * long) < 1e-6);
      if (normal.getY(i) < .99) continue;
      assert.ok(Math.abs(y - (.741 + .49 * (row * .066) ** 4)) < 1e-6);
      const stud = -uv.getX(i) * Math.sign(x);
      marks.add(key(stud, center));
    }
    assert.equal(marks.size, 50);
    for (const id of marks) assert.ok(heads.has(id), `缺少釘頭 ${id}`);
  });
}
