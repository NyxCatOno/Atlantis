import * as THREE from 'three';
import { detailLayer } from './crownDetail.js';
import { screenDetail } from './projectedDetail.js';
import { nearLeaves } from './nearLeaves.js';
import { distantSculpture, distantTerrain } from './performanceGeometry.js';

const templeBox = {
  minX: -17, maxX: 17, minY: 49, maxY: 71, minZ: -59, maxZ: 17,
};
// 南大門開口連同地板鏡面垂直映射範圍，只要整個範圍在視錐外就完全看不到殿外世界。
const templePortal = new THREE.Box3(
  new THREE.Vector3(-5.8, 36.5, 11.5),
  new THREE.Vector3(5.8, 65.5, 15.0),
);

function hitsTemple(a) {
  return a.maxX >= templeBox.minX && a.minX <= templeBox.maxX
    && a.maxY >= templeBox.minY && a.minY <= templeBox.maxY
    && a.maxZ >= templeBox.minZ && a.minZ <= templeBox.maxZ;
}

// Both doorways in palace.js are 34.5 m from the centre of the cella.
// Test only batches wholly inside it, keeping a margin around the jambs.
function throughDoor(eye, batch) {
  if (eye.y < 51.1 || eye.y > 68.4) return true;
  const front = eye.z > 13.5;
  if (!front && eye.z >= -55.5) return Math.abs(eye.x) < 15.2;
  const gap = front ? eye.z - 13.5 : -55.5 - eye.z;
  const near = front ? 13.5 - batch.maxZ : batch.minZ + 55.5;
  const far = front ? 13.5 - batch.minZ : batch.maxZ + 55.5;
  // Reject only when every corner is outside the same edge of the aperture.
  const half = 4.6;
  return (batch.minX - half) * gap + (eye.x - half) * (eye.x > half ? near : far) <= 0
    && (batch.maxX + half) * gap + (eye.x + half) * (eye.x < -half ? near : far) >= 0;
}

