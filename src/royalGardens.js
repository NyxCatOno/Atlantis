import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import groves from './groves.js';
import harborGroves from './harborGroves.js';
import { seeded } from './builder.js';
import { palaceHeight } from './palace.js';
import { blade, foliage, husk } from './botany.js';
import { datePalm, palmStem } from './gardenPlants.js';
import palmLeaf from './palmLeaf.js';
import groundCover from './groundCover.js';
import flowerbeds from './flowerbeds.js';
import { plantStreetBeds } from './streetBeds.js';

// 苗圃按擋土牆、階梯與柱廊可用腹地分開定位。各列是東側的平面中心、寬、深與最高樹高。
// 東西兩庭保留對稱的行走路線，樹種、枝葉與高度分別取樣。
const plots = [
  // 北庭。沿石渠保留中央步道，偏高的林木遮蔽外牆下的空地。
  [50, -186, 13, 40, 22], [63, -175, 6, 23, 14], [93, -166, 39, 9, 17],
  [18, -186, 34, 3, 7], [90, -206, 13, 8, 15], [45, -229, 14, 6, 10],
  [128, -190, 10, 14, 17], [144, -183, 12, 4, 12],
  // 海牆內側，留出一整圈濱水步道。
  [168, -129, 15, 41, 27], [161, -69, 7, 63, 19], [161, -18, 6, 17, 18],
  [183, -44, 21, 6, 14], [205, -70, 5, 36, 15],
  [212, -24, 24, 10, 14], [226, -2, 12, 27, 17],
  [230, 34, 6, 27, 14], [212, 82, 17, 22, 16], [204, 101, 11, 9, 13],
  [163, 38, 5, 44, 16], [170, 82, 17, 28, 22], [174, 122, 10, 41, 19],
  [161, 153, 6, 12, 13], [134, 186, 17, 8, 14],
  // 王島門廊之後與第一層台基的走道。
  [93, 168, 37, 6, 12], [77, 212, 8, 19, 11],
  [44, 191.8, 17, 3.7, 12], [43, 224.3, 14, 3.7, 9],
  [128, -113, 12, 7, 14], [144, -116, 11, 11, 15],
  [20, -135.5, 28, 2.3, 8], [133, -9, 17, 4, 9],
  [71, 132, 11, 4, 10], [87, 159, 51, 3.3, 11],
  [29, 131, 16, 4, 9], [63, 147, 4, 16, 12],
  // 中層橫巷與上部迴廊。
  [99, -99, 24, 5, 14], [45, -118, 5, 25, 12],
  [101, -24, 19, 17, 17], [88, -61, 3, 41, 10],
  [98, 12, 16, 5, 11], [88, 48, 3, 44, 13],
  [58, 95, 27, 4, 11], [28, 120, 13, 4, 10],
  [115, 102, 4, 27, 13], [48, 107, 3, 13, 9],
  [69, -15.5, 15, 8, 14], [63, 55, 6, 7, 10],
  [43, 84, 30, 4, 10], [79, 68, 3, 23, 12],
];

// 原有花台中的第二層植栽。底土比石坪高 0.81。
const understorey = [
  [52, 208, 32, 23, 13], [63, 180.5, 12, 17, 6], [32, 167, 22, 4, 7],
  [141, -172, 26, 11, 10], [182, -30, 29, 15, 12], [201, 0, 13, 18, 6],
  [159, 125, 4, 36, 7], [180, 40, 22, 41, 11], [220, -44, 19, 21, 9],
  [216, -88, 8, 14, 7], [187, -132, 9, 19, 7], [108, 208, 20, 11, 7],
  [20, -228, 25, 15, 8], [136, 142, 23, 14, 9], [98, 85, 23, 12, 9],
  [67.5, -85.2, 15, 13, 8], [72, 70, 6, 24, 8], [43.52, -38, 13, 59, 11],
  [43, 43.61, 11, 8, 8], [38.1, 156, 39, 2, 4], [26, 95, 18, 3, 4],
  [50.3, 20.44, 2, 24, 3],
];

