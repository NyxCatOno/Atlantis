import * as THREE from 'three';
import { sides, tau } from './peopleMesh.js';

const { sin, cos, PI, max, min } = Math;
const { smoothstep, lerp } = THREE.MathUtils;
const hide = [0x9e5931, 0x895038, 0x63341d, 0xac7045, 0x723e2a].map((value) => {
  const color = new THREE.Color(value);
  color.surface = 14;
  return color;
});
const pin = new THREE.Color(0xc8904c);
pin.surface = 9;

// 由掃描模型的三角面求精確切面。前掌沿 Z 軸取樣，踝帶沿 Y 軸取樣。
function slice(g, first, end, axis, level) {
  const { indices: ix, positions: p } = g;
  const points = [];
  for (let i = first; i < end; i += 3) {
    let a = ix[i + 2] * 3;
    for (let j = 0; j < 3; j += 1) {
      const b = ix[i + j] * 3;
      if ((p[a + axis] < level) !== (p[b + axis] < level)) {
        const t = (level - p[a + axis]) / (p[b + axis] - p[a + axis]);
        const height = lerp(p[a + 3 - axis], p[b + 3 - axis], t);
        // 足背切面沿垂直方向也會切到膝蓋，只取踝以下。
        if (axis !== 2 || height < .104) points.push([lerp(p[a], p[b], t), height]);
      }
      a = b;
    }
  }
  return points;
}

// 將皮革包在截面的外切線上。前掌皮帶只走上半圈，兩端埋進鞋底。
function wrap(points, margin, n, open = false) {
  const xs = points.map(([x]) => x);
  const low = min(...xs);
  const high = max(...xs);
  const x0 = (low + high) / 2;
  const ys = points.map(([, y]) => y);
  const y0 = open ? .015 : (min(...ys) + max(...ys)) / 2;
  const aspect = open ? 1 : (high - low) / (max(...ys) - min(...ys));
  if (open) points.push([low, y0], [high, y0]);
  const planes = Array.from({ length: 32 }, (_, i) => {
    const dx = sin(i * tau / 32);
    const dy = cos(i * tau / 32);
    let extent = 0;
    for (const [x, y] of points) extent = max(extent, dx * (x - x0) + dy * (y - y0));
    return [dx, dy, extent + margin];
  });
  return Array.from({ length: n + Number(open) }, (_, i) => {
    const angle = open ? (i / n - .5) * PI : i * tau / n;
    // 長而窄的鞋底在鞋尖和後跟保留足夠的取樣密度。
    const x = sin(angle) * aspect;
    const y = cos(angle);
    let r = Infinity;
    for (const [dx, dy, extent] of planes) {
      const dot = x * dx + y * dy;
      if (dot > .001) r = min(r, extent / dot);
    }
    return [x0 + x * r, y0 + y * r];
  });
}

function outsole(g, outline, foot, leather, compact) {
  const n = outline.length;
  const dx = (outline[n / 4][0] + outline[3 * n / 4][0]) / 2;
  const dz = (outline[0][1] + outline[n / 2][1]) / 2;
  // 下層耐磨皮、夾層、皮面向內折邊。沿前掌與後跟受力帶保留完整接地面。
  const layers = compact ? [
    [0, .95, .98, .36], [.003, 1, 1, .53], [.009, .98, .992, .42],
    [.016, .996, .999, .91], [.018, .93, .967, .81],
  ] : [
    [0, .95, .98, .36], [.002, 1, 1, .53], [.008, 1, 1, .65],
    [.009, .98, .992, .42], [.011, 1, 1, 1.07], [.016, .996, .999, .91],
    [.018, .957, .982, .98], [.018, .885, .944, .53],
  ];
  const first = g.positions.length / 3;
  layers.forEach(([y, width, length, light], i) => {
    outline.forEach(([x, z], j) => {
      const edge = 1 + .06 * sin(j * .71) + .03 * cos(j * 4.3);
      g.vertex(lerp(dx, x, width), y, lerp(dz, z, length), leather, foot, light * edge);
    });
    if (i) g.band(first + (i - 1) * n, n);
  });
  const last = first + (layers.length - 1) * n;
  const bottom = g.vertex(dx, 0, dz, leather, foot, .22);
  const top = g.vertex(dx, .018, dz, leather, foot, .37);
  for (let j = 0; j < n; j += 1) {
    const k = (j + 1) % n;
    g.indices.push(bottom, first + k, first + j, top, last + j, last + k);
  }
}

const bevel = [[-1, .001, .56], [-.87, .0036, 1.11], [-.67, .004, .85],
  [.67, .004, .94], [.87, .0036, 1.13], [1, .001, .64]];

