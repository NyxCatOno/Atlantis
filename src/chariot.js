import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import equine from './equine.js';

const { PI } = Math;
const sides = [-1, 1];
const vector = (point) => new THREE.Vector3(...point);
const sphere = new THREE.SphereGeometry(1, 12, 8);
const bead = new THREE.SphereGeometry(1, 7, 5);
const sequence = (length, make) => Array.from({ length }, (_, i) => make(i, i / (length - 1)));

// 所有小件共用本體材質，每個實例只需要一組矩陣。翻模時同時翻轉繞序，
// 確保左右馬匹的羽軸、耳廓及眼窩在側光下均保有正確的法線。
export function castings(assembly) {
  const parts = new Map();
  function add(metal, geometry) {
    if (!parts.has(metal)) parts.set(metal, []);
    geometry.deleteAttribute('uv');
    parts.get(metal).push(geometry);
    return geometry;
  }

  function beadAt(metal, p, rx, ry = rx, rz = rx, tilt = 0, yaw = 0) {
    const base = rx < 0.022 ? bead : sphere;
    add(metal, base.clone().scale(rx, ry, rz).rotateX(tilt).rotateY(yaw).translate(...p));
  }

  function wire(metal, points, radius, steps = 12, edges = 6) {
    const curve = new THREE.CatmullRomCurve3(points.map(vector));
    add(metal, new THREE.TubeGeometry(curve, steps, radius, edges));
  }

  // 羽片與鬃毛沿中心線逐段收尖。翼面有一條略高的脊線以及不等寬的羽瓣。
  function plume(metal, path, width, normal, thickness, steps = 8) {
    const spine = new THREE.CatmullRomCurve3(path.map(vector));
    const hint = vector(normal);
    const span = new THREE.Vector3();
    const up = new THREE.Vector3();
    const p = new THREE.Vector3();
    const positions = [];
    const index = [];
    const profile = [[1, 0], [0.55, 0.55], [0, 1.22], [-0.55, 0.62],
      [-1, 0], [-0.5, -0.55], [0, -1.12], [0.55, -0.42]];
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const point = spine.getPoint(t);
      const tangent = spine.getTangent(t);
      span.crossVectors(hint, tangent).normalize();
      up.crossVectors(tangent, span);
      const u = t * (width.length - 1);
      const segment = Math.min(width.length - 2, Math.floor(u));
      const radius = THREE.MathUtils.lerp(width[segment], width[segment + 1], u - segment);
      profile.forEach(([x, y], j) => {
        p.copy(point).addScaledVector(span, x * radius).addScaledVector(up, y * radius * thickness);
        positions.push(p.x, p.y, p.z);
        if (!i) return;
        const a = (i - 1) * 8 + j;
        const b = (i - 1) * 8 + (j + 1) % 8;
        index.push(a, b, a + 8, b, b + 8, a + 8);
      });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    add(metal, geometry);
  }

  function bake(b, x, y, z, yaw = 0, scale = 1, mirror = false) {
    parts.forEach((elements, mat) => {
      const geometry = mergeGeometries(elements);
      if (mirror) {
        geometry.scale(-1, 1, 1);
        const ids = geometry.index.array;
        for (let k = 0; k < ids.length; k += 3) {
          const a = ids[k];
          ids[k] = ids[k + 1];
          ids[k + 1] = a;
        }
      }
      if (assembly) {
        geometry.scale(scale, scale, scale).rotateY(yaw).translate(x, y, z);
        assembly.add(mat, geometry);
        return;
      }
      geometry.userData.detailDistance = 145;
      geometry.userData.statuary = true;
      b.add(mat, geometry, x, y, z, yaw, 0, 0, scale, scale, scale);
    });
  }
  return { add, wire, beadAt, plume, bake };
}

