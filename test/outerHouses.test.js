import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Scene, Vector3 } from 'three';
import outerCity, { landUse } from '../src/outerCity.js';
import splitHouse, { bendStreets, portico, streetBend } from '../src/outerHouses.js';
import { dryingFrame, quarter, streetTradition } from '../src/outerRoofs.js';
import { streetHeight } from '../src/hinterland.js';
import { overlaps } from '../src/precincts.js';

const { abs, sin, cos, min, PI } = Math;

function checkFootprints(parts, width, depth) {
  let occupied = 0;
  for (const [i, a] of parts.entries()) {
    assert.ok(abs(a.u) + a.w / 2 <= width / 2 + 1e-8);
    assert.ok(abs(a.v) + a.d / 2 <= depth / 2 + 1e-8);
    assert.ok(min(a.w, a.d) > 3.9);
    for (const b of parts.slice(0, i)) {
      assert.ok(2 * abs(a.u - b.u) >= a.w + b.w - 1e-8
        || 2 * abs(a.v - b.v) >= a.d + b.d - 1e-8);
    }
    occupied += a.w * a.d;
  }
  return occupied / (width * depth);
}

test('Divided plots leave usable courts and alleys inside the original rotated lot', () => {
  assert.equal(splitHouse(51, 5970, 7, 25, 16, .43, true, { side: -1, flat: false }), null);
  const layouts = [0, 0, 0];
  let pitched = 0;
  for (let i = 0; i < 1024; i += 1) {
    const x = 25.8 * (i % 32);
    const z = 1890 + 126.2 * Math.floor(i / 32);
    const width = 13.8 + (i % 19);
    const depth = 10.6 + (i % 13);
    const turn = 2 * PI * i / 1024;
    const wing = { side: i % 2 ? -1 : 1, flat: i % 7 < 3 };
    const args = [x, z, width, depth, 7 + i % 24, turn, i % 4 < 2, wing];
    const parts = splitHouse(...args);
    assert.deepEqual(splitHouse(...args), parts);
    const footprints = parts.map((part) => {
      const u = (part.x - x) * cos(turn) - (part.z - z) * sin(turn);
      const v = (part.x - x) * sin(turn) + (part.z - z) * cos(turn);
      const across = abs(sin(part.angle - turn)) > .99;
      assert.ok(part.h >= 5.9 && part.h <= 2.01 * min(part.w, part.d));
      return { u, v, w: across ? part.d : part.w, d: across ? part.w : part.d };
    });
    const fraction = checkFootprints(footprints, width, depth);
    assert.ok(fraction > .54 && fraction < .96);
    const parallel = abs(cos(parts[0].angle - parts[1].angle)) > .99;
    layouts[parts.length === 3 ? 2 : Number(parallel)] += 1;
    if (parts[0].flat !== parts[1].flat) pitched += 1;
  }
  assert.ok(layouts.every((n) => n > 70));
  assert.ok(pitched > 400);
});

test('The courtyard pattern groups by street without repeating on every large parcel', () => {
  const types = [[0, 0], [0, 0]];
  for (let i = 0; i < 2000; i += 1) {
    const x = (i % 91) * 51;
    const z = 2023 + Math.floor(i / 91) * 112;
    const local = quarter(.73 * z + 417, -.73 * x - 902);
    if (abs(local) < .3) continue;
    const parts = splitHouse(x, z, 24, 20, 17, 0, true, { side: -1, flat: false });
    const group = types[Number(local > 0)];
    group[0] += 1;
    if (parts.length === 3) group[1] += 1;
  }
  const [sparse, frequent] = types.map(([total, courts]) => courts / total);
  assert.ok(sparse < .12 && frequent > .3 && frequent < .65);
});

test('Aisles and transverse end halls stay supported by the colonnade', () => {
  const types = new Set();
  const levels = new Set();
  for (let i = 0; i < 160; i += 1) {
    const { w, d, cornice, caps } = portico(i * 170.12, 2030 + 340 * cos(i));
    const sections = caps.map((p) => (p.across ? { ...p, w: p.d, d: p.w } : p));
    const area = checkFootprints(sections, w, d);
    assert.ok(area > .79 && area <= 1.000001);
    assert.ok(w <= 66 && d <= 35 && cornice > 15 && cornice < 25);
    types.add(caps.length);
    levels.add(Math.round(cornice));
  }
  assert.equal(types.size, 3);
  assert.ok(levels.size >= 6);
});