export default function streetSandals(g, style, side, foot, first, start) {
  const end = g.indices.length;
  const sole = [];
  // 原始腳底約在 39 mm。只把跟骨和前掌的肉墊放到 18 mm 厚的皮革上，
  // 讓足弓保留起伏，往小腿漸變到零。船員有獨立的甲板校正，不走這一步。
  for (let j = first; j < g.positions.length; j += 3) {
    const h = g.positions[j + 1];
    if (h > .157) continue;
    const z = g.positions[j + 2];
    const y = max(.0165, h - .023 * (1 - smoothstep(h, .058, .152)));
    g.positions[j + 1] = y;
    // 上方的脛骨只帶動踝部，足背和上方的皮帶隨同一塊足骨轉動。
    const idx = j / 3 * 4 + 1;
    const tension = smoothstep(z, .024, .061) * (1 - smoothstep(h, .104, .145));
    g.weights[idx] = lerp(g.weights[idx], 1, tension);
    if (y < .055) sole.push([g.positions[j], z]);
    const shade = .53 + .47 * smoothstep(y, .017, .041);
    for (let k = 0; k < 3; k += 1) g.colors[j + k] *= shade;
  }
  const leather = hide[style.seed % hide.length];
  const strap = hide[(style.seed * 7 + 1) % hide.length];
  // 同時有編籃與披巾的造型已接近 16 位元索引上限，只減少摺邊的細分數。
  const compact = style.basket && style.shawl;
  const profile = compact ? [bevel[0], bevel[2], bevel[3], bevel[5]] : bevel;
  const outline = wrap(sole, .007, compact ? 20 : 40);
  outsole(g, outline, foot, leather, compact);
  const toe = outline[0][1];
  const heel = outline[outline.length / 2][1];
  const band = (axis, level, width, n, open) => {
    let center;
    profile.forEach(([offset, rise, shade], i) => {
      const location = level + offset * width;
      const line = wrap(slice(g, start, end, axis, location), rise, n, open);
      if (i === 2) center = line;
      const joint = open ? foot : [foot - 1, foot, 1 - smoothstep(location, .039, .142)];
      const base = g.positions.length / 3;
      line.forEach(([x, h], j) => {
        const y = open ? h : location;
        const z = open ? location : h;
        g.vertex(x, y, z, strap, joint, shade * (.65 + .35 * smoothstep(y, .019, .049)),
          .008 + j * (open ? .198 : .284) / n, offset);
      });
      if (i) g.band(base - line.length, line.length, !open);
    });
    return center;
  };
  const breadth = .009 + .0018 * (style.seed % 3);
  const arch = compact ? 12 : 18;
  band(2, .62 * toe, breadth, arch, true);
  band(2, .439 * toe, .0125 - .00085 * (style.seed % 3), arch, true);
  const ankle = band(1, .112, .009, compact ? 16 : 24, false);
  const fastening = [foot - 1, foot, .229];
  sides.forEach((s) => {
    const [x, z] = ankle[s === 1 ? ankle.length / 4 : 3 * ankle.length / 4];
    const at = heel * .38;
    let base = 0;
    let error = Infinity;
    outline.forEach(([a, b]) => {
      if (s * (a - side * .093) < 0 || Math.abs(at - b) >= error) return;
      base = a;
      error = Math.abs(at - b);
    });
    const anchor = base - s * .006;
    const bottom = g.positions.length / 3;
    const steps = compact ? 2 : 4;
    for (let j = 0; j <= steps; j += 1) {
      const t = j / steps;
      const joint = [foot - 1, foot, 1 - .771 * smoothstep(t, .26, 1)];
      const mid = lerp(anchor, x, t) + s * (.001 + .0017 * sin(PI * t) - .0031 * t);
      profile.forEach(([u, rise, light]) => {
        g.vertex(mid + rise * s, .014 + .103 * t, lerp(at, z, t) + .008 * u, strap, joint, light, .008 + .103 * t, u);
      });
      if (j) g.band(bottom + (j - 1) * profile.length, profile.length, false);
    }
    if (s !== side) return;
    const outer = x + s * .004;
    const divisions = compact ? 14 : 20;
    const buckle = Array.from({ length: divisions + 1 }, (_, j) => {
      const a = j * tau / divisions;
      return [outer, .112 + .0107 * sin(a), z + .012 * cos(a), .0017];
    });
    g.cord(buckle, pin, fastening, compact ? 3 : 5);
    g.cord([[outer, .112, z - .012, .0014], [outer + s * .001, .112, z + .012, .0015]],
      pin, fastening, compact ? 3 : 5);
    g.oval([anchor + s * .006, .025, at], [.0026, .0033, .0033], pin, foot,
      compact ? 4 : 7, compact ? 2 : 4);
  });
  return { toe, heel };
}
