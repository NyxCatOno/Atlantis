import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { carriages } from '../src/carriages.js';
import distantTeams, { coverage } from '../src/distantTeams.js';
import { profile, riderColors } from '../src/teamProfile.js';
import { axle, coach, hitch } from '../src/coachwork.js';
import { horse } from '../src/steed.js';
import { passenger } from '../src/passenger.js';

const { PI } = Math;
const epsilon = 1e-5;

function fullBounds(variant) {
  const pair = variant === 3;
  const box = new THREE.Box3();
  function include(shape, x, y, z) {
    shape.computeBoundingBox();
    box.union(shape.boundingBox.clone().translate(new THREE.Vector3(x, y, z)));
  }
  include(coach(variant, false, false), 0, 0, 0);
  [-1, 1].forEach((s) => {
    include(coach(variant, true, false), 0.787 * s, axle(pair), 0);
  });
  (pair ? [-1, 1] : [0]).forEach((s) => {
    include(horse(false), 0.489 * s, 0, hitch(pair));
  });
  const driver = passenger(0, pair ? 'driver' : 'seated');
  include(driver.children.at(-1).geometry, 0, pair ? 0.702 : 0.795, pair ? 0 : 0.252);
  return box;
}

test('中遠景車馬維持原始尺寸、輪半徑和座面，高精度原型外廓差距小於四毫米', () => {
  [0, 1, 2, 3].forEach((variant) => {
    const bounds = fullBounds(variant);
    const radius = axle(variant === 3);
    const mid = profile(variant, false);
    const far = profile(variant, true);
    [mid, far].forEach((shape) => {
      shape.computeBoundingBox();
      assert.ok(shape.boundingBox.min.distanceTo(bounds.min) < 0.004);
      assert.ok(shape.boundingBox.max.distanceTo(bounds.max) < 0.004);
      const { position, body, normal } = shape.attributes;
      let wheel = 0;
      for (let i = 0; i < position.count; i += 1) {
        const n = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
        assert.ok(Math.abs(n - 1) < epsilon);
        if (body.getX(i) >= 4) {
          wheel = Math.max(wheel, Math.hypot(position.getY(i) - radius, position.getZ(i)));
        }
      }
      assert.ok(Math.abs(wheel - radius) < 0.0001);
      assert.ok(shape.index.array.every((i) => i < position.count));
    });
    assert.ok(mid.boundingBox.equals(far.boundingBox));
    assert.ok(far.index.count < mid.index.count);
  });
});

test('高空移遠時，車體、投影和沙塵保留同一世界座標與單位縮放', () => {
  const scene = new THREE.Scene();
  const animate = carriages(scene);
  const camera = new THREE.PerspectiveCamera(70, 1.8, 0.19, 14500);
  const matrix = new THREE.Matrix4();
  const size = new THREE.Vector3();
  const unit = new THREE.Vector3(1, 1, 1);
  const root = scene.getObjectByName('carriages');
  function frame(height) {
    camera.position.set(0, height, 0);
    camera.rotation.x = -PI / 2;
    animate(camera, 16.75);
    const counts = {};
    const transforms = [];
    root.children.filter((mesh) => mesh.visible).forEach((mesh) => {
      counts[mesh.name] = (counts[mesh.name] || 0) + mesh.count;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, matrix);
        size.setFromMatrixScale(matrix);
        assert.ok(size.distanceTo(unit) < epsilon);
        assert.ok(Math.abs(matrix.determinant() - 1) < epsilon);
        transforms.push(...matrix.elements);
      }
    });
    assert.equal(counts['運貨車隊'], 82);
    assert.equal(counts['競車隊'], 336);
    assert.equal(counts['車馬斜影'], 418);
    assert.equal(counts['馬場揚沙'], 336);
    return transforms;
  }
  const view = frame(1350);
  assert.deepEqual(frame(2050), view);
  assert.deepEqual(frame(3050), view);
});

test('車隊交接區的像素遮罩互補，兩層車輪轉角、行程、駕者染色一致', () => {
  const root = new THREE.Group();
  const teams = distantTeams(root, 1, 1, new THREE.Vector2(1.66, 0.68));
  const driver = { seed: 51, trot: true };
  const dye = riderColors(driver.seed, true);
  const detail = 74;
  const pose = new THREE.Matrix4().makeRotationY(1.2).setPosition(3, 12.055, 858);
  const matrix = new THREE.Matrix4();
  let previous = 0;
  for (let range = 0; range <= 352; range += 0.5) {
    const levels = coverage(range, detail);
    teams.clear(0);
    teams.place(driver, 3, 858, 1.2, 847.2, 3.53, levels);
    teams.flush();
    let sum = 1 - levels.medium;
    root.children.filter((m) => m.visible && m.name === '競車隊').forEach((mesh) => {
      const { gait, dyes } = mesh.geometry.attributes;
      const cover = gait.getW(0);
      sum += cover > 0 ? cover : 1 + cover;
      mesh.getMatrixAt(0, matrix);
      assert.ok(matrix.elements.every((v, j) => Math.abs(v - pose.elements[j]) < epsilon));
      assert.ok(Math.abs(gait.getY(0) - 847.2) < 0.0001);
      assert.ok(Math.abs(gait.getZ(0) - 3.53) < epsilon);
      assert.deepEqual(Array.from(dyes.array.slice(0, 4)), dye);
    });
    assert.ok(Math.abs(sum - 1) < epsilon);
    const progress = levels.medium + levels.far;
    assert.ok(progress >= previous && progress - previous < 0.05);
    previous = progress;
  }
  assert.equal(previous, 2);
});