function horseHead(work, neck) {
  const { add, plume, wire, beadAt } = work;
  sides.forEach((s) => {
    const n = (x, y, z) => neck(s * x, y, z);
    // 耳尖向外、耳窩略朝前。眉骨在深色的鑲石眼上方形成陰影。
    const ear = [n(0.059, 2.035, 0.947), n(0.069, 2.135, 0.949),
      n(0.093, 2.214, 0.973), n(0.099, 2.249, 0.995)];
    plume('gold', ear, [0.036, 0.05, 0.032, 0.001], [0, 0, 1], 0.59);
    plume('bronze', [n(0.071, 2.12, 0.969), n(0.08, 2.17, 0.987),
      n(0.095, 2.221, 0.994)], [0.003, 0.028, 0.002], [0, 0, 1], 0.28, 6);
    beadAt('bronze', n(0.111, 1.934, 1.103), 0.023, 0.021, 0.032, -0.21, s * -0.3);
    beadAt('dark', n(0.117, 1.934, 1.103), 0.021, 0.017, 0.023, -0.21, s * -0.3);
    wire('gold', [n(0.125, 1.929, 1.069), n(0.126, 1.915, 1.101),
      n(0.114, 1.927, 1.132)], 0.005, 7);
    wire('gold', [n(0.123, 1.936, 1.069), n(0.128, 1.956, 1.104),
      n(0.113, 1.941, 1.141)], 0.007, 8);
    beadAt('bronze', n(0.079, 1.65, 1.37), 0.012, 0.024, 0.013, 0.556, s * 0.53);
    wire('bronze', [n(0.06, 1.625, 1.261), n(0.067, 1.589, 1.3),
      n(0.043, 1.557, 1.359), n(0, 1.558, 1.384)], 0.005);
    // 面革、頰革、銜環。銜環的耳端亦是韁繩的固定點。
    wire('bronze', [n(0, 2.096, 0.889), n(0.105, 2.016, 0.979),
      n(0.132, 1.907, 1.027), n(0.121, 1.83, 1.102),
      n(0.079, 1.692, 1.234), n(0.085, 1.615, 1.27)], 0.014, 14);
    wire('bronze', [n(0.117, 1.988, 1.012), n(0.117, 2.004, 1.06),
      n(0.092, 2.017, 1.132), n(0.047, 2.025, 1.173), n(0, 2.026, 1.185)], 0.013);
    beadAt('gold', n(0.119, 1.986, 1.012), 0.021);
    wire('bronze', [n(0, 1.607, 1.213), n(0.084, 1.669, 1.243),
      n(0.088, 1.726, 1.295), n(0.048, 1.739, 1.355), n(0, 1.743, 1.372)], 0.013);
    beadAt('gold', n(0.085, 1.687, 1.247), 0.019);
    beadAt('gold', n(0.093, 1.648, 1.248), 0.014);
    beadAt('gold', n(0.128, 1.845, 1.091), 0.034);
    beadAt('teal', n(0.152, 1.845, 1.091), 0.016);
    add('gold', new THREE.TorusGeometry(0.053, 0.008, 6, 18)
      .rotateY(PI / 2).translate(...n(0.091, 1.615, 1.27)));
  });
  beadAt('gold', neck(0, 1.743, 1.379), 0.021, 0.018, 0.013, 0.63);
  beadAt('gold', neck(0, 2.012, 1.198), 0.048, 0.067, 0.025, 0.61);
  beadAt('teal', neck(0, 2.021, 1.216), 0.025, 0.032, 0.017, 0.61);
  // 項毛沿弓頸後掠，額前另有鬃綹。
  sequence(15, (i, t) => {
    const a = t * 1.24;
    const h = 1.53 + 0.565 * Math.cos(a);
    const z = 0.96 - 0.56 * Math.sin(a);
    const sway = 0.071 * Math.sin(i * 1.6);
    const end = z - 0.215 - 0.046 * Math.sin(i * 0.63);
    plume('gold', [neck(0, h - 0.08, z + 0.04), neck(sway * 0.34, h + 0.066, z - 0.032),
      neck(sway, h + 0.054, z - 0.149), neck(sway + 0.056, h - 0.043, end)],
    [0.032, 0.063, 0.047, 0.002], [1, 0, 0], 0.78, 8);
  });
  sides.forEach((s) => {
    plume('gold', [neck(0, 2.084, 0.926), neck(0.012 * s, 2.131, 1.033),
      neck(0.017 * s, 2.086, 1.118), neck(0.037 * s, 2.023, 1.154)],
    [0.037, 0.041, 0.032, 0.002], [0, 0, 1], 0.65, 8);
  });
}

