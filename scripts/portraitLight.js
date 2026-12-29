// node scripts/portraitLight.js
// 將 96 個方向的可見度積分到臉部頂點。服裝、手勢和視角會改變，故不烘進頭部。
import { readFileSync, writeFileSync } from 'node:fs';
import { costume } from '../src/chiton.js';
import { outlines, portrait } from '../src/people.js';
import { Figure } from '../src/peopleMesh.js';

const size = 448;
const samples = 96;
const scale = size / 0.46;
const depth = new Float32Array(size * size);
const { ceil, floor, max, min, abs, round } = Math;
const buffer = (name) => Uint8Array.from(readFileSync(new URL('../src/' + name, import.meta.url))).buffer;
const shapes = outlines(buffer('people.bin'), buffer('visages.bin'));

function raster(x, y, z, order) {
  depth.fill(-1);
  for (let i = 0; i < order.length; i += 3) {
    const a = order[i];
    const b = order[i + 1];
    const c = order[i + 2];
    const dx = x[b] - x[a];
    const dy = y[b] - y[a];
    const ex = x[c] - x[a];
    const ey = y[c] - y[a];
    const area = dx * ey - dy * ex;
    if (abs(area) < 0.005) continue;
    const left = max(0, ceil(min(x[a], x[b], x[c])));
    const right = min(size - 1, floor(max(x[a], x[b], x[c])));
    const low = max(0, ceil(min(y[a], y[b], y[c])));
    const high = min(size - 1, floor(max(y[a], y[b], y[c])));
    for (let v = low; v <= high; v += 1) {
      for (let u = left; u <= right; u += 1) {
        const r = ((u - x[a]) * ey - (v - y[a]) * ex) / area;
        const t = ((v - y[a]) * dx - (u - x[a]) * dy) / area;
        if (r < 0 || t < 0 || r + t > 1) continue;
        const k = v * size + u;
        depth[k] = max(depth[k], z[a] * (1 - r - t) + z[b] * r + z[c] * t);
      }
    }
  }
}

function exposure(seed, passenger = false) {
  const style = costume(seed, passenger);
  const count = shapes[style.type].face.points.length / 10;
  const head = new Figure(true);
  portrait(head, style, shapes);
  const mesh = head.finish();
  const p = mesh.attributes.position;
  const n = mesh.attributes.normal;
  const [x, y, z] = Array.from({ length: 3 }, () => new Float32Array(p.count));
  const blocked = new Float32Array(count);
  const total = new Float32Array(count);
  for (let s = 0; s < samples; s += 1) {
    const t = (s + 0.5) * 2 / samples - 1;
    const r = Math.sqrt(1 - t * t);
    const a = Math.cos(s * 2.39996323);
    const b = Math.sin(s * 2.39996323);
    for (let i = 0; i < p.count; i += 1) {
      const cx = p.getX(i);
      const cy = p.getY(i) - 1.605;
      const cz = p.getZ(i);
      const axis = cx * b + cz * a;
      x[i] = (cx * a - cz * b) * scale + size / 2;
      y[i] = (cy * r - axis * t) * scale + size / 2;
      z[i] = axis * r + cy * t;
    }
    raster(x, y, z, mesh.index.array);
    for (let i = 0; i < count; i += 1) {
      const cosine = n.getX(i) * b * r + n.getY(i) * t + n.getZ(i) * a * r;
      if (cosine <= 0) continue;
      const weight = cosine * (1 + 0.39 * t);
      const d = depth[round(y[i]) * size + round(x[i])] - z[i];
      if (d > 0.0013 / cosine) blocked[i] += weight * max(0, 1 - d / 0.168);
      total[i] += weight;
    }
  }
  // 以相鄰頂點平滑一次，降低自遮蔽的取樣顆粒，保留鼻孔與唇縫。
  const shade = Float32Array.from(blocked, (v, i) => v / max(1, total[i]));
  const values = shade.slice();
  const weights = new Float32Array(count).fill(1);
  const { order } = shapes[style.type].face;
  for (let i = 0; i < order.length; i += 1) {
    const a = order[i];
    const b = order[i % 3 === 2 ? i - 2 : i + 1];
    weights[a] += 0.165;
    values[a] += 0.165 * shade[b];
  }
  mesh.dispose();
  return Buffer.from(Uint8Array.from(values, (value, i) => round(value / weights[i] * 255)));
}

const table = Array.from({ length: 66 }, (_, i) => exposure(i % 48, i >= 48));
writeFileSync(new URL('../src/portraitShade.bin', import.meta.url), Buffer.concat(table));
