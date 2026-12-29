import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { frondPattern, hasPattern, unfold } from '../src/frondPattern.js';
import { leafRange, nearLeaves, registerCards } from '../src/nearLeaves.js';
import createTrees from '../src/trees.js';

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

function orchard(matrices) {
  const fan = card();
  const material = new THREE.MeshLambertMaterial({ map: sampleMap() });
  const source = new THREE.InstancedMesh(fan, material, matrices.length);
  matrices.forEach((matrix, i) => source.setMatrixAt(i, matrix));
  source.computeBoundingSphere();
  registerCards(fan, [fan]);
  const scene = new THREE.Scene();
  scene.add(source);
  const update = nearLeaves(scene);
  const visible = () => scene.children.filter((m) => m !== source && m.visible);
  return { source, scene, visible, update, range: leafRange(material) };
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
  assert.equal(scene.children.length, 2);
  assert.equal(source.count, 2);
});

test('Quality changes take effect at a fixed eye and the first omitted card stays opaque', () => {
  const placements = Array.from({ length: 16 }, (_, i) => new THREE.Matrix4()
    .makeTranslation(0, 0, (16 - i) / 10));
  const { update, visible, range } = orchard(placements);
  const eye = new THREE.Vector3();
  for (const [quality, count] of [[25, 0], [50, 8], [100, 14], [0, 0], [50, 8]]) {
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

test('An overfull cluster at the eye keeps its cards until all of them fit', () => {
  const { update, range, visible } = orchard(Array.from({ length: 9 }, () => new THREE.Matrix4()));
  const eye = new THREE.Vector3();
  update(eye, 50);
  assert.equal(range.value, 0);
  assert.equal(visible().length, 0);
  update(eye, 100);
  assert.ok(range.value > 0);
  assert.equal(visible().length, 9);
  update(eye, 50);
  assert.equal(range.value, 0);
  assert.equal(visible().length, 0);
});
