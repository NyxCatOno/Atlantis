// 以既有外城遮蔽圖為座標系，每格 6.25 公尺。綠色 0–92 是田地，
// 更高的值是樹根。在沒有牆根遮蔽的地方，用紅色與藍色之差記錄土徑。
const reach = 19;
const crop = 92;

function trail(data, width, x, z, dx, dz) {
  const length = Math.hypot(dx, dz);
  const steps = Math.ceil(length * 1.7);
  const bend = Math.sin(x * .71 + z * .41) * .126;
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const turn = 4 * t * (1 - t) * bend;
    const u = x + t * dx - turn * dz;
    const v = z + t * dz + turn * dx;
    for (let j = Math.floor(v); j <= v + 1; j += 1) {
      for (let k = Math.floor(u); k <= u + 1; k += 1) {
        const index = (j * width + k) * 4 + 1;
        const field = data[index];
        if (field < 8 || field > crop || data[index + 1] < 234 || data[index + 2]) continue;
        const distance = (k - u) ** 2 + (j - v) ** 2;
        data[index - 1] = Math.min(data[index - 1], 286 * distance);
      }
    }
  }
}

// 每座農舍向最近的聚落接出一條小徑。孤宅先找鄰屋，較稠密
// 的街角優先作為終點，不在已鋪石的街區另外畫出方格。
export default function fieldPaths(data, width, lots) {
  const stride = Math.ceil(width / reach) + 2;
  const cells = new Int32Array(stride * stride).fill(-1);
  const next = new Int32Array(lots.length / 2);
  const key = (x, z) => (1 + Math.floor(z / reach)) * stride + 1 + Math.floor(x / reach);
  for (let i = 0; i < lots.length; i += 2) {
    const cell = key(lots[i], lots[i + 1]);
    next[i / 2] = cells[cell];
    cells[cell] = i;
  }
  const density = new Uint8Array(next.length);
  for (let i = 0; i < lots.length; i += 2) {
    const u = Math.round(lots[i]);
    const v = Math.round(lots[i + 1]);
    let score = 0;
    for (let z = v - 3; z <= v + 3; z += 3) {
      for (let x = u - 3; x <= u + 3; x += 3) {
        const k = (z * width + x) * 4;
        if (data[k + 1] < 16 || data[k + 3] > 0) score += 1;
      }
    }
    density[i / 2] = score;
  }
  for (let i = 0; i < lots.length; i += 2) {
    const x = lots[i];
    const z = lots[i + 1];
    const score = density[i / 2];
    if (score >= 7) continue;
    const home = key(x, z);
    let best = reach * reach;
    let end = -1;
    for (let row = home - stride; row <= home + stride; row += stride) {
      for (let k = row - 1; k <= row + 1; k += 1) {
        for (let j = cells[k]; j >= 0; j = next[j / 2]) {
          const weight = density[j / 2];
          if (weight < score || (weight === score && j <= i)) continue;
          const d = (lots[j] - x) ** 2 + (lots[j + 1] - z) ** 2;
          if (d < 14 || d > reach * reach) continue;
          const cost = d / (1 + .34 * (weight - score));
          if (cost >= best) continue;
          best = cost;
          end = j;
        }
      }
    }
    if (end >= 0) trail(data, width, x, z, lots[end] - x, lots[end + 1] - z);
  }
}
