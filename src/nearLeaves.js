import * as THREE from 'three';
import crownLayer from './crownLayer.js';
import { crownPattern, hasPattern, midCost, patchCost, unfold, unfoldMid } from './frondPattern.js';

const grids = new WeakMap();
const ranges = new WeakMap();
const backups = new WeakMap();
const clocks = new WeakMap();
const coverage = new WeakMap();
export const treeSlots = 32;

// Each tree owns two sets of 128 bits, one per depth layer. A particular
// fan only loses its painted silhouette if it has a real replacement.
// Match planted origins, since the visibility pass repacks instance IDs.
export function leafCoverage(material) {
  if (!coverage.has(material)) {
    coverage.set(material, {
      trees: { value: new Float32Array(treeSlots * 4) },
      count: { value: 0 },
      masks: { value: new Uint32Array(treeSlots * 8) },
      range: { value: 0 },
      outer: { value: 0 },
      atlas: { value: material.map },
    });
  }
  return coverage.get(material);
}

export function midRange(material) {
  return leafCoverage(material).range;
}

export function leafClock(material) {
  if (!clocks.has(material)) clocks.set(material, { value: 0 });
  return clocks.get(material);
}

export function registerCards(geometry, sprays) {
  const fans = new Uint8Array(geometry.attributes.position.count);
  let start = 0;
  sprays.forEach((card, index) => {
    card.computeBoundingSphere();
    const end = start + card.attributes.position.count;
    fans.fill(index + 1, start, end);
    start = end;
  });
  geometry.setAttribute('leafFan', new THREE.BufferAttribute(fans, 1));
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
  for (const plane of planes) plane.constant += .57;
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
function gather(sources, eye, limit, camera, outer, crowns, rows) {
  const { planes, offset, radius } = viewingCone(eye, camera);
  const tri = new THREE.Triangle();
  const temp = new THREE.Vector3();
  const sphere = new THREE.Sphere();
  const matrix = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const candidates = [];
  const outside = (plane) => plane.distanceToPoint(tri.a) < 0
    && plane.distanceToPoint(tri.b) < 0 && plane.distanceToPoint(tri.c) < 0;
  for (const source of sources) {
    const { mesh, cards, pattern } = source;
    const reach = pattern ? outer : limit;
    if ((!mesh.visible && !mesh.userData.suburb) || mesh.boundingSphere.distanceToPoint(eye) > reach) continue;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(matrix);
      const distanceToTree = sphere.distanceToPoint(eye);
      if (distanceToTree > reach) continue;
      const tree = new THREE.Vector3().setFromMatrixPosition(matrix);
      const origin = tree.toArray().join();
      if (pattern && grids.has(mesh.geometry)) {
        // Use the actual branch bounds. A tall trunk may reach the camera
        // even though every leaf lies too high or outside the field of view.
        let distance = reach;
        for (const card of cards) {
          sphere.copy(card.boundingSphere).applyMatrix4(matrix);
          const d = sphere.distanceToPoint(eye);
          if (d >= distance) continue;
          const guard = sphere.radius + .087 * Math.max(0, d);
          // Fade priority over the screen edge. A hard frustum cut would
          // abruptly change the radius of every other tree on a pan.
          let offscreen = 0;
          for (const plane of planes) {
            offscreen = Math.max(offscreen, -guard - plane.distanceToPoint(sphere.center));
          }
          distance = Math.min(distance, d + 2.6 * offscreen);
        }
        if (distance < reach) crowns.push({ source, tree, origin, i, distance });
      }
      if (distanceToTree > limit) continue;
      inverse.copy(matrix).invert();
      const focus = eye.clone().applyMatrix4(inverse);
      const shift = offset.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(inverse));
      temp.setFromMatrixScale(matrix);
      const scale = 1 / Math.max(.001, Math.min(temp.x, temp.y, temp.z));
      for (const [index, card] of cards.entries()) {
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
        if (distance < limit) candidates.push({ distance, card, mesh, i, focus, scale, shift, radius, tree, origin, index });
      }
    }
  }
  return candidates.sort((a, b) => a.distance - b.distance).filter((hit) => {
    if (!rows.has(hit.origin)) rows.set(hit.origin, rows.size);
    hit.row = rows.get(hit.origin);
    return hit.row < treeSlots && hit.index < 128;
  });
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
  function fit(range) {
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
    return { patches, range, backup };
  }
  // A 21 cm step in the limit can exchange an entire branch at once.
  // Five bisections keep changes below a blade length with fixed CPU work.
  let high = fit(medium ? 1.55 : 2.08);
  if (!high.backup) return high;
  let low = fit(minimum);
  if (low.backup) return low;
  for (let i = 0; i < 5; i += 1) {
    const next = fit((low.range + high.range) * .5);
    if (next.backup) high = next;
    else low = next;
  }
  return low;
}

