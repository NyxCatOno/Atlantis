import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import joinery, { openings } from '../src/outerJoinery.js';

test('A rebuilt top floor can gain or lose a bay above a lower stair light', () => {
  function storeys(index, tradition = .64) {
    const floors = [[], [], []];
    openings(26, 18, .037 * index, .038 * index, true, false,
      (u, low, top, r, door, slit, bay, floor, family, paired, gallery) => {
        const previous = floors[floor].at(-1);
        if (previous) assert.ok(previous.u + previous.r < u - r);
        floors[floor].push({ u, low, top, r, door, slit, gallery });
      }, 0, tradition);
    assert.equal(floors.flat().filter((hole) => hole.door).length, 1);
    return floors;
  }
  const [ground, middle, gallery] = storeys(15);
  assert.equal(ground.length, 6);
  assert.equal(middle.length, 6);
  assert.equal(gallery.length, 7);
  assert.ok(gallery.every((hole) => hole.gallery));
  assert.ok(middle.at(-1).slit && middle.at(-1).top < middle.at(-2).top);
  const [, range, converted] = storeys(6);
  assert.equal(range.length, 7);
  assert.equal(converted.length, 6);
  assert.ok(range[0].slit && converted[0].slit);
  assert.ok(range[0].top < range[1].top);
  // The navigable coastal market has a fixed timber frame.
  const original = storeys(15, 0).flat();
  assert.ok(original.every((hole) => !hole.gallery));
});

test('A street gallery and service openings occupy different faces, floors and corners', () => {
  const counts = [0, 0, 0, 0];
  let galleries = 0;
  let vents = 0;
  for (let i = 0; i < 500; i += 1) {
    const sx = (i * .3567) % 1;
    const sz = (i * .9131) % 1;
    const span = 10.5 + 22 * sx;
    const h = 9 + 16 * sz;
    const tiers = Math.floor(h / (4.96 + ((sx * 2.49 + sz * 1.72) % 1) * 1.51) + .58);
    for (const face of [0, 1, 2, 3]) {
      let doors = 0;
      openings(span, h, sx, sz, face === 0, false,
        (u, low, top, r, door, slit, bay, row, family, paired, gallery) => {
          if (door) doors += 1;
          counts[face] += 1;
          assert.ok(Math.abs(u) + r < .477 * span && low < top);
          if (slit && face === 2) vents += 1;
          if (gallery) {
            assert.ok(face <= 1 && row === tiers - 1 && row > 0 && !door && !slit && !paired);
            assert.ok(top - low > .86);
            galleries += 1;
          }
        }, face, .79 * Math.cos(i));
      assert.equal(doors, Number(face === 0));
    }
  }
  assert.ok(counts[2] < counts[0] * .6 && counts[2] > counts[0] * .22);
  assert.ok(galleries > 500 && vents > 350);
});

test('外城民宅的門不會開到頂層、側牆或牆角外，窗臺均在過樑下方', () => {
  for (let i = 1; i < 788; i += 1) {
    const width = 8 + 19 * Math.abs(Math.sin(i));
    const height = 4 + 21 * Math.abs(Math.cos(1.3 * i));
    const upper = i % 3 === 0;
    const front = i % 2 === 0;
    let doors = 0;
    openings(width, height, (i * .72) % 1, (i * .31) % 1, front, upper, (u, low, top, r, door) => {
      assert.ok(top > low && low >= 0);
      assert.ok(top <= height * .806);
      assert.ok(Math.abs(u) + r < .477 * width);
      if (door) doors += 1;
    });
    assert.equal(doors, Number(front && !upper));
  }
});

test('海口門廊、陽臺織物和花甕的矩陣可逆，遠離後全部退出繪製', () => {
  const scene = new THREE.Scene();
  const clay = new THREE.MeshStandardMaterial();
  const fittings = joinery(scene, {
    streetware: clay, marketDye0: clay, marketDye1: clay, marketDye2: clay,
  });
  const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), clay, 5);
  for (let i = 0; i < batch.count; i += 1) {
    const matrix = new THREE.Matrix4().makeRotationY(-.13338124);
    matrix.scale(new THREE.Vector3(27.97166, 26.41902, 28.70034));
    batch.setMatrixAt(i, matrix.setPosition(212.84612 + 32 * i, 10.7, 6289.12256));
    batch.setColorAt(i, new THREE.Color(0xffffff));
  }
  fittings.register(batch, false);
  const original = batch.instanceMatrix.array.slice();
  const matrix = new THREE.Matrix4();
  fittings.update(new THREE.Vector3(207, 22, 6316));
  const drawn = new Set();
  scene.traverse((mesh) => {
    if (!mesh.isInstancedMesh || !mesh.visible) return;
    assert.ok(mesh.count > 0 && mesh.count <= mesh.instanceMatrix.count);
    drawn.add(mesh.name);
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      assert.ok(matrix.elements.every(Number.isFinite));
      assert.ok(matrix.determinant() > 1e-7, mesh.name);
    }
  });
  for (const label of ['外城木作', '外城石作', '外城花枝', '外城水甕', '外城晾布']) {
    assert.ok(drawn.has(label), label);
  }
  fittings.update(new THREE.Vector3(0, 1280, -1350));
  assert.deepEqual(batch.instanceMatrix.array, original);
  scene.traverse((mesh) => {
    if (mesh.isInstancedMesh) assert.ok(!mesh.visible && mesh.count === 0);
  });
});
