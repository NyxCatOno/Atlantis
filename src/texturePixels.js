import { MathUtils } from 'three';
import seeded from './seeded.js';
import spindrift from './spindrift.js';

// Worker 和同步路徑共用同一份計算。只處理像素，不在 Worker 建立材質或 WebGL 資源。

// 每列波紋在整張貼圖上恰為整數個週期，讓邊緣能無縫銜接。
export const windSize = 512;
export function wind() {
  const size = windSize;
  const mask = size - 1;
  const data = new Uint8Array(size * size * 4);
  const dx = new Float32Array(size * size);
  const dz = new Float32Array(size * size);
  const rnd = seeded(386);
  const sin = new Float32Array(size);
  for (let i = 0; i < size; i += 1) sin[i] = Math.sin(2 * Math.PI * i / size);
  for (let wave = 0; wave < 82; wave += 1) {
    const waveNumber = Math.round(3 + Math.pow(rnd(), 2) * 93);
    const phase = Math.floor(rnd() * size);
    const direction = rnd() * 2.3 - 1.45;
    const x = Math.round(Math.cos(direction) * waveNumber);
    const z = Math.round(Math.sin(direction) * waveNumber);
    const amp = (.25 + (rnd() * .75)) / Math.pow(waveNumber, .19);
    const ax = amp * x / waveNumber;
    const az = amp * z / waveNumber;
    for (let j = 0; j < size; j += 1) {
      let s = phase + (z * j);
      const row = j * size;
      for (let i = 0; i < size; i += 1) {
        const k = row + i;
        const sv = sin[s & mask];
        dx[k] += sv * ax;
        dz[k] += sv * az;
        s += x;
      }
    }
  }
  for (let i = 0; i < dx.length; i += 1) {
    const x = dx[i];
    const z = dz[i];
    const n = 126 / Math.sqrt(x * x + z * z + 25);
    const q = i << 2;
    data[q] = 128 + x * n;
    data[q + 1] = 128 + z * n;
    data[q + 2] = 128 + 5 * n;
  }
  spindrift(data, size, seeded(712));
  return data;
}

