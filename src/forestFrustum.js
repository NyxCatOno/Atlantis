import { Sphere } from 'three';

// 與 outerBranches.js 的 cityFade、outerCrown.js 的 project 一致。水鏡
// 相機高度為 -eye.y。固定機位分別建立兩份範圍，陰影仍讀原始樹列。
export default function forestFrustum(mesh, eye, frustum, mirror) {
  const { array } = mesh.instanceMatrix;
  const ranges = [];
  const crown = new Sphere();
  const y = mirror ? -eye.y : eye.y;
  // 樹冠的過渡帶在 reach + 404 公尺結束。再留 2 公尺給浮點誤差。
  const end = 826 + Math.max(0, y - 23) * 54;
  let removed = 0;
  let first = -1;
  for (let i = 0; i < mesh.count; i += 1) {
    const k = i * 16;
    const x = array[k + 12];
    const h = array[k + 5];
    const top = array[k + 13] + .61 * h;
    const z = array[k + 14];
    const dx = x - eye.x;
    const dy = top - y;
    const dz = z - eye.z;
    // 半徑 6350 公尺外的山林不適用城市淡出。過渡帶內原封不動。
    let hide = x * x + z * z < 6349 ** 2 && dx * dx + dy * dy + dz * dz > end * end;
    if (!hide) {
      const w2 = array[k] ** 2 + array[k + 2] ** 2;
      // 樹冠是隨視線立起的扇面，原始網格的包圍盒並不適用。
      // 規定的樹形範圍中，扇面、頂點隆起、風偏與 crownHabit 形變
      // 都包含於此球。遇到超出既有樹種比例的植栽，直接保留。
      if (h > 0 && w2 >= (.09 * h) ** 2 && w2 <= (.8 * h) ** 2) {
        crown.center.set(x, top, z);
        crown.radius = 6 * h + 1;
        hide = !frustum.intersectsSphere(crown);
      }
    }
    if (hide) {
      if (first < 0) first = i;
      removed += 1;
    } else if (first >= 0) {
      ranges.push(first, i);
      first = -1;
    }
  }
  if (first >= 0) ranges.push(first, mesh.count);
  return { ranges, removed };
}