function flight(work, rise, pose, side, flare) {
  const { plume, wire } = work;
  const height = [0.0, 0.11, 0.24][pose] + flare;
  const shoulder = rise(0.175 * side, 1.419, 0.36);
  const w = (x, y, z) => [x * side, y + height, z];
  const normal = [side, -0.2, 0.18];
  const elbow = w(0.342, 1.94, 0.516);
  const joint = w(0.446, 2.216, 0.298);
  // 翼骨的上緣與肩部相連，後緣逐片覆瓦。初級飛羽長而尖，次級飛羽向背部收攏。
  plume('gold', [shoulder, elbow, joint, w(0.493, 2.331, -0.08)],
    [0.142, 0.139, 0.118, 0.009], normal, 0.57);
  sequence(12, (i, t) => {
    const spread = t * PI * 0.48;
    const root = w(0.412 - t * 0.129, 2.171 - t * 0.59, 0.356 - t * 0.11);
    const x = 0.537 - t * 0.186 + 0.016 * Math.sin(i * 2);
    const y = 2.698 - 1.081 * Math.sin(spread);
    const z = -1.045 - 0.309 * Math.sin(t * PI) + 0.438 * t;
    const mid = w(x - 0.07, (root[1] - height + y) * 0.5 + 0.117,
      (root[2] + z) * 0.5 + 0.054);
    const tip = w(x, y + 0.042 * Math.cos(i * 2), z);
    const leading = w(x - 0.026, y + 0.014, z + 0.226);
    plume('gold', [root, mid, leading, tip],
      [0.045, 0.107, 0.118 - 0.034 * t, 0.073 - 0.024 * t, 0.001], normal, 0.29, 9);
    if (i < 9) {
      wire('bronze', [root, [mid[0] + side * 0.037, mid[1], mid[2]],
        [leading[0] + side * 0.033, leading[1], leading[2]], tip], 0.005, 12, 4);
    }
  });
  // 兩排短翼覆羽，用弧形羽軸帶出深淺層次。
  [0, 1].forEach((row) => {
    sequence(row ? 7 : 9, (i, t) => {
      const x = 0.45 - 0.141 * t + 0.052 * row;
      const y = 2.213 - t * 0.66;
      const l = row ? 0.34 : 0.79;
      const dz = 0.41 - t * 0.04;
      plume('gold', [
        w(x - 0.069, y - 0.056, dz), w(x, y + 0.042, dz - l * 0.24),
        w(x + 0.015, y + 0.053, dz - l * 0.58),
        w(x + 0.032, y + (0.146 - 0.138 * t) * l, dz - l),
      ], [0.015, 0.092, 0.078, 0.001], normal, 0.47, 8);
      if (!row) {
        wire('bronze', [w(x - 0.045, y, dz), w(x + 0.061, y + 0.044, dz - 0.329),
          w(x + 0.062, y + 0.046, dz - 0.503),
          w(x + 0.033, y + (0.146 - 0.138 * t) * l, dz - l)], 0.0036, 9, 5);
      }
    });
  });
}

