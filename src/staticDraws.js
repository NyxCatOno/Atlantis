import * as THREE from 'three';
import { simpleBlock } from './projectedDetail.js';

const suburbs = new Set(['外城里坊', '外城露臺', '外城柱廊']);
const identity = new THREE.Matrix4();

// Only the opaque camera pass is regrouped. Original batches retain their own
// culling, LOD, collision indices, tint sequence, and shadow/secondary passes.
function compatible(mesh) {
  const { material, geometry } = mesh;
  return mesh.isInstancedMesh && mesh.instanceColor && !mesh.customDepthMaterial
    && !mesh.morphTexture && !mesh.userData.dynamic && !mesh.children.length
    && mesh.onBeforeRender === THREE.Object3D.prototype.onBeforeRender
    && mesh.matrixWorld.equals(identity) && !mesh.matrixAutoUpdate
    && material.isMaterial && !material.transparent && material.depthTest && material.depthWrite
    && material.side === THREE.FrontSide && !material.polygonOffset
    && material.onBeforeRender === THREE.Material.prototype.onBeforeRender
    && !material.alphaTest && !material.alphaHash && !material.displacementMap
    && !material.defines?.SUBMERGED_RECEIVER && material.depthFunc === THREE.LessEqualDepth
    && geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity;
}

function layout(geometry) {
  const names = Object.keys(geometry.attributes).sort();
  let key = geometry.index ? 'indices' : 'arrays';
  for (const name of names) {
    const a = geometry.attributes[name];
    if (!a.isBufferAttribute || a.isInstancedBufferAttribute) return null;
    key += '/' + [name, a.itemSize, a.array.constructor.name, a.normalized, a.gpuType].join(':');
  }
  return key;
}

// Small, differently shaped columns and blocks share an indexed draw. Keep
// their native local-space attributes for the stone and timber shaders.
function mixedGeometry(sources, capacity) {
  const shapes = new Map();
  let vertices = 0;
  let indices = 0;
  for (const { geometry } of sources) {
    if (shapes.has(geometry)) continue;
    shapes.set(geometry, -1);
    vertices += geometry.attributes.position.count;
    indices += geometry.index?.count ?? 0;
  }
  const mesh = new THREE.BatchedMesh(capacity, vertices, indices, sources[0].material);
  mesh.sortObjects = false;
  mesh.perObjectFrustumCulled = false;
  for (const geometry of shapes.keys()) shapes.set(geometry, mesh.addGeometry(geometry));
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const members = sources.map((object) => {
    const shape = shapes.get(object.geometry);
    const start = mesh.instanceCount;
    const count = object.count;
    for (let i = 0; i < count; i += 1) mesh.addInstance(shape);
    return { object, geometry: object.geometry, start, count };
  });
  function update(entry, count) {
    const { object, start } = entry;
    for (let i = Math.min(entry.count, count); i < Math.max(entry.count, count); i += 1) {
      mesh.setVisibleAt(start + i, i < count);
    }
    entry.count = count;
    if (count === 0) return;
    const { instanceMatrix, instanceColor } = object;
    if (entry.buffer === instanceMatrix && entry.version === instanceMatrix.version
      && entry.tint === instanceColor && entry.shade === instanceColor.version && entry.copied >= count) return;
    for (let i = 0; i < count; i += 1) {
      object.getMatrixAt(i, matrix);
      object.getColorAt(i, color);
      mesh.setMatrixAt(start + i, matrix);
      mesh.setColorAt(start + i, color);
    }
    entry.buffer = instanceMatrix;
    entry.version = instanceMatrix.version;
    entry.tint = instanceColor;
    entry.shade = instanceColor.version;
    entry.copied = count;
  }
  return { mesh, members, update };
}

