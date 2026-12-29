import crepis from './crepis.js';
import { ridge, entablature } from './acroteria.js';
import { gardenHedge } from './brazierClearance.js';
import { cornice, terracotta, silverSlope } from './eaves.js';
import { palaceJoinery } from './joinery.js';
import { galleries } from './nereids.js';
import { spouts } from './springs.js';
import chariot from './chariot.js';
import seaProcession from './seaProcession.js';
import lamps from './lamps.js';
import { chasedPanel, flutedBase } from './castings.js';
import * as THREE from 'three';
import { seeded } from './builder.js';
import { hangingCloth, mosaicStone, templeFittings, workshops } from './palaceCraft.js';

const HALF_PI = Math.PI / 2;
const SIDES = [-1, 1];
const LANDING = 12;
const RISE = 9;
const RISERS = 54;
const RUN = 27;
const SHRINE_Z = -21;
const SHRINE_STEPS = 18;
const SHRINE_TREAD = 0.4;
const SHRINE_W = 26;
const SHRINE_L = 51;

// 西、東兩側的小階梯和南側儀式大道都由同一份高程資料建模。
const platforms = [
  { edge: 154, back: -158, front: 162, stairWidth: 23 },
  { edge: 119, back: -138, front: 126, stairWidth: 21 },
  { edge: 84, back: -99, front: 90, stairWidth: 19 },
  { edge: 55, back: -94, front: 55, stairWidth: 17 },
];

const sequence = (count, action) => Array.from({ length: count }, (_, i) => action(i));
const stepsAbove = (dist, length, count, rise) => {
  if (dist <= 0) return rise;
  if (dist >= length) return 0;
  return (count - Math.floor((dist * count) / length)) * (rise / count);
};

export function palaceHeight(x, z) {
  const w = Math.abs(x);
  let y = LANDING;
  platforms.forEach(({ edge, back, front, stairWidth }, i) => {
    if (z < back) return;
    let dy = 0;
    if (z <= front && w <= edge) {
      dy = RISE;
    } else if (w < (stairWidth / 2)) {
      dy = stepsAbove(z - front, RUN, RISERS, RISE);
    } else if (Math.abs(z) < 4.25) {
      dy = stepsAbove(w - edge, RUN, RISERS, RISE);
    }
    if (dy > 0) y = LANDING + (i * RISE) + dy;
  });
  const distance = Math.max(w - SHRINE_W, Math.abs(z - SHRINE_Z) - SHRINE_L);
  return y + stepsAbove(distance + SHRINE_TREAD, SHRINE_STEPS * SHRINE_TREAD, SHRINE_STEPS, 3);
}

// 單一柱身網格包含柱腹曲線與連續凹槽，陰影也會沿槽線轉折。
function shaftGeometry(samples = 7, rings = 9) {
  const geometry = new THREE.BufferGeometry();
  const points = [];
  const faces = [];
  const flutes = 24;
  const density = flutes * samples;
  const profile = [[0, 1]];
  if (samples > 3) {
    for (let drum = 1; drum < rings; drum += 1) {
      const h = drum / rings;
      const r = 1 - .153 * h + .038 * Math.sin(Math.PI * h);
      profile.push([h - .0013, r], [h, r - .014], [h + .0013, r]);
    }
  } else {
    for (let step = 1; step < rings; step += 1) {
      const h = step / rings;
      profile.push([h, 1 - .153 * h + .038 * Math.sin(Math.PI * h)]);
    }
  }
  profile.push([1, .847]);
  profile.forEach(([y, size], row) => {
    sequence(density, (i) => {
      const angle = (2 * Math.PI * i) / density;
      const radius = size * (1 - (0.043 * Math.sin((Math.PI * (i % samples)) / samples)));
      points.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      if (row === 0) return;
      const a = ((row - 1) * density) + i;
      const c = ((row - 1) * density) + ((i + 1) % density);
      faces.push(a, a + density, c, c, a + density, c + density);
    });
  });
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  if (samples > 3) geometry.userData.distant = shaftGeometry(3, 4);
  return geometry;
}

function pedimentGeometry() {
  const face = new THREE.Shape();
  face.moveTo(-0.5, 0);
  face.lineTo(0, 1);
  face.lineTo(0.5, 0);
  face.closePath();
  const geom = new THREE.ExtrudeGeometry(face, { depth: 1, bevelEnabled: false });
  geom.translate(0, 0, -0.5);
  return geom;
}

function tridentGeometry() {
  const outline = [
    [0, 1], [0.063, 0.78], [0.022, 0.814], [0.022, 0.364],
    [0.092, 0.375], [0.14, 0.41], [0.167, 0.49], [0.184, 0.681],
    [0.136, 0.64], [0.212, 0.838], [0.257, 0.624], [0.218, 0.663],
    [0.207, 0.467], [0.179, 0.365], [0.111, 0.315], [0.028, 0.286],
    [0.028, 0],
  ];
  const shape = new THREE.Shape();
  outline.forEach(([x, y], i) => {
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  outline.slice().reverse().forEach(([x, y]) => shape.lineTo(-x, y));
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.008, bevelSegments: 2,
  });
  geom.translate(0, 0, -0.016);
  return geom;
}