// 用實際枝葉網格從四個方位及上方烘焙，輸出樹冠法線、葉片受光與覆蓋率。
// 相鄰方向可以混合，旋轉視角時，露出的枝條跟隨樹木本身的朝向。
export function foliageAtlas({ trees, leaves }) {
  const side = 128;
  const width = side * 8;
  const image = new Uint8Array(width * side * 5 * 4);
  const zBuffer = new Float32Array(side * side);
  const { width: n, data: leaf } = leaves;
  // Estimate how much of the sky around each visible leaf is blocked by
  // neighbouring branches. Keep these short- and long-range gradients in
  // the atlas itself so distant hills need no additional sampler or draw.
  function shelter(base, overhead, narrow) {
    const reach = overhead ? 13 : 6;
    const lift = narrow && !overhead ? 2 : 1;
    for (let y = 1; y < side - 1; y += 1) {
      for (let x = 1; x < side - 1; x += 1) {
        const q = (base + y * width + x) * 4;
        if (image[q + 2] <= 12) continue;
        const k = y * side + x;
        const depth = zBuffer[k];
        let occlusion = 0;
        let dx = 0;
        let dy = 0;
        for (let step = 3; step <= 9; step += 6) {
          const scale = reach * (step === 3 ? 1 : .51);
          const left = x < step ? 0 : MathUtils.clamp((zBuffer[k - step] - depth) * scale, 0, 1);
          const right = x + step >= side ? 0 : MathUtils.clamp((zBuffer[k + step] - depth) * scale, 0, 1);
          const row = step * side;
          const down = y < step ? 0 : MathUtils.clamp((zBuffer[k - row] - depth) * scale / lift, 0, 1);
          const up = y + step >= side ? 0 : MathUtils.clamp((zBuffer[k + row] - depth) * scale / lift, 0, 1);
          dx += left - right;
          dy += down - up;
          occlusion += left + right + down + up;
        }
        image[q] = MathUtils.clamp(image[q] + dx * 21, 2, 253);
        image[q + 1] = MathUtils.clamp(image[q + 1] + dy * 21, 2, 253);
        image[q + 2] = MathUtils.clamp(image[q + 2] * (1.13 - .079 * occlusion), 42, 255);
      }
    }
  }

  let vx = new Float32Array(0);
  let vy = new Float32Array(0);
  let vd = new Float32Array(0);
  let vnx = new Float32Array(0);
  let vny = new Float32Array(0);
  let vu = new Float32Array(0);
  let vv = new Float32Array(0);
  let vl = new Float32Array(0);

  function project(geometry, kind, view) {
    const { posArr, normArr, lightArr, uvArr, faces } = geometry;
    const count = posArr.length / 3;
    if (vx.length < count) {
      vx = new Float32Array(count);
      vy = new Float32Array(count);
      vd = new Float32Array(count);
      vnx = new Float32Array(count);
      vny = new Float32Array(count);
      vu = new Float32Array(count);
      vv = new Float32Array(count);
      vl = new Float32Array(count);
    }
    const overhead = view === 4;
    const angle = view * Math.PI / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const narrow = kind >= 5;
    const nyScale = narrow ? .15 : .44;
    const halfSide = side * .5;
    const base = kind * side + view * width * side;
    zBuffer.fill(-Infinity);
    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      const i2 = i * 2;
      const x = posArr[i3];
      const y = posArr[i3 + 1];
      const z = posArr[i3 + 2];
      const nx = normArr[i3];
      const ny = normArr[i3 + 1] * nyScale;
      const nz = normArr[i3 + 2];
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      vx[i] = (x * c - z * s + 1) * halfSide;
      vy[i] = (overhead ? .5 - z * .5 : y) * side;
      vd[i] = overhead ? y : x * s + z * c;
      vnx[i] = (nx * c - nz * s) * invLen;
      vny[i] = (overhead ? -nz : ny) * invLen;
      vu[i] = uvArr[i2];
      vv[i] = uvArr[i2 + 1];
      vl[i] = lightArr[i];
    }
    const invSide = 1 / side;
    for (let k = 0; k < faces.length; k += 3) {
      const ia = faces[k];
      const ib = faces[k + 1];
      const id = faces[k + 2];
      const ax = vx[ia];
      const ay = vy[ia];
      const bx = vx[ib];
      const by = vy[ib];
      const dx = vx[id];
      const dy = vy[id];
      const ex = bx - ax;
      const ey = by - ay;
      const fx = dx - ax;
      const fy = dy - ay;
      const area = ex * fy - ey * fx;
      if (area > -.01 && area < .01) continue;
      const invArea = 1 / area;
      const x0 = Math.max(1, Math.floor(Math.min(ax, bx, dx)));
      const x1 = Math.min(side - 2, Math.ceil(Math.max(ax, bx, dx)));
      const y0 = Math.max(1, Math.floor(Math.min(ay, by, dy)));
      const y1 = Math.min(side - 2, Math.ceil(Math.max(ay, by, dy)));
      const ad = vd[ia]; const bd = vd[ib]; const dd = vd[id];
      const au = vu[ia]; const bu = vu[ib]; const du = vu[id];
      const av = vv[ia]; const bv = vv[ib]; const dv = vv[id];
      const anx = vnx[ia]; const bnx = vnx[ib]; const dnx = vnx[id];
      const any = vny[ia]; const bny = vny[ib]; const dny = vny[id];
      const al = vl[ia]; const bl = vl[ib]; const dl = vl[id];
      const wood = al < 0;
      const duX = fy * invArea;
      const dvX = -ey * invArea;
      for (let j = y0; j <= y1; j += 1) {
        const y = j + .5 - ay;
        const rowZ = j * side;
        const rowImg = base + j * width;
        const liftJ = .071 * (j * invSide);
        let u = ((x0 + .5 - ax) * fy - y * fx) * invArea;
        let v = (ex * y - ey * (x0 + .5 - ax)) * invArea;
        for (let i = x0; i <= x1; i += 1, u += duX, v += dvX) {
          const w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const z = ad * w + bd * u + dd * v;
          const k0 = rowZ + i;
          if (z <= zBuffer[k0]) continue;
          const px = Math.floor((w * au + u * bu + v * du) * n);
          const py = Math.floor((w * av + u * bv + v * dv) * n);
          const r = (py * n + px) << 2;
          if (!wood && !leaf[r + 3]) continue;
          zBuffer[k0] = z;
          const q = (rowImg + i) << 2;
          const occ = overhead ? .54 + z * .61 : .713 + .313 * z + liftJ;
          const nxVal = anx * w + bnx * u + dnx * v;
          const nyVal = any * w + bny * u + dny * v;
          const rVal = 128 + nxVal * 105 + (leaf[r] - 128) * .36;
          const gVal = 128 + nyVal * 105 + (leaf[r + 1] - 128) * .36;
          image[q] = rVal < 2 ? 2 : rVal > 253 ? 253 : rVal;
          image[q + 1] = gVal < 2 ? 2 : gVal > 253 ? 253 : gVal;
          if (wood) {
            image[q + 2] = 12;
          } else {
            const bVal = leaf[r + 2] * occ * (al * w + bl * u + dl * v);
            image[q + 2] = bVal < 43 ? 43 : bVal > 255 ? 255 : bVal;
          }
          image[q + 3] = 255;
        }
      }
    }
    shelter(base, overhead, narrow);
  }
  trees.forEach((geometry, kind) => {
    for (let j = 0; j < 5; j += 1) project(geometry, kind, j);
  });
  return { data: image, width, height: 5 * side };
}