// 只重排顯示用的實例。步行索引已在 controls 啟動時由完整矩陣建立。
// 以街廓切換可見範圍，原始矩陣及顏色分開保存，回到原位能恢復每一棟建築。
function layers(object) {
  const { geometry, boundingSphere, count } = object;
  const { distant, detailDistance } = geometry.userData;
  const spread = boundingSphere.radius;
  if (!object.isInstancedMesh || object.userData.suburb) return null;
  if (!distant && !detailDistance && count < 14 && spread > 600) return null;
  const original = object.instanceMatrix.array;
  const packed = {
    object, geometry, distant, detailDistance, count,
  };
  // 在俯瞰高度剔除尺寸只有一兩個像素的鉚釘、窗框及器皿。
  // 使用實例最長軸作保守估算，長欄杆與薄屋頂仍保留。
  let maxSize = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const radius = geometry.boundingSphere.radius;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const bcx = (bb.min.x + bb.max.x) * .5;
  const bcy = (bb.min.y + bb.max.y) * .5;
  const bcz = (bb.min.z + bb.max.z) * .5;
  const bhx = (bb.max.x - bb.min.x) * .5;
  const bhy = (bb.max.y - bb.min.y) * .5;
  const bhz = (bb.max.z - bb.min.z) * .5;
  for (let i = 0; i < count; i += 1) {
    const base = 16 * i;
    const m0 = original[base];
    const m1 = original[base + 1];
    const m2 = original[base + 2];
    const m4 = original[base + 4];
    const m5 = original[base + 5];
    const m6 = original[base + 6];
    const m8 = original[base + 8];
    const m9 = original[base + 9];
    const m10 = original[base + 10];
    maxSize = Math.max(maxSize, Math.hypot(m0, m1, m2), Math.hypot(m4, m5, m6), Math.hypot(m8, m9, m10));
    const cx = m0 * bcx + m4 * bcy + m8 * bcz + original[base + 12];
    const cy = m1 * bcx + m5 * bcy + m9 * bcz + original[base + 13];
    const cz = m2 * bcx + m6 * bcy + m10 * bcz + original[base + 14];
    const ex = Math.abs(m0) * bhx + Math.abs(m4) * bhy + Math.abs(m8) * bhz;
    const ey = Math.abs(m1) * bhx + Math.abs(m5) * bhy + Math.abs(m9) * bhz;
    const ez = Math.abs(m2) * bhx + Math.abs(m6) * bhy + Math.abs(m10) * bhz;
    if (cx - ex < minX) minX = cx - ex;
    if (cx + ex > maxX) maxX = cx + ex;
    if (cy - ey < minY) minY = cy - ey;
    if (cy + ey > maxY) maxY = cy + ey;
    if (cz - ez < minZ) minZ = cz - ez;
    if (cz + ez > maxZ) maxZ = cz + ez;
  }
  packed.radius = radius * maxSize;
  packed.bcx = bcx;
  packed.bcy = bcy;
  packed.bcz = bcz;
  packed.bhx = bhx;
  packed.bhy = bhy;
  packed.bhz = bhz;
  packed.minX = minX;
  packed.maxX = maxX;
  packed.minY = minY;
  packed.maxY = maxY;
  packed.minZ = minZ;
  packed.maxZ = maxZ;
  packed.inTemple = hitsTemple(packed);
  packed.statuary = geometry.userData.statuary || geometry.userData.portrait;
  packed.tree = Boolean(geometry.userData.canopy || geometry.userData.tips);
  const shape = distant || geometry;
  const triangles = (shape.index?.count ?? shape.attributes.position.count) / 3;
  packed.scale = triangles > 1000 ? 18 : triangles > 100 ? 36 : 84;
  if (packed.statuary && !distant && count === 1 && triangles > 100000 && geometry.index) {
    packed.simplified = distantSculpture(geometry);
  }
  // 同一批可能遍佈整座城。以單件的最大尺寸辨識小配件，殿內密集的層疊雕飾保留預通。
  if (object.userData.staticBatch) object.userData.smallDetail = !packed.inTemple && packed.radius < 1.6;
  if (!geometry.userData.nearDistance && (count < 3 || spread < 64)) return packed;
  const cells = new Map();
  const side = geometry.userData.nearDistance ? 4 : distant ? 48 : detailDistance < 160 ? 41 : 122;
  for (let i = 0; i < count; i += 1) {
    const k = i * 16;
    const m0 = original[k];
    const m1 = original[k + 1];
    const m2 = original[k + 2];
    const m4 = original[k + 4];
    const m5 = original[k + 5];
    const m6 = original[k + 6];
    const m8 = original[k + 8];
    const m9 = original[k + 9];
    const m10 = original[k + 10];
    const px = original[k + 12];
    const pz = original[k + 14];
    const x = Math.round(px / side) * side;
    const z = Math.round(pz / side) * side;
    const id = x * 100000 + z;
    if (!cells.has(id)) {
      cells.set(id, {
        x, z, r: side * .72, minX: Infinity, maxX: -Infinity,
        minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity,
        indices: [], show: true,
      });
    }
    const cell = cells.get(id);
    cell.indices.push(i);
    // 特別長的牆面或屋樑要依外緣判斷。
    cell.r = Math.max(cell.r, side * .72 + Math.abs(m0) + Math.abs(m8));
    const cx = m0 * bcx + m4 * bcy + m8 * bcz + px;
    const cy = m1 * bcx + m5 * bcy + m9 * bcz + original[k + 13];
    const cz = m2 * bcx + m6 * bcy + m10 * bcz + pz;
    const ex = Math.abs(m0) * bhx + Math.abs(m4) * bhy + Math.abs(m8) * bhz;
    const ey = Math.abs(m1) * bhx + Math.abs(m5) * bhy + Math.abs(m9) * bhz;
    const ez = Math.abs(m2) * bhx + Math.abs(m6) * bhy + Math.abs(m10) * bhz;
    if (cx - ex < cell.minX) cell.minX = cx - ex;
    if (cx + ex > cell.maxX) cell.maxX = cx + ex;
    if (cy - ey < cell.minY) cell.minY = cy - ey;
    if (cy + ey > cell.maxY) cell.maxY = cy + ey;
    if (cz - ez < cell.minZ) cell.minZ = cz - ez;
    if (cz + ez > cell.maxZ) cell.maxZ = cz + ez;
  }
  if (cells.size > 1) {
    packed.cells = Array.from(cells.values());
    for (const cell of packed.cells) cell.inTemple = hitsTemple(cell);
    packed.original = original.slice();
    packed.tint = object.instanceColor?.array.slice() ?? null;
  }
  return packed;
}

