import { MathUtils } from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

const noise = new ImprovedNoise();
const { smoothstep, lerp } = MathUtils;

// 外城宅地沿沖積扇起伏。最內側與運河堤防、外城牆的基腳保持水平。
export function streetHeight(x, z, radius = Math.hypot(x, z)) {
  const distance = z > 0 ? Math.abs(x) : radius;
  const city = smoothstep(radius, 1780, 3500) * (1 - smoothstep(radius, 5540, 6290));
  const bank = smoothstep(distance, 105, 865);
  if (!city || !bank) return 11.91;
  const broad = noise.noise(x / 1850, z / 1990, .38);
  const breaks = noise.noise(x / 619, z / 679, 8.21);
  const fine = noise.noise(x / 334, z / 312, 5.71);
  return 11.91 + bank * city * Math.max(0, 26 + 42 * broad + 17 * breaks + 4 * fine);
}

// 沿幾條不同朝向的山稜取海拔。前緣低丘、背後主脊、遠峰各有不同的谷口。
// 以扭曲座標的雜訊刻劃側脊，越靠山腳起伏越緩和。
export function highlands(x, z, radius) {
  const px = x + 432 * noise.noise(x / 2128, z / 3513, 14.53);
  const pz = z + 346 * noise.noise(x / 3611, z / 1834, 6.73);
  const coast = 6670 + 412 * Math.sin(px * .00141)
    + 157 * noise.noise(x * .003, z * .002, .6);
  let shore = smoothstep(z, coast - 160, coast + 132) * smoothstep(radius, 6360, 6610);
  // 城牆在運河兩側直抵海面。以短灣接續舊有海岸，避免兩堵護岸在陸地中途消失。
  // 羽化距離配合地表的徑向採樣，入海處的水線落在端塔基座內。
  if (z > 0 && Math.abs(x) < 1350) {
    const width = Math.abs(x);
    const shelf = smoothstep(width, 120, 1070)
      * (333 + 120 * Math.sin(x * .0047 - .8) + 126 * noise.noise(x * .005, z * .002, .6));
    const slope = 97 + 175 * smoothstep(width, 155, 580);
    const cove = smoothstep(radius - shelf, 6350, 6350 + slope);
    shore = lerp(cove, shore, smoothstep(width, 810, 1350));
  }
  if (shore > .999) return -82;
  const plains = smoothstep(radius, 6350, 7290);
  const bank = smoothstep(Math.abs(x), 118, 870);
  const climb = smoothstep(radius, 6820, 8890);
  const belt = (a, b, width) => Math.exp(-(((a - b) / width) ** 2));
  const uplands = 135 + 139 * noise.noise(px / 2650, pz / 2140, 15.38);
  const headland = 420 * belt(px + pz * .38, 8090, 2005)
    + 531 * belt(px - pz * .13, -7935, 1450);
  // Keep the two skylines independent. A lower, broken ridge runs across
  // the plain, with an oblique escarpment and long shoulder behind it.
  const north = 1 - smoothstep(z, -4200, -2200);
  let northern = 0;
  let divide = 0;
  if (north > 0) {
    const warp = noise.noise(px / 3400, pz / 2600, 85.1);
    const gap = belt(px + .53 * (pz + 9300), 1370, 1760);
    const front = -9380 + .07 * px + 770 * warp;
    const foothill = (564 + 274 * warp + 227 * belt(px, -2610, 2200)) * (1 - .66 * gap);
    northern = north * foothill * belt(pz, front, pz > front ? 1740 : 970);
    const strike = px + .37 * (pz + 11700) - 270 * warp;
    const spine = -11700 - .09 * px + 570 * warp;
    const crest = 463 + 290 * warp + 336 * belt(strike, -2980, 2700)
      + 785 * belt(strike, 890, strike < 890 ? 2270 : 1090)
      + 206 * belt(strike, 7050, 1690);
    const spur = belt(px - .44 * (pz + 11440), 2990, 836);
    // The exposed limestone cap runs obliquely across the drainage.
    // Leave a lower saddle on the east instead of mirroring the summit.
    const fault = px + 2260 + .51 * (pz + 11460);
    const cap = belt(fault, 0, fault < 0 ? 1010 : 510)
      * belt(pz - .38 * fault, -11460, 805);
    divide = north * (crest * belt(pz, spine, pz < spine ? 1600 : 925)
      + 493 * cap + 328 * spur * belt(pz, -11050, 1480));
  }
  const mass = 721 * belt(px + pz * .32, 11340, 1360)
    + 986 * belt(px - pz * .34, -10560, 1516)
    + divide;
  const valleys = noise.noise(px / 1392, pz / 1791, 53.16);
  const basin = Math.max(.08, .65 + .8 * valleys);
  let folds = 0;
  let gain = .53;
  let f = 1 / 1724;
  for (let i = 0; i < 6; i += 1) {
    const cut = noise.noise(f * (px + pz * .22), f * pz * 1.21, 17.7 + i * 11.13);
    folds += (.265 - Math.abs(cut)) * gain;
    f *= 2.07;
    gain *= .51;
  }
  const midslope = uplands + headland + northern + mass;
  const ridges = midslope * Math.max(.07, basin + .99 * folds);
  // 最後一段山稜先分成海岬與側谷，再落到岸線。原本從主峰在一兩列網格內
  // 降到海面，從海門橫望會變成筆直的截面。海灣與運河的低地維持原高程。
  let cape = 1;
  if (z > 2960 && climb > 0) {
    const channel = noise.noise((px+.29*pz)/943, pz/1355, 61.84);
    const reach = 2130 + 580*Math.sin(px*.0023) + 634*channel;
    const inland = coast-z;
    const ridge = smoothstep(inland + channel*346, 51, reach);
    const low = smoothstep(inland, 15, 772);
    cape = (.023+.173*low+.804*ridge) * (1-.82*smoothstep(radius, 12850,14298));
  }
  const y = 11.91 + plains * (z > 0 ? bank : 1)
    * (52 + 42 * noise.noise(px / 540, pz / 670, .44)) + climb * ridges * cape;
  if (y <= 260 || z >= 5710 || shore > 0) return lerp(y, -82, shore);
  // 山稜內側才刻出細谷。避免在海岸與平原增加地形位移。
  const drainage = noise.noise((px + pz * .28) / 322, pz / 510, 37.16);
  const strata = noise.noise((px + drainage * 126) / 154, (pz - px * .47) / 283, 28.4);
  // 支谷順著不同走向的山體向平原延伸。只在谷線附近下切，
  // 保留兩側脊頂，不在整片山地疊加等幅的細鋸齒。
  const course = noise.noise((px + .34 * pz + 84 * drainage) / 486,
    (pz - .26 * px + 108 * strata) / 654, 71.31);
  const channel = 1 - smoothstep(Math.abs(course), .012, .245);
  const incision = channel * (55 + 64 * smoothstep(drainage, -.38, .48));
  const gullies = 101 * (.21 - Math.abs(drainage)) + 46 * (.18 - Math.abs(strata));
  const relief = smoothstep(y, 260, 837) * (1 - smoothstep(z, 5120, 5710));
  return y + relief * (gullies + 21 - incision);
}
