import * as THREE from 'three';
import { sides, tau } from './peopleMesh.js';

const { sin, cos } = Math;
const brass = new THREE.Color(0xd19c50);
const giltThread = brass.clone();
const bronze = new THREE.Color(0x875125);
const rawhide = new THREE.Color(0x58311d);
const leather = new THREE.Color(0x864c29);
const stitch = new THREE.Color(0xd5b589);
const smooth = THREE.MathUtils.smoothstep;
const enamel = [0x214947, 0x762e1d, 0x21323f, 0x5d2520].map((tint) => {
  const bead = new THREE.Color(tint);
  bead.surface = 10;
  return bead;
});
[rawhide, leather].forEach((material) => { material.surface = 14; });
[bronze, brass].forEach((material) => { material.surface = 9; });

// 以肩頭的衣料三角面估算針座高度和傾向，讓托座埋入褶縫，鑲石露在外側。
function mounting(g, x, y) {
  const { positions: p, indices } = g;
  const d = .014;
  const depth = [.061, .061, .061, .061, .061];
  const sample = [[x,y], [x-d,y], [x+d,y], [x,y-d], [x,y+d]];
  for (let i = indices.length - 3; i >= 0; i -= 3) {
    const a = indices[i] * 3;
    if (Math.abs(p[a] - x) > .069 || Math.abs(p[a+1]-y) > .061 || p[a+2] < .016) continue;
    if (g.uv[indices[i]*2] < 1.5) continue;
    const b = indices[i+1] * 3;
    const c = indices[i+2] * 3;
    const bx = p[b] - p[a];
    const by = p[b+1] - p[a+1];
    const cx = p[c] - p[a];
    const cy = p[c+1] - p[a+1];
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-9) continue;
    sample.forEach(([sx,sy], j) => {
      const u = ((sx-p[a])*cy - (sy-p[a+1])*cx) / det;
      const v = (bx*(sy-p[a+1]) - by*(sx-p[a])) / det;
      if (u < 0 || v < 0 || u + v > 1) return;
      depth[j] = Math.max(depth[j], (1-u-v)*p[a+2]+u*p[b+2]+v*p[c+2]);
    });
  }
  const dx = THREE.MathUtils.clamp((depth[2]-depth[1])/(2*d), -.68, .68);
  const dy = THREE.MathUtils.clamp((depth[4]-depth[3])/(2*d), -.8, .8);
  const z = Math.max(depth[0], ...sample.map(([sx,sy], j) =>
    depth[j] - dx*(sx-x) - dy*(sy-y) - .003));
  const normal = new THREE.Vector3(-dx, -dy, 1).normalize();
  const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  const start = p.length;
  const local = new THREE.Vector3();
  return () => {
    for (let i = start; i < p.length; i += 3) {
      local.fromArray(p, i).applyQuaternion(tilt);
      p[i] = local.x + x;
      p[i+1] = local.y + y;
      p[i+2] = local.z + z;
    }
  };
}

function fibula(g, side, seed) {
  const attach = mounting(g, .132 * side, 1.424);
  const rays = 8 + seed % 5;
  const glass = enamel[Math.floor(seed / 3) % enamel.length];
  g.oval([0, 0, 0], [.023, .022, .009], bronze, 1, 24, 10);
  g.oval([0, 0, .005], [.018, .018, .008], brass, 1, 24, 8);
  g.oval([0, 0, .011], [.008, .009, .006], glass, 1, 16, 8);
  function bezel(radius, depth, r) {
    const path = Array.from({ length: 41 }, (_, k) => {
      const a = k * tau / 40;
      return [radius * sin(a), radius * cos(a), depth, r];
    });
    g.cord(path, brass, 1, 5);
  }
  bezel(.008, .012, .0012);
  bezel(.019, .0064, .00125);
  for (let i = 0; i < rays; i += 1) {
    const a = i * tau / rays;
    g.oval([.014 * sin(a), .014 * cos(a), .0103],
      [.0021, .0021, .0022], i % 2 ? brass : bronze, 1, 8, 4);
  }
  g.cord([[0, 0, 0, .0016], [-side * .014, .018, .003, .0017],
    [-side * .021, .029, -.012, .0011]], brass, 1, 7);
  attach();
}

