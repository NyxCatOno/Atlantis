import * as THREE from 'three';

// 地中海的金帶鯛、海鯛（金頭鯛與雙帶海鯛共用體型）、沙丁魚與隆頭魚。單位為全長，
// 魚吻在 +X，兩側在 ±Z。半截面的上下緣、厚度和尾柄各自控制。
export const fishTypes = [
  { name: '金帶鯛', size: .413, height: .924, width: .931, eye: .028, tail: .135, rate: 1.75 },
  { name: '海鯛', size: .441, height: 1.085, width: .969, eye: .032, tail: .148, rate: 1.57 },
  { name: '沙丁魚', size: .207, height: .58, width: .677, eye: .022, tail: .093, rate: 2.72 },
  { name: '虹彩隆頭魚', size: .284, height: .672, width: .77, eye: .021, tail: .081, rate: 1.96 },
];

const outline = [
  [0, .004, .009, .005], [.012, .019, .027, .017], [.038, .046, .048, .031],
  [.075, .069, .064, .043], [.138, .102, .091, .058], [.205, .126, .115, .066],
  [.30, .144, .134, .071], [.38, .146, .135, .068], [.48, .136, .118, .062],
  [.58, .108, .085, .048], [.68, .063, .047, .033], [.742, .034, .029, .02],
  [.792, .026, .023, .011], [.826, .032, .028, .0035],
];

function profile(t, field) {
  let i = 1;
  while (i < outline.length - 1 && outline[i][0] < t) i += 1;
  const a = outline[Math.max(0, i - 2)][field];
  const b = outline[i - 1][field];
  const c = outline[i][field];
  const d = outline[Math.min(outline.length - 1, i + 1)][field];
  const k = (t - outline[i - 1][0]) / (outline[i][0] - outline[i - 1][0]);
  return b + .5 * k * (c - a + k * ((2 * a - 5 * b + 4 * c - d) + k * (3 * (b - c) + d - a)));
}