// Large homogeneous street blocks stay instanced. Rebuild the active prefix
// only where the cell selection, Hi-Z range, or relative offset changed.
function sameGeometry(sources, capacity, geometry = sources[0].geometry) {
  const mesh = new THREE.InstancedMesh(geometry, sources[0].material, capacity);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * capacity), 3);
  const members = sources.map((object) => ({ object, geometry }));
  function update(entry, count, start) {
    if (!count) {
      entry.offset = -1;
      return;
    }
    const { instanceMatrix, instanceColor } = entry.object;
    if (entry.offset === start && entry.count === count && entry.buffer === instanceMatrix
      && entry.version === instanceMatrix.version && entry.tint === instanceColor
      && entry.shade === instanceColor.version) return;
    mesh.instanceMatrix.array.set(instanceMatrix.array.subarray(0, count * 16), start * 16);
    mesh.instanceColor.array.set(instanceColor.array.subarray(0, count * 3), start * 3);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    entry.offset = start;
    entry.count = count;
    entry.buffer = instanceMatrix;
    entry.version = instanceMatrix.version;
    entry.tint = instanceColor;
    entry.shade = instanceColor.version;
  }
  return { mesh, members, update };
}

export default function staticDraws(scene, multiDraw) {
  const groups = new Map();
  for (const obj of scene.children) {
    if (!compatible(obj)) continue;
    const { material, geometry, userData } = obj;
    let type;
    if (userData.suburb && suburbs.has(obj.name)) {
      type = 'same/' + geometry.id;
    } else if (multiDraw && userData.staticBatch && material.userData.batchStone === material.id
      && obj.count <= 64 && geometry.attributes.position.count <= 12000) {
      const format = layout(geometry);
      if (format) type = 'mixed/' + format;
    }
    function add(kind) {
      const key = [kind, material.id, obj.receiveShadow, obj.castShadow, obj.layers.mask, obj.renderOrder].join('|');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(obj);
    }
    if (type) add(type);
    if (userData.staticBatch && geometry.userData.trim) add('boxes');
  }
  const lists = [];
  for (const [key, sources] of groups) {
    if (sources.length < 3) continue;
    const capacity = sources.reduce((sum, obj) => sum + obj.count, 0);
    const list = key.startsWith('mixed/') ? mixedGeometry(sources, capacity)
      : sameGeometry(sources, capacity, key.startsWith('boxes|') ? simpleBlock : undefined);
    const { mesh } = list;
    const [original] = sources;
    mesh.name = original.name;
    mesh.castShadow = original.castShadow;
    mesh.receiveShadow = original.receiveShadow;
    mesh.layers.mask = original.layers.mask;
    mesh.renderOrder = original.renderOrder;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    scene.add(mesh);
    lists.push(list);
  }
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const submitted = [];
  const originals = [];
  function show(useMerged) {
    for (const mesh of submitted) mesh.visible = useMerged;
    for (const source of originals) source.visible = !useMerged;
  }
  return (camera, render) => {
    // A close metal inlay needs its original draw order and its original depth shader.
    // Expand the protected distance with zoom. Photo captures stay on the original path.
    const { rasterWidth, rasterHeight } = camera.userData;
    if (rasterWidth >= 3200 || rasterHeight >= 1800) return render();
    const keep = 72 * Math.max(1, camera.projectionMatrix.elements[5] / 2);
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    submitted.length = 0;
    originals.length = 0;
    for (const { mesh, members, update } of lists) {
      let offset = 0;
      for (const entry of members) {
        const { object } = entry;
        if (mesh.isBatchedMesh && !object.boundingSphere) object.computeBoundingSphere();
        const close = mesh.isBatchedMesh && object.boundingSphere.distanceToPoint(camera.position) <= keep;
        const active = !close && object.visible && object.count && object.geometry === entry.geometry
          && object.material === mesh.material && object.layers.mask === mesh.layers.mask
          && object.castShadow === mesh.castShadow && object.receiveShadow === mesh.receiveShadow
          && (!object.frustumCulled || frustum.intersectsObject(object));
        const count = active ? object.count : 0;
        update(entry, count, offset);
        if (active) {
          originals.push(object);
          offset += count;
        }
      }
      if (!offset) continue;
      if (mesh.isInstancedMesh) mesh.count = offset;
      submitted.push(mesh);
    }
    const { withSilhouettes } = scene.userData;
    scene.userData.withSilhouettes = (pass, mirror) => {
      show(false);
      try {
        return withSilhouettes(pass, mirror);
      } finally {
        show(true);
      }
    };
    try {
      show(true);
      return render();
    } finally {
      show(false);
      scene.userData.withSilhouettes = withSilhouettes;
    }
  };
}