// 一幅斜披的毛織物從腰側繞到對側肩頭，窄邊留在頸側，外層沿胸前下垂。
export function mantle(g, style, seated) {
  const { seed, border, shoulder, wide, female } = style;
  const n = g.detail ? 86 : 18;
  const m = g.detail ? 22 : 4;
  const width = wide ? .239 : .117;
  for (let i = 0; i <= m; i += 1) {
    const start = g.positions.length / 3;
    const t = i / m;
    for (let j = 0; j < n; j += 1) {
      const a = tau * j / n;
      const s = shoulder * sin(a);
      const c = cos(a);
      const reach = (1 + s) * .5;
      const arch = reach ** 5;
      const high = 1.137 + .34 * reach - .016 * arch;
      const scallop = (.072 + .027 * sin(seed) + .061 * (1 - t)) * c * c;
      const drop = (1 - t) * width * (1 - .85 * arch) + scallop;
      const fold = cos(t * (wide ? 24 : 17) + 1.36 * c + seed + sin(4 * a + t) + .57 * sin(t * 8));
      const seam = sin(27 * t - 2.9 * a) * .0036;
      const d = .006 * fold + seam;
      const crown = smooth(reach, .81, .99) * (1 - smooth(Math.abs(c), .16, .44));
      // Leave clearance for the rounded sleeve cap under the outer folds.
      const cap = g.detail ? (wide ? .021 : .007) * (1 - smooth(t, 0, .62)) : 0;
      const y = high - drop + (.018 + cap) * crown + arch * d + (seated ? .042 * (1 - reach) : 0);
      const hip = 1 - smooth(y, 1.014, 1.148);
      const skirt = 1 - smooth(y, .922, 1.009);
      const chest = Math.exp(-((y - 1.302) ** 2) * 126);
      const radius = .153 + chest * (female && c > 0 ? .029 : .007)
        + .05 * hip + .03 * skirt + .006 * sin(t * Math.PI) + d;
      const sideFold = smooth(Math.abs(s), .6, 1) * (1 - smooth(reach, .43, .84));
      const x = sin(a) * (.174 + .041 * hip + .023 * skirt + d - arch * (.014 + .063 * t)
        - sideFold * (.008 + .021 * hip));
      const wrap = smooth(reach, .59, .981);
      // 胸針兩側的布向前拱起，在鎖骨與肩頭之間留出衣料的厚度。
      const ease = .029 * wrap * smooth(y, 1.307, 1.391) * smooth(c, .032, .29);
      const z = c * radius * (1 + .465 * wrap + .16 * wrap * (1 - t)) + ease;
      const light = (.79 + fold * .172 + 12 * seam) * (.85 + t * .18);
      g.vertex(x, y, z, border, [0, 1, smooth(y, 1.028, 1.251)], light,
        5 + (j / n + .5) % 1, Math.min(t, 1 - t) * width, 1);
    }
    if (i) g.band(start - n, n);
  }
  if (g.detail) fibula(g, shoulder, seed);
}

export function shawl(g, style) {
  const { border, seed, female, shoulder } = style;
  const n = g.detail ? 34 : 8;
  const rows = g.detail ? 22 : 5;
  const fringe = [];
  const reach = (female ? .82 : .688) + .123 * sin(seed * 4.31);
  for (let r = 0; r <= rows; r += 1) {
    const t = r / rows;
    const start = g.positions.length / 3;
    for (let i = 0; i < n; i += 1) {
      const u = i / (n - 1);
      const flare = 1 - (1 - t) ** 3;
      const crease = cos(27 * u + seed * 4.62 + t * 1.3 + sin(u * 6 - t * 2)) * .73
        + sin(40 * u - .38 * seed + 3.3 * t) * .37;
      const x = shoulder * (.119 - .112 * flare + (u - .5) * (.072 + .338 * flare));
      const tuck = 1 - smooth(t, 0, .166);
      const y = 1.45 - reach * t + .063 * sin(3.31 * u + seed) * t ** 3
        + tuck * (.011 - .018 * (u - .5));
      const z = -.072 - .132 * (1 - (1 - t) ** 12) - .012 * crease - .069 * t ** 2
        + .032 * ((u - .5) * 2) ** 2 - .018 * sin(11 * t + 3 * u);
      const light = .82 + .173 * crease - t * .11;
      const w = smooth(y, .89, 1.39);
      const trim = g.detail && (i === 1 || i === n - 2 || r === rows - 1);
      g.vertex(x, y, z, trim ? giltThread : border, [0, 1, w], light, 4 + .999 * u, reach * (1 - t), 1);
      if (r === rows && g.detail && i % 2 === 1) {
        const h = y - .023 + .006 * cos(i * seed);
        const shift = .004 * sin(62 * i);
        fringe.push(() => g.cord([[x, y, z, .0026], [x + shift, h, z, .0019],
          [x + .002, h - .018, z - .002, .0036]], i % 3 ? border : stitch, [0, 1, w], 4));
      }
    }
    if (r) g.band(start - n, n, false);
  }
  fringe.forEach((draw) => draw());
}

