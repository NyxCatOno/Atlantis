import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { harbourWorks } from '../src/seaDefences.js';
import { breakwater } from '../src/breakwater.js';
import { waveSurface, swellPhase } from '../src/surf.js';
import visibility from '../src/visibility.js';

test('Dressed blocks project past the core but stay behind the cap and existing mooring posts', () => {
  const { facing } = harbourWorks({});
  const { position, uv, normal } = facing.attributes;
  const half = breakwater.width / 2;
  const length = breakwater.headZ - breakwater.fromZ;
  const beds = new Set();
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    assert.ok(Math.abs(x) > half - .03 && Math.abs(x) < half + .11);
    assert.ok(z > -length / 2 && z < length / 2);
    assert.ok(uv.getX(i) < -1.5);
    if (Math.abs(x) > half) {
      assert.ok(x * normal.getX(i) > 0);
      beds.add(Math.floor(11 * uv.getY(i)));
    }
  }
  assert.ok(beds.size >= 22);
  assert.ok(facing.index.count / 3 < 12000);
  const ray = new THREE.Raycaster();
  const mesh = new THREE.Mesh(facing);
  for (const side of [-1, 1]) {
    for (const y of [.19, .76, 1.9]) {
      let hits = 0;
      for (let i = -40; i < 40; i += 1) {
        ray.set(new THREE.Vector3(side * 7, y, i), new THREE.Vector3(-side, 0, 0));
        if (ray.intersectObject(mesh).length) hits += 1;
      }
      assert.ok(hits >= 72);
    }
  }
});

test('Only the near jetty keeps individual stone relief, including at the lighthouse', () => {
  const { facing, rock } = harbourWorks({});
  const scene = new THREE.Scene();
  const mesh = new THREE.InstancedMesh(facing, rock, 2);
  const { centerX, headZ, fromZ } = breakwater;
  for (const i of [0, 1]) {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i * 2 - 1) * centerX, 0, (headZ + fromZ) / 2));
    mesh.setColorAt(i, new THREE.Color(0xffffff));
  }
  mesh.computeBoundingSphere();
  scene.add(mesh);
  const update = visibility(scene);
  for (const side of [-1, 1]) {
    for (const z of [fromZ, 6386.6, headZ + 13]) {
      update(new THREE.Vector3(side * 155, 1, z), 54, 50);
      assert.ok(mesh.visible);
      assert.equal(mesh.count, 1);
      assert.equal(mesh.instanceMatrix.array[12], side * centerX);
    }
  }
  update(new THREE.Vector3(155, 300, headZ), 54, 100);
  assert.equal(mesh.visible, false);
});

test('The chamfered ring jamb crosses the waterline and still supports both bronze plates', () => {
  const { ringStone } = harbourWorks({});
  ringStone.computeBoundingBox();
  const post = new THREE.Mesh(ringStone);
  post.scale.set(.63, 2.677, .613);
  post.position.y = 1.289;
  post.updateMatrixWorld();
  const { min, max } = ringStone.boundingBox.clone().applyMatrix4(post.matrixWorld);
  assert.ok(min.y < 0 && max.y > 1.65);
  assert.ok(min.x >= -.315 && max.x <= .315);
  for (const side of [-1, 1]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(side, 1.362, 0), new THREE.Vector3(-side, 0, 0));
    const [hit] = ray.intersectObject(post);
    assert.ok(Math.abs(hit.point.x - side * .313) < .003);
  }
});

test('Wet stone shares the sea clock and actual wave function, disabling runnels below half quality', () => {
  const clock = { value: 7 };
  const stone = { map: new THREE.Texture(), normalMap: new THREE.Texture() };
  const { rock } = harbourWorks({
    ashlar: stone, limestone: stone, plaster: stone, wood: stone,
    pool: { userData: { tidalClock: clock } },
  });
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  rock.onBeforeCompile(shader);
  assert.equal(shader.uniforms.time, clock);
  assert.equal(shader.uniforms.reefRelief.value, stone.normalMap);
  assert.ok(shader.fragmentShader.includes(waveSurface));
  assert.ok(shader.fragmentShader.includes(swellPhase));
  assert.ok(shader.fragmentShader.includes('waveSurface(vShore, wave, slope)'));
  for (const percent of [0, 50, 100, 25]) {
    rock.onBeforeRender(null, null, { userData: { quality: { percent } } });
    assert.equal(shader.uniforms.shoreDetail.value, percent >= 50);
  }
});