function horseBody(work, anatomy, pose, sign) {
  const { add, plume, wire, beadAt } = work;
  const { body, neck, rise, feet } = anatomy;
  // 同組兩匹的前臂擺幅相差幾度。繞肘部轉動時，沿肩胛平順收回原有輪廓。
  const change = (x, y, z) => {
    if (sign > 0 || z < 0.16) return [x, y, z, 0];
    const h = 1.143 + pose * 0.13;
    const weight = THREE.MathUtils.smoothstep(z, 0.16, 0.46)
      * (1 - THREE.MathUtils.smoothstep(y, h - 0.32, h + 0.09));
    const angle = weight * (x > 0 ? -0.159 : 0.093);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [x, h + c * (y - h) - s * (z - 0.518), 0.518 + (y - h) * s + (z - 0.518) * c, angle];
  };
  const cast = body.clone();
  if (sign < 0) {
    const pos = cast.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const [x, y, z] = change(pos.getX(i), pos.getY(i), pos.getZ(i));
      pos.setXYZ(i, x, y, z);
    }
    cast.computeVertexNormals();
  }
  add('gold', cast);
  horseHead(work, neck);
  feet.forEach(({ anchor, tilt }) => {
    const edge = [[0, -0.069], [0.076, -0.069], [0.079, -0.055],
      [0.069, -0.025], [0.058, 0.008], [0.049, 0.021], [0, 0.03]];
    const hoof = new THREE.LatheGeometry(edge.map(([r, y]) => new THREE.Vector2(r, y)), 14);
    const pos = hoof.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const z = pos.getZ(i) * 1.14 - pos.getY(i) * 0.421;
      pos.setZ(i, z);
    }
    hoof.computeVertexNormals();
    const [x, y, z, angle] = change(...anchor);
    add('bronze', hoof.rotateX(tilt + angle).translate(x, y, z));
  });
  // 尾根略拱，長尾以不同寬度的帶狀鑄片交疊朝車軸側翻卷。
  sequence(9, (i, t) => {
    const f = 0.093 * Math.sin(i * 1.557);
    const h = 0.786 - t * 0.329;
    const end = -1.425 + 0.159 * Math.sin(i * 2.57);
    plume('gold', [rise(0, 1.434, -0.724), rise(f * 0.31, 1.427, -0.948),
      [f, 1.229, -1.162], [f * 1.27 + 0.054, 0.878, -1.302], [f + 0.096, h, end]],
    [0.034, 0.074, 0.067, 0.071, 0.002], [1, 0, 0], 0.86, 11);
  });
  sides.forEach((s) => {
    flight(work, rise, pose, s, 0.063 * sign * s);
    // 胸帶沿胸肌包覆，兩側以金釘扣在挽索上。
    const strap = [rise(0, 1.063, 0.745), rise(s * 0.17, 1.119, 0.699),
      rise(s * 0.271, 1.212, 0.606), rise(s * 0.28, 1.335, 0.415),
      rise(s * 0.188, 1.523, 0.328), rise(0, 1.64, 0.333)];
    wire('bronze', strap, 0.044, 15);
    strap.slice(1, 4).forEach((p) => {
      beadAt('gold', p, 0.053);
      beadAt('bronze', [p[0] + 0.04 * s, p[1], p[2] + 0.022], 0.017);
    });
  });
  beadAt('gold', rise(0, 1.071, 0.764), 0.096, 0.106, 0.044);
  sequence(12, (i) => {
    const t = PI * i / 6;
    beadAt('bronze', rise(0.07 * Math.sin(t), 1.071 + 0.08 * Math.cos(t), 0.791), 0.008);
  });
  beadAt('teal', rise(0, 1.072, 0.8), 0.044, 0.056, 0.018);
}

function team(b) {
  const scale = 1.73;
  const rigging = castings();
  const layout = [[1.026, 7.327, 0.049], [2.965, 5.964, 0.124], [4.872, 4.288, 0.201]];
  layout.forEach(([offset, lead, yaw], pose) => {
    const anatomy = equine(pose);
    sides.forEach((sign) => {
      const work = castings(rigging);
      const x = offset * sign;
      const z = lead + 0.103 * sign * (pose === 1 ? -1 : 1);
      horseBody(work, anatomy, pose, sign);
      work.bake(b, x, 0, z, yaw * sign, scale, sign < 0);
      const point = (p) => [
        x + scale * sign * (p[0] * Math.cos(yaw) + p[2] * Math.sin(yaw)),
        p[1] * scale,
        z + scale * (p[2] * Math.cos(yaw) - p[0] * Math.sin(yaw)),
      ];
      const bit = point(anatomy.neck(-0.093, 1.617, 1.27));
      const withers = point(anatomy.rise(-0.28, 1.273, 0.47));
      rigging.wire('bronze', [bit, [x - sign * 0.574, bit[1] - 0.197, z + 1.146],
        [x - sign * 0.665, 2.63 + 0.123 * pose, z - 0.43],
        [sign * 0.24, 3.05, 1.77]], 0.024, 28);
      rigging.wire('gold', [withers, [x - sign * 0.647, 1.962, z - 0.222],
        [sign * (0.687 + pose * 0.47), 1.491, 1.538]], 0.041, 18);
    });
  });
  rigging.bake(b, 0, 0, 0);
}

