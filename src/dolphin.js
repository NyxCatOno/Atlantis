import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dolphinFace, gem, gilt } from './dolphinDetail.js';

const tau = 2 * Math.PI;
const sides = [-1, 1];
const castings = new Map();
const obsidian = new THREE.MeshStandardMaterial({
  name: '海豚眼鑲石',
  color: 0x0d1717,
  metalness: 0.23,
  roughness: 0.19,
  envMapIntensity: 1.32,
});
const point = (p) => new THREE.Vector3(...p);
const fade = THREE.MathUtils.smoothstep;

// 域內的每一組座標都採同一段曲線，尾柄、額隆和喙不需要分件互相穿插。
// 各段在節點共用切線，貼近金屬表面仍能看見連續的反光。
function sample(rows, t) {
  const u = t * (rows.length - 1);
  const i = Math.min(rows.length - 2, Math.floor(u));
  const a = rows[Math.max(0, i - 1)];
  const b = rows[i];
  const c = rows[i + 1];
  const d = rows[Math.min(rows.length - 1, i + 2)];
  const f = u - i;
  return b.map((v, j) => {
    const m = (c[j] - a[j]) * 0.5;
    const n = (d[j] - v) * 0.5;
    const step = c[j] - v;
    return v + f * (m + f * (3 * step - 2 * m - n + f * (m + n - 2 * step)));
  });
}

// 封閉的橢圓斷面共用左右接縫的頂點。兩端收成一點時使用單一頂點。
function loft(rows, segments, steps, shape, reverse = false, poles = true) {
  const positions = [];
  const index = [];
  let last = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const section = sample(rows, t);
    const pole = poles && (i === 0 || i === steps);
    const ring = [];
    for (let j = 0; j < segments; j += 1) {
      if (!pole || j === 0) {
        const angle = j * tau / segments;
        ring.push(positions.length / 3);
        positions.push(...shape(section, Math.cos(angle), Math.sin(angle), t, angle));
      } else ring.push(ring[0]);
    }
    if (i > 0) {
      for (let j = 0; j < segments; j += 1) {
        const k = (j + 1) % segments;
        if (last[j] !== last[k]) index.push(last[j], last[k], ring[j]);
        if (ring[j] !== ring[k]) index.push(ring[j], last[k], ring[k]);
      }
    }
    last = ring;
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setIndex(reverse ? index.reverse() : index);
  mesh.computeVertexNormals();
  return mesh;
}

// x、腹緣、背緣、半寬。x=0 的背緣固定於 0.84，三種姿態共用騎乘接點。
const profile = [
  [-0.897, 0.143, 0.143, 0], [-0.865, 0.113, 0.173, 0.028],
  [-0.808, 0.102, 0.181, 0.04], [-0.733, 0.117, 0.222, 0.048],
  [-0.656, 0.134, 0.288, 0.057], [-0.574, 0.171, 0.38, 0.068],
  [-0.47, 0.21, 0.498, 0.092], [-0.36, 0.266, 0.616, 0.115],
  [-0.248, 0.315, 0.718, 0.148], [-0.124, 0.372, 0.795, 0.169],
  [0, 0.418, 0.84, 0.19], [0.116, 0.453, 0.882, 0.197],
  [0.237, 0.494, 0.925, 0.197], [0.366, 0.543, 0.964, 0.187],
  [0.478, 0.582, 0.991, 0.174], [0.566, 0.616, 1.002, 0.161],
  [0.646, 0.656, 0.999, 0.143], [0.705, 0.696, 0.978, 0.123],
  [0.745, 0.724, 0.946, 0.104], [0.77, 0.74, 0.91, 0.091],
  [0.79, 0.749, 0.878, 0.079], [0.8, 0.755, 0.872, 0.073],
  [0.845, 0.773, 0.875, 0.063], [0.925, 0.802, 0.894, 0.053],
  [0.989, 0.825, 0.911, 0.044], [1.019, 0.839, 0.904, 0.034],
  [1.032, 0.847, 0.884, 0.021], [1.038, 0.862, 0.862, 0],
];

