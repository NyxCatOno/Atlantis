import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import craft from './marketCraft.js';
import { clothBolt, boltCord, nextDye, knottedHem } from './loom.js';
import { linen } from './marketFinish.js';
import { cornice, terracotta } from './eaves.js';
import { seeded } from './builder.js';
import { shopFinishes } from './shopLime.js';

const TAU = 2 * Math.PI;
const both = [-1, 1];
const repeat = (count, build) => {
  for (let i = 0; i < count; i += 1) build(i);
};

// 織物密度、染料磨耗和細紋共用一套圖樣，以不同顏色的經緯線區隔店鋪。
function textile(ground, thread, pattern, stock) {
  const sheet = document.createElement('canvas');
  sheet.width = 512;
  sheet.height = 512;
  const pen = sheet.getContext('2d');
  const rng = seeded(7173 + pattern * 31);
  pen.fillStyle = ground;
  pen.fillRect(0, 0, 512, 512);
  pen.fillStyle = thread;
  // 斜紋、菱格、靛藍邊帶各自採不同的節距。
  if (pattern === 0 || pattern === 3) {
    repeat(7, (k) => {
      const start = k * 45 + 120;
      pen.fillStyle = thread;
      pen.fillRect(start, 0, 2, 512);
      if (k === 6) return;
      repeat(8, (j) => {
        pen.beginPath();
        pen.moveTo(start + 4, 64 * j + 32);
        pen.lineTo(start + 22, 64 * j + 1);
        pen.lineTo(start + 41, 64 * j + 32);
        pen.lineTo(start + 22, 64 * j + 61);
        pen.closePath();
        pen.lineWidth = 3;
        pen.strokeStyle = thread;
        pen.stroke();
        pen.fillRect(start + 19, 64 * j + 27, 6, 10);
      });
    });
  } else if (pattern === 2) {
    [4, 8, 12, 18].forEach((i) => {
      repeat(4, (n) => pen.fillRect(0, 67 + n * 121 + i, 512, 2));
    });
  }
  both.forEach((s) => {
    [12, 19, 55, 62, 83].forEach((d) => {
      pen.fillRect(256 + s * (256 - d), 0, d === 62 ? 8 : 2.6, 512);
    });
    repeat(20, (i) => {
      pen.save();
      pen.translate(256 + (s * 218), (i + 0.5) * 25.6);
      pen.rotate(Math.PI / 4);
      pen.fillStyle = thread;
      pen.fillRect(-9, -9, 18, 18);
      pen.fillStyle = ground;
      pen.fillRect(-4, -4, 8, 8);
      pen.restore();
    });
    pen.fillStyle = thread;
    [8, 15, 25, 485, 495, 501].forEach((y) => pen.fillRect(0, y, 512, 3.7));
  });
  // 布邊補上雙股折線與交錯小花，寬幅中間仍保留原色經緯。
  if (pattern === 2 || pattern === 4) {
    for (const center of [43, 469]) {
      pen.strokeStyle = thread;
      pen.lineWidth = 2.7;
      pen.fillStyle = thread;
      pen.beginPath();
      for (let i = 0; i <= 32; i += 1) {
        pen.lineTo(i * 16, center + (i % 2 ? 9 : -9));
      }
      pen.stroke();
      if (pattern === 4) {
        repeat(16, (i) => {
          pen.fillRect(i * 32 + 14, center - 9, 4, 4);
          pen.fillRect(i * 32 - 2, center + 5, 4, 4);
        });
      }
    }
  }
  repeat(35, (i) => {
    pen.fillStyle = '#19091019';
    pen.fillRect(i * 15, 0, 2, 512);
  });
  repeat(512, (i) => {
    pen.fillStyle = rng() > 0.5 ? '#3c100a29' : '#ffffea22';
    pen.fillRect(i, 0, 1, 512);
    pen.fillStyle = rng() > 0.5 ? '#321c0724' : '#ffffdf29';
    pen.fillRect(0, i, 512, 1);
  });
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = THREE.RepeatWrapping;
  return linen(map, stock);
}

