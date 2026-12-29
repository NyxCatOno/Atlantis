// 港堤、圓頭燈臺及河岸裝卸階梯皆為場景設計。渲染與水下碰撞共用平面放樣。
export const breakwater = {
  centerX: 148, fromZ: 6355, toZ: 6465, width: 11.5, headZ: 6456, radius: 10,
};

// 水下網格、游泳碰撞與水面透光共用此縱剖面，單位為場景公尺。
export const channelBed = {
  depth: 11.8, bankRise: 2.63, bankWidth: 27, scour: .84, halfRun: 18,
  bend: 1.7, frequency: .021,
};

// 岸臺首尾各留出一段供船靠岸，兩側錯開，以免對向船舶同時進出。
export const landings = [
  [1, 1455], [-1, 1548], [1, 1628], [-1, 1748],
  [-1, 2006], [1, 2173], [-1, 2481], [1, 2957],
  [1, 3113], [-1, 3206], [1, 3514], [-1, 3896],
  [1, 4148], [-1, 4471], [1, 4767], [-1, 5059],
  [1, 5368], [-1, 5627], [1, 5739], [-1, 5974],
  [1, 6141], [-1, 6222], [1, 6291],
].map(([side, z], i) => ({
  side, z, length: 38 + ((i * 7) % 12), edge: 20 + ((i * 5) % 9) * .12,
}));

export function canalLamps() {
  const sources = [];
  function lamp(x, y, z, holder, strength) {
    sources.push({ x, y, z, holder, strength, size: holder * .91 });
  }
  for (const { side, z, length, edge } of landings) {
    lamp(side * (edge + 1.08), 2.8, z + side * (length / 2 - 1.28), .94, 9.7);
    lamp(side * (edge + 1.08), 2.8, z - side * (length / 2 - 1.28), 1.11, 13);
  }
  for (const s of [-1, 1]) {
    lamp(s * breakwater.centerX, 15.9, breakwater.headZ, 2.4, 32);
    for (const z of [6378, 6411, 6441]) lamp(s * (breakwater.centerX - 4.8), 3.75, z, 1.12, 13);
  }
  return sources;
}
