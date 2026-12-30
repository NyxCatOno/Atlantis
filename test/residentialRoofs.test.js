import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshStandardMaterial, Vector3 } from 'three';
import { bayPlan } from '../src/facade.js';
import { streetJoinery } from '../src/joinery.js';
import { loftPlan, setback } from '../src/harborRoofs.js';
import houseEaves from '../src/houseEaves.js';
import { terraceRoom } from '../src/outerCity.js';
import { pitchedFaces, quarter, roofForms } from '../src/outerRoofs.js';
import rooflines, { hallRoof, returnRoof } from '../src/rooflines.js';
import seeded from '../src/seeded.js';

test('寬木廊、通氣窗和成對窗保留實體窗框、窗燈與開間之間的淨距', () => {
  const profiles = ['plain', 'gallery', 'shop', 'stairs', 'pairs', 'warehouse'];
  const sizes = new Set();
  for (const kind of profiles) {
    for (let column = 0; column < 6; column += 1) {
      for (const upper of [false, true]) {
        for (const offset of [-.102, .102]) {
          const bay = bayPlan(kind, upper, column, .42, .46, offset);
          // Worst case of six bays, 5% bearing and a rounded canvas position.
          assert.ok(Math.abs(bay.offset) + bay.width / 2 + (.5 * .05 + 1 / 768) * 6 < .5);
          assert.ok(bay.height > .18 && bay.drop >= .22 && bay.height + bay.drop < .85);
          sizes.add(bay.width);
        }
      }
    }
  }
  assert.ok(sizes.size >= 5);
});

test('木廊整排共用一組梁，保留原本木框批次且減少幾何數量', () => {
  function measure(gallery) {
    const openings = [{ door: true, x: 0, w: .14, y: 0, h: .36 }];
    for (let i = 0; i < 6; i += 1) {
      openings.push({
        x: (i + .5) / 6 - .5, y: .57, w: .665 / 6, h: .224,
        galleryColumn: gallery ? i : null,
      });
    }
    const materials = [];
    streetJoinery({
      group(x, y, z, angle, draw) { draw(); },
      add(material, mesh) {
        if (material === 'wood') materials.push(mesh);
      },
    }, { userData: { openings } }, 18, 10, 15, false);
    assert.equal(materials.length, 4);
    assert.equal(new Set(materials).size, 1);
    return materials[0];
  }
  const gallery = measure(true);
  gallery.computeBoundingBox();
  assert.equal(gallery.boundingBox.min.x, -.5);
  assert.equal(gallery.boundingBox.max.x, .5);
  assert.equal(measure(false).index.count - gallery.index.count, 5 * 2 * 36);
});

test('退縮的第二或第三層保留原總高度、店面與側向通道，四個方向均有可用的露臺', () => {
  assert.equal(setback(null, .8, 25, 19, 14, 3), null);
  const kinds = new Set();
  const elevations = new Set();
  let count = 0;
  for (let i = 0; i < 1200; i += 1) {
    const site = { x: 1400 * Math.cos(i), z: 1400 * Math.sin(i) };
    const district = quarter(site.x, site.z);
    const w = 12.1 + (i % 17);
    const d = 12.1 + (i % 13);
    const stories = 2 + i % 2;
    const height = 4.25 * stories;
    const args = [site, district, w, d, height, stories];
    const room = setback(...args);
    if (!room) continue;
    count += 1;
    assert.deepEqual(room, setback(...args));
    assert.ok(Math.abs(room.h + room.base - height) < 1e-7);
    assert.ok(room.base >= (stories === 3 ? 7.3 : 4.7));
    assert.ok(room.h > 3.4 && room.w >= 8.69 && room.d >= 8.69);
    assert.ok(Math.abs(room.x) + room.w / 2 + .43 <= w / 2 + .285);
    assert.ok(Math.abs(room.z) + room.d / 2 + .43 <= d / 2 + .285);
    const exposure = room.flank ? (w - room.w) / 2 + Math.abs(room.x)
      : (d - room.d) / 2 + Math.abs(room.z);
    assert.ok(exposure > 3);
    kinds.add([room.flank, room.side].join());
    elevations.add(room.facade);
  }
  assert.equal(kinds.size, 4);
  assert.equal(elevations.size, 4);
  assert.ok(count > 365 && count < 710);
});