// 平台兩端用九十度旋轉重用同一段擋土牆剖面。
function buildTerraces(b, craft) {
  const rng = seeded(1605);
  const courses = (width, block, draw) => {
    let left = -width / 2;
    while (left < width / 2) {
      const rest = (width / 2) - left;
      const w = rest < block * 1.54 ? rest : block * (0.69 + rng() * 0.57);
      draw(left + w / 2, w - 0.012);
      left += w;
    }
  };
  const stairs = (width, main) => {
    const angle = Math.atan2(RISE, RUN);
    const length = Math.hypot(RISE, RUN);
    const border = main ? 1.25 : 0.65;
    sequence(RISERS, (i) => {
      const h = RISE - ((i * RISE) / RISERS);
      const z = ((i + 0.5) * RUN) / RISERS;
      b.box('limestone', 0, (h / 2) - 0.022, z - 0.019, width, h, RUN / RISERS);
      if (main) {
        courses(width, 1.86, (x, w) => {
          b.detailBox('limestone', x, h - 0.082 - rng() * 0.007, z + rng() * 0.009,
            w, 0.164, 0.512, 0, 0, 0, 0.017);
        });
        SIDES.forEach((s) => {
          const x = s * ((width / 2) - 1.66);
          b.box('dark', x, h - 0.073, z, 0.51, 0.158, 0.542);
          b.box(i % 6 === 0 ? 'bronze' : 'teal', x, h - 0.069, z, 0.36, 0.157, 0.551);
          b.box('bronze', x - s * 0.42, h - 0.073, z, 0.054, 0.157, 0.542);
          // 側石自地坪逐階承托，外側不懸空。
          b.box('ashlar', s * (width + border) / 2, h / 2 - 0.08, z, border, h, 0.5);
        });
      }
    });
    SIDES.forEach((s) => {
      const x = s * ((width + border) / 2);
      b.box('ashlar', x, RISE / 2, RUN / 2, border, 1.35, length, 0, angle);
      b.box('dark', x, (RISE / 2) + 0.63, RUN / 2, border + 0.12, 0.15, length, 0, angle);
      sequence(13, (i) => {
        const u = (i + 0.5) / 13;
        b.detailBox('marble', x, (1 - u) * RISE + 0.8, RUN * u,
          border + 0.19, 0.24, length / 13 - 0.01, 0, angle);
      });
      b.box('bronze', x, (RISE / 2) + 0.94, RUN / 2, border * 0.32, 0.07, length, 0, angle);
      sequence(4, (j) => {
        const y = (RISE * j) / 3;
        const z = (RUN * (3 - j)) / 3;
        b.detailBox('dark', x, y + 0.58, z, border + 0.3, 1.5, 1.5);
        b.detailBox('limestone', x, y + 1.31, z, border + 0.48, 0.25, 1.71);
        b.detailBox('bronze', x, y + 1.46, z, border + 0.26, 0.07, 1.49);
        if (main) {
          b.detailBox('limestone', x, y + 0.14, z, border + 0.51, 0.32, 1.71);
          b.detailBox('bronze', x, y + 1.12, z, border + 0.39, 0.11, 1.59);
          craft.vessel(x, y + 1.49, z, 0.91, j === 2 ? 'teal' : 'bronze');
        }
      });
    });
  };

  platforms.forEach(({ edge, back, front, stairWidth }, i) => {
    const z = (back + front) / 2;
    const width = edge * 2;
    const depth = front - back;
    const y = LANDING + (i * RISE);
    b.box('ashlar', 0, y + 4.5, z, width, 8.8, depth);
    b.box('dark', 0, y + 0.6, z, width + 0.42, 1.2, depth + 0.42);
    b.box('red', 0, y + 7.65, z, width + 0.26, 0.69, depth + 0.26);
    b.box('limestone', 0, y + 8.28, z, width + 0.62, 0.57, depth + 0.62);
    b.box('bronze', 0, y + 8.56, z, width + 0.78, 0.14, depth + 0.78);
    b.box('paving', 0, y + 8.81, z, width + 0.94, 0.38, depth + 0.94);
    b.group(0, y, front, 0, () => stairs(stairWidth, true));
    SIDES.forEach((s) => {
      const section = Math.min(edge, 54) - stairWidth / 2;
      // 交錯的牆石替代正立面前段的平整大塊砌面。
      sequence(7, (row) => {
        const low = 1.2 + row * 0.87;
        courses(section, 2.35, (u, w) => {
          const x = s * ((stairWidth / 2) + (section / 2) + u);
          b.detailBox('limestone', x, y + low + 0.431, front + 0.018 + rng() * 0.044,
            w, 0.853, 0.15, 0, 0, 0, 0.026);
        });
      });
    });
    SIDES.forEach((s) => b.group(s * edge, y, 0, s * HALF_PI, () => stairs(8.5, false)));

    const wall = (w, gap) => {
      const bays = Math.ceil(w / 13);
      sequence(bays, (j) => {
        const x = (((j + 0.5) / bays) - 0.5) * w;
        if (Math.abs(x + gap.center) < gap.half) return;
        b.box('dark', x, 0.87, 0.45, 3.38, 1.74, 1.53);
        b.box('limestone', x, 4.72, 0.26, 2.36, 6.2, 1.26);
        b.box('red', x, 5.07, 0.93, 1.35, 4.65, 0.08);
        b.box('bronze', x, 7.98, 0.23, 2.76, 0.63, 1.45);
        b.box('marble', x, 8.52, 0.26, 3.18, 0.46, 1.6);
        b.box('bronze', x, 6.12, 1.0, 0.76, 0.76, 0.11, 0, 0, Math.PI / 4);
      });
    };
    b.group(0, y, front, 0, () => wall(width, { center: 0, half: (stairWidth / 2) + 3 }));
    b.group(0, y, back, Math.PI, () => wall(width, { center: 0, half: 0 }));
    SIDES.forEach((s) => b.group(s * edge, y, z, s * HALF_PI, () => {
      wall(depth, { center: -s * z, half: 7.2 });
    }));
  });

  crepis(b, {
    count: SHRINE_STEPS, run: SHRINE_TREAD, rise: 3 / SHRINE_STEPS, centerZ: SHRINE_Z,
    halfWidth: SHRINE_W, halfLength: SHRINE_L, base: 48,
  });
}