// 只合併已切成街廓、幾何固定的建築或遠景層。近景切換、透明排序與單獨的細節距離維持原批次。
function regionalDraws(scene, batches) {
  const groups = new Map();
  for (const source of batches) {
    const batch = source.background || source;
    const { object, cells, detailDistance } = batch;
    const { geometry, material } = object;
    if (!cells || !object.userData.staticBatch || detailDistance || geometry.userData.distant
      || material.transparent || material.alphaTest || !object.instanceColor) continue;
    const key = [geometry.id, material.id, object.castShadow, object.receiveShadow].join('/');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(batch);
  }
  const draws = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const { object } = members[0];
    const capacity = members.reduce((n, batch) => n + batch.count, 0);
    const mesh = new THREE.InstancedMesh(object.geometry, object.material, capacity);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * capacity), 3);
    mesh.name = object.name;
    mesh.userData.staticBatch = true;
    mesh.userData.smallDetail = members.every((member) => member.object.userData.smallDetail);
    mesh.castShadow = object.castShadow;
    mesh.receiveShadow = object.receiveShadow;
    mesh.matrixAutoUpdate = false;
    mesh.boundingSphere = new THREE.Sphere();
    const draw = { mesh, start: Infinity };
    for (const batch of members) {
      batch.draw = draw;
      // 保留原物件供燈影、樹冠與草地查詢。顯示用的陣列改為共用緩衝區的切片。
      batch.object.instanceMatrix.array = batch.original;
      batch.object.instanceColor.array = batch.tint;
      scene.remove(batch.object);
    }
    scene.add(mesh);
    draws.push(draw);
  }
  return draws;
}

function upload(mesh, start) {
  const { count, instanceMatrix, instanceColor } = mesh;
  if (start >= count) return;
  // 前一幀若整批仍在視錐外，Three 尚未上傳改動，保留最早的變動起點。
  const first = Math.min(start, (instanceMatrix.updateRanges[0]?.start ?? Infinity) / 16);
  instanceMatrix.clearUpdateRanges();
  instanceMatrix.addUpdateRange(first * 16, (count - first) * 16);
  instanceMatrix.needsUpdate = true;
  if (instanceColor) {
    instanceColor.clearUpdateRanges();
    instanceColor.addUpdateRange(first * 3, (count - first) * 3);
    instanceColor.needsUpdate = true;
  }
}