// 暖棚的布面在兩端受拉，棚內保留實際可穿行的高度。
function fabric(orientation, cord) {
  const segments = { sail: 20, drape: 9 };
  const geo = new THREE.PlaneGeometry(1, 1, 32, segments[orientation] ?? 16);
  const { position, uv } = geo.attributes;
  repeat(position.count, (i) => {
    const u = uv.getX(i);
    const v = 1 - uv.getY(i);
    const fold = Math.sin(u * 39 + v) + 0.42 * Math.sin((u * 64) - (2 * v));
    const slump = Math.sin(v * Math.PI);
    if (orientation === 'awning') {
      const t = Math.min(v / 0.875, 1);
      const drape = Math.max(0, v - 0.875) / 0.125;
      position.setXYZ(i, u - 0.5,
        3.26 - (0.49 * t) - (0.24 * Math.sin(t * Math.PI) * Math.sin(u * Math.PI) ** 2)
        - ((0.27 + (0.025 * fold)) * drape) + (fold * 0.023),
        (t * 2.24) + (drape * 0.048));
    } else if (orientation === 'runner') {
      // 上端貼齊桌布，過了桌沿才開始產生垂墜皺褶。
      position.setXYZ(i, u - 0.5, -v + (0.016 * fold * v),
        v * (0.07 * fold + 0.108) + 0.076 * slump);
    } else if (orientation === 'sail') {
      // 由兩側繩索的弧長取樣，布邊與繩軸共用控制點。
      const edge = cord.parameters.path.getPointAt(v);
      const slack = Math.sin(u * Math.PI) * (0.8 + 0.2 * slump);
      position.setXYZ(i, u - 0.5, edge.y + slack * (0.043 * fold - 0.22), edge.z);
    } else {
      position.setXYZ(i, u - 0.5, -v + (0.018 * fold * v),
        (0.036 * fold) + (0.13 * v * v) + (0.052 * slump));
    }
  });
  geo.computeVertexNormals();
  return geo;
}

function lathe(profile, segments = 20) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

function curved(points, radius, divisions = 12, sides = 6) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
    points.map((coords) => new THREE.Vector3(...coords)),
  ), divisions, radius, sides, false);
}

function marketShade(b) {
  const sheet = document.createElement('canvas');
  sheet.width = 96;
  sheet.height = 96;
  const pen = sheet.getContext('2d');
  const blur = pen.createRadialGradient(48,48,0,48,48,48);
  blur.addColorStop(0, '#170b05eb');
  blur.addColorStop(.41, '#170b05af');
  blur.addColorStop(.66, '#170b0530');
  blur.addColorStop(1, '#170b0500');
  pen.fillStyle = blur;
  pen.fillRect(0,0,96,96);
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  const shade = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  const plane = new THREE.PlaneGeometry(1,1);
  plane.userData.detailDistance = 28;
  return (x,y,z,diameter) => {
    b.add(shade, plane, x, y + .0024, z, 0, -Math.PI / 2, 0, diameter, diameter, 1);
  };
}

// 每條桌旗的流蘇從原布面的最後一排頂點延伸。綁結各有長短，整排共用一次繪製。
function hem(runner) {
  const { position } = runner.attributes;
  const threads = [];
  const rng = seeded(28465);
  for (let i = position.count - 33; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const length = .059 + .057 * rng();
    threads.push(curved([[x,y,z],[x,y-.026,z+.007],
      [x+.012*rng()-.006,y-length,z+.019*rng()]], .0038, 3, 4));
  }
  const fringe = mergeGeometries(threads);
  fringe.userData.detailDistance = 24;
  return fringe;
}

