import * as THREE from 'three';
import { detailLayer } from './crownDetail.js';
import { nearLeaves } from './nearLeaves.js';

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
  if (!cells) return;
  const sealed = Boolean(cull?.sealed);
  let changed = batch.wasSealed !== sealed;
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
      pack(batch, sealed);
      draw.start = Math.min(draw.start, offset);
    }
    if (object.count) {
      mesh.count += object.count;
      mesh.boundingSphere.union(object.boundingSphere);
    }
  } else if (changed) {
    pack(batch, sealed);
    upload(object, 0);
  }
}

function pack(batch, sealed) {
  const { cells, object, original, tint } = batch;
  const target = object.instanceMatrix.array;
  const colors = object.instanceColor?.array;
  const { bcx, bcy, bcz, bhx, bhy, bhz } = batch;
  let n = 0;
  for (let c = 0; c < cells.length; c += 1) {
    const { indices, show } = cells[c];
    if (!show) continue;
    for (let j = 0; j < indices.length; j += 1) {
      const index = indices[j];
      const src = 16 * index;
      if (sealed) {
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
        if (cx + ex < templeBox.minX || cx - ex > templeBox.maxX
          || cy + ey < templeBox.minY || cy - ey > templeBox.maxY
          || cz + ez < templeBox.minZ || cz - ez > templeBox.maxZ) continue;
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
  let prevLod = -1;
  let prevQuality = -1;
  let prevSector = -99;
  let prevSunSector = -99;
  let prevSealed = false;
  return (eye, fov, quality = 100, camera, sunDir, allowSeal = true) => {
    const detail = Math.min(1, .56 + .007 * quality);
    const x = Math.round(eye.x / 24) * 24;
    const z = Math.round(eye.z / 24) * 24;
    const level = Math.min(30, Math.floor(Math.max(0, eye.y - 14) / 9));
    const lod = Math.floor(Math.max(0, eye.y - 160) * Math.tan(fov * Math.PI / 360) / 90);
    const closeX = Math.round(eye.x / 3) * 3;
    const closeZ = Math.round(eye.z / 3) * 3;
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
          cull.sunReach = Math.min(280,
            Math.max(88, 78 + 1.85 * Math.max(0, eye.y - 56) + 2.6 * Math.max(0, eye.y - 92)) + 28);
          if (sunDir) {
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
    if (closeX === prevCloseX && closeZ === prevCloseZ && x === prevX && z === prevZ
      && level === prevLevel && lod === prevLod && quality === prevQuality
      && sector === prevSector && sunSector === prevSunSector && sealed === prevSealed) {
      unfold(eye, quality, camera);
      return;
    }
    scene.userData.hiZ?.invalidate();
    prevCloseX = closeX;
    prevCloseZ = closeZ;
    prevX = x;
    prevZ = z;
    prevLevel = level;
    prevLod = lod;
    prevQuality = quality;
    prevSector = sector;
    prevSunSector = sunSector;
    prevSealed = sealed;
    cull.sealed = sealed;
    cull.wedge = sector >= 0;
    for (const draw of draws) {
      draw.mesh.count = 0;
      draw.mesh.boundingSphere.makeEmpty();
      draw.start = Infinity;
    }
    const reach = level > 15 ? Infinity : 647 + level * 141;
    for (let i = 0; i < batches.length; i += 1) {
      const batch = batches[i];
      const { object, geometry, detailDistance, distant } = batch;
      if ((sealed && !batch.inTemple)
        || batch.radius < lod * .114 / detail || eye.y > 83 + detailDistance) {
        if (batch.background) batch.background.object.visible = false;
        object.visible = false;
        continue;
      }
      const distance = object.boundingSphere.distanceToPoint(eye);
      const limit = detailDistance ? detailDistance * detail : reach;
      if (batch.background) {
        const range = geometry.userData.nearDistance;
        const cx = range ? closeX : x;
        const cz = range ? closeZ : z;
        let cutoff = eye.y < 128 ? 51 * detail : 0;
        if (range) cutoff = Math.abs(eye.y - 54) < 12 ? range * detail : 0;
        if (distance < limit) select(batch.background, cx, cz, limit, cutoff, cull);
        batch.background.object.visible = distance < limit && batch.background.object.count > 0;
        if (cutoff) select(batch, cx, cz, cutoff, 0, cull);
        object.visible = cutoff > 0 && object.count !== 0;
        continue;
      }
      if (geometry.userData.portrait) {
        object.visible = distance < limit;
        if (distance < 7.8 && Math.abs(eye.y - 54) < 12) {
          if (object.geometry === geometry) object.geometry = geometry.refine();
        } else if (distance > 16 && object.geometry !== geometry) {
          object.geometry.dispose();
          object.geometry = geometry;
        }
        continue;
      }
      const near = distant && distance < 66 * detail && eye.y < 134;
      object.geometry = !distant || near ? geometry : distant;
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
    for (const update of crowns) update(eye, quality);
    unfold(eye, quality, camera);
  };
}