// 祭殿周柱採八柱正面、十六柱側面，立面的大色塊和細部帶飾分離。
function buildShrine(b, craft) {
  const fittings = templeFittings(b, craft);
  const shaft = shaftGeometry();
  const trident = tridentGeometry();
  const pediment = pedimentGeometry();
  const sign = (x, y, z, size) => {
    b.add('gold', trident, x, y, z, 0, 0, 0, size, size, size);
  };
  const pillar = (x, z, brass = false) => {
    const detailed = brass || z === 47;
    const rings = [
      ['dark', 0.4, 1.90, 1.90, 0.16],
      ['marble', 0.7, 1.58, 1.84, 0.44],
      ['gold', 0.95, 1.60, 1.60, 0.11],
      ['bronze', 1.11, 1.52, 1.62, 0.24],
      ['gold', 1.29, 1.51, 1.51, 0.14],
      ['gold', 15.70, 1.26, 1.26, 0.17],
      ['bronze', 15.94, 1.26, 1.26, 0.32],
      ['gold', 16.18, 1.33, 1.29, 0.16],
      ['silver', 16.56, 1.85, 1.32, 0.64],
      ['gold', 16.96, 1.88, 1.86, 0.19],
    ];
    b.detailBox('marble', x, 0.17, z, 4.08, 0.34, 4.08, 0, 0, 0, 0.053);
    craft.footing(x, 0, z, 4.08, 4.08);
    rings.forEach(([mat, y, top, bottom, h]) => {
      if (detailed && (y === 0.7 || y === 1.11 || y === 1.29)) return;
      b.cyl(mat, x, y, z, top, bottom, h, detailed && y < 2 ? 64 : 24);
    });
    b.add(brass ? 'bronze' : 'argent', shaft, x, 1.34, z, 0, 0, 0, 1.43, 14.32, 1.43);
    b.detailBox('marble', x, 17.39, z, 3.99, 0.70, 3.99);
    b.detailBox('gold', x, 17.77, z, 4.15, 0.14, 4.15);
    if (detailed) {
      flutedBase(b, x, z);
      craft.hoop('bronze', x, 0.52, z, 1.82);
      craft.hoop('gold', x, 0.863, z, 1.611);
      craft.hoop('bronze', x, 15.48, z, 1.238);
      craft.hoop('gold', x, 16.802, z, 1.759);
    }
  };

  const ornament = entablature(b);
  ridge(b, SHRINE_Z);
  const frieze = (w, bays) => {
    ornament(w, bays);
    b.box('silver', 0, 18.39, 0, w + 0.32, 1.12, 4.24);
    b.box('gold', 0, 18.99, 0, w + 0.40, 0.18, 4.44);
    b.box('teal', 0, 19.92, 0, w + 0.23, 1.72, 4.06);
    b.box('gold', 0, 20.87, 0, w + 0.35, 0.20, 4.46);
    b.box('silver', 0, 21.34, 0, w + 0.47, 0.75, 4.85);
    b.box('gold', 0, 21.77, 0, w + 0.6, 0.16, 5.04);
    const gap = w / bays;
    sequence(bays, (i) => {
      const x = ((i + 0.5) * gap) - (w / 2);
      b.box('silver', x, 19.92, 2.09, 0.72, 1.67, 0.30);
      b.box('gold', x, 19.92, 2.3, 0.15, 1.66, 0.16);
      b.cyl('bronze', x + (gap / 2), 19.92, 2.08, 0.62, 0.57, 0.18, 16, 0, HALF_PI);
      b.cyl('gold', x + (gap / 2), 19.92, 2.18, 0.51, 0.53, 0.09, 16, 0, HALF_PI);
      b.cyl('copper', x + (gap / 2), 19.92, 2.23, 0.21, 0.28, 0.15, 8, 0, HALF_PI);
    });
    sequence(bays * 4, (i) => {
      const x = (((i + 0.5) * gap) / 4) - (w / 2);
      b.box('marble', x, 21.21, 2.54, gap / 8, 0.52, 0.36);
    });
  };

  const slope = Math.atan2(6.8, 26);
  const roofHalf = Math.hypot(26, 6.8);
  const gable = () => {
    b.add('silver', pediment, 0, 21.83, 48.66, 0, 0, 0, 50.55, 6.7, 2.0);
    b.add('teal', pediment, 0, 22.10, 49.745, 0, 0, 0, 44.9, 5.69, 0.23);
    b.cyl('bronze', 0, 24.8, 49.96, 2.47, 2.56, 0.26, 40, 0, HALF_PI);
    b.cyl('paint', 0, 24.8, 50.12, 2.30, 2.32, 0.15, 40, 0, HALF_PI);
    sign(0, 22.69, 50.31, 4.55);
    SIDES.forEach((s) => {
      b.box('gold', s * 13, 25.55, 50.65, roofHalf + 0.77, 0.51, 0.31, 0, 0, -s * slope);
      b.box('silver', s * 13, 25.16, 50.46, roofHalf + 0.88, 0.45, 0.56, 0, 0, -s * slope);
      seaProcession(b, s);
      b.box('bronze', s * 24.85, 22.7, 49, 1.38, 0.74, 1.67);
      sign(s * 24.85, 23, 49, 3.2);
    });
    b.box('gold', 0, 22, 50.38, 52.32, 0.29, 0.57);
    b.box('bronze', 0, 29.22, 49, 2.66, 0.77, 2.18);
    b.box('gold', 0, 29.7, 49, 2.2, 0.22, 1.82);
    sign(0, 29.78, 49, 5.8);
  };

  const doorway = () => {
    fittings.doorway();
    SIDES.forEach((s) => {
      b.box('silver', s * 9.8, 8.89, 0, 10.6, 17.78, 1.2);
      b.box('dark', s * 9.8, 1.18, 0.45, 10.9, 2.36, 0.68);
      chasedPanel(b, s * 10.35, 1.896, 0.794, 0.825, 0, 9);
      b.box('gold', s * 9.8, 2.42, 0.45, 10.9, 0.15, 0.72);
      b.box('teal', s * 10.35, 9.66, 0.61, 6.0, 11.9, 0.1);
      b.box('gold', s * 10.35, 9.66, 0.70, 3.84, 3.84, 0.23, 0, 0, Math.PI / 4);
      b.cyl('teal', s * 10.35, 9.66, 0.86, 1.77, 1.89, 0.18, 32, 0, HALF_PI);
      sign(s * 10.35, 8.28, 1.06, 2.88);
      b.detailBox('bronze', s * 5.11, 7.04, 0.57, 1.56, 14.08, 1.81);
      b.detailBox('gold', s * 4.28, 7.2, 0.72, 0.26, 14.4, 1.69);
      b.detailBox('gold', s * 6.02, 7.04, 0.92, 0.21, 14.08, 1.23);
      b.box('wood', s * 4.47, 6.4, -2.4, 0.51, 12.8, 4.9);
      sequence(5, (j) => {
        b.box('bronze', s * 4.43, (j * 2.87) + 0.59, -2.4, 0.67, 0.3, 5);
      });
    });
    b.box('silver', 0, 15.37, 0, 11.83, 4.76, 1.26);
    b.box('bronze', 0, 13.67, 0.69, 12.0, 1.49, 1.64);
    b.box('gold', 0, 14.41, 0.81, 12.72, 0.28, 1.83);
    b.box('gold', 0, 12.89, 0.81, 12.11, 0.17, 1.64);
  };

  b.group(0, 51, SHRINE_Z, 0, () => {
    fittings.hall();
    SIDES.forEach((s) => {
      sequence(8, (i) => pillar((i - 3.5) * 6.5, s * 47));
      sequence(14, (i) => pillar(s * 22.75, ((i - 6.5) * 94) / 15));
      const yaw = s < 0 ? Math.PI : 0;
      b.group(0, 0, s * 47, yaw, () => frieze(49.63, 16));
      b.group(s * 22.75, 0, 0, s * HALF_PI, () => frieze(98.13, 32));
      b.group(0, 0, 0, yaw, gable);
      silverSlope(b, s, roofHalf, slope);
      b.box('gold', s * 26, 22.21, 0, 0.53, 0.49, 101.3);

      b.box('silver', s * 14.5, 8.88, 0, 1.28, 17.76, 69);
      b.box('dark', s * 14.5, 1.16, 0, 1.8, 2.32, 70.16);
      b.box('gold', s * 14.50, 2.37, 0, 1.86, 0.2, 70.2);
      b.box('bronze', s * 14.5, 16.73, 0, 1.88, 0.76, 70);
      sequence(11, (j) => {
        const z = ((j - 5) * 94) / 15;
        b.box('marble', s * 14.6, 9.6, z, 1.97, 14.26, 1.34);
        b.box('gold', s * 14.6, 15.94, z, 2.2, 0.59, 1.77);
        b.box('gold', s * 14.6, 2.8, z, 2.36, 0.58, 1.92);
      });

      b.box('teal', s * 18.94, 0.021, 0, 0.47, 0.042, 86);
      b.box('gold', s * 18.48, 0.021, 0, 0.18, 0.042, 86);
      b.box('teal', s * 5.19, 0.02, 0, 0.48, 0.04, 101.6);
      b.box('gold', s * 5.68, 0.02, 0, 0.14, 0.04, 101.6);
      sequence(6, (i) => pillar(s * 10.5, (i - 2.5) * 10.91, true));
      b.box('gold', s * 10.5, 18.23, 0, 4.5, 1.03, 68.7);
    });
    b.box('gold', 0, 29.26, 0, 0.73, 0.58, 101.25);
    b.box('wood', 0, 19.83, 0, 45.4, 4.2, 94.35);
    b.box('bronze', 0, 17.79, 0, 29, 0.3, 69);
    sequence(15, (i) => {
      b.box('gold', 0, 17.44, (i - 7) * 4.5, 28.52, 0.45, 0.33);
    });
    b.group(0, 0, 34.5, 0, doorway);
    b.group(0, 0, -34.5, Math.PI, doorway);
    craft.footing(0, 0.02, -16, 11, 9);
    b.detailBox('dark', 0, 0.36, -16, 11, 0.72, 9);
    b.detailBox('marble', 0, 0.98, -16, 9.5, 0.57, 8);
    b.detailBox('copper', 0, 1.98, -16, 8.5, 1.5, 7.5);
    b.detailBox('gold', 0, 2.85, -16, 9.3, 0.28, 8);
    SIDES.forEach((s) => {
      chasedPanel(b, 0, 1.992, -16 + 3.75 * s, 1.19, s > 0 ? 0 : Math.PI, 7);
      chasedPanel(b, 4.357 * s, 1.992, -16, 1.194, s * HALF_PI, 6);
    });
    b.group(0, 2.99, -16, 0, () => chariot(b));
    b.detailBox('dark', 0, .36, -9.98, 12.98, .72, 8.14);
    b.detailBox('marble', 0, .98, -9.78, 12.3, .57, 9.26);
    b.detailBox('copper', 0, 1.98, -9.89, 12.05, 1.5, 8.76);
    b.detailBox('gold', 0, 2.85, -9.8, 12.71, .28, 8.62);
    chasedPanel(b, 0, 1.992, -5.447, 1.18, 0, 10);
    b.box('teal', 0, 8.7, -22.5, 13.7, 17.4, 0.35);
    SIDES.forEach((s) => {
      b.box('gold', s * 6.36, 8.7, -22.29, 0.28, 17.4, 0.14);
      b.box('gold', s * 5.89, 8.7, -22.29, 0.09, 17.4, 0.14);
    });
    b.cyl('gold', 0, 10.8, -22.24, 5.54, 5.62, 0.22, 64, 0, HALF_PI);
    b.cyl('bronze', 0, 10.8, -22.11, 5.33, 5.36, 0.15, 64, 0, HALF_PI);
    sequence(32, (i) => {
      const t = (i * Math.PI) / 16;
      b.box('gold', Math.sin(t) * 4.48, 10.8 + (Math.cos(t) * 4.48), -22, 0.17, 1.39, 0.12, 0, 0, -t);
    });
  });
}

