import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { anchorages, secureBoat } from '../src/anchorage.js';
import { breakwater, landings } from '../src/breakwater.js';
import { fairlead } from '../src/moorings.js';
import { sailing } from '../src/pilotage.js';
import shipyard, { vesselSize } from '../src/shipyard.js';

const { abs, cos, sign } = Math;
const pierEdge = breakwater.centerX - breakwater.width * .5;
const material = new THREE.MeshStandardMaterial();
const tracks = anchorages();
const samples = [tracks, anchorages(0), anchorages(83277), anchorages(0xffffffff)].flat();
const slopes = [-1, 1];

function bank(track) {
  const { x, z } = track;
  return landings.find((p) => sign(x) === p.side && abs(p.z - z) < p.length / 2);
}

test('The reference seed preserves the original shots and each session can replay its own berths', () => {
  assert.deepEqual(anchorages(6317), tracks);
  assert.deepEqual(tracks.map(({ z }) => Math.round(z)), [
    1554, 1634, 2167, 2487, 2964, 3212, 4155, 4762, 5633, 5967, 6135, 6377, 6390, 6428,
  ]);
  const occupied = new Set();
  const layouts = new Set();
  const piers = new Set();
  const headings = new Map();
  for (let seed = 0; seed < 256; seed += 1) {
    const boats = anchorages(seed);
    assert.deepEqual(boats, anchorages(seed));
    const inland = boats.filter((boat) => !boat.anchor.square);
    const coast = boats.filter((boat) => boat.anchor.square);
    assert.equal(inland.length, 11);
    assert.equal(coast.length, 3);
    const sites = new Set(inland.map((boat) => bank(boat).z));
    assert.equal(sites.size, 11);
    layouts.add([...sites].sort((a, b) => a - b).join());
    piers.add(coast.map(({ x, z }) => sign(x) * Math.round(z / 5)).join());
    assert.equal(new Set(coast.map(({ x }) => sign(x))).size, 2);
    for (const group of [inland, coast]) {
      for (const boat of group) {
        const { x, z, yaw, type } = boat;
        if (group === inland) {
          const site = bank(boat);
          occupied.add(site.z);
          if (!headings.has(site.z)) headings.set(site.z, new Set());
          headings.get(site.z).add(sign(cos(yaw)));
          assert.ok(z >= 1520 && z <= 6225);
          const yard = type === 2 ? 3.54 : 4.48;
          assert.ok(abs(x) - yard > 12.6 && abs(x) + yard < site.edge + 2);
        } else {
          assert.ok(z > 6375 && z < 6434);
          assert.ok(abs(x) + (type === 2 ? 3.54 : 4.48) < pierEdge);
        }
        for (const other of group) {
          if (other === boat || other.x * x < 0) continue;
          assert.ok(abs(other.z - z) > (group === inland ? 200 : 22));
        }
      }
    }
  }
  assert.equal(occupied.size, 21);
  assert.ok([...headings.values()].every((directions) => directions.size === 2));
  assert.ok(layouts.size > 220 && piers.size > 130);
});

test('河畔泊位只使用部分卸貨臺及兩側防波堤，纜繩實際對準繫柱', () => {
  const river = tracks.filter((p) => !p.anchor.square);
  const sea = tracks.filter((p) => p.anchor.square);
  assert.ok(river.length > 0 && river.length < landings.length);
  assert.equal(new Set(river.map((p) => bank(p))).size, river.length);
  assert.equal(new Set(sea.map((p) => sign(p.x))).size, 2);
  assert.equal(new Set(river.map((p) => sign(cos(p.yaw)))).size, 2);
  for (const track of tracks) {
    const { x, z, yaw, anchor: { posts, square } } = track;
    assert.deepEqual(sailing(track, 9876), [x, z, yaw, 0, 0]);
    assert.equal(track.speed, 0);
    assert.ok((posts[1].z - posts[0].z) * cos(yaw) > 0);
    for (const p of posts) {
      if (square) {
        assert.equal(abs(p.x), breakwater.centerX - 4.8);
        assert.equal((p.z - 6364) % 5, 0);
        assert.ok(p.z > 6364 && p.z <= 6444);
      } else {
        const site = bank(track);
        const column = 4 + (p.z - site.z) * site.side * 8 / (site.length - 2.3);
        assert.ok([2, 4, 7].some((i) => abs(i - column) < 1e-6));
        assert.equal(abs(p.x), site.edge + .208);
      }
    }
  }
});

