import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildLand, shores } from '../src/land.js';
import { mooring, quayFinish } from '../src/quayWall.js';

function compile(material) {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test('港牆沿用建築光照，材質彼此隔離且不增加片段取樣器', () => {
  const base = new THREE.MeshStandardMaterial({ name: 'copper', map: new THREE.Texture() });
  const shared = { value: .9 };
  base.onBeforeCompile = (shader) => { shader.uniforms.cover = shared; };
  const material = quayFinish(base, 379);
  const shader = compile(material);
  assert.equal(material.map, base.map);
  assert.equal(shader.uniforms.cover, shared);
  assert.equal(shader.uniforms.quayBays.value, 379);
  assert.equal(compile(base).uniforms.quayBays, undefined);
  assert.notEqual(material.customProgramCacheKey(), base.customProgramCacheKey());
  assert.equal(quayFinish(base, 123).customProgramCacheKey(), material.customProgramCacheKey());
  assert.match(shader.vertexShader, /uv.x\*quayBays/);
  assert.match(shader.fragmentShader, /sawnNormal/);
  const samplers = (source) => source.match(/uniform\s+sampler[^;]+/g);
  assert.deepEqual(samplers(shader.fragmentShader), samplers(compile(base).fragmentShader));
});

test('六段包覆和繫船環對齊扶壁，保留運河切口、內外法線與淨寬', () => {
  const arcs = [];
  const eyes = [];
  const names = ['copper', 'tin', 'tin', 'bronze', 'bronze', 'ashlar'];
  const mats = {};
  [...names, 'foundation', 'flagstone', 'paving'].forEach((name) => {
    mats[name] = new THREE.MeshStandardMaterial({ name });
  });
  buildLand({
    scene: new THREE.Scene(), mats,
    group() {}, tree() {}, box() {},
    add(material, shape, x, y, z, yaw) {
      if (shape === mooring) eyes.push({ x, y, z, yaw });
      if (shape.parameters?.openEnded && shape.parameters.height > 8) {
        arcs.push({ material, shape });
      }
    },
  });
  assert.equal(arcs.length, shores.length * 2);
  let index = 0;
  mooring.computeBoundingBox();
  // 同一副五金低於 2000 個三角形，只在近處顯示。
  assert.ok(mooring.index.count < 6000 && mooring.userData.detailDistance < 100);
  assert.ok(mooring.boundingBox.min.y + 2.9 > 2.18);
  shores.forEach((radius, i) => {
    const sign = i % 2 ? -1 : 1;
    const opening = radius === 1350 ? 25 : 16;
    const start = Math.asin(opening / radius);
    const arc = 2 * (Math.PI - start);
    const count = Math.round(radius * arc / 6);
    const base = arcs[2 * i];
    const face = arcs[2 * i + 1];
    assert.equal(base.material.name, 'foundation');
    assert.equal(face.material.name, names[i]);
    [base, face].forEach(({ material, shape }) => {
      assert.equal(compile(material).uniforms.quayBays.value, count);
      assert.equal(shape.parameters.thetaStart, start);
      assert.equal(shape.parameters.thetaLength, arc);
      const { normal, position } = shape.attributes;
      const j = Math.floor(shape.parameters.radialSegments / 3);
      assert.ok(sign * (normal.getX(j) * position.getX(j)
        + normal.getZ(j) * position.getZ(j)) > radius - 1);
    });
    for (let j = 0; j < count; j += 4) {
      const { x, z, yaw } = eyes[index];
      index += 1;
      const t = start + (j + .5) * arc / count;
      assert.ok(Math.abs(x - (radius + 1.15 * sign) * Math.sin(t)) < 1e-7);
      assert.ok(Math.abs(z - (radius + 1.15 * sign) * Math.cos(t)) < 1e-7);
      assert.ok(Math.cos(yaw - t) * sign > .999);
      if (z > 0) assert.ok(Math.abs(x) > opening + mooring.boundingSphere.radius);
    }
  });
  assert.equal(index, eyes.length);
});
