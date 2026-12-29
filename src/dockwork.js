import { boatHardware } from './boathouse.js';
import * as THREE from 'three';
import { cleat } from './moorings.js';
import pontoonGoods from './pontoonGoods.js';
import pontoonPile from './pontoonPiles.js';
import pontoonRope from './pontoonRope.js';
import { jarGlaze, pithos } from './pontoonJars.js';

const tau = 2 * Math.PI;
const sides = [-1, 1];
const vec = (v) => new THREE.Vector3(...v);

function near(mesh, distance) {
  mesh.userData.detailDistance = distance;
  return mesh;
}

function spiral(pile, bound = false) {
  // 每圈抬升一個繩徑，垂下的兩端朝通道外，避開人行區。
  const path = [];
  const r = pile + .023;
  const rise = .053;
  const pointAt = (a, y) => vec([r * Math.cos(a), y, r * Math.sin(a)]);
  if (bound) {
    // 短尾留在繫環外側，從環後面接入第一圈。
    path.push(vec([.291,-.31,-.211]),vec([.259,-.11,-.178]),vec([.229,-.038,-.161]));
  } else path.push(vec([r + .046, -.29, .048]), vec([r + .034, -.07, .058]));
  for (let i = 0; i <= 65; i += 1) {
    const t = i / 16;
    path.push(pointAt(-.64 + tau * t, rise * t + .003 * Math.sin(t * 4.12)));
  }
  if (bound) path.push(vec([.263,.222,-.078]),vec([.316,.226,.018]));
  path.push(vec([r + .049, .199, .078]), vec([r + .073, .061, .108]),
    vec([r + .115, -.2, .12]), vec([r + .063, -.393, .186]));
  return bound ? pontoonRope(path,.026) : rope(path,168);
}

function rope(points, count, thickness = .026) {
  const path = new THREE.CatmullRomCurve3(points);
  const line = new THREE.TubeGeometry(path, count, thickness, 8);
  const { uv } = line.attributes;
  const length = path.getLength();
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) * length);
  return near(line, 48);
}

function coils() {
  const points = [];
  for (let i = 0; i <= 155; i += 1) {
    const t = i / 22;
    const a = t * tau;
    const r = .076 + .038 * t + .009 * Math.sin(3 * a) + .006 * Math.cos(4 * a + t * .31);
    const h = .01875+.00042*Math.cos(3*t)+.003*Math.exp(-t*9);
    points.push(vec([r * Math.cos(a), h, .952 * r * Math.sin(a)]));
  }
  points.push(vec([.247, .023, .302]), vec([.161, .022, .413]), vec([.191, .022, .552]));
  return pontoonRope(points,.017,true);
}

const cargo = [
  pithos(1.01, .503, .21, .205), pithos(.89, .473, .263, .269),
  pithos(1.05, .498, .233, .176),
];
const bolt = near(new THREE.CylinderGeometry(.023, .029, .009, 8), 33);
const line = spiral(.239,true);
export const pileRope = spiral(.184);
export const coil = coils();
const ring = near(new THREE.TorusGeometry(.103, .019, 11, 37), 55);
const staple = near(new THREE.TorusGeometry(.043, .016, 9, 22), 55);
const board = near(new THREE.BoxGeometry(), 114);
const nail = near(new THREE.IcosahedronGeometry(.031, 1), 38);

function hardware(b, x, z, s) {
  b.add('hemp', line, x, 1.227, z, s < 0 ? Math.PI : 0);
  b.add('bronze', staple, x + s * .27, 1.129, z, 0, Math.PI / 2);
  b.add('bronze', ring, x + s * .292, 1.041, z, s * Math.PI * .5);
}

export function freightJar(b, x, y, z, seed, yaw) {
  const { high, length } = cargo[seed % cargo.length];
  const material = seed % 3 === 1 ? 'ochreJar' : 'wineJar';
  b.add(jarGlaze(b.mats, material), high, x, y, z, yaw, 0, 0, 1, length, 1);
}

