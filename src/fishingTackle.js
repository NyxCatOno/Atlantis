import * as THREE from 'three';
import { finish } from './marineFinish.js';

const { PI, cos, sin } = Math;
const tau = 2 * PI;
const hemp = 0xbc945f;
const tar = 0x4b3424;
const sample = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i / n));

// 藤片兩個方向皆閉合。接頭共用頂點與法線，避免長亮縫，也留出浮子細分的空間。
function reedBand(steps, point) {
  const p = [];
  const uv = [];
  const faces = [];
  for (let j = 0; j < 4; j += 1) {
    for (let i = 0; i < steps; i += 1) {
      p.push(...point(i / steps, j / 4));
      uv.push(i / steps, j / 4);
      const next = (i + 1) % steps;
      const a = j * steps;
      const b = (j + 1) % 4 * steps;
      faces.push(b + next, b + i, a + i, b + next, a + i, a + next);
    }
  }
  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  band.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  band.setIndex(faces);
  band.computeVertexNormals();
  return band;
}

function trap({ add, binding, rope }, x, z, deck) {
  const base = deck(z);
  const height = .688;
  const radius = (t) => .265 + .127 * sin(PI * t) - .086 * t;
  const level = (t) => base + .026 + height * t;
  const reed = (a, t, r = radius(t), y = level(t)) => {
    const twist = a + .22 * t;
    const span = r + .003 * sin(3 * a + 5 * t);
    return [x + span * cos(twist), y, z + span * sin(twist)];
  };
  // 棕色籠骨略向同側傾斜，藤片交替從籠骨的內外穿過。
  const ribs = 20;
  for (let i = 0; i < ribs; i += 1) {
    const a = tau * i / ribs;
    rope(sample(12, (t) => reed(a, t)), .0105, i % 4 ? 0x936135 : 0x774227, 12, 5);
  }
  const rows = 25;
  for (let j = 0; j < rows; j += 1) {
    const t = (j + .5) / rows;
    const g = reedBand(3 * ribs, (u, v) => {
      const a = tau * u;
      const weft = .0142 * cos(PI * (ribs * u + j));
      const r = radius(t) + weft + .0056 * cos(tau * v);
      return reed(a, t, r, level(t) - .011 * sin(tau * v) + .004 * sin(3 * a + .4 * j));
    });
    add(g, j === 3 || j === 19 || j === 21 ? 0x844126 : 0xc08a50, .87 + .16 * cos(j * 4.1), finish.wicker);
  }
  // 入口的倒鬚收進籠內，留下能透見底部的狹口。
  for (let i = 0; i < ribs; i += 1) {
    const a = tau * i / ribs;
    rope(sample(4, (t) => reed(a, 1 - t * .38, .17 - .104 * t)),
      .007, 0x805535, 4, 4);
  }
  for (let i = 1; i <= 5; i += 1) {
    binding(x, level(1 - i * .061), z, .17 - i * .0167, .006, 0x775033);
  }
  const floor = new THREE.CylinderGeometry(.265, .246, .027, 24);
  add(floor.translate(x, base + .016, z), 0x573824);
  binding(x, base + .023, z, .272, .018, tar);
  binding(x, level(.01), z, .289, .011, hemp);
  // 收口跟著籠骨微微起伏。提繩兩端各繞過口沿三次。
  for (const [r, dy, width, color] of [
    [.18, 0, .019, 0x754427], [.18, .013, .012, hemp], [.207, -.017, .0095, hemp],
  ]) {
    rope(sample(36, (u) => reed(tau * u - .22, 1, r, level(1) + dy + .002 * sin(tau * 4 * u))),
      width, color, 40, 6, finish.rope);
  }
  for (const s of [-1, 1]) {
    rope(sample(38, (t) => {
      const angle = .17 + s * (t - .5) * .245;
      const span = s * (.187 + .026 * cos(tau * 3 * t));
      return [x + span * cos(angle), level(1) + .003 + .028 * sin(tau * 3 * t),
        z + span * sin(angle)];
    }), .0064, 0x896039, 44, 5, finish.rope);
  }
  const bridle = sample(14, (t) => {
    const a = .17 + PI * t;
    return [x + .188 * cos(a), level(1) + .169 * sin(t * PI),
      z + .188 * sin(a) + .106 * sin(t * PI)];
  });
  rope(bridle, .014, hemp, 28, 7, finish.rope);
}

