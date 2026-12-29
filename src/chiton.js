import * as THREE from 'three';
import { sides, tau } from './peopleMesh.js';
import { fasten, mantle, shawl } from './drapery.js';
import marketGoods from './marketGoods.js';

export { default as textileGLSL } from './textile.js';

const { sin, cos, abs, max, min } = Math;
const color = (n) => new THREE.Color(n);
const brass = color(0xca9547);
const giltThread = brass.clone();
const bronze = color(0x845126);
const rawhide = color(0x59311f);
const hide = color(0x864e2d);
[rawhide, hide].forEach((material) => { material.surface = 14; });
[brass, bronze].forEach((material) => { material.surface = 9; });

export function costume(seed, passenger = false) {
  const female = !passenger && seed % 2 === 1;
  const range = [0xd4ba8e, 0x994537, 0xe4d8b9, 0xb5894d, 0x597377, 0xd9ccaf,
    0x9d7356, 0xcab293, 0x6c8289, 0xcd9656, 0xc5b898, 0x784539];
  const dyes = [0x435970, 0x632f34, 0x985441, 0x46594d, 0x673b43, 0x355956, 0x60432f];
  const skins = [0xb17656, 0xd49a72, 0xc48d6b, 0x925f45, 0x81533e, 0xc8906b];
  const locks = [0x2b211a, 0x40261b, 0x645347, 0x1d1714, 0x241915, 0x573d29];
  const type = passenger ? (seed % 3) * 2 : seed % 6;
  const id = seed % 12;
  const collection = Math.floor(seed / 12) % 4;
  const draped = [
    [1, 2, 3, 6, 7, 8, 9], [0, 3, 4, 5, 8, 11],
    [1, 2, 5, 6, 8, 9, 11], [0, 1, 4, 6, 7, 9],
  ][collection].includes(id);
  const length = female
    ? [.15, .296, .217, .166][(collection + (id >> 1)) % 4] + .022 * cos(seed * 3.72)
    : [.484, .544, .396, .579, .431, .333][(collection + (id >> 1)) % 6] + .023 * sin(seed);
  const style = {
    seed, female, type, passenger,
    base: color(range[id]),
    border: color(dyes[((seed % dyes.length) * 3 + 2) % dyes.length]),
    skin: color(skins[type]),
    hair: color(locks[type]),
    length,
    shoulder: (id + collection * 3) % 5 < 2 ? 1 : -1,
    sleeve: (id + collection) % 5,
    cut: (id * 7 + collection) % 4,
    mantle: draped && (!passenger || id % 3 === 0),
    wide: collection === 1 || seed % 3 === 1,
    shawl: !passenger && draped && (id + collection) % 4 !== 1,
    overfold: !passenger && !draped && (id + collection) % 3 !== 1,
    sash: id % 3 === collection % 3 || collection === 2,
    pouch: !passenger && !draped && (id + collection) % 3 !== 2,
    vase: !passenger && id === 10,
    basket: !passenger && (id === 1 || id === 7),
  };
  style.base.surface = 1;
  style.hair.surface = 2;
  style.skin.surface = 4;
  style.border.surface = 5;
  return style;
}

// 圓筒狀衣料在背後合縫。只複製接縫處的頂點，避免一個三角面跨越一整幅布的紋理。
// 同時保留原本的關節權重、染色和輪廓，讓接合處隨肢體移動。
function separateSeams(g, first) {
  const { indices, positions, colors, fabric, joints, weights, uv } = g;
  const copies = new Map();
  function duplicate(i) {
    if (copies.has(i)) return copies.get(i);
    const next = fabric.length;
    copies.set(i, next);
    for (let j = 0; j < 3; j += 1) {
      positions.push(positions[3 * i + j]);
      colors.push(colors[3 * i + j]);
    }
    for (let j = 0; j < 4; j += 1) {
      joints.push(joints[4 * i + j]);
      weights.push(weights[4 * i + j]);
    }
    fabric.push(fabric[i]);
    uv.push(uv[2 * i] + .99999, uv[2 * i + 1]);
    return next;
  }
  for (let j = first; j < indices.length; j += 3) {
    const a = uv[indices[j] * 2];
    const b = uv[indices[j + 1] * 2];
    const c = uv[indices[j + 2] * 2];
    const left = min(a, b, c);
    if (max(a, b, c) - left < .5) continue;
    if (left === a) indices[j] = duplicate(indices[j]);
    if (left === b) indices[j + 1] = duplicate(indices[j + 1]);
    if (left === c) indices[j + 2] = duplicate(indices[j + 2]);
  }
}