test('風亭長短跨、單雙通氣口與擋風牆不改動下一座宅地，屋簷不越界', () => {
  const rng = seeded(914);
  const material = new MeshStandardMaterial();
  let draws = 0;
  let width;
  let depth;
  let offset;
  let vents;
  let sheltered;
  let across;
  const kinds = new Set();
  const roofs = rooflines({
    mats: { plaster: material, cloth: material },
    group(x, y, z, yaw, draw) {
      if (!offset) offset = { x, z };
      else across = yaw !== 0;
      draw();
    },
    box(m, x, y, z, w, h, d) {
      if (m === 'shadow') vents += 1;
      if (m === 'plaster' && w < 1) sheltered = true;
      assert.ok(Math.abs(offset.x + x) + w / 2 <= width / 2 + .415);
      assert.ok(Math.abs(offset.z + z) + d / 2 <= depth / 2 + .415);
    },
    add(m, geometry, x, y, z, yaw, pitch, roll, length, rise, run) {
      if (m !== 'teal' && m.name !== 'fired clay') return;
      assert.ok(Math.abs(offset.x) + (across ? run : length) / 2 <= width / 2 + .415);
      assert.ok(Math.abs(offset.z) + (across ? length : run) / 2 <= depth / 2 + .415);
      assert.ok(rise <= .33 * run);
    },
  }, (a = 0, b = 1) => {
    draws += 1;
    return a + (b - a) * rng();
  });
  for (let i = 0; i < 200; i += 1) {
    width = 8 + i % 18;
    depth = 11 + i % 13;
    offset = null;
    sheltered = false;
    vents = 0;
    draws = 0;
    const high = i % 2 === 0;
    roofs.pavilion(width, depth, 11, high, { x: 1470 + i * 27.67, z: 270 });
    assert.equal(draws, high ? 7 : 5);
    kinds.add([high, vents, sheltered, across].join());
  }
  assert.ok(kinds.size >= 9);
});

test('環城頂樓沿街、側向和退縮的布局都有保留通道，前後宅地亂數相同', () => {
  const source = seeded(16612);
  const control = seeded(16612);
  const kinds = new Set();
  for (let i = 0; i < 320; i += 1) {
    const w = 10 + i % 17;
    const d = 10 + i % 11;
    const site = { x: -i * 13.19, z: 1411 + i * .78 };
    const district = quarter(site.x, site.z);
    const room = loftPlan(site, district, w, d, (a, b) => a + source() * (b - a));
    const fixed = loftPlan(null, district, w, d, (a, b) => a + control() * (b - a));
    assert.equal(room.h, fixed.h);
    assert.equal(source(), control());
    assert.ok(Math.abs(room.x) + room.w / 2 + .975 < w / 2);
    assert.ok(Math.abs(room.z) + room.d / 2 + .975 < d / 2);
    kinds.add([room.w / w > .7, room.d / d > .7, room.z > 0].join());
  }
  assert.equal(kinds.size, 6);
});

test('外城雙跨有平行與轉折兩種脊線，斜面在共用簷溝精確銜接', () => {
  const directions = new Set();
  for (let sector = 0; sector < 60; sector += 1) {
    const profile = roofForms(sector, 5.6)[2];
    const ridges = [];
    const ends = [];
    pitchedFaces(profile, (vertices) => {
      if (vertices.length === 4 && ends.length % 4 === 0) {
        const [a, b] = vertices.slice(2).map((v) => new Vector3(...v));
        ridges.push(a.sub(b).normalize());
      }
      ends.push(vertices[0]);
    });
    const cosine = Math.abs(ridges[0].dot(ridges[1]));
    assert.ok(Math.min(cosine, 1 - cosine) < 1e-8);
    directions.add(Math.round(cosine));
    const valley = ends.slice(0, 4).filter((a) => ends.slice(4).some((b) =>
      a.every((value, i) => value === b[i])));
    assert.equal(valley.length, 2);
  }
  assert.equal(directions.size, 2);
});

