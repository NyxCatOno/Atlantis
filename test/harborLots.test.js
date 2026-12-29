import assert from 'node:assert/strict';
import test from 'node:test';
import { buildYards, harborLot, lotSize, orchardEdge, packingYard } from '../src/harborLots.js';
import landUse from '../src/landUse.js';
import { plantStreetBeds, streetBed } from '../src/streetBeds.js';

const { abs, atan2, cos, hypot, sin, PI } = Math;

test('外港原有店面、堤岸、街井和露臺不移位，相鄰背街不交叉', () => {
  const point = (angle, radius) => {
    const { street } = landUse(radius * sin(angle), radius * cos(angle));
    return harborLot(angle, radius, 24, street);
  };
  for (const [x, z] of [[40, 1480], [1578, 220], [128, -1464], [25, -1681]]) {
    assert.equal(point(atan2(x, z), hypot(x, z)), null);
  }
  let bends = 0;
  let turns = 0;
  for (let i = 0; i < 480; i += 1) {
    const angle = i * PI / 240;
    assert.equal(point(angle, 1369), null);
    assert.equal(point(angle, 1750), null);
    let previous = 1369;
    for (let radius = 1397; radius <= 1733; radius += 28) {
      const lot = point(angle, radius);
      const r = radius + (lot?.offset ?? 0);
      assert.ok(r > previous + 16 && r < 1741);
      previous = r;
      if (!lot) continue;
      assert.ok(landUse(r * sin(angle), r * cos(angle)).street >= 21);
      const [w, d] = lotSize(lot, 21, 19, -.04);
      assert.ok(w >= 8 && d >= 8);
      assert.ok((lot.turn ? w : d) + 4 < lot.depth);
      if (lot.turn) turns += 1;
      if (abs(lot.offset) > 10 && abs(lot.bend) > .1) bends += 1;
    }
  }
  assert.ok(bends > 350 && turns > 500);
});

test('裝卸院朝向可重現，遮簷及倉舍避開商路和外港步道', () => {
  const layouts = new Set();
  for (let i = 0; i < 1100; i += 1) {
    const angle = i * 2.4;
    const r = 1397 + (i % 13) * 28;
    const site = { angle, x: r * sin(angle), z: r * cos(angle), span: 18 + (i % 15) };
    const yard = packingYard(site);
    assert.deepEqual(yard, packingYard(site));
    assert.equal(packingYard({ ...site, span: 14 }), null);
    if (!yard) continue;
    const { x, z, yaw, w, d, side, open, tiled, bays } = yard;
    layouts.add([side, open, tiled, bays].join(','));
    for (const sign of [1, -1]) {
      const u = (w * .5 + .43) * sign;
      for (const v of [-2.74 - d / 2 - .43, d / 2 + 3.52]) {
        const px = x + u * cos(yaw) + v * sin(yaw);
        const pz = z - u * sin(yaw) + v * cos(yaw);
        assert.ok(landUse(px, pz).street > 10);
        assert.ok(hypot(px, pz) > 1378 && hypot(px, pz) < 1750);
      }
    }
  }
  assert.ok(layouts.size >= 18);
});

test('樹叢延伸到外港步道以外，讓開商路，草根貼著無石緣的地面', () => {
  const positions = [];
  const b = {
    group(x, y, z, a, draw) {
      assert.equal(y, 12);
      assert.ok(hypot(x, z) >= 1747 && hypot(x, z) < 1755);
      assert.ok(abs(sin(17 * a)) >= .096 && landUse(x, z).street >= 19);
      assert.ok(z < 0 || abs(x) >= 160);
      positions.push([x, z]);
      draw();
    },
  };
  orchardEdge(b, { groundPlan() {}, grove() {} });
  assert.ok(positions.length > 150 && positions.length < 400);
  streetBed(b, [[0, 0], [4, 4]], 16, 620, 1450, .3, true);
  let plants = 0;
  plantStreetBeds(b, (kind, x, y) => {
    assert.equal(y, 12);
    plants += 1;
  });
  assert.ok(plants > 0);
});

test('倉庫廊下的陶甕避開遮簷木柱、院牆和門扇', () => {
  const walls = [];
  const jars = [];
  const b = {
    group(x, y, z, yaw, draw) { draw(); },
    box(material, x, y, z, w, h, d) {
      if (y - h / 2 < 1.73) walls.push({ x, z, w, d });
    },
  };
  let count = 0;
  for (let i = 0; i < 512; i += 1) {
    const angle = i * 2.4;
    const r = 1397 + (i % 13) * 28;
    const site = { angle, x: r * sin(angle), z: r * cos(angle), span: 18 + (i % 15) };
    walls.length = 0;
    jars.length = 0;
    buildYards(b, {
      commons: [site], groundPlan() {}, roofs: { roof() {} },
      pot(x, z, size) { jars.push({ x, z, radius: .41 * size }); },
    });
    for (const jar of jars) {
      count += 1;
      for (const wall of walls) {
        const dx = Math.max(0, abs(jar.x - wall.x) - wall.w / 2);
        const dz = Math.max(0, abs(jar.z - wall.z) - wall.d / 2);
        assert.ok(hypot(dx, dz) > jar.radius + .04);
      }
    }
  }
  assert.ok(count > 150);
});
