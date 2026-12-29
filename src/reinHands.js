import * as THREE from 'three';
import { sides, tau } from './peopleMesh.js';

const { smoothstep, clamp, lerp } = THREE.MathUtils;
const { cos, sin } = Math;
const leather = new THREE.Color(0x734228);
const edge = new THREE.Color(0x472414);
const bronze = new THREE.Color(0xba8545);
const thread = new THREE.Color(0xbe9762);
leather.surface = 14;
edge.surface = 14;
bronze.surface = 9;

// 綁定姿勢中，前臂沿 -Y，拇指朝 +Z。握韁時掌骨向內轉，四指圍住
// 同一條繩軸。曲率隨指長改變，保留原始指甲和指關節的輪廓。
function curl(g, first, s) {
  for (let i = first; i < g.positions.length; i += 3) {
    const y = g.positions[i + 1];
    if (y > .849) continue;
    const x = g.positions[i] * s;
    const z = g.positions[i + 2];
    const thumb = smoothstep(z, .042, .06) * (1 - smoothstep(y, .774, .823))
      * smoothstep(y, .729, .751);
    const turn = .728 * thumb;
    const thumbY = .799 + (y - .799) * cos(turn) - (z - .048) * sin(turn);
    const thumbZ = .048 + (y - .799) * sin(turn) + (z - .048) * cos(turn);
    const finger = 1 - smoothstep(y, .756, .791);
    const small = 1 - smoothstep(z, -.041, -.029);
    const ring = 1 - smoothstep(z, -.01, .001) - small;
    const index = smoothstep(z, .017, .03);
    const t = clamp((.776 - y) / .099, 0, 1);
    const a = .079 + 4.18 * t + (.432 * index + .39 * ring) * t * t
      + 1.562 * small * smoothstep(t, .16, .63);
    const knuckle = .18 - .058 * smoothstep(.773 - y, 0, .094)
      - (.008 * index + .009 * small) * smoothstep(t, .11, .51);
    const radius = Math.max(.0098, .0238 + .838 * (x - knuckle));
    const bent = finger * (1 - thumb);
    const u = lerp(x, .16 + radius * cos(a), bent);
    const v = lerp(thumbY, .779 - radius * sin(a), bent);
    const gather = .003 + .012 * small + .012 * ring - .017 * index;
    const w = thumbZ + gather * smoothstep(t, .195, .619) + .011 * small * smoothstep(t, .09, .347);
    const hand = orient(u + thumb * .016, v + .005 * thumb, w, s);
    g.positions[i] = hand[0];
    g.positions[i + 1] = hand[1];
    g.positions[i + 2] = hand[2];
    const fold = .5 + .5 * cos(259 * w - 2.11);
    const shade = (.58 + .42 * smoothstep(radius, .01, .027))
      * (.89 + .11 * sin(191 * v)) * (1 - .17 * fold * fold);
    for (let k = 0; k < 3; k += 1) g.colors[i + k] *= lerp(1, shade, bent);
  }
}

function orient(x, y, z, s) {
  const a = .331 * (1 - smoothstep(y, .8, .846));
  return [s * x, .84 + cos(a) * (y - .84) - sin(a) * z, sin(a) * (y - .84) + cos(a) * z];
}

// 皮護腕兩側有壓邊、麻線縫合與青銅扣。沿手臂漸寬，避免做成一根直筒。
function bracer(g, side, bone, seed) {
  const rows = [[.843, .97, .51], [.846, 1.043, .84], [.85, 1.043, 1.07], [.852, 1, .72],
    [.863, 1.015, .93], [.877, 1.046, .83], [.895, 1, .97], [.909, 1.019, .86],
    [.919, 1, .81], [.92, 1.037, 1], [.925, 1.032, .92], [.927, .981, .59]];
  const n = 24;
  const path = (y, a, offset = 1) => {
    const k = smoothstep(y, .848, .935);
    const x = .194 + .004 * k + (.0275 + .0065 * k) * sin(a) * offset;
    return [side * x, y + .0013 * sin(a + seed), .001 + (.032 + .006 * k) * cos(a) * offset];
  };
  rows.forEach(([y, radius, shade], i) => {
    const base = g.positions.length / 3;
    for (let j = 0; j < n; j += 1) {
      const a = side * j * tau / n;
      const color = i < 4 || i > 8 ? edge : leather;
      g.vertex(...path(y, a, radius), color, bone, shade * (.89 + .1 * sin(5 * a + seed)));
    }
    if (i) g.band(base - n, n);
  });
  for (const y of [.856, .915]) {
    for (let j = 0; j < n; j += 1) {
      const line = [j, j + .35, j + .68].map((k) => [
        ...path(y, k * tau / n, k === j + .35 ? 1.049 : 1.02), .00063,
      ]);
      g.cord(line, thread, bone, 3);
    }
  }
  const strap = [1.23, 1.52];
  for (const u of strap) {
    g.cord(rows.map(([y, r]) => [...path(y, u, r), .0017]), edge, bone, 4);
  }
  for (let j = 0; j < 3; j += 1) {
    const p = path(.865 + .02 * j, 1.375, 1.034);
    g.oval(p, [.0027, .0031, .0031], bronze, bone, 8, 4);
  }
}

export const gripOrigin = (s) => new THREE.Vector3(...orient(.16, .779, .053, s));

export function reins(g, first, side, bone, seed) {
  curl(g, first, side);
  bracer(g, side, bone, seed);
  const loop = [[.161, .79, -.151, .0004], [.162, .791, -.149, .0045],
    [.165, .795, -.144, .0064], [.171, .801, -.133, .0063], [.174, .804, -.12, .0063],
    [.174, .804, -.108, .0067], [.172, .802, -.096, .007], [.168, .798, -.086, .0075],
    [.162, .791, -.076, .0075], [.156, .784, -.066, .0078], [.16, .779, -.054, .0085],
    [.16, .779, -.009, .0112], [.16, .779, .031, .0112], [.16, .779, .053, .009]];
  g.cord(loop.map(([x, y, z, r]) => [...orient(x, y, z, side), r]), edge, bone, 8);
  g.oval(gripOrigin(side).toArray(), [.0094, .0096, .0096], edge, bone, 9, 6);
  g.cord(loop.slice(2, 5).map(([x, y, z]) => [...orient(x, y, z, side), .0071]), leather, bone, 8);
  g.oval(orient(.178, .801, -.133, side), [.0022, .0022, .0022], bronze, bone, 6, 4);
  for (const offset of sides) {
    const bound = [.006, .005, -.005, -.006].map((k, i) => [
      ...orient(.16, .779, offset * .041 + k, side), i === 1 || i === 2 ? .0095 : .0081,
    ]);
    g.cord(bound, leather, bone, 9);
  }
}
