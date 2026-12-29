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
  return (eye, quality) => {
    if (mesh) mesh.visible = false;
    if (quality < 50 || (!source.visible && !source.userData.suburb)
      || source.boundingSphere.distanceToPoint(eye) > 17) return;
    const sphere = source.geometry.boundingSphere;
    candidates.length = 0;
    for (let i = 0; i < source.count; i += 1) {
      source.getMatrixAt(i, matrix);
      centre.copy(sphere.center).applyMatrix4(matrix);
      const distance = centre.distanceTo(eye) - sphere.radius * matrix.getMaxScaleOnAxis();
      if (distance < 16) candidates.push({ distance, i });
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
    candidates.sort((a, b) => a.distance - b.distance);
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
