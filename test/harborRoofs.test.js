import assert from 'node:assert/strict';
import test from 'node:test';
import { courtPlan, buildCourt } from '../src/harborRoofs.js';
import { loadingLoft, packingYard } from '../src/harborLots.js';
import { shadeBays } from '../src/houseEaves.js';
import seeded from '../src/seeded.js';
import { courtFittings } from '../src/roofTerrace.js';

test('街屋長房與兩側短翼各自排水，四種朝向都保留中庭且屋簷不越界', () => {
  const random = seeded(1764);
  const turns = new Set();
  const profiles = new Set();
  let courts = 0;
  let paired = 0;
  assert.equal(courtPlan(null, 22, 18, 9, 1, true), null);
  for (let i = 0; i < 3600; i += 1) {
    const site = { x: 3200 * random() - 1600, z: 3200 * random() - 1600 };
    const w = 8 + 23 * random();
    const d = 10 + 12 * random();
    const h = 4 + 10 * random();
    const args = [site, w, d, h, 2 * random() - 1, i % 2 === 0];
    const plan = courtPlan(...args);
    assert.deepEqual(plan, courtPlan(...args));
    if (!plan) continue;
    const { room, turn, returns } = plan;
    const across = turn % Math.PI !== 0;
    assert.equal(plan.w, across ? d : w);
    assert.equal(plan.d, across ? w : d);
    assert.ok(Math.min(w, d) >= 10.5);
    turns.add(turn);
    courts += 1;
    if (returns.length === 2) paired += 1;
    profiles.add([room.tiled, room.facade === null, returns.length, returns[0].solid].join());
    for (const wing of returns) {
      assert.ok(wing.z - wing.d / 2 - .39 > room.z + room.d / 2 + .39);
      assert.ok(Math.abs(wing.x) - wing.w / 2 - .39 > .71);
    }
    function check(x, y, z, width, height, depth) {
      assert.ok(y >= 0 && width > 0 && height > 0 && depth > 0);
      assert.ok(Math.abs(x) + width / 2 < plan.w / 2 + .415);
      assert.ok(Math.abs(z) + depth / 2 < plan.d / 2 + .415);
    }
    const b = {
      group(x, y, z, yaw, draw) {
        assert.equal(yaw, turn);
        assert.equal(y, h + .181);
        draw();
      },
      box(material, ...args) { check(...args); },
      add(material, geometry) {
        const { detailDistance, distant } = geometry.userData;
        assert.ok(detailDistance <= 314);
        if (distant) assert.ok(distant.index.count < geometry.index.count / 3);
      },
    };
    const roofs = { roof(x, y, z, width, depth, rise) { check(x, y, z, width, rise, depth); } };
    buildCourt(b, { fronts: [], roofs }, plan, h + .181, .22, 'plaster', 'ashlar');
  }
  assert.equal(turns.size, 4);
  assert.equal(profiles.size, 16);
  assert.ok(courts > 1100 && courts < 1700 && paired > 220);
});

test('裝卸閣靠院牆，屋頂留在原倉舍挑簷範圍，裝卸口可容納大甕', () => {
  let total = 0;
  let lofts = 0;
  for (let i = 0; i < 1600; i += 1) {
    const angle = i * 2.4;
    const r = 1397 + (i % 13) * 28;
    const site = { angle, x: r * Math.sin(angle), z: r * Math.cos(angle), span: 18 + i % 15 };
    const yard = packingYard(site);
    if (!yard) continue;
    total += 1;
    const loft = loadingLoft(yard);
    assert.deepEqual(loft, loadingLoft(yard));
    if (!loft) continue;
    lofts += 1;
    assert.equal(Math.sign(loft.x), yard.side);
    assert.ok(Math.abs(loft.x) + loft.w / 2 + .425 < yard.w / 2 + .43);
    assert.ok(loft.w - 2 * loft.cheek > 1.6 && loft.h > 2.29);
  }
  assert.ok(lofts > 120 && lofts < total * .67);
});

test('上層外挑木格柵避開正門上方的曬臺、相鄰窗戶與牆角', () => {
  const openings = [
    { x: 0, y: 0, door: true, w: .16, h: .37 },
    ...[-.47, -.3, -.27, 0, .34].map((x) => ({ x, y: .71, w: .08, h: .16 })),
  ];
  assert.deepEqual(shadeBays(openings, 20, 4), []);
  const bays = shadeBays(openings, 20, 9.3);
  assert.equal(bays.length, 1);
  assert.equal(bays[0].center, .34 * 20);
  assert.ok(bays[0].y > 8 && bays[0].width < 2.83);
});

test('梯口與甕組留在屋頂內，避開主屋、實牆和廊柱', () => {
  const random = seeded(96803);
  let items = 0;
  for (let i = 0; i < 2400; i += 1) {
    const site = { x: 1500 * random(), z: 1750 * random() };
    const plan = courtPlan(site, 10.5 + 18 * random(), 10.5 + 14 * random(), 12, .38, true);
    if (!plan) continue;
    const { room, returns } = plan;
    courtFittings({
      add(material, geo, x, y, z, angle, rx, rz, scale = 1) {
        const jars = material === 'ochreJar';
        const dx = jars ? scale : .815;
        const dz = jars ? scale : 1.12;
        assert.ok(Math.abs(x) + dx < plan.w * .484);
        assert.ok(Math.abs(z) + dz < plan.d * .484);
        assert.ok(z - dz > room.z + room.d / 2);
        for (const wing of returns) {
          if (wing.solid) {
            assert.ok(Math.abs(x - wing.x) > wing.w / 2 + dx
              || Math.abs(z - wing.z) > wing.d / 2 + dz);
          } else {
            // 以整排的柱腳外緣檢查，軸心 0.449，底座半寬 0.035。
            assert.ok(Math.abs(Math.abs(x - wing.x) - wing.w * .449) > wing.w * .035 + dx);
          }
        }
        items += 1;
      },
    }, plan);
  }
  assert.ok(items > 2500);
});
