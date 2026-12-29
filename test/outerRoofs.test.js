import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import outerCity, { dwelling } from '../src/outerCity.js';
import { quarter, roofForms, roofType, neighbourhoodHeight, dryingFrame } from '../src/outerRoofs.js';
import outerJoinery, { openings } from '../src/outerJoinery.js';
import { sharedRoof } from '../src/rooflines.js';

test('街屋雙脊沿原有長邊分跨，兩翼之間沒有縫隙或越過鄰院', () => {
  assert.equal(sharedRoof(12, 13, 3, { x: 0, z: 0 }, 1), null);
  for (const [width, depth] of [[24, 17], [15, 22]]) {
    const along = width > depth;
    const span = along ? width : depth;
    const axis = along ? 'x' : 'z';
    const measure = along ? 'width' : 'depth';
    const valleys = new Set();
    for (let i = 0; i < 160; i += 1) {
      const site = { x: 19 * i, z: 1120 };
      const district = quarter(site.x, site.z);
      const wings = sharedRoof(width, depth, 3, site, district);
      if (!wings) continue;
      let edge = -span / 2;
      for (const part of wings) {
        assert.ok(Math.abs(part[axis] - part[measure] / 2 - edge) < 1e-8);
        assert.equal(along ? part.depth : part.width, along ? depth : width);
        assert.ok(part.rise > 0 && part.rise <= 3);
        edge += part[measure];
      }
      assert.ok(Math.abs(edge - span / 2) < 1e-8);
      valleys.add(Math.round(wings[0][measure] * 10));
    }
    assert.ok(valleys.size > 12);
  }
});

test('同一街段分享陶土色差，相隔幾條街後不再重複整排屋色', () => {
  let adjacent = 0;
  let distant = 0;
  for (let i = -200; i < 200; i += 1) {
    const x = i * 13;
    const z = 3400 + i * 7;
    const district = quarter(x, z);
    assert.ok(Math.abs(district) <= 1);
    adjacent += Math.abs(district - quarter(x + 18, z));
    distant += Math.abs(district - quarter(x + 330, z));
  }
  assert.ok(distant > adjacent * 2.5 && adjacent > 1);
});

test('Distant and detailed residential roofs keep the same ridges and firing inputs', () => {
  for (let sector = 0; sector < 20; sector += 1) {
    for (const form of roofForms(sector, 4.31)) {
      const meshes = [dwelling(form), dwelling(form, true)];
      let far;
      for (const mesh of meshes) {
        const { position, normal, color, roofJoints } = mesh.attributes;
        assert.equal(position.count, roofJoints.count);
        assert.ok(position.count < 110);
        assert.ok(roofJoints.array.every((v) => Number.isFinite(v) && v >= 0));
        let projected = 0;
        const ridge = [];
        for (let i = 0; i < mesh.index.count; i += 3) {
          const ids = Array.from(mesh.index.array.slice(i, i + 3));
          if (normal.getY(ids[0]) <= .01) continue;
          const [a, b, c] = ids.map((id) => new THREE.Vector3().fromBufferAttribute(position, id));
          for (const [j, p] of [a, b, c].entries()) {
            assert.ok(p.y <= 1 && p.y >= .839);
            assert.ok(Math.abs(p.x) <= .5 && Math.abs(p.z) <= .5);
            const id = ids[j];
            ridge.push(...p.toArray(), normal.getX(id), normal.getY(id), normal.getZ(id),
              color.getX(id), color.getY(id), color.getZ(id));
          }
          projected += b.sub(a).cross(c.sub(a)).y * .5;
        }
        assert.ok(Math.abs(projected - 1) < .00001, form.kind);
        if (far) assert.deepEqual(ridge, far);
        far = ridge;
      }
    }
  }
});

test('Attic gables retain a closed triangle above the eaves in both levels of detail', () => {
  const styles = new Set();
  for (let sector = 0; sector < 20; sector += 1) {
    for (const profile of roofForms(sector, 1.75)) {
      const ends = 2 * profile.spans.filter((span) => span[2] === 1).length;
      if (ends) styles.add(profile.kind);
      for (const detail of [false, true]) {
        const mesh = dwelling(profile, detail);
        const { position, normal, roofJoints } = mesh.attributes;
        const heights = [];
        for (let i = 0; i < position.count; i += 1) {
          if (normal.getY(i) !== 0 || roofJoints.getZ(i) <= 90) continue;
          assert.ok(Math.abs(position.getX(i)) === .5 || Math.abs(position.getZ(i)) === .5);
          heights.push(position.getY(i));
        }
        assert.equal(heights.length, 3 * ends);
        assert.equal(heights.filter((y) => y > .841).length, ends);
        assert.equal(heights.filter((y) => Math.abs(y - .84) < 1e-5).length, 2 * ends);
      }
    }
  }
  assert.deepEqual(styles, new Set(['long', 'paired']));
});