// 四種枝葉落在同張圖的不同區域；第一叢沿用庭園種子，其餘不影響植穴位置。
function herbSpray(pen, rng, kind) {
  const greens = [
    ['#6c813f', '#8b994d', '#849a56', '#556e38', '#8d9b5b', '#667845'],
    ['#6e854f', '#768951', '#95aa67', '#758d54', '#829a5f', '#6c824a'],
    ['#87994c', '#748641', '#889643', '#acac56', '#8ca453', '#95aa67'],
    ['#8f9950', '#788246', '#bbb367', '#8d9453', '#a9a957', '#768a4e'],
  ][kind];
  const colors = ['#fff3d6', '#bb8fc1', '#a279ab', '#cfaad9'];
  for (let i = 0; i < 36; i += 1) {
    pen.save();
    pen.translate((rng() - .5) * 129, 0);
    const angle = (rng() - .5) * .99;
    const length = (241 + rng() * 118) * (1 - Math.abs(angle) * .5);
    pen.rotate(angle);
    pen.fillStyle = kind === 3 ? '#98864b' : '#636b35';
    pen.fillRect(-1.2, -length, 2.4, length);
    const flowering = rng() < .24;
    for (let j = 1; j < 37; j += 1) {
      const t = j / 37;
      const sign = (j % 2 ? 1 : -1);
      pen.save();
      pen.translate(0, -length * t);
      pen.rotate(sign * (.42 + .72 * rng() - .31 * t));
      if (flowering && t > .8) {
        const flower = colors[Math.floor(rng() * colors.length)];
        pen.fillStyle = kind === 3 ? '#c3a668' : flower;
        pen.beginPath();
        pen.ellipse(0, -7.4, 3.5, 6.1, 0, 0, Math.PI * 2);
        pen.fill();
      } else {
        const reach = (12 + rng() * 23) * (1.4 - t);
        pen.fillStyle = greens[Math.floor(rng() * greens.length)];
        const width = 2 + rng() * 4.2;
        blade(pen, kind === 3 ? width * .65 : width, (kind === 3 ? -1.52 : -1.08) * reach,
          .13 * Math.sin(i + j * 2.17));
      }
      pen.restore();
    }
    pen.restore();
  }
}

// 十數公尺外用交叉的枝葉剪影取代細部的實體植株。
function herbs(rng) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const pen = canvas.getContext('2d');
  for (let i = 0; i < 4; i += 1) {
    pen.save();
    pen.translate((i % 2 + .5) * size / 2, (1 + Math.floor(i / 2)) * size / 2 - 5);
    pen.scale(1.22, 1.31);
    herbSpray(pen, i ? seeded(5093 + i) : rng, i);
    pen.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new THREE.MeshLambertMaterial({
    name: 'terrace herbs', map, alphaTest: .36, vertexColors: true, side: THREE.DoubleSide,
  });
  foliage(mat, 0.46);
  const shoots = [];
  for (let i = 0; i < 5; i += 1) {
    const a = i * Math.PI * .4 + .15 * Math.sin(i * 4.3);
    const x = Math.sin(a);
    const z = Math.cos(a);
    const plane = new THREE.PlaneGeometry(0.87, 1, 2, 2);
    const { position, normal, uv } = plane.attributes;
    const lean = 0.18 + 0.62 * rng();
    const colorsByVertex = [];
    for (let j = 0; j < position.count; j += 1) {
      const t = uv.getY(j);
      const u = i === 4 ? 1 - uv.getX(j) : uv.getX(j);
      uv.setXY(j, .5 * (i % 2 + u), .5 * (1 - Math.floor(i % 4 / 2) + t));
      const lateral = position.getX(j) * (0.71 + t * 0.36);
      const radial = 0.039 + 0.076 * t + t * t * lean * 0.53 - 0.19 * lateral ** 2;
      position.setXYZ(j, lateral * z + radial * x, t * (1.024 - 0.42 * lean * t),
        radial * z - lateral * x);
      normal.setXYZ(j, 0.62 * x + lateral * z, 0.73 - 0.27 * t, 0.62 * z - lateral * x);
      const tone = 0.24 + t * (1.47 - lean * 0.61);
      colorsByVertex.push(tone, tone, tone * (1.12 - 0.22 * t));
    }
    plane.normalizeNormals();
    plane.setAttribute('color', new THREE.Float32BufferAttribute(colorsByVertex, 3));
    shoots.push(plane);
  }
  const plant = mergeGeometries(shoots);
  plant.userData.detailDistance = 237;
  return { mat, geometry: plant };
}

