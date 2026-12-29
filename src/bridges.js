import { pontoon, shedTimbers, slip, stoneLanding } from './dockwork.js';
import * as THREE from 'three';
import { shipSheds } from './seafront.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { railCap, royalCourses, royalDoor, royalEdges, tripod } from './royal-gate.js';
import { cutwater, facingMaterial, soffit } from './bridgeMasonry.js';

const pi = Math.PI;
const stud = new THREE.IcosahedronGeometry(1, 0);
const pull = new THREE.TorusGeometry(0.206, 0.036, 6, 16);
const sides = [-1, 1];
const deck = 12;
const roadWidth = 100 / 6;
const bankMetal = new Map([
  [250, 'copper'],
  [350, 'tin'],
  [550, 'tin'],
  [750, 'bronze'],
  [1050, 'bronze'],
  [1350, 'limestone'],
]);

// The same masonry templates serve the bridge arcade, rock-cut docks and
// cross-island vaults. All spring lines are local y=0; the opening radius is 1.
function masonry() {
  function carve(shape, edge = 0, curveSegments = 1) {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1 - (2 * edge),
      bevelEnabled: edge > 0,
      bevelSegments: 1,
      bevelThickness: edge,
      bevelSize: edge,
      curveSegments,
    });
    return geo.translate(0, 0, edge - 0.5);
  }
  const vault = new THREE.Shape();
  vault.moveTo(1.012, 0);
  vault.absarc(0, 0, 1.012, 0, pi, false);
  vault.lineTo(-1.012, 1.33);
  vault.lineTo(1.012, 1.33);
  vault.closePath();

  // A recessed bedding course stays visible between the individual blocks
  // even on the sunny side, where the shallow joints receive no cast shadow.
  const bed = new THREE.Shape();
  bed.moveTo(0.993, 0);
  bed.absarc(0, 0, 0.993, 0, pi, false);
  bed.absarc(0, 0, 1.121, pi, 0, true);
  bed.closePath();

  const segments = 19;
  const dressing = [];
  let keystone;
  for (let j = 0; j < segments; j += 1) {
    const a = ((j + 0.027) * pi) / segments;
    const end = (((j + 1) - 0.027) * pi) / segments;
    const middle = j === Math.floor(segments / 2);
    const block = new THREE.Shape();
    const inner = middle ? 0.93 : 0.985;
    const outer = middle ? 1.2 : 1.125;
    block.moveTo(inner * Math.cos(a), inner * Math.sin(a));
    block.absarc(0, 0, inner, a, end, false);
    block.absarc(0, 0, outer, end, a, true);
    block.closePath();
    if (middle) keystone = carve(block, 0.002);
    else dressing.push(carve(block));
  }
  const stones = mergeGeometries(dressing);
  dressing.forEach((g) => g.dispose());
  return { vault: carve(vault, 0, 12), mortar: carve(bed, 0, 19), stones, keystone };
}

function arch(b, templates, x, y, z, rx, ry, length, face, backing, key) {
  const { vault, stones, keystone, mortar } = templates;
  b.add(backing, vault, x, y, z - (length / 2), 0, 0, 0, rx, ry, length);
  b.add('dark', mortar, x, y, z + 0.04, 0, 0, 0, rx, ry, 0.15);
  b.add(face, stones, x, y, z, 0, 0, 0, rx, ry, 0.42);
  b.add(key, keystone, x, y, z + 0.06, 0, 0, 0, rx, ry, 0.55);
}

// Under the two land belts. The dark arched soffit continues the full
// distance; both portals are open, with daylight visible at the other end.
function tunnel(b, templates, start, end, closed) {
  // The external facing owns the first 1.34 metres of each open end.
  const a = closed ? start : start + 1.34;
  const center = (a + end - 1.34) / 2;
  const length = end - 1.34 - a;
  b.add('dark', templates.vault, 0, 3.65, center, 0, 0, 0, 6, 5.75, length);
  b.box('dark', 0, 11.5, center, 12.4, 0.86, length);
  sides.forEach((s) => {
    b.box('dark', 11 * s, 4.9, center, 10, 14, length);
    b.box('shadow', 5.96 * s, 0.28, center, 0.22, 1.15, length);
    b.box('limestone', 5.91 * s, 3.24, center, 0.31, 0.31, length);
  });
  for (let z = start + 7; z < end - 4; z += 14) {
    b.add('ashlar', templates.stones, 0, 3.55, z, 0, 0, 0, 5.84, 5.71, 0.62);
    b.add('limestone', templates.keystone, 0, 3.55, z, 0, 0, 0, 5.84, 5.71, 0.62);
    sides.forEach((s) => {
      b.box('ashlar', s * 5.87, 1.6, z, 0.44, 4.1, 0.62);
    });
  }
  if (closed) b.box('shadow', 0, 4.8, start, 12.3, 13, 0.63);
}

// 外港兩側船道採扁拱，拱腳抬至帆桁上方。內外兩道石券與拱腹共用淨空。
const centralVault = { x: 0, spring: 3.65, rise: 5.75, radius: 6 };
const sideVaults = sides.map((s) => ({
  x: s * 15.4, spring: 8.48, rise: 1.75, radius: 5.58,
}));

