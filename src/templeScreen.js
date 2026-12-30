// 主鏡頭專用。尺寸取 palace.js 的實心臺基、兩側牆、前後門框及過梁，
// 四邊縮進至少十公分。保留兩道貫通門洞，地板和水面倒影仍使用完整場景。
const screens = [
  ['y', 47.8, 'x', -54.8, 54.8, 'z', -93.8, 54.8],
  ['y', 38.8, 'x', -83.8, 83.8, 'z', -98.8, 89.8],
  ['y', 29.8, 'x', -118.8, 118.8, 'z', -137.8, 125.8],
  ['y', 20.8, 'x', -153.8, 153.8, 'z', -157.8, 161.8],
];
for (const side of [-1, 1]) {
  screens.push(['x', 14.5 * side, 'y', 51.2, 68.55, 'z', -55.3, 13.3]);
  const door = -21 + 34.5 * side;
  screens.push(
    ['z', door, 'x', -14.9, -4.7, 'y', 51.2, 68.55],
    ['z', door, 'x', 4.7, 14.9, 'y', 51.2, 68.55],
    ['z', door, 'x', -5.7, 5.7, 'y', 64.2, 68.55],
  );
}

// 主像背板與神馬臺座的截面取自 palace.js 的 buildShrine。臺座選在
// 石座、大理石、銅身都覆蓋的位置，遠離倒角及最窄一層的邊緣。
const hallScreens = [
  ...screens,
  ['z', -43.5, 'x', -6.7, 6.7, 'y', 51.2, 68.2, true],
  ['z', -27.25, 'x', -5.8, 5.8, 'y', 51.2, 53.55, true],
];

function edge(axis, plane, sign, direction, border, eye) {
  const slope = sign * (border - eye[direction]);
  const vector = { x: 0, y: 0, z: 0 };
  vector[axis] = slope;
  vector[direction] = sign * (eye[axis] - plane);
  const { x, y, z } = vector;
  return { x, y, z, d: -(x * eye.x + y * eye.y + z * eye.z) };
}

// 從眼睛經矩形四邊張出遮蔽錐。對每個平面檢查包圍盒距它最近的一角，
// 八角全在錐內且位於實牆後方才剔除。方向與視角改變不影響此判斷。
export function templeScreens(eye) {
  if (Math.abs(eye.x) > 192 || Math.abs(eye.z) > 195 || eye.y > 210) return [];
  const walls = [];
  const inHall = Math.abs(eye.x) < 13 && eye.y > 51 && eye.y < 68
    && eye.z > -42 && eye.z < 13;
  const sections = inHall ? hallScreens : screens;
  for (const [axis, plane, u, left, right, v, low, high, inside] of sections) {
    // 臺座本身有深度。光心靠近或進入臺座時，前表面可能已被近裁面切掉。
    if (inside && eye.z < plane + 4) continue;
    const sign = Math.sign(eye[axis] - plane);
    if (Math.abs(eye[axis] - plane) < .65) continue;
    walls.push({
      axis, plane, sign, inside,
      edges: [
        edge(axis, plane, sign, u, left, eye),
        edge(axis, plane, -sign, u, right, eye),
        edge(axis, plane, sign, v, low, eye),
        edge(axis, plane, -sign, v, high, eye),
      ],
    });
  }
  return walls;
}

export function behindTemple(box, walls) {
  const { min, max } = box;
  for (const { axis, plane, sign, edges, inside } of walls) {
    // 內殿構件只測兩扇門之間的物件，門外沿用原來的牆面判定。
    if (inside && min.z < -55.3) continue;
    if (sign > 0 ? max[axis] >= plane : min[axis] <= plane) continue;
    let hidden = true;
    for (const { x, y, z, d } of edges) {
      if (x * (x < 0 ? max.x : min.x) + y * (y < 0 ? max.y : min.y)
        + z * (z < 0 ? max.z : min.z) + d <= 0) {
        hidden = false;
        break;
      }
    }
    if (hidden) return true;
  }
  return false;
}
