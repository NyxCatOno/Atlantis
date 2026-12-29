import * as THREE from 'three';
import { hasPattern, unfold } from './frondPattern.js';

const grids = new WeakMap();
const ranges = new WeakMap();

export function registerCards(geometry, sprays) {
  for (const card of sprays) card.computeBoundingSphere();
  grids.set(geometry, sprays);
}

export function leafRange(material) {
  if (!ranges.has(material)) ranges.set(material, { value: 0 });
  return ranges.get(material);
}

// A rotated, non-uniformly scaled tree cannot be ranked by the trunk or
// card centre. Measure the nearest point on its actual eight triangles.
function gather(sources, eye, limit) {
  const tri = new THREE.Triangle();
  const temp = new THREE.Vector3();
  const sphere = new THREE.Sphere();
  const matrix = new THREE.Matrix4();
  const candidates = [];
  for (const { mesh, cards } of sources) {
    if ((!mesh.visible && !mesh.userData.suburb) || mesh.boundingSphere.distanceToPoint(eye) > limit) continue;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(matrix);
      if (sphere.distanceToPoint(eye) > limit) continue;
      for (const card of cards) {
        sphere.copy(card.boundingSphere).applyMatrix4(matrix);
        if (sphere.distanceToPoint(eye) > limit) continue;
        let distance = limit;
        const { position } = card.attributes;
        const { array } = card.index;
        for (let j = 0; j < array.length; j += 3) {
          tri.a.fromBufferAttribute(position, array[j]).applyMatrix4(matrix);
          tri.b.fromBufferAttribute(position, array[j + 1]).applyMatrix4(matrix);
          tri.c.fromBufferAttribute(position, array[j + 2]).applyMatrix4(matrix);
          distance = Math.min(distance, tri.closestPointToPoint(eye, temp).distanceTo(eye));
        }
        if (distance < limit) candidates.push({ distance, card, mesh, i });
      }
    }
  }
  return candidates.sort((a, b) => a.distance - b.distance);
}

export function nearLeaves(scene) {
  const sources = scene.children.filter((m) => m.isInstancedMesh && grids.has(m.geometry)
    && hasPattern(m.material.map)).map((mesh) => ({ mesh, cards: grids.get(mesh.geometry) }));
  const cache = new Map();
  const pool = [];
  const previous = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  let lastQuality;
  return (eye, quality) => {
    if (!sources.length || (lastQuality === quality && previous.distanceToSquared(eye) < .0025)) return;
    lastQuality = quality;
    previous.copy(eye);
    for (const layer of pool) layer.visible = false;
    const capacity = quality === 50 ? 8 : 14;
    const reach = quality === 50 ? 1.55 : 2.08;
    const hits = quality >= 50 && eye.y < 85 ? gather(sources, eye, reach + .25) : [];
    // Set both sides of the dissolve from the nearest *omitted* card.
    // Even inside a crowded crown a missing layer never opens a hole.
    const range = Math.max(0, Math.min(reach, (hits[capacity]?.distance ?? Infinity) - .12));
    for (const { mesh } of sources) leafRange(mesh.material).value = hits.length ? range : 0;
    for (let j = 0; j < Math.min(capacity, hits.length); j += 1) {
      const { distance, card, mesh, i } = hits[j];
      if (distance > range + .11 || range <= .01) break;
      const geometry = cache.get(card) ?? unfold(mesh.material.map, card);
      cache.delete(card);
      cache.set(card, geometry);
      if (!pool[j]) {
        const layer = new THREE.InstancedMesh(geometry, mesh.material, 1);
        layer.name = 'Unfolded leaves';
        layer.receiveShadow = true;
        layer.matrixAutoUpdate = false;
        scene.add(layer);
        pool.push(layer);
      }
      const layer = pool[j];
      layer.geometry = geometry;
      layer.material = mesh.material;
      mesh.getMatrixAt(i, matrix);
      layer.setMatrixAt(0, matrix);
      layer.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.getColorAt(i, tint);
      else tint.setRGB(1, 1, 1);
      layer.setColorAt(0, tint);
      layer.instanceColor.needsUpdate = true;
      layer.computeBoundingSphere();
      layer.visible = true;
    }
    while (cache.size > 20) {
      const first = cache.keys().next().value;
      cache.get(first).dispose();
      cache.delete(first);
    }
  };
}