function supplies(b, random) {
  const dye = (source, tint) => {
    const mat = b.mats[source].clone();
    mat.color.setHex(tint);
    mat.onBeforeCompile = b.mats[source].onBeforeCompile;
    return mat;
  };
  const stock = b.mats.plaster.map;
  const goods = craft(lathe, curved, stock);
  const shadeAt = marketShade(b);
  const variety = seeded(4416);
  const fabrics = [
    textile('#94372a', '#e7c891', 0, stock),
    textile('#e5cf9e', '#93442d', 1, stock),
    textile('#355669', '#c4925c', 2, stock),
    textile('#a97336', '#483329', 3, stock),
    textile('#466862', '#cdb584', 4, stock),
  ];
  const shades = ['plaster', 'limestone', dye('plaster', 0xc89167), dye('plaster', 0xe1b680)];
  const timber = dye('wood', 0x523728);
  const paints = [timber, dye('wood', 0x2d5553), dye('wood', 0x803e29), dye('wood', 0x394348)];
  const ceramics = [0xc17a46, 0xe5b277, 0x2f514b, 0x974227].map((color) => dye('paint', color));
  const { pots, handles, glaze, basket, reed, grip, binding, grain, food, dish, stack } = goods;
  const fills = food.map((mat) => {
    const fill = mat.clone();
    fill.map = null;
    fill.color.multiplyScalar(.45);
    fill.vertexColors = false;
    return fill;
  });
  // 瓶身、織物和籽實也接受攤位上方油燈的日夜照明。
  Object.assign(b.mats, { basketry: reed, slipware: goods.slipware, glaze });
  fabrics.forEach((mat, index) => { b.mats[`marketDye${index}`] = mat; });
  food.forEach((mat, index) => { b.mats[`kernel${index}`] = mat; });
  const hanger = curved([[0, 0, -0.1], [0, -0.02, 0.11], [0, -0.28, 0.227],
    [0, -0.51, 0.202], [0, -0.72, 0.04]], 0.019);
  const lamp = lathe([[0, 0], [0.076, 0], [0.128, 0.041], [0.149, 0.122], [0.13, 0.149],
    [0.046, 0.158], [0.038, 0.154], [0.036, 0.103], [0, 0.085]], 14);
  const nail = new THREE.SphereGeometry(1, 8, 5);
  const tassel = curved([[0, 0, 0], [0.006, -0.028, 0.012], [-0.003, -0.055, 0.015],
    [0.005, -0.079, 0.006]], 0.0047, 4);
  const edge = new THREE.TorusGeometry(0.098, 0.0056, 5, 20);
  const shard = new THREE.DodecahedronGeometry(1);
  const loop = new THREE.TorusGeometry(0.25, 0.014, 4, 23);
  const pick = (values) => values[Math.floor(random() * values.length)];

  function jug(x, y, z, h, w = h) {
    const material = pick(ceramics);
    const motif = ceramics.indexOf(material);
    const yaw = random() * TAU;
    const place = (mat, geo, turn = 0) => {
      b.add(mat, geo, x, y, z, yaw + turn, 0, 0, w, h, w);
    };
    const hasHandles = random() < 0.82;
    const footed = h < 0.31 && variety() > 0.43;
    shadeAt(x,y,z,footed ? .238 : w * .643);
    if (footed) {
      const count = Math.floor(1 + variety() * 3);
      repeat(count, (k) => {
        b.add(k % 2 === 0 ? goods.slipware : 'bronze', dish, x, y + k * 0.067, z,
          yaw + k, 0, 0, 0.81, 0.8, 0.81);
      });
    } else {
      place(glaze, pots[motif]);
    }
    if (!footed && hasHandles) {
      place(glaze, handles[motif]);
      if (motif !== 2 || h > 0.7) place(glaze, handles[motif], Math.PI);
    }
    // 保留原有每間店的亂數序列，讓現有巷道、窗戶及碰撞位置一致。
    if (random() < 0.73) random();
  }
  function hamper(x, y, z, w, empty = false) {
    const yaw = variety() * TAU;
    const h = (0.82 + 0.41 * variety()) * w;
    shadeAt(x,y,z,w * 1.04);
    b.add(reed, basket, x, y, z, yaw, 0, 0, w, h, w);
    b.add(reed, binding, x, y, z, yaw, 0, 0, w, h, w);
    if (w > 0.75 || variety() > 0.49) {
      both.forEach((sign) => {
        const turn = yaw + sign * Math.PI / 2;
        b.add(reed, grip, x, y, z, turn, 0, 0, w, h, w);
      });
    }
    if (random() > 0.4) {
      const kind = Math.floor(variety() * food.length);
      if (empty) return;
      b.sphere(fills[kind], x, y + 0.431 * h, z, 0.328 * w, 0.161 * h, 0.328 * w);
      b.add(food[kind], grain[kind], x, y, z, yaw, 0, 0, w, h, w);
    }
  }
  const brassRing = new THREE.TorusGeometry(0.088, 0.012, 8, 28);
  const runner = fabric('runner');
  const rope = curved([[0, 0, -0.5], [0, -0.61, -0.25], [0, -0.83, 0],
    [0, -0.61, 0.25], [0, 0, 0.5]], 0.014, 20);
  [edge, nail, brassRing, hanger, lamp, tassel, shard, loop, grip, binding,
    ...handles, dish, stack, runner].forEach((geo) => {
    geo.userData.detailDistance = 90;
  });
  return {
    pick, jug, hamper, glaze, shades, paints, fabrics, timber, lamp, hanger, shard, loop,
    finish: shopFinishes(b.mats),
    nail, variety, tassel, edge, dish, stack,
    shade: fabric('awning'), sail: fabric('sail', rope), drape: fabric('drape'),
    brassRing, runner, rope, roll: clothBolt(), wrap: boltCord(curved), fringe: hem(runner),
    knots: knottedHem(curved, seeded(8382)),
  };
}