function pail({ add, binding, rope, plank, rod }, x, z, deck) {
  const y = deck(z);
  const staves = 16;
  for (let i = 0; i < staves; i += 1) {
    const a = i * tau / staves;
    const h = .425 + .006 * sin(i * 4.7);
    const wood = plank(.097, h, .031).translate(0, y + h / 2, .249).rotateY(a);
    add(wood.translate(x, 0, z), 0x936039, .83 + .25 * sin(7 * i), finish.mast);
  }
  const floor = new THREE.CylinderGeometry(.238, .238, .031, 16);
  add(floor.translate(x, y + .021, z), tar);
  for (const h of [.052, .36]) {
    binding(x, y + h, z, .269, .012, tar);
    binding(x, y + h + .019, z, .269, .011, 0x815e3c);
  }
  const handle = sample(12, (t) => [
    x + .274 * cos(PI * t), y + .333 - .193 * sin(PI * t), z + .29 * sin(PI * t),
  ]);
  rope(handle, .017, hemp, 15, 6, finish.rope);
  for (const side of [-1, 1]) {
    rod([x + side * .237, y + .333, z], [x + side * .298, y + .333, z],
      .025, 0x5d3620, 1.16, finish.mast);
  }
  // 尚未收緊的濕線盤入桶中，末端越過桶緣。
  for (let j = 0; j < 9; j += 1) {
    binding(x + .013 * sin(5 * j), y + .054 + .04 * j, z + .008 * cos(j),
      .149 + .03 * sin(j * 4.1), .024, 0x67513a);
  }
  rope([[x, y + .375, z - .136], [x + .17, y + .443, z - .176],
    [x + .228, y + .422, z - .165], [x + .265, y + .192, z - .128],
    [x + .33, y + .038, z - .126], [x + .295, y + .025, z - .273]],
    .021, 0x67513a, 17, 6, finish.rope);
}

// 木浮子沿繩軸車出兩端的穿孔與中段一道束槽，尺寸以公尺表示。
const floatProfile = [
  [.010, -.057], [.011, -.068], [.023, -.068],
  [.029, -.065], [.035, -.060], [.040, -.052], [.043, -.041],
  [.044, -.022], [.044, .007], [.043, .009], [.040, .012],
  [.040, .024], [.043, .027], [.042, .041],
  [.039, .051], [.034, .058], [.027, .064], [.019, .067],
  [.011, .068], [.010, .055],
].map(([r, y]) => new THREE.Vector2(r, y));

function floatLine(add, rope, line) {
  const up = new THREE.Vector3(0, 1, 0);
  const nodes = [line(0)];
  for (const t of [.063, .169, .337, .49, .62, .814, .936]) {
    const axis = new THREE.Vector3(...line(t + .055)).sub(new THREE.Vector3(...line(t - .055)));
    const turn = new THREE.Quaternion().setFromUnitVectors(up, axis.normalize());
    const center = new THREE.Vector3(...line(t));
    const local = (r, y, a) => new THREE.Vector3(r * sin(a), y, r * cos(a))
      .applyQuaternion(turn).add(center).toArray();
    // 綱繩在孔內走直線，離開端面後才轉向下一顆浮子。
    for (const y of [-.081, -.067, .067, .081]) nodes.push(local(0, y, 0));
    const cork = new THREE.LatheGeometry(floatProfile, 22);
    const { position, uv } = cork.attributes;
    const phase = t * 43;
    for (let i = 0; i < position.count; i += 1) {
      const a = tau * uv.getX(i);
      const y = position.getY(i);
      const uneven = .013 * sin(3 * a + phase + 8 * y) + .008 * cos(5 * a - phase);
      position.setX(i, position.getX(i) * (1 + uneven));
      position.setZ(i, position.getZ(i) * (1 + uneven));
      uv.setX(i, uv.getX(i) + t * 3 + .01 * sin(a + 23 * y));
    }
    add(cork.applyQuaternion(turn).translate(...center), 0xba854e, .83 + .21 * cos(phase), finish.bob);
    // 雙股細索埋入束槽，繩尾越過兩股索後再塞回束槽。
    const tie = phase + 1.36;
    const lash = sample(42, (u) => local(.043, .010 + .016 * u, tie + 2 * tau * u));
    lash.push(local(.047, .023, tie + .24), local(.048, .012, tie + .19),
      local(.045, .006, tie - .08), local(.039, .012, tie - .28));
    rope(lash, .0044, 0x704726, 50, 5, finish.rope);
  }
  nodes.push(line(1));
  rope(nodes, .0095, hemp, 112, 7, finish.rope);
}