// 外衣的重疊下襬以同一片剖面向上回折。步行時布面的兩側分別追隨腿部，
// 正面在中線處平滑分配權重，避免跨步時出現一條堅硬的斜摺線。
function pleats(g, rows, style) {
  const { seed, female, base, border, length, cut } = style;
  const n = g.detail ? 90 : 16;
  const count = 9 + seed % 6;
  // 領襟從前身經過鎖骨折向內側。沿布面的展開長度量到領緣，
  // 以免同一段刺繡在翻面後重複，又在接回前身處拉長數十倍。
  const neckline = [-.054, -.035, -.016, -.006, 0, .005, .017, .032, .043,
    .047, .077, .108, .136, .164, .201, .246, .292, .34, .381, .426];
  const smooth = THREE.MathUtils.smoothstep;
  g.rings(rows, n, base, 0, (x, y, z, a, i, strength) => {
    const s = sin(a);
    const c = cos(a);
    const skirt = max(0, 1.025 - y);
    const q = y - length;
    const hips = smooth(skirt, .1, .44);
    const pinched = Math.exp(-((y - 1.066) ** 2) * 119);
    const collar = max(0, (y - 1.275) / .205);
    const front = max(c, 0);
    const gathered = collar * front + pinched * .38;
    const u = a + .138 * sin(y * 3.62 + 2 * a) + .068 * cos(4 * y + 3 * a + seed)
      + .113 * sin(3 * a + seed) * gathered;
    const p = u * count + seed + .45 * cos(7 * u - y * 9);
    const large = sin(p) * (.66 + .21 * cos(5 * a + 2 * seed));
    const pleat = large + .214 * sin(2 * p - y * 6 + seed) + .198 * cos(u * 28 + 3.48 * y);
    const ridge = .49 * cos(37 * y + 2.8 * sin(a * 4 + seed) + 4 * u)
      + .21 * cos(52 * y - 4.92 * a + seed);
    const chest = smooth(y, .956, 1.188);
    const shoulder = smooth(y, 1.312, 1.456);
    const shoulderSeam = shoulder * smooth(abs(s), .52, .976);
    // 由腰帶抽褶，肩外收平，剩餘布料在兩側腋下形成斜紋。
    const diagonal = (x * style.shoulder + .72 * y + .017 * sin(a * 6 + seed)) * 29;
    const shear = chest * (1 - shoulder) * sin(diagonal + seed + 1.38 * sin(y * 17 + seed));
    const tension = 1 - .41 * chest - .32 * shoulder;
    const fold = (pleat * tension + ridge * (.32 + pinched * .64) + .28 * shear)
      * strength * (1 - .8 * shoulderSeam);
    const facing = y > 1.465 && i >= rows.length - 9;
    const edge = q < .032 || facing;
    const lip = g.detail && (q > .016 && q < .023);
    const selvedge = (seed % 5 === 2 || cut === 3) && y > 1.026
      && abs(abs(s) - .64) < (cut === 3 ? .073 : .042);
    const tint = lip ? giltThread : (edge || selvedge ? border : base);
    const upper = smooth(y, 1.031, 1.235);
    const shade = .811 + .151 * pleat * tension + .093 * ridge + .054 * shear
      - .134 * pinched - .063 * shoulderSeam;
    const r = .016 * fold * (1 - .67 * Math.exp(-((y - 1.02) ** 2) * 370));
    let weight = [0, 1, upper];
    if (skirt > .027) {
      const leg = x < 0 ? 3 : 8;
      const cross = min(1, abs(s) * 1.72);
      const bend = smooth(skirt, .43, .809);
      // 裙面跨越兩腿的區段由骨盆承托，左右腿的影響在中線連續趨近零。
      const move = min(1, skirt * 5.8) * (.413 + .47 * cross) * smooth(abs(s), 0, .241);
      weight = [0, leg, move * (1 - bend), leg + 1, move * bend];
    }
    const hem = (.017 * sin(3 * u + seed) + .009 * cos(7 * a - seed)) * hips;
    const bust = female ? .035 * front * Math.exp(-((y - 1.294) ** 2) * 151)
      * (.69 + .39 * Math.exp(-((abs(x) - .07) ** 2) * 560)) : 0;
    const shift = female ? 1 - .105 * Math.exp(-((y - 1.147) ** 2) * 83) : 1;
    const vNeck = cut === 2 ? max(0, 1 - abs(s)) : front ** 2;
    const neck = collar * front * (.031 + (cut === 2 ? .067 : cut * .009) * vNeck);
    const tuck = .005 * sin(3 * u + seed) * pinched;
    // Let the turned edge sit on the clavicle. The outer embroidery still
    // follows the chest, while the return tucks below the neck on both sides.
    const facingWidth = neckline[rows.length - 1 - i] ?? 1.63 - y;
    const turn = g.detail ? 1 - smooth(facingWidth, -.019, .046) : 0;
    const collarEdge = (.028 - .019 * turn) * front * collar ** 3 * vNeck;
    // 背側領口沿斜方肌向上收，較寬的肩頸在側面多留織物。
    const rear = 1 - smooth(c, -.23, .39);
    const neckRise = rear * smooth(y, 1.367, 1.463) * (style.type === 2 ? .032 : .015);
    const drop = g.detail ? min(q, facingWidth) : q;
    const shoulderDrop = shoulderSeam * (.008 + .012 * smooth(abs(x), .115, .192));
    const lateral = turn * (.011 + .004 * abs(s));
    g.vertex((x + s * (r - lateral)) * shift, y + hem - neck + tuck + neckRise - shoulderDrop,
      (z + c * (r - .008 * turn)) * shift + bust + collarEdge - neckRise * .23, tint, weight,
      shade * (y < .23 ? .81 : 1), 2 + (a / tau + .5) % 1, drop, 1);
  });
}

