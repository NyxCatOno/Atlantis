import * as THREE from 'three';

// Alternate indices share the original attributes, including baked shading.
// Remap complete faces so disconnected islands never acquire new edges.
export function remap(geometry, vertices) {
  const source = geometry.index.array;
  const index = new source.constructor(source.length);
  let count = 0;
  for (let i = 0; i < source.length; i += 3) {
    const a = vertices[source[i]];
    const b = vertices[source[i + 1]];
    const c = vertices[source[i + 2]];
    if (a === b || b === c || c === a) continue;
    index[count++] = a;
    index[count++] = b;
    index[count++] = c;
  }
  const proxy = new THREE.BufferGeometry();
  proxy.attributes = { ...geometry.attributes };
  proxy.setIndex(new THREE.BufferAttribute(index.slice(0, count), 1));
  proxy.boundingBox = geometry.boundingBox;
  proxy.boundingSphere = geometry.boundingSphere;
  proxy.parameters = geometry.parameters;
  return proxy;
}

export function distantTerrain(geometry) {
  const { thetaSegments } = geometry.parameters;
  const vertices = new Uint32Array(geometry.attributes.position.count);
  // Retain every radial row and the canal banks, including the gap cut
  // in the original index. Only decimate azimuth away from the channel.
  for (let i = 0; i < vertices.length; i += 1) {
    const column = i % (thetaSegments + 1);
    const snapped = Math.min(thetaSegments, Math.round(column / 4) * 4);
    vertices[i] = Math.abs(column - thetaSegments * .75) <= 4 ? i : i - column + snapped;
  }
  return remap(geometry, vertices);
}

export function distantSculpture(geometry) {
  const { position } = geometry.attributes;
  const vertices = new Uint32Array(position.count);
  const occupied = new Map();
  const scale = 1 / .038;
  for (let i = 0; i < position.count; i += 1) {
    const x = Math.round(position.getX(i) * scale);
    const y = Math.round(position.getY(i) * scale);
    const z = Math.round(position.getZ(i) * scale);
    const key = (x * 65536 + y) * 65536 + z;
    if (!occupied.has(key)) occupied.set(key, i);
    vertices[i] = occupied.get(key);
  }
  return remap(geometry, vertices);
}
