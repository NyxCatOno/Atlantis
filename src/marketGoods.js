import * as THREE from 'three';
import { sides, tau, sequence } from './peopleMesh.js';
import { basketX, basketZ, handleAt, bindings } from './basketGrip.js';

const { sin, cos } = Math;
const clay = new THREE.Color(0xb96642);
const slip = new THREE.Color(0x422118);
const cane = new THREE.Color(0xbc874d);
const twig = new THREE.Color(0x8c5b33);
const stem = new THREE.Color(0x644525);
const laurel = new THREE.Color(0x738136);
const lining = new THREE.Color(0x5d582f);
const rind = [0x919440, 0xa13c2e, 0xb7602a, 0x964937, 0x822820];
[clay, slip].forEach((color) => { color.surface = 11; });
[cane, twig].forEach((color) => { color.surface = 12; });

// 雙手托著有耳陶罐，陶器隨胸廓的呼吸和轉身移動。
function jar(g, seed) {
  const n = g.detail ? 44 : 12;
  const z = 0.252;
  const shape = [
    [0.916, 0.004], [0.917, 0.05], [0.944, 0.053], [0.962, 0.041],
    [0.993, 0.063], [1.055, 0.09], [1.104, 0.101], [1.126, 0.106],
    [1.141, 0.108], [1.181, 0.102], [1.192, 0.093], [1.225, 0.064],
    [1.237, 0.051], [1.286, 0.047], [1.289, 0.059], [1.302, 0.061],
    [1.305, 0.046], [1.265, 0.039], [1.235, 0.001],
  ];
  g.rings(shape.map(([y, r]) => [y, r, r, 0, z]), n, clay, 1, (x, y, pz, a, i) => {
    const light = i > 16 ? 0.09 : 0.83 + 0.16 * cos(a) + 0.044 * sin(i * 7 + seed);
    g.vertex(x, y, pz, i >= 14 ? slip : clay, 1, light);
  });
  sides.forEach((s) => {
    const section = [[.095, 1.125], [.136, 1.147], [.146, 1.184], [.14, 1.233],
      [.112, 1.263], [.086, 1.273], [.042, 1.26]].map(([x, y]) => new THREE.Vector2(x, y));
    const handle = g.detail ? new THREE.SplineCurve(section).getPoints(22) : section;
    g.cord(handle.map(({ x, y }) => [s * x, y, z - .032 * sin((y - 1.125) * 21.1), .009]),
      slip, 1, g.detail ? 9 : 4);
  });
}

// 果皮有輕微的縱向瓜瓣，頂端內陷，果梗固定在同一個局部座標。
function apple(g, x, y, z, radius, color, phase, fresh) {
  const n = 10;
  const tilt = .13 * sin(phase * 4);
  const high = radius * (.91 + .096 * cos(phase * 5));
  const layers = [[-.78, .06], [-.71, .52], [-.51, .78], [-.15, .94], [.29, 1],
    [.64, .84], [.79, .56], [.83, .34], [.63, .14], [.56, .002]];
  layers.forEach(([h, r], j) => {
    const first = g.positions.length / 3;
    for (let i = 0; i < n; i += 1) {
      const a = tau * i / n;
      const t = sin(5 * a + phase);
      const w = r * radius * (1 + .038 * t + .022 * cos(3 * a));
      const light = (.67 + .42 * h) * (j > 7 ? .49 : 1) * (1 + .17 * sin(a + phase));
      g.vertex(x + sin(a) * w + tilt * high * h, y + high * (h + .042 * t * r),
        z + cos(a) * w, color, 15, light);
    }
    if (j > 0) g.band(first - n, n);
  });
  const top = x + tilt * high * .59;
  g.cord([[top, y + high * .54, z, .0018], [top + tilt * .016, y + high * .91, z, .0014],
    [top + tilt * .028, y + high * 1.07, z + .003, .001]], stem, 15, 4);
  if (!fresh) return;
  const s = sin(phase * 3.7);
  const c = cos(phase * 3.7);
  for (let j = 0; j <= 5; j += 1) {
    const t = j / 5;
    const fold = sin(t * Math.PI);
    const start = g.fabric.length;
    for (const k of [-1, 0, 1]) {
      const w = k * .0061 * fold;
      g.vertex(top + tilt * .018 + s * .028 * t + c * w,
        y + high * .94 + .007 * fold + .003 * t + .002 * fold * Math.abs(k),
        z + .001 + c * .028 * t - s * w, laurel, 15, k ? .62 + .18 * k : 1.39);
    }
    if (j) g.band(start - 3, 3, false);
  }
}

