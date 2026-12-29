import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { deliveryRoutes } from '../src/freight.js';
import { loadMaterials, palette } from '../src/materials.js';
import { qualityBudget } from '../src/quality.js';
import {
  deliveryBeds, repairDrift, repairLot, resetRelief, streetWear, turnRadius,
} from '../src/streetWear.js';

test('Freight turns follow the wear on both approaches and leave the track clear', () => {
  const turns = deliveryBeds.map(() => [0, 0]);
  const carts = deliveryRoutes();
  for (let time = 0; time < 80; time += 0.5) {
    carts.forEach((cart) => {
      cart.at(time, (x, z) => {
        const index = deliveryBeds.findIndex(([start, end]) => (
          z >= start - turnRadius && z <= end + turnRadius
        ));
        assert.ok(index >= 0);
        const [start, end] = deliveryBeds[index];
        const extra = Math.max(start - z, z - end);
        if (extra > 0) {
          turns[index][Number(z > end)] += 1;
          assert.ok(Math.abs(Math.hypot(x, extra) - turnRadius) < 1e-8);
        }
      });
    });
  }
  assert.ok(turns.flat().every((samples) => samples > 10));
});

test('Only floor scans compile the wear layer and reuse existing maps and relief', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const materials = await loadMaterials({}, () => {});
  for (const name of Object.keys(palette)) {
    const material = materials[name];
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader);
    const floor = name === 'paving' || name === 'flagstone';
    assert.equal(Boolean(material.defines.STREET_PAVING), floor);
    assert.equal(shader.fragmentShader.includes(streetWear), floor);
    assert.equal(shader.fragmentShader.includes(resetRelief), floor);
    if (floor) {
      const source = shader.fragmentShader;
      assert.ok(source.indexOf('float finishHeight =') < source.indexOf(streetWear));
      assert.ok(source.includes('harborBed = traffic * vec4(trade, lane, yard, lot.r)'));
      assert.ok(source.indexOf('harborBed = traffic') < source.indexOf(streetWear));
      assert.ok(source.indexOf(streetWear) < source.indexOf('vec3 bevelN ='));
      assert.ok(source.indexOf('vec3 bevelN =') < source.indexOf(resetRelief));
    }
  }
  assert.ok(streetWear.includes(`textureSize(map,0).x > ${qualityBudget(0).edge}`));
  assert.doesNotMatch(streetWear + resetRelief, /sampler|texture(?:2D|Grad|Lod)?\(/);
});

test('Complete replacement stones fit their lots even at the limits of the stagger', () => {
  // A stone center must lie in a rotated ellipse. Include the distortion
  // and half a diagonal of the largest block. Inverting the skew matrix
  // can only shrink this bound when mapping back into world space.
  const maxCenter = (.96 + .17) * Math.max(.46 + .39, .45 + .54);
  const driftX = .029 + .013 + .029 * .6;
  const driftZ = .029 + .013 + .052 * .83 + .018 * .5;
  const maxCorner = maxCenter + Math.hypot(
    .5 * (.322 + .203) + driftX, .5 * (.234 + .114) + driftZ,
  );
  assert.ok(maxCorner < 1.56);
  repairLot.forEach((span, i) => {
    assert.ok(maxCorner + repairDrift[i] / 2 < span / 2);
  });
});
