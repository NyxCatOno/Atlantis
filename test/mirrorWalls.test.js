import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import mirrorWalls from '../src/mirrorWalls.js';

function box(x, y, z, scale = .1) {
  return new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z),
    new THREE.Vector3(scale, scale, scale));
}

test('反射光線穿過實體臺基才略過物件，牆緣、低處與倒影中的基座本體仍可見', () => {
  const blocked = mirrorWalls({ x: 33, y: 56, z: 62 });
  assert.equal(blocked(box(0, 65, -21)), true);
  assert.equal(blocked(box(0, 12.6, -21)), false);
  assert.equal(blocked(box(0, 31, 188, 7)), false);
  assert.equal(blocked(box(100, 0, 100)), false);
});

test('岸牆依實際朝向剔除，橋孔、貼牆和伸出牆面的物件保留', () => {
  const inner = mirrorWalls({ x: 300, y: 20, z: 0 });
  assert.equal(inner(box(221, 20, 0)), true);
  assert.equal(inner(box(221, 20, 0, 19)), false);
  assert.equal(inner(box(250, 20, 0)), false);
  assert.equal(inner(box(378, 20, 0)), true);
  assert.equal(mirrorWalls({ x: 0, y: 20, z: 300 })(box(0, 20, 221)), false);
  assert.equal(mirrorWalls({ x: 0, y: 20, z: -300 })(box(0, 20, -221)), true);
  assert.equal(mirrorWalls({ x: 200, y: 20, z: 0 })(box(278, 20, 0)), false);
  assert.equal(mirrorWalls({ x: 400, y: 20, z: 0 })(box(322, 20, 0)), false);
});

test('沿六圈岸牆抽樣，剔除盒的八個角都由實際圓柱正面在水線以上擋住', () => {
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (const [index, radius] of [250, 350, 550, 750, 1050, 1350].entries()) {
    const side = index % 2 ? -1 : 1;
    const r = radius - side * .05;
    const start = Math.asin((radius === 1350 ? 25 : 16) / radius);
    const geometry = new THREE.CylinderGeometry(r, r, 15, Math.round(radius * 1.3),
      1, true, start, 2 * Math.PI - 2 * start);
    const material = new THREE.MeshBasicMaterial({ side: side > 0 ? THREE.FrontSide : THREE.BackSide });
    const wall = new THREE.Mesh(geometry, material);
    wall.position.y = 4.5;
    wall.updateMatrixWorld();
    for (const angle of [.4, 1.33, 2.8, 4.2, 5.44]) {
      const radial = (distance, y) => new THREE.Vector3(
        distance * Math.sin(angle), y, distance * Math.cos(angle),
      );
      const eye = radial(radius + side * 50, 20);
      const center = radial(radius - side * 28, 20);
      const bounds = box(center.x, center.y, center.z, 3);
      assert.ok(mirrorWalls(eye)(bounds));
      const origin = eye.clone().setY(-eye.y);
      for (let i = 0; i < 8; i += 1) {
        target.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y,
          i & 4 ? bounds.max.z : bounds.min.z);
        direction.subVectors(target, origin);
        const far = direction.length();
        const ray = new THREE.Raycaster(origin, direction.normalize(), 0, far);
        const [hit] = ray.intersectObject(wall);
        assert.ok(hit && hit.point.y > 0);
      }
    }
    geometry.dispose();
    material.dispose();
  }
});

test('遠處鏡像射線從底層上空進入臺基，四層牆只遮住確實穿入石塊的物件', () => {
  const eye = new THREE.Vector3(871, 134, 1614);
  const origin = eye.clone().setY(-eye.y);
  const blocked = mirrorWalls(eye);
  const terraces = [
    [154, -158, 162, 37], [119, -138, 126, 43],
    [84, -99, 90, 49], [55, -94, 55, 53],
  ];
  terraces.forEach(([edge, back, front, y], level) => {
    const bounds = box(0, y, -21, 1);
    assert.ok(blocked(bounds));
    const bottom = 12.1 + 9 * level;
    const slab = new THREE.Box3(
      new THREE.Vector3(-edge, bottom, back), new THREE.Vector3(edge, bottom + 8.8, front),
    );
    for (let i = 0; i < 8; i += 1) {
      const point = new THREE.Vector3(i & 1 ? .5 : -.5, y + (i & 2 ? .5 : -.5), i & 4 ? -20.5 : -21.5);
      const ray = new THREE.Ray(origin, point.clone().sub(origin).normalize());
      const hit = ray.intersectBox(slab, new THREE.Vector3());
      assert.ok(hit && hit.y > 0 && hit.y < point.y);
    }
  });
  assert.equal(blocked(box(0, 57, -21, 1)), false);
  assert.equal(blocked(box(0, 53, -21, 18)), false);
});

test('運河石岸要在水平面以上被穿越，保留缺口、岸頂、渠內及跨岸物件', () => {
  for (const side of [-1, 1]) {
    const canal = mirrorWalls({ x: 0, y: 20, z: 2000 });
    assert.equal(canal(box(40 * side, 20, 2000)), true);
    assert.equal(canal(box(40 * side, 20, 2000, 10)), false);
    assert.equal(canal(box(20 * side, 20, 2000)), false);
    assert.equal(canal(box(30 * side, 20, 2000)), false);
    assert.equal(canal(box(75 * side, 20, 2000)), false);
    const shore = mirrorWalls({ x: 50 * side, y: 20, z: 2000 });
    assert.equal(shore(box(12 * side, 20, 2000)), true);
    const mouth = mirrorWalls({ x: 0, y: 20, z: 6351 });
    assert.equal(mouth(box(40 * side, 20, 6351)), false);
  }
});