// 迴廊和宮殿群都使用露臺式屋頂；完整柱廊留出可以從柱間穿行的空間。
function stoa(b, x, y, z, width, depth, angle, h = 6, material = 'paint') {
  b.group(x, y, z, angle, () => {
    const span = width - 1.84;
    const count = Math.ceil(span / 4.7) + 1;
    const r = h * 0.073;
    const near = (z > 100 && Math.abs(x) < 60) || (Math.abs(x) > 118 && z === 79);
    SIDES.forEach((s) => {
      sequence(count, (i) => {
        const dx = (span * ((i / (count - 1)) - 0.5));
        const dz = s * ((depth / 2) - 0.91);
        b.box('dark', dx, 0.22, dz, r * 2.91, 0.44, r * 2.91);
        b.cyl(material, dx, h / 2, dz, r, r * 0.82, h - 0.73, near ? 20 : 9);
        b.cyl('bronze', dx, h - 0.62, dz, r * 1.32, r * 1.12, 0.43, 9);
        b.box('limestone', dx, h - 0.18, dz, r * 2.95, 0.39, r * 2.95);
        if (near) {
          b.cyl('limestone', dx, 0.47, dz, r, r * 1.27, 0.22, 18);
          b.cyl('bronze', dx, 0.625, dz, r * 0.944, r, 0.113, 18);
          b.cyl('gold', dx, h - 0.91, dz, r * 1.04, r * 1.04, 0.092, 18);
          b.detailBox('teal', dx, h - 0.38, dz, r * 2.87, 0.12, r * 2.87);
        }
      });
      if (near) {
        b.detailBox('bronze', 0, h + 0.63, s * depth / 2, width, 0.105, 0.127);
        b.detailBox('dark', 0, h + 0.947, s * depth / 2, width, 0.112, 0.417);
        b.box('wood', 0, h - 0.175, s * (depth / 2 - 0.96), width - 0.72, 0.38, 0.531);
      }
    });
    if (near) {
      const rafters = Math.floor(width / 0.75);
      sequence(rafters, (i) => {
        const dx = ((i + 0.5) / rafters - 0.5) * (width - 0.65);
        b.box('wood', dx, h + 0.019, 0, 0.243, 0.294, depth + 0.69);
        b.box('bronze', dx, h + 0.023, 0, 0.17, 0.204, depth + 0.711);
      });
    }
    b.box('wood', 0, h + 0.33, 0, width, 0.68, depth);
    b.box('red', 0, h + 0.80, 0, width + 0.3, 0.39, depth + 0.26);
    b.box('limestone', 0, h + 1.08, 0, width + 0.74, 0.2, depth + 0.68);
    cornice(b, h + 1.08, 0, width + .74, depth + .68);
    if (material === 'gold') b.box('gold', 0, h + 1.32, 0, width - .58, .34, depth - .5);
    else terracotta(b, h + 1.32, 0, width - .58, depth - .5, .34);
  });
}