function gate(b, shop, boards, wall) {
  const { timber, brassRing, nail, edge, variety } = shop;
  const rich = variety() > 0.46;
  const { detailBox: cut } = b;
  b.box('shadow', 0, 1.37, 0, 1.67, 2.7, 0.04);
  cut('ashlar', 0, 0.083, 0.44, 2.1, 0.166, 0.88);
  cut('limestone', 0, 0.19, 0.24, 1.87, 0.16, 0.53);
  cut(timber, 0, 2.69, 0.11, 2.17, 0.21, 0.35);
  cut('ashlar', 0, 2.85, 0.12, 2.36, 0.15, 0.41);
  cut(wall, 0, 2.965, 0.11, 2.52, 0.09, 0.47);
  cut(boards, 0, 2.684, 0.297, 1.992, 0.121, 0.045, 0, 0, 0, 0.006);
  repeat(17, (i) => {
    const x = (i - 8) * 0.113;
    b.box(rich ? 'bronze' : 'wood', x, 2.683, 0.319, 0.068, 0.068, 0.016,
      0, 0, Math.PI / 4);
    if (i % 2 === 0) b.add(timber, nail, x, 2.683, 0.329, 0, 0, 0, 0.018, 0.018, 0.012);
  });
  both.forEach((s) => {
    cut('limestone', 0.85 * s, 2.516, 0.16, 0.34, 0.111, 0.332);
    cut('bronze', 0.81 * s, 0.578, 0.139, 0.22, 0.048, 0.251);
    if (rich) {
      cut('wood', s * 0.81, 1.509, 0.229, 0.101, 1.831, 0.036);
      b.box('bronze', s * 0.81, 1.509, 0.245, 0.019, 1.814, 0.012);
    }
    cut(boards, s * 0.037, 1.403, 0.096, 0.043, 2.24, 0.026, 0, 0, 0, 0.005);
    cut('wood', s * 0.366, 2.547, 0.053, 0.707, 0.103, 0.069);
    cut(timber, 0.81 * s, 1.37, 0.092, 0.185, 2.49, 0.28);
    cut('ashlar', 0.936 * s, 1.38, 0.111, 0.14, 2.58, 0.23);
    cut('ashlar', 0.88 * s, 0.29, 0.14, 0.39, 0.54, 0.36);
    repeat(4, (j) => {
      cut(shop.finish(boards), s * (0.097 + (0.175 * j)), 1.4, 0.054, 0.169, 2.27, 0.068, 0, 0, 0, 0.008);
    });
    [0.51, 1.18, 2.26].forEach((h) => {
      cut(timber, s * 0.362, h, 0.119, 0.68, 0.126, 0.067, 0, 0, 0, 0.008);
      cut('bronze', s * 0.617, h, 0.159, 0.202, 0.088, 0.02);
      b.cyl('bronze', s * 0.716, h, 0.173, 0.023, 0.023, 0.181, 12);
      b.box('bronze', s * 0.505, h, 0.159, 0.069, 0.069, 0.017, 0, 0, Math.PI / 4);
      [0.091, 0.205, 0.506, 0.623].forEach((x) => {
        b.add('copper', nail, s * x, h, x > 0.4 ? 0.169 : 0.153, 0, 0, 0, 0.018, 0.018, 0.011);
      });
    });
    const x = s * 0.179;
    b.cyl('copper', x, 1.47, 0.099, 0.105, 0.105, 0.024, 24, 0, Math.PI / 2);
    b.add('bronze', edge, x, 1.47, 0.111);
    repeat(10, (i) => {
      const a = i * TAU / 10;
      b.add(rich ? 'bronze' : 'copper', nail, x + 0.065 * Math.cos(a),
        1.47 + 0.065 * Math.sin(a), 0.111, 0, 0, a, 0.023, 0.011, 0.009);
    });
    b.add('bronze', nail, x, 1.47, 0.132, 0, 0, 0, 0.052, 0.04, 0.047);
    b.add('bronze', brassRing, x, 1.39, 0.153, 0, -0.18);
    b.add('copper', nail, x, 1.291, 0.092, 0, 0, 0, 0.04, 0.029, 0.021);
  });
}

