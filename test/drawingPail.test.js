import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import drawingPail from '../src/drawingPail.js';
import { createWalk } from '../src/walking.js';

function scene() {
  const batches = [];
  const mats = {
    wood: new THREE.MeshStandardMaterial(),
    dockwood: new THREE.MeshStandardMaterial(),
    bronze: new THREE.MeshStandardMaterial(),
  };
  const place = drawingPail({
    mats,
    add(material, geometry, x, y, z, yaw) {
      const mesh = new THREE.InstancedMesh(geometry, material, 1);
      mesh.setMatrixAt(0, new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z));
      batches.push(mesh);
    },
  });
  return { batches, mats, place };
}

test('The open timber pail stands on its base and reuses three culled parts', () => {
  const { place, batches, mats } = scene();
  place(0, 0, 0);
  place(3, 0, 2, 1);
  assert.equal(batches.length, 6);
  const parts = batches.slice(0, 3);
  parts.forEach(({ geometry, material }, i) => {
    assert.equal(geometry, batches[i + 3].geometry);
    assert.ok(Object.values(mats).includes(material));
    assert.ok(geometry.userData.detailDistance <= 90);
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
    geometry.computeBoundingBox();
    assert.ok(geometry.boundingBox.min.y >= 0);
    assert.ok(geometry.boundingBox.max.x < .26);
  });
  const body = parts.find(({ material }) => material === mats.dockwood).geometry;
  assert.equal(body.boundingBox.min.y, 0);
  assert.ok(body.boundingBox.max.y > .42 && body.boundingBox.max.y < .43);
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0));
  const [bottom] = ray.intersectObjects(parts);
  assert.ok(bottom.point.y > .02 && bottom.point.y < .04);
});

test('Bands sit proud of the taper and each joint reveals the recessed lining', () => {
  const { place, batches, mats } = scene();
  place(0, 0, 0);
  const firstHit = (y, a = 0) => {
    const from = new THREE.Vector3(Math.sin(a), y, Math.cos(a));
    const direction = new THREE.Vector3(-from.x, 0, -from.z);
    return new THREE.Raycaster(from, direction).intersectObjects(batches)[0];
  };
  assert.equal(firstHit(.066).object.material, mats.bronze);
  assert.equal(firstHit(.354).object.material, mats.bronze);
  assert.equal(firstHit(.18).object.material, mats.wood);
  assert.ok(firstHit(.405).point.z > firstHit(.02).point.z + .03);
  for (let i = 0; i < 16; i += 1) {
    assert.equal(firstHit(.21, Math.PI * (i + .5) / 8).object.material, mats.dockwood);
  }
});

test('Only the vessel blocks walking, including beside the rotated raised handle', () => {
  const { place, batches } = scene();
  place(100, 12, 1460, 1.35);
  const walk = createWalk(batches);
  assert.equal(walk.blocked(100, 13.75, 1460), true);
  assert.equal(walk.blocked(100.53, 13.75, 1460), true);
  assert.equal(walk.blocked(100.57, 13.75, 1460), false);
  assert.equal(walk.crowded(100, 1460.19, 0), true);
  assert.equal(walk.crowded(100, 1460.23, 0), false);
});