function residence(b, x, y, z, angle, width, depth, floors, variant) {
  const trim = ['paint', 'bronze', 'teal', 'red'][variant % 4];
  const color = ['plaster', 'ashlar', 'limestone', 'plaster'][variant % 4];
  const height = 5.2;
  const bays = Math.max(3, Math.floor(width / 5.2) | 1);
  const half = depth / 2;
  b.group(x, y, z, angle, () => {
    sequence(floors, (storey) => {
      const base = storey * height;
      const windows = (w, n, entrance) => {
        sequence(n, (j) => {
          const center = w * (((j + 0.5) / n) - 0.5);
          const door = entrance && j === (n - 1) / 2 && storey === 0;
          const opening = door ? 2.85 : 1.72;
          const high = door ? 3.7 : 2.24;
          const bottom = door ? 0.02 : 1.73;
          palaceJoinery(b, center, bottom, high, door, variant + j + storey);
          b.box(door ? 'wood' : 'shadow', center, bottom + (high / 2), 0.09, opening, high, 0.16);
          b.box(trim, center, bottom + high + 0.1, 0.19, opening + 0.62, 0.28, 0.41);
          if (door) {
            b.box('bronze', center, 2.16, 0.25, opening + 0.38, 0.23, 0.26);
            SIDES.forEach((s) => b.box('dark', center + (s * 1.62), 1.93, 0.14, 0.38, 3.86, 0.56));
          } else {
            b.pane?.(center, bottom + high / 2, .181, opening, high);
            b.box('marble', center, bottom - 0.1, 0.19, opening + 0.42, 0.23, 0.48);
            b.box('wood', center, bottom + (high / 2), 0.23, 0.19, high, 0.17);
          }
        });
      };
      b.box(color, 0, base + (height / 2), 0, width, height, depth);
      b.box(storey === 0 ? 'dark' : trim, 0, base + 0.54, 0, width + 0.14, 1.11, depth + 0.14);
      b.box('wood', 0, base + 4.78, 0, width + 0.24, 0.24, depth + 0.24);
      b.box('limestone', 0, base + 5.02, 0, width + 0.38, 0.36, depth + 0.38);
      SIDES.forEach((s) => {
        b.group(0, base, s * half, s > 0 ? 0 : Math.PI, () => windows(width, bays, true));
        b.group((s * width) / 2, base, 0, s * HALF_PI, () => {
          windows(depth, Math.max(2, Math.floor(depth / 5.2)), false);
        });
        SIDES.forEach((t) => {
          b.box(trim, (s * width) / 2, base + 2.58, t * half, 0.61, 5.16, 0.62);
        });
      });
    });
    const cap = floors * height;
    const roofing = ['roof', 'ashlar', 'paving', 'bronze'][variant % 4];
    b.box(roofing, 0, cap + 0.21, 0, width + 0.32, 0.45, depth + 0.32);
    SIDES.forEach((s) => {
      b.box(color, 0, cap + 0.81, s * half, width + 0.3, 0.82, 0.45);
      b.box(color, (s * width) / 2, cap + 0.81, 0, 0.44, 0.82, depth - 0.28);
    });
    if (floors > 1) {
      stoa(b, 0, 0, half + 2.48, Math.min(width * 0.71, 21), 5, 0, 4.36, trim);
    }
    if (variant % 2 === 0) {
      stoa(b, width * 0.09, cap + 0.42, 0, width * 0.65, depth * 0.7, 0, 4, trim);
    } else {
      // 偏置天井與開口旁的柱廊，讓陽光能照入深處的房間。
      const dx = -0.16 * width;
      const a = width * 0.19;
      const c = depth * 0.27;
      b.box('shadow', dx, cap + 0.48, 0, a * 2, 0.11, c * 2);
      b.box('paving', dx, cap + 0.55, 0, a * 1.23, 0.082, c);
      SIDES.forEach((s) => {
        b.box(trim, dx, cap + 0.8, s * c, 2 * a, 0.55, 0.41);
        b.box(trim, dx + (s * a), cap + 0.8, 0, 0.41, 0.55, 2 * c);
      });
      stoa(b, width * 0.23, cap + 0.52, 0, width * 0.27, depth * 0.73, 0, 3.6, trim);
    }
  });
}