export function pontoon(b, seed) {
  const run = 14.4;
  // 底梁咬入兩端橫枕，最下緣仍在水面上 .18 m，棧板下保留潛泳淨空。
  for (const x of [-1.44,-.72,0,.72,1.44]) {
    b.detailBox('dockwood',x,.333,run/2,.288,.306,run-.53,0,0,0,.014);
  }
  for (let i = 0; i < 7; i += 1) {
    const z = .158+i*(run-.316)/6;
    const end = !i || i===6;
    b.detailBox('dockwood',0,end ? .369 : .502,z,3.49,end ? .378 : .113,.304,Math.PI,0,0,.012);
    if (end) {
      for (const x of [-1.43,-.719,0,.719,1.43]) {
        for (const y of [.289,.457]) b.add('bronze',bolt,x,y,z+(i ? .153 : -.153),0,Math.PI*.5);
      }
    }
  }
  for (let i = 0; i < 36; i += 1) {
    const z = .2 + .4 * i;
    const skew = .017 * Math.sin(i * 316.33);
    b.detailBox('dockwood', skew, .64, z, 3.75 + skew, .18, .383, 0, 0, 0, .007);
    for (const s of sides) {
      b.add('bronze', bolt, s * 1.556 + skew, .731, z - .079);
      b.add('bronze', bolt, s * 1.556 + skew, .731, z + .077);
    }
  }
  for (const s of sides) {
    b.box('dockwood', 1.634 * s, .441, run / 2, .252, .236, run);
    [1.1, 5.1, 9.1, 13.1].forEach((z, i) => {
      const x = 1.88 * s;
      pontoonPile(b,x,z,s,seed);
      b.cyl('dark', x, .07, z, .25, .25, .63, 16);
      if ((i + s + seed) % 3) hardware(b, x, z, s);
    });
    b.add('hemp', coil, s * 1.372, .73, s < 0 ? 3.61 : 10.89, s * .207);
  }
  // 只在有材質庫的實景批次加入可搬動的貨物，碼頭結構取樣保留原步行面。
  if (b.mats?.cloth) pontoonGoods(b, seed);
  [[-.6, 2.8], [.76, 6], [.38, 7.4], [-.74, 11.09]].forEach(([x, z], i) => {
    freightJar(b, x, .73, z, i + seed, .61 * i + .51 * seed);
  });
}

export function jetty(b, px, start, length) {
  // 兩側框梁、橫板和窄縫下的暗木共用原步行高度 1.57 m。
  b.box('dockwood', px, 1.29, start + length * .5, 2.492, .36, length);
  const n = Math.ceil(length / .322);
  const depth = length / n;
  for (let j = 0; j < n; j += 1) {
    const z = start + (j + .5) * depth;
    b.add('dockwood', board, px, 1.519, z, 0, 0, 0, 2.54, .102, depth - .012);
    for (const side of sides) b.add('bronze', bolt, px + side * .916, 1.571, z);
  }
  for (const q of sides) {
    const x = px + q * 1.28;
    for (let j = 0; j <= 3; j += 1) {
      const z = start + j * length / 3;
      b.cyl('dockwood', x, .41, z, .183, .24, 3.71, 12);
      b.cyl('bronze', x, 2.126, z, .197, .2, .09, 12);
      if (j === 0 || j === 3) b.add('hemp', pileRope, x, 1.77, z, q < 0 ? Math.PI : 0);
    }
  }
}

export function shedTimbers(b, length, jamb) {
  b.box('dockwood', jamb, .49, 1.8 - length / 2, 1.54, .4, length + 2.5);
  const n = Math.ceil((length + 2.5) / .35);
  const pitch = (length + 2.5) / n;
  for (let j = 0; j < n; j += 1) {
    const z = 3.05 - (j + .5) * pitch;
    b.add('dockwood', board, jamb, .746, z, 0, 0, 0, 1.548, .128, pitch - .015);
  }
  b.add('hemp', coil, jamb, .81, 1.27, -.1);
}

// 砌成的拱肋在水面稍上方有一道深色石座。收在柱廊以內，保留船桅的通行空間。
const cord = rope([[0, 0, 0], [.015, -.67, .065], [.14, -1.8, .115], [.062, -2.32, .078],
  [-.092, -2.44, .031], [-.175, -2.34, 0], [-.145, -1.46, .028], [-.1, -.03, 0]].map(vec), 58, .02);