function select(batch, x, z, limit, skip = 0, cull = null) {
  const { cells, object, draw } = batch;
  const fast = cull?.fast;
  if (!cells) {
    // Small groups of market wares have no street grid. Save their untouched
    // buffers only if they actually need filtering, then restore them in place.
    if (batch.count < 2 || !object.userData.staticBatch || (!fast && !batch.filtered)) return;
    if (!batch.original) {
      batch.original = object.instanceMatrix.array.slice();
      batch.tint = object.instanceColor?.array.slice();
    }
    pack(batch, false, fast);
    upload(object, 0);
    return;
  }
  const sealed = Boolean(cull?.sealed);
  let changed = batch.wasSealed !== sealed || Boolean(fast || batch.filtered);
  batch.wasSealed = sealed;
  for (let c = 0; c < cells.length; c += 1) {
    const cell = cells[c];
    let show = true;
    if (sealed) {
      show = cell.inTemple;
    }
    if (show) {
      const dx = cell.x - x;
      const dz = cell.z - z;
      const d = dx * dx + dz * dz;
      const outer = limit + cell.r;
      show = d < outer * outer && (!skip || d >= (skip + cell.r) ** 2);
      if (show && cull?.wedge) {
        const g = cell.r + 24;
        const fwd = dx * cull.fx + dz * cull.fz;
        const lat = Math.abs(-dx * cull.fz + dz * cull.fx);
        const inWedge = fwd >= -g && (fwd * cull.sinH - lat * cull.cosH) >= -g;
        if (!inWedge) {
          // 保留鄰近相機以及位於日光上游、可能向視野內投影的街廓。
          const close = d < (34 + cell.r) ** 2;
          const castsSun = !close && d < (cull.sunReach + cell.r) ** 2
            && (!cull.hasSun || dx * cull.sunX + dz * cull.sunZ > -(cell.r + 24));
          show = close || castsSun;
        }
      }
    }
    if (cell.show !== show) {
      cell.show = show;
      changed = true;
    }
  }
  if (!changed && !object.count) return;
  if (draw) {
    const { mesh } = draw;
    const offset = mesh.count;
    // 前方街區縮減，或重新進入曾被後方街區覆寫的範圍時，從原始矩陣復原。
    if (batch.offset !== offset) {
      batch.offset = offset;
      const end = offset + batch.count;
      object.instanceMatrix.array = mesh.instanceMatrix.array.subarray(offset * 16, end * 16);
      object.instanceColor.array = mesh.instanceColor.array.subarray(offset * 3, end * 3);
      changed = true;
    }
    if (changed || !object.visible) {
      pack(batch, sealed, fast);
      draw.start = Math.min(draw.start, offset);
    }
    if (object.count) {
      mesh.count += object.count;
      mesh.boundingSphere.union(object.boundingSphere);
    }
  } else if (changed) {
    pack(batch, sealed, fast);
    upload(object, 0);
  }
}

