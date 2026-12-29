import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';
import treasury from './treasury.js';
import { edging, inset, spun, wire } from './votiveMetal.js';
import harvestSkin, { libation } from './harvestSkin.js';

const { PI, sin, cos } = Math;
const tau = PI * 2;
const sides = [-1, 1];
const repeat = (count, fn) => Array.from({ length: count }, (_, i) => fn(i, i * tau / count));
const path = (points, radius, n = 24, closed = false) => new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed),
  n, radius, 6, closed,
);
const bead = (x, y, z, w, h = w, d = w) => new THREE.SphereGeometry(1, w < .005 ? 7 : 10, w < .005 ? 4 : 6)
  .scale(w, h, d).translate(x, y, z);

function goblet({ gold, bronze, teal, wine }) {
  gold.push(spun([
    [0, 0], [.093, 0, 0, .53], [.1, .004], [.1, .011], [.087, .017, 0, .32],
    [.079, .018, .0017], [.056, .021, .003], [.032, .035, .002], [.026, .051],
    [.019, .061, 0, .53], [.021, .064], [.018, .068, 0, .26], [.018, .116, 0, .42],
    [.028, .129], [.033, .14, 0, .37], [.048, .15], [.091, .166, .004],
    [.117, .181, .0062], [.129, .195, .0064], [.138, .213, .0054],
    [.143, .23, .0026], [.145, .238, 0, .38], [.145, .242, 0, .34],
    [.146, .269, 0, .42], [.148, .276], [.147, .278, 0, .48], [.15, .281],
    [.155, .285], [.155, .29], [.147, .292], [.14, .285], [.137, .244, 0, .39],
    [.132, .22], [.12, .198],
    [.089, .175], [.045, .16], [0, .158],
  ], 20));
  wine.push(spun([[.14, .246], [.137, .244], [.136, .2427], [.134, .242], [.13, .2418], [0, .2418]]));
  teal.push(spun([[.145, .242], [.146, .244], [.147, .268], [.146, .269]]));
  gold.push(wire(.147, .256, .01, 14, .0018));
  bronze.push(edging(.146, .241, .003), edging(.147, .271, .003), edging(.021, .111, .004));
  repeat(28, (j, a) => {
    const t = a + PI / 56;
    gold.push(bead(.148 * sin(t), .256 + (j % 2 ? .005 : -.005), .148 * cos(t), .0032));
  });
  sides.forEach((s) => {
    const ear = [[.119, .194], [.179, .218], [.207, .29], [.211, .337], [.185, .353],
      [.163, .342], [.161, .304], [.149, .281]];
    gold.push(path(ear.map(([x, y]) => [s * x, y, 0]), .008, 40));
    gold.push(bead(s * .15, .285, 0, .009, .0066, .0124),
      bead(s * .128, .198, 0, .011, .014, .018));
    bronze.push(path([[.125, .197], [.174, .22], [.194, .287], [.193, .307], [.18, .31],
      [.176, .3]].map(([x, y]) => [s * x, y, .005]), .003));
    gold.push(bead(s * .18, .298, .005, .0075));
  });
}

// 壺腹的雙股波紋間嵌銀線，兩側耳柄有三道聯結環。
function ewer({ bronze, gold, silver, teal }) {
  bronze.push(spun([
    [0, 0], [.124, 0, 0, .47], [.14, .01], [.142, .024, 0, .43], [.116, .04],
    [.107, .062, 0, .31], [.125, .085, .003], [.161, .119, .008], [.193, .171, .009],
    [.218, .228, .006], [.225, .257, .0028], [.227, .273, 0, .51],
    [.227, .344, 0, .51], [.225, .355, .0014], [.217, .375, .005],
    [.207, .391, .0061], [.191, .407, .005], [.142, .426, .003],
    [.103, .449, 0, .38], [.092, .476, 0, .44], [.088, .531, 0, .31],
    [.105, .587], [.142, .604, 0, .47], [.145, .62], [.137, .631],
    [.122, .633], [.114, .616], [.084, .575], [.077, .53], [.079, .474],
    [.118, .425], [.16, .392], [0, .363],
  ], 24));
  teal.push(spun([[.2275, .273], [.228, .276], [.228, .342], [.2275, .344]]));
  gold.push(edging(.228, .273, .005), edging(.228, .343, .005), edging(.14, .022, .004),
    edging(.094, .476, .005), edging(.142, .615, .006), edging(.09, .535, .003),
    wire(.2283, .308, .026, 13, .0031, 0, .0049));
  silver.push(wire(.2283, .308, .026, 13, .0023, PI, .0049));
  repeat(26, (_, a) => {
    const t = a + PI / 26;
    gold.push(bead(.228 * sin(t), .308, .228 * cos(t), .0095, .012, .0095));
  });
  sides.forEach((s) => {
    const points = [[.188, .404], [.251, .454], [.264, .56], [.225, .645],
      [.166, .641], [.108, .589]];
    bronze.push(path(points.map(([x, y]) => [s * x, y, 0]), .017, 40));
    gold.push(path(points.map(([x, y]) => [s * x, y, .015]), .0035, 40));
    for (let j = 0; j < 3; j += 1) {
      gold.push(edging(.018, .531 + j * .008, .0025).translate(s * .264, 0, 0));
    }
    gold.push(bead(s * .19, .404, 0, .023, .021, .032));
  });
}