// 庭園採用愛琴海一帶可見的羽狀複葉棕櫚輪廓。羽片斜向收尖，葉軸逐節向外彎垂。
function palms(b, rng) {
  const trunk = palmStem();
  const crowns = [datePalm(0), datePalm(1), datePalm(2)];
  const leaf = palmLeaf();
  let next = 0;
  return (x, z, h, r) => {
    const y = palaceHeight(x, z);
    const size = h * (.92 + .23 * rng());
    b.cyl('dark', x, y + .11, z, r + .17, r + .17, .22, 24);
    b.cyl('ashlar', x, y + .47, z, r - .09, r - .09, .69, 24);
    b.cyl('bronze', x, y + .75, z, r + .03, r + .03, .11, 24);
    b.cyl('limestone', x, y + .86, z, r + .05, r + .05, .14, 24);
    b.cyl('grass', x, y + .931, z, r - .26, r - .26, .09, 24);
    const yaw = rng() * 2 * Math.PI;
    const width = 0.873 + 0.123 * Math.sin(37 * yaw);
    const crown = crowns[next % crowns.length];
    next += 1;
    // 植穴固定。由幹基略為向外傾斜，樹冠沿主幹頂端重新向天生長。
    const tilt = .063 * Math.cos(yaw * 17.8) + .016;
    const lean = size * Math.sin(tilt);
    const spread = size * (1.065 + .11 * Math.sin(12.8 * yaw));
    b.add(husk, trunk, x, y + .96, z, yaw, tilt, 0, width, size, width);
    b.add(leaf, crown, x + lean * Math.sin(yaw), y + size * Math.cos(tilt) + .96,
      z + lean * Math.cos(yaw), yaw, tilt * .36, 0, spread, size, spread);
  };
}