function sleeves(g, style) {
  const { seed, sleeve, base, border, female } = style;
  sides.forEach((s, j) => {
    const arm = 6 + j * 5;
    const x = .195 * s;
    const hem = [1.198, 1.281, 1.163, 1.314, 1.239][sleeve] + .014 * sin(seed * 3.6 + j);
    const loose = sleeve === 2 || sleeve === 4;
    const cuff = (loose ? .075 : .064) * (female ? .937 : 1);
    const profile = [
      [hem, cuff - .007, cuff + .004, x], [hem + .002, cuff, cuff + .015, x],
      [hem + .015, cuff, cuff + .014, x], [hem + .019, cuff - .002, cuff + .012, x],
      [(hem + 1.348) * .5, .064, .077, x], [1.349, .063, .076, x],
      [1.373, .064, .078, x * .983], [1.391, .064, .078, x * .958],
      [1.409, .061, .075, x * .951], [1.422, .056, .068, x * .932],
      [1.438, .051, .061, x * .884], [1.449, .041, .054, x * .837],
      [1.454, .028, .039, x * .766], [1.456, .009, .014, x * .685],
    ];
    const rows = g.detail ? profile : profile.filter((_, i) => [1, 3, 5, 7, 10, 13].includes(i));
    if (g.detail) {
      rows.splice(10, 0, [1.431, .054, .065, x * .914]);
      rows.splice(12, 0, [1.444, .047, .058, x * .861]);
    }
    g.rings(rows, g.detail ? 32 : 9, base, arm, (px, y, z, a) => {
      const outer = s * sin(a);
      const creases = sin(a * 6 + seed + 5 * y) + .42 * sin(4 * a - 12 * y);
      const strength = .0046 * (loose ? 1.27 : 1) * (1 - .47 * THREE.MathUtils.smoothstep(y, 1.365, 1.415));
      const t = THREE.MathUtils.smoothstep(y - .014 * outer, 1.32, 1.431);
      const cap = THREE.MathUtils.smoothstep(y, 1.314, 1.436);
      const dy = -.008 * outer + .0037 * creases * (1 - .73 * cap) - .003 * cap;
      g.vertex(px + strength * sin(a) * creases, y + dy, z + strength * cos(a) * creases,
        y < hem + .018 && seed % 3 ? border : base, [arm, 1, t],
        .84 + creases * .11 - .13 * t, 3 + (a / tau + .5) % 1, y - hem, 1);
    });
    if (g.detail && (female || seed % 3 === 1) && !style.passenger) {
      const r = female ? .0245 : .028;
      const z = female ? .035 : .04;
      const wrist = seed % 3 === 1 ? bronze : brass;
      g.rings([[.856, r, z, x], [.859, r + .002, z + .002, x],
        [.873, r + .002, z + .002, x], [.875, r, z, x]], 18, wrist, arm + 1);
      if (seed % 3 === 0) g.rings([[.877, r, z, x], [.882, r + .001, z + .001, x]], 18, bronze, arm + 1);
    }
  });
}

