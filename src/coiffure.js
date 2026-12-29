import * as THREE from 'three';
import hairSurface from './scalp.js';
import { beardStyle } from './identity.js';
import { sequence, sides, tau } from './peopleMesh.js';

const { cos, sin, max, min, abs, sqrt } = Math;
const brass = new THREE.Color(0xdfad58);
const copper = new THREE.Color(0xa46937);
const bronze = new THREE.Color(0x76502b);
[bronze, brass, copper].forEach((metal) => { metal.surface = 9; });
const pearl = new THREE.Color(0xe2d1b4);
const glass = new THREE.Color(0x397371);
[pearl, glass].forEach((bead) => { bead.surface = 10; });
const white = new THREE.Color(0xd5c4ad);
white.surface = 7;
const lash = new THREE.Color(0x291913);
const waterline = new THREE.Color(0x9d695a);
waterline.surface = 10;

// 細髮採沿著頭皮或臉部的雙面窄帶，主髮綹另有隆起的中脊。
// 方向在生成時以頭部座標取樣，人物轉身後不會隨攝影機旋轉。
function filament(g, path, color, bone, ridge = false, phase = 0, cy = 1.635, cz = -.003) {
  const width = ridge ? 3 : 2;
  const previous = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const side = new THREE.Vector3();
  const line = new THREE.Vector3();
  path.forEach(([x, y, z, r, light], i) => {
    previous.fromArray(path[max(0, i - 1)]);
    line.fromArray(path[min(path.length - 1, i + 1)]).sub(previous);
    radial.set(x, y - cy, z - cz).normalize();
    side.crossVectors(line, radial).normalize();
    const start = g.positions.length / 3;
    const along = ridge ? -.01 - i / (path.length - 1) : 0;
    const offset = ridge ? (phase % 17) * .029 : -i / (path.length - 1);
    g.vertex(x - r * side.x, y - r * side.y, z - r * side.z, color, bone, light, offset, along);
    if (ridge) {
      const lift = .42 * r;
      g.vertex(x + lift * radial.x, y + lift * radial.y, z + lift * radial.z,
        color, bone, light, offset + .25, along);
    }
    g.vertex(x + r * side.x, y + r * side.y, z + r * side.z,
      color, bone, light, ridge ? offset + .5 : offset, along);
    if (i) g.band(start - width, width, false);
  });
}

// 從當前臉形取正面深度，讓眉毛及短鬚貼合眉骨、下顎和唇峰。
function front(g) {
  const w = 192;
  const d = new Float32Array(w * w);
  const ids = g.indices;
  const p = g.positions;
  const projX = (x) => (x + 0.096) * 1000;
  const projY = (y) => (y - 1.495) * 1000;
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i] * 3;
    const b = ids[i + 1] * 3;
    const c = ids[i + 2] * 3;
    if (p[a + 2] < 0) continue;
    const x = projX(p[a]);
    const y = projY(p[a + 1]);
    const dx = projX(p[b]) - x;
    const dy = projY(p[b + 1]) - y;
    const ex = projX(p[c]) - x;
    const ey = projY(p[c + 1]) - y;
    const det = dx * ey - dy * ex;
    if (abs(det) < 0.0001) continue;
    const endY = min(w - 1, y + max(0, dy, ey));
    const endX = min(w - 1, x + max(0, dx, ex));
    const startX = max(0, Math.ceil(x + min(0, dx, ex)));
    for (let v = max(0, Math.ceil(y + min(0, dy, ey))); v <= endY; v += 1) {
      for (let u = startX; u <= endX; u += 1) {
        const s = ((u - x) * ey - (v - y) * ex) / det;
        const t = ((v - y) * dx - (u - x) * dy) / det;
        if (s >= 0 && t >= 0 && s + t <= 1) {
          const z = p[a + 2] * (1 - s - t) + p[b + 2] * s + p[c + 2] * t;
          d[v * w + u] = max(d[v * w + u], z);
        }
      }
    }
  }
  return (x, y) => d[Math.round(projY(y)) * w + Math.round(projX(x))] || 0;
}