test('A street turn carries the staircase and wings together and stops before a neighbouring eave', () => {
  const parcels = (blocked) => {
    const data = [
      74, 10.7, 2230, 12, .15, 12, 12, 0x996644, 1,
      78, 20.63, 2232, 6, .15, 3, 4, 0x995533, -1,
      74, 10.7, 2240, 8, .15, 7, 7, 0x992255, 1,
    ];
    const parts = [0, 9, 18].map((i) => ({ data, i, flat: i === 0 }));
    const bend = { x: 82, z: 2228, yaw: .15 };
    const lots = [{ x: 74, z: 2230, bend, parts }];
    if (blocked) {
      data.push(90, 10.7, 2228, 10, 0, 11, 10, 0xbbaaaa, 1);
      lots.push({ x: 90, z: 2228, parts: [{ data, i: 27, flat: false }] });
    }
    const shadows = [];
    bendStreets(lots, () => {}, (...p) => shadows.push(p));
    assert.equal(shadows.length, blocked ? 3 : 2);
    assert.equal(shadows[0][0], data[0]);
    assert.equal(shadows[1][1], data[20]);
    return data;
  };
  const fixed = parcels(true);
  assert.equal(fixed[0], 74);
  assert.equal(fixed[9], 78);
  const moved = parcels(false);
  assert.equal(moved[0], 82);
  assert.equal(moved[13], .3);
  for (const i of [9, 18]) {
    const span = (values) => Math.hypot(values[i] - values[0], values[i + 2] - values[2]);
    assert.ok(abs(span(fixed) - span(moved)) < 1e-8);
    assert.ok(abs((fixed[i + 1] - fixed[1]) - (moved[i + 1] - moved[1])) < 1e-8);
  }
  for (const [x, z] of [[0, 3200], [1200, 1320], [236, 6277], [850, 3500]]) {
    const free = x === 850 ? 1.9 : 80;
    const result = streetBend(x, z, free);
    assert.ok(result.x === x && result.z === z && result.yaw === 0);
  }
});

test('Suburban neighbourhoods group broad terraces and lower tiled cottages by street', () => {
  const scene = new Scene();
  outerCity(scene);
  const areas = Array.from({ length: 2 }, () => ({ count: 0, terraces: 0, eaves: 0 }));
  let slender = 0;
  for (const mesh of scene.children) {
    const terrace = mesh.name === '外城露臺';
    if (!terrace && mesh.name !== '外城里坊') continue;
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i += 1) {
      if (mesh.instanceColor.array[i * 3] < 0) continue;
      const k = i * 16;
      const eave = .84 * m[k + 5] - 1.21;
      const width = Math.hypot(m[k], m[k + 2]);
      const depth = Math.hypot(m[k + 8], m[k + 10]);
      if (eave > min(width, depth) * 1.6) slender += 1;
      const local = streetTradition(m[k + 12], m[k + 14]);
      if (abs(local) < .5) continue;
      const area = areas[Number(local > 0)];
      area.count += 1;
      area.terraces += Number(terrace);
      area.eaves += eave;
    }
  }
  const [low, high] = areas;
  assert.ok(slender < 500 && min(low.count, high.count) > 9000);
  assert.ok(high.eaves / high.count > low.eaves / low.count + 2.5);
  assert.ok(high.terraces / high.count > low.terraces / low.count + .1);
});

test('The nearest drying rails, shades and jars clear a transverse stair room on all four sides', () => {
  const angle = .472;
  const c = cos(angle);
  const s = sin(angle);
  const site = { x: 154, z: 1818, y: 11, w: 18, d: 18, h: 13, distance: 41, angle };
  const roof = site.y + .84 * site.h;
  for (const [u, v] of [[0, 3], [3, 0], [0, -3], [-3, 0]]) {
    const loft = new Matrix4().makeRotationY(angle + PI / 2).scale(new Vector3(10, 5.8, 10));
    loft.setPosition(site.x + u * c + v * s, roof - .15, site.z - u * s + v * c);
    const batch = { instanceMatrix: { array: loft.elements }, instanceColor: { array: [-.7] } };
    const nearby = [{ batch, index: 0 }];
    const kinds = new Set();
    const check = (kind) => (x, y, z) => {
      const a = (x - site.x) * c - (z - site.z) * s;
      const b = (x - site.x) * s + (z - site.z) * c;
      assert.ok(abs(a) < .455 * site.w && abs(b) < .455 * site.d);
      assert.ok(abs(a - u) > 5.68 || abs(b - v) > 5.68);
      assert.ok(y >= roof);
      kinds.add(kind);
    };
    const goods = {
      vessel: check('jar'), drape: Array(3).fill(check('cloth')), shade: Array(3).fill(check('shade')),
    };
    for (const [sx, sz] of [[.61, .51], [.95, .15]]) {
      dryingFrame({ ...site, sx, sz }, nearby, check('wood'), goods);
    }
    assert.deepEqual(kinds, new Set(['wood', 'jar', 'shade', 'cloth']));
    loft.makeRotationY(angle).scale(new Vector3(17, 4, 17)).setPosition(site.x, roof - .15, site.z);
    kinds.clear();
    dryingFrame({ ...site, sx: .61, sz: .51 }, nearby, check('wood'), goods);
    assert.equal(kinds.size, 0);
  }
});

