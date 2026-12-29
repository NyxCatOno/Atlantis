import { strict as assert } from 'node:assert';
import test from 'node:test';
import * as THREE from 'three';
import { livery, paintedShip } from '../src/sailmakers.js';
import { finish } from '../src/marineFinish.js';
import shipyard from '../src/shipyard.js';
import fleet, { routes, sailing } from '../src/fleet.js';

test('四種船型共用既有頂點資料，近船的主色帶上下緣與遠船一致', () => {
  const fabric = new THREE.MeshStandardMaterial();
  const materials = { planks: new THREE.MeshStandardMaterial(), sail: fabric };
  for (const type of [0, 1, 2, 3]) {
    const high = shipyard(type, materials, true);
    const low = shipyard(type, materials, false);
    const library = { high, paint: new Map() };
    const red = paintedShip(library, 0);
    const blue = paintedShip(library, 1);
    const other = paintedShip(library, 0);
    for (const [i, mesh] of red.children.entries()) {
      assert.equal(mesh.geometry.attributes.position, blue.children[i].geometry.attributes.position);
      assert.equal(mesh.geometry, other.children[i].geometry);
      assert.deepEqual([...new Set(mesh.geometry.attributes.owner.array)], [0]);
      assert.deepEqual([...new Set(blue.children[i].geometry.attributes.owner.array)], [1]);
    }
    const rim = (group) => {
      const { position, boatFinish } = group.children.find((m) => m.material !== fabric).geometry.attributes;
      const ends = new THREE.Box3();
      const point = new THREE.Vector3();
      for (let i = 0; i < position.count; i += 1) {
        if (boatFinish.getX(i) === finish.strake) ends.expandByPoint(point.fromBufferAttribute(position, i));
      }
      assert.ok(!ends.isEmpty());
      return ends;
    };
    const near = rim(high);
    const far = rim(low);
    assert.ok(near.min.distanceTo(far.min) < .016 && near.max.distanceTo(far.max) < .016);
  }
});

test('航船由近轉遠、重排實例或清空後復航時，船帆和舷板配色不變', (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'load', () => new THREE.Texture());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(80, 1.8, .19, 14500);
  const sail = fleet(scene, { wake: [], vesselForms: [], time: { value: 0 }, wakeLimit: {} });
  const ships = scene.getObjectByName('環港船隊');
  const ids = new Map();
  // 實例矩陣以單精度上傳。用相同精度比對，避免公分四捨五入把同一艘船分到兩格。
  const key = (x, z) => [Math.fround(x), Math.fround(z)].join('/');
  routes().forEach((track, i) => {
    const [x, z] = sailing(track, 0);
    ids.set(key(x, z), livery(i));
  });
  assert.equal(new Set(ids.values()).size, 32);
  assert.equal(ids.size, routes().length);
  const paint = (population, height) => {
    camera.position.set(58, height, 317);
    camera.lookAt(58, 0, 295);
    camera.updateMatrixWorld();
    sail(camera, 0, { hour: 10, population });
    const matrix = new THREE.Matrix4();
    let count = 0;
    for (const object of ships.children) {
      if (!object.visible) continue;
      if (object.isInstancedMesh) {
        for (let i = 0; i < object.count; i += 1) {
          object.getMatrixAt(i, matrix);
          const { elements } = matrix;
          const expected = ids.get(key(elements[12], elements[14]));
          assert.equal(Math.floor(object.geometry.attributes.owner.getX(i)), expected);
          count += 1;
        }
      } else {
        const { x, z } = object.position;
        for (const part of object.children.slice(0, 2)) {
          assert.equal(part.geometry.attributes.owner.getX(0), ids.get(key(x, z)));
          count += 1;
        }
      }
    }
    return count;
  };
  const full = paint(1, 3000);
  // 只有環城與船塢全在此俯視鏡頭內，運河遠端延伸至視錐之外。
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  const visible = routes().filter((ship) => {
    const [x, z, , , , opacity = 1] = sailing(ship, 0);
    const sphere = new THREE.Sphere(new THREE.Vector3(x, 0, z), 14);
    return opacity && sphere.center.distanceTo(camera.position) <= 6800 && frustum.intersectsSphere(sphere);
  });
  assert.equal(full, visible.length * 2);
  const moored = visible.filter((ship) => !ship.speed);
  assert.equal(paint(0, 3000), moored.length * 2);
  assert.ok(paint(.41, 6) > 0);
  assert.ok(paint(1, 6) > 0);
  assert.equal(paint(1, 3000), full);
});

