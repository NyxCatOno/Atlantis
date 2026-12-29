import * as THREE from 'three';
import { finish } from './marineFinish.js';

const { sin, cos, PI } = Math;
const oak = 0x714529;
const pitch = 0x482718;
const flax = 0xb39163;
const bronze = 0x9b6c39;
const sides = [-1, 1];

// 頸繩從陶罐口沿兩側繞過軟木塞，封泥壓住交叉處。各陶罐的印面角度略異。
export function cargoSeal(x, z, { rope, skin, add }) {
  const angle = .35 * sin(7.71 * x - 4.5 * z);
  for (const s of sides) {
    const a = angle + s * .46;
    const points = [[.068, 1.441], [.098, 1.463], [.101, 1.484],
      [.061, 1.514], [.02, 1.522]];
    const nodes = [...points, ...points.slice().reverse().map(([r, y]) => [-r, y])];
    rope(nodes.map(([r, y]) => [x + r * sin(a), y + s * .0014, z + r * cos(a)]),
      .0047, 0x9f8054, 20, 5, finish.rope);
  }
  const profile = [[.001, 1.528], [.017, 1.528], [.023, 1.529], [.025, 1.533],
    [.031, 1.534], [.033, 1.53], [.033, 1.521], [.03, 1.513]];
  const press = skin(28, profile.length - 1, (u, v) => {
    const a = u * 2 * PI + angle * 4;
    const [size, height] = profile[Math.round(v * (profile.length - 1))];
    const r = size * (1 + .064 * sin(3 * a + z) + .043 * sin(7 * a - x));
    return [x + r * sin(a), height + .0011 * v * cos(4 * a), z + r * cos(a)];
  });
  add(press, 0x984125, .93 + .22 * cos(x + z), finish.seal);
}

// 貨船船首的雙柱從第十二塊踏板起立。錨纜以八字繞過雙柱，
// 餘索再沿靠船側垂下。結與柱腳保留少許嵌入深度。
export function bowBitts({ type, long, add, plank, rod, rope, binding }) {
  const z = .792 * long;
  const foot = .741 + .49 * .792 ** 4;
  const lead = type ? -1 : 1;
  const half = .222;
  add(plank(.714, .086, .283).translate(0, foot + .04, z), pitch, 1, finish.deck);
  for (const s of sides) {
    const x = s * half;
    rod([x, foot, z], [x, 1.576, z], .084, oak, .91);
    for (const y of [foot + .088, 1.514]) {
      rod([x, y, z], [x, y + .036, z], .087, bronze, .99, finish.bronze);
    }
    rod([x, 1.57, z], [x, 1.595, z], .077, oak, .76);
    for (const d of sides) {
      const a = [x + s * .085, foot + .083, z + .086 * d];
      rod(a, [a[0], foot + .091, a[2]], .018, bronze, .77, finish.bronze);
    }
    binding(x, foot + .144, z, .092, .014, 0x755433);
  }
  add(plank(1.016, .098, .077).translate(0, 1.438, z), oak, 1, finish.deck);
  for (const s of sides) {
    rod([.437 * s, 1.438, z], [.462 * s, 1.438, z], .065, bronze, 1, finish.bronze);
  }
  const nodes = [];
  for (let j = 0; j < 6; j += 1) {
    const s = j % 2 ? lead : -lead;
    const y = foot + .183 + j * .038;
    for (let k = 0; k <= 8; k += 1) {
      const a = PI * (k / 8 * 1.254 - .127);
      nodes.push([s * (half + .102 * sin(a)), y + k * .0018, z + s * .102 * cos(a)]);
    }
  }
  const x = lead * .43;
  nodes.push([lead * .137, 1.335, z - lead * .032], [lead * .253, 1.38, z + lead * .12],
    [x, 1.476, z + lead * .083], [x, 1.533, z], [x, 1.471, z - lead * .069]);
  for (let j = 0; j < 3; j += 1) {
    for (let k = 0; k <= 16; k += 1) {
      const a = PI * k / 8;
      nodes.push([x - lead * (.039 * j + k * .0023), 1.286 + (.238 - j * .003) * cos(a),
        z - lead * (.079 + .017 * j) * sin(a)]);
    }
  }
  rope(nodes, .019, flax, 158, 7, finish.rope);
  const loop = Array.from({ length: 25 }, (_, j) => {
    const a = j * PI / 6;
    return [x - lead * (.043 + .075 * cos(a)), 1.34 - j * .001, z + .127 * sin(a)];
  });
  rope(loop, .009, 0x805d38, 27, 6, finish.rope);
}

// 彎木上的青銅端飾有八瓣起伏和兩層壓邊。索結移到木弧頂上，避免支索切過飾面。
export function stemCap(side, long, stay, { add, skin, rope, rod }) {
  const z = side * (long - .63);
  const y = 2.47;
  rod([0, y, z + side * .062], [0, y, z - side * .031], .142, bronze, 1.066, finish.bronze);
  const boss = skin(64, 12, (u, v) => {
    const a = u * PI * 2;
    const r = .154 * v;
    const depth = .113 - .082 * v * v + .019 * cos(8 * a) * sin(v * PI) ** 2;
    return [r * sin(a), y + r * cos(a), z - side * depth];
  });
  add(boss, 0xb48647, 1, finish.bronze);
  for (const [r, depth] of [[.145, .036], [.151, .013], [.046, .117]]) {
    const lip = new THREE.TorusGeometry(r, .009, 6, 38);
    add(lip.translate(0, y, z - depth * side), bronze, 1, finish.bronze);
  }
  rod([0, y, z - .093 * side], [0, y, z - .12 * side], .039, 0x153236, .78, finish.eye);
  if (!stay) return;
  const line = Array.from({ length: 46 }, (_, j) => {
    const a = j * PI / 7.5;
    const shift = -.043 + j * .0019;
    return [.149 * cos(a), 2.63 + .149 * sin(a), side * (long - .31 + shift)];
  });
  rope(line, .016, 0x796044, 56, 7, finish.rope);
}