// 依實際衣褶的前表面決定金鏈深度，張緊跨過凹處，兩端從領口後面收進去。
function necklace(g, style, clothStart) {
  const chain = [];
  const drop = style.cut === 2 ? .162 : .146;
  const { positions, indices } = g;
  for (let i = 0; i <= 40; i += 1) {
    const t = i / 20 - 1;
    const y = 1.456 - drop * (1 - t * t);
    const x = .085 * t;
    let z = .157 - .063 * t * t;
    for (let j = clothStart; j < indices.length; j += 3) {
      const a = indices[j] * 3;
      const b = indices[j + 1] * 3;
      const c = indices[j + 2] * 3;
      if (positions[a + 2] < z && positions[b + 2] < z && positions[c + 2] < z) continue;
      const dx = x - positions[a];
      const dy = y - positions[a + 1];
      const bx = positions[b] - positions[a];
      const by = positions[b + 1] - positions[a + 1];
      const cx = positions[c] - positions[a];
      const cy = positions[c + 1] - positions[a + 1];
      const det = bx * cy - by * cx;
      if (abs(det) < 1e-9) continue;
      const u = (dx * cy - dy * cx) / det;
      const v = (bx * dy - by * dx) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      z = max(z, positions[a + 2] * (1 - u - v) + positions[b + 2] * u + positions[c + 2] * v);
    }
    chain.push([x, y, z + .003, .0015]);
  }
  for (let k = 0; k < 4; k += 1) {
    for (let i = 1; i < chain.length - 1; i += 1) {
      chain[i][2] = max(chain[i][2], (chain[i - 1][2] + chain[i + 1][2]) / 2);
    }
  }
  chain.forEach(([x, y, z], index) => {
    if (index % 2 === 0) g.oval([x, y, z], [.0038, .0038, .0038], brass, 1);
  });
  const front = chain[20][2] + .003;
  chain.unshift([-.079, 1.467, .072, .0016], [-.081, 1.464, .091, .0015]);
  chain.push([.081, 1.464, .091, .0015], [.079, 1.467, .072, .0016]);
  g.cord(chain, bronze, 1);
  g.oval([0, 1.44 - drop, front], [.014, .02, .006], brass, 1, 15);
  g.oval([0, 1.44 - drop, front + .004], [.011, .017, .006], style.border, 1, 15);
}

