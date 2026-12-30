import assert from 'node:assert/strict';
import test from 'node:test';
import {
  InstancedMesh, Matrix4, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Scene, ShaderLib, Vector3,
} from 'three';
import { husk } from '../src/botany.js';
import flowerbeds from '../src/flowerbeds.js';
import { palmStem } from '../src/gardenPlants.js';
import petals from '../src/petalSurface.js';
import plantSun from '../src/plantSun.js';
import { overhang, undergrowth, wildflowers } from '../src/wildflowers.js';

test('花瓣、花藥、葉與芒使用固定的逐片色紋，各層級保留有效法線', () => {
  const tissues = new Set();
  const species = new Set();
  function check(geometry) {
    const { normal, pigment, ribs } = geometry.attributes;
    assert.equal(pigment.count, normal.count);
    assert.equal(pigment.array.BYTES_PER_ELEMENT, 1);
    for (let i = 0; i < normal.count; i += 1) {
      const kind = ribs.getZ(i);
      tissues.add(kind);
      if (kind === 2) species.add(pigment.getX(i));
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-5);
    }
    const faces = geometry.index.array;
    for (let i = 0; i < faces.length; i += 3) {
      const phase = pigment.getY(faces[i]);
      assert.equal(phase, pigment.getY(faces[i + 1]));
      assert.equal(phase, pigment.getY(faces[i + 2]));
    }
  }
  for (let level = 0; level <= 2; level += 1) {
    if (level < 2) check(overhang(level));
    for (let kind = 0; kind < 4; kind += 1) {
      if (level < 2) check(undergrowth(kind, level));
      check(wildflowers(kind, 0, level));
      check(wildflowers(kind, 1, level));
    }
  }
  assert.equal(tissues.size, 5);
  // Lavender has its own throat and lip color, separate from the crocus.
  assert.deepEqual([...species].sort(), [0, 1, 2, 3, 4]);
});

test('花瓣透射使用套入陰影後的日月光，無須額外貼圖或材質通道', () => {
  const shader = { ...ShaderLib.standard, uniforms: {} };
  petals().onBeforeCompile(shader);
  assert.match(shader.vertexShader, /attribute vec2 pigment/);
  assert.match(shader.fragmentShader, /dFdx\(tissueHeight\)/);
  assert.ok(shader.fragmentShader.includes(plantSun));
  assert.match(shader.fragmentShader, /plantRim\(facing,through,angle,directLight\.color\)/);
  assert.match(shader.fragmentShader, /#include <lights_fragment_begin>[\s\S]*transmitted \* directLight.color/);
  assert.doesNotMatch(shader.fragmentShader, /directionalLights\[0\].color/);
  assert.deepEqual(shader.uniforms, {});
});

test('小花台的灌木和花叢不穿入棕櫚根部，遠近切換時保留根部座標', () => {
  const scene = new Scene();
  const palm = new InstancedMesh(palmStem(), husk, 1);
  palm.setMatrixAt(0, new Matrix4().makeScale(1, 10, 1).setPosition(0, 12, 0));
  scene.add(palm);
  const beds = flowerbeds({ geometry: new PlaneGeometry(), mat: new MeshLambertMaterial() });
  beds.plant(8, .45, 12, 0, .3, 1, .9);
  beds.plant(3, -.52, 11.986, 0, .8, .98, .9);
  const advance = beds.install(scene);
  const camera = new PerspectiveCamera(55, 1.5, .15, 1200);
  const matrix = new Matrix4();
  const p = new Vector3();
  let previous;
  for (const z of [1.7, 8.1]) {
    camera.position.set(0, 13.5, z);
    advance(camera);
    const roots = [];
    for (const mesh of scene.getObjectByName('御苑與港岸花草').children) {
      if (!mesh.visible) continue;
      const { position } = mesh.geometry.attributes;
      mesh.getMatrixAt(0, matrix);
      roots.push(matrix.elements[12]);
      for (let i = 0; i < position.count; i += 1) {
        p.fromBufferAttribute(position, i).applyMatrix4(matrix);
        assert.ok(Math.hypot(p.x, p.z) > .52);
      }
    }
    assert.equal(roots.length, 2);
    assert.ok(roots.every((x) => Math.abs(x) < .95));
    if (previous) assert.deepEqual(roots, previous);
    previous = roots;
  }
});