function portal(b, templates, shore, dir) {
  const canal = shore === 1350;
  const finish = bankMetal.get(shore);
  const width = canal ? 51.6 : 33.6;
  const depth = canal ? 21.2 : 2.5;
  b.group(0, 0, shore, dir === 1 ? 0 : pi, () => {
    const vaultFace = 1.16;
    const centerZ = vaultFace - (depth / 2);
    const bays = canal ? [centralVault, ...sideVaults] : [centralVault];
    bays.forEach(({ x, spring, rise, radius }) => {
      arch(b, templates, x, spring, vaultFace, radius, rise, depth,
        'limestone', 'ashlar', 'bronze');
      sides.forEach((s) => {
        b.box('limestone', x + s * (radius + .29), (spring - .53) / 2, 1.14, .77, spring + .65, .48);
        b.box('marble', x + s * (radius + .45), spring - .1, 1.22, 1.36, .41, .76);
        if (x) {
          const jamb = x + s * (radius + .2);
          b.box('dark', jamb, 1.1, centerZ, .53, 1.3, depth);
          b.box('bronze', jamb, 1.82, centerZ, .58, .17, depth);
          b.box('limestone', jamb, 8.29, centerZ, .69, .47, depth);
          for (const z of [-3, -9.5, -16]) {
            b.box('ashlar', jamb, 4.9, z, .73, 6.46, .76);
            b.box('bronze', jamb, 7.86, z, .82, .18, .78);
          }
        }
      });
      if (x) {
        for (const z of [-3, -9.5, -16]) {
          b.add('limestone', templates.stones, x, spring, z, 0, 0, 0, radius - .09, rise - .09, .69);
          b.add('ashlar', templates.keystone, x, spring, z, 0, 0, 0, radius - .09, rise - .09, .78);
        }
      }
    });
    const piers = canal ? [[6, 9.82], [20.98, width / 2]] : [[6, width / 2]];
    piers.forEach(([lo, hi]) => {
      const span = hi - lo;
      sides.forEach((s) => {
        const x = s * ((lo + hi) / 2);
        b.box('ashlar', x, 4.3, centerZ, span, 13.95, depth);
        b.box(finish, x, 5.1, 1.14, span - 1.45, 8.72, 0.18);
        b.box('dark', x, 0.16, 1.15, span, 1.4, 0.57);
        b.box('bronze', x, 0.97, 1.17, span, 0.24, 0.6);
        b.box('dark', x, 9.75, 1.18, span, 0.41, 0.5);
        b.box('limestone', x, 10.09, 1.34, span, 0.42, 0.67);
        b.box('teal', x, 5.5, 1.27, 1.35, 1.35, 0.2, 0, 0, pi / 4);
        b.cyl('gold', x, 5.5, 1.41, 0.5, 0.5, 0.14, 12, 0, pi / 2);
      });
    });
    b.box('dark', 0, 10.9, centerZ, width, 0.68, depth + 0.15);
    b.box('paving', 0, 11.594, centerZ, width + 0.42, 0.78, depth + 0.42);
    b.box('limestone', 0, 11.3, 1.38, width + 0.56, 0.39, 0.47);
    if (canal) {
      b.box('dark', 0, 12.26, -19.87, width, 0.52, 0.56);
      b.box('limestone', 0, 12.64, -19.87, width + 0.5, 0.26, 0.74);
      b.box('bronze', 0, 12.8, -19.87, width, 0.1, 0.7);
      // Seaward façade of the harbor gate.
      bays.forEach(({ x, spring, rise, radius }) => {
        b.add('dark', templates.mortar, x, spring, -20.05, 0, 0, 0, radius, rise, .44);
        b.add('limestone', templates.stones, x, spring, -20.09, 0, 0, 0, radius, rise, .69);
        b.add('bronze', templates.keystone, x, spring, -20.17, 0, 0, 0, radius, rise, .89);
      });
      sides.forEach((s) => {
        [7.91, 22.77].forEach((dist) => {
          const x = s * dist;
          b.box('dark', x, 1.19, -20.2, 3.61, 3.58, 1.81);
          b.box('limestone', x, 3.3, -20.22, 3.75, 0.71, 1.97);
          b.box('red', x, 7.11, -20.27, 2.24, 6.95, 0.72);
          b.box('bronze', x, 9.52, -20.71, 2.5, 0.54, 0.91);
          b.box('marble', x, 10.39, -20.61, 3.22, 1.13, 1.69);
          b.box('teal', x, 7.13, -20.7, 1.33, 1.33, 0.17, 0, 0, pi / 4);
          b.cyl('gold', x, 7.13, -20.83, 0.5, 0.5, 0.14, 12, 0, pi / 2);
        });
      });
    }
  });
}