// 只展開外港寬 410 公尺的街區。記下各宅院與樹園的實際朝向，遠景依螢幕尺寸
// 過濾。圖層分別表示屋腳遮蔽、樹下覆土、道路及街區密度，不佔用額外的材質取樣器。
const start = 1350;
const end = 1760;
const tau = 2 * Math.PI;
const width = 4096;
const height = 256;
const pitch = (end - start) / height;
export const harborGrid = { start, width, height, pitch };

// 由既有商路的距離與聚落密度決定碎石路面和荒地的範圍。寬闊地物每四格求值，
// 插值時首尾共享一個節點，避免沿南側運河出現筆直的斷口。
export function tradeRoads(landUse) {
  const data = new Uint8Array(4 * width * height);
  const stride = 4;
  const cols = width / stride + 1;
  let before;
  for (let j = 0; j <= height; j += stride) {
    const r = start + (j + .5) * pitch;
    const row = new Float32Array(2 * cols);
    for (let i = 0; i < cols - 1; i += 1) {
      const a = (i * stride + .5) * tau / width;
      const { street, density } = landUse(r * Math.sin(a), r * Math.cos(a));
      row[2 * i] = Math.min(1, street / 38);
      row[2 * i + 1] = density;
    }
    row.set(row.subarray(0, 2), row.length - 2);
    if (before) {
      for (let y = 0; y < stride; y += 1) {
        const v = y / stride;
        for (let i = 0; i < width; i += 1) {
          const left = 2 * Math.floor(i / stride);
          const u = (i % stride) / stride;
          const k = 4 * ((j + y - stride) * width + i);
          for (let channel = 0; channel < 2; channel += 1) {
            const p = left + channel;
            const a = before[p] + u * (before[p + 2] - before[p]);
            const b = row[p] + u * (row[p + 2] - row[p]);
            data[k + 2 + channel] = 255 * (a + (b - a) * v);
          }
        }
      }
    }
    before = row;
  }
  return data;
}

// 繪製完筆觸後接續原亂數序列，保留陶土顆粒與條紋的落點。
export function weatherSlip(data, seed) {
  const rng = seeded(seed);
  const pixels = data.data;
  for (let y = 0; y < data.height; y += 1) {
    const streak = rng() * .06 + Math.sin(y * .43) * .018;
    for (let x = 0; x < data.width; x += 1) {
      const i = 4 * (y * data.width + x);
      const clay = .894 + rng() * .14 + streak + .036 * Math.sin(.031 * x + .08 * y);
      const grit = rng() > 0.992 ? rng() * 135 - 48 : 0;
      for (let c = 0; c < 3; c += 1) pixels[i + c] = pixels[i + c] * clay + grit;
    }
  }
  return data;
}
