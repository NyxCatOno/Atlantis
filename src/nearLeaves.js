import * as THREE from 'three';
import { hasPattern, patchCost, unfold } from './frondPattern.js';

const grids = new WeakMap();
const ranges = new WeakMap();
const backups = new WeakMap();
const clocks = new WeakMap();

export function leafClock(material) {
  if (!clocks.has(material)) clocks.set(material, { value: 0 });
  return clocks.get(material);
}

export function registerCards(geometry, sprays) {
  for (const card of sprays) card.computeBoundingSphere();
  grids.set(geometry, sprays);
}

export function leafRange(material) {
  if (!ranges.has(material)) ranges.set(material, { value: 0 });
  return ranges.get(material);
}

export function leafBackup(material) {
  if (!backups.has(material)) backups.set(material, { value: false });
  return backups.get(material);
}

// A little overscan covers a step and a turn between culling updates.
// Build the view directly from the pose since culling precedes rendering.
function viewingCone(eye, camera) {
  if (!camera) return { planes: [], radius: 1, offset: new THREE.Vector3() };
  const view = new THREE.Matrix4().makeRotationFromQuaternion(camera.quaternion)
    .setPosition(eye).invert().premultiply(camera.projectionMatrix);
  const { planes } = new THREE.Frustum().setFromProjectionMatrix(view);
  for (const plane of planes) plane.constant += .39;
  // A sphere around the eye wastes most of its volume behind the viewer.
  // Move it along the optical axis until it touches the cone's far rim and
  // (for a narrow view) the eye. Include the turn allowed between updates.
  const projection = camera.projectionMatrix.elements;
  const slope = Math.hypot(1 / projection[0], 1 / projection[5]);
  const cosine = Math.max(0, Math.cos(Math.atan(slope) + .083));
  const shift = Math.min(cosine, .5 / Math.max(cosine, .001));
  const offset = new THREE.Vector3(0, 0, -shift).applyQuaternion(camera.quaternion);
  const radius = Math.sqrt(1 + shift * shift - 2 * shift * cosine);
  return { planes, radius, offset };
}

// A rotated, non-uniformly scaled tree cannot be ranked by the trunk or
// card centre. Measure the nearest visible point on its eight triangles.
function gather(sources, eye, limit, camera) {
  const { planes, offset, radius } = viewingCone(eye, camera);
  const tri = new THREE.Triangle();
  const temp = new THREE.Vector3();
  const sphere = new THREE.Sphere();
  const matrix = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const candidates = [];
  const outside = (plane) => plane.distanceToPoint(tri.a) < 0
    && plane.distanceToPoint(tri.b) < 0 && plane.distanceToPoint(tri.c) < 0;
  for (const { mesh, cards } of sources) {
    if ((!mesh.visible && !mesh.userData.suburb) || mesh.boundingSphere.distanceToPoint(eye) > limit) continue;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(matrix);
      if (sphere.distanceToPoint(eye) > limit) continue;
      inverse.copy(matrix).invert();
      const focus = eye.clone().applyMatrix4(inverse);
      const shift = offset.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inverse));
      temp.setFromMatrixScale(matrix);
      const scale = 1 / Math.max(.001, Math.min(temp.x, temp.y, temp.z));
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
          if (planes.some(outside)) continue;
          distance = Math.min(distance, tri.closestPointToPoint(eye, temp).distanceTo(eye));
        }
        if (distance < limit) candidates.push({ distance, card, mesh, i, focus, scale, shift, radius });
      }
    }
  }
  return candidates.sort((a, b) => a.distance - b.distance);
}

// The center and guard band are in the card's coordinate system. A patch
// covers several camera positions without re-tessellating the same twig.
function selectPatch(hit, range, cache) {
  const { card, scale, mesh } = hit;
  const { map } = mesh.material;
  const focus = hit.focus.clone().addScaledVector(hit.shift, range + .045);
  const required = ((range + .045) * hit.radius + .09) * scale;
  const radius = required + Math.min(.34, .22 * range) * scale;
  for (const entry of cache) {
    if (entry.card === card && entry.map === map
      && entry.radius < 1.32 * radius
      && entry.radius >= required + focus.distanceTo(entry.focus)) return entry;
  }
  const cost = patchCost(map, card, focus, radius);
  return { card, map, focus, radius, cost };
}

// Under heavy overlap, trade the farthest few centimetres for more real
// leaves at the eye. Tiny patches of many fans can fit in the same budget
// as eight full fans. Never remove the whole 3D layer on a close approach.
function allocate(hits, medium, cache) {
  const capacity = medium ? 24 : 36;
  const budget = medium ? 192000 : 336000;
  const minimum = medium ? .56 : .73;
  let range = medium ? 1.55 : 2.08;
  for (;;) {
    range = Math.max(minimum, range);
    const patches = [];
    const available = new Set(cache);
    let triangles = 0;
    let backup = false;
    for (const hit of hits) {
      if (hit.distance > range + .15) break;
      const entry = selectPatch(hit, range, available);
      if (!entry.cost) continue;
      if (patches.length === capacity || triangles + entry.cost > budget) {
        backup = true;
        break;
      }
      patches.push({ hit, entry });
      available.add(entry);
      triangles += entry.cost;
    }
    if (!backup || range <= minimum) return { patches, range, backup };
    range -= .21;
  }
}

export function nearLeaves(scene, wind) {
  const sources = scene.children.filter((m) => m.isInstancedMesh && grids.has(m.geometry)
    && hasPattern(m.material.map)).map((mesh) => ({ mesh, cards: grids.get(mesh.geometry) }));
  if (wind) for (const { mesh } of sources) clocks.set(mesh.material, wind);
  const cache = new Set();
  const pool = [];
  const previous = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  let lastQuality;
  let lastAspect;
  let lastFov;
  let cachedTriangles = 0;
  return (eye, quality, camera) => {
    if (!sources.length) return;
    if (lastQuality === quality && previous.distanceToSquared(eye) < .0081
      && lastAspect === camera?.aspect && lastFov === camera?.fov
      && (!camera || orientation.angleTo(camera.quaternion) < .083)) return;
    lastQuality = quality;
    lastFov = camera?.fov;
    lastAspect = camera?.aspect;
    if (camera) orientation.copy(camera.quaternion);
    previous.copy(eye);
    for (const layer of pool) layer.visible = false;
    const medium = quality === 50;
    const hits = quality >= 50 && eye.y < 85
      ? gather(sources, eye, medium ? 1.7 : 2.23, camera) : [];
    const { patches, range, backup } = allocate(hits, medium, cache);
    for (const { mesh } of sources) {
      leafRange(mesh.material).value = patches.length ? range : 0;
      leafBackup(mesh.material).value = backup;
    }
    patches.forEach(({ hit, entry }, j) => {
      const { mesh, i } = hit;
      if (!entry.geometry) {
        entry.geometry = unfold(entry.map, entry.card, entry.focus, entry.radius);
        cachedTriangles += entry.cost;
      }
      const { geometry } = entry;
      cache.delete(entry);
      cache.add(entry);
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
    });
    // Do not let invisible slots keep evicted CPU buffers alive. Lowering
    // texture detail releases the extra GPU buffers as well as the draw.
    for (let i = patches.length; i < pool.length; i += 1) {
      pool[i].geometry = sources[0].mesh.geometry;
    }
    while (cache.size && (quality < 50 || cache.size > 48 || cachedTriangles > 495000)) {
      const first = cache.values().next().value;
      cachedTriangles -= first.cost;
      first.geometry.dispose();
      cache.delete(first);
    }
  };
}
