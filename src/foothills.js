import { releaseStaticPixels } from './textureBudget.js';
import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import orchards from './oliveFields.js';
import { seeded } from './builder.js';
import { elevation } from './ridgeLight.js';

// 地面色彩和實際的樹都依這條林線分布。平原保留農田，只在田埂長出片狀林木。
// 逐三角形取重心座標，讓每一株樹根確實落在繪製的坡面。
export default function foothills(geo, plant) {
  const random = seeded(69099);
  const noise = new ImprovedNoise();
  const { smoothstep } = THREE.MathUtils;
  const { position: p, normal } = geo.attributes;
  const habitat = new Float32Array(p.count);
  const { thetaSegments: angles, phiSegments: bands } = geo.parameters;
  const hollow = new Float32Array(p.count);
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 6370 || y < 7 || (z > 0 && Math.abs(x) < 112)) continue;
    // 對照相鄰兩道等距圓弧的高度，負值為山稜、正值為較少天光的凹地。
    const row = Math.floor(i / (angles + 1));
    if (row >= 2 && row <= bands - 2) {
      const line = row * (angles + 1);
      const col = i - line;
      const along = r > 9000 ? 2 : 3;
      const east = p.getY(line + (col + along) % angles);
      const west = p.getY(line + (col + angles - along) % angles);
      const outer = p.getY(i + 2 * (angles + 1));
      const inner = p.getY(i - 2 * (angles + 1));
      hollow[i] = THREE.MathUtils.clamp((east + west + outer + inner - 4 * y) / 108, -1, 1);
    }
    if (y > 1110) continue;
    const slopes = smoothstep(normal.getY(i), .69, .94);
    const mist = noise.noise(x / 506, z / 562, 1.21);
    const folds = noise.noise(x / 197, z / 143, 19.32);
    const valley = .55 + 1.17 * mist + .86 * folds + .27 * hollow[i] - .17 * Math.sin(.032 * x + .005 * z);
    const land = smoothstep(y, 8, 27) * (1 - smoothstep(y + mist * 255 + folds * 91, 402, 944));
    const orchard = smoothstep(r + mist * 283, 6980, 7790);
    habitat[i] = slopes * land * (1 - smoothstep(r, 10220, 12850))
      * smoothstep(valley + orchard * .47, .55, 1.33);
  }
  geo.setAttribute('habitat', new THREE.BufferAttribute(habitat, 1));
  geo.setAttribute('hollow', new THREE.BufferAttribute(hollow, 1));
  const zones = Array.from({ length: 24 }, () => []);
  const index = geo.index.array;
  // 以每像素約十二公尺記錄森林遮光，遠方不必再渲染一次深度貼圖。
  const nPixels = 2048;
  const shade = new Uint8Array(nPixels * nPixels);
  function shadeGround(x, z, radius) {
    const cx = (x / 26000 + .5) * nPixels;
    const cz = (z / 26000 + .5) * nPixels;
    const r = .83 + nPixels * radius / 26000;
    for (let j = Math.ceil(cz - r); j < cz + r; j += 1) {
      for (let i = Math.ceil(cx - r); i < cx + r; i += 1) {
        const d = ((cx - i) ** 2 + (cz - j) ** 2) / (r * r);
        const k = j * nPixels + i;
        shade[k] = Math.max(shade[k], 255 * (1 - d));
      }
    }
  }
  function put(x, y, z, h, width, hue, brightness) {
    shadeGround(x, z, width);
    const angle = Math.atan2(x, z) / (Math.PI * 2) + 1;
    const sector = Math.floor(angle * zones.length) % zones.length;
    zones[sector].push(x, y, z, h, 0, width, width, hue, brightness);
  }
  orchards(geo, put);
  const shades = [0x435335, 0x5d6338, 0x364b38, 0x526348, 0x637044, 0x77764c];
  for (let k = 0; k < index.length; k += 3) {
    const a = index[k];
    const b = index[k + 1];
    const c = index[k + 2];
    const cover = (habitat[a] + habitat[b] + habitat[c]) / 3;
    if (cover < .072) continue;
    const aspect = .61 * normal.getX(a) + .34 * normal.getZ(a);
    const climate = noise.noise(p.getX(a)/282, p.getZ(a)/193, 6.21);
    const exposure = smoothstep(aspect + climate * .34, -.37, .48);
    const n = Math.floor(cover * (.39 + cover * 3.69) + random());
    for (let j = 0; j < n; j += 1) {
      const w = Math.sqrt(random());
      const u = w * random();
      const v = w - u;
      const x = p.getX(a) * (1 - w) + p.getX(b) * u + p.getX(c) * v;
      const z = p.getZ(a) * (1 - w) + p.getZ(b) * u + p.getZ(c) * v;
      const y = p.getY(a) * (1 - w) + p.getY(b) * u + p.getY(c) * v;
      if (y < 9 || Math.hypot(x, z) < 6383 || (z > 0 && Math.abs(x) < 95)) continue;
      const high = smoothstep(y, 36, 139);
      const treeLine = smoothstep(y, 414, 896);
      const h = (5 + 2 * high + random() ** 1.23 * 14 + 8 * cover + 3 * climate) * (1 - treeLine * .47);
      const width = h * (random() < .157 - .11 * climate ? .21 : .37 + random() * .26);
      const root = smoothstep(climate + .41 * exposure - .21 * high, -.46, .85);
      const hue = shades[Math.min(5, Math.floor(3.5 * root + 2.5 * random()))];
      const dim = (.55 + .46 * random()) * (.76 + .28 * exposure);
      put(x, y - 1.61, z, h, width, hue, dim);
    }
  }
  // 分區內打散排序，低視點減少實例數時，各山谷仍保有林木。
  zones.forEach((data) => {
    for (let i = data.length - 9; i >= 9; i -= 9) {
      const j = Math.floor(random() * (1 + i / 9)) * 9;
      for (let k = 0; k < 9; k += 1) {
        const t = data[i + k];
        data[i + k] = data[j + k];
        data[j + k] = t;
      }
    }
    plant(data);
  });
  return forestShade(geo, shade);
}

export function forestShade(geo, shade) {
  const nPixels = Math.sqrt(shade.length);
  const tex = new THREE.DataTexture(shade, nPixels, nPixels, THREE.RedFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  releaseStaticPixels(tex);
  tex.needsUpdate = true;
  tex.userData.elevation = elevation(geo);
  return tex;
}
