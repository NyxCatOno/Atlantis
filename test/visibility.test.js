import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import visibility from '../src/visibility.js';
import outerCity, { cityRadius } from '../src/outerCity.js';
import { shores } from '../src/land.js';
import { stoneLibrary } from '../src/spalling.js';
import blockLibrary from '../src/chamfer.js';

test('沿石階來回切換遠近模型，矩陣與色調不遺失或重疊', () => {
  const scene = new THREE.Scene();
  const geometry = stoneLibrary(blockLibrary())('limestone', 1.7, .45, .64, .03);
  const positions = [0, 3, 25, 110, 340, 457];
  const batch = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial(), positions.length);
  const mat = new THREE.Matrix4();
  positions.forEach((x, i) => {
    batch.setMatrixAt(i, mat.makeTranslation(x, 12, 0));
    batch.setColorAt(i, new THREE.Color(.25, i * .125, .625));
  });
  batch.computeBoundingSphere();
  scene.add(batch);
  const update = visibility(scene);
  const eye = new THREE.Vector3();
  const shade = new THREE.Color();
  for (const [x, y] of [[3, 13], [340, 18], [0, 465], [20, 13]]) {
    update(eye.set(x, y, 0), 55);
    const drawn = [];
    scene.children.forEach((mesh) => {
      if (!mesh.visible) return;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, mat);
        mesh.getColorAt(i, shade);
        const px = mat.elements[12];
        assert.equal(shade.g, positions.indexOf(px) * .125);
        if (Math.abs(px - x) < 25 && y < 25) assert.equal(mesh.geometry, geometry);
        if (y > 300) assert.equal(mesh.geometry, geometry.userData.distant);
        drawn.push(px);
      }
    });
    assert.deepEqual(drawn.sort((a, b) => a - b), positions);
  }
});

test('跨區合批保留逐棟矩陣、色調、近遠層及燈影查詢，來回移動時不沿用被覆寫的資料', () => {
  const geometry = new THREE.BoxGeometry();
  geometry.userData.distant = new THREE.BoxGeometry();
  const wall = new THREE.BoxGeometry();
  const stone = new THREE.MeshStandardMaterial();
  const glass = new THREE.MeshStandardMaterial({ transparent: true });
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  function city(staticBatch) {
    const scene = new THREE.Scene();
    for (const x of [0, 1000, 2000]) {
      for (const [shape, material] of [[geometry, stone], [wall, stone], [wall, glass]]) {
        const mesh = new THREE.InstancedMesh(shape, material, 3);
        mesh.userData.staticBatch = staticBatch;
        for (let i = 0; i < 3; i += 1) {
          mesh.setMatrixAt(i, matrix.makeTranslation(x + (i - 1) * 160, 52, 0));
          mesh.setColorAt(i, tint.setRGB(i / 4, x / 4000, .5));
        }
        mesh.computeBoundingSphere();
        scene.add(mesh);
      }
    }
    const sources = [...scene.children];
    return { scene, sources, update: visibility(scene) };
  }
  function instances(objects) {
    const records = [];
    for (const mesh of objects) {
      if (!mesh.visible) continue;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, matrix);
        mesh.getColorAt(i, tint);
        records.push([mesh.geometry.id, mesh.material.id, ...matrix.elements, ...tint.toArray()]);
      }
    }
    return records.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[14] - b[14]);
  }
  const reference = city(false);
  const merged = city(true);
  const visible = merged.scene.children;
  assert.equal(visible.filter((mesh) => mesh.material === glass).length, 3);
  assert.equal(visible.filter((mesh) => mesh.geometry === geometry.userData.distant).length, 1);
  const walls = visible.filter((mesh) => mesh.geometry === wall && mesh.material === stone);
  assert.equal(walls.length, 1);
  const eye = new THREE.Vector3();
  for (const x of [0, 500, 1000, 2000, 1000, 0, 2000, 0]) {
    for (const cityView of [reference, merged]) cityView.update(eye.set(x, 14, 0), 55);
    assert.deepEqual(instances(visible), instances(reference.scene.children));
    assert.deepEqual(instances(merged.sources), instances(reference.sources));
    // 模擬整批位於視錐外、GPU 尚未接收第一次修改，後續不可漏傳前段。
    assert.equal(walls[0].instanceMatrix.updateRanges[0].start, 0);
    assert.equal(walls[0].instanceColor.updateRanges[0].start, 0);
  }
});

test('外城牆與外港相隔五十斯塔迪亞，運河中線保留至海口', () => {
  assert.equal(cityRadius - shores.at(-1), 5000);
  const scene = new THREE.Scene();
  const refresh = outerCity(scene);
  refresh(new THREE.Vector3(0, 1460, -1200));
  assert.ok(scene.children.every((mesh) => mesh.visible));
  const matrix = new THREE.Matrix4();
  scene.children.forEach((mesh) => {
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      const e = matrix.elements;
      if (e[14] < 0) continue;
      const half = mesh.name === '外城樹冠' ? 1 : .5;
      const margin = Math.abs(e[12]) - half * (Math.abs(e[0]) + Math.abs(e[8]));
      assert.ok(margin > 0, mesh.name + ' 侵入運河中線');
    }
  });
});

test('外港與城門仍有密集街區，內陸有連片的田園和聚落', () => {
  const scene = new THREE.Scene();
  outerCity(scene);
  const homes = scene.children.filter(({ name }) => name === '外城里坊' || name === '外城露臺');
  // 以 300 公尺見方統計，排除港岸與城牆邊的未滿格地塊。
  const cells = new Map();
  const side = 300;
  for (let u = -20; u < 20; u += 1) {
    for (let v = -20; v < 20; v += 1) {
      const r = Math.hypot(u + .5, v + .5) * side;
      if (r > 2300 && r < 5840) cells.set(u * 100 + v, 0);
    }
  }
  let quay = 0;
  let canal = 0;
  let gate = 0;
  const point = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  for (const mesh of homes) {
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      const { x, z } = point.setFromMatrixPosition(matrix);
      const r = Math.hypot(x, z);
      const e = matrix.elements;
      if (r < 1950) {
        quay += 1;
        const reach = (Math.abs(e[0] * x + e[2] * z) + Math.abs(e[8] * x + e[10] * z)) / (2 * r);
        assert.ok(r - reach > 1760, '外城屋簷越過港岸步道');
      }
      if (z > 0) {
        const reach = .5 * (Math.abs(e[0]) + Math.abs(e[8]));
        assert.ok(Math.abs(x) - reach > 28, '外城屋簷伸入堤防');
      }
      if (z > 2050 && Math.abs(x) < 178) canal += 1;
      if (z > 5950 && Math.abs(x) < 330) gate += 1;
      const key = Math.floor(x / side) * 100 + Math.floor(z / side);
      if (cells.has(key)) cells.set(key, cells.get(key) + 1);
    }
  }
  const plots = [...cells.values()];
  assert.ok(quay > 3200 && canal > 1100 && gate > 110);
  assert.ok(plots.filter((n) => n < 8).length > plots.length * .17);
  assert.ok(plots.filter((n) => n > 95).length > plots.length * .09);
});