function build(variant, low, hall) {
  const close = hall && !low;
  const groups = new Map();
  const count = (near, far) => (low ? far : near);
  function add(metal, geometry) {
    if (!groups.has(metal)) groups.set(metal, []);
    geometry.deleteAttribute('uv');
    if (metal === gem && low) {
      geometry.setAttribute('inlay', new THREE.BufferAttribute(
        new Float32Array(geometry.attributes.position.count * 2), 2,
      ));
    }
    groups.get(metal).push(geometry);
  }
  function curve(metal, path, radius, n = 12) {
    const trace = new THREE.CatmullRomCurve3(path.map(point));
    const line = new THREE.TubeGeometry(trace, n, radius, 5);
    const { position } = line.attributes;
    const p = new THREE.Vector3();
    // 鏨線收頭逐漸沒入金面，轉到側面也沒有突出的管口。
    for (let i = 0; i <= n; i += 1) {
      const taper = 1 - fade(Math.min(i, n - i), 0, 2.6);
      if (!taper) continue;
      const centre = trace.getPointAt(i / n);
      for (let j = 0; j <= 5; j += 1) {
        const k = i * 6 + j;
        p.fromBufferAttribute(position, k).lerp(centre, taper);
        position.setXYZ(k, p.x, p.y, p.z);
      }
    }
    add(metal, line);
  }
  function oval(metal, p, length, height, width, yaw = 0, pitch = 0, fine = false) {
    const ball = new THREE.SphereGeometry(1, fine ? 14 : 8, fine ? 8 : 5);
    add(metal, ball.scale(length, height, width).rotateZ(pitch).rotateY(yaw).translate(...p));
  }
  const kick = [0.004, 0.123, -0.031][variant];
  const lift = [0.018, 0.001, 0.056][variant];
  const head = [0.014, 0.153, -0.144][variant];
  const tail = [-0.025, 0.088, -0.081][variant];

  function flex(x, y, z) {
    const aft = fade(-x, 0.217, 0.936);
    const front = fade(x, 0.135, 1.11);
    const bank = head * front * 1.51 - tail * aft * 2.18;
    const centre = 0.659 + 0.3 * x;
    const side = z * Math.cos(bank) + (y - centre) * Math.sin(bank);
    const altitude = centre + (y - centre) * Math.cos(bank) - z * Math.sin(bank);
    return [x, altitude + kick * aft + lift * front, side + tail * aft + head * front];
  }

  // 水平尾鰭前的稜線、眼窩及喙根的唇褶形成自然明暗。
  function section(x) {
    let lo = .45;
    let hi = .68;
    for (let i = 0; i < 15; i += 1) {
      const t = (lo + hi) * .5;
      if (sample(profile, t)[0] < x) lo = t;
      else hi = t;
    }
    return sample(profile, (lo + hi) * .5);
  }
  function lip(x) {
    return .791 + (x - .726) * .266 - .025 * Math.exp(-(((x - .701) / .065) ** 2));
  }
  function skin([x, underside, top, width], c, s) {
    let y = (underside + top + c * (top - underside)) * 0.5;
    const socket = Math.exp(-(((x - 0.599) / 0.047) ** 2 + ((y - 0.799) / 0.027) ** 2));
    const jaw = Math.exp(-(((x - 0.708) / 0.092) ** 2 + ((y - 0.763) / 0.024) ** 2));
    const stock = fade(-x, 0.25, 0.76);
    const ridge = 1 - 0.27 * stock * c * c;
    let z = s * (width * ridge - 0.011 * socket - 0.004 * jaw);
    if (close && x > .18) {
      if (c > .7) {
        const vent = ((x - .515 - 5.45 * z * z) / .017) ** 2 + (z / .033) ** 2;
        y -= .015 * Math.exp(-vent * 1.17);
      }
      const along = fade(x, .629, .675) * (1 - fade(x, 1.008, 1.038));
      const gap = (y - lip(x)) / .0068;
      const fold = Math.exp(-gap * gap) - .43 * Math.exp(-((Math.abs(gap) - 1.66) ** 2));
      const shoulder = ((x - .396) / .119) ** 2 + ((y - .652) / .068) ** 2;
      z += s * (.018 * Math.exp(-shoulder) - .0057 * along * fold);
    }
    return flex(x, y, z);
  }
  if (close) {
    // 頭部截面加密，兩側一列頂點對準唇縫，鼻端仍收在原有的單一頂點上。
    const rows = [];
    for (let i = 0; i < 27; i += 1) {
      const divisions = i < 13 ? 2 : i < 18 ? 9 : 4;
      for (let j = 0; j < divisions; j += 1) rows.push(sample(profile, (i + j / divisions) / 27));
    }
    rows.push(profile[27]);
    const surface = (row, c, s, t, angle) => {
      const [x, bottom, top] = row;
      if (x <= .31 || t === 1) return skin(row, c, s);
      const line = THREE.MathUtils.clamp((2 * lip(x) - top - bottom) / (top - bottom), -.58, .49);
      const a = angle - .146 * Math.sin(4 * angle) * fade(x, .31, .495)
        - Math.asin(line) * s * fade(x, .609, .65);
      return skin(row, Math.cos(a), Math.sin(a));
    };
    add('gold', loft(rows, 48, rows.length - 1, surface));
    dolphinFace(add, section, flex);
    for (const sign of sides) {
      const seam = rows.filter(([x]) => x >= .65 && x < 1.038).map((row) => {
        const p = surface(row, 0, sign, 0, sign * Math.PI / 2);
        p[2] += sign * .00048;
        return p;
      });
      seam.push(flex(1.038, .862, 0));
      curve('bronze', seam, .00183, 45);
    }
  } else {
    add('gold', loft(profile, count(32, 12), count(54, 27), skin));
  }

  // 背鰭前緣圓弧、後緣凹入，翼尖向尾柄彎曲。
  const dorsal = [
    [0.382, -0.489, -0.511, 0], [0.421, -0.447, -0.576, 0.022],
    [0.516, -0.405, -0.549, 0.031], [0.602, -0.425, -0.529, 0.023],
    [0.671, -0.489, -0.57, 0.018], [0.727, -0.577, -0.614, 0.009],
    [0.751, -0.643, -0.643, 0],
  ];
  add('gold', loft(dorsal, count(12, 6), count(12, 6), ([y, fore, aft, r], c, s, t) => {
    const x = (fore + aft + c * (fore - aft)) * 0.5;
    return flex(x, y, -s * r * (1 + 0.29 * c) + 0.016 * t * t);
  }));

  sides.forEach((side) => {
    const tip = [0.029, 0.012, -0.018][variant] * side;
    // 水平尾葉的後緣在尾柄兩側展開，中間保留 V 形缺口。
    const fluke = [
      [0, -0.82, -0.82, 0.143, 0], [0.02, -0.745, -0.914, 0.144, 0.031],
      [0.062, -0.732, -0.953, 0.144, 0.032], [0.139, -0.765, -0.953, 0.137, 0.024],
      [0.219, -0.816, -0.957, 0.123, 0.019], [0.289, -0.887, -0.985, 0.128, 0.014],
      [0.334, -0.946, -1.007, 0.145, 0.008], [0.374, -1.041, -1.041, 0.18, 0],
    ];
    const fin = ([offset, fore, aft, h, r], c, s, t) => {
      const x = (fore + aft + c * (fore - aft)) * 0.5;
      const y = h + s * r * (1 + 0.36 * c) + tip * t * t;
      return flex(x, y, side * offset);
    };
    add('gold', loft(fluke, count(12, 6), count(14, 7), fin, side < 0));

    // 胸鰭起於喉下兩側。面向觀者的一側略向前收，為人物的小腿留空。
    const back = side < 0 ? 0.092 : 0;
    const flipper = [
      [0.102, 0.414, 0.414, 0.652, 0], [0.145, 0.484, 0.314, 0.656, 0.046],
      [0.189, 0.485, 0.304, 0.627, 0.044], [0.251, 0.459, 0.317, 0.577, 0.036],
      [0.317, 0.412, 0.308 - back * 0.45, 0.538, 0.024],
      [0.394, 0.335 - back * 0.64, 0.258 - back, 0.514, 0.013],
      [0.441, 0.217 - back, 0.217 - back, 0.508, 0],
    ];
    add('gold', loft(flipper, close ? 20 : count(12, 6), close ? 21 : count(14, 6), fin, side < 0));
    if (close) return;

    // 眼睛的黑色鑲片、隆起的眉緣和嘴角的雕線以實際表面位置定位。
    const eye = flex(0.599, 0.799, side * 0.146);
    oval(hall ? gem : obsidian, eye, 0.022, 0.016, 0.016, side * 0.194, 0.125, !low);
    if (!low) {
      const feature = (x, y, z) => flex(x, y, z * side);
      curve('gold', [feature(0.556, 0.79, 0.156), feature(0.577, 0.811, 0.155),
        feature(0.595, 0.818, 0.153), feature(0.615, 0.815, 0.15),
        feature(0.639, 0.798, 0.137)], 0.0048, 12);
      curve('bronze', [feature(0.571, 0.789, 0.157), feature(0.592, 0.78, 0.151),
        feature(0.614, 0.783, 0.149), feature(0.629, 0.798, 0.144)], 0.0032);
      // 唇線由嘴角先向下收，再沿狹長的喙微微挑起。
      const seam = [];
      for (let i = 32; i <= 54; i += 1) {
        const row = sample(profile, i / 54);
        const [x, bottom, top] = row;
        const dip = 0.025 * Math.exp(-(((x - 0.701) / 0.065) ** 2));
        const smile = 0.791 + (x - 0.726) * 0.266 - dip;
        const c = i === 54 ? 0 : THREE.MathUtils.clamp((2 * smile - top - bottom) / (top - bottom), -0.7, 0.32);
        seam.push(skin(row, c, side * Math.sqrt(1 - c * c)));
      }
      seam[0][2] -= side * 0.006;
      seam[seam.length - 1][0] -= 0.002;
      curve('bronze', seam, 0.0037, 32);
    }
  });

  if (!low && !close) {
    oval('bronze', flex(0.51, 0.994, 0), 0.014, 0.005, 0.031, 0, 0.106);
  }
  surf(add, variant, low, kick);
  return Array.from(groups, ([material, pieces]) => [material, mergeGeometries(pieces)]);
}