test('The roof profile follows local workshops without changing the plot or using a random stream', () => {
  const kinds = new Set();
  const heights = new Set();
  for (let i = 0; i < 160; i += 1) {
    const x = i * 11.53;
    const z = 6216 + 34 * Math.sin(i * .37);
    const district = quarter(x, z);
    const h = neighbourhoodHeight(x, z, 16, district);
    const kind = roofType(x, z, 24, 17, h, district);
    assert.equal(kind, roofType(x, z, 24, 17, h, district));
    assert.ok(h > 5.8 && h < 22);
    assert.notEqual(roofType(x, z, 6, 7, h, district), 2);
    kinds.add(kind);
    heights.add(Math.round(h));
  }
  assert.equal(kinds.size, 3);
  assert.ok(heights.size >= 8);
});

test('All three pitched profiles mix by the sea gate and remain batched across the district', () => {
  const scene = new THREE.Scene();
  const update = outerCity(scene);
  const homes = scene.children.filter((mesh) => mesh.name === '外城里坊');
  assert.ok(homes.length <= 180);
  const profiles = new Map();
  for (const mesh of homes) {
    const m = mesh.instanceMatrix.array;
    const { form } = mesh.geometry.userData;
    for (let k = 0; k < m.length; k += 16) {
      if (m[k + 14] < 5880 || Math.abs(m[k + 12]) > 428) continue;
      profiles.set(form, (profiles.get(form) || 0) + 1);
    }
  }
  for (const kind of ['long', 'hip', 'paired']) assert.ok(profiles.get(kind) >= 10, kind);
  update(new THREE.Vector3(137, 54, 6408));
  for (const mesh of homes) {
    assert.equal(mesh.geometry.userData.form, mesh.userData.simple.userData.form);
  }
});

test('A rotated drying frame fits the parapet and yields to an existing roof room', () => {
  const site = {
    x: 0, y: 11, z: 1821, w: 18, d: 20, h: 12, angle: 1.14,
    sx: .56, sz: .35, distance: 48,
  };
  const draws = [];
  const c = Math.cos(site.angle);
  const s = Math.sin(site.angle);
  const timber = (x, y, z, turn, pitch, w, h, d) => {
    const u = (x - site.x) * c - (z - site.z) * s;
    const v = (z - site.z) * c + (x - site.x) * s;
    assert.ok(Math.abs(u) + w / 2 < site.w * .464);
    assert.ok(Math.abs(v) + d / 2 < site.d * .464);
    assert.ok(y - h / 2 >= site.y + .84 * site.h - .02);
    draws.push({ x, z });
  };
  dryingFrame(site, [], timber);
  assert.ok(draws.length > 10);
  const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
  batch.setMatrixAt(0, new THREE.Matrix4().makeScale(9, 5, 9)
    .setPosition(site.x, site.y + .84 * site.h, site.z));
  assert.doesNotThrow(() => dryingFrame(site, [{ batch, index: 0 }], () => assert.fail('Overlap')));
});

test('Paired windows preserve the door and the narrow storey vents', () => {
  let pairs = 0;
  let narrow = 0;
  for (let i = 1; i < 200; i += 1) {
    openings(24, 22, (i * .23) % 1, (i * .713) % 1, true, false,
      (u, low, high, r, door, slit, bay, j, family, paired) => {
        if (paired) {
          assert.ok(j > 0 && !door && !slit && r > .7);
          pairs += 1;
        }
        if (j > 0 && family > .66 && bay < .78) {
          assert.ok(r < .81);
          narrow += 1;
        }
      });
  }
  assert.ok(pairs > 10 && narrow > 10);
});

test('The tree index respects rotated eaves and courtyard loggias displace side awnings', () => {
  const mat = new THREE.MeshStandardMaterial();
  const host = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, 1);
  const x = 212.84612;
  const z = 6289.12256;
  const yaw = -.13338124;
  const model = new THREE.Matrix4().makeRotationY(yaw);
  model.scale(new THREE.Vector3(27.97166, 26.41902, 28.70034)).setPosition(x, 10.7, z);
  host.setMatrixAt(0, model);
  host.setColorAt(0, new THREE.Color(0xffffff));
  for (const court of [false, true]) {
    const scene = new THREE.Scene();
    const index = outerJoinery(scene, {
      streetware: mat, marketDye0: mat, marketDye1: mat, marketDye2: mat,
    });
    if (court) index.onCourt(x, z, 1);
    index.register(host, false);
    assert.ok(index.insideWall(x + 13.97 * Math.cos(yaw), z - 13.97 * Math.sin(yaw)));
    assert.ok(!index.insideWall(x + 14.02 * Math.cos(yaw), z - 14.02 * Math.sin(yaw)));
    index.update(new THREE.Vector3(231, 13.55, 6298));
    const shades = [];
    scene.traverse((mesh) => {
      if (mesh.name !== '外城工坊布棚') return;
      for (let i = 0; i < mesh.count; i += 1) {
        shades.push(mesh.instanceMatrix.array[i * 16 + 8]);
      }
    });
    assert.equal(shades.some((dx) => dx > 1), !court);
    assert.ok(shades.some((dx) => dx < 0), 'Keep the front shade over the entrance shop');
  }
});
