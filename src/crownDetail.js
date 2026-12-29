import * as THREE from 'three';
import shoots from './shoots.js';

const crowns = new WeakMap();

// Keep only the attachment vertices until a close view actually needs
// the shoots. Each species/variant builds one reusable set of twig tips.
export function registerTips(geometry, sprays, species) {
  const roots = sprays.map(({ attributes: { position, shelter } }) => ({
    attributes: { position, shelter },
  }));
  crowns.set(geometry, { roots, species });
}

// A city block can contain hundreds of trees. Pack only the nearest
// crowns in a separate instance buffer and share their exact transforms.
export function detailLayer(scene, source) {
  const data = crowns.get(source.geometry);
  if (!data) return null;
  const centre = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const candidates = [];
  let mesh;
  return (eye, quality, simple) => {
    const retained = mesh?.visible ? mesh.count : 0;
    if (mesh) mesh.visible = false;
    if (simple && mesh) {
      scene.remove(mesh);
      mesh.dispose();
      data.layer?.dispose();
      data.layer = undefined;
      mesh = undefined;
    }
    if (quality < 50 || (!source.visible && !source.userData.suburb)
      || source.boundingSphere.distanceToPoint(eye) > 17) return;
    const sphere = source.geometry.boundingSphere;
    candidates.length = 0;
    for (let i = 0; i < source.count; i += 1) {
      source.getMatrixAt(i, matrix);
      centre.copy(sphere.center).applyMatrix4(matrix);
      const distance = centre.distanceTo(eye) - sphere.radius * matrix.getMaxScaleOnAxis();
      if (distance >= 16) continue;
      // A moving camera can hover at a tie for the last detailed crown.
      // Match the planted position, since culling repacks source indices.
      const m = matrix.elements;
      let priority = distance;
      for (let j = 0; j < retained; j += 1) {
        const old = mesh.instanceMatrix.array;
        const offset = j * 16 + 12;
        if (old[offset] === m[12] && old[offset + 1] === m[13] && old[offset + 2] === m[14]) {
          priority -= .82;
          break;
        }
      }
      candidates.push({ priority, i });
    }
    if (!candidates.length) return;
    if (!mesh) {
      data.layer ??= shoots(data.roots, data.species, true);
      mesh = new THREE.InstancedMesh(data.layer, source.material, 8);
      mesh.name = 'Leaf tips';
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
    candidates.sort((a, b) => a.priority - b.priority);
    mesh.count = Math.min(candidates.length, quality === 50 ? 4 : 8);
    for (let j = 0; j < mesh.count; j += 1) {
      const { i } = candidates[j];
      source.getMatrixAt(i, matrix);
      mesh.setMatrixAt(j, matrix);
      if (source.instanceColor) {
        source.getColorAt(i, color);
        mesh.setColorAt(j, color);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.visible = true;
  };
}