// 戰車圓轂共軸，輪輻在金箍內咬合。車軸的局部高度 1.26，
// 六馬胸帶接在下橫梁，駕者的雙韁接在擋板最高處的兩枚繫環。
function wheel(work, side) {
  const { add, wire, beadAt, plume } = work;
  const half = side * PI / 2;
  const x = side * 2.54;
  const y = 1.26;
  const point = (radius, t, depth = 0) => [
    x + side * depth, y + radius * Math.sin(t), radius * Math.cos(t),
  ];
  const rim = [[1.064, -0.121], [1.104, -0.146], [1.216, -0.146], [1.26, -0.114],
    [1.26, 0.114], [1.216, 0.146], [1.104, 0.146], [1.064, 0.121], [1.064, -0.121]];
  const hub = [[0, -0.247], [0.287, -0.247], [0.306, -0.207], [0.266, -0.157],
    [0.25, 0.141], [0.298, 0.162], [0.296, 0.227], [0.273, 0.251], [0.187, 0.27],
    [0.167, 0.342], [0.101, 0.362], [0, 0.369]];
  [rim, hub].forEach((profile) => {
    const geometry = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 64);
    add('bronze', geometry.rotateZ(-half).translate(x, y, 0));
  });
  const circle = (radius, tube, offset, metal = 'gold') => {
    add(metal, new THREE.TorusGeometry(radius, tube, 7, radius > 1 ? 64 : 28)
      .rotateY(half).translate(x + side * offset, y, 0));
  };
  circle(1.23, 0.026, 0.125);
  circle(1.088, 0.028, 0.131);
  circle(1.088, 0.021, -0.135);
  circle(1.223, 0.023, -0.128);
  circle(0.277, 0.022, 0.242);
  circle(0.169, 0.031, 0.308);
  beadAt('teal', point(0, 0, 0.353), 0.078, 0.128, 0.128);
  sequence(10, (i) => {
    const t = i * PI / 5;
    plume('gold', [point(0.216, t), point(0.419, t), point(0.856, t), point(1.147, t)],
      [0.072, 0.045, 0.051, 0.073], [1, 0, 0], 1.36, 7);
    wire('bronze', [point(0.25, t, 0.082), point(0.439, t, 0.063),
      point(0.822, t, 0.057), point(1.071, t, 0.082)], 0.012, 7);
    beadAt('gold', point(1.152, t, 0.147), 0.036, 0.042, 0.042);
    beadAt('gold', point(0.235, t, 0.262), 0.025);
    sequence(3, (j) => {
      beadAt('teal', point(1.161, t + PI * (j + 1) / 20, 0.148), 0.023, 0.026, 0.026);
    });
  });
}