function pack(batch, sealed, fast) {
  const { cells, object, original, tint } = batch;
  const target = object.instanceMatrix.array;
  const colors = object.instanceColor?.array;
  const { bcx, bcy, bcz, bhx, bhy, bhz } = batch;
  batch.filtered = Boolean(fast);
  let n = 0;
  const groups = cells?.length ?? 1;
  for (let c = 0; c < groups; c += 1) {
    if (cells && !cells[c].show) continue;
    const indices = cells?.[c].indices;
    const count = indices?.length ?? batch.count;
    for (let j = 0; j < count; j += 1) {
      const index = indices ? indices[j] : j;
      const src = 16 * index;
      if (sealed || fast) {
        // 大格可能同時包含殿外周柱與殿內構件，封閉室內時按單件包圍盒精確剔除殿外實例。
        const m0 = original[src];
        const m1 = original[src + 1];
        const m2 = original[src + 2];
        const m4 = original[src + 4];
        const m5 = original[src + 5];
        const m6 = original[src + 6];
        const m8 = original[src + 8];
        const m9 = original[src + 9];
        const m10 = original[src + 10];
        const cx = m0 * bcx + m4 * bcy + m8 * bcz + original[src + 12];
        const cy = m1 * bcx + m5 * bcy + m9 * bcz + original[src + 13];
        const cz = m2 * bcx + m6 * bcy + m10 * bcz + original[src + 14];
        const ex = Math.abs(m0) * bhx + Math.abs(m4) * bhy + Math.abs(m8) * bhz;
        const ey = Math.abs(m1) * bhx + Math.abs(m5) * bhy + Math.abs(m9) * bhz;
        const ez = Math.abs(m2) * bhx + Math.abs(m6) * bhy + Math.abs(m10) * bhz;
        if (sealed && (cx + ex < templeBox.minX || cx - ex > templeBox.maxX
          || cy + ey < templeBox.minY || cy - ey > templeBox.maxY
          || cz + ez < templeBox.minZ || cz - ez > templeBox.maxZ)) continue;
        if (fast) {
          const distance2 = (cx - fast.x) ** 2 + (cy - fast.y) ** 2 + (cz - fast.z) ** 2;
          const size = Math.max(ex, ey, ez);
          // House walls, roof spans and bridges survive at skyline distance.
          // Tiny fittings sharing their material and draw call do not.
          if (batch.tree) {
            // Sample whole trees, with matching coordinates for bark and crown.
            const seed = Math.floor(original[src + 12] * 23 + original[src + 14] * 47);
            const offset2 = (original[src + 12] - fast.x) ** 2 + fast.y ** 2
              + (original[src + 14] - fast.z) ** 2;
            if (offset2 > 260 ** 2 && (seed & (offset2 > 680 ** 2 ? 7 : 1)) !== 0) continue;
          } else if (!batch.statuary && size < 3.5 && distance2 > (9 + batch.scale * size) ** 2) continue;
        }
      }
      const dst = 16 * n;
      for (let k = 0; k < 16; k += 1) target[dst + k] = original[src + k];
      if (colors && tint) {
        const cSrc = 3 * index;
        const cDst = 3 * n;
        colors[cDst] = tint[cSrc];
        colors[cDst + 1] = tint[cSrc + 1];
        colors[cDst + 2] = tint[cSrc + 2];
      }
      n += 1;
    }
  }
  object.count = n;
}

