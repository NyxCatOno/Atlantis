import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { frondPattern, hasPattern, unfold } from '../src/frondPattern.js';
import { leafBackup, leafCoverage, leafRange, midRange, nearLeaves, registerCards } from '../src/nearLeaves.js';
import createTrees from '../src/trees.js';
import groves from '../src/groves.js';
import { seeded } from '../src/builder.js';

function card() {
  const plane = new THREE.PlaneGeometry(1, 1, 2, 2);
  plane.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(27).fill(.8), 3));
  plane.setAttribute('shelter', new THREE.Int8BufferAttribute(new Int8Array(27).fill(41), 3, true));
  return plane;
}

// Record the real canvas outline independently of frondPattern. The first
// cubic on each olive blade ends at its tip, the second returns to its base.
function traceCanvas(tips) {
  let matrix = new THREE.Matrix3();
  const stack = [];
  const pen = {
    getTransform() {
      const [a, b, , c, d, , e, f] = matrix.elements;
      return { a, b, c, d, e, f };
    },
    save() { stack.push(matrix.clone()); },
    restore() { matrix = stack.pop(); },
    translate(x, y) { matrix.multiply(new THREE.Matrix3().makeTranslation(x, y)); },
    scale(x, y) { matrix.multiply(new THREE.Matrix3().makeScale(x, y)); },
    rotate(angle) { matrix.multiply(new THREE.Matrix3().makeRotation(angle)); },
    beginPath() { this.path = []; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    bezierCurveTo(a, b, c, d, x, y) {
      this.path.push(new THREE.Vector2(x, y).applyMatrix3(matrix));
    },
    fill() {
      if (this.path.length === 2) tips.push(this.path[0]);
    },
    getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
  };
  return new Proxy(pen, { get: (ctx, key) => ctx[key] ?? (() => ctx) });
}

test('The 484 unfolded olive tips project onto the actual painted silhouette', () => {
  const tips = [];
  const original = globalThis.document;
  let texture;
  globalThis.document = { createElement: () => ({ getContext: () => traceCanvas(tips) }) };
  try {
    const plant = createTrees({
      add(material) {
        if (material.name === 'olive') texture = material.map;
      },
    });
    plant(0, 0, 0, 9, 'olive');
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
  assert.equal(tips.length, 22 * 22);
  assert.ok(hasPattern(texture));
  const geometry = unfold(texture, card());
  const { position, normal, shelter, bladeUV } = geometry.attributes;
  assert.ok(geometry.index.array.every((i) => i < position.count));
  assert.ok(normal.array.every(Number.isFinite));
  assert.ok(shelter.array.every((x) => x === 41));
  let tip = 0;
  for (let i = 0; i < position.count; i += 1) {
    if (bladeUV.getY(i) !== 1) continue;
    const x = (position.getX(i) + .5) * texture.image.width;
    const y = (.5 - position.getY(i)) * texture.image.height;
    assert.ok(tips[tip].distanceTo(new THREE.Vector2(x, y)) < .001);
    tip += 1;
  }
  assert.equal(tip, tips.length);
  geometry.computeBoundingBox();
  assert.ok(geometry.boundingBox.max.z > .001 && geometry.boundingBox.min.z < -.001);
});

function sampleMap(species = 'olive') {
  const map = new THREE.Texture();
  const sign = species === 'grove' ? 1 : -1;
  const pen = {
    fillStyle: '#749254',
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 192, f: 192 }),
  };
  const pattern = frondPattern(pen, 384, species);
  pattern.twig(sign * 36, 2, 1.6);
  pattern.blade(2, sign * 14, .25);
  pattern.attach(map);
  return map;
}

function orchard(matrices, map = sampleMap()) {
  const fan = card();
  const material = new THREE.MeshLambertMaterial({ map });
  const source = new THREE.InstancedMesh(fan, material, matrices.length);
  matrices.forEach((matrix, i) => source.setMatrixAt(i, matrix));
  source.computeBoundingSphere();
  registerCards(fan, [fan]);
  const scene = new THREE.Scene();
  scene.add(source);
  const update = nearLeaves(scene);
  const visible = () => scene.children.filter((m) => m.name === 'Unfolded leaves' && m.visible);
  const middle = () => scene.children.filter((m) => m.name === 'Mid canopy' && m.visible);
  return { source, scene, visible, middle, update, range: leafRange(material), backup: leafBackup(material) };
}

test('Stems and blades follow the species-specific direction from the central attachment', () => {
  for (const species of ['olive', 'grove', 'cypress']) {
    const { position, uv, bladeUV } = unfold(sampleMap(species), card()).attributes;
    const sign = species === 'grove' ? -1 : 1;
    assert.ok(Math.abs(position.getY(0)) < 1e-6);
    let top = 0;
    for (let i = 0; i < position.count; i += 1) {
      if (uv.getY(i) > .5) top = Math.max(top, sign * position.getY(i));
      if (bladeUV.getY(i) === 1) assert.ok(sign * position.getY(i) > 0);
    }
    assert.ok(Math.abs(top - 36 / 384) < 1e-6);
  }
});

