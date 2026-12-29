// 以城內鐘點排程。每種活動依序列出最早抵達、到齊、開始離場及最後離開。
// 看台與環場步道先於競車開放，散場則在最後的車隊離開以後。
const schedules = {
  freight: [4.35, 8.55, 16.6, 20.8],
  fleet: [4.85, 8.7, 16.85, 21.5],
  market: [5.1, 8.6, 16.35, 20.45],
  street: [4.1, 9, 16.65, 22.9],
  temple: [5.4, 8.95, 16, 20.35],
  circuit: [5.85, 8.8, 16.5, 21.25],
  audience: [6.35, 8.83, 16.73, 19.76],
  racing: [7, 9, 16.25, 18.45],
};
const transition = .16;

// 用固定名次抽樣，與日出、日落的抵達順序無關。同伴共用種子，增減人口時一起進出。
export function inPopulation(seed, density = 1) {
  if (density >= 1) return true;
  if (density <= 0) return false;
  let n = Math.imul(seed + 1, 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) < density * 4294967296;
}

// 晨間與晚間各自打散序號。只看鐘點與固定種子，倒帶、快轉及切換遠近景皆一致。
export function presence(kind, seed, cycle) {
  if (!cycle || (cycle.hour >= 9 && cycle.hour <= 16)) return 1;
  const { hour } = cycle;
  if (hour < 4 || hour >= 23) return 0;
  const hours = schedules[kind] ?? schedules.street;
  if (hour <= hours[0] || hour >= hours[3]) return 0;
  if (hour >= hours[1] && hour <= hours[2]) return 1;
  const morning = hour < hours[1];
  const n = Math.imul(seed + 179, morning ? 0x9e3779b1 : 0x6c8e9cf5) >>> 0;
  const progress = morning ? hour - hours[0] : hours[3] - hour;
  const span = morning ? hours[1] - hours[0] : hours[3] - hours[2];
  const t = (progress - n / 4294967296 * (span - transition)) / transition;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

// 駕駛和水手隨所乘交通工具，行人、碼頭居民與看台觀眾共用人潮倍率。
// 早期呼叫者只提供 population，缺省時沿用各自原有的預設值。
export function activityDensity(kind, cycle) {
  if (kind === 'fleet') return cycle?.ships ?? cycle?.population;
  if (kind === 'freight' || kind === 'racing') return cycle?.carriages ?? cycle?.population;
  return cycle?.people ?? cycle?.population;
}

export function active(kind, seed, cycle) {
  const density = activityDensity(kind, cycle);
  // 少量車馬時保留兩個跟拍機位的主車，行人避讓也使用這份清單。
  const leadCart = cycle?.performance
    && ((kind === 'freight' && seed === 0) || (kind === 'racing' && seed === 51));
  const tracked = density > 0 && (leadCart || cycle?.featured?.[kind] === seed);
  return (tracked || inPopulation(seed, density)) && presence(kind, seed, cycle) > 0;
}

// 僅用於有獨立幾何的動態實例批次。保留 CPU 陣列和共用材質，恢復時由
// Three.js 上傳已重新填好的資料。instanceMatrix 與 geometry 各自負責釋放。
export function releaseBatch(mesh) {
  mesh.count = 0;
  mesh.visible = false;
  mesh.dispose();
  mesh.geometry.dispose();
}

export function releasePose(mesh) {
  if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
}

// 過渡中的人物依螢幕座標抖色，保留深度寫入，不需要重新排序半透明物件。
export const dissolve = `
  #include <alphatest_fragment>
  if (attendance < .9999) {
    float scatter = fract(52.982 * fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00583))));
    if (scatter >= attendance) discard;
  }
`;