function coloured(g, hex, tone = 1, rind = 0) {
  const p = g.attributes.position;
  const tint = new THREE.Color(hex).multiplyScalar(tone);
  const values = [];
  for (let i = 0; i < p.count; i += 1) {
    const k = .72 + .28 * g.attributes.normal.getY(i);
    values.push(tint.r * k, tint.g * k, tint.b * k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(values, 3));
  g.userData.rind = rind;
  return g;
}

// 葉面沿主脈對摺，淺色的側脈略高於葉肉。與同盤麥穗共用頂點色材質。
function leafVeins(leaf, hue, tone) {
  coloured(leaf, hue, tone);
  const { color, uv } = leaf.attributes;
  for (let i = 0; i < uv.count; i += 1) {
    const u = Math.abs(uv.getX(i) * 2 - 1);
    const length = uv.getY(i);
    const fleck = Math.cos(37 * length + 7 * u);
    const trace = u < .02 ? .68 : .13 * fleck;
    const factor = 1.35 + trace + .68 * length - .47 * u;
    color.setXYZ(i, color.getX(i) * (factor + .23 * trace), color.getY(i) * factor,
      color.getZ(i) * (factor - .3 * trace));
  }
  return leaf;
}

function pomegranate(fruit, rng, x, y, z, angle, hue) {
  const skin = new THREE.SphereGeometry(1, 28, 21);
  const p = skin.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const h = p.getY(i);
    const lobes = cos(6 * a + h * .46);
    const size = .058 + .0023 * lobes + .002 * h + .0017 * sin(3 * a + angle * 6);
    const dent = h * h * (.0053 + .0013 * lobes) * Math.max(0, Math.abs(h) - .74);
    p.setXYZ(i, size * p.getX(i), .052 * h - Math.sign(h) * dent, size * p.getZ(i));
  }
  skin.computeVertexNormals();
  coloured(skin, hue, 1, 1);
  const colors = skin.attributes.color;
  for (let i = 0; i < p.count; i += 1) {
    const v = .72 + rng() * .36;
    colors.setXYZ(i, colors.getX(i) * v,
      colors.getY(i) * v * (1.3 + .61 * sin(83 * p.getX(i))), colors.getZ(i) * v);
  }
  const calyx = new THREE.LatheGeometry([
    [0, .047], [.007, .048], [.009, .052], [.008, .055], [.015, .063],
    [.013, .063], [.006, .054], [0, .052],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 36);
  const rim = calyx.attributes.position;
  for (let i = 0; i < rim.count; i += 1) {
    if (rim.getY(i) > .06) {
      const a = Math.atan2(rim.getX(i), rim.getZ(i));
      const petal = cos(6 * a);
      rim.setXYZ(i, rim.getX(i) * (1. + .16 * petal), .061 + .0049 * petal,
        rim.getZ(i) * (1. + .16 * petal));
    }
  }
  calyx.computeVertexNormals();
  fruit.push(skin.rotateZ(angle).translate(x, y, z),
    coloured(calyx.rotateZ(angle).translate(x, y, z), 0x973c17));
}

// 烘入相鄰果粒和石榴底部的遮蔽，光照改變時仍會保留接觸處的層次。
function contacts(fruit) {
  const objects = fruit.filter((g) => g.userData.rind);
  objects.forEach((g) => g.computeBoundingSphere());
  const offset = new THREE.Vector3();
  objects.forEach((g) => {
    const { center, radius } = g.boundingSphere;
    const { position, color, normal } = g.attributes;
    const n = new THREE.Vector3();
    const p = new THREE.Vector3();
    const neighbours = objects.filter((other) => other !== g
      && center.distanceTo(other.boundingSphere.center) < radius + other.boundingSphere.radius + .024);
    for (let i = 0; i < position.count; i += 1) {
      p.fromBufferAttribute(position, i);
      n.fromBufferAttribute(normal, i);
      let occlusion = 0;
      for (const { boundingSphere: sphere } of neighbours) {
        offset.subVectors(sphere.center, p);
        const distance = Math.max(.001, offset.length());
        const shade = Math.min(1, sphere.radius / distance);
        occlusion += Math.max(0, offset.dot(n) / distance) * shade ** 3;
      }
      const weight = .31 + .69 / (1 + 1.24 * occlusion);
      color.setXYZ(i, color.getX(i) * weight, color.getY(i) * weight, color.getZ(i) * weight);
    }
  });
}

function platter({ silver, gold, fruit, leaves }, rng) {
  silver.push(spun([[0, 0], [.161, 0], [.17, .006], [.174, .016], [.236, .031],
    [.268, .057], [.29, .065], [.29, .071], [.277, .074], [.26, .065], [.234, .038],
    [.174, .022], [0, .022]]));
  gold.push(edging(.288, .071, .003), edging(.263, .065, .0024));
  // 每串的各層果粒逐漸縮短，梗沿盤內弧收攏。
  const clusters = [[-.121, -.081, 0x554063], [-.024, -.087, 0xbabc63],
    [.118, .018, 0x912f39], [.077, -.099, 0x5c333c], [.002, .04, 0x929c40]];
  clusters.forEach(([x, z, hue], cluster) => {
    for (let i = 0; i < 7; i += 1) {
      const width = 4 - Math.floor(i / 2);
      for (let k = 0; k < 3; k += 1) {
        for (let j = 0; j < width - k; j += 1) {
          const r = .012 + rng() * .0038;
          const sign = cluster % 2 ? 1 : -1;
          const px = x + (j - (width - k - 1) / 2) * .026 + sign * .008 * i + .006 * rng();
          const pz = z + .024 * i + rng() * .009;
          const shelf = Math.max(0, Math.hypot(px, pz) - .175) * .28;
          const py = .034 + k * .02 + .003 * rng() + shelf;
          fruit.push(coloured(bead(px, py, pz, r, r * (1.06 + .125 * sin(j + k * 3)), r),
            hue, .64 + .69 * rng(), .5));
        }
      }
    }
    const side = cluster % 2 ? -1 : 1;
    fruit.push(coloured(path([[x, .059, z + .02], [x + .006 * side, .077, z],
      [x + .028 * side, .089, z - .017], [x + .035 * side, .088, z - .024]],
    .0022, 9), 0x704921));
  });
  repeat(18, (i, a) => {
    const x = .206 * sin(a);
    const z = .213 * cos(a);
    if (x < -.126 && z < -.02) return;
    const hue = [0x4c2541, 0x582739, 0x93a945][i % 3];
    fruit.push(coloured(bead(x, .054, z, .013, .014, .014), hue, 1, .5));
  });
  repeat(9, (i, a) => {
    const leaf = new THREE.PlaneGeometry(1, 1, 12, 18);
    const p = leaf.attributes.position;
    for (let j = 0; j < p.count; j += 1) {
      const t = .5 + p.getY(j);
      const u = p.getX(j) * 2;
      const width = .045 * sin(PI * t) ** .67 * (1 + .052 * cos(41 * t + i));
      const bend = .0041 * cos(t * 8 + i) * u + .0013 * cos(37 * t + 7 * Math.abs(u));
      p.setXYZ(j, width * u + .007 * sin(4 * t + i), .023 + t * .019 + (t ** 3) * .021
        + .005 * Math.abs(u) + bend, .111 + .148 * t);
    }
    leaf.computeVertexNormals();
    leaf.rotateY(a + rng() * .42);
    leaves.push(leafVeins(leaf, 0x758543, .69 + .45 * rng()));
  });
  pomegranate(fruit, rng, -.096, .077, .125, -.67, 0xbd4922);
  pomegranate(fruit, rng, .145, .08, -.087, -.2, 0x9f2b12);
  pomegranate(fruit, rng, .057, .122, .044, .57, 0xc94d26);
  pomegranate(fruit, rng, -.068, .128, -.037, -.32, 0xa43321);
  contacts(fruit);
}

function harvest({ leaves }, rng) {
  // 麥稈穿過綁繩，讓穗端自然向兩面散開。
  repeat(7, (i) => {
    const offset = i - 3;
    const angle = offset * .114;
    const rotate = (shape) => shape.rotateY(angle).translate(0, .012 + .004 * (i % 3), 0);
    const length = .212 + rng() * .076;
    const h = .01 + rng() * .021;
    leaves.push(coloured(rotate(path([[0, 0, -.222], [0, 0, 0], [0, 0, .154],
      [0, h, length], [0, h + .028, length + .081]], .002, 13)), 0xcc9541));
    repeat(12, (j) => {
      const s = j % 2 ? 1 : -1;
      const z = length + .006 * j;
      const y = h + .002 * j;
      const grain = new THREE.SphereGeometry(1, 6, 4).scale(.004, .005, .011)
        .rotateY(.39 * s).translate(.004 * s, y, z);
      leaves.push(coloured(rotate(grain), j % 3 ? 0xeebb61 : 0xc19743));
      leaves.push(coloured(rotate(path([[.004 * s, y, z], [.012 * s, y + .008, z + .027],
        [.019 * s, y + .013, z + .046]], .00058, 3)), 0xeebe79));
    });
  });
  repeat(4, (i) => {
    leaves.push(coloured(edging(.012, 0, .002).rotateX(PI / 2)
      .translate(0, .014, .004 * i), 0x8c482b));
  });
}

function garland({ leaves, gold }, rng) {
  leaves.push(coloured(edging(.186, .011, .011), 0x644924));
  repeat(62, (i, a) => {
    const s = i % 2 ? 1 : -1;
    const g = new THREE.PlaneGeometry(1, 1, 4, 8);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j += 1) {
      const u = p.getX(j) * 2;
      const t = .5 + p.getY(j);
      const w = .02 * sin(PI * t) ** .77;
      p.setXYZ(j, w * u, .007 * Math.abs(u) + .02 * sin(t * 2.85) + .014 * t, .114 * t);
    }
    g.computeVertexNormals();
    g.rotateY(a + PI / 2 + .54 * s).translate(.186 * sin(a), .012 + rng() * .011, .186 * cos(a));
    leaves.push(leafVeins(g, i % 3 ? 0x607139 : 0x899348, .65 + rng() * .62));
    if (i % 4 === 0) gold.push(bead(.18 * sin(a), .043, .18 * cos(a), .009));
  });
}