// 外港迴船水域橫跨末兩孔。深木桁架將橋面荷載帶回兩端石墩，中央不落墩。
function turningSpan(b) {
  const pitch = 40 / 14;
  for (const x of [-7.94, -5.79, -3, 0, 3, 5.79, 7.94]) {
    b.box('wood', x, 8.85, 1330, .62, .62, 40);
    b.box('dockwood', x, 10.43, 1330, .58, .62, 40);
    for (let i = 0; i < 14; i += 1) {
      const z = 1310 + pitch * (i + .5);
      b.box('dockwood', x, 9.64, z, .49, .43, Math.hypot(pitch, 1.58), 0,
        (i % 2 ? -1 : 1) * Math.atan2(1.58, pitch));
    }
  }
  for (let i = 1; i < 14; i += 1) {
    const z = 1310 + pitch * i;
    b.box('wood', 0, 10.24, z, 16.57, .46, .42);
    b.box('wood', 0, 8.92, z, 16.57, .41, .42);
    for (const s of sides) {
      b.box('dockwood', s * 7.96, 9.66, z, .62, 1.24, .36);
      b.box('bronze', s * 8.31, 9.64, z, .14, 2.24, .26);
      for (const y of [8.85, 10.43]) {
        b.cyl('bronze', s * 8.4, y, z, .111, .111, .16, 8, 0, 0, pi / 2);
      }
    }
  }
}

function arcade(b, templates, from, to) {
  const count = (to - from) / 20;
  const half = roadWidth / 2;
  const mid = (from + to) / 2;
  const len = to - from;
  b.box('dark', 0, 10.91, mid, roadWidth - 0.7, 0.81, len);
  b.box('paving', 0, 11.61, mid, roadWidth, 0.78, len - 2.66);
  if (to === 1350) turningSpan(b);
  for (let i = 0; i < count; i += 1) {
    const z = from + 10 + 20 * i;
    if (z < 1310) b.add(templates.vaultStone, templates.soffit, 0, 0, z);
  }
  sides.forEach((s) => {
    const edge = half * s;
    const row = s * 6.96;
    b.box('limestone', edge, 11.42, mid, 0.36, 0.47, len);
    b.box('bronze', edge, 11.73, mid, 0.32, 0.16, len);
    b.box('dark', edge, 11.13, mid, 0.2, 0.1, len);
    b.box('ashlar', edge - (s * 0.29), 10.91, mid, 0.48, 0.39, len);
    for (let i = 0; i < count; i += 1) {
      const z = from + 10 + (20 * i);
      if (z > 1310) continue;
      b.group(edge - (s * 0.23), 0, z, (s * pi) / 2, () => {
        arch(b, templates, 0, 3.55, 0, 8.48, 5.49, 2.5,
          'limestone', 'ashlar', 'marble');
        b.box('dark', 0, 9.28, 0.36, 0.64, 0.64, 0.085, 0, 0, pi / 4);
        b.box('bronze', 0, 9.28, 0.427, 0.54, 0.54, 0.11, 0, 0, pi / 4);
        b.add('gold', stud, 0, 9.28, 0.487, 0, 0, 0, 0.144, 0.144, 0.083);
      });
    }
    for (let i = 0; i <= count; i += 1) {
      const z = from + (20 * i);
      if (z === 1330) continue;
      b.box('dark', row, -0.12, z, 3.75, 2, 4.64);
      b.box('ashlar', row, 2.09, z, 3.36, 3.32, 3.92);
      b.box('dark', row, 0.54, z, 3.7, 0.42, 4.28);
      b.box('limestone', row, 3.48, z, 3.89, 0.38, 4.37);
      b.box('bronze', row, 3.25, z, 3.64, 0.15, 4.1);
      b.box('ashlar', row, 7.23, z, 2.86, 7.29, 3.02);
      b.box('limestone', edge, 7.38, z, 0.52, 7.04, 1.74);
      b.box('dark', edge, 9.76, z, 0.71, 0.27, 1.83);
      b.box('marble', edge, 10.16, z, 0.91, 0.58, 2.09);
      b.box('dark', edge, 10.55, z, 1.16, 0.22, 2.4);
      b.box('limestone', edge, 10.84, z, 1.38, 0.38, 2.57);
      b.cyl('bronze', row + (s * 1.54), 1.4, z, 1.26, 1.65, 3.44, 4);
      b.add(templates.armour, templates.cutwater, row + (s * 1.54), 0, z, s < 0 ? pi : 0);
      b.cyl('dark', row + (s * 1.54), 0.21, z, 1.68, 1.86, 0.92, 4);
      b.cyl('limestone', row + (s * 1.54), 3.16, z, 1.35, 1.38, 0.27, 4);
      b.group(edge, 7.66, z, s * pi / 2, () => {
        b.cyl('bronze', 0, 0, 0.29, 0.72, 0.74, 0.12, 16, 0, pi / 2);
        b.cyl('teal', 0, 0, 0.353, 0.63, 0.65, 0.065, 16, 0, pi / 2);
        for (let petal = 0; petal < 8; petal += 1) {
          const angle = (petal * pi) / 4;
          b.add('gold', stud, -0.35 * Math.sin(angle), 0.35 * Math.cos(angle),
            0.39, 0, 0, angle, 0.104, 0.244, 0.069);
        }
        b.cyl('bronze', 0, 0, 0.446, 0.19, 0.21, 0.12, 12, 0, pi / 2);
        b.add('gold', stud, 0, 0, 0.51, 0, 0, 0, 0.146, 0.146, 0.092);
        sides.forEach((q) => {
          b.box('bronze', q * 0.69, -1.01, 0.257, 0.075, 5.39, 0.052);
          b.box('bronze', 0, q * 2.68 - 1.01, 0.273, 1.41, 0.075, 0.064);
        });
      });
    }
  });
}