// 摘果時放在籃內的葉層承住果堆。葉尖在口沿內側翻出，陰面貼著編籃。
function basketBed(g, x, z, seed) {
  g.rings([[.548, .111, .142, x, z, .37], [.576, .114, .144, x, z, .56],
    [.586, .085, .11, x, z, .56], [.61, .021, .024, x, z, .32],
    [.614, .0001, .0001, x, z, .35]], 24, lining, 15);
  for (let i = 0; i < 23; i += 1) {
    const angle = i * tau / 23 + .079 * sin(21 * i + seed);
    const rise = .017 + .012 * cos(5.78 * i + seed);
    for (let j = 0; j <= 6; j += 1) {
      const start = g.fabric.length;
      const t = j / 6;
      for (const k of [-1, 0, 1]) {
        const a = angle + .49 * t + k * .126 * sin(Math.PI * t);
        const r = .735 + .267 * t;
        const h = .579 + rise * t * t + .0046 * Math.abs(k) * sin(Math.PI * t);
        g.vertex(x + .115 * r * sin(a), h, z + .144 * r * cos(a), i % 4 ? laurel : lining,
          15, (.36 + .56 * t) * (k ? .69 + .22 * k : 1.22));
      }
      if (j) g.band(start - 3, 3, false);
    }
  }
}

function basket(g, seed) {
  const n = g.detail ? 40 : 10;
  const x = basketX;
  const z = basketZ;
  const arc = g.detail ? 38 : 16;
  const handle = Array.from({ length: arc + 1 }, (_, i) => [...handleAt(Math.PI * i / arc), .009]);
  g.cord(handle, twig, 15, g.detail ? 8 : 4);
  g.rings([[0.426, 0.007, 0.007, x, z], [0.43, 0.094, 0.108, x, z, 0.58],
    [0.548, 0.121, 0.151, x, z], [0.587, 0.123, 0.153, x, z],
    [0.589, 0.115, 0.149, x, z], [0.55, 0.111, 0.136, x, z, 0.52],
    [0.541, 0.007, 0.007, x, z, 0.31]], n, twig, 15);
  if (g.detail) {
    bindings(g, cane, twig);
    for (let j = 0; j < n; j += 1) {
      const a = tau * j / n;
      // 直篾剖成扁條，邊緣收回橫編下方。
      for (let i = 0; i < 17; i += 1) {
        const t = i / 16;
        const r = .098 + .03 * (t * (2 - t)) ** .88;
        const weave = (i + j) % 2 === 0 ? -.0018 : .0049;
        const start = g.fabric.length;
        for (const edge of [-1, 0, 1]) {
          const yaw = a + edge * .031;
          const lift = weave + (edge ? -.0008 : .0024);
          g.vertex(x + sin(yaw) * (r + lift), .432 + .155 * t,
            z + cos(yaw) * (r * 1.22 + lift), j % 4 ? cane : twig, 15,
            (.87 + .16 * cos(a * 5)) * (edge ? .73 : 1.11));
        }
        if (i) g.band(start - 3, 3, false);
      }
    }
    for (let i = 0; i < 17; i += 1) {
      const t = i / 16;
      const r = 0.098 + 0.03 * (t * (2 - t)) ** 0.88;
      const segments = i === 16 ? n * 2 : n;
      const row = Array.from({ length: segments + 1 }, (_, j) => {
        const a = tau * j / segments;
        const weave = i === 16 ? .0007 * sin(7 * a) : .002 * cos((i + j) * Math.PI);
        return [x + sin(a) * (r + weave), 0.432 + 0.155 * t + .0012 * cos(a * 5 + t),
          z + cos(a) * (r * 1.22 + weave), i === 16 ? .0076 : .0048,
          0.77 + 0.2 * sin(j * 21.3 + t)];
      });
      g.cord(row, i % 5 === 0 ? twig : cane, 15, 5);
    }
    basketBed(g, x, z, seed);
  }
  const rng = sequence(seed * 255);
  const center = new THREE.Vector3();
  const point = new THREE.Vector3();
  const tilt = new THREE.Euler();
  const turn = new THREE.Quaternion();
  for (let i = 0; i < 24; i += 1) {
    const a = i * 2.399 + seed * .31;
    const r = Math.sqrt(i / 24);
    const radius = 0.021 + rng() * 0.007;
    const fruit = new THREE.Color(rind[Math.floor(rng() * rind.length)])
      .offsetHSL(.026 * rng() - .011, 0, .055 * rng());
    fruit.surface = 13;
    const px = x + .093 * r * sin(a);
    const py = .626 - .037 * r + .005 * rng();
    const pz = z + .126 * r * cos(a);
    if (g.detail) {
      const first = g.positions.length;
      apple(g, px, py, pz, radius, fruit, a, (seed + i) % 4 === 0);
      // 果實、梗和葉片一起轉，避免籃裡每一顆的凹窩都朝上。
      center.set(px, py, pz);
      tilt.set(.57 * sin(a * 2.71), 0, .47 * cos(a * 1.84));
      turn.setFromEuler(tilt);
      for (let j = first; j < g.positions.length; j += 3) {
        point.fromArray(g.positions, j).sub(center).applyQuaternion(turn).add(center);
        point.toArray(g.positions, j);
      }
    } else g.oval([px, py, pz], [radius, radius * .91, radius], fruit, 15, 5, 3);
  }
}

export default function marketGoods(g, style) {
  if (style.vase) jar(g, style.seed);
  if (style.basket) basket(g, style.seed);
}