test('A rotated, stretched card is reached at its edge and restores the exact instance and tint', () => {
  const matrix = new THREE.Matrix4().makeRotationY(.71)
    .scale(new THREE.Vector3(10, 3, .6)).setPosition(36, 19, 209);
  const eye = new THREE.Vector3(.48, .2, .03).applyMatrix4(matrix);
  const { source, scene, visible, update, range } = orchard([
    new THREE.Matrix4().makeTranslation(91, 5, 94), matrix,
  ]);
  source.setColorAt(1, new THREE.Color(.45, .56, .63));
  update(eye, 50);
  assert.equal(visible().length, 1);
  const [layer] = visible();
  const { geometry } = layer;
  assert.equal(layer.material, source.material);
  assert.deepEqual(layer.instanceMatrix.array, source.instanceMatrix.array.slice(16));
  assert.deepEqual(layer.instanceColor.array, source.instanceColor.array.slice(3));
  assert.ok(range.value > 0);
  update(new THREE.Vector3(90, 44, 120), 50);
  assert.equal(range.value, 0);
  assert.equal(visible().length, 0);
  update(eye, 50);
  assert.equal(visible()[0], layer);
  assert.equal(layer.geometry, geometry);
  assert.equal(scene.children.length, 3);
  assert.equal(source.count, 2);
});

test('Quality changes take effect at a fixed eye and the first omitted card stays opaque', () => {
  const placements = Array.from({ length: 30 }, (_, i) => new THREE.Matrix4()
    .makeTranslation(0, 0, (30 - i) / 10));
  const { update, visible, range } = orchard(placements);
  const eye = new THREE.Vector3();
  for (const [quality, count] of [[25, 0], [50, 16], [100, 22], [0, 0], [50, 16]]) {
    update(eye, quality);
    assert.equal(visible().length, count);
    if (!count) assert.equal(range.value, 0);
    else {
      assert.ok(range.value > 0 && range.value < (count + 1) / 10);
      visible().forEach((m, i) => {
        assert.ok(Math.abs(m.instanceMatrix.array[14] - (i + 1) / 10) < 1e-6);
        assert.deepEqual([...m.instanceColor.array], [1, 1, 1]);
      });
    }
  }
});

test('More than eight overlapping branches retain real leaves and share their local patch', () => {
  const { update, range, visible, backup } = orchard(Array.from({ length: 18 }, () => new THREE.Matrix4()));
  const eye = new THREE.Vector3();
  for (const quality of [50, 100, 50]) {
    update(eye, quality);
    assert.ok(range.value > 1.5);
    assert.equal(visible().length, 18);
    assert.equal(backup.value, false);
    assert.equal(new Set(visible().map((mesh) => mesh.geometry)).size, 1);
  }
});

test('Unusually dense overlap still draws nearby leaves without punching holes in omitted layers', () => {
  const { update, range, visible, backup, scene } = orchard(Array.from({ length: 80 }, () => new THREE.Matrix4()));
  const eye = new THREE.Vector3();
  for (const [quality, capacity] of [[50, 24], [100, 36], [50, 24]]) {
    update(eye, quality);
    assert.ok(range.value > .5);
    assert.equal(visible().length, capacity);
    assert.equal(backup.value, true);
    assert.ok(scene.children.length <= 37 + 80);
  }
  update(eye.set(0, 700, 0), 100);
  assert.equal(visible().length, 0);
  assert.equal(backup.value, false);
});

test('Looking behind without translation changes selected branches and a short step reuses the mesh', () => {
  const { update, visible } = orchard([-1, 1].map((z) => new THREE.Matrix4().makeTranslation(0, 0, z)));
  const camera = new THREE.PerspectiveCamera(60, 1.6, .05, 500);
  const eye = camera.position;
  update(eye, 50, camera);
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].instanceMatrix.array[14], -1);
  const { geometry } = visible()[0];
  update(eye.set(.27, 0, 0), 50, camera);
  assert.equal(visible()[0].geometry, geometry);
  camera.rotateY(Math.PI);
  update(eye, 50, camera);
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].instanceMatrix.array[14], 1);
});