export default function royalGardens(b) {
  const random = seeded(497511);
  const between = (a, c) => a + random() * (c - a);
  const canopy = groves(b, between);
  const shrubs = herbs(random);
  const signs = [-1, 1];
  const plants = flowerbeds(shrubs);
  const scatter = seeded(83237);
  const mixed = seeded(639513);
  const origin = new THREE.Vector3();
  function bush(x, y, z, yaw, spread, height, fine = false) {
    const choice = mixed();
    let kind = Math.floor(choice * 3);
    if (fine && choice < .66) kind = 3;
    plants.plant(kind + 8, origin.x + x, origin.y + y, origin.z + z, yaw, spread, height);
  }
  function bloom(x, y, z, height, choice) {
    const spread = height * (.84 + scatter() * .49);
    plants.plant(choice, origin.x + x, origin.y + y, origin.z + z,
      scatter() * Math.PI * 2, spread, height);
  }
  function flower(x, y, z, height) {
    const spread = height * between(.68, 1.39);
    bush(x, y, z, random() * Math.PI * 2, spread, height);
  }
  function hedge(w, d, existing, fringe) {
    const long = w > d;
    const span = Math.max(w, d) - (existing ? -0.86 : 0.89);
    const depth = Math.min(w, d);
    const soil = existing ? 0.8 : 0.52;
    const couple = scatter() > 0.5 ? [0, 2] : [1, 3];
    signs.forEach((s) => {
      for (let i = -span / 2; i < span / 2; i += 0.28 + scatter() * 0.32) {
        const u = i + (scatter() - 0.5) * 0.29;
        const bank = existing ? fringe - 1.07 : -0.47;
        const v = s * (depth / 2 + bank - scatter() * 0.31);
        const x = long ? u : v;
        const z = long ? v : u;
        const h = (existing ? 0.991 : 0.498) + 0.197 * Math.sin(i * 1.62) + 0.38 * scatter();
        const scale = h * (0.86 + 0.27 * scatter());
        bush(x, soil, z, scatter() * 6.28, scale, h * .86);
        if (existing) {
          const outer = s * (0.31 + 0.19 * scatter());
          const height = 0.74 + 0.29 * scatter();
          bush(x + (long ? 0 : outer), soil + .06, z + (long ? outer : 0),
            scatter() * 6.28, .83 + mixed() * .26, height * .87, true);
        }
        if (scatter() > 0.39) {
          const offset = .16 + .26 * scatter();
          const horizontal = s * (existing ? offset : Math.min(offset, depth / 2 - Math.abs(v) - .41));
          const choice = couple[Number(Math.sin(i * 0.56) > -0.22)];
          const size = .5 + .34 * scatter();
          bloom(x + (long ? 0 : horizontal), soil + (existing ? 0.48 : 0),
            z + (long ? horizontal : 0), size, choice);
        }
      }
    });
  }
  function curb(w, d) {
    b.box('ashlar', 0, .227, 0, w, .454, d);
    b.box('grass', 0, .46, 0, w - .49, .147, d - .49);
    signs.forEach((s) => {
      b.box('limestone', s * (w - .21) / 2, .501, 0, .33, .22, d + .1);
      b.box('limestone', 0, .501, s * (d - .21) / 2, w - .56, .22, .33);
    });
  }

  function orchard([cx, z, w, d, height], side, existing) {
    const x = cx * side;
    const y = palaceHeight(x, z);
    const soil = existing ? .81 : .53;
    const cover = existing ? 0.71 : 1.17;
    const trees = Math.ceil((w * d * cover) / Math.max(21, height * 2.8));
    origin.set(x, y, z);
    b.group(x, y, z, 0, () => {
      if (!existing) curb(w, d);
      const sites = [];
      for (let k = 0; k < trees; k += 1) {
        const u = between(.73 - w / 2, w / 2 - .73);
        const v = between(.73 - d / 2, d / 2 - .73);
        const h = k === 0 ? height : height * between(.42, 1);
        if (Math.hypot(x + u, z + v) + h * .78 > 240) continue;
        if (sites.some(([px, pz]) => Math.hypot(px - u, pz - v) < 2.41)) continue;
        sites.push([u, v]);
        if (k === 0 && !existing && height > 10) {
          b.tree(u, soil, v, h, 'cypress');
        } else if (k === 1 && !existing && height >= 12) {
          b.tree(u, soil, v, h, 'olive');
        } else {
          b.group(u, soil, v, random() * Math.PI, () => canopy(0, 0, h));
        }
        const clumps = Math.floor(between(3, 7));
        for (let j = 0; j < clumps; j += 1) {
          const a = random() * Math.PI * 2;
          const r = between(.5, 2.4);
          const px = THREE.MathUtils.clamp(u + r * Math.sin(a), .36 - w / 2, w / 2 - .36);
          const pz = THREE.MathUtils.clamp(v + r * Math.cos(a), .36 - d / 2, d / 2 - .36);
          flower(px, soil, pz, between(.55, 1.95));
        }
      }
      // 舊花台土面比種植區向外延伸一截。花根須留在土中。
      const narrow = Math.min(w, d) <= 6;
      const rim = narrow ? 0.84 : 1.38;
      if (Math.abs(x) < 146 || existing) hedge(w, d, existing, cx === 52 ? 1 : rim);
      const patches = Math.round(w * d * 0.097);
      for (let i = 0; i < patches; i += 1) {
        const px = (scatter() - 0.5) * (w - 0.84);
        const pz = (scatter() - 0.5) * (d - 0.84);
        const width = 0.53 + 1.17 * scatter();
        bush(px, soil, pz, scatter() * 6.28, width, .29 + .26 * scatter(), true);
      }
    });
  }

  signs.forEach((side) => {
    plots.forEach((plot) => orchard(plot, side, false));
    understorey.forEach((plot) => orchard(plot, side, true));
  });
  orchard([68.17, 31.7, 17, 33, 12], -1, true);

  origin.set(0, 0, 0);
  const palm = palms(b, random);
  const basins = [
    [12, 202, 10, 1.22], [12, 216, 11, 1.22],
    [16, 140, 12, 1.57], [16, 149, 9, 1.3],
    [15, 108, 11, 1.65], [15, 101, 9, 1.5],
    [13.5, 65, 9.5, 1.3], [13.5, 78, 9, 1.28],
    [32, 44, 9.1, 1.4], [95, -9, 14.1, 2.2],
    [161, 10, 16, 2.73], [171, 10, 13.5, 2.18],
    [73, -153, 12, 1.32],
  ];
  signs.forEach((side) => {
    basins.forEach(([cx, z, height, radius]) => {
      const x = cx * side;
      palm(x, z, height, radius);
      for (let i = 0; i < 14; i += 1) {
        const a = i * Math.PI / 7 + 0.136 * scatter();
        const r = (radius - .26) * between(.47, .76);
        flower(x + Math.sin(a) * r, palaceHeight(x, z) + .96,
          z + Math.cos(a) * r, between(.37, .91));
        const rim = Math.min(radius - .31, radius * (.691 + .113 * scatter()));
        const accent = (cx + z) % 3 === 0 ? 3 : 2;
        const color = i % 5 < 2 ? 0 : accent;
        bloom(x + Math.sin(a) * rim, palaceHeight(x, z) + 0.946,
          z + Math.cos(a) * rim, 0.49 + scatter() * 0.49, color);
      }
    });
  });
  // 港口花盆使用同一套實體葉片，不改變行道樹的位置和亂數序列。
  harborGroves({
    ...b,
    add(surface, geometry, ...args) {
      if (surface !== shrubs.mat) {
        b.add(surface, geometry, ...args);
        return;
      }
      const [x, y, z, yaw, , , width, height] = args;
      bush(x, y, z, yaw, width, height);
    },
  }, canopy, shrubs);
  plantStreetBeds(b, plants.plant);
  const flowers = plants.install(b.scene, b.mats.hedge);
  const grasses = groundCover(b);
  return (camera) => {
    flowers(camera);
    grasses(camera);
  };
}