export default function visibility(scene, wind) {
  const coast = scene.getObjectByName('coastal plain');
  const terrain = coast?.geometry;
  const foothills = terrain?.parameters?.thetaSegments ? distantTerrain(terrain) : null;
  const unfold = nearLeaves(scene, wind);
  const crowns = scene.children.filter((o) => o.isInstancedMesh)
    .map((o) => detailLayer(scene, o)).filter(Boolean);
  const batches = scene.children.filter((o) => o.isInstancedMesh && !o.userData.suburb)
    .map(layers).filter(Boolean);
  batches.forEach((batch) => {
    if (!batch.distant || !batch.cells) return;
    const mesh = batch.object.clone();
    mesh.geometry = batch.distant;
    mesh.boundingSphere = batch.object.boundingSphere.clone();
    scene.add(mesh);
    batch.background = {
      ...batch, object: mesh,
      cells: batch.cells.map((cell) => ({ ...cell })),
    };
  });
  const draws = regionalDraws(scene, batches);
  const project = screenDetail(scene);
  let previousFocus = 0;
  const interior = batches.filter((b) => !b.background && !b.draw && b.inTemple
    && b.minX >= -13.8 && b.maxX <= 13.8 && b.minZ >= -54.8 && b.maxZ <= 12.8
    && b.minY >= 51 && b.maxY <= 68.5);
  // The doorway moves across the field of view much faster than the city LOD
  // changes. Recheck only the eligible interior batches between cell updates.
  const eligible = [];
  const clipInterior = (eye) => {
    for (const batch of eligible) batch.object.visible = throughDoor(eye, batch);
  };
  const forward = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const projView = new THREE.Matrix4();
  const cull = {
    sealed: false, wedge: false, fx: 0, fz: -1, sinH: 1, cosH: 0,
    sunReach: 112, hasSun: false, sunX: 0, sunZ: 0,
  };
  let prevCloseX = NaN;
  let prevCloseZ = NaN;
  let prevX = NaN;
  let prevZ = NaN;
  let prevLevel = -1;
  let prevHeight;
  let prevLod = -1;
  let prevQuality = -1;
  let prevCanopy;
  let prevSector = -99;
  let prevSunSector = -99;
  let prevSealed = false;
  return (eye, fov, quality = 100, camera, sunDir, allowSeal = true) => {
    const fast = camera?.userData?.quality?.performance === true;
    const pixels = camera?.userData?.rasterHeight;
    const focus = !fast && pixels && pixels < 1800 && !(camera.userData.rasterWidth >= 3200)
      ? Math.ceil((pixels * .5 / Math.tan(fov * Math.PI / 360)) / 64) * 64 : 0;
    const canopy = fast ? 0 : camera?.userData?.quality?.canopy;
    const foliage = canopy ?? quality;
    const detail = fast ? .25 : Math.min(1, .56 + .007 * quality);
    const treeDetail = fast ? .4 : Math.min(1, .56 + .007 * foliage);
    const x = Math.round(eye.x / 24) * 24;
    const z = Math.round(eye.z / 24) * 24;
    const level = Math.min(30, Math.floor(Math.max(0, eye.y - 14) / 9));
    const lod = Math.floor(Math.max(0, eye.y - 160) * Math.tan(fov * Math.PI / 360) / 90);
    const step = fast ? (eye.y > 140 ? 24 : 6) : 3;
    const height = fast ? Math.round(eye.y / step) : null;
    const closeX = Math.round(eye.x / step) * step;
    const closeZ = Math.round(eye.z / step) * step;
    let sealed = false;
    let sector = -1;
    let sunSector = -1;
    if (camera) {
      camera.updateMatrixWorld();
      camera.getWorldDirection(forward);
      if (allowSeal && Math.abs(eye.x) < 13.1 && eye.y > 51.1 && eye.y < 68.0
        && eye.z > -42.0 && eye.z < 12.2) {
        projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(projView);
        sealed = !frustum.intersectsBox(templePortal);
      }
      const horiz = Math.hypot(forward.x, forward.z);
      if (!sealed && eye.y < 1400 && horiz > .38) {
        const aspect = camera.aspect || 1.78;
        const halfH = Math.atan(Math.tan((fov * Math.PI) / 360) * aspect) + .36;
        if (halfH < 1.48) {
          sector = Math.round(Math.atan2(forward.x, forward.z) / (Math.PI / 8)) & 15;
          const angle = sector * (Math.PI / 8);
          cull.fx = Math.sin(angle);
          cull.fz = Math.cos(angle);
          cull.sinH = Math.sin(halfH);
          cull.cosH = Math.cos(halfH);
          cull.sunReach = fast ? 0 : Math.min(280,
            Math.max(88, 78 + 1.85 * Math.max(0, eye.y - 56) + 2.6 * Math.max(0, eye.y - 92)) + 28);
          if (sunDir && !fast) {
            const sh = Math.hypot(sunDir.x, sunDir.z);
            if (sh > .01) {
              sunSector = Math.round(Math.atan2(sunDir.x, sunDir.z) / (Math.PI / 6)) & 11;
              cull.sunX = sunDir.x / sh;
              cull.sunZ = sunDir.z / sh;
              cull.hasSun = true;
            } else cull.hasSun = false;
          } else cull.hasSun = false;
        }
      }
    }
    scene.userData.templeSealed = sealed;
    if (camera) camera.userData.templeSealed = sealed;
    if (focus === previousFocus && height === prevHeight && closeX === prevCloseX && closeZ === prevCloseZ && x === prevX && z === prevZ
      && level === prevLevel && lod === prevLod && quality === prevQuality && canopy === prevCanopy
      && sector === prevSector && sunSector === prevSunSector && sealed === prevSealed) {
      if (fast) clipInterior(eye);
      unfold(eye, foliage, camera);
      return;
    }
    scene.userData.hiZ?.invalidate();
    project.restore();
    prevCloseX = closeX;
    prevCloseZ = closeZ;
    prevX = x;
    prevZ = z;
    prevLevel = level;
    prevHeight = height;
    if (foothills) {
      const canal = eye.z > 1750 && Math.abs(eye.x) < 44;
      const far = canal || eye.y > 240 || Math.hypot(eye.x, eye.z) < 1380;
      coast.geometry = fast && far ? foothills : terrain;
    }
    prevLod = lod;
    prevQuality = quality;
    const releaseCanopy = canopy === 0 && prevCanopy !== 0;
    prevCanopy = canopy;
    prevSector = sector;
    prevSunSector = sunSector;
    prevSealed = sealed;
    cull.sealed = sealed;
    cull.fast = fast ? eye : null;
    cull.wedge = sector >= 0;
    for (const draw of draws) {
      draw.mesh.count = 0;
      draw.mesh.boundingSphere.makeEmpty();
      draw.start = Infinity;
    }
    const reach = level > 15 ? Infinity : fast ? 315 + level * 78 : 647 + level * 141;
    for (let i = 0; i < batches.length; i += 1) {
      const batch = batches[i];
      const { object, geometry, detailDistance, distant } = batch;
      const simple = canopy === 0 && geometry.userData.canopy;
      const reachScale = geometry.userData.canopy ? treeDetail : detail;
      if (simple && releaseCanopy) {
        geometry.dispose();
        // Only separate near batches own a disposable matrix buffer.
        if (batch.background) object.dispose();
      }
      const tiny = !(fast && batch.tree) && batch.radius < lod * .114 / reachScale;
      if ((sealed && !batch.inTemple) || tiny || eye.y > 83 + detailDistance) {
        if (batch.background) batch.background.object.visible = false;
        object.visible = false;
        continue;
      }
      const distance = object.boundingSphere.distanceToPoint(eye);
      let limit = detailDistance ? detailDistance * reachScale : reach;
      if (fast && batch.statuary) limit = detailDistance;
      else if (fast && !batch.tree && batch.radius < 3.5) limit = Math.min(limit, 9 + batch.radius * batch.scale);
      if (batch.background) {
        const range = geometry.userData.nearDistance;
        const cx = range ? closeX : x;
        const cz = range ? closeZ : z;
        let cutoff = eye.y < 128 ? 51 * reachScale : 0;
        if (range) cutoff = Math.abs(eye.y - 54) < 12 ? range * reachScale : 0;
        if (simple || fast) cutoff = 0;
        if (distance < limit) select(batch.background, cx, cz, limit, cutoff, cull);
        batch.background.object.visible = distance < limit && batch.background.object.count > 0;
        if (cutoff) select(batch, cx, cz, cutoff, 0, cull);
        object.visible = cutoff > 0 && object.count !== 0;
        continue;
      }
      if (geometry.userData.portrait) {
        object.visible = distance < limit;
        if (!fast && distance < 7.8 && Math.abs(eye.y - 54) < 12) {
          if (object.geometry === geometry) object.geometry = geometry.refine();
        } else if ((fast || distance > 16) && object.geometry !== geometry) {
          object.geometry.dispose();
          object.geometry = geometry;
        }
        continue;
      }
      const near = !fast && !simple && distant && distance < 66 * reachScale && eye.y < 134;
      if (fast && batch.simplified && distance > 5) object.geometry = batch.simplified;
      else object.geometry = !distant || near ? geometry : distant;
      if (distance > limit) {
        object.visible = false;
        continue;
      }
      select(batch, x, z, limit, 0, cull);
      object.visible = object.count !== 0;
    }
    for (const { mesh, start } of draws) {
      mesh.visible = mesh.count > 0;
      upload(mesh, start);
    }
    previousFocus = focus;
    project.update(eye, focus);
    eligible.length = 0;
    if (fast) {
      for (const batch of interior) {
        if (batch.object.visible) eligible.push(batch);
      }
      clipInterior(eye);
    }
    for (const update of crowns) update(eye, foliage, canopy === 0);
    unfold(eye, foliage, camera);
  };
}