function buildWings(b) {
  SIDES.forEach((s) => {
    // 側面宮舍在東西階梯口之間保留穿堂。
    residence(b, s * 135, 21, -82, s * HALF_PI, 48, 19, 2, s + 1);
    residence(b, s * 135, 21, -33, s * HALF_PI, 34, 20, 2, s + 2);
    residence(b, s * 101, 30, -65, s * HALF_PI, 57, 19, 3, s + 2);
    residence(b, s * 101, 30, 45, s * HALF_PI, 52, 18, 3, s + 1);
    residence(b, s * 68, 39, -48, s * HALF_PI, 48, 14, 2, s + 2);
    residence(b, s * 90, 21, 144, 0, 42, 15, 2, s + 1);
    residence(b, s * 78, 30, 108, 0, 54, 17, 2, s + 2);
    residence(b, s * 48, 39, 71, 0, 32, 14, 1, s + 1);
    residence(b, s * 77, 30, -117, Math.PI, 52, 18, 2, s + 1);
    residence(b, s * 129, 21, -135, Math.PI, 32, 17, 2, s + 2);
    residence(b, s * 95, 12, -186, Math.PI, 49, 19, 2, s + 2);
    residence(b, s * 185, 12, -80, s * HALF_PI, 51, 21, 3, s + 2);
    residence(b, s * 207, 12, 35, s * HALF_PI, 58, 21, 2, s + 1);
    residence(b, s * 98, 12, 185, 0, 43, 22, 2, s + 1);
    stoa(b, s * 189, 12, 100, 47, 10, HALF_PI, 7);
    stoa(b, s * 143, 12, 172, 19, 10, 0, 6);
    stoa(b, s * 54, 12, -219, 46, 9.5, 0, 6);
  });
  residence(b, 0, 30, -117, Math.PI, 76, 20, 3, 0);
  residence(b, 0, 12, -202, Math.PI, 67, 24, 2, 3);
  stoa(b, 0, 21, -150, 138, 10, Math.PI, 7);
  stoa(b, 0, 48, -86, 90, 9.8, Math.PI, 5);

  // 克蕾托與波賽頓的金牆聖所。
  b.group(69, 39, 29, 0, () => {
    b.box('dark', 0, 0.26, 0, 22, 0.52, 34);
    b.box('gold', 0, 0.61, 0, 21.7, 0.23, 33.7);
    b.box('marble', 0, 0.83, 0, 20.8, 0.27, 32.9);
    b.box('bronze', 0, 5.41, -1.6, 12, 9, 19.5);
    b.box('wood', 0, 4.05, 8.16, 4, 6.2, 0.34);
    b.box('gold', 0, 7.29, 8.28, 5.1, 0.39, 0.47);
    SIDES.forEach((s) => {
      b.box('gold', s * 11, 1.26, 0, 0.48, 2.52, 34.7);
      b.box('gold', s * 7.4, 1.26, 17.12, 7.05, 2.52, 0.46);
      stoa(b, s * 7.35, 0.96, 0, 26, 4, HALF_PI, 9, 'gold');
      stoa(b, 0, 0.96, s * 13.68, 17, 4, 0, 9, 'gold');
    });
    b.box('gold', 0, 1.26, -16.97, 22.1, 2.52, 0.28);
    b.box('gold', 0, 10.64, 0, 17.5, 1.47, 29.23);
    b.box('gold', 0, 11.76, 0, 12, 0.82, 21);
    b.box('silver', 0, 12.14, 0, 8, 0.32, 13);
  });
}