function net({ add, rope, skin }, x, z, deck) {
  const knots = [.24, .736];
  // 網身沿船長方向捲起。兩圈綁索把外網、內網和深色捲芯一起收窄。
  function roll(t, a, extra = 0) {
    const at = z + (t - .5) * 1.71;
    const fold = .013 * sin(6 * a + 7 * t) + .009 * cos(11 * a + 16 * t);
    let radius = .235 + .022 * cos(t * 18) + .012 * sin(t * 11) + fold;
    for (const knot of knots) radius -= .052 * Math.exp(-((t - knot) ** 2) * 310);
    const r = radius + extra;
    const y = deck(at) + .212 + .016 * cos(t * 13);
    const h = r * sin(a);
    const ground = deck(at) + .016;
    return [x + .032 * sin(t * 9) + r * cos(a),
      Math.max(ground, y + h * (h < 0 ? .81 : 1)), at];
  }
  add(skin(50, 26, (u, v) => roll(v, u * tau, -.069 + .014 * sin(u * tau * 16))), 0x453d31, 1, finish.net);
  for (const [count, layer, color] of [[12, -.032, 0x746449], [14, 0, 0x9f9166]]) {
    for (const d of [-1, 1]) {
      for (let j = 0; j < count; j += 1) {
        const nodes = sample(32, (t) => {
          const a = tau * (j / count + d * t * 1.18) + .093 * sin(t * 19 + 2 * j);
          return roll(t, a, layer + .0042 * d);
        });
        rope(nodes, .0068, j % 5 ? color : 0x746449, 32, 3, finish.rope);
      }
    }
  }
  for (const t of [0, 1]) {
    for (const r of [-.058, 0]) {
      rope(sample(32, (u) => roll(t, tau * u, r)), .015, 0x846841, 32, 4, finish.rope);
    }
    // 網端向內收捲，從側面也可看見螺旋層次。
    const fold = sample(56, (u) => roll(t + (1 - 2 * t) * .052 * u,
      tau * 3 * u, -.063 - .156 * u));
    rope(fold, .027, 0x64533d, 56, 4, finish.rope);
  }
  for (const t of knots) {
    for (const dt of [-.007, .007]) {
      rope(sample(34, (u) => roll(t + dt, tau * u, .018)), .014, 0xab6a37, 34, 6, finish.rope);
    }
    const knot = roll(t, 2.29, .021);
    const [u, y, w] = knot;
    rope([knot, [u - .027, y + .029, w - .023], [u - .039, y + .014, w + .032],
      [u - .01, y - .002, w + .031], [u - .013, y, w - .028],
      [u - .046, y + .016, w - .034], [u - .051, y + .006, w + .01],
      [u - .056, y - .031, w], [u - .065, y - .093, w - .075], [u - .092, y - .17, w - .074]],
      .011, hemp, 28, 6, finish.rope);
  }
  // 浮綱穿過每一枚木浮子的軸心，兩端的小孔仍可看見麻繩。
  const line = (t) => {
    const end = Math.max(0, 1 - Math.min(t, 1 - t) * 31);
    return roll(t, 1.5 + .24 * sin(11 * t + 1), .034 - .046 * end);
  };
  floatLine(add, rope, line);
}

export default function fishingTackle(helpers) {
  const { half, long } = helpers;
  const deck = (z) => .741 + .49 * (.066 * Math.round(z / (long * .066))) ** 4;
  trap(helpers, -.546 * half, -1.261, deck);
  pail(helpers, -.531 * half, -2.013, deck);
  net(helpers, .52 * half, -1.642, deck);
}