test('船殼、舵槳與收帆桁在最大橫搖俯仰時避開岸臺與航道', () => {
  const mats = { planks: material, sail: material };
  const point = new THREE.Vector3();
  const pose = new THREE.Matrix4();
  for (const type of [2, 3]) {
    const models = [false, true].flatMap((near) => shipyard(type, mats, near, true, type === 2).children);
    for (const track of samples.filter((p) => p.type === type)) {
      const { x, z, yaw, anchor: { square } } = track;
      const edge = square ? pierEdge : bank(track).edge;
      let inner = Infinity;
      let lower = 0;
      let upper = 0;
      for (const roll of slopes) {
        for (const pitch of slopes) {
          pose.makeRotationFromEuler(new THREE.Euler(.009 * pitch, yaw, .023 * roll, 'YXZ'));
          pose.setPosition(x, -.065, z);
          for (const { geometry } of models) {
            const { position } = geometry.attributes;
            for (let i = 0; i < position.count; i += 1) {
              point.fromBufferAttribute(position, i).applyMatrix4(pose);
              const u = abs(point.x);
              inner = Math.min(inner, u);
              if (point.y < 3.8) lower = Math.max(lower, u);
              else upper = Math.max(upper, u);
            }
          }
        }
      }
      assert.ok(inner > 12.6, z);
      assert.ok(lower < edge - .12, z);
      assert.ok(upper < edge + (square ? 0 : 2), z);
    }
  }
});

test('每船兩索合併，船上繩圈跟船身，岸上繩圈固定，懸索不穿石緣', () => {
  const point = new THREE.Vector3();
  for (const track of samples) {
    const { x, z, yaw, anchor: { square, posts } } = track;
    const ship = new THREE.Group();
    const size = vesselSize(track.type);
    const edge = square ? pierEdge - .112 : bank(track).edge - .095;
    const update = secureBoat(ship, track, size, material);
    assert.equal(ship.children.length, 1);
    const { position, uv, normal } = ship.children[0].geometry.attributes;
    assert.ok(normal.array.every(Number.isFinite));
    const starts = [];
    for (let i = 0; i < uv.count; i += 1) {
      if (!uv.getX(i) && !uv.getY(i)) starts.push(i);
    }
    assert.equal(starts.length, 2);
    const tied = [];
    for (const v of [0, 1, -1]) {
      ship.position.set(x, v * .065, z);
      ship.rotation.set(.009 * v, yaw, .023 * v, 'YXZ');
      ship.updateMatrix();
      update();
      for (let i = 0; i < position.count; i += 1) {
        point.fromBufferAttribute(position, i).applyMatrix4(ship.matrix);
        if (abs(point.x) >= edge) assert.ok(point.y >= (square ? 2.68 : 1.859));
      }
      starts.forEach((first, i) => {
        const deck = fairlead(sign(x * cos(yaw)), i ? 1 : -1, size);
        point.fromBufferAttribute(position, first);
        assert.ok(point.distanceTo(deck) < .17);
        const end = (starts[i + 1] ?? position.count) - 1;
        point.fromBufferAttribute(position, end).applyMatrix4(ship.matrix);
        if (!v) tied.push(point.clone());
        assert.ok(point.distanceTo(tied[i]) < .00001);
        assert.ok(point.distanceTo(posts[i]) < (square ? .402 : .275));
      });
    }
  }
});
