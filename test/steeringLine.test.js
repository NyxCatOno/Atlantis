import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { finish } from '../src/marineFinish.js';
import { passenger, passengerPortraits } from '../src/passenger.js';
import { outlines } from '../src/people.js';
import { paintedShip } from '../src/sailmakers.js';
import shipyard from '../src/shipyard.js';

const clock = { value: 0 };
const sail = new THREE.MeshStandardMaterial();
const planks = new THREE.MeshStandardMaterial();
sail.userData.sailClock = clock;
const materials = { sail, planks };

test('四種船型的舵手隨胸肩平衡時，掌心仍對準兩道繩結間的實際索軸', () => {
  const data = readFileSync(new URL('../src/people.bin', import.meta.url));
  passengerPortraits(outlines(Uint8Array.from(data).buffer), planks);
  const camera = new THREE.PerspectiveCamera();
  const point = new THREE.Vector3();
  for (const type of [0, 1, 2, 3]) {
    const high = shipyard(type, materials, true);
    const boat = paintedShip({ high, paint: new Map() }, 11);
    const hull = boat.children.find((mesh) => mesh.material === planks);
    const { position, boatFinish } = hull.geometry.attributes;
    // 取握柄正中的一整圈，量公尺座標下九邊繩截面的軸心。
    const axis = new THREE.Box3();
    for (let i = 0; i < position.count; i += 1) {
      if (boatFinish.getX(i) !== finish.rope) continue;
      point.fromBufferAttribute(position, i);
      if (Math.abs(point.x - .315) < .0001 && point.y > 1.8 && point.y < 1.9
        && Math.abs(point.z + 4.021) < .02) axis.expandByPoint(point);
    }
    assert.ok(!axis.isEmpty());
    assert.ok(axis.max.y - axis.min.y > .02);
    const center = axis.getCenter(new THREE.Vector3());
    const pilot = passenger(872 + type);
    pilot.position.set(0, .807, -4.36);
    pilot.rotation.y = .21;
    boat.add(pilot);
    const body = pilot.levels[0].object;
    const { boneInverses, bones } = body.skeleton;
    for (const t of [0, 3.47, 16.3, 552, 1780]) {
      clock.value = t;
      boat.position.set(10, .08 * Math.sin(t), 6317);
      boat.rotation.set(.015, t * .27, .027 * Math.cos(t), 'YXZ');
      boat.updateMatrixWorld(true);
      pilot.update(camera);
      for (const z of [-.036, 0, .036]) {
        point.set(.157, .741, z).applyMatrix4(boneInverses[12]).applyMatrix4(bones[12].matrixWorld);
        boat.worldToLocal(point);
        assert.ok(Math.hypot(point.y - center.y, point.z - center.z) < .001);
        assert.ok(Math.abs(point.x - center.x + z) < .001);
      }
    }
  }
});

test('兩款商船的六枚交叉繩封泥只放在近船的陶甕上，不增加船身批次', () => {
  for (const type of [0, 1]) {
    for (const detailed of [false, true]) {
      const boat = shipyard(type, materials, detailed);
      assert.equal(boat.children.length, 2);
      const hull = boat.children.find((mesh) => mesh.material === planks);
      assert.ok(hull.geometry.index.array instanceof Uint16Array);
      const { position, boatFinish } = hull.geometry.attributes;
      const jars = new Set();
      for (let i = 0; i < position.count; i += 1) {
        if (boatFinish.getX(i) !== finish.seal) continue;
        const x = position.getX(i);
        const z = position.getZ(i);
        const row = Math.round((z + 1.72) / .56);
        assert.ok(Math.hypot(Math.abs(x) - .844, z + 1.72 - .56 * row) < .037);
        assert.ok(position.getY(i) > 1.511 && position.getY(i) < 1.536);
        jars.add([Math.sign(x), row].join('/'));
      }
      assert.equal(jars.size, detailed ? 6 : 0);
    }
  }
});
