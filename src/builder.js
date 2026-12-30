import * as THREE from 'three';
import { stoneLibrary } from './spalling.js';
import blockLibrary from './chamfer.js';
import createTrees from './trees.js';
import seeded from './seeded.js';

export { seeded };

export default function createBuilder(scene, mats) {
  const parent = new THREE.Matrix4();
  const stack = [];
  let depth = 0;
  const model = new THREE.Matrix4();
  const tint = new THREE.Color();
  const rotation = new THREE.Euler(0, 0, 0, 'YXZ');
  const scale = new THREE.Vector3();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const block = stoneLibrary(blockLibrary());
  const globe = new THREE.SphereGeometry(1, 12, 8);
  const cylinders = new Map();
  const buffers = new Map();
  const batches = [];
  const random = seeded(1727);

  function matrix(x, y, z, ry, rx, rz, sx, sy, sz) {
    model.makeRotationFromEuler(rotation.set(rx, ry, rz, 'YXZ'));
    model.scale(scale.set(sx, sy, sz));
    model.setPosition(x, y, z);
    model.premultiply(parent);
  }

  function add(name, geometry, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const mat = typeof name === 'string' ? mats[name] : name;
    if (!mat) throw new Error(`No material: ${name}`);
    matrix(x, y, z, ry, rx, rz, sx, sy, sz);
    const key = geometry.id * 100000 + mat.id;
    let entry = buffers.get(key);
    if (!entry) {
      entry = { geometry, mat, data: [] };
      buffers.set(key, entry);
    }
    const e = model.elements;
    entry.data.push(
      e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7],
      e[8], e[9], e[10], e[11], e[12], e[13], e[14], e[15],
    );
  }

  function group(x, y, z, ry, draw) {
    const saved = stack[depth] || (stack[depth] = new THREE.Matrix4());
    depth += 1;
    saved.copy(parent);
    matrix(x, y, z, ry, 0, 0, 1, 1, 1);
    parent.copy(model);
    try {
      draw();
    } finally {
      parent.copy(saved);
      depth -= 1;
    }
  }

  function cyl(mat, x, y, z, top, base, height, segments = 12, ry = 0, rx = 0, rz = 0) {
    const radius = Math.max(top, base, 1e-6);
    const id = `${segments}.${(top / radius).toFixed(3)}.${(base / radius).toFixed(3)}`;
    if (!cylinders.has(id)) {
      const shape = new THREE.CylinderGeometry(top / radius, base / radius, 1, segments);
      shape.userData.roundShaft = segments >= 12;
      cylinders.set(id, shape);
    }
    add(mat, cylinders.get(id), x, y, z, ry, rx, rz, radius, height, radius);
  }

  // Instances share one draw per geometry and material. Large batches get regional bounds.
  function flush() {
    buffers.forEach(({ geometry, mat, data }) => {
      const cells = new Map();
      const cell = data.length > 160000 ? 430 : 880;
      for (let i = 0; i < data.length; i += 16) {
        const key = data.length < 26000 ? 0
          : Math.round(data[i + 12] / cell) * 100 + Math.round(data[i + 14] / cell);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(i);
      }
      cells.forEach((indices) => {
        const mesh = new THREE.InstancedMesh(geometry, mat, indices.length);
        mesh.name = mat.name || 'architecture';
        // 先按原格子分配色調與建置碰撞索引，等 visibility 選完街廓才合併送繪。
        mesh.userData.staticBatch = true;
        for (let i = 0; i < indices.length; i += 1) {
          mesh.setMatrixAt(i, model.fromArray(data, indices[i]));
          const tone = .84 + random() * .22;
          tint.setRGB(tone, tone * (.97 + random() * .055), tone * (.95 + random() * .08));
          mesh.setColorAt(i, tint);
        }
        mesh.castShadow = !mat.transparent && mat !== mats.shadow && mat !== mats.pool;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.computeBoundingSphere();
        batches.push(mesh);
        scene.add(mesh);
      });
    });
    buffers.clear();
  }
  const b = {
    add, group, cyl, scene, mats, flush, batches,
    palacePanes: [],
    pane(x, y, z, w, h) {
      const plane = new THREE.Matrix4().makeScale(w, h, 1).setPosition(x, y, z);
      b.palacePanes.push(plane.premultiply(parent));
    },
    box(mat, x, y, z, w, h, d, ry, rx, rz) {
      add(mat, box, x, y, z, ry, rx, rz, w, h, d);
    },
    detailBox(mat, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0, bevel = .025) {
      add(mat, block(mat, w, h, d, bevel), x, y, z, ry, rx, rz, w, h, d);
    },
    sphere(mat, x, y, z, rx, ry, rz) {
      add(mat, globe, x, y, z, 0, 0, 0, rx, ry, rz);
    },
  };
  b.tree = createTrees(b);
  return b;
}