// 角膜實際可見的上、下緣由眼瞼決定。每毫米取樣，再以鄰近點平滑過渡。
function eyelids(g, style, zAt, eye, side) {
  const rng = sequence(style.seed * 6323 + 831 + side * 75);
  const lid = [];
  const cornea = (x, y) => .0826 + .0151 * sqrt(max(0,
    1 - ((x - eye) / .0158) ** 2 - ((y - 1.6265) / .0155) ** 2));
  for (let j = -13; j <= 14; j += 1) {
    const x = eye + side * j * .001;
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = -6; k <= 7; k += 1) {
      const y = 1.626 + k * .001;
      if (cornea(x, y) > zAt(x, y)) {
        lo = min(lo, y);
        hi = max(hi, y);
      }
    }
    if (hi > lo) lid.push([x, lo, hi]);
  }
  if (lid.length < 6) return;
  const edge = (k) => lid.map(([x], i) => {
    const sample = (j) => lid[min(lid.length-1,max(0,i+j))][k];
    const fullness = sin(Math.PI * i / (lid.length-1));
    const y = (sample(-2)+2*sample(-1)+3*sample(0)+2*sample(1)+sample(2))/9
      + (k === 2 ? .00038 - fullness*(style.female ? .00042 : .0001) : -.00024);
    return [x, y, cornea(x,y) + .00019, .000074 + fullness * (k === 2 ? .00028 : .00011)];
  });
  const upper = edge(2);
  const lower = edge(1);
  const fold = style.skin.clone().multiplyScalar(.56);
  fold.surface = 4;
  // 眼瞼露出的窄面和上睫毛共用眨眼骨骼。下睫毛較短，留在淚線外緣。
  g.cord(upper.map(([x,y,z,r]) => [x,y+1.49*r,z-.00021,r*1.76]), fold, 13, 4);
  g.cord(lower, waterline, 2, 4);
  g.cord(upper, lash, 13, 5);
  for (let i = 0; i < upper.length-1; i += 1) {
    const t = i / (upper.length-1);
    const arch = sin(Math.PI*t);
    if (i > 1 && i%2 === 0) {
      const [x,y,z] = lower[i];
      const length = (.00075+.00135*rng())*(.52+arch*.68);
      const sweep = side*length*(t*.72+.35*rng());
      g.cord([[x,y,z,.000076], [x+.38*sweep,y-.53*length,z+.4*length,.000054],
        [x+sweep,y-length,z+.58*length,.000013]],lash,2,3);
    }
    const cluster = .51*(rng()-.5);
    for (let j = 0; j < 2; j += 1) {
      const mix = j * .5 + rng() * .34;
      const [x,y,z] = upper[i].map((v, k) => v + mix*(upper[i+1][k]-v));
      const length = (.47+.74*rng()) * (.46+arch*.63) * (style.female ? .0049 : .0037);
      const sweep = side*(.79*t-.18+.38*rng()+cluster);
      const curl = .34+.38*rng();
      const thick = .000072+.000072*rng();
      g.cord([[x,y,z-.00021,thick], [x+.32*length*sweep,y-.00017,z+length*.43,thick],
        [x+.71*length*sweep,y+length*curl*.41,z+length*.79,thick*.68],
        [x+length*sweep,y+length*curl,z+length,.000016]],lash,13,3);
    }
  }
}

