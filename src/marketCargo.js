import * as THREE from 'three';
import { brass, cedar, flax, hide, sides, wood } from './saddlery.js';

const { sin, cos, PI } = Math;
const tau = PI * 2;
const canvas = [0xd6b784, 0.94, 0, 3];
const linen = [0xddd0a5, 0.96, 0, 3];
const stripe = [0xa2432c, 0.81, 0, 3];
const wine = [0x6c3540, 0.88, 0, 3];
const wattle = [0xc38e49, 0.79, 0, 3];
const reed = [0x96632d, 0.84, 0, 3];
const fig = [0x75803c, 0.54, 0, 3];
const quince = [0xd7a537, 0.57, 0, 3];
const pomegranate = [0x9c2d1f, 0.55, 0, 3];

function tie(shop, z, height, slant = 0) {
  const points = [-1, -0.81, -0.47, 0, 0.47, 0.81, 1].map((u) => [
    u * 0.606, height - (height - 1.093) * u ** 6, z + u * slant,
  ]);
  shop.tube(flax, points, 0.014, 20);
  sides.forEach((s) => {
    const x = 0.604 * s;
    const edge = z + s * slant;
    shop.tube(flax, [[x, 1.097, edge], [x, 1.044, edge + .027], [x, 1.115, edge + .072],
      [x, 1.178, edge + .037], [x, 1.105, edge]], 0.011, 13);
  });
}

// 綁口的麻袋底部承重攤平，外側垂墜，皺褶向細頸收束。
function sacks(shop, low) {
  const profile = [[0, 0], [.79, .004], [1, .08], [.97, .25], [.81, .35],
    [.33, .42], [.21, .455], [.31, .506], [0, .493]];
  for (let j = 0; j < 5; j += 1) {
    const upper = j > 2;
    const x = upper ? (j - 3.5) * .43 : (j - 1) * .349;
    const y = upper ? 1.135 : .795;
    const z = -.66 + sin(j * 2.87) * .072;
    const form = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)),
      low ? 10 : 32);
    const { position } = form.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const h = position.getY(i);
      const a = Math.atan2(position.getX(i), position.getZ(i));
      const relief = 1 + (.046 + h * .148) * sin(a * 7 + h * 6 + j);
      position.setXYZ(i, x + .167 * position.getX(i) * relief, y + h,
        z + .412 * position.getZ(i) * relief + .061 * h);
    }
    form.computeVertexNormals();
    shop.add(j % 2 ? linen : canvas, form);
    if (!low) {
      shop.turned(hide, [[.039, 0], [.044, .009], [.039, .023]], [0, 0, 0], 12)
        .scale(1, 1, 2.39).translate(x, y + .441, z + .027);
      shop.tube(flax, [[x, y + .454, z], [x + .06, y + .423, z - .05],
        [x + .14, y + .316, z - .09]], .008, 9);
    }
  }
  tie(shop, -.806, 1.559, .114);
  tie(shop, -.48, 1.543, -.093);
}

// 兩側打摺的織物跨過木箱，收緊處有細繩壓痕。
function awning(shop, low) {
  shop.block(wood, [0, 1.119, -.652], .996, .648, .924);
  const across = low ? 10 : 34;
  const along = low ? 10 : 32;
  const drape = new THREE.PlaneGeometry(1, 1, across, along);
  const { position, uv } = drape.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const u = uv.getX(i) * 2 - 1;
    const v = uv.getY(i) * 2 - 1;
    const fold = sin(16 * v + u) * .018 + sin(v * 29 + u * 2.1) * .008;
    const loose = Math.abs(u) ** 6;
    const x = .546 * Math.sin(u * 1.394) + fold * loose;
    const z = -.65 - .49 * v;
    const y = 1.578 - .082 * u * u - .29 * loose + fold * (.5 + loose)
      - .08 * v ** 8 - .036 * Math.cos(5.5 * v);
    position.setXYZ(i, x, y, z);
  }
  drape.computeVertexNormals();
  shop.add(wine, drape, (x, y, z, tint) => {
    if (Math.abs(z + .65) > .345 && Math.abs(z + .65) < .432) tint.setHex(linen[0]);
    tint.multiplyScalar(.72 + (y - 1.24) * .97);
  });
  tie(shop, -.919, 1.622, .021);
  tie(shop, -.376, 1.621, -.028);
}

function harvest(shop, low) {
  [quince, pomegranate, fig, quince].forEach((fruit, i) => {
    const x = i % 2 ? .26 : -.26;
    const z = i < 2 ? -.904 : -.4;
    const y = .795;
    const h = .458 + i * .037;
    const base = [x, y, z];
    shop.turned(i % 2 ? reed : wattle, [[0, 0], [.192, 0], [.226, .175],
      [.243, h], [.23, h]], base);
    shop.turned(canvas, [[.246, h - .021], [.252, h], [.242, h + .012], [.231, h]], base);
    shop.bead(fruit, [x, y + h - .019, z], .231, .105, .231);
    if (low) return;
    for (let k = 0; k < 16; k += 1) {
      const a = k * tau / 16;
      const point = (r, dy) => [x + r * sin(a), y + dy, z + r * cos(a)];
      shop.rod(wattle, point(.217, .138), point(.244, h), .007);
    }
    for (let k = 0; k < 12; k += 1) {
      const t = k / 12;
      const r = .226 + .018 * t;
      const dy = .178 + (h - .178) * t;
      shop.turned(k % 3 ? wattle : reed, [[r, dy], [r + .004, dy + .009], [r, dy + .014]], base, 20);
    }
    for (let j = 0; j < 32; j += 1) {
      const a = j * 2.4;
      const r = Math.sqrt(j / 32) * .208;
      const crown = y + h + .087 - r * r * 1.8;
      const p = [x + sin(a) * r, crown, z + cos(a) * r];
      shop.bead(fruit, p, .041, .045, .039, a);
      shop.rod(cedar, p, [p[0] + .004, p[1] + .052, p[2]], .004);
    }
  });
}

function timber(shop, low) {
  const { block, rod } = shop;
  block(wood, [0, 1.013, -.642], .987, .432, .958);
  for (let j = 0; j < 8; j += 1) {
    const top = j >= 5;
    const x = top ? (j - 6) * .153 : (j - 2) * .184;
    const y = top ? 1.459 : 1.312;
    const r = top ? .071 : .088;
    const start = -1.11 + .019 * sin(j * 3.1);
    rod(j % 2 ? cedar : wood, [x, y, start], [x, y, -.178], r, r * .97, 12);
    rod(wattle, [x, y, start - .005], [x, y, start], r * .83, r * .82, 12);
    if (!low) rod(reed, [x, y, start - .007], [x, y, start], r * .5, r * .46, 12);
  }
  sides.forEach((s) => {
    block(stripe, [s * .505, 1.059, -.643], .036, .33, .936);
    if (!low) shop.bead(brass, [s * .529, 1.123, -.636], .014);
  });
  tie(shop, -.86, 1.546, .062);
  tie(shop, -.386, 1.548, .046);
}

export default function marketCargo(shop, variety, low) {
  const fill = { 2: sacks, 4: awning, 5: harvest, 6: timber };
  fill[variety](shop, low);
}