// 弧形車前擋。內外兩層鑄板沿捲邊收口，向車後降低，留出登車口。
function rail(work) {
  const { add, wire, beadAt, plume } = work;
  const wall = (t, h, offset = 0) => {
    const end = Math.max(0, Math.abs(t) - PI / 2);
    const a = THREE.MathUtils.clamp(t, -PI / 2, PI / 2);
    const width = 2.191 + offset + h * 0.073;
    const front = 1.695 + offset + h * 0.075;
    const rise = 1.608 - 0.422 * Math.abs(Math.sin(a)) ** 2 - 1.2 * end;
    return [Math.sin(a) * width, 1.442 + rise * h, Math.cos(a) * front - end * 2.45];
  };
  const edge = 2.14;
  const shell = [];
  const faces = [];
  const profile = [[0, -0.082], [0, 0.017], [1, 0.017], [1, -0.082], [0, -0.082]];
  sequence(81, (i, u) => {
    const angle = (u * 2 - 1) * edge;
    profile.forEach(([h, dz], j) => {
      shell.push(...wall(angle, h, dz));
      if (i === 0 || j === 0) return;
      const a = (i - 1) * 5 + j - 1;
      faces.push(a, a + 5, a + 1, a + 1, a + 5, a + 6);
    });
  });
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(shell, 3));
  body.setIndex(faces);
  body.computeVertexNormals();
  add('gold', body);
  [0, 0.126, 0.886, 1].forEach((h) => {
    wire(h === 1 ? 'gold' : 'bronze', sequence(61, (i, u) => wall((u * 2 - 1) * edge, h, 0.015)),
      h === 1 || h === 0 ? 0.069 : 0.028, 92, 8);
  });
  sequence(15, (i, t) => {
    const a = (t * 2 - 1) * 1.735;
    const c = wall(a, 0.492, 0.024);
    const n = [Math.sin(a), 0, Math.cos(a)];
    const size = 0.328 - 0.1 * Math.abs(Math.sin(a)) ** 2;
    if (i === 7) {
      beadAt('bronze', c, 0.419, 0.426, 0.077);
      add('gold', new THREE.TorusGeometry(0.401, 0.028, 8, 40).translate(...wall(a, 0.492, 0.057)));
      beadAt('teal', wall(a, 0.492, 0.076), 0.197, 0.211, 0.064);
    } else {
      beadAt('bronze', c, 0.136, size * 1.64, 0.052, 0, a);
      plume('gold', [wall(a, 0.121, 0.054), wall(a, 0.417, 0.076),
        wall(a, 0.683, 0.071), wall(a, 0.863, 0.05)],
      [0.008, 0.091, 0.075, 0.006], n, 0.594);
      beadAt('teal', wall(a, 0.502, 0.113), 0.047, 0.063, 0.03, 0, a);
    }
  });
  sides.forEach((s) => {
    wire('bronze', [wall(edge * s, 0), wall(edge * s, 1)], 0.065);
    beadAt('gold', wall(edge * s, 1), 0.103);
    add('gold', new THREE.TorusGeometry(0.113, 0.031, 7, 20)
      .rotateY(PI / 2).translate(0.242 * s, 3.063, 1.779));
    beadAt('bronze', [0.242 * s, 3.05, 1.771], 0.087);
  });
}

function vehicle(b) {
  const work = castings();
  work.add('bronze', new THREE.CylinderGeometry(0.182, 0.182, 5.632, 36)
    .rotateZ(PI / 2).translate(0, 1.26, 0));
  const deck = new THREE.Shape();
  deck.moveTo(-2.215, -1.334);
  deck.bezierCurveTo(-2.215, -1.75, -1.762, -1.73, 0, -1.73);
  deck.bezierCurveTo(1.762, -1.73, 2.215, -1.75, 2.215, -1.334);
  deck.lineTo(2.215, 0);
  deck.bezierCurveTo(2.215, 0.955, 1.242, 1.686, 0, 1.686);
  deck.bezierCurveTo(-1.242, 1.686, -2.215, 0.955, -2.215, 0);
  deck.lineTo(-2.215, -1.334);
  const floor = new THREE.ExtrudeGeometry(deck, {
    depth: 0.194, bevelThickness: 0.044, bevelSize: 0.05, bevelSegments: 3, curveSegments: 18,
  }).rotateX(PI / 2).translate(0, 1.509, 0);
  floor.setIndex(Array.from({ length: floor.attributes.position.count }, (_, i) => i));
  work.add('bronze', floor);
  work.add('bronze', new THREE.BoxGeometry(4.427, 0.129, 2.968)
    .translate(0, 1.399, -0.14));
  // 弧形底板與上層方形站板之間用兩道銅樑滿托。
  sides.forEach((s) => {
    work.add('bronze', new THREE.BoxGeometry(0.247, 0.219, 3.118).translate(1.94 * s, 1.395, -0.112));
    work.add('gold', new THREE.BoxGeometry(0.142, 0.156, 3.015).translate(2.164 * s, 1.398, -0.14));
    wheel(work, s);
  });
  work.wire('gold', [[-2.223, 1.422, -1.635], [0, 1.422, -1.748], [2.223, 1.422, -1.635]], 0.079, 24, 8);
  work.wire('bronze', [[-1.779, 1.419, 1.52], [0, 1.4, 1.83], [1.779, 1.419, 1.52]], 0.133);
  rail(work);
  work.bake(b, 0, 0, 0);
}

export default function chariot(b) {
  vehicle(b);
  team(b);
}
