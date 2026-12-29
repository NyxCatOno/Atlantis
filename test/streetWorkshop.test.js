import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import joinery, { openings } from '../src/outerJoinery.js';
import { shopShade, worksite } from '../src/streetWorkshop.js';

test('Rotated side counters fit between the existing entrance planter and the corner', () => {
  let shops = 0;
  let skipped = 0;
  for (let i = 0; i < 850; i += 1) {
    const w = 7 + 27 * Math.abs(Math.sin(i));
    const h = 8 + 18 * Math.abs(Math.cos(i * .871));
    const sx = (i * .618) % 1;
    const sz = (i * .351) % 1;
    openings(w, h, sx, sz, true, false, (u, low, high, r, door) => {
      if (!door) return;
      const site = worksite(w, { u, r }, (i * .329) % 1);
      if (!site) {
        skipped += 1;
        return;
      }
      shops += 1;
      assert.ok(Math.abs(site.u) + site.wide * .5 <= .477 * w - .739);
      assert.ok(Math.abs(site.u - u) >= r + site.wide / 2 + 1.809);
    });
  }
  assert.ok(shops > 500 && skipped > 20);
});

test('Sewn shade meets both rails, with a sagging center and hanging front hem', () => {
  const { position, normal } = shopShade().attributes;
  assert.ok(normal.array.every(Number.isFinite));
  assert.ok(position.getY(6 * 33 + 16) < position.getY(6 * 33) - .13);
  for (let i = 0; i < 33; i += 1) {
    assert.ok(Math.abs(position.getY(i)) < 1e-5);
    assert.ok(Math.abs(position.getY(330 + i) + .49) < 1e-5);
    assert.ok(position.getY(396 + i) < -.7);
    assert.ok(position.getZ(396 + i) > 1);
  }
});

test('The coastal frontage clears the door, avoids a new neighbour, and retires at altitude', () => {
  const scene = new THREE.Scene();
  const mat = new THREE.MeshStandardMaterial();
  const nearby = joinery(scene, {
    streetware: mat, marketDye0: mat, marketDye1: mat, marketDye2: mat,
  });
  function add(x, z, w, d, angle) {
    const home = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, 1);
    const model = new THREE.Matrix4().makeRotationY(angle);
    model.scale(new THREE.Vector3(w, 26.41902, d)).setPosition(x, 10.7, z);
    home.setMatrixAt(0, model);
    home.setColorAt(0, new THREE.Color(0xffffff));
    nearby.register(home, false);
  }
  add(212.84612, 6289.12256, 27.97166, 28.70034, -.13338124);
  const shades = [];
  scene.traverse((mesh) => {
    if (mesh.name === '外城工坊布棚') shades.push(mesh);
  });
  function streetShade() {
    const model = new THREE.Matrix4();
    for (const sheet of shades) {
      for (let i = 0; i < sheet.count; i += 1) {
        sheet.getMatrixAt(i, model);
        if (model.elements[14] > 6301 && model.elements[10] > 1.7) return model;
      }
    }
    return null;
  }
  nearby.update(new THREE.Vector3(207, 22, 6316));
  const e = streetShade().elements;
  assert.ok(e[13] - 11.91 - .82 > 2.2 && e[8] < 0);
  add(209.5, 6306, 8, 5, 0);
  nearby.update(new THREE.Vector3(204, 22, 6316));
  assert.equal(streetShade(), null);
  nearby.update(new THREE.Vector3(207, 992, 6316));
  assert.ok(shades.every((mesh) => !mesh.visible && !mesh.count));
});
