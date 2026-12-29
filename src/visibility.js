import { detailLayer } from './crownDetail.js';
import { nearLeaves } from './nearLeaves.js';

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
  const radius = geometry.boundingSphere.radius;
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < 12; j += 4) {
      const k = 16 * i + j;
      maxSize = Math.max(maxSize, Math.hypot(original[k], original[k + 1], original[k + 2]));
    }
  }
  packed.radius = radius * maxSize;
  if (!geometry.userData.nearDistance && (count < 3 || spread < 64)) return packed;
  const cells = new Map();
  const side = geometry.userData.nearDistance ? 4 : distant ? 48 : detailDistance < 160 ? 41 : 122;
  for (let i = 0; i < count; i += 1) {
    const k = i * 16;
    const x = Math.round(original[k + 12] / side) * side;
    const z = Math.round(original[k + 14] / side) * side;
    const id = x * 100000 + z;
    if (!cells.has(id)) cells.set(id, { x, z, r: side * .72, indices: [], show: true });
    const cell = cells.get(id);
    cell.indices.push(i);
    // 特別長的牆面或屋樑要依外緣判斷。
    cell.r = Math.max(cell.r, side * .72 + Math.abs(original[k]) + Math.abs(original[k + 8]));
  }
  if (cells.size > 1) {
    packed.cells = Array.from(cells.values());
    packed.original = original.slice();
    packed.tint = object.instanceColor.array.slice();
  }
  return packed;
}

function select(batch, x, z, limit, skip = 0) {
  const { cells, object, original, tint } = batch;
  if (!cells) return;
  let changed = false;
  cells.forEach((cell) => {
    const d = (x - cell.x) ** 2 + (z - cell.z) ** 2;
    const show = d < (limit + cell.r) ** 2 && (!skip || d >= (skip + cell.r) ** 2);
    if (cell.show !== show) {
      cell.show = show;
      changed = true;
    }
  });
  if (!changed) return;
  const target = object.instanceMatrix.array;
  const colors = object.instanceColor.array;
  let n = 0;
  cells.forEach(({ indices, show }) => {
    if (!show) return;
    indices.forEach((index) => {
      for (let k = 0; k < 16; k += 1) target[16 * n + k] = original[16 * index + k];
      for (let k = 0; k < 3; k += 1) colors[3 * n + k] = tint[3 * index + k];
      n += 1;
    });
  });
  object.count = n;
  object.instanceMatrix.needsUpdate = true;
  object.instanceColor.needsUpdate = true;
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
  let previous = '';
  return (eye, fov, quality = 100, camera) => {
    const detail = Math.min(1, .56 + .007 * quality);
    const x = Math.round(eye.x / 24) * 24;
    const z = Math.round(eye.z / 24) * 24;
    const level = Math.floor(Math.max(0, eye.y - 14) / 9);
    const lod = Math.floor(Math.max(0, eye.y - 160) * Math.tan(fov * Math.PI / 360) / 90);
    const closeX = Math.round(eye.x / 3) * 3;
    const closeZ = Math.round(eye.z / 3) * 3;
    const key = [closeX, closeZ, x, z, Math.min(level, 30), lod, quality].join('/');
    if (key === previous) {
      unfold(eye, quality, camera);
      return;
    }
    previous = key;
    const reach = level > 15 ? Infinity : 647 + level * 141;
    batches.forEach((batch) => {
      const { object, geometry, detailDistance, distant } = batch;
      if (batch.radius < lod * .114 / detail || eye.y > 83 + detailDistance) {
        if (batch.background) batch.background.object.visible = false;
        object.visible = false;
        return;
      }
      const distance = object.boundingSphere.distanceToPoint(eye);
      const limit = detailDistance ? detailDistance * detail : reach;
      if (batch.background) {
        const range = geometry.userData.nearDistance;
        const cx = range ? closeX : x;
        const cz = range ? closeZ : z;
        let cutoff = eye.y < 128 ? 51 * detail : 0;
        if (range) cutoff = Math.abs(eye.y - 54) < 12 ? range * detail : 0;
        select(batch.background, cx, cz, limit, cutoff);
        batch.background.object.visible = distance < limit && batch.background.object.count > 0;
        if (cutoff) select(batch, cx, cz, cutoff);
        object.visible = cutoff > 0 && object.count !== 0;
        return;
      }
      if (geometry.userData.portrait) {
        object.visible = distance < limit;
        if (distance < 7.8 && Math.abs(eye.y - 54) < 12) {
          if (object.geometry === geometry) object.geometry = geometry.refine();
        } else if (distance > 16 && object.geometry !== geometry) {
          object.geometry.dispose();
          object.geometry = geometry;
        }
        return;
      }
      const near = distant && distance < 66 * detail && eye.y < 134;
      object.geometry = !distant || near ? geometry : distant;
      if (distance > limit) {
        object.visible = false;
        return;
      }
      select(batch, x, z, limit);
      object.visible = object.count !== 0;
    });
    for (const update of crowns) update(eye, quality);
    unfold(eye, quality, camera);
  };
}