function opening(b, shop, random, boards, upper) {
  const { timber, drape, fabrics, pick, nail, variety } = shop;
  const { detailBox: cut } = b;
  b.box('shadow', 0, 0, 0.018, 1.53, 1.46, 0.06);
  cut('limestone', 0, -0.75, 0.14, 1.83, 0.13, 0.43);
  cut(timber, 0, 0.77, 0.092, 1.91, 0.17, 0.3);
  b.box(timber, 0, 0, 0.067, 0.072, 1.42, 0.08);
  const closed = random() < 0.21;
  if (!closed) {
    const privacy = variety();
    if (privacy < 0.62) {
      const height = privacy < 0.25 ? 1.31 : 0.488;
      const levels = Math.round(height * 8);
      repeat(levels, (j) => {
        b.box(timber, 0, 0.642 - j * 0.122, 0.086, 1.409, 0.029, 0.043, 0, -0.42);
      });
      repeat(15, (j) => {
        b.box(j % 3 ? timber : boards, (j - 7) * 0.091, 0.689 - height / 2, 0.069,
          0.024, height, 0.037);
      });
    } else {
      both.forEach((sign) => {
        b.add(fabrics[privacy < 0.87 ? 4 : 1], drape, sign * 0.55, 0.705, 0.079,
          0, 0, 0, 0.291, 1.361, 0.32);
      });
    }
    if (!upper && variety() > 0.35) {
      const offset = (variety() - 0.5) * 0.51;
      repeat(3, (i) => {
        b.add('paint', shop.dish, offset, -0.685 + i * 0.052, 0.239, i, 0, 0, 0.76, 0.64, 0.76);
      });
    }
  }
  both.forEach((s) => {
    cut(timber, 0.765 * s, 0, 0.082, 0.13, 1.42, 0.19);
    const angle = closed ? 0 : 1.89 + (random() * 1.1);
    b.group(s * 0.704, 0, 0.151, angle * s, () => {
      repeat(4, (i) => {
        cut(shop.finish(boards), -s * (0.09 + (i * 0.171)), 0, 0, 0.165, 1.366, 0.057, 0, 0, 0, 0.006);
      });
      both.forEach((t) => {
        b.box(timber, -s * 0.346, 0.464 * t, 0.048, 0.704, 0.09, 0.044);
        b.box('bronze', -s * 0.129, 0.464 * t, -0.036, 0.261, 0.054, 0.018);
        b.add('copper', nail, -s * 0.179, 0.464 * t, -0.046, 0, 0, 0, 0.016, 0.016, 0.009);
        b.cyl('bronze', 0, 0.464 * t, -0.029, 0.024, 0.024, 0.129, 12);
      });
      b.box(timber, -s * 0.346, 0, -0.046, 0.087, 1.31, 0.033, 0, 0, -s * 0.44);
    });
  });
  if (upper && random() < 0.38) {
    b.add(pick(fabrics), drape, 0, -0.679, 0.406, 0, 0, 0, 0.87, 1.1, 1);
  }
}