function face(g, style, rng, eye) {
  const { hair, female } = style;
  const zAt = front(g);
  const brows = style.skin.clone();
  brows.surface = 15;
  sides.forEach((s) => {
    const x = s * eye;
    const y = 1.6265;
    const z = 0.0826;
    const start = g.positions.length / 3;
    // 眼白與虹膜共用一層角膜，視線在此局部座標內偏移，避免眼瞼穿過凸出的瞳孔。
    g.oval([x, y, z], [0.0158, 0.0155, 0.0151], white, 2, 32, 18);
    for (let i = start; i < g.positions.length / 3; i += 1) {
      g.uv[i * 2] = 0.5 + (g.positions[i * 3] - x) * 25;
      g.uv[i * 2 + 1] = 0.5 + (g.positions[i * 3 + 1] - y) * 25;
    }
    const arch = .0016 * cos(style.seed * 7.615) + s * .00039 * sin(style.seed * 3.87);
    const brow = (t, lift = 0) => {
      const px = s * (0.0118 + 0.0442 * t);
      const py = 1.6411 + (0.0055 + arch) * sin(3.4 * t - 0.32) - 0.003 * t + lift + arch * 0.63;
      return [px, py, zAt(px, py)];
    };
    for (let i = 0; i < 139; i += 1) {
      const a = .022 + rng() * 0.825;
      const arc = sin(a * Math.PI);
      const bend = .49 + .37*sin(a*1657+i);
      const base = (rng() - .53) * (female ? .0039 : .0047) * (.71+.5*arc)
        + .00061*sin(a*2571+i*3.47);
      const width = .000063 + rng() * .000098;
      const row = [0, 0.4, 0.72, 1].map((k) => {
        const t = a + k * (.66+.41*bend) * (.119 * (1 - (1 - a) ** 4) + .033);
        const lift = (k-.42) * (female ? .0043 : .0052) * (1-a*.93) * (.72+1.1*(.86-bend));
        const [u, v, depth] = brow(t, base + lift + .00113 * bend * sin(k*Math.PI));
        return [u, v, depth+.00032, width*(.65+.49*sin(k*Math.PI)-.59*k), .69+rng()*.53];
      });
      filament(g, row, brows, 2);
    }
    eyelids(g, style, zAt, x, s);
  });
  const mass = beardStyle(style);
  if (mass < 0.45) return;
  // 由下頜和唇峰分別起鬚。短鬚朝嘴角生長，下顎長鬚則向內捲，
  // 以鄰近皮膚的深度避開鬍鬚穿過下唇及原來頸下懸空的斷鬚。
  const count = Math.round(1430 * mass);
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 ? -1 : 1;
    const lip = i < count * .164;
    const lateral = i > count * .73;
    const a = lip ? .0008 + .026 * rng() ** .84 : lateral ? .035 + .031 * rng() : .052 * rng();
    const x = a * side;
    const upper = 1.54 + max(0, a - .014) * 1.19 + .0027 * sin(a * 269 + style.seed)
      + .011 * THREE.MathUtils.smoothstep(a, .052, .067);
    const low = 1.516 + max(0, a - .019) * .73;
    const y = lip ? 1.5626 + .00565 * rng() + .001 * sin(225 * a) - .0055 * (a / .027) ** 2
      : low + rng() * (upper - low);
    const z = zAt(x, y);
    if (z < .034 || (a < .018 && z < .072)) continue;
    const short = THREE.MathUtils.smoothstep(a, .038, .066);
    const length = (lip ? .00515 : .003 + mass ** 3 * .012) * (.46 + .84 * rng()) * (1 - .54 * short);
    const tone = .55 + rng() * .76;
    const width = (.000106 + mass * rng() * .00018) * (lip ? .61 : 1 - .29 * short);
    const sweep = lip ? side * (.0007 + .0035 * rng() + a * .064) : -x * length * 5.4;
    const skew = (rng() - .5) * .0022;
    const path = [0, .34, .7, 1].map((t) => {
      const dx = (sweep + skew) * t + .0011 * sin(Math.PI * t) * side * (1 - .8 * short);
      const dy = t * length;
      const skin = zAt(x + dx, y - dy);
      const bend = sin(t * 2.37) * length * .23;
      const depth = max(z - dy * .19, min(z + dy, skin));
      return [x + dx, y - dy, depth + bend - .00024, width * (1.02 - .94 * t * t),
        tone * (.68 + .59 * sin(t * 2.36))];
    });
    // 排除耳廓前後的深度斷層，靠近鬢角的細鬚和臉頰一起轉動。
    if (short && path.some((point) => abs(point[2] - z) > .006)) continue;
    filament(g, path, hair, lip || a > .051 ? 2 : 14);
  }
}

