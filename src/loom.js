import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tau = 2 * Math.PI;
const { sin, cos, exp, abs } = Math;

// 木軸沿 X 軸。兩端留下細密的布層，外側的鬆邊在束繩下收緊。
function radius(a, x) {
  const cord = exp(-(((abs(x) - .434) / .019) ** 2));
  const crease = exp(-(((abs(x) - .434) / .048) ** 2));
  const sag = .0017 * sin(11 * x + 4 * a) + .00125 * sin(35 * x + 3 * a);
  return .0987 + sag - .006 * cord + .0016 * crease * cos(26 * a + 53 * x);
}

export function clothBolt() {
  const fabric = new THREE.CylinderGeometry(1, 1, 1.15, 48, 48, true);
  const { position, uv } = fabric.attributes;
  for (let j = 0; j < position.count; j += 1) {
    const x = -position.getY(j);
    const a = (uv.getX(j) + .5) * tau;
    const r = radius(a, x);
    const ripple = (x / .575) ** 7 * (.0022 * sin(7 * a) + .0014 * cos(13 * a));
    position.setXYZ(j, x + ripple, r * sin(a), r * cos(a));
    uv.setX(j, uv.getX(j) - .28125);
  }
  fabric.computeVertexNormals();
  const parts = [fabric];
  // 端面是一條從內向外捲起的螺旋。光線在相鄰布層的溝槽形成深淺變化。
  for (const sign of [-1, 1]) {
    const turn = new THREE.PlaneGeometry(1, 1, 8 * 32, 4);
    const pos = turn.attributes.position;
    const coord = turn.attributes.uv;
    for (let i = 0; i < pos.count; i += 1) {
      const u = coord.getX(i);
      const v = coord.getY(i);
      const a = sign * u * tau * 8;
      const t = Math.min(1, Math.max(0, (8 * u + v - 1) / 7));
      const r = .034 + t * (radius(a, .575 * sign) - .034);
      const fold = .00235 * sin(Math.PI * v) + .0014 * cos(3 * a + 13 * t)
        + .001 * sin(9 * a) - .002 * (1 - t);
      pos.setXYZ(i, sign * (.575 + fold), r * sin(a), r * cos(a));
      coord.setXY(i, .5 + .8 * r * sin(a), .5 + .8 * r * cos(a));
    }
    turn.computeVertexNormals();
    parts.push(turn);
  }
  return mergeGeometries(parts);
}

// 束繩繞兩匝，交叉結和兩根短繩尾緊靠布面。全部束繩共用一批，遠處隱藏。
export function boltCord(curved) {
  const loop = [];
  const parts = [];
  for (let k = 0; k <= 104; k += 1) {
    const a = k * tau / 52;
    const x = .0047 * (k / 52 - 1);
    const r = radius(a, .434 + x) + .003;
    loop.push([x, sin(a) * r, cos(a) * r]);
  }
  parts.push(curved(loop, .0035, 106, 5));
  parts.push(curved([loop[0], [.004, .009, .097], [.008, -.002, .103],
    [0, -.006, .105], [-.008, .001, .102], [-.005, .007, .098], loop.at(-1)],
  .004, 18, 6));
  for (const s of [-1, 1]) {
    parts.push(curved([[.004 * s, 0, .101], [.011 * s, -.006, .105],
      [.015 * s, -.021, .103], [.02 * s, -.036, .101], [.019 * s, -.054 + .013 * s, .091]],
    .003, 9, 5));
  }
  const cord = mergeGeometries(parts);
  cord.userData.detailDistance = 24;
  return cord;
}

// 保留原本抽籤次數，避免某一攤換布後連帶改動其他街道。
export function nextDye(palette, choice, recent) {
  const index = palette.indexOf(choice);
  for (let step = 0; step < palette.length; step += 1) {
    const dye = palette[(index + step) % palette.length];
    if (!recent.includes(dye)) {
      recent.push(dye);
      if (recent.length > 3) recent.shift();
      return dye;
    }
  }
  return choice;
}

// 對摺布靠攤外的一端留下一小排打結的經線。每束從織邊後方起，越過折線再垂下。
export function knottedHem(curve, random) {
  const parts = [];
  for (let i = -18; i <= 18; i += 1) {
    const x = i * .018;
    const y = .009 + .002 * cos(i * 1.23);
    const length = .052 + .029 * random() + .009 * sin(i * .72);
    const lean = .012 * (random() - .5) + .005 * sin(i);
    const knot = [x + lean * .18, -.005, .306];
    for (const side of [-1, 1]) {
      parts.push(curve([[x + .004 * side, y, .278], [x + .0045 * side, y, .295],
        [x + .002 * side, .001, .302], knot, [x - .003 * side, -.01, .308],
        [x + lean - .0032 * side, -.025, .316],
        [x + lean * 1.2 - .0025 * side, -length / 1.5, .322],
        [x + lean * 1.9 - .003 * side, -length, .333 + .003 * random()]],
      .00165, 10, 4));
    }
  }
  const fringe = mergeGeometries(parts);
  fringe.userData.detailDistance = 13;
  return fringe;
}