// The second shell is light enough to reuse complete branching fans.
// At saturation let its outer edge follow the first omitted fan, keeping
// the high-resolution shell intact even if the next tree is very dense.
function middle(hits, medium, shared) {
  const far = medium ? 3.6 : 5.2;
  const capacity = medium ? 80 : 128;
  const budget = medium ? 56000 : 96000;
  const patches = [];
  let triangles = 0;
  for (const hit of hits) {
    const { card, mesh } = hit;
    const { map } = mesh.material;
    let entry = shared.get(card);
    if (!entry || entry.map !== map) {
      entry = { card, map, mid: true, cost: midCost(map, card) };
      shared.set(card, entry);
    }
    if (!entry.cost) continue;
    if (patches.length >= capacity || triangles + entry.cost > budget) {
      return { patches, range: Math.min(far, Math.max(.94, hit.distance - .10)) };
    }
    patches.push({ hit, entry });
    triangles += entry.cost;
  }
  return { patches, range: patches.length ? far : 0 };
}

function mark(patches, mid) {
  for (const { hit: { mesh, tree, row, index } } of patches) {
    const { trees, masks, count } = leafCoverage(mesh.material);
    count.value = Math.max(count.value, row + 1);
    tree.toArray(trees.value, row * 4);
    trees.value[row * 4 + 3] = -1;
    masks.value[row * 8 + (mid ? 4 : 0) + (index >> 5)] |= 1 << (index & 31);
  }
}

export function nearLeaves(scene, wind) {
  const sources = scene.children.filter((m) => m.isInstancedMesh && grids.has(m.geometry)
    && hasPattern(m.material.map)).map((mesh) => ({
    mesh, cards: grids.get(mesh.geometry), pattern: crownPattern(mesh.material.map),
    state: leafCoverage(mesh.material),
  }));
  const outerLayer = crownLayer(scene, treeSlots);
  if (wind) for (const { mesh } of sources) clocks.set(mesh.material, wind);
  const materials = new Set(sources.map(({ mesh }) => mesh.material));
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
    if (quality < 50 && lastQuality < 50) return;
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
    const rows = new Map();
    const crowns = [];
    const hits = quality >= 50 && eye.y < 115
      ? gather(sources, eye, medium ? 3.75 : 5.35, camera, medium ? 17 : 27, crowns, rows) : [];
    // Gather already sorts the visible twigs in metres. Keep this result
    // with the cached patches, including frames with no camera movement.
    scene.userData.nearestSpray = hits[0]?.distance ?? Infinity;
    const nearCache = [];
    const midCache = new Map();
    for (const entry of cache) {
      if (entry.mid) midCache.set(entry.card, entry);
      else nearCache.push(entry);
    }
    const { patches, range, backup } = allocate(hits, medium, nearCache);
    const mid = middle(hits, medium, midCache);
    for (const material of materials) {
      leafRange(material).value = patches.length ? range : 0;
      leafBackup(material).value = backup;
      const state = leafCoverage(material);
      state.count.value = 0;
      state.trees.value.fill(0);
      state.masks.value.fill(0);
      state.range.value = mid.range;
      state.outer.value = 0;
    }
    mark(patches, false);
    mark(mid.patches, true);
    outerLayer(crowns, quality, rows);
    const active = patches.concat(mid.patches);
    active.forEach(({ hit, entry }, j) => {
      const { mesh, i } = hit;
      if (!entry.geometry) {
        if (entry.mid) {
          entry.geometry = unfoldMid(entry.map, entry.card);
          const fans = new Uint8Array(entry.geometry.attributes.position.count).fill(hit.index + 1);
          entry.geometry.setAttribute('leafFan', new THREE.BufferAttribute(fans, 1));
        } else entry.geometry = unfold(entry.map, entry.card, entry.focus, entry.radius);
        cachedTriangles += entry.cost;
      }
      const { geometry } = entry;
      cache.delete(entry);
      cache.add(entry);
      if (!pool[j]) {
        const layer = new THREE.InstancedMesh(geometry, mesh.material, 1);
        layer.receiveShadow = true;
        layer.matrixAutoUpdate = false;
        scene.add(layer);
        pool.push(layer);
      }
      const layer = pool[j];
      layer.name = entry.mid ? 'Mid canopy' : 'Unfolded leaves';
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
    if (quality < 50) {
      for (const layer of pool) {
        scene.remove(layer);
        layer.dispose();
      }
      pool.length = 0;
    }
    for (let i = active.length; i < pool.length; i += 1) {
      pool[i].geometry = sources[0].mesh.geometry;
    }
    while (cache.size && (quality < 50 || cache.size > 196 || cachedTriangles > 595000)) {
      const first = cache.values().next().value;
      cachedTriangles -= first.cost;
      first.geometry.dispose();
      cache.delete(first);
    }
  };
}