test('Clipping clearance uses the nearest visible spray and resets outside the canopy', () => {
  const { scene, update } = orchard([-.21, -3].map((z) => new THREE.Matrix4().makeTranslation(0, 0, z)));
  const camera = new THREE.PerspectiveCamera(50, 1.6, .16, 1000);
  const eye = camera.position;
  update(eye, 100, camera);
  const close = scene.userData.nearestSpray;
  assert.ok(Math.abs(close - .21) < .001);
  update(eye, 100, camera);
  assert.equal(scene.userData.nearestSpray, close);
  update(eye, 0, camera);
  assert.equal(scene.userData.nearestSpray, Infinity);
  update(eye.set(0, 160, 0), 100, camera);
  assert.equal(scene.userData.nearestSpray, Infinity);
});

test('Minimum quality releases cached leaf geometry and can rebuild it without moving the eye', () => {
  const { update, visible } = orchard([new THREE.Matrix4()]);
  const eye = new THREE.Vector3();
  update(eye, 50);
  const { geometry } = visible()[0];
  let disposed = 0;
  geometry.addEventListener('dispose', () => { disposed += 1; });
  update(eye, 0);
  assert.equal(visible().length, 0);
  assert.equal(disposed, 1);
  update(eye, 50);
  assert.notEqual(visible()[0].geometry, geometry);
  assert.deepEqual(visible()[0].geometry.attributes.position.array, geometry.attributes.position.array);
});

test('Triangle budget applies even when every overlapping leaf lies in front of the eye', () => {
  const map = new THREE.Texture();
  const pen = {
    fillStyle: '#749254',
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 192, f: 192 }),
  };
  const pattern = frondPattern(pen, 384);
  for (let i = 0; i < 480; i += 1) pattern.blade(2, -14, i * .078);
  pattern.attach(map);
  const { update, visible, backup } = orchard(Array.from({ length: 36 }, () => new THREE.Matrix4()), map);
  for (const [quality, budget] of [[50, 192000], [100, 336000]]) {
    update(new THREE.Vector3(), quality);
    const triangles = visible().reduce((sum, layer) => sum + layer.geometry.index.count / 3, 0);
    assert.ok(triangles > 0 && triangles <= budget);
    assert.equal(backup.value, true);
  }
});

test('Branches remain volumetric between close foliage and the painted silhouette', () => {
  const { source, middle, visible, update, range } = orchard([
    new THREE.Matrix4().makeTranslation(4, 0, -2.45),
    new THREE.Matrix4().makeTranslation(4, 0, -4.45),
  ]);
  const camera = new THREE.PerspectiveCamera(59, 1.4, .1, 150);
  const eye = camera.position.set(4, 0, 0);
  const mid = midRange(source.material);
  const { masks, trees } = leafCoverage(source.material);
  update(eye, 50, camera);
  assert.equal(range.value, 0);
  assert.equal(visible().length, 0);
  assert.equal(middle().length, 1);
  assert.ok(mid.value > 3);
  assert.equal(masks.value[0], 0);
  assert.equal(masks.value[4], 1);
  assert.equal(trees.value[2], source.instanceMatrix.array[14]);
  const { geometry } = middle()[0];
  assert.ok(geometry.attributes.leafFan.array.every((fan) => fan === 1));
  for (let i = 0; i < geometry.attributes.uv.count; i += 1) {
    assert.ok(Math.abs(Math.abs(geometry.attributes.uv.getY(i) - .5) - .08) < 1e-5);
  }
  update(eye, 100, camera);
  assert.equal(middle().length, 2);
  assert.ok(mid.value > 5);
  assert.equal(masks.value[12], 1);
  assert.equal(middle()[1].geometry, geometry);
  camera.rotateY(Math.PI);
  update(eye, 100, camera);
  assert.equal(middle().length, 0);
  assert.ok(masks.value.every((v) => v === 0));
  camera.rotateY(Math.PI);
  update(eye, 50, camera);
  assert.equal(middle()[0].geometry, geometry);
  let disposals = 0;
  geometry.addEventListener('dispose', () => { disposals += 1; });
  update(eye, 25, camera);
  assert.equal(disposals, 1);
  assert.equal(mid.value, 0);
  assert.equal(middle().length, 0);
  assert.ok(masks.value.every((v) => v === 0));
});

test('Two coverage masks distinguish detailed, simplified and omitted fans on one dense tree', () => {
  const scene = new THREE.Scene();
  const sprays = Array.from({ length: 96 }, () => card());
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(
    sprays.flatMap((spray) => [...spray.attributes.position.array]), 3,
  ));
  registerCards(crown, sprays);
  const material = new THREE.MeshLambertMaterial({ map: sampleMap() });
  const source = new THREE.InstancedMesh(crown, material, 1);
  source.computeBoundingSphere();
  scene.add(source);
  const update = nearLeaves(scene);
  const eye = new THREE.Vector3();
  const { masks } = leafCoverage(material);
  const count = (name) => scene.children.filter((m) => m.visible && m.name === name).length;
  for (const [quality, close, mid] of [[50, 24, 80], [100, 36, 96], [25, 0, 0]]) {
    update(eye, quality);
    assert.equal(count('Unfolded leaves'), close);
    assert.equal(count('Mid canopy'), mid);
    for (let i = 0; i < sprays.length; i += 1) {
      const has = (offset) => !!(masks.value[offset + (i >> 5)] & (1 << (i & 31)));
      assert.equal(has(0), i < close);
      assert.equal(has(4), i < mid);
      assert.equal(crown.attributes.leafFan.getX(i * 9 + 8), i + 1);
    }
  }
});