function stall(b, shop, random, mode) {
  const {
    jug, hamper, pick, timber, shade, fabrics,
  } = shop;
  const { detailBox: cut } = b;
  const canvas = pick(fabrics);
  const front = 2.14;
  b.add(canvas, shade, 0, 0, 0, 0, 0, 0, 4.04, 1, 1);
  // 棚布的垂邊沿著最末排頂點取樣，讓每束繫線都咬合織邊。
  repeat(33, (i) => {
    const u = i / 32;
    const fold = Math.sin(u * 39 + 1) + 0.42 * Math.sin(u * 64 - 2);
    const len = 0.51 + 0.54 * shop.variety();
    const mat = i % 3 ? 'cloth' : 'paint';
    b.add(mat, shop.tassel, 4.04 * (u - 0.5), 2.508 - fold * 0.002, 2.287, 0, 0, 0, 1, len, 1);
  });
  b.cyl(timber, 0, 2.713, front, 0.062, 0.062, 4.34, 9, 0, 0, Math.PI / 2);
  b.cyl('wood', 0, 3.213, 0.078, 0.075, 0.075, 4.26, 9, 0, 0, Math.PI / 2);
  both.forEach((s) => {
    const x = 1.82 * s;
    b.cyl('wood', x, 1.447, front, 0.061, 0.081, 2.894, 9);
    cut('ashlar', x, 0.137, front, 0.288, 0.274, 0.288);
    repeat(5, (i) => {
      b.cyl('cloth', x, 2.553 + (i * 0.023), front, 0.073, 0.073, 0.021, 10);
    });
    both.forEach((turn) => {
      b.add('cloth', shop.edge, x, 2.711, front, turn * 0.748, 0, 0, 1.05, 1.54, 1.72);
    });
    b.cyl('wood', x, 2.44, 1.807, 0.047, 0.047, 0.87, 8, 0, 0.935);
    b.cyl(timber, x, 2.975, 1.09, 0.046, 0.046, 2.19, 8, 0, Math.PI / 2 + 0.224);
    b.cyl(timber, x, 3.029, 0.099, 0.057, 0.057, 0.481, 8);
  });
  b.add('bronze', shop.hanger, 1.42, 2.72, front, Math.PI / 2);
  b.add('bronze', shop.hanger, 1.42, 2.72, front, -Math.PI / 2);
  b.add('bronze', shop.lamp, 1.42, 1.98, front);
  b.cyl('wood', 1.42, 2.135, front, 0.015, 0.026, 0.049, 7);
  const x = -0.29;
  const z = 1.66;
  both.forEach((s) => {
    both.forEach((t) => {
      cut(timber, x + (1.02 * s), 0.416, z + (t * 0.282), 0.117, 0.832, 0.112, 0, 0, 0, 0.009);
      b.add('bronze', shop.nail, x + (1.02 * s), 0.688, z + t * 0.341,
        0, 0, 0, 0.021, 0.021, 0.013);
      b.box(timber, x + (0.832 * s), 0.486, z + t * 0.282, 0.068, 0.503, 0.077,
        0, 0, s * 0.799);
    });
    b.box('wood', x + (1.02 * s), 0.717, z, 0.11, 0.127, 0.805);
    b.box('wood', x, 0.689, z + (0.281 * s), 2.08, 0.118, 0.087);
  });
  repeat(4, (i) => {
    cut('wood', x, 0.835, z + ((i - 1.5) * 0.217), 2.51, 0.085, 0.211, 0, 0, 0, 0.011);
  });
  if (mode === 0) {
    const runner = fabrics[shop.variety() > 0.49 ? 1 : 2];
    b.box(runner, x - 0.343, 0.878, z, 0.848, 0.009, 0.878);
    b.add(runner, shop.runner, x - 0.343, 0.882, z + 0.438, 0, 0, 0, 0.848, 0.517, 0.37);
    b.add('cloth', shop.fringe, x - .343, .882, z + .438, 0, 0, 0, .848, .517, .37);
    repeat(6, (i) => {
      const u = -1.017 + i * .405;
      jug(x + u, u >= -.767 && u <= .081 ? .8825 : .8775, z - .09, .33 + random() * .43, .57);
    });
    repeat(4, (i) => {
      const u = -.95 + i * .395;
      jug(x + u, u >= -.767 && u <= .081 ? .8825 : .8775, z + .29, .25, .32);
    });
    jug(x + 1.65, 0, z + 0.6, 1.13, 1.22);
    jug(x + 1.17, 0, z + 0.91, 0.59, 0.75);
    jug(x - 1.38, 0, z - 0.51, 0.93, 0.87);
  } else if (mode === 1) {
    const recent = [];
    repeat(6, (i) => {
      const mat = nextDye(fabrics, pick(fabrics), recent);
      const y = .976 + i * .196;
      const dx = x - .604 + random() * .08;
      const phase = .577 * Math.sin(i * 4.07 + dx);
      b.add(mat, shop.roll, dx, y, z, 0, phase);
      both.forEach((sign) => {
        const angle = .29 * Math.cos(i * 7.632 + sign) - .035;
        b.add('cloth', shop.wrap, dx + sign * .434, y, z, 0, angle);
      });
      b.cyl(timber, dx, y, z, 0.038, 0.038, 1.28, 9, 0, 0, Math.PI / 2);
    });
    const curtain = pick(fabrics);
    b.box(curtain, x + 0.614, 0.881, z, 0.95, 0.013, 0.878);
    b.add(curtain, shop.runner, x + 0.614, 0.887, z + 0.438, 0, 0, 0, 0.95, 0.774, 0.312);
    b.add('cloth', shop.fringe, x + .614, .887, z + .438, 0, 0, 0, .95, .774, .312);
    both.forEach((s) => {
      b.box(timber, x - 0.6, 1.444, z + (s * 0.107), 0.033, 1.152, 0.037);
      b.add('bronze', shop.nail, x - 0.6, 2.016, z + s * 0.107,
        0, 0, 0, 0.032, 0.056, 0.032);
    });
    repeat(4, (i) => {
      const mat = nextDye(fabrics, pick(fabrics), recent);
      const turn = random() * 0.21 - 0.089;
      repeat(2, (j) => {
        const dx = x + .61 + .014 * Math.sin(7.5 * i + j);
        const dy = .91 + .087 * i + j * .043;
        const dz = z + .009 * Math.cos(2.73 * i + j);
        b.add(mat, shop.stack, dx, dy, dz, turn, 0, 0, .788 - i * .014, .046, .64 - i * .017);
        if (i === 3 && j === 1) b.add('cloth', shop.knots, dx, dy, dz, turn);
      });
    });
    hamper(x + 1.58, 0, z + 0.79, 1.2);
  } else {
    repeat(4, (i) => hamper(x - 0.91 + (i * 0.61), 0.878, z, 0.69));
    hamper(x + 1.6, 0, z + 0.72, 1.4);
    hamper(x + 0.64, 0, z + 0.964, 1.02);
    hamper(x - 0.71, 0, z + 0.87, 0.81);
  }
}