test('船塢二十二艘泊船至少七色，收帆與航船帆布各有獨立的風壓範圍', () => {
  const dyes = routes().flatMap(({ shed }, id) => (shed ? [livery(id) % 8] : []));
  assert.equal(dyes.length,22);
  assert.ok(new Set(dyes).size >= 7);
  const fabric = new THREE.MeshStandardMaterial();
  const materials = { planks: new THREE.MeshStandardMaterial(), sail: fabric };
  for (const detail of [false,true]) {
    for (const docked of [false,true]) {
      const ship = shipyard(3, materials, detail, docked);
      const { geometry } = ship.children.find(({ material }) => material === fabric);
      const { uv } = geometry.attributes;
      const offset = docked ? 2 : 0;
      for (let n = 0; n < uv.count; n += 1) {
        assert.ok(uv.getY(n) >= offset && uv.getY(n) <= offset + 1);
      }
      geometry.computeBoundingBox();
      const size = geometry.boundingBox.getSize(new THREE.Vector3());
      assert.ok(docked ? size.y < .53 : size.y > 2.6);
    }
  }
});

test('左右舵槳在遠近船上都從相同位置入水，槳葉與木軸接合', () => {
  const materials = { planks: new THREE.MeshStandardMaterial(), sail: new THREE.MeshStandardMaterial() };
  for (const type of [0,1,2,3]) {
    let tips;
    for (const detail of [false,true]) {
      const ship = shipyard(type, materials, detail);
      const { position,boatFinish,uv } = ship.children.find((m) => m.material === materials.planks).geometry.attributes;
      const roots = [[],[]];
      const handle = [];
      const ends = [new THREE.Vector3(),new THREE.Vector3()];
      for (let n = 0; n < position.count; n += 1) {
        const kind = boatFinish.getX(n);
        if (kind === finish.mast) handle.push(new THREE.Vector3().fromBufferAttribute(position,n));
        if (kind !== finish.blade) continue;
        const p = new THREE.Vector3().fromBufferAttribute(position,n);
        const side = Number(p.x > 0);
        if (uv.getY(n) > 1.54) roots[side].push(p);
        if (uv.getY(n) === 0) ends[side].copy(p);
      }
      for (const side of [0,1]) {
        assert.ok(roots[side].length >= 6);
        assert.ok(ends[side].y < -.97);
        assert.ok(roots[side].some((p) => handle.some((q) => q.distanceTo(p) < .121)));
        if (tips) assert.ok(tips[side].distanceTo(ends[side]) < .004);
      }
      tips = ends;
    }
  }
});

test('主帆、張篷與前帆分區，近遠使用相同船型並共用一次帆布繪製', () => {
  const sail = new THREE.MeshStandardMaterial();
  const materials = { sail, planks: new THREE.MeshStandardMaterial() };
  for (const type of [0, 1, 2, 3]) {
    for (const docked of [false, true]) {
      for (const detail of [false, true]) {
        const group = shipyard(type, materials, detail, docked, true);
        assert.equal(group.children.length, 2);
        const { geometry } = group.children.find((m) => m.material === sail);
        const { uv } = geometry.attributes;
        const parts = new Set();
        for (let j = 0; j < uv.count; j += 1) {
          const u = uv.getX(j);
          const v = uv.getY(j);
          const tile = Math.floor(u / 2) * 2;
          const fold = docked && !tile ? 2 : 0;
          assert.ok(u - tile <= 1 && v >= fold && v <= fold + 1);
          parts.add(tile);
        }
        assert.deepEqual([...parts], [[0], [0, 4], [0], [0, 2]][type]);
        for (const mesh of group.children) {
          assert.ok(mesh.geometry.index.array instanceof Uint16Array);
        }
      }
    }
  }
});