// 讓浴場的池底有透亮的折光紋，水面依觀察角度反射天空。
function buildGardens(b) {
  const water = b.mats.pool;
  spouts(b);
  // 硬鋪面上加石緣花台，柏樹的高度交錯。
  let state = 4981;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  // 延續原有樹列的種子序列，真實枝葉由 royalGardens 組裝。
  sequence(72 * 6, random);
  const grove = (x, y, z, w, d, count, h, olive = false) => {
    b.box('ashlar', x, y + 0.32, z, w, 0.64, d);
    b.box('limestone', x, y + 0.67, z, w + 0.16, 0.16, d + 0.16);
    b.box('grass', x, y + 0.74, z, w - 0.73, 0.14, d - 0.73);
    sequence(count, (i) => {
      const pos = ((i + 0.5) / count) - 0.5;
      const spread = (random() - 0.5) * 0.53;
      const dx = w * (w > d ? pos : spread);
      const dz = d * (w > d ? spread : pos);
      b.tree(x + dx, y + 0.76, z + dz, h * (0.76 + (random() * 0.48)), olive ? 'olive' : 'cypress');
    });
    const long = w > d;
    SIDES.forEach((s) => {
      const dx = long ? 0 : (s * ((w / 2) - 0.96));
      const dz = long ? (s * ((d / 2) - 0.96)) : 0;
      gardenHedge(b, x + dx, y + 1.03, z + dz, long ? w - 1.25 : 1, long ? 1 : d - 1.25);
      if (Math.abs(x) < 55 && z > 30) {
        const span = Math.max(w, d) - 2.51;
        const bunches = Math.ceil(span / 0.85);
        sequence(bunches * 3, random);
      }
    });
  };
  const pool = (x, y, z, w, d) => {
    b.box('dark', x, y + 0.24, z, w + 0.82, 0.49, d + 0.82);
    b.box('teal', x, y + 0.53, z, w, 0.12, d);
    b.box(water, x, y + 0.61, z, w, 0.08, d);
    SIDES.forEach((s) => {
      b.box('marble', x, y + 0.68, z + ((s * d) / 2), w + 0.94, 0.41, 0.96);
      b.box('marble', x + ((s * w) / 2), y + 0.68, z, 0.96, 0.41, d - 0.96);
    });
  };

  SIDES.forEach((s) => {
    // 冷熱雙泉與浴場。
    pool(s * 135.5, 21, 79, 15, 77);
    stoa(b, s * 122.96, 21, 79, 79, 5.4, s * HALF_PI, 5.8);
    stoa(b, s * 148.52, 21, 79, 79, 5.4, s * HALF_PI, 5.8);
    residence(b, s * 135.5, 21, 24, 0, 23, 17, 1, s + 2);

    // 登殿階梯旁的石渠與中庭。
    pool(s * 17.35, 12, 212, 4.1, 41);
    pool(s * 38.9, 21, 143.74, 39, 11.5);
    pool(s * 31.9, 30, 108.1, 24, 13.2);
    pool(s * 21.1, 39, 71.5, 7.3, 23);
    pool(s * 41.94, 48, 17.5, 9, 32.5);
    grove(s * 52, 12, 208, 35, 25, 8, 18);
    grove(s * 63, 12, 180.5, 15, 20, 3, 8, true);
    grove(s * 32, 12, 167, 24, 6, 4, 8);
    grove(s * 57, 12, 231, 24, 7, 4, 12);
    grove(s * 121, 12, 169, 9, 9, 1, 15);
    grove(s * 141, 12, -172, 29, 14, 6, 16);
    grove(s * 182, 12, -30, 32, 18, 7, 14);
    grove(s * 201, 12, 0, 16, 21, 4, 8, true);
    grove(s * 159, 12, 125, 6, 39, 8, 18);
    grove(s * 180, 12, 40, 25, 44, 6, 10, true);
    grove(s * 220, 12, -44, 22, 24, 5, 16);
    grove(s * 216, 12, -88, 11, 17, 3, 14);
    grove(s * 187, 12, -132, 12, 22, 5, 16);
    grove(s * 227, 12, 77, 8, 17, 4, 13);
    grove(s * 109, 12, -211, 18, 10, 4, 14);
    grove(s * 108, 12, 208, 24, 14, 5, 16);
    grove(s * 20, 12, -228, 29, 18, 5, 11, true);

    grove(s * 136, 21, 142, 26, 17, 4, 13, true);
    grove(s * 38.1, 21, 156, 41.4, 4.6, 8, 14);
    grove(s * 92.8, 21, -148, 33, 11, 5, 14);
    grove(s * 98, 30, 85, 26, 15, 6, 14);
    grove(s * 26, 30, 95, 21, 5, 5, 11);
    grove(s * 67.5, 39, -85.2, 18, 16, 4, 15);
    grove(s * 72, 39, 70, 9, 27, 5, 17);
    grove(s * 43.52, 48, -38, 16, 62, 10, 17);
    grove(s * 50.3, 48, 20.44, 3.5, 26, 5, 14);
    grove(s * 43, 48, 43.61, 14, 10.5, 2, 9, true);
  });
  // 柏樹林與東側金殿隔軸相望。
  grove(-68.17, 39, 31.7, 19.3, 35, 10, 18);
  pool(0, 12, -174, 78, 16);
  // 入口廊。
  SIDES.forEach((s) => {
    stoa(b, 36.25 * s, 12, 180, 33.6, 16, 0, 8.3);
    stoa(b, 27.47 * s, 12, 214, 42, 9, HALF_PI, 7.6);
    stoa(b, 52 * s, 21, 134, 22, 5, 0, 6);
    b.box('teal', s * 8.04, 12.013, 213, 0.47, 0.036, 47.66);
    b.box('marble', s * 8.65, 12.013, 213, 0.73, 0.036, 47.66);
  });
}