const timber = near(new THREE.BoxGeometry(), 145);
const tie = near(new THREE.TorusGeometry(.132, .027, 8, 28), 90);
const boss = near(new THREE.CylinderGeometry(.076, .091, .153, 12), 100);
const peg = near(new THREE.CylinderGeometry(.03, .034, .32, 12), 60);
const pin = near(new THREE.CylinderGeometry(.09, .099, .71, 16), 95);
const cap = near(new THREE.CylinderGeometry(.129, .122, .07, 16), 95);

export function stoneLanding(b, x, length) {
  const courses = 10;
  const h = .534;
  for (let j = 0; j < courses; j += 1) {
    const n = j % 2 ? 2 : 3;
    const y = 1.633 + (j + .5) * h;
    for (let i = 0; i < n; i += 1) {
      const width = 3.574 / n;
      const u = x - 1.787 + (i + .5) * width;
      const z = .727 + .009 * Math.sin(9.68 * j + 13.62 * i + x);
      b.detailBox('quay', u, y, z, width - .009, h - .009, .145, 0, 0, 0, .018);
    }
  }
  for (const side of sides) {
    const u = x + 1.535 * side;
    b.add('dockwood', timber, u, 2.367, .986, 0, 0, 0, .292, 3.59, .417);
    for (const y of [1.85, 3.45, 4.026]) {
      b.add('bronze', timber, u, y, .997, 0, 0, 0, .321, .14, .444);
      b.add('bronze', nail, u, y, 1.22);
    }
    b.add('bronze', boss, u, 3.451, 1.273, Math.PI / 2, Math.PI / 2);
    b.add('bronze', tie, u, 3.34, 1.295);
    const depth = length - 1.83;
    b.add('dockwood', timber, x + 1.79 * side, 4.276, .63 - depth * .5, 0, 0, 0,
      .306, .382, depth);
  }
}

export function slip(b, templates, x, length) {
  for (const t of [.12, .43, .76]) {
    const z = -length * t;
    for (const [material, geometry] of [['quay', templates.stones], ['limestone', templates.keystone]]) {
      b.add(material, geometry, x, 4.59, z, 0, 0, 0, 6.21, 4.71, .682);
    }
    for (const s of sides) {
      const v = x + s * 5.963;
      b.add('dockwood', timber, v, 2.702, z, 0, 0, 0, .316, 3.791, .383);
      b.add('quay', timber, v, 4.552, z, 0, 0, 0, .8, .321, .873);
      b.add('dockwood', timber, v - s * .641, 4.436, z, 0, 0, 0, 1.68, .253, .365);
      b.add('dockwood', timber, v - s * .567, 3.803, z, 0, 0, -s * .807, 1.86, .238, .267);
      b.add('bronze', peg, v - s * .177, 3.398, z, 0, Math.PI / 2);
      b.add('bronze', peg, v - s * 1.047, 4.28, z, 0, Math.PI / 2);
    }
  }
  for (const s of sides) {
    const j = x + s * 5.99;
    for (const end of sides) {
      const seat = cleat(s, end, length);
      const cx = x + seat.x - 7.95;
      b.add('dockwood', timber, cx + .149 * s, 1.238, seat.z, 0, 0, 0, .716, .19, .322);
      b.add('dockwood', pin, cx, 1.427, seat.z);
      for (const y of [1.121, 1.706]) b.add('bronze', cap, cx, y, seat.z);
    }
    b.add('dockwood', timber, j, 2.395, 1.651, 0, 0, 0, .456, .199, 3.1);
    b.add('dockwood', timber, j, 1.918, 2.24, 0, -.769, 0, .19, .196, 1.384);
    b.add('bronze', tie, j, 1.709, 3.105);
    b.add('bronze', boss, j, 1.818, 3.099, 0, Math.PI / 2);
    if (x * s < 0) b.add('hemp', cord, j - s * .974, 4.43, -length * .43 + .09);
  }
  boatHardware(b, x, length);
  // 艇庫盡端的門板與暗槽。背後仍有不透光的岩壁。
  const end = 2.246 - length;
  for (let n = -9; n < 9; n += 1) {
    b.add('dockwood', timber, x + (n + .5) * .666, 4.51, end, 0, 0, 0, .653, 8.85, .15);
  }
}
