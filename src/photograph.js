// 保留視窗比例。觸控與低記憶體裝置採較小的離屏目標，避免擴張整組反射與後製緩衝。
export function photoSize(width, height, small = false, limit = 4096) {
  const edge = Math.min(limit, small ? 1920 : 3840);
  const budget = small ? 2073600 : 8294400;
  const scale = Math.min(edge / Math.max(width, height), Math.sqrt(budget / (width * height)));
  return [width, height].map((n) => Math.max(2, Math.round(n * scale / 2) * 2));
}

export function savePhoto(blob, hour) {
  if (!blob) throw new Error('Empty photograph');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  const minutes = Math.floor(hour * 60);
  const pad = (n) => String(n).padStart(2, '0');
  link.download = `Atlantis-${pad(Math.floor(minutes / 60))}${pad(minutes % 60)}-${Date.now()}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
