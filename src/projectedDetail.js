import * as THREE from 'three';
import { remap } from './performanceGeometry.js';

// The cap seam and every turn of the lathe profile remain distinct. Radial
// rings share their original samples, including the baked normals and UVs.
function columns(shape, stride) {
  const { radialSegments: segments, heightSegments, radiusTop, radiusBottom, openEnded } = shape.parameters;
  const rows = Uint32Array.from({ length: shape.attributes.position.count }, (_, i) => i);
  let base = 0;
  function ring() {
    for (let j = 0; j < segments; j += 1) {
      rows[base + j] = base + Math.min(segments, Math.round(j / stride) * stride);
    }
    base += segments + 1;
  }
  for (let i = 0; i <= heightSegments; i += 1) ring();
  if (!openEnded) {
    for (const radius of [radiusTop, radiusBottom]) {
      if (!(radius > 0)) continue;
      base += segments;
      ring();
    }
  }
  return remap(shape, rows);
}

function lathe(shape, stride) {
  const { segments, points } = shape.parameters;
  const n = points.length;
  const rows = new Uint32Array(shape.attributes.position.count);
  for (let i = 0; i < rows.length; i += 1) {
    const ring = Math.floor(i / n);
    const keep = Math.min(segments, Math.round(ring / stride) * stride);
    rows[i] = keep * n + i % n;
  }
  return remap(shape, rows);
}

// Collapse short edges only. Unlike spatial welding across the whole mesh,
// disconnected strands, the UV seam and different parts keep their own indices.
function collapse(shape, resolution) {
  const indices = shape.index.array;
  const { position } = shape.attributes;
  const scale = resolution / shape.boundingSphere.radius;
  const rows = new Uint32Array(position.count);
  const cells = new Float64Array(position.count);
  for (let i = 0; i < rows.length; i += 1) {
    rows[i] = i;
    const x = Math.round(position.getX(i) * scale);
    const y = Math.round(position.getY(i) * scale);
    const z = Math.round(position.getZ(i) * scale);
    cells[i] = (x * 4096 + y) * 4096 + z;
  }
  for (let i = 0; i < indices.length; i += 3) {
    let a = indices[i + 2];
    for (let j = i; j < i + 3; j += 1) {
      const b = indices[j];
      if (cells[a] === cells[b]) {
        let u = a;
        let v = b;
        while (rows[u] !== u) u = rows[u];
        while (rows[v] !== v) v = rows[v];
        rows[Math.max(u, v)] = Math.min(u, v);
      }
      a = b;
    }
  }
  for (let i = 0; i < rows.length; i += 1) rows[i] = rows[rows[i]];
  const far = remap(shape, rows);
  if (!far.index.count || far.index.count > shape.index.count * .8) return shape;
  return far;
}

const proxies = new WeakMap();
function smallShape(shape, pixels) {
  const { parameters } = shape;
  const column = shape.userData.roundShaft;
  const segments = column ? parameters.radialSegments : parameters?.segments;
  let stride = 0;
  let resolution = 0;
  if ((column || shape.type === 'LatheGeometry') && segments >= 12) {
    // Bound chord sagitta in screen space, including the last profile column.
    const minSides = Math.max(6, Math.ceil(Math.PI * Math.sqrt(pixels / .32)));
    stride = Math.floor(segments / minSides);
    if (stride < 2) return shape;
  } else {
    if (pixels > 15 || shape.index.count < 720) return shape;
    resolution = 72;
    if (pixels <= 5) resolution = 24;
    if (pixels <= 1.5) resolution = 8;
  }
  if (!proxies.has(shape)) proxies.set(shape, new Map());
  const levels = proxies.get(shape);
  const key = stride || resolution;
  if (!levels.has(key)) {
    const radial = column ? columns : lathe;
    const proxy = stride ? radial(shape, stride) : collapse(shape, resolution);
    if (proxy !== shape) proxy.userData = shape.userData;
    levels.set(key, proxy);
  }
  return levels.get(key);
}

export const simpleBlock = new THREE.BoxGeometry();
simpleBlock.computeBoundingSphere();
simpleBlock.computeBoundingBox();

// Use the largest actual projected instance, not the bounding sphere of an
// entire neighbourhood. Never change a near instance to save its distant peers.
export function projectedShape(shape, object, eye, focus) {
  const { userData, index } = shape;
  if (!index || !object.count || userData.statuary || userData.portrait
    || userData.canopy || userData.tips || userData.nearDistance
    || (!userData.chamfer && !userData.roundShaft && index.count < 720)) return shape;
  if (!shape.boundingSphere) shape.computeBoundingSphere();
  const { radius, center } = shape.boundingSphere;
  if (!(radius > 0)) return shape;
  let projected = 0;
  let bevel = 0;
  const trim = userData.trim;
  const m = object.instanceMatrix.array;
  for (let i = 0; i < object.count * 16; i += 16) {
    const sx = m[i] ** 2 + m[i + 1] ** 2 + m[i + 2] ** 2;
    const sy = m[i + 4] ** 2 + m[i + 5] ** 2 + m[i + 6] ** 2;
    const sz = m[i + 8] ** 2 + m[i + 9] ** 2 + m[i + 10] ** 2;
    const dx = m[i + 12] - eye.x + center.x * m[i] + center.y * m[i + 4] + center.z * m[i + 8];
    const dy = m[i + 13] - eye.y + center.x * m[i + 1] + center.y * m[i + 5] + center.z * m[i + 9];
    const dz = m[i + 14] - eye.z + center.x * m[i + 2] + center.y * m[i + 6] + center.z * m[i + 10];
    const extent = radius * Math.sqrt(Math.max(sx, sy, sz));
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) - extent;
    // Keep the original within walking distance, even for small vessels.
    if (distance <= 23) return shape;
    const span = userData.roundShaft ? Math.sqrt(Math.max(sx, sz)) : extent;
    projected = Math.max(projected, focus * span / distance);
    if (trim) {
      const edge = Math.sqrt(Math.max(trim[0] ** 2 * sx, trim[1] ** 2 * sy, trim[2] ** 2 * sz));
      bevel = Math.max(bevel, focus * edge / distance);
      if (bevel >= .09) return shape;
    } else if (projected > (userData.spalled ? 15 : 9)) return shape;
  }
  if (trim) return simpleBlock;
  if (userData.spalled) return userData.distant || shape;
  return smallShape(shape, projected);
}

export function screenDetail(scene) {
  const records = [];
  for (const object of scene.children) {
    const { geometry, material } = object;
    if (!object.isInstancedMesh || !object.userData.staticBatch || material.transparent
      || material.alphaTest || object.customDepthMaterial || Array.isArray(material)
      || !geometry.index || (!geometry.userData.chamfer && !geometry.userData.roundShaft && geometry.index.count < 720)
      || geometry.userData.canopy || geometry.userData.statuary || geometry.userData.portrait) continue;
    records.push(object);
  }
  // Restore before visibility chooses its normal near/distant layer. A chipped
  // stone's alternate mesh can also be its authored distant layer.
  const changed = [];
  return {
    restore() {
      for (let i = 0; i < changed.length; i += 2) changed[i].geometry = changed[i + 1];
      changed.length = 0;
    },
    update(eye, focus) {
      if (!focus) return;
      for (const object of records) {
        if (!object.visible || object.count === 0) continue;
        const shape = object.geometry;
        const next = projectedShape(shape, object, eye, focus);
        if (next === shape) continue;
        changed.push(object, shape);
        object.geometry = next;
      }
    },
  };
}
