import * as THREE from 'three';
import { crownGeometry } from './frondPattern.js';

// One draw per crown variant, regardless of how many trees or lateral
// forks are in view. No added mesh or texture is retained at low quality.
export default function crownLayer(scene, slots) {
  const batches = new Map();
  const atlases = new Map();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  return (candidates, quality, rows) => {
    if (quality < 50) {
      for (const batch of batches.values()) {
        scene.remove(batch);
        batch.geometry.dispose();
        batch.dispose();
      }
      for (const [material, state] of atlases) {
        state.atlas.value.dispose();
        state.atlas.value = material.map;
      }
      batches.clear();
      atlases.clear();
      return;
    }
    const budget = quality === 50 ? 108000 : 204000;
    let range = quality === 50 ? 17 : 27;
    let triangles = 0;
    for (const batch of batches.values()) {
      batch.visible = false;
      batch.count = 0;
    }
    const selected = [];
    candidates.sort((a, b) => a.distance - b.distance);
    for (const hit of candidates) {
      const { source, origin, distance } = hit;
      const cost = source.pattern.indices.length * source.cards.length / 3;
      if (distance > range) break;
      if (selected.length >= slots || triangles + cost > budget || (!rows.has(origin) && rows.size >= slots)) {
        // Already at the limit. Keep the silhouette of the next omitted
        // tree outside the radius so swapping two neighbours is invisible.
        range = Math.min(range, Math.max(.9, distance - .10));
        break;
      }
      if (!rows.has(origin)) rows.set(origin, rows.size);
      selected.push(hit);
      triangles += cost;
    }
    for (const { source, tree, origin, i } of selected) {
      const { mesh, state, pattern, cards } = source;
      const { material } = mesh;
      if (!atlases.has(material)) {
        state.atlas.value = pattern.atlas();
        atlases.set(material, state);
      }
      const row = rows.get(origin);
      tree.toArray(state.trees.value, row * 4);
      state.trees.value[row * 4 + 3] = range;
      state.count.value = Math.max(state.count.value, row + 1);
      state.outer.value = range;
      if (!batches.has(cards)) {
        const geometry = crownGeometry(material.map, cards);
        const batch = new THREE.InstancedMesh(geometry, material, slots);
        batch.name = 'Crown sprays';
        batch.count = 0;
        batch.receiveShadow = true;
        batch.matrixAutoUpdate = false;
        batches.set(cards, batch);
        scene.add(batch);
      }
      const batch = batches.get(cards);
      mesh.getMatrixAt(i, matrix);
      if (mesh.instanceColor) mesh.getColorAt(i, color);
      else color.setRGB(1, 1, 1);
      batch.setMatrixAt(batch.count, matrix);
      batch.setColorAt(batch.count, color);
      batch.count += 1;
    }
    for (const batch of batches.values()) {
      if (!batch.count) continue;
      batch.instanceMatrix.needsUpdate = true;
      batch.instanceColor.needsUpdate = true;
      batch.computeBoundingSphere();
      batch.visible = true;
    }
  };
}
