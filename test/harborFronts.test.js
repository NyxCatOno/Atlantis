import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import rooflines, { hallRoof, sharedRoof } from '../src/rooflines.js';
import { meadowPlot, packingYard, plantCommons } from '../src/harborLots.js';
import { shutterLeaf, stallShade } from '../src/thresholds.js';
import landUse from '../src/landUse.js';
import seeded from '../src/seeded.js';

test('長屋的兩片坡面與山牆同高，斜撐留在屋簷之內，屋脊覆瓦仍有簡化層', () => {
  const random = seeded(614);
  const parts = [];
  const roofs = rooflines({
    mats: { plaster: new THREE.MeshStandardMaterial(), cloth: new THREE.MeshStandardMaterial() },
    group(x, y, z, a, draw) { draw(); },
    add(...args) { parts.push(args); },
  }, (a, b) => a + random() * (b - a));
  assert.equal(hallRoof(12, 13, 3, { x: 17, z: 19 }, 0), false);
  assert.equal(hallRoof(25, 18, 3, null, 0), false);
  let halls = 0;
  for (let i = 0; i < 500; i += 1) {
    const site = { x: 1240 * random(), z: 1650 * random() };
    const district = 2 * random() - 1;
    const w = 15 + random() * 14;
    const d = 10 + random() * 10;
    if (sharedRoof(w, d, 3, site, district) || !hallRoof(w, d, 3, site, district)) continue;
    halls += 1;
    parts.length = 0;
    roofs.houseRoof(8, w, d, 3, site, district);
    const [slope, closure, braces, cap] = parts;
    assert.equal(parts.length, 4);
    assert.equal(slope[1].attributes.position.count, 12);
    assert.equal(closure[0], 'plaster');
    assert.equal(braces[0], 'wood');
    assert.equal(closure[9], slope[9]);
    assert.equal(closure[10], slope[10]);
    const normals = closure[1].attributes.normal;
    assert.equal(normals.getX(0), -1);
    assert.equal(normals.getX(3), 1);
    braces[1].computeBoundingBox();
    assert.ok(braces[1].boundingBox.max.x * braces[8] <= Math.max(w, d) / 2);
    assert.ok(cap[1].userData.distant.index.count < cap[1].index.count);
  }
  assert.ok(halls > 100 && halls < 210);
});

test('布棚斜撐留在門與轉角之間，開啟木扇時兩片軸心都貼著窗框', () => {
  const openings = [
    { x: 0, y: 0, w: .11, h: .38, door: true },
    ...[-.4, -.2, .2, .4].map((x) => ({ x, y: .224, h: .187, w: .077 })),
  ];
  for (const sign of [-1, 1]) {
    const shade = stallShade(openings, 21, 9.2, sign);
    assert.ok(shade.y - 1.14 > 2.25);
    assert.ok(Math.abs(shade.x) + .525 * shade.width <= 10.5);
    assert.ok(Math.abs(shade.x) - .525 * shade.width > 2.65);
    assert.equal(stallShade(openings, 7.1, 5.2, sign), null);
    for (let i = 0; i < 100; i += 1) {
      const bay = openings[1];
      const panel = shutterLeaf(openings, bay, 21, 9.2, sign, .16 + .01 * i);
      const x = panel.x - sign * .5 * panel.width * Math.cos(panel.yaw);
      const z = panel.z + sign * .5 * panel.width * Math.sin(panel.yaw);
      assert.ok(Math.abs(x - (bay.x + sign * .5 * bay.w) * 21 - sign * .028) < 1e-8);
      assert.ok(Math.abs(z - .085) < 1e-8);
      assert.equal(shutterLeaf(openings, openings[0], 21, 9.2, sign, 1), null);
      assert.equal(shutterLeaf(openings, bay, 21, 4, sign, 1), null);
    }
  }
});

test('港口花草沿土層生長，避開倉庫、商路、井台和放射狀小徑，不增設地面碰撞', () => {
  const commons = [];
  let count = 0;
  for (let i = 1; i < 3400; i += 1) {
    const angle = (i * 2.4) % (Math.PI * 2);
    const r = 1397 + (i % 13) * 28;
    const site = { angle, x: r * Math.sin(angle), z: r * Math.cos(angle), span: 18 + i % 14 };
    commons.push(site);
    const patch = meadowPlot(site);
    assert.deepEqual(meadowPlot(site), patch);
    if (!patch) continue;
    count += 1;
    assert.equal(packingYard(site), null);
    assert.ok(patch.width <= site.span - 8);
    assert.ok(landUse(site.x, site.z).street >= 40);
    assert.ok(Math.abs(site.x) >= 138);
  }
  const b = {};
  let plans = 0;
  plantCommons(b, {
    commons,
    groundPlan(a, r, yaw, w, d, planted) {
      assert.ok(planted && w <= 14 && r > 1390 && a === yaw);
      plans += 1;
    },
  });
  assert.ok(count > 140 && count < 560);
  assert.equal(count, plans);
  assert.equal(b.streetBeds.length, plans);
  assert.ok(b.streetBeds.every((bed) => bed.unedged));
});