// 浪座把腹部的重量傳到台面。每道浪脊以曲線法向掃成截面，
// 捲尖與底部相接，兩側低處留空，可從正反面看清尾葉及胸鰭。
function surf(add, variant, low, kick) {
  const bank = [
    [0.018, -0.23, -0.23, 0], [0, 0.437, -0.881, 0.22],
    [0.018, 0.396, -0.818, 0.216], [0.092, 0.161, -0.671, 0.197],
    [0.17, 0.018, -0.536, 0.178], [0.247, -0.079, -0.415, 0.163],
    [0.328, -0.056, -0.339, 0.13], [0.381, -0.018, -0.267, 0.094],
    [0.427, 0.012, -0.186, 0.045], [0.456, -0.065, -0.065, 0],
  ];
  const crest = ([h, right, left, r], c, s, t, angle) => {
    const u = 0.5 + 0.5 * c;
    const x = THREE.MathUtils.lerp(left, right, u);
    const ripple = 1 + 0.053 * Math.sin(11 * angle + t * 2.8) + 0.035 * Math.cos(16 * angle + t);
    const wave = Math.sin(t * Math.PI) * fade(t, 0.11, 0.6);
    const y = t <= 0.112 ? Math.max(h, 0) : Math.max(0, h + wave * (0.019 * Math.sin(angle * 5 + t * 4) + 0.21 * kick));
    return [x, y, s * r * ripple];
  };
  add('bronze', loft(bank, low ? 12 : 42, low ? 9 : 18, crest));

  function breaker(material, path, steps, segments = 8) {
    const sweep = ([x, y, z, width, thickness], c, s, t, theta) => {
      const a = point(sample(path, Math.max(t - 0.002, 0)));
      const b = point(sample(path, Math.min(t + 0.002, 1)));
      const tangent = b.sub(a).normalize();
      const across = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const normal = new THREE.Vector3().crossVectors(tangent, across);
      const groove = 1 + 0.086 * Math.sin(theta * 3 + 3 * t);
      return new THREE.Vector3(x, y, z)
        .addScaledVector(across, width * c * groove)
        .addScaledVector(normal, thickness * s * groove).toArray();
    };
    add(material, loft(path, segments, steps, sweep));
  }

  // 浪頭從尾下起勢，往前翻捲成中空的弧。每一組的高度與回浪有別。
  const shift = [0.018, -0.034, 0.054][variant];
  const spiral = [
    [-0.492, 0.077, 0.0, 0, 0], [-0.253, 0.196, 0.009, 0.076, 0.173],
    [-0.111, 0.278, 0.017, 0.097, 0.174], [0.033, 0.339, 0.006, 0.069, 0.157],
    [0.153, 0.338 + shift * 0.43, -0.012, 0.058, 0.131],
    [0.241, 0.295 + shift * 0.61, -0.021, 0.056, 0.112],
    [0.278 + shift, 0.209, -0.006, 0.051, 0.09],
    [0.245 + shift, 0.152, 0.006, 0.038, 0.055],
    [0.195 + shift, 0.158, 0.009, 0.025, 0.035],
    [0.173 + shift, 0.201, 0.019, 0, 0],
  ];
  breaker('bronze', spiral, low ? 12 : 32, low ? 6 : 14);

  // 以細小的鎏金邊沿著浪花外層收尾，不把輪廓之外的水珠懸在半空。
  sides.forEach((s) => {
    const flow = [
      [-0.496, 0.053, 0.086 * s, 0, 0],
      [-0.347, 0.104, 0.146 * s, 0.041, 0.068],
      [-0.167, 0.19, 0.149 * s, 0.059, 0.062],
      [-0.046, 0.274 + shift, 0.132 * s, 0.037, 0.062],
      [0.055, 0.294 + shift, 0.132 * s, 0.047, 0.047],
      [0.131, 0.262 + shift, 0.122 * s, 0.035, 0.041],
      [0.152, 0.212 + shift, 0.126 * s, 0.026, 0.033],
      [0.129, 0.178 + shift, 0.119 * s, 0.016, 0.021],
      [0.098, 0.186 + shift, 0.111 * s, 0, 0],
    ];
    breaker('teal', flow, low ? 10 : 25, low ? 5 : 10);
    if (low) return;
    const froth = [
      [-0.338, 0.153, 0.164 * s, 0, 0],
      [-0.207, 0.207, 0.169 * s, 0.013, 0.019],
      [-0.121, 0.277 + shift, 0.163 * s, 0.027, 0.019],
      [-0.028, 0.311 + shift, 0.157 * s, 0.014, 0.02],
      [0.05, 0.314 + shift, 0.157 * s, 0.022, 0.023],
      [0.104, 0.296 + shift, 0.149 * s, 0.023, 0.02],
      [0.137, 0.249 + shift, 0.151 * s, 0.018, 0.02],
      [0.133, 0.218 + shift, 0.134 * s, 0, 0],
    ];
    breaker('gold', froth, 24, 8);
    breaker('bronze', [
      [-0.655, 0.067, 0.044 * s, 0, 0],
      [-0.591, 0.105, 0.083 * s, 0.027, 0.027],
      [-0.505, 0.194, 0.128 * s, 0.04, 0.031],
      [-0.448, 0.247, 0.136 * s, 0.028, 0.036],
      [-0.41, 0.241, 0.138 * s, 0.026, 0.025],
      [-0.392, 0.209, 0.131 * s, 0, 0],
    ], 15, 7);
    breaker('gold', [
      [-0.733, 0.033, 0.103 * s, 0, 0],
      [-0.61, 0.063, 0.147 * s, 0.012, 0.023],
      [-0.493, 0.117, 0.166 * s, 0.024, 0.031],
      [-0.423, 0.176, 0.169 * s, 0.021, 0.029],
      [-0.387, 0.19, 0.171 * s, 0.023, 0.019],
      [-0.351, 0.179, 0.172 * s, 0.017, 0.021],
      [-0.315, 0.147, 0.167 * s, 0, 0],
    ], 18, 7);
    breaker('gold', [
      [-0.285, 0.025, 0.179 * s, 0, 0],
      [-0.205, 0.037, 0.213 * s, 0.008, 0.009],
      [-0.129, 0.067, 0.204 * s, 0.012, 0.013],
      [-0.056, 0.088, 0.195 * s, 0.015, 0.011],
      [0.019, 0.092, 0.168 * s, 0.012, 0.013],
      [0.071, 0.072, 0.161 * s, 0.007, 0.012],
      [0.107, 0.062, 0.141 * s, 0, 0],
    ], 14, 7);
    breaker('bronze', [
      [-0.257, 0.019, 0.176 * s, 0, 0],
      [-0.149, 0.056, 0.192 * s, 0.023, 0.031],
      [-0.03, 0.087, 0.176 * s, 0.028, 0.035],
      [0.054, 0.083, 0.159 * s, 0.023, 0.023],
      [0.152, 0.046, 0.122 * s, 0, 0],
    ], 13, 6);
  });
}

export default function dolphin(b, variant = 0, mount = 'gold') {
  // 山牆浮雕使用原來的輪廓，殿內金像才需要近看的鑲眼和唇紋。
  const hall = !!mount.isMaterial;
  const key = hall ? variant + 3 : variant;
  if (!castings.has(key)) {
    const fine = build(variant, false, hall);
    const simple = new Map(build(variant, true, hall));
    fine.forEach(([material, geometry]) => {
      geometry.userData.detailDistance = 95;
      geometry.userData.statuary = hall;
      geometry.userData.nearDistance = 12;
      geometry.userData.distant = simple.get(material);
    });
    castings.set(key, fine);
  }
  const metal = hall ? gilt(mount) : mount;
  castings.get(key).forEach(([material, geometry]) => {
    b.add(material === 'gold' ? metal : material, geometry);
  });
}