test('環城三片翼頂在不同朝向均鋪滿木臺，沒有重疊、懸挑或侵占鄰地', () => {
  assert.equal(returnRoof(11, 13, 3, { x: 2, z: 3 }, 0), null);
  assert.equal(returnRoof(28, 23, 3, null, 0), null);
  for (const [width, depth] of [[24, 19], [14, 24], [18, 18]]) {
    let returns = 0;
    for (let i = 0; i < 300; i += 1) {
      const site = { x: i * 17.132, z: 1131 + Math.cos(i * .334) * 500 };
      const district = quarter(site.x, site.z);
      if (hallRoof(width, depth, 3, site, district)) continue;
      const wings = returnRoof(width, depth, 3, site, district);
      if (!wings) continue;
      returns += 1;
      assert.deepEqual(wings, returnRoof(width, depth, 3, site, district));
      assert.equal(wings.length, 3);
      const area = wings.reduce((sum, p) => sum + p.width * p.depth, 0);
      assert.ok(Math.abs(area - width * depth) < 1e-8);
      for (const [index, a] of wings.entries()) {
        assert.ok(Math.abs(a.x) + a.width / 2 <= width / 2 + 1e-8);
        assert.ok(Math.abs(a.z) + a.depth / 2 <= depth / 2 + 1e-8);
        assert.ok(a.rise > 0 && a.rise <= 3);
        for (const b of wings.slice(index + 1)) {
          assert.ok(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 - 1e-8
            || Math.abs(a.z - b.z) >= (a.depth + b.depth) / 2 - 1e-8);
        }
      }
    }
    assert.ok(returns > 12 && returns < 100);
  }
});

test('街區影響退臺與梯間的大小，兩者仍留在旋轉後的女兒牆內', () => {
  const area = [0, 0];
  for (let i = 0; i < 200; i += 1) {
    const x = i * 13.27;
    const z = 5200 + i * 3.71;
    const yaw = i * .37;
    for (const [j, custom] of [-1, 1].entries()) {
      const room = terraceRoom(x, z, 23, 19, yaw, custom);
      const u = (room.x - x) * Math.cos(yaw) - (room.z - z) * Math.sin(yaw);
      const v = (room.x - x) * Math.sin(yaw) + (room.z - z) * Math.cos(yaw);
      const turned = room.angle !== yaw;
      assert.ok(Math.abs(u) + (turned ? room.d : room.w) / 2 < 23 * .468);
      assert.ok(Math.abs(v) + (turned ? room.w : room.d) / 2 < 19 * .468);
      area[j] += room.w * room.d;
    }
  }
  assert.ok(area[1] > area[0] * 1.65);
});

test('不規則轉角石的缺角有朝外法線，輪廓不超出基座和門窗留空', () => {
  for (const stories of [1, 2, 3]) {
    let corners;
    const front = { userData: { openings: [{ x: 0, w: .13, door: true }] } };
    const b = {
      add(material, mesh) { corners = mesh; },
      group() {},
    };
    for (let x = 0; !corners && x < 100; x += 1) {
      houseEaves(b, front, { x, z: 1721 }, 18, 13, 12, stories);
    }
    assert.equal(corners.userData.detailDistance, 112);
    const { position, normal } = corners.attributes;
    let facets = 0;
    for (let i = 0; i < position.count; i += 1) {
      const point = new Vector3().fromBufferAttribute(position, i);
      const n = new Vector3().fromBufferAttribute(normal, i);
      assert.ok(point.y >= -1e-6 && point.y <= 1);
      assert.ok(Math.min(Math.abs(point.x), Math.abs(point.z)) > .451);
      assert.ok(Math.max(Math.abs(point.x), Math.abs(point.z)) < .505);
      assert.ok(Math.abs(n.length() - 1) < 1e-5);
      if (Math.abs(n.x * n.z) > .1) {
        assert.ok(point.x * n.x > 0 && point.z * n.z > 0);
        facets += 1;
      }
    }
    assert.ok(facets > 10);
  }
});