// Use the actual trees, transforms and fork colours. A stand of copies
// of each variety should only need one additional draw per variety.
test('Walking and aerial crowns share curved lateral sprays, masks and a bounded draw budget', () => {
  const original = globalThis.document;
  const variants = [];
  const batch = {
    add(material, geometry) {
      if (['olive', 'grove', 'cypress'].includes(material.name)) variants.push({ material, geometry });
    },
  };
  globalThis.document = { createElement: () => ({ getContext: () => traceCanvas([]) }) };
  try {
    const plant = createTrees(batch);
    plant(0, 0, 0, 8, 'olive');
    plant(0, 0, 0, 8, 'cypress');
    const random = seeded(6391);
    groves(batch, (a, b) => a + (b - a) * random())(0, 0, 8);
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
  assert.equal(variants.length, 3);
  const scene = new THREE.Scene();
  variants.forEach(({ material, geometry }, j) => {
    const mesh = new THREE.InstancedMesh(geometry, material, 18);
    for (let i = 0; i < mesh.count; i += 1) {
      const transform = new THREE.Matrix4().makeRotationY(i * 2.4)
        .scale(new THREE.Vector3(5.1, 5.6, 4.8))
        .setPosition((j - 1) * 4, 0, -10 - i * 1.1);
      mesh.setMatrixAt(i, transform);
      mesh.setColorAt(i, new THREE.Color(.74, .85, .73));
    }
    mesh.computeBoundingSphere();
    scene.add(mesh);
  });
  const camera = new THREE.PerspectiveCamera(60, 1.7, .1, 500);
  const update = nearLeaves(scene);
  const sprays = () => scene.children.filter((m) => m.visible && m.name === 'Crown sprays');
  const triangles = () => sprays().reduce((sum, m) => sum + m.count * m.geometry.index.count / 3, 0);
  camera.position.set(0, 1.7, 0);
  update(camera.position, 25, camera);
  assert.equal(sprays().length, 0);
  update(camera.position, 50, camera);
  assert.equal(sprays().length, 3);
  assert.ok(triangles() > 75000 && triangles() <= 108000);
  let disposed = 0;
  let bytes = 0;
  const originals = new Set();
  for (const mesh of sprays()) {
    assert.ok(mesh.count > 1);
    const { geometry, material } = mesh;
    const { position, twigOffset, bladeUV, leafFan } = geometry.attributes;
    originals.add(geometry);
    const state = leafCoverage(material);
    assert.ok(state.outer.value > 5.2);
    assert.equal(state.range.value, 0);
    assert.ok(geometry.index.array.every((v) => v < position.count));
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(twigOffset.array.some((v) => v < 0) && twigOffset.array.some((v) => v > 0));
    assert.ok(new Set(leafFan.array).size >= 64);
    assert.ok(bladeUV.normalized && bladeUV.array instanceof Uint16Array);
    assert.notEqual(state.atlas.value, material.map);
    const { data } = state.atlas.value.image;
    const alpha = data.filter((v, i) => i % 4 === 3 && v > 0);
    assert.ok(alpha.length > .01 * data.length && alpha.length < .12 * data.length);
    bytes += data.byteLength + geometry.index.array.byteLength;
    for (const a of Object.values(geometry.attributes)) bytes += a.array.byteLength;
    geometry.addEventListener('dispose', () => { disposed += 1; });
    state.atlas.value.addEventListener('dispose', () => { disposed += 1; });
  }
  assert.ok(bytes < 5000000);
  update(camera.position, 100, camera);
  assert.ok(triangles() > 150000 && triangles() <= 204000);
  assert.ok(sprays().every((mesh) => originals.has(mesh.geometry)));
  camera.position.y = 19;
  camera.lookAt(0, 3, -14);
  update(camera.position, 100, camera);
  assert.equal(sprays().length, 3);
  camera.position.y = 180;
  update(camera.position, 100, camera);
  assert.equal(sprays().length, 0);
  update(camera.position, 0, camera);
  assert.equal(disposed, 6);
  for (const { material } of variants) {
    assert.equal(leafCoverage(material).atlas.value, material.map);
    assert.equal(leafCoverage(material).outer.value, 0);
  }
});