function storeroom(b, shop, side, index, width, depth, upper) {
  const rng = seeded(52791 + index - (side * 417));
  const { timber, loop, jug, hamper } = shop;
  const sign = side * ([2, 7, 12].includes(index) ? 1 : -1);
  b.group(sign * width / 2, 0, -depth / 2, sign * Math.PI / 2, () => {
    b.box('foundation', 0, 0.39, 0, depth, 0.786, 0.095);
    b.box('paint', 0, 0.83, 0, depth, 0.092, 0.104);
    if (upper) {
      b.group(-1.19, 4.893, 0, 0, () => {
        opening(b, shop, rng, shop.paints[2], true);
      });
    }
    b.box('wood', 0, 2.846, 0.103, depth, 0.17, 0.18);
    b.group(1.36, 0, 0.051, 0, () => {
      gate(b, shop, shop.paints[1], 'limestone');
    });
    both.forEach((s) => {
      b.cyl(timber, -1.677 + (s * 0.287), 1.752, 0.467, 0.048, 0.049, 3.58, 8, 0, -0.197);
    });
    repeat(11, (j) => {
      const y = 0.238 + (j * 0.302);
      b.cyl('wood', -1.677, y, 0.817 - (y * 0.2), 0.034, 0.034, 0.69, 8, 0, 0, Math.PI / 2);
    });
    b.cyl('wood', -0.462, 2.07, 0.214, 0.042, 0.042, 0.463, 8, 0, Math.PI / 2);
    repeat(12, (j) => {
      const length = 1.4 + rng();
      b.add('cloth', loop, -0.462, 2.11 - (0.25 * length), 0.075 + (j * 0.019),
        0, 0, 0.11 * (rng() - 0.5), 0.72 + (rng() * 0.28), length, 1);
    });
    jug(-0.505, 0, 0.65, 1.13, 1.365);
    jug(-1.082, 0, 0.933, 0.628, 0.736);
    hamper(-1.878, 0, 1.33, 0.89);
  });
}

function streetEdge(b, shop, side, index, width, door) {
  const random = seeded(99341 + index * 127 + (side * 3322));
  repeat(10, (i) => {
    const x = (i - 4.5) * width * 0.1;
    const z = 2.341 + (0.084 * Math.sin(x));
    b.detailBox(i % 3 ? 'ashlar' : 'limestone', x, -0.022 + (0.025 * random()), z,
      (width * 0.1) - 0.008, 0.118, 0.227, (random() - 0.5) * 0.061, 0, 0, 0.013);
  });
  repeat(43, () => {
    const x = (random() - 0.5) * width;
    const z = random() > 0.43 ? 0.137 + (random() ** 2) : 2.423 + (0.72 * (random() ** 3));
    const s = 0.009 + (random() ** 2) * 0.064;
    const mat = random() > 0.26 ? 'ashlar' : 'roof';
    b.add(mat, shop.shard, x, 0.011, z, random() * TAU, 0, 0, s, s * 0.41, s * 0.68);
  });
  if (index % 2) {
    const sign = Math.sign(door);
    b.box('wood', door + sign * 1.189, 2.848, 0.681, 0.085, 0.077, 1.387);
    b.cyl('bronze', door + sign * 1.189, 2.848, 1.378, 0.071, 0.071, 0.114,
      10, 0, Math.PI / 2);
    b.add(shop.fabrics[(index + 2) % 5], shop.drape, door + sign * 1.189, 2.847, 0.849,
      side * Math.PI / 2, 0, 0, 0.84, 1.347, 1);
  }
}

