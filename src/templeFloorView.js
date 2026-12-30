import { Vector3 } from 'three';

const ray = new Vector3();

// 殿門兩側銀牆見 palace.js doorway。牆心距殿心 34.5 公尺，
// 厚 1.2 公尺。測試在向鏡頭一側距牆心 .45 公尺的內截面。
// 所有角射線都先落在同一塊實牆且高於地板，才可省去地板的鏡面。
export default function floorBehindWall(camera) {
  const { position, matrixWorld, projectionMatrixInverse, near, userData } = camera;
  const { x, y, z } = position;
  if (!camera.isPerspectiveCamera || near > .2 || y < 51.4 || y > 66
      || !(userData.rasterWidth >= 128 && userData.rasterHeight >= 128)
      || userData.rasterWidth >= 3200 || userData.rasterHeight >= 1800) return false;
  // 兩側銀牆厚 1.28 公尺，長 69 公尺。選靠鏡頭的內截面，
  // 留足近裁距離及牆緣誤差。四角均須命中同一側實牆。
  const side = Math.sign(x) * 14.5 - x;
  if (Math.abs(side) >= 1.2) {
    const dx = side - Math.sign(side) * .5;
    let blocked = true;
    for (let i = 0; i < 4; i += 1) {
      ray.set(i & 1 ? 1.02 : -1.02, i & 2 ? 1.02 : -1.02, .5)
        .applyMatrix4(projectionMatrixInverse).transformDirection(matrixWorld);
      const t = dx / ray.x;
      const level = y + ray.y * t;
      if (!(t > .5 && t < 30 && Math.abs(z + 21 + ray.z * t) < 34.3
          && level > 51.2 && level < 68.55)) {
        blocked = false;
        break;
      }
    }
    if (blocked) return true;
  }
  const wing = Math.sign(x);
  const door = -21 + Math.sign(z + 21) * 34.5;
  const gap = door - z;
  if (!wing || Math.abs(gap) < 1.2 || Math.abs(gap) > 18) return false;
  const dz = gap - Math.sign(gap) * .45;
  // 收窄牆界、放寬斜視錐，包含 TAA 的八個偏移。透視投影到同一
  // 平面的足跡是四邊形。角點有任一跨出門框即保留完整反射。
  for (let i = 0; i < 4; i += 1) {
    ray.set(i & 1 ? 1.02 : -1.02, i & 2 ? 1.02 : -1.02, .5)
      .applyMatrix4(projectionMatrixInverse).transformDirection(matrixWorld);
    const t = dz / ray.z;
    const hit = wing * (x + ray.x * t);
    const level = y + ray.y * t;
    if (!(t > .5 && t < 30 && hit > 4.7 && hit < 14.9 && level > 51.2 && level < 68.55)) return false;
  }
  return true;
}
