// Generate the static ray-tracing scene. Painterly detail, tiny utensils,
// hardware and individual leaf cards are omitted from this diffuse pass.
import { closeSync, openSync, writeSync } from 'node:fs';
import * as THREE from 'three';
import createBuilder from '../src/builder.js';
import { buildCity } from '../src/city.js';
import { buildPalace } from '../src/palace.js';
import { buildBridges } from '../src/bridges.js';
import { buildLand } from '../src/land.js';
import royalGardens from '../src/royalGardens.js';
import { palette } from '../src/materials.js';

const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
const context = new Proxy({ createImageData: pixels, getImageData: (x, y, w, h) => pixels(w, h) }, {
  get: (ctx, name) => ctx[name] ?? (() => context),
});
globalThis.document = { createElement: () => ({ getContext: () => context }) };
const materials = new Map();
const scene = new THREE.Scene();
const b = createBuilder(scene, new Proxy({}, {
  get(_, name) {
    if (!materials.has(name)) {
      const color = palette[name]?.[0] ?? 0xc1b197;
      materials.set(name, new THREE.MeshStandardMaterial({ name, color }));
    }
    return materials.get(name);
  },
}));
[buildLand, buildPalace, buildBridges, buildCity, royalGardens].forEach((build) => build(b));
b.flush();
const file = openSync(process.argv[2], 'w');
let faces = 0;
const model = new THREE.Matrix4();
const box = new THREE.BoxGeometry();
const trunk = new THREE.CylinderGeometry(1, 1, 1, 7);
const head = new THREE.DodecahedronGeometry(1);
const point = new THREE.Vector3();
const size = new THREE.Vector3();
const mid = new THREE.Vector3();
const factor = new THREE.Vector3();
const block = new Float32Array(12 * 32768);
let next = 0;
function flush() {
  writeSync(file, block, 0, next * 4);
  next = 0;
}
function triangles(geo, transform, tint) {
  const { position } = geo.attributes;
  const n = geo.index?.count ?? position.count;
  for (let i = 0; i < n; i += 1) {
    point.fromBufferAttribute(position, geo.index ? geo.index.getX(i) : i).applyMatrix4(transform);
    point.toArray(block, next);
    next += 3;
    if (i % 3 === 2) {
      tint.toArray(block, next);
      next += 3;
      faces += 1;
      if (next === block.length) flush();
    }
  }
}
triangles(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), model, new THREE.Color(0x387387));
scene.children.forEach((mesh) => {
  if (!mesh.isMesh) return;
  const { geometry, material } = mesh;
  if (material.transparent || material.name === 'shadow' || !material.color) return;
  const hue = material.color.clone().multiplyScalar(.77);
  const leaves = material.alphaTest > .01;
  const cyl = geometry.type === 'CylinderGeometry';
  const solid = geometry.type === 'BoxGeometry' || geometry.userData.chamfer;
  const wall = cyl && geometry.parameters.openEnded;
  if (!mesh.isInstancedMesh) {
    triangles(geometry, mesh.matrixWorld, hue);
    return;
  }
  if (!solid && !cyl && !leaves && (geometry.index?.count ?? 0) > 6300) return;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  geometry.boundingBox.getSize(size);
  geometry.boundingBox.getCenter(mid);
  for (let i = 0; i < mesh.count; i += 1) {
    mesh.getMatrixAt(i, model);
    factor.setFromMatrixScale(model).multiply(size);
    const m = model.elements;
    const detail = Math.abs(m[12]) < 30 && Math.abs(m[14] + 21) < 68;
    const area = factor.x * factor.y + factor.y * factor.z + factor.x * factor.z;
    if (wall) {
      if (geometry.parameters.height > 5) triangles(geometry, model, hue);
    } else if (solid && area > (detail ? 1.48 : 9)) triangles(box, model, hue);
    else if (cyl && area > (detail ? 4 : 14)) triangles(trunk, model, hue);
    else if (leaves && area > 12) {
      mid.clone().applyMatrix4(model).toArray(m, 12);
      model.scale(size.clone().multiplyScalar(.39));
      triangles(head, model, new THREE.Color(0x707844));
    } else if (!solid && !cyl && !leaves && area > 48 && geometry.attributes.position.count < 300) {
      triangles(geometry, model, hue);
    }
  }
});
flush();
closeSync(file);
console.log(faces, 'diffuse triangles');
