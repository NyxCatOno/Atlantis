import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { boatHardware } from '../src/boathouse.js';
import { shipSheds } from '../src/seafront.js';

test('艇庫五金按照材質合併，兩種進深都留出行船與泊纜空間', () => {
  for (const length of new Set(shipSheds.map((shed) => shed.length))) {
    for (const center of [-7.95, 7.95]) {
      const parts = [];
      const b = {
        add(material, geo, x, y, z, yaw = 0) {
          assert.ok(geo.index.array instanceof Uint16Array);
          assert.ok(geo.userData.detailDistance <= 100);
          assert.ok(geo.attributes.position.array.every(Number.isFinite));
          const bounds = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
          const pose = new THREE.Matrix4().makeRotationY(yaw).setPosition(x - center, y, z);
          parts.push({ material, bounds: bounds.applyMatrix4(pose) });
        },
      };
      boatHardware(b, center, length);
      assert.ok(parts.length <= 14);
      const ropes = parts.filter((p) => p.material === 'hemp');
      assert.equal(ropes.length, length === 26 ? 3 : 2);
      for (const { bounds: { min, max } } of parts) {
        assert.ok(min.z >= 2.24 - length && max.z < 0);
        if (max.z < 3 - length) continue;
        assert.ok(min.y > 1.6);
        assert.ok(min.x > 4.4 || max.x < -4.4);
      }
    }
  }
});