function crown(g, style, surface, rng) {
  const { hair, female, seed } = style;
  const cut = Math.floor(seed / 2) % 7;
  const tied = female ? cut !== 4 : cut === 3 || cut === 5;
  const crop = !female && (cut === 2 || cut === 6);
  const hairline = female ? 0.04 : crop ? 0.211 : 0.112 * sin(seed * 2.17);
  const volume = crop ? 0.46 : 0.88 + 0.35 * cos(seed * 4.7);
  const compact = style.type === 4 || style.type === 3;
  const ribbon = (tied && [1, 3, 5, 6].includes(cut)) || (!crop && seed % 5 === 1);
  const ribbonU = (a) => .108 + .058 * cos(a + seed);
  const band = (a) => .237 + .283 * cos(a) + .013 * sin(2 * a + seed);
  function scalp(angle, u, offset = 0, ornament = false) {
    const rim = -0.093 + 0.552 * cos(angle) + 0.032 * sin(6 * angle + seed)
      + hairline * max(0, cos(angle)) * (1.1 - 0.52 * cos(angle * 5))
      + 0.048 * sin(2 * angle) * sin(seed * 8.37)
      - (female ? 0.091 * cos(3 * angle) : 0.038 * cos(4 * angle));
    const part = .009 * sin(35 * angle + seed) + .004 * cos(49 * angle + 2.5 * seed);
    const t = rim + u * (Math.PI * 0.5 - rim)
      + part * (1 - THREE.MathUtils.smoothstep(u, 0, .16));
    const cushion = 0.0016 + (tied ? .008 : .013 * volume) * THREE.MathUtils.smoothstep(u, 0, .33);
    const fall = THREE.MathUtils.smoothstep(u, .72, 1);
    const ripple = (sin(9 * angle + t * 2) * .0011 + cos(13 * angle + t * 6) * .0015
      + sin(31 * angle + t * 11) * .00064) * (1 - fall);
    const swept = style.driver ? (.0021 * sin(14 * angle + 3.5 * t + seed)
      + .0014 * sin(5 * angle - 4 * t + seed)) * sin(Math.PI * u) : 0;
    let lift = cushion + ripple + offset + swept;
    if (ribbon && !style.race && !ornament && offset > 0) {
      const d = abs(u - ribbonU(angle) - .026);
      lift -= offset * (1 - THREE.MathUtils.smoothstep(d, .043, .11));
    }
    const press = style.race ? 1 - THREE.MathUtils.smoothstep(Math.abs(t - band(angle)), .078, .142) : 0;
    return surface(angle, t, lift - press * max(0, lift - .004) * .944);
  }
  const n = 120;
  // 後腦經度在紋理接縫處重複一點，避免一個三角形掃過一整圈髮流。
  for (let i = -2; i <= 19; i += 1) {
    const start = g.positions.length / 3;
    for (let j = 0; j <= n; j += 1) {
      const u = i < 0 ? i * .022 : i / 19;
      const v = tau * (j / n - .5);
      const [x, y, z] = scalp(v, u, i < 0 ? i * .005 : i === 0 ? -.0013 : 0);
      g.vertex(x, y, z, hair, 2, .62 + rng() * .29, j / n, .05 + u, 2);
    }
    if (i > -2) g.band(start - n - 1, n + 1, false);
  }
  // 沿頭顱表面梳出髮綹。髮根較暗，末端收細，左右髮流匯入後髻。
  const count = crop ? 204 : 253;
  for (let h = 0; h < count; h += 1) {
    const a = 0.32 + h * 2.39996;
    const t = (h + 0.5) / count;
    const hue = .76 + .59 * rng();
    const coil = 5.1 + 3.7 * rng();
    const r = (compact || crop ? .00102 : .00138) * (.48 + rng() * .91);
    const direction = sin(a) > 0 ? 1 : -1;
    const path = [];
    const steps = cos(a) > .17 ? 10 : 7;
    for (let k = 0; k <= steps; k += 1) {
      const q = k / steps;
      const round = compact ? coil * q : q * 4.51;
      const angle = a + direction * (q * (tied ? 1.13 : 0.41) + sin(round) * 0.082);
      const u = t - q * (tied ? 0.26 : 0.067) + cos(round) * (tied ? 0.029 : 0.095);
      const f = sin(q * Math.PI) * THREE.MathUtils.smoothstep(u, -.01, .12);
      const off = -.0012 + f * .0034 * volume + .00081 * sin(q * 11 + a);
      const p = scalp(angle, max(-0.009 - 0.016 * sin(a * 6.4), min(0.999, u)), off);
      path.push([...p, r * (0.07 + 0.89 * f), hue * (0.63 + 0.62 * f)]);
    }
    filament(g, path, hair, 2, true, h);
  }
  // 柔細的鬢髮與髮際散絲補上較厚的髮束中間，不讓邊界整排截斷。
  const root = sequence(55781 + seed * 8371);
  for (let i = 0; i < 256; i += 1) {
    const a = 2.91 * (root() - .5);
    const dir = a > 0 ? 1 : -1;
    const start = -.043 * root();
    const step = .11 + .13 * root();
    const length = .113 + .15 * root();
    const r = .000062 + .000087 * root();
    const hue = .71 + .74 * root();
    const path = Array.from({ length: 6 }, (_, k) => {
      const t = k / 5;
      const q = sin(Math.PI * t);
      const p = scalp(a + dir * step * t, start + length * t, -.0036 + .0061 * q);
      return [...p, r * (.16 + .84 * q), hue];
    });
    filament(g, path, hair, 2);
  }
  for (let i = 0; i < 169; i += 1) {
    const a = (rng() - 0.5) * 3.84;
    const dir = a > 0 ? 1 : -1;
    const tip = .008 + .052 * rng();
    const hue = 0.47 + rng() * 1.46;
    const path = Array.from({ length: 7 }, (_, k) => {
      const q = k / 6;
      const fall = sin(Math.PI * q);
      const u = -tip * (0.57 + 0.22 * sin(4 * a)) + 0.31 * q;
      const turn = a + dir * (0.19 * fall - 0.049) + 0.023 * sin(a + 11 * q);
      const p = scalp(turn, u, -0.0012 + 0.0061 * fall * volume);
      return [...p, .000024 + .000131 * fall, hue];
    });
    filament(g, path, hair, 2);
  }
  if (tied) {
    const y = 1.63 + 0.057 * cos(seed * 7.36);
    const z = -0.11;
    g.oval([0, y, z], [0.069, 0.062, 0.066], hair, 2, 22, 12);
    for (let j = 0; j < 48; j += 1) {
      const a = j * tau / 48;
      const span = 0.056 + 0.018 * rng();
      const path = [];
      for (let i = 0; i < 13; i += 1) {
        const t = i * 0.25 - 0.02;
        const radius = span * sin(t);
        path.push([radius * cos(a + t), y + radius * sin(a + t), z + span * cos(t),
          .0022 + .0021 * sin(t), .79 + rng() * .56]);
      }
      filament(g, path, hair, 2, true, j, y, z);
    }
  }
  if (female && [1, 3, 4].includes(cut)) {
    // 各辮由三股髮束輪流上下交疊，末端收攏後繫金環。
    const length = cut === 4 ? 0.275 : 0.168;
    sides.forEach((s) => {
      for (let h = 0; h < 3; h += 1) {
        const path = Array.from({ length: 29 }, (_, j) => {
          const t = j / 28;
          const angle = t * tau * 3 + tau * h / 3;
          const taper = 1 - .31 * t - .45 * THREE.MathUtils.smoothstep(t, .89, 1);
          return [s * (.055 + .021 * t + .014 * taper * sin(angle)),
            1.666 - t * length, -.073 - .071 * t + .0083 * taper * sin(2 * angle),
            .0102 * taper, .74 + rng() * .48];
        });
        const start = g.uv.length / 2;
        g.cord(path, hair, 2, 8);
        for (let i = 0; i < path.length * 8; i += 1) {
          g.uv[(start + i) * 2] = abs((i % 8) - 4) * .3;
          g.uv[(start + i) * 2 + 1] = -.01 - Math.floor(i / 8) / 10;
        }
      }
      g.oval([s * 0.076, 1.673 - length, -0.144], [0.018, 0.007, 0.017], brass, 2);
    });
  }
  // 鬢角先沿顳骨轉折，末梢才自然下垂。內外兩層的曲率及亮度不同。
  for (const sign of sides) {
    const loose = female && seed % 3 !== 2;
    const span = (loose ? .069 : .047) * (.86 + .24 * rng());
    for (let j = 0; j < 48; j += 1) {
      const group = j % 4;
      const a = sign * (1.096 + group * .067 + .081 * rng());
      const [x, y, z] = scalp(a, .057 + .051 * rng(), -.0004);
      const long = span * (.66 + .49 * rng());
      const phase = .72 * rng() + 2.13 * group + seed + sign;
      const r = j < 12 ? .00041 : .000096 + .00011 * rng();
      const drift = (.73 + .5 * rng()) * (loose ? .0049 : .0019);
      const tone = .73 + .52 * rng();
      const path = Array.from({ length: 10 }, (_, k) => {
        const t = k / 9;
        const turn = 5.8 * t + phase;
        const bend = drift * sin(turn) * t;
        const curl = drift * (.66 + .81 * t);
        return [x + sign * (bend + .0039 * sin(Math.PI * t) - .0037 * t * t), y - long * t,
          z + curl * cos(turn) + .003 * t, r * (1.03 - t * t), tone * (.74 + .41 * t)];
      });
      filament(g, path, hair, 2);
    }
  }
  if (style.race) {
    // 運動員以亞麻窄帶約束髮束，壓邊在腦後重疊。
    const profile = [[0, .003, .49], [.04, .0074, .63], [.1, .009, 1.03], [.21, .0087, .89],
      [.41, .0098, .95], [.64, .0093, .97], [.86, .0089, .87], [.94, .0096, 1.09], [1, .006, .57]];
    const seam = 112;
    const start = g.positions.length / 3;
    profile.forEach(([v, thickness, shade], i) => {
      for (let j = 0; j < seam; j += 1) {
        const angle = tau * (j / seam - .5);
        const t = band(angle) + .152 * (v - .5) + .004 * cos(4 * angle + 2 * v);
        const h = thickness + .0007 * sin(angle * 23 + v * 3.3);
        g.vertex(...surface(angle, t, h), style.border, 2, shade * .78, 4 + j / seam, v * .022, 1);
      }
      if (i) g.band(start + (i - 1) * seam, seam);
    });
  } else if (ribbon) {
    const ribbons = seed % 3 === 0 ? [1] : seed % 3 === 1 ? [0, 1] : [0];
    // 綁帶貼合兩側的髮束，不隨每根散髮起伏。
    const onBand = (a, delta, height) => {
      const at = (t) => scalp(t, ribbonU(t) + delta, height, true);
      const left = at(a - .052);
      const right = at(a + .052);
      return at(a).map((v, i) => .5 * v + .25 * (left[i] + right[i]));
    };
    ribbons.forEach((k) => {
      const path = Array.from({ length: 97 }, (_, j) => {
        const angle = j * tau / 96;
        return [...onBand(angle, k * .053, k ? .00213 : .00348), k ? .0016 : .0042];
      });
      if (k === 1) {
        g.cord(path, brass, 2, 7);
        return;
      }
      // 髮帶由兩股細紗包邊，中間另把細金線穿過交織點。
      const start = g.positions.length / 3;
      g.cord(path, style.border, 2, 8);
      for (let i = start; i < g.positions.length / 3; i += 1) {
        g.uv[2 * i] = 4 + .999 * Math.floor((i - start) / 8) / 96;
        g.uv[2 * i + 1] = (i - start) % 8 * .0033;
      }
      sides.forEach((side) => {
        const selvedge = Array.from({ length: 129 }, (_, j) => {
          const a = j * tau / 128;
          return [...onBand(a, side * .018, .00588), .00085];
        });
        g.cord(selvedge, seed % 4 ? brass : bronze, 2, 4);
      });
      const bead = seed % 4 === 1 ? pearl : glass;
      const count = female ? 13 : 7;
      for (let i = -count; i <= count; i += 1) {
        const a = i * (female ? .105 : .145);
        const size = i ? .00133 : .00218;
        g.oval(onBand(a, 0, .0075), [size, size, size], female && i % 3 === 0 ? bead : copper,
          2, 8, 4);
      }
    });
  }
  if (female && seed % 5 !== 3) {
    sides.forEach((s) => {
      const radius = seed % 3 === 1 ? 0.011 : 0.007;
      const hue = (seed % 4 === 1) ? pearl : glass;
      g.oval([s * 0.076, 1.588, 0.013], [0.004, 0.0045, 0.004], copper, 2, 10);
      g.oval([s * 0.079, 1.588, 0.0145], [0.0024, 0.0025, 0.0024], hue, 2, 9);
      if (seed % 3 === 0) return;
      const arc = Array.from({ length: 25 }, (_, j) => [
        s * (0.077 + 0.003 * cos(j * tau / 24)),
        1.588 - radius + radius * cos(j * tau / 24), 0.013 + radius * sin(j * tau / 24), 0.0012,
      ]);
      g.cord(arc, brass, 2, 6);
      g.oval([s * .074, 1.589 - radius * 2, .013], [.0037, .0025, .0037], brass, 2, 12);
      g.oval([s * 0.074, 1.586 - radius * 2, 0.013], [0.0033, 0.0046, 0.0033], hue, 2, 12);
    });
  }
}

export default function coiffure(g, style, shape) {
  const rng = sequence(style.seed * 3581 + 93);
  const surface = hairSurface(g, shape.top);
  face(g, style, rng, shape.eye);
  crown(g, style, surface, rng);
}