function buildProcession(b, craft) {
  const disk = new THREE.CircleGeometry(1, 128);
  const tile = mosaicStone();
  const mosaic = (y, z, size, angle = 0) => {
    b.cyl('bronze', 0, y + 0.001, z, size + 0.061, size + 0.061, 0.018, 96);
    b.add(tile, disk, 0, y + 0.015, z, angle, -HALF_PI, 0, size, size, 1);
  };
  mosaic(12, 207.4, 5.18);
  mosaic(21, 157.5, 2.88, 0.13);
  mosaic(39, 86, 2.48, 0.29);
  mosaic(48, 45.6, 5.85);
  mosaic(51.021, 22.5, 2.51);

  const cloth = hangingCloth();
  const votive = (x, y, z) => {
    craft.footing(x, y, z, 2.42, 2.42);
    b.detailBox('dark', x, y + 0.28, z, 2.42, 0.56, 2.42);
    b.detailBox('marble', x, y + 0.69, z, 2.21, 0.29, 2.21);
    b.cyl('bronze', x, y + 1, z, 0.84, 1.05, 0.33, 24);
    b.cyl('paint', x, y + 3.38, z, 0.54, 0.77, 4.56, 24);
    craft.hoop('gold', x, y + 1.23, z, 0.769);
    craft.hoop('gold', x, y + 1.38, z, 0.763);
    craft.hoop('bronze', x, y + 5.4, z, 0.562);
    b.cyl('bronze', x, y + 5.78, z, 0.88, 0.56, 0.31, 24);
    b.detailBox('marble', x, y + 6.1, z, 1.74, 0.39, 1.71);
    b.detailBox('gold', x, y + 6.315, z, 1.52, 0.094, 1.52);
    craft.vessel(x, y + 6.35, z, 1.39, 'teal');
  };
  SIDES.forEach((s) => {
    votive(12 * s, 12, 195);
    votive(12 * s, 12, 224);
    votive(15 * s, 21, 157);
    // 上下兩段中間留一處無柱歇腳的石凳。
    b.detailBox('limestone', s * 16.4, 30.57, 121.3, 6.1, 0.23, 1.16);
    SIDES.forEach((q) => {
      b.detailBox('dark', s * 16.4 + q * 2.25, 30.23, 121.3, 0.68, 0.46, 1.17);
    });
    votive(13 * s, 39, 86);
    votive(18 * s, 48, 45.6);
    // 外廊的垂幕懸掛在內側樑架下。
    [196.15, 205.05, 218.47, 227.4].forEach((z, i) => {
      const face = -s * HALF_PI;
      b.cyl('bronze', 23.22 * s, 19.56, z, 0.068, 0.068, 4.33, 10, 0, HALF_PI);
      b.add(i % 2 ? 'cloth' : 'indigo', cloth, 23.22 * s, 19.56, z, face, 0, 0, 3.98, 4.84, 2.8);
    });
    [[10.31, 12, 192.65], [13.72, 12, 225], [14.21, 21, 154.92], [19.84, 48, 44.46]].forEach(([x, y, z], j) => {
      craft.jar(x * s, y, z, 1.13);
      craft.jar((x + 0.88) * s, y, z + 0.35, 0.78);
      if ((j + s) % 2) craft.jar((x + 0.21) * s, y, z - 0.88, 0.55);
    });
    b.box('marble', s * 14, 48.01, 44.75, 0.77, 0.06, 15.5);
    b.box('teal', s * 13.2, 48.01, 44.75, 0.57, 0.06, 15.5);
  });
}

export function buildPalace(b) {
  lamps(b);
  galleries(b);
  const craft = workshops(b);
  buildTerraces(b, craft);
  buildWings(b);
  buildGardens(b);
  buildShrine(b, craft);
  buildProcession(b, craft);
}