function facade(b, shop, random, side, index, width, h) {
  const {
    pick, timber, paints, jug, hamper, shades,
  } = shop;
  const upper = h > 5;
  const boards = pick(paints);
  const wall = pick(shades);
  const floor = 3.455;
  const depth = side > 0 ? 5.31 : 6.2;
  const mirror = (index % 2 ? 1 : -1) * side;
  b.box(shop.finish(wall, mirror), 0, h * 0.5, -depth * 0.5, width, h, depth);
  b.box('foundation', 0, 0.39, 0.007, width, 0.79, 0.044);
  b.box(index % 3 ? 'paint' : timber, 0, 0.83, 0.027, width, 0.094, 0.058);
  b.box('limestone', 0, 0.901, 0.016, width, 0.036, 0.059);
  b.box('wood', 0, h - 0.18, 0.041, width, 0.195, 0.195);
  b.box('ashlar', 0, h, -depth * 0.49, width + 0.07, 0.21, depth + 0.81);
  cornice(b, h, -depth * .49, width + .07, depth + .81, true);
  terracotta(b, h + .154, -depth * .49, width + .11, depth + .91, .107, true);
  repeat(12, (i) => {
    const x = (((i + 0.5) / 12) - 0.5) * width;
    b.box(timber, x, h - 0.29, 0.076, 0.177, 0.16, 0.69);
  });
  if (index % 3 !== 0) {
    b.box(wall, 0, h + 0.42, -0.126, width, 0.55, 0.29);
    b.box('ashlar', 0, h + 0.73, -0.115, width, 0.11, 0.4);
  }

  const door = mirror * (width * 0.298);
  b.group(door, 0, 0.055, 0, () => gate(b, shop, boards, wall));
  streetEdge(b, shop, side, index, width, door);
  if (index === 0 || index === 12 || (side > 0 ? [2, 4] : [7, 9]).includes(index)) {
    storeroom(b, shop, side, index, width, depth, upper);
  }
  if (upper) {
    b.box(timber, 0, floor, -0.01, width, 0.213, 0.211);
    b.box('roof', 0, floor + 0.12, 0.018, width, 0.07, 0.103);
    [-1, 0, 1].forEach((n) => {
      b.group(n * width * 0.325, floor + 1.53, 0, 0, () => {
        opening(b, shop, random, boards, true);
      });
    });
    if (random() < 0.41) {
      b.box(timber, 0, 3.63, 0.589, width * 0.82, 0.14, 1.18);
      b.box(boards, 0, 4.57, 1.098, width * 0.84, 0.105, 0.12);
      repeat(15, (i) => {
        const x = (i - 7) * width * 0.056;
        b.box(timber, x, 4.08, 1.1, 0.099, 0.91, 0.092);
        if (i % 3 === 0) b.box('wood', x, 3.51, 0.58, 0.138, 0.155, 1.31);
      });
      both.forEach((s) => b.box(boards, width * 0.392 * s, 4.57, 0.567, 0.1, 0.11, 1.17));
    }
  }

  const shopCenter = -mirror * (width * 0.183);
  b.group(shopCenter, 1.727, 0.015, 0, () => opening(b, shop, random, boards, false));
  if (index % 4 !== (side > 0 ? 0 : 2)) {
    b.group(shopCenter, 0, 0, 0, () => {
      stall(b, shop, random, (index + (side > 0 ? 1 : 0)) % 3);
    });
  } else {
    jug(shopCenter, 0, 0.574, 1.23, 1.42);
    jug(shopCenter + 0.68, 0, 0.91, 0.76, 0.86);
    hamper(shopCenter - 1.3, 0, 0.47, 0.99, true);
    const r = seeded(index * 815 + side);
    repeat(4, (i) => {
      const length = 0.96 + r() * 0.415;
      const post = shopCenter - 1.26 + i * 0.071;
      b.cyl(i % 2 ? timber : 'wood', post, length * 0.491, 0.458, 0.027, 0.032,
        length, 10, 0, r() * 0.176 - 0.087, 0.182 - 0.114 * i);
    });
  }
}

// 先備好陶衣圖集讓街坊甕共用，東市本身的擺攤順序與亂數序列保持不變。
export function marketWorkshop(b) {
  const random = seeded(741829);
  const shop = supplies(b, random);
  return { random, shop };
}

// 浴場東巷沿主道南北延伸，錯開缺口通往柱廊和住宅區。
// 每棟的立面以 +Z 為向外方向，所有攤位都在牆前留下巷道。
export default function buildMarket(b, stain, { random, shop } = marketWorkshop(b)) {
  b.group(85, 12, 388, 0, () => {
    repeat(13, (i) => {
      const z = i * 7.79;
      const cover = [1, 5, 7, 11].includes(i);
      both.forEach((side) => {
        if ((side > 0 && i === 3) || (side < 0 && i === 8)) return;
        const offset = 3.66 + (random() * 0.6);
        const width = 7.44 + (random() * 0.26);
        const x = side * offset;
        const upper = cover || random() < (side > 0 ? 0.16 : 0.87);
        const height = upper ? 6.35 + (random() * 1.24) : 3.54 + (random() * 0.25);
        b.group(x, 0, z, -side * Math.PI / 2, () => {
          b.group(0, 0, -2.53, 0, () => stain(b, width + 0.36, 7.36));
          facade(b, shop, random, side, i, width, height);
        });
      });
      if (cover) {
        b.group(0, 5.33 + (random() * 0.69), z, Math.PI / 2, () => {
          const span = i % 3 ? 3.26 : 4.11;
          b.add(shop.pick(shop.fabrics), shop.sail, 0, 0, 0, 0, 0, 0, span, 1, 8.64);
          both.forEach((s) => {
            b.add(shop.timber, shop.rope, s * span / 2, 0, 0, 0, 0, 0, 1, 1, 8.64);
          });
        });
      }
    });
  });
}
