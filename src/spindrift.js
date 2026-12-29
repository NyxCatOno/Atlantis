// 波紋法線貼圖的 alpha 存放水面上的氣泡。從大泡開始填，後續小泡沿著
// 泡壁的空隙聚集。取模後才檢查佔用位置，跨越貼圖邊緣的泡壁才能相接。
export default function spindrift(data, size, random) {
  const mask = size - 1;
  const offset = (x, y) => 4 * ((y & mask) * size + (x & mask)) + 3;
  for (let i = 3; i < data.length; i += 4) data[i] = 0;
  const count = size * size;
  for (let i = 0; i < count; i += 1) {
    const cx = random() * size;
    const cy = random() * size;
    if (data[offset(Math.floor(cx), Math.floor(cy))]) continue;
    const radius = (1 + 9 / (1 + .00038 * i)) * (.63 + random() * .66);
    const left = Math.floor(cx - radius);
    const right = Math.floor(cx + radius);
    const top = Math.floor(cy - radius);
    const bottom = Math.floor(cy + radius);
    const rr = radius * radius;
    const core = rr * .56;
    let free = true;
    for (let y = top; y <= bottom && free; y += 1) {
      const dy = y + .5 - cy;
      for (let x = left; x <= right; x += 1) {
        const dx = x + .5 - cx;
        if (dx * dx + dy * dy < core && data[offset(x, y)] > 0) {
          free = false;
          break;
        }
      }
    }
    if (!free) continue;
    const light = 85 + random() * 90;
    const dark = light * (1 - .84 * Math.min(1, radius * .26));
    for (let y = top; y <= bottom; y += 1) {
      const dy = y + .5 - cy;
      for (let x = left; x <= right; x += 1) {
        const dx = x + .5 - cx;
        const r2 = (dx * dx + dy * dy) / rr;
        if (r2 > 1) continue;
        const ring = Math.max(0, 1 - Math.abs(r2 - .68) * 2.21);
        const glint = (dy - dx) / radius;
        const film = dark + ring * (189 - .54 * dark + 58 * glint);
        const k = offset(x, y);
        data[k] = Math.min(255, Math.max(data[k], film));
      }
    }
  }
}