function model(draw, rng) {
  const parts = { silver: [], gold: [], bronze: [], teal: [], leaves: [], fruit: [], wine: [] };
  draw(parts, rng);
  return Object.entries(parts).filter(([, items]) => items.length).map(([name, pieces]) => {
    if (['gold', 'bronze', 'silver'].includes(name)) pieces.forEach(inset);
    if (name === 'fruit') pieces.forEach((g) => {
      const mask = new Float32Array(g.attributes.position.count).fill(g.userData.rind);
      g.setAttribute('rind', new THREE.BufferAttribute(mask, 1));
    });
    const geo = mergeGeometries(pieces);
    geo.userData.detailDistance = 90;
    return [name, geo];
  });
}

export default function offerings(b) {
  const rng = seeded(2278);
  const surface = {
    gold: treasury(b.mats.gold, 'vessel'),
    bronze: treasury(b.mats.bronze, 'vessel'),
    silver: treasury(b.mats.silver, 'vessel'),
    wine: libation(),
    fruit: harvestSkin(),
    leaves: new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .54 }),
  };
  for (const metal of [surface.gold, surface.bronze, surface.silver]) metal.vertexColors = true;
  surface.gold.roughness = .25;
  surface.bronze.roughness = .34;
  const shade = new THREE.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const disk = new THREE.RingGeometry(.001, 1, 36, 10).rotateX(-PI / 2);
  const colors = [];
  const p = disk.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const radius = Math.hypot(p.getX(i), p.getZ(i));
    colors.push(.027, .013, .004, .69 * (1 - THREE.MathUtils.smoothstep(radius, .42, 1)));
  }
  disk.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  disk.userData.detailDistance = 90;
  const cup = model(goblet, rng);
  const jug = model(ewer, rng);
  const tray = model(platter, rng);
  const grain = model(harvest, rng);
  const wreath = model(garland, rng);
  sides.forEach((s) => {
    const x = s * 9.87;
    const place = (pieces, dx, dz, a) => pieces.forEach(([name, geometry]) => {
      b.add(surface[name] || name, geometry, x + dx, 1.383, 37.1 + dz, a);
    });
    const shadow = (dx, dz, r, height = .002) => {
      b.add(shade, disk, x + dx, 1.383 + height, 37.1 + dz, 0, 0, 0, r, 1, r);
    };
    shadow(-.39, .42, .18);
    shadow(-.06, -.06, .229);
    shadow(.243, .479, .299);
    shadow(.243, .479, .211, .023);
    shadow(.243, .479, .262, .024);
    repeat(7, (_, a) => shadow(.243 + .142 * sin(a), .479 + .142 * cos(a), .102, .025));
    repeat(22, (_, a) => shadow(-.988 + .187 * sin(a), .52 + .187 * cos(a), .065));
    place(grain, .934, .638, -1.525);
    place(cup, -.39, .42, s * .32);
    place(jug, -.06, -.06, -.19 * s);
    place(tray, .243, .479, -.43 * s);
    place(wreath, -.988, .52, .73 * s);
  });
}