test('Sea gate housing retains the same transforms and batch budget from air to street', () => {
  const scene = new Scene();
  const update = outerCity(scene);
  const district = scene.children.filter((mesh) => ['外城里坊', '外城露臺', '外城柱廊'].includes(mesh.name));
  const cost = district.reduce((n, mesh) => n + mesh.count * mesh.geometry.index.count / 3, 0);
  assert.ok(district.length <= 300 && cost <= 1310000);
  const homes = district.filter((mesh) => mesh.name !== '外城柱廊');
  const aerial = homes.map((mesh) => mesh.instanceMatrix.array.slice());
  const eye = new Vector3(274, 315, 6460);
  update(eye);
  update(eye.set(137, 15, 6225));
  assert.ok(homes.some((mesh) => mesh.geometry !== mesh.userData.simple));
  for (const [i, mesh] of homes.entries()) {
    assert.deepEqual(mesh.instanceMatrix.array, aerial[i]);
    assert.equal(mesh.geometry.userData.form, mesh.userData.simple.userData.form);
  }
});

test('外城住宅沿不同方向成巷，落地屋簷不穿過鄰房、廣場及商路', (t) => {
  const scene = new Scene();
  outerCity(scene);
  const cells = new Map();
  const key = (x, z) => Math.floor(x / 50) * 1024 + Math.floor(z / 50);
  const homes = [];
  let bearing = 0;
  let sum = 0;
  let squares = 0;
  let offGround = 0;
  let intrusions = 0;
  for (const mesh of scene.children) {
    if (mesh.name !== '外城里坊' && mesh.name !== '外城露臺') continue;
    const m = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i += 1) {
      if (mesh.instanceColor.array[i * 3] < 0) continue;
      const j = i * 16;
      const x = m[j + 12];
      const z = m[j + 14];
      const angle = Math.atan2(x, z);
      const w = Math.hypot(m[j], m[j + 2]) / 2;
      const d = Math.hypot(m[j + 8], m[j + 10]) / 2;
      const c = m[j] / (2 * w);
      const s = -m[j + 2] / (2 * w);
      // 浮點矩陣在六公里處仍有次毫米精度，讓共牆有三毫米容差。
      const home = { x, z, c, s, angle, w: w - .003, d: d - .003, index: homes.length };
      homes.push(home);
      const id = key(x, z);
      if (!cells.has(id)) cells.set(id, []);
      cells.get(id).push(home);
      const eave = .84 * m[j + 5] - 1.21;
      sum += eave;
      squares += eave * eave;
      bearing += cos(4 * (Math.atan2(s, c) - angle));
      if (abs(m[j + 13] + 1.21 - streetHeight(x, z)) > .001) offGround += 1;
      const blocked = (u, v) => {
        const use = landUse(x + c * u + s * v, z - s * u + c * v);
        return use.street < 5 || use.plaza;
      };
      if (blocked(w, d) || blocked(w, -d) || blocked(-w, d) || blocked(-w, -d)) {
        intrusions += 1;
      }
    }
  }
  // 方向角乘四同時計入徑向與環向。十米內多為同一院子的側屋，
  // 量測巷道時另找十至四十五米的最近鄰，碰撞仍檢查整個街區。
  let contacts = 0;
  let rows = 0;
  let samples = 0;
  for (const a of homes) {
    let distance = 45 ** 2;
    let nearest;
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        const neighbours = cells.get(key(a.x + 50 * i, a.z + 50 * j));
        if (!neighbours) continue;
        for (const b of neighbours) {
          if (a.index < b.index && overlaps(a, b)) contacts += 1;
          const d = (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
          if (d >= 100 && d < distance) {
            nearest = b;
            distance = d;
          }
        }
      }
    }
    if (!nearest) continue;
    rows += cos(4 * (Math.atan2(a.x - nearest.x, a.z - nearest.z) - a.angle));
    samples += 1;
  }
  const n = homes.length;
  const variation = Math.sqrt(squares / n - (sum / n) ** 2);
  t.diagnostic(JSON.stringify({
    n, samples, bearing: bearing / n, rows: rows / samples, variation, contacts, intrusions, offGround,
  }));
  assert.ok(n > 60000 && samples > n * .95);
  assert.ok(abs(bearing / n) < .4 && abs(rows / samples) < .26 && variation > 4.2);
  assert.deepEqual({ contacts, intrusions, offGround }, { contacts: 0, intrusions: 0, offGround: 0 });
});
