import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import outerCity, { dwelling } from '../src/outerCity.js';
import { quarter, roofForms, roofType, neighbourhoodHeight, dryingFrame } from '../src/outerRoofs.js';
import outerJoinery, { openings } from '../src/outerJoinery.js';

test('Distant and detailed residential roofs cover the same plot with identical ridges', () => {
  for (let sector = 0; sector < 20; sector += 1) {
    for (const form of roofForms(sector, 4.31)) {
      const meshes = [dwelling(form), dwelling(form, true)];
      let far;
      for (const mesh of meshes) {
        const { position, normal, roofJoints } = mesh.attributes;
        assert.equal(position.count, roofJoints.count);
        assert.ok(position.count < 110);
        assert.ok(roofJoints.array.every((v) => Number.isFinite(v) && v >= 0));
        let projected = 0;
        const ridge = [];
        for (let i = 0; i < mesh.index.count; i += 3) {
          const ids = Array.from(mesh.index.array.slice(i, i + 3));
          if (normal.getY(ids[0]) <= .01) continue;
          const [a, b, c] = ids.map((id) => new THREE.Vector3().fromBufferAttribute(position, id));
          for (const p of [a, b, c]) {
            assert.ok(p.y <= 1 && p.y >= .839);
            assert.ok(Math.abs(p.x) <= .5 && Math.abs(p.z) <= .5);
            ridge.push(...p.toArray());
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