// 內藏的肩峰與大腿隨關節折入衣內，保留裸露的小臂、膝蓋與小腿。
function insideClothes(g, length, seated) {
  const hidden = new Set();
  let sculpted = false;
  for (let i = 0; i < g.fabric.length; i += 1) {
    if (g.fabric[i] !== 4 && g.fabric[i] !== 3) continue;
    const index = i * 3;
    const joint = g.joints[i * 4];
    const y = g.positions[index + 1];
    // 沿用原本頸部頂點和法線，逐行往下延展至鎖骨、胸骨上緣。
    // 最上方與下顎共用的部分維持原位，最下方一直藏到內翻的領襟下方。
    if (joint === 2 && g.joints[i * 4 + 1] === 1 && y < 1.491) {
      const x = abs(g.positions[index]);
      const z = g.positions[index + 2];
      const t = THREE.MathUtils.smoothstep(1.491 - y, 0, .074);
      const front = THREE.MathUtils.smoothstep(z, -.037, .007);
      const shoulder = 1 - THREE.MathUtils.smoothstep(x, .072, .131);
      const base = t * front * shoulder;
      const h = y - .111 * base * t;
      const clavicle = Math.exp(-(((h - 1.425 - .268 * x) * 92) ** 2));
      const notch = Math.exp(-((x * 87) ** 2));
      // Widen the base of the neck into the trapezius before it disappears
      // under the tunic. The upper neck retains its original head weights.
      const flare = THREE.MathUtils.smoothstep(1.494 - y, 0, .047)
        * (1 - THREE.MathUtils.smoothstep(x, .062, .102));
      g.positions[index] *= 1 + .231 * base + .123 * flare;
      g.positions[index + 1] = h - .009 * t * (1 - shoulder);
      g.positions[index + 2] = z + base * (.062 + .003 * t + .006 * clavicle - .004 * notch)
        + .009 * flare * front;
      sculpted = true;
    }
    if ((joint === 6 || joint === 11) && y > 1.354) {
      const height = (y - 1.354) * .44;
      g.positions[index + 1] = 1.354 + height;
      g.positions[index] *= 1 - height;
    }
    if (!seated && (joint === 3 || joint === 4 || joint === 8 || joint === 9)
      && y > length + (length < .34 ? .056 : .087)) {
      hidden.add(i);
    }
  }
  if (!hidden.size) return sculpted;
  let end = 0;
  for (let i = 0; i < g.indices.length; i += 3) {
    const a = g.indices[i];
    const b = g.indices[i + 1];
    const c = g.indices[i + 2];
    if (hidden.has(a) && hidden.has(b) && hidden.has(c)) continue;
    g.indices[end] = a;
    g.indices[end + 1] = b;
    g.indices[end + 2] = c;
    end += 3;
  }
  g.indices.length = end;
  return sculpted;
}

