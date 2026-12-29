// node scripts/templeOcclusion.mjs /tmp/hall.f32
// python3 scripts/templeOcclusion.py /tmp/hall.f32
// 只輸出殿內會擋住燈光的實體。沿用即時場景的雕像、龕位和柱廊變換。
import { closeSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import createBuilder from '../src/builder.js';
import { buildPalace } from '../src/palace.js';
import { poseidon } from '../src/poseidon.js';
import { procession, riders } from '../src/nereids.js';
import templeCeiling from '../src/templeCeiling.js';
import { votiveLamps } from '../src/votiveLights.js';

const path = process.argv[2];
if (!path) throw new Error('請提供暫存三角形檔名。');
const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
const context = new Proxy({ createImageData: pixels, getImageData: (x, y, w, h) => pixels(w, h) }, {
  get: (ctx, name) => ctx[name] ?? (() => context),
});
globalThis.document = { createElement: () => ({ getContext: () => context }) };

const loader = new GLTFLoader();
async function load(file) {
  const data = readFileSync(new URL('../public/sculpture/' + file, import.meta.url));
  const model = await loader.parseAsync(Uint8Array.from(data).buffer, '');
  return model.scene;
}

const scene = new THREE.Scene();
const materials = new Map();
const b = createBuilder(scene, new Proxy({}, {
  get(_, name) {
    if (!materials.has(name)) materials.set(name, new THREE.MeshStandardMaterial({ name }));
    return materials.get(name);
  },
}));
buildPalace(b);
poseidon(b, (await load('driver.glb')).getObjectByProperty('isMesh', true).geometry);
templeCeiling(b);
procession(b, riders(await load('sea.glb')));
b.flush();

const hall = new THREE.Box3(new THREE.Vector3(-15, 51.1, -56), new THREE.Vector3(15, 68.5, 14));
const box = new THREE.Box3();
const matrix = new THREE.Matrix4();
const point = new THREE.Vector3();
const block = new Float32Array(3 * 65536);
const file = openSync(path, 'w');
let next = 0;
let faces = 0;
function flush() {
  writeSync(file, block, 0, next * 4);
  next = 0;
}
for (const mesh of b.batches) {
  const { geometry, material } = mesh;
  if (material.transparent || material.name === 'shadow') continue;
  geometry.computeBoundingBox();
  const { position } = geometry.attributes;
  const n = geometry.index?.count ?? position.count;
  for (let i = 0; i < mesh.count; i += 1) {
    mesh.getMatrixAt(i, matrix);
    box.copy(geometry.boundingBox).applyMatrix4(matrix);
    if (!box.intersectsBox(hall)) continue;
    if (box.getSize(point).lengthSq() < .04) continue;
    for (let j = 0; j < n; j += 1) {
      const id = geometry.index ? geometry.index.getX(j) : j;
      point.fromBufferAttribute(position, id).applyMatrix4(matrix).toArray(block, next);
      next += 3;
      if (next === block.length) flush();
    }
    faces += n / 3;
  }
}
flush();
closeSync(file);
const lamps = votiveLamps().filter((p) => p.row === 'hall').map((p) => [p.x, p.y + .39 * p.size, p.z]);
writeFileSync(path + '.json', JSON.stringify(lamps));
console.log(faces + ' triangles');
