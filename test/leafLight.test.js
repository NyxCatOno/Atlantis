import visibility from '../src/visibility.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { foliage } from '../src/botany.js';
import { canopy, leafLight } from '../src/innerCanopy.js';
import outerCrown from '../src/outerCrown.js';
import outerBranches from '../src/outerBranches.js';
import createTrees from '../src/trees.js';
import { shadeTrees } from '../src/coastalMarket.js';
import plantSun from '../src/plantSun.js';

function crown(species) {
  const sprays = Array.from({ length: 32 }, (_, i) => {
    const geo = new THREE.PlaneGeometry(.22, .24, 2, 2);
    geo.translate(.17 + .055 * (i % 4), .44 + .08 * Math.floor(i / 8), .053 * (i % 8));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(27).fill(1), 3));
    return geo;
  });
  return canopy(sprays, species);
}

test('Local foliage shelter faces its neighbours at both levels of detail', () => {
  for (const species of ['olive', 'grove', 'cypress']) {
    const tree = crown(species);
    const { shelter } = tree.attributes;
    // The southwest corner of the grid is open to the southwest.
    assert.ok(shelter.getX(4) > 0 && shelter.getZ(4) > 0);
    assert.ok(shelter.getX(31 * 9 + 4) < 0 && shelter.getZ(31 * 9 + 4) < 0);
    for (const geo of [tree, tree.userData.distant]) {
      const { shelter: attribute, position } = geo.attributes;
      assert.equal(attribute.count, position.count);
      assert.ok(attribute.normalized && attribute.array instanceof Int8Array);
      assert.ok(attribute.array.some((value) => value > 0));
      assert.ok(attribute.array.some((value) => value < 0));
    }
  }
});

test('Broadleaf detail keeps opposite edges, a raised midrib and a single tip on each blade', () => {
  for (const species of ['olive', 'grove']) {
    const tree = crown(species);
    const { position, bladeUV } = tree.attributes;
    const point = (i) => new THREE.Vector3().fromBufferAttribute(position, i);
    let tips = 0;
    for (let i = 0; i < bladeUV.count; i += 1) {
      if (bladeUV.getY(i) !== 1) continue;
      tips += 1;
      assert.equal(bladeUV.getX(i), 0);
      assert.equal(bladeUV.getX(i - 1), -1);
      assert.equal(bladeUV.getX(i - 2), 1);
      const edges = point(i - 1).lerp(point(i - 2), .5);
      assert.ok(edges.distanceTo(point(i - 3)) > .0001);
    }
    assert.ok(tips >= 100);
    assert.ok(tree.userData.distant.attributes.bladeUV.array.every((value) => value === 0));
  }
});

test('Grass, inner crowns and outer trees use the shadowed directional light', () => {
  const grass = foliage(new THREE.MeshLambertMaterial({ name: 'orchard floor' }));
  const herbs = foliage(new THREE.MeshLambertMaterial({ name: 'terrace herbs' }));
  const canopyMaterials = ['grove', 'cypress', 'olive']
    .map((name) => leafLight(new THREE.MeshLambertMaterial({ name })));
  assert.notEqual(grass.customProgramCacheKey(), herbs.customProgramCacheKey());
  const outer = outerCrown(new THREE.Texture()).material;
  for (const material of [grass, herbs, ...canopyMaterials, outer]) {
    const shader = { ...THREE.ShaderLib.lambert, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /#include <lights_fragment_begin>[\s\S]+directLight.color/);
    assert.doesNotMatch(shader.fragmentShader, /directionalLights\[0\]\.color/);
    assert.match(shader.fragmentShader, /hemisphereLights\[0\]\.skyColor/);
    assert.equal(shader.fragmentShader.includes(plantSun), material !== outer);
    assert.equal(shader.vertexShader.includes('attribute vec2 bladeUV'),
      material === grass || canopyMaterials.includes(material));
  }
});

test('Market olives use the existing orchard assets and retire before the distant silhouette returns', () => {
  const scene = new THREE.Scene();
  const assets = new Set();
  const original = globalThis.document;
  const pen = new Proxy({
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  }, { get: (ctx, k) => ctx[k] ?? (() => pen) });
  globalThis.document = { createElement: () => ({ getContext: () => pen }) };
  try {
    const plant = createTrees({ scene, add: (material, geometry) => assets.add(geometry) });
    for (let i = 0; i < 20; i += 1) plant(i, 0, 0, 10, 'olive');
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
  const grove = outerBranches(scene);
  const source = new THREE.InstancedMesh(undefined, undefined, shadeTrees.length);
  shadeTrees.forEach(([x, z, h, w], i) => {
    source.setMatrixAt(i, new THREE.Matrix4().makeScale(w, h, w).setPosition(x, 11.4, z));
    source.setColorAt(i, new THREE.Color(0x81905a));
  });
  grove.add(source, true);
  const eye = new THREE.Vector3(249, 26, 6308);
  grove.update(eye);
  const olives = scene.children.filter((part) => part.visible);
  assert.equal(source.count, 0);
  assert.equal(olives.length, 4);
  assert.ok(olives.every((part) => assets.has(part.geometry) && part.castShadow && part.receiveShadow));
  assert.equal(olives.reduce((sum, part) => sum + part.count, 0), shadeTrees.length * 2);
  grove.update(new THREE.Vector3(249, 700, 6308));
  assert.equal(source.count, shadeTrees.length);
  assert.ok(olives.every((part) => !part.visible));
  grove.update(eye);
  assert.equal(source.count, 0);
  assert.ok(olives.every((part) => part.visible));
});

test('Close shoots share the parent transform, stay bounded and release their draw at distance', () => {
  for (const species of ['grove', 'olive', 'cypress']) {
    const geometry = crown(species);
    const scene = new THREE.Scene();
    const source = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial(), 12);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < source.count; i += 1) {
      source.setMatrixAt(i, matrix.makeScale(9, 12, 9).setPosition(12 - i, 0, 0));
      source.setColorAt(i, new THREE.Color(.5, .7, .3));
    }
    source.computeBoundingSphere();
    scene.add(source);
    const update = visibility(scene);
    const eye = new THREE.Vector3(0, 6, 0);
    update(eye, 55, 25);
    assert.equal(scene.children.length, 1);
    update(eye, 55, 50);
    const layer = scene.children.find((m) => m.name === 'Leaf tips');
    assert.ok(layer.visible);
    assert.equal(layer.material, source.material);
    assert.equal(layer.count, 4);
    layer.getMatrixAt(0, matrix);
    assert.equal(matrix.elements[12], 1);
    const { position, normal, uv, shelter } = layer.geometry.attributes;
    assert.equal(shelter.count, position.count);
    assert.ok(shelter.array.some(Boolean));
    assert.equal(uv.count, position.count);
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(normal.array.every(Number.isFinite));
    assert.ok(layer.geometry.index.count / 3 < 10000);
    update(eye, 55, 100);
    assert.equal(layer.count, 8);
    update(eye.set(0, 50, 0), 55, 100);
    assert.equal(layer.visible, false);
    update(eye.set(0, 6, 0), 55, 100);
    assert.ok(layer.visible);
    update(eye, 55, 0);
    assert.equal(layer.visible, false);
    assert.equal(source.count, 12);
    assert.equal(scene.children.length, 2);
  }
});