export function garment(g, style, seated) {
  const { length, female, cut, wide, overfold } = style;
  if (!insideClothes(g, length, seated)) {
    g.rings([[1.314, .104, .078], [1.366, .112, .094], [1.406, .101, .088],
      [1.452, .097, .069], [1.479, .038, .041], [1.493, .021, .024]], 16, style.skin, 1);
  }
  const w = female ? .233 : .208;
  const d = female ? .241 : .193;
  const flare = wide ? .014 : 0;
  const rows = [];
  if (seated) {
    rows.push([.924, .177, .148], [.941, .172, .144], [.978, .164, .139]);
  } else {
    const hem = (y, a, t = 1) => [length + y, w + flare + a, d + a, 0, 0, t];
    rows.push(hem(0, -.005), hem(.002, 0), hem(.018, 0), hem(.024, 0), hem(.034, 0));
    const n = g.detail ? Math.ceil((.768 - length) * 17) : 2;
    for (let j = 1; j <= n; j += 1) {
      const t = j / n;
      const width = (w + flare) * (1 - t) + .201 * t;
      const depth = d * (1 - t) + .173 * t;
      rows.push([length + .034 + (.712 - length) * t, width, depth]);
    }
    if (overfold) {
      rows.push([.811, .193, .162], [.792, .209, .188],
        [.796, .216, .195], [.808, .214, .194], [.866, .207, .188]);
    } else rows.push([.83, .19, .163]);
    rows.push([.915, .182, .158], [.967, .163, .141]);
  }
  rows.push([1.002, .155, .132, 0, 0, .45], [1.031, .154, .126, 0, 0, .33],
    [1.045, .154, .129, 0, 0, .69], [1.05, .161, .135],
    [1.059, .169, .14], [1.081, .165, .142], [1.126, .156, .123],
    [1.171, .154, .121], [1.22, .152, .12], [1.258, .159, .126],
    [1.302, .17, .128], [1.348, .179, .121], [1.377, .188, .119],
    [1.409, .199, .113], [1.433, .186, .109], [1.451, .17, .102],
    [1.465, .127, .094, 0, 0, .37], [1.469, .123, .093, 0, 0, .32],
    [1.473, .109, .085, 0, 0, .26], [1.478, .093, .076, 0, 0, .22],
    [1.48, .081, .068, 0, 0, .162], [1.481, .078, .066, 0, 0, .151],
    [1.481, .075, .063, 0, 0, .13], [1.478, .071, .057, 0, 0, .11],
    [1.474, .057, .043, 0, 0, .084], [1.462, .041, .023, 0, 0, .06]);
  const silhouette = g.detail ? rows : rows.filter((_, i) => i === 0 || i === 4
    || i >= rows.length - 4 || (i > 4 && i % 3 === 0));
  const clothStart = g.indices.length;
  pleats(g, silhouette, { ...style, length: seated ? 0 : length });
  if (g.detail && female && cut !== 3 && !style.mantle) necklace(g, style, clothStart);
  fasten(g, style, seated);
  sleeves(g, style);
  if (style.mantle && (!seated || !wide)) mantle(g, style, seated);
  if (!seated && style.shawl) shawl(g, style);
  if (g.detail) separateSeams(g, clothStart);
  marketGoods(g, style);
}

export function sandals(g, s, foot) {
  const x = s * 0.093;
  g.rings([[0, 0.01, 0.05, x, 0.043], [0.004, 0.054, 0.137, x, 0.072],
    [0.019, 0.055, 0.139, x, 0.072], [0.023, 0.049, 0.128, x, 0.072]],
  g.detail ? 24 : 8, rawhide, foot);
  if (g.detail) {
    for (let i = 0; i < 2; i += 1) {
      const t = i * 0.042;
      g.cord([[-0.05, 0.015, 0.125 - t], [-0.048, 0.04, 0.122 - t],
        [-0.027, 0.063 + t * 0.29, 0.119 - t], [0.006, 0.069 + t * 0.34, 0.115 - t],
        [0.038, 0.057 + t * 0.21, 0.116 - t], [0.05, 0.018, 0.116 - t]]
        .map(([a, y, z]) => [x + a, y, z, 0.009]), hide, foot);
    }
    sides.forEach((q) => {
      g.cord([[x + q * 0.041, 0.018, -0.015, 0.006],
        [x + q * 0.039, 0.107, 0, 0.007], [x, 0.092, 0.059, 0.005],
        [x - q * 0.052, 0.024, 0.079, 0.007]], hide, foot);
    });
    g.rings([[0.116, 0.041, 0.048, x], [0.133, 0.042, 0.048, x]], 16, rawhide, foot - 1);
  }
}