export default function fishForm(species, close) {
  const { height, width, eye, tail } = fishTypes[species];
  const long = species > 1;
  const sardine = species === 2;
  const wrasse = species === 3;
  const pos = [];
  const region = [];
  const indices = [];
  const membranes = [];
  function point(t, y, z, part, u = 0, v = 0) {
    pos.push(.5 - t, y, z);
    region.push(part, u, v);
  }
  function quad(a, b, c, d, reverse = false) {
    // 水中霧化依靠深度。只有貼著魚腹的胸鰭可混合，外輪廓上的鰭仍須寫入深度。
    const target = region[3 * a] === 4 ? membranes : indices;
    if (reverse) target.push(a, c, b, c, a, d);
    else target.push(a, b, c, c, d, a);
  }
  function band(m, n, emit, reverse = false) {
    const base = pos.length / 3;
    for (let i = 0; i <= m; i += 1) {
      for (let j = 0; j <= n; j += 1) {
        emit(i / m, j / n);
        if (i > 0 && j > 0) {
          const a = base + (i - 1) * (n + 1) + j - 1;
          quad(a, a + 1, a + n + 2, a + n + 1, reverse);
        }
      }
    }
  }

  const sides = close ? 20 : 10;
  const stations = close ? 43 : 19;
  for (let i = 0; i <= stations; i += 1) {
    const t = .826 * (i / stations) ** 1.23;
    const high = profile(t, 1) * height;
    const low = profile(t, 2) * height;
    const side = profile(t, 3) * width;
    for (let j = 0; j < sides; j += 1) {
      const a = 2 * Math.PI * j / sides;
      const f = Math.sin(a);
      const y = f * (f < 0 ? low : high);
      const cover = .049 * Math.exp(-(((t - .201 + y * y * 3.3) / .019) ** 2));
      const lip = y / height + .009 + t * .13 - .005 * Math.sin(45 * t);
      const jaw = 1 - THREE.MathUtils.smoothstep(t, .014, .068);
      const mouth = .137 * Math.exp(-((lip / .005) ** 2)) * jaw;
      const muzzle = jaw * (.009 * Math.exp(-(((lip - .008) / .01) ** 2))
        + .006 * Math.exp(-(((lip + .007) / .008) ** 2)));
      const fork = .027 * f * f * THREE.MathUtils.smoothstep(t, .741, .826);
      point(t - fork - muzzle, y, side * Math.cos(a) * (1 + cover - mouth), 0, t, f);
      if (i > 0) {
        const left = (i - 1) * sides + j;
        const next = (i - 1) * sides + ((j + 1) % sides);
        quad(left, next, next + sides, left + sides);
      }
    }
  }
  for (let j = 1; j < sides - 1; j += 1) {
    const end = sides * stations;
    indices.push(0, j + 1, j, end, end + j, end + j + 1);
  }

  // 尾鰭以尾柄為起點，鰭條向兩葉延伸。隆頭魚的尾緣較圓。
  band(close ? 6 : 3, close ? 48 : 12, (u, v) => {
    const s = 2 * v - 1;
    const lobe = Math.abs(s);
    const fluting = .00163 * Math.cos(v * 48 * Math.PI);
    const tip = (wrasse ? .997 - .056 * lobe ** 2 : .903 + .097 * lobe ** 1.54)
      + fluting + .0036 * Math.sin(14 * v);
    const t = THREE.MathUtils.lerp(.784 + lobe * .013, tip, u);
    const y = s * (.025 * height + (tail - .025 * height) * u ** 1.16);
    point(t, y, u * (.0043 * s * s + fluting * .38), 1, u, v);
  });
  // 鰭條從背緣與腹緣長出。硬棘有一列高低依次變化的鰭峰。
  [1, -1].forEach((sign) => {
    const dorsal = sign === 1;
    const front = dorsal ? (sardine ? .344 : .192) : .499;
    const back = dorsal && sardine ? .544 : .716;
    const rays = dorsal ? (sardine ? 11 : 22) : 11;
    band(close ? 5 : 2, close ? rays * 2 : rays, (u, v) => {
      const base = front + (back - front) * v;
      const ridge = profile(base, dorsal ? 1 : 2) * height;
      const envelope = Math.sin(Math.PI * Math.max(.001, v)) ** .49;
      const rib = 1 + Math.cos(v * rays * 2 * Math.PI) * (.068 - .057 * v)
        + .025 * Math.sin(36 * v) + .043 * Math.cos(21 * v);
      const hump = .76 + .33 * Math.exp(-(((v - .177) / .19) ** 2));
      const fin = (dorsal ? .059 : .04) * (1 - v * .32) * Math.sqrt(height) * hump;
      const y = sign * (ridge - .007 + u * fin * envelope * rib);
      const t = base + u * (.031 + .038 * v);
      point(t, y, u * .0028 * Math.sin(9 * v), dorsal ? 2 : 3, u, v);
    }, !dorsal);
  });

  [-1, 1].forEach((sign) => {
    // 兩側胸鰭略向外張，根部和活動端的厚度分開。
    band(close ? 6 : 3, close ? 24 : 3, (u, v) => {
      const rib = Math.cos(v * 24 * Math.PI);
      const base = .21 + .023 * (v - .5) ** 2;
      const outer = .321 + .131 * v ** .72 + .002 * rib
        + .023 * Math.sin(Math.PI * v) - .006 * v ** 8;
      const t = THREE.MathUtils.lerp(base, outer, u);
      const y = height * (-.015 + (v - .5) * .032 - .045 * u
        + .051 * Math.sin(Math.PI * u) * (v - .5) + .074 * u * v
        - .008 * u * u * Math.sin(Math.PI * v));
      const z = width * (.064 + u * (.041 + .00094 * rib) + .018 * Math.sin(Math.PI * u));
      point(t, y, z * sign, 4, u, v);
    }, sign < 0);
    band(close ? 4 : 2, close ? 7 : 3, (u, v) => {
      const t = .278 + u * (.079 + .072 * v);
      const y = -.108 - u * (.071 + .006 * v) - .064 * u * (1 - u) * (1 - v);
      point(t, height * y, sign * width * (.031 + u * .018), 5, u, v);
    }, sign > 0);

    // 角膜有獨立曲率，瞳孔和虹膜在其局部平面上繪製。
    const eyeX = long ? .098 : .119;
    const y0 = (long ? .039 : .047) * height;
    const z0 = profile(eyeX, 3) * width * .87;
    band(close ? 5 : 3, close ? 28 : 9, (u, v) => {
      const a = 2 * Math.PI * v;
      const dx = Math.cos(a) * u;
      const dy = Math.sin(a) * u;
      const z = z0 + eye * (.33 * Math.sqrt(1 - u * u) - .267 * dx - .265 * dy - .145 * u ** 4);
      point(eyeX - eye * dx, y0 + eye * dy * .935, sign * z, 6, dx, dy);
    }, sign > 0);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('region', new THREE.Float32BufferAttribute(region, 3));
  geometry.setIndex(indices.concat(membranes));
  geometry.addGroup(0, indices.length, 0);
  geometry.addGroup(indices.length, membranes.length, 1);
  geometry.computeVertexNormals();
  // 角膜中心與周向的重複頂點給同一法線，高光跨越接縫時連續。
  const n = new THREE.Vector3();
  for (let i = 0; i < region.length; i += 3) {
    if (region[i] !== 6) continue;
    const x = region[i + 1];
    const y = region[i + 2];
    const r2 = x * x + y * y;
    const steep = .33 / Math.sqrt(Math.max(.07, 1 - r2)) + .58 * r2;
    n.set(.267 + steep * x, (.265 + steep * y) / .935, Math.sign(pos[i + 2])).normalize();
    geometry.attributes.normal.setXYZ(i / 3, n.x, n.y, n.z);
  }
  return geometry;
}