// A tile is 18–20 mm wide. Bake the cut-tessera edges and aggregate wear
// into the surface rather than attaching thousands of colored polygons.
function mosaic(isFrieze) {
  const canvas = document.createElement('canvas');
  const dim = isFrieze ? 192 : 768;
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  const cream = '#dfc9a1';
  const basalt = '#344745';
  const rust = '#a95e3a';
  const sand = '#c7a36d';
  const turquoise = '#45787a';
  ctx.fillStyle = basalt;
  ctx.fillRect(0, 0, dim, dim);
  ctx.save();
  ctx.translate(dim / 2, dim / 2);
  ctx.scale(dim / 2, dim / 2);
  const disk = (x, y, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * pi);
    ctx.fill();
  };
  if (isFrieze) {
    ctx.fillStyle = sand;
    ctx.fillRect(-0.92, -1, 1.84, 2);
    ctx.fillStyle = basalt;
    ctx.fillRect(-0.79, -1, 1.58, 2);
    ctx.strokeStyle = cream;
    ctx.lineWidth = 0.19;
    ctx.beginPath();
    ctx.moveTo(-0.54, -1);
    ctx.lineTo(-0.54, 0.57);
    ctx.lineTo(0.19, 0.57);
    ctx.lineTo(0.19, -0.23);
    ctx.lineTo(-0.18, -0.23);
    ctx.moveTo(-0.17, 0.22);
    ctx.lineTo(-0.17, -0.6);
    ctx.lineTo(0.54, -0.6);
    ctx.lineTo(0.54, 1);
    ctx.stroke();
  } else {
    ['#433d36', sand, cream, basalt, rust, cream, turquoise].forEach((color, i) => {
      disk(0, 0, 1 - (i * 0.036), color);
    });
    for (let i = 0; i < 32; i += 1) {
      ctx.rotate(pi / 16);
      disk(0, -0.873, 0.023, cream);
      ctx.fillStyle = i % 2 ? basalt : cream;
      ctx.beginPath();
      ctx.moveTo(0, -0.075);
      ctx.quadraticCurveTo(0.105, -0.49, 0, i % 2 ? -0.645 : -0.781);
      ctx.quadraticCurveTo(-0.105, -0.49, 0, -0.075);
      ctx.fill();
    }
    disk(0, 0, 0.255, basalt);
    disk(0, 0, 0.224, cream);
    disk(0, 0, 0.194, rust);
    disk(0, 0, 0.113, sand);
    disk(0, 0, 0.081, basalt);
  }
  ctx.restore();
  let seed = 4913;
  const value = () => {
    seed = ((seed * 16807) % 2147483647);
    return seed / 2147483647;
  };
  const tile = isFrieze ? 6 : 4;
  for (let y = 0; y < dim; y += tile) {
    for (let x = 0; x < dim; x += tile) {
      const stain = value();
      ctx.fillStyle = stain > 0.47
        ? `rgba(34,20,2,${0.17 * value()})`
        : `rgba(247,224,187,${0.13 * value()})`;
      ctx.fillRect(x, y, tile, tile);
      ctx.fillStyle = 'rgba(41,34,25,0.36)';
      ctx.fillRect(x, y, tile, 0.58);
      ctx.fillRect(x, y, 0.58, tile);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  if (isFrieze) map.repeat.y = 32;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.018,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

function deckFurniture(b, templates, from, to) {
  const middle = (to + from) / 2;
  const length = to - from;
  const bays = length / 20;
  const { rosette, frieze, circle, ribbon } = templates;
  const metal = from === 250 ? 'copper' : 'bronze';
  // A water conduit along the western side, with two raised lips.
  // Recess the basalt bed into both parapet lips. Flush faces flicker across
  // the full span when viewed at water level.
  b.box('dark', -6.74, 12.15, middle, 1.23, 0.32, length);
  b.box('teal', -6.74, 12.33, middle, 1.28, 0.16, length);
  b.box('pool', -6.74, 12.43, middle, 0.95, 0.075, length);
  if (from === 250) {
    royalEdges(b, from, to);
  } else {
    [-7.33, -6.15].forEach((x) => {
      b.box('limestone', x, 12.32, middle, 0.24, 0.66, length);
      b.box('marble', x, 12.66, middle, 0.29, 0.085, length);
    });
  }
  [from, to].forEach((z) => {
    b.box('dark', -6.74, 12.4, z, 1.73, 0.87, 0.46);
    b.box('bronze', -6.74, 12.89, z, 1.95, 0.17, 0.62);
    b.box('marble', -6.74, 13.08, z, 2, 0.24, 0.72);
    [-1, 0, 1].forEach((i) => b.box('shadow', -6.74 + (i * 0.23), 12.57, z, 0.16, 0.35, 0.49));
  });
  sides.forEach((s) => {
    const x = 7.98 * s;
    b.box('dark', x, 12.09, middle, 0.7, 0.21, length);
    b.box('limestone', x, 12.21, middle, 0.57, 0.14, length);
    b.box('wood', x, 12.42, middle, 0.19, 0.11, length);
    b.box('wood', x, 12.96, middle, 0.23, 0.15, length);
    b.box(metal, x, 13.055, middle, 0.27, 0.058, length);
    b.box('dark', 5.87 * s, 12.015, middle, 0.08, 0.036, length);
    for (let i = 0; i < bays; i += 1) {
      const z = from + 10 + (20 * i);
      b.add(frieze, ribbon, s * 5.42, 12.016, z, 0, -pi / 2);
      for (let j = 0; j < 5; j += 1) {
        const poleZ = z - 10 + (j * 4);
        if (from === 250) {
          railCap(b, x, poleZ);
        } else {
          b.box('limestone', x, 12.64, poleZ, 0.56, 1.03, 0.56);
          b.box('marble', x, 13.15, poleZ, 0.68, 0.18, 0.68);
          b.box('dark', x, 13.01, poleZ, 0.61, 0.11, 0.61);
          b.box(metal, x, 12.57, poleZ, 0.59, 0.075, 0.59);
        }
        for (let k = 0; k < 2; k += 1) {
          const center = poleZ + 1 + (k * 2);
          sides.forEach((incline) => {
            b.box('teal', x, 12.685, center, 0.096, 0.082, 2.05, 0, incline * 0.261);
          });
          b.cyl(metal, x, 12.7, center, 0.113, 0.113, 0.151, 10, 0, 0, pi / 2);
          if (from === 250) {
            b.add('bronze', stud, x - s * 0.081, 12.7, center, 0, 0, 0, 0.033, 0.078, 0.078);
          }
        }
        b.box('bronze', x, 12.68, poleZ + 2, 0.18, 0.6, 0.14);
        if (j === 0 && i !== 0) {
          b.cyl('dark', x, 13.36, poleZ, 0.22, 0.32, 0.27, 8);
          b.cyl(metal, x, 13.62, poleZ, 0.44, 0.15, 0.29, 12);
          b.cyl('gold', x, 13.78, poleZ, 0.46, 0.46, 0.07, 12);
          b.cyl('shadow', x, 13.82, poleZ, 0.41, 0.4, 0.023, 12);
        }
      }
    }
  });
  for (let i = 0; i < bays; i += 1) {
    const z = from + 10 + (20 * i);
    b.add(rosette, circle, 0, 12.015, z, 0, -pi / 2);
    sides.forEach((s) => {
      b.box('dark', 0, 12.005, z + (s * 8.12), 10.16, 0.015, 0.12);
      b.box(metal, 0, 12.007, z + (s * 7.89), 10.16, 0.015, 0.09);
      b.box('dark', 0, 12.012, z + (s * 8.12), 0.76, 0.018, 0.76, pi / 4);
      b.box('marble', 0, 12.024, z + (s * 8.12), 0.5, 0.015, 0.5, pi / 4);
      b.box(metal, 0, 12.039, z + (s * 8.12), 0.31, 0.016, 0.31, pi / 4);
    });
  }
}

// Relief cut into the watchtowers' harbor-facing bronze panels.
function emblem(b, y, z, finish) {
  b.cyl('dark', 0, y, z, 1.98, 1.98, 0.12, 36, 0, pi / 2);
  b.cyl(finish, 0, y, z + 0.08, 1.89, 1.91, 0.09, 36, 0, pi / 2);
  b.cyl('teal', 0, y, z + 0.14, 1.64, 1.65, 0.08, 36, 0, pi / 2);
  for (let i = 0; i < 12; i += 1) {
    const a = (i * pi) / 6;
    b.add('gold', stud, 1.76 * Math.sin(a), y + (1.76 * Math.cos(a)), z + 0.136,
      0, 0, 0, 0.074, 0.074, 0.056);
  }
  const face = z + 0.22;
  b.box('gold', 0, y - 0.225, face, 0.13, 2.33, 0.14);
  b.cyl('gold', 0, y - 1.225, face, 0.117, 0.166, 0.31, 8);
  [-1, 0, 1].forEach((s) => {
    b.cyl('gold', s * 0.78, y + (s ? 0.72 : 1.13), face, 0.004, 0.234, 0.57, 4, pi / 4);
    if (!s) return;
    b.box('gold', s * 0.78, y + 0.23, face, 0.13, 0.57, 0.14);
    b.box('gold', s * 0.36, y - 0.20, face, 0.14, 0.95, 0.14, 0, 0, -s * 1.07);
  });
}

function door(b) {
  b.box('shadow', 0, 2.46, 5.65, 3.51, 4.98, 0.66);
  b.box('limestone', 0, 0.14, 6.25, 4.56, 0.27, 0.91);
  b.box('marble', 0, 0.32, 6.06, 3.88, 0.14, 0.6);
  sides.forEach((s) => {
    b.box('wood', 0.765 * s, 2.53, 6.017, 1.48, 4.29, 0.13);
    b.box('limestone', 1.95 * s, 2.55, 5.853, 0.51, 5, 1.18);
    b.box('dark', 1.98 * s, 0.52, 6.16, 0.78, 0.67, 0.88);
    b.box('bronze', 1.97 * s, 4.75, 6.18, 0.66, 0.27, 0.83);
    b.box('bronze', s * 0.126, 2.53, 6.11, 0.15, 4.29, 0.09);
    b.box('bronze', s * 1.41, 2.53, 6.11, 0.15, 4.29, 0.09);
    [0.67, 1.61, 2.64, 3.72, 4.51].forEach((y) => {
      b.box('bronze', 0.765 * s, y, 6.14, 1.48, 0.133, 0.087);
      [0.18, 1.36].forEach((d) => b.add('gold', stud, s * d, y, 6.187, 0, 0, 0, 0.053, 0.053, 0.048));
    });
    b.cyl('bronze', s * 0.47, 2.19, 6.13, 0.26, 0.27, 0.16, 12, 0, pi / 2);
    b.add('gold', stud, s * 0.47, 2.19, 6.25, 0, 0, 0, 0.14, 0.14, 0.14);
    b.add('bronze', pull, s * 0.47, 1.98, 6.302, 0, -0.07);
  });
  b.box('dark', 0, 5.11, 5.88, 4.95, 0.53, 1.31);
  b.box('gold', 0, 5.28, 6.48, 4.87, 0.078, 0.18);
  b.box('limestone', 0, 5.53, 6.16, 5.23, 0.31, 1.03);
}

function watchtower(b, shore, side, dir) {
  const metal = shore === 1350 ? 'bronze' : bankMetal.get(shore);
  const summit = new Map([[250, 20], [350, 15], [550, 13], [750, 16], [1050, 14], [1350, 19]]);
  const high = summit.get(shore);
  const atRoyalGate = shore === 250;
  const stone = atRoyalGate ? 'marble' : 'limestone';
  const shaft = shore === 1350 ? 'red' : 'ashlar';
  const panel = (shore === 350 || shore === 550) ? 'indigo' : 'paint';
  const crown = high + 4.65;

  // Squared plinth, inset shaft and a sheltered observation deck.
  const courses = [
    ['dark', 0, 0.49, 13.41],
    ['ashlar', 0.47, 1.58, 12.96],
    ['dark', 1.57, 1.82, 12.75],
    [metal, 1.81, 1.96, 12.83],
    [stone, 1.95, 2.27, 12.58],
    [shaft, 2.26, high - 1.48, 11.82],
    ['dark', high - 1.5, high - 1.26, 12.37],
    [stone, high - 1.27, high - 0.91, 12.84],
    [metal, high - 0.92, high - 0.74, 13.11],
    ['dark', high - 0.75, high - 0.4, 13.04],
    [stone, high - 0.41, high, 13.85],
    [panel, high, high + 0.47, 12.65],
    ['wood', crown - 0.21, crown + 0.03, 13.05],
    [metal, crown, crown + 0.44, 13.44],
    [panel, crown + 0.43, crown + 1.19, 13.62],
    ['gold', crown + 1.17, crown + 1.32, 13.92],
    [stone, crown + 1.31, crown + 1.72, 14.46],
    ['paving', crown + 1.7, crown + 1.78, 14.02],
  ];
  courses.forEach(([mat, bottom, top, size]) => {
    b.box(mat, 0, (bottom + top) / 2, 0, size, top - bottom, size);
  });
  b.box('dark', 0, high + 2.4, 0, 6.9, 4.36, 6.9);
  // Fix a sheltered, recessed gate leaf above the lower stone courses.
  sides.forEach((s) => {
    sides.forEach((q) => {
      b.box('red', 5.45 * s, (high + 0.59) / 2, 5.45 * q, 1.24, high - 3.25, 1.24);
      b.box(stone, 5.44 * s, high + 2.43, 5.44 * q, 1.32, 4.12, 1.32);
      b.box('dark', 5.44 * s, high + 0.58, 5.44 * q, 1.54, 0.38, 1.54);
      b.box(metal, 5.44 * s, high + 4.01, 5.44 * q, 1.51, 0.32, 1.51);
      b.box(stone, 5.44 * s, high + 4.31, 5.44 * q, 1.67, 0.31, 1.67);
      b.box('dark', 6.1 * s, crown + 2.1, 6.1 * q, 1.01, 0.74, 1.01);
      b.box(stone, 6.1 * s, crown + 2.52, 6.1 * q, 0.83, 0.36, 0.83);
      b.box(metal, 6.1 * s, crown + 2.73, 6.1 * q, 0.94, 0.14, 0.94);
      if (atRoyalGate) {
        b.cyl('gold', 6.1 * s, crown + 3.19, 6.1 * q, 0, 0.54, 0.96, 4, pi / 4);
      }
    });
  });

  [0, 1, 2, 3].forEach((i) => {
    const waterSide = dir === 1 ? i === 0 : i === 2;
    const streetSide = side === 1 ? i === 3 : i === 1;
    b.group(0, 0, 0, (i * pi) / 2, () => {
      if (atRoyalGate && (waterSide || streetSide)) royalCourses(b, 49 + side + i * 17, streetSide);
      sides.forEach((s) => {
        b.box(stone, 4.6 * s, (high + 0.74) / 2, 5.97, 0.52, high - 3.78, 0.43);
        b.box('bronze', 4.58 * s, high - 2.11, 6.05, 0.62, 0.28, 0.69);
        b.box('dark', 4.58 * s, 2.46, 6.05, 0.66, 0.39, 0.66);
        b.box('dark', s * 2.98, high - 4.19, 5.94, 0.44, 2.54, 0.17);
        b.box(stone, s * 2.98, high - 5.48, 6.01, 0.99, 0.24, 0.41);
        b.box('dark', s * 2.98, high - 2.84, 6.03, 0.89, 0.22, 0.32);
      });
      if (streetSide) {
        b.group(0, 0, 0.635, 0, () => {
          if (atRoyalGate) royalDoor(b, side);
          else door(b);
        });
      }
      if (waterSide || streetSide) {
        b.box('dark', 0, high - 4.77, 5.93, 4.45, 5.52, 0.14);
        b.box(panel, 0, high - 4.77, 6.02, 4.15, 5.25, 0.13);
        b.box(metal, 0, high - 7.31, 6.12, 4.25, 0.18, 0.26);
        b.box(metal, 0, high - 2.17, 6.12, 4.32, 0.19, 0.26);
        sides.forEach((s) => {
          b.box(metal, s * 2.043, high - 4.77, 6.095, 0.105, 5.11, 0.11);
          sides.forEach((q) => {
            const y = high - 4.77 + (q * 2.11);
            b.box(metal, s * 1.66, y, 6.09, 0.396, 0.396, 0.11, 0, 0, pi / 4);
            b.add('gold', stud, s * 1.66, y, 6.17, 0, 0, 0, 0.123, 0.123, 0.086);
          });
        });
        emblem(b, high - 4.67, 6.11, metal);
        if (waterSide) {
          b.box('dark', 0, high - 7.62, 6.15, 5.04, 0.34, 0.65);
          b.box('marble', 0, high - 7.4, 6.25, 5.39, 0.16, 0.93);
          if (high >= 15) {
            [-1, 0, 1].forEach((iWindow) => {
              const x = iWindow * 2.12;
              b.box('dark', x, 5.11, 5.94, 0.71, 2.73, 0.13);
              b.box('shadow', x, 5.11, 6.03, 0.42, 2.68, 0.11);
              b.box('limestone', x, 3.69, 6.03, 1.14, 0.22, 0.48);
              b.box('dark', x, 6.57, 5.99, 1.14, 0.25, 0.45);
              b.box(metal, x, 6.72, 6.13, 1.31, 0.106, 0.48);
              sides.forEach((s) => b.box('bronze', x + s * 0.29, 5.11, 6.036,
                0.082, 2.64, 0.093));
            });
            if (high > 17) {
              const belt = (high - 0.86) / 2;
              b.box('dark', 0, belt, 5.965, 8.79, 0.34, 0.22);
              b.box(metal, 0, belt, 6.11, 8.72, 0.16, 0.12);
              [-2, -1, 0, 1, 2].forEach((j) => {
                b.box(metal, j * 1.82, belt, 6.1, 0.53, 0.53, 0.196, 0, 0, pi / 4);
                b.add('gold', stud, j * 1.82, belt, 6.22, 0, 0, 0, 0.146, 0.146, 0.097);
              });
            }
          }
        }
      } else {
        b.box('red', 0, high - 4.27, 5.93, 2.31, 4.27, 0.24);
        b.box('shadow', 0, high - 4.27, 6.1, 1.41, 3.45, 0.19);
        b.box('bronze', 0, high - 4.27, 6.23, 0.18, 3.46, 0.16);
        b.box(stone, 0, high - 6.31, 6.18, 2.69, 0.33, 0.66);
      }
      // Deep eaves and exposed red-painted timber posts around the lookout.
      [-2.72, 0, 2.72].forEach((x) => {
        b.box('dark', x, high + 0.63, 5.59, 1.15, 0.34, 1.15);
        b.cyl('paint', x, high + 2.25, 5.59, 0.48, 0.41, 3.08);
        b.cyl(metal, x, high + 3.83, 5.59, 0.67, 0.67, 0.36);
        b.box(stone, x, high + 4.23, 5.59, 1.52, 0.47, 1.52);
      });
      b.box(stone, 0, high + 0.97, 6.01, 10.24, 0.25, 0.47);
      b.box(metal, 0, high + 1.17, 6.08, 10.28, 0.16, 0.37);
      b.box(stone, 0, crown + 2.01, 6.08, 11.4, 0.54, 0.53);
      for (let j = -5; j <= 5; j += 1) {
        b.box(stone, 1.22 * j, crown + 0.8, 6.82, 0.4, 0.78, 0.33);
        b.box('gold', 1.22 * j, crown + 0.8, 7.01, 0.12, 0.66, 0.08);
      }
    });
  });
}

function lookout(b, shore, dir) {
  const z = shore - (dir * (shore === 1350 ? 8.3 : 7.85));
  sides.forEach((s) => {
    b.group(s * 13.93, deck, z, 0, () => watchtower(b, shore, s, dir));
    if (shore === 250) tripod(b, s);
    const run = shore === 1350 ? 5 : 13;
    const middle = 20 + (run / 2);
    b.box('ashlar', s * middle, 13.38, z, run, 2.76, 3.15);
    b.box('dark', s * middle, 14.76, z, run, 0.28, 3.31);
    b.box('limestone', s * middle, 15.09, z, run, 0.43, 3.72);
    b.box('red', s * middle, 15.64, z + dir, run, 0.68, 0.62);
    b.box('limestone', s * middle, 16.04, z + dir, run, 0.16, 0.79);
    b.box('red', (19.7 + run) * s, 14, z, 1.7, 4, 3.41);
    b.box('marble', (19.7 + run) * s, 16.19, z, 1.87, 0.46, 3.91);
    b.box('bronze', (19.7 + run) * s, 16.53, z, 1.95, 0.24, 4.01);
    // Cut stone lip masks the angular join between gate and circular quay.
    b.box('paving', 15.1 * s, 11.73, shore - (dir * 2.54), 13.83, 0.58, 5.59);
    b.box('dark', 15.1 * s, 11.21, shore - (dir * 2.54), 13.76, 0.47, 5.53);
    b.box('limestone', 15.1 * s, 12.39, shore, 13.62, 0.78, 0.55);
    b.box('bronze', 15.1 * s, 12.86, shore, 13.66, 0.17, 0.62);
  });
}

// Each shed has two open, rock-vaulted slips. Broken dark masonry piers,
// mooring timber and small stevedore landings sit on the seaward side.
function shipshed(b, templates, angle, length) {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const face = 1049.5 + length;
  b.group(sin * face, 0, cos * face, angle, () => {
    const end = -length / 2;
    sides.forEach((s) => {
      const x = 7.95 * s;
      slip(b, templates, x, length);
      arch(b, templates, x, 4.59, -0.64, 6.35, 4.84, length, 'rock', 'dark', 'limestone');
      b.box('shadow', x, 4.12, 1.94 - length, 13.92, 10.8, 0.5);
      b.box('dockwood', x, 0.77, 3.1 - length, 9.43, 0.41, 5, 0, 0.12);
      sides.forEach((q) => {
        const jamb = x + (5.99 * q);
        shedTimbers(b, length, jamb);
        b.box('dockwood', jamb, 1.09, 2.86, 0.41, 2.81, 0.41);
        b.box('dockwood', jamb, 1.09, 0.42, 0.41, 2.81, 0.41);
        b.box('bronze', jamb, 2.1, 2.86, 0.49, 0.18, 0.49);
      });
      b.box('red', x, 10.63, -0.15, 12.68, 0.38, 0.44);
    });
    [-15.91, 0, 15.91].forEach((x) => {
      b.box('rock', x, 4.8, end, 3.27, 12.53, length + 1.12);
      b.box('dark', x, 0.51, end + 1, 3.91, 2.29, length + 2.52);
      stoneLanding(b, x, length);
      b.box('quay', x, 4.32, end, 3.56, 5.64, length + 1.4);
      b.box('bronze', x, 7.31, 0, 3.48, 0.81, 1.97);
      b.box('ashlar', x, 9.02, -0.12, 3.02, 2.68, 1.87);
      b.box('limestone', x, 10.33, 0.15, 3.41, 0.47, 1.93);
      b.box('bronze', x, 9.15, 0.88, 0.94, 0.94, 0.14, 0, 0, pi / 4);
      [0.33, 0.66].forEach((fraction) => {
        const z = -length * fraction;
        b.box('wood', x, 2.35, z, 3.94, 4.86, 0.51);
        b.box('dark', x, 4.62, z, 4.18, 0.34, 0.71);
      });
    });
    b.box('dark', 0, 10.99, end, 35.6, 0.54, length + 2.33);
    b.box('paving', 0, 11.58, end, 36.12, 0.78, length + 2.52);
    b.box('bronze', 0, 12.23, 0.74, 35.87, 0.63, 0.74);
    b.box('limestone', 0, 12.61, 0.74, 35.99, 0.18, 0.98);
    if (length === 26) b.group(0, 0, 1.43, 0, () => pontoon(b, Math.round(Math.abs(angle) * 1e3)));
    sides.forEach((s) => {
      b.box('dark', s * 17.5, 12.25, end, 0.57, 0.69, length + 0.21);
      b.box('limestone', s * 17.5, 12.66, end, 0.79, 0.22, length + 0.44);
      for (let k = 0; k < 4; k += 1) {
        const x = s * (2.1 + (k * 5));
        b.box('limestone', x, 12.77, 0.71, 1.02, 1.63, 1.02);
        b.box('bronze', x, 13.61, 0.71, 1.18, 0.22, 1.18);
      }
    });
  });
}

export function buildBridges(b) {
  const templates = {
    ...masonry(),
    soffit: soffit(),
    cutwater: cutwater(),
    vaultStone: facingMaterial(b.mats.quay),
    armour: facingMaterial(b.mats.bronze),
    rosette: mosaic(false),
    frieze: mosaic(true),
    circle: new THREE.CircleGeometry(1.8, 72),
    ribbon: new THREE.PlaneGeometry(0.625, 20),
  };
  [[250, 350], [550, 750], [1050, 1350]].forEach(([from, to]) => {
    arcade(b, templates, from, to);
    deckFurniture(b, templates, from, to);
    portal(b, templates, from, 1);
    portal(b, templates, to, -1);
    lookout(b, from, 1);
    lookout(b, to, -1);
  });
  tunnel(b, templates, 231, 250, true);
  tunnel(b, templates, 350, 550);
  tunnel(b, templates, 750, 1050);
  shipSheds.forEach(({ angle, length }) => shipshed(b, templates, angle, length));
}