// 腰囊吊耳銜接腰帶。束口和縫邊分層，底部受裝入物件的重量撐開。
function pouch(g, style) {
  const x = -.106 * style.shoulder;
  const z = style.overfold ? .182 : .167;
  const n = g.detail ? 26 : 10;
  const profile = [[.844, .013, .013], [.852, .044, .032], [.864, .054, .042],
    [.898, .059, .045], [.932, .05, .033], [.954, .042, .026], [.968, .028, .022],
    [.981, .041, .024], [.992, .042, .022], [.989, .021, .009], [.981, .001, .001]];
  g.rings(profile, n, leather, 0, (px, y, pz, a, i) => {
    const fold = .073 * sin(9 * a + 47 * y) * smooth(y, .91, .96);
    const dz = z + (y - .86) * (.123 - z) / .103;
    g.vertex(x + px * (1 + fold), y, dz + pz * (1 + fold), i >= 9 ? rawhide : leather, 0,
      .71 + .281 * cos(a) + fold * 1.85);
  });
  sides.forEach((s) => {
    g.cord([[x + s * .018, .948, .12, .007], [x * .83 + s * .014, 1.032, .128, .006],
      [x * .83 + s * .012, 1.041, .09, .007]], rawhide, 0);
  });
  if (!g.detail) return;
  g.rings([[.957, .037, .026, x, .119], [.967, .035, .025, x, .119]], 22, rawhide, 0);
  g.cord([[x, .963, .145, .003], [x + .01, .952, .164, .003],
    [x - .003, .912, .185, .003], [x + .003, .892, .197, .002]], stitch, 0);
  g.oval([x + .002, .891, .199], [.005, .009, .005], brass, 0);
}

export function fasten(g, style, seated) {
  const { seed, sash, border } = style;
  const width = sash ? .064 : .028 + .009 * (1 + sin(seed));
  const x = .168;
  const z = .147;
  const n = g.detail ? 52 : 12;
  const skirt = 1.046 - width;
  const rows = sash ? 10 : 4;
  for (let i = 0; i <= rows; i += 1) {
    const t = i / rows;
    const start = g.positions.length / 3;
    for (let j = 0; j < n; j += 1) {
      const a = tau * j / n;
      const pleat = cos(14 * t + 2.17 * cos(a) + .6 * sin(4 * a));
      const ridge = sash ? .004 * pleat : 0;
      const r = ridge - (i === rows || !i ? .005 : 0) + (seated ? .009 : 0);
      const h = skirt + width * t + (sash ? .013 * sin(a + seed) : .003 * sin(a - seed));
      const c = sash ? border : seed % 2 ? rawhide : leather;
      g.vertex((x + r) * sin(a), h, (z + r) * cos(a), c, 0, sash ? .86 + pleat * .182 : .91,
        sash ? 5 + (j / n + .5) % 1 : .008 + (j / n + .5) % 1, sash ? t * width : 2 * t - 1);
    }
    if (i) g.band(start - n, n);
  }
  if (!g.detail) return;
  const knob = .03 * sin(seed);
  const hw = sash ? .024 : .017;
  const dz = z + (seated ? .011 : .002);
  g.oval([knob, 1.045 - width * .5, dz], [hw * 1.27, hw, .009], bronze, 0, 18, 7);
  g.oval([knob, 1.045 - width * .5, dz + .009], [hw * .97, hw * .69, .006], brass, 0, 18, 6);
  const setting = Array.from({ length: 25 }, (_, i) => {
    const a = i * tau / 24;
    return [knob + hw * .87 * sin(a), 1.045 - width * .5 + hw * .613 * cos(a), dz + .0121, .0011];
  });
  g.cord(setting, bronze, 0, 4);
  for (let i = -4; i <= 4; i += 1) {
    if (i !== 0) {
      const angle = i * .366 + knob * 4.5;
      g.oval([x * sin(angle), 1.043 - width * .5, dz * cos(angle)], [.0035, .0035, .0035], brass, 0, 6, 3);
    }
  }
  if (style.pouch && !seated && !style.vase) pouch(g, style);
}
