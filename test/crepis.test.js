import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import crepis from '../src/crepis.js';
import { palaceHeight } from '../src/palace.js';

const specs = {
  count: 18, run: .4, rise: 3/18, centerZ: -21, halfWidth: 26, halfLength: 51, base: 48,
};

test('神殿四面各十八級，踏面中心與行走面對齊，切換遠景沿用同一個模型位置', () => {
  const material = new THREE.MeshBasicMaterial();
  const blocks = [];
  const rows = new Set();
  const variants = new Set();
  const b = {
    add(name, geometry, x, y, z, yaw, rx, rz, w, h, d) {
      assert.equal(name, 'crepis');
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x,y,z);
      mesh.rotation.y = yaw;
      mesh.scale.set(w,h,d);
      mesh.updateMatrixWorld();
      blocks.push(mesh);
      rows.add([yaw, Math.round(y*6)].join('/'));
      variants.add(geometry);
    },
    box() {},
  };
  crepis(b, specs);
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0,-1,0);
  assert.equal(rows.size,72);
  assert.equal(variants.size,4);
  for (const mesh of blocks) {
    const { x,y,z } = mesh.position;
    const eyeFloor = palaceHeight(x,z);
    const near = mesh.geometry;
    assert.equal(near.userData.distant.type,'BoxGeometry');
    ray.ray.origin.set(x,y+1,z);
    for (const geometry of [near,near.userData.distant]) {
      mesh.geometry = geometry;
      const [hit] = ray.intersectObject(mesh,false);
      assert.ok(hit);
      assert.ok(Math.abs(eyeFloor - hit.point.y) < .009);
      assert.ok(hit.face.normal.y > .95);
    }
  }
});
