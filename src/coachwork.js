import {
  workshop, wood, cedar, brass, iron, hide, flax, red, blue, sides,
} from './saddlery.js';
import marketCargo from './marketCargo.js';
import { seeded } from './builder.js';

const { PI, sin, cos } = Math;
const tau = PI * 2;
const caches = new Map();
const clay = [0xa95d3a, 0.76, 0, 6];
const ochre = [0xc68a50, 0.74, 0, 6];
const cloth = [0xc3a579, 0.94, 0, 5];
const accent = [0xd29859, 0.68, 0, 2];
const charcoal = [0x49332a, 0.67, 0.08, 3];

export const freightStyles = [0, 1, 2, 4, 5, 6];
const manifests = new Map();

export function cargoVariant(seed) {
  // 每批到貨各自洗牌一次，第一車仍載陶罐。三個景深層讀同一份貨單。
  const count = freightStyles.length;
  const batch = Math.floor(seed / count);
  if (!manifests.has(batch)) {
    const order = [...freightStyles];
    const random = seeded(Math.imul(batch + 1, 0x9e3779b1));
    const start = batch === 0 ? 1 : 0;
    for (let i = count - 1; i > start; i -= 1) {
      const j = start + Math.floor(random() * (i - start + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    manifests.set(batch, order);
  }
  return manifests.get(batch)[seed % count];
}

export function axle(trot) {
  return trot ? 0.527 : 0.609;
}
export function hitch(trot) {
  return trot ? 2.48 : 2.69;
}

function wheel(shop, trot, low) {
  const { rod, bead, turned } = shop;
  const r = axle(trot);
  const radial = (paint, profile) => turned(paint, profile, [0, 0, 0], 48, -PI / 2);
  const ring = (paint, inner, outer, width) => {
    const a = width / 2;
    radial(paint, [[inner, -a], [outer - 0.007, -a], [outer, -a + 0.006],
      [outer, a - 0.006], [outer - 0.007, a], [inner, a], [inner, -a]]);
  };
  ring(wood, r - 0.073, r - 0.011, 0.09);
  ring(iron, r - 0.012, r, 0.098);
  if (!low) {
    ring(trot ? brass : cedar, r - 0.065, r - 0.051, 0.093);
    ring(brass, r - 0.031, r - 0.026, 0.093);
  }
  const spokes = trot ? 6 : 8;
  for (let i = 0; i < spokes; i += 1) {
    const a = i * tau / spokes;
    const p = (d, x = 0) => [x, cos(a) * d, sin(a) * d];
    rod(wood, p(0.078), p(r - 0.054), 0.036, 0.022);
    if (!low) {
      rod(cedar, p(0.084), p(0.145), 0.043, 0.035);
      rod(brass, p(0.129), p(0.142), 0.037, 0.039);
      rod(iron, p(r - 0.103), p(r - 0.069), 0.025, 0.028);
      sides.forEach((s) => {
        bead(brass, p(r - 0.041, 0.046 * s), 0.009, 0.014, 0.014);
      });
    }
  }
  radial(cedar, [[0, -0.149], [0.079, -0.149], [0.114, -0.076], [0.114, 0.076],
    [0.083, 0.108], [0.069, 0.156], [0, 0.156]]);
  sides.forEach((s) => {
    rod(iron, [s * 0.052, 0, 0], [s * 0.078, 0, 0], 0.118);
    rod(brass, [s * 0.084, 0, 0], [s * 0.1, 0, 0], 0.104, 0.098);
    if (!low) {
      rod(iron, [s * 0.109, 0, 0], [s * 0.131, 0, 0], 0.087, 0.079);
      bead(brass, [s * 0.159, 0, 0], 0.037, 0.063, 0.063);
      rod(iron, [s * 0.141, -0.088, 0], [s * 0.141, 0.089, 0], 0.009);
    }
  });
}

function amphora(shop, x, y, z, paint, low) {
  const { turned, tube, rod } = shop;
  const p = [x, y, z];
  turned(paint, [[0, 0], [0.064, 0], [0.082, 0.04], [0.17, 0.243], [0.176, 0.338],
    [0.168, 0.392], [0.145, 0.423], [0.073, 0.468], [0.064, 0.491],
    [0.064, 0.589], [0.079, 0.607], [0.08, 0.624], [0.055, 0.625]], p);
  rod(cedar, [x, y + 0.58, z], [x, y + 0.637, z], 0.054, 0.062, 14);
  if (low) return;
  [[0.34, 0.177], [0.391, 0.169], [0.578, 0.065]].forEach(([h, r]) => {
    turned(charcoal, [[r, h - 0.006], [r + 0.002, h], [r, h + 0.007]], p);
  });
  sides.forEach((s) => {
    tube(paint, [[x + 0.06 * s, y + 0.557, z], [x + 0.163 * s, y + 0.53, z],
      [x + 0.151 * s, y + 0.461, z], [x + 0.107 * s, y + 0.396, z]], 0.019, 12, 8);
  });
}

function bundles(shop, low) {
  const { rod, tube } = shop;
  for (let i = 0; i < 6; i += 1) {
    const layer = i > 2;
    const z = layer ? -0.851 + (i - 3) * 0.289 : -0.973 + i * 0.291;
    const y = layer ? 1.177 : 0.93;
    const x = 0.497 + 0.018 * sin(i * 3);
    const [hue] = [blue, cloth, red, cloth, red, blue][i];
    const dye = [hue, .91, 0, 5];
    rod(dye, [-x, y, z], [x, y, z], 0.144, 0.14, 20);
    if (!low) sides.forEach((s) => {
      const h = 0.34 * s;
      rod(flax, [h - 0.026, y, z], [h, y, z], 0.146, 0.146, 20);
      rod(flax, [h + 0.017, y, z], [h + 0.029, y, z], 0.147, 0.146, 20);
      const spiral = Array.from({ length: 28 }, (_, j) => {
        const a = (j / 27) * 5 * PI;
        const r = 0.014 + 0.0046 * j;
        return [x * s, y + r * sin(a), z + r * cos(a)];
      });
      tube(dye, spiral, 0.01, 32, 5);
    });
  }
}

function carrier(shop, variety, low) {
  const { block, rod, bead, tube } = shop;
  const paint = [red, blue, wood, null, [0x673440, .64, 0, 2],
    [0x55724d, .64, 0, 2], [0xbc792e, .64, 0, 2]][variety];
  const deck = axle(false) + 0.186;
  for (let i = 0; i < 6; i += 1) {
    block(i % 2 ? wood : cedar, [-0.49 + 0.196 * i, deck - 0.039, -0.113],
      0.195, 0.078, 2.19);
  }
  sides.forEach((s) => {
    const x = s * 0.562;
    block(cedar, [s * 0.35, deck - 0.126, -0.108], 0.116, 0.102, 2.16);
    rod(wood, [0.49 * s, 0.706, 0.57], [0.419 * s, 1.041, 2.911], 0.055, 0.032);
    block(paint, [x, 1.159, -0.341], 0.061, 0.075, 1.789);
    for (let j = 0; j < 3; j += 1) {
      const h = deck + 0.047 + j * 0.098;
      const side = j === 2 || (j === 1 && variety > 3) ? paint : wood;
      block(side, [x, h, -0.352], 0.04, 0.096, 1.633);
      if (s > 0) block(side, [0, h, -1.171], 1.116, 0.096, 0.048);
    }
    for (let j = 0; j < 5; j += 1) {
      const z = -1.182 + j * 0.417;
      block(cedar, [x + s * 0.036, 0.95, z], 0.059, 0.46, 0.067);
      if (!low) {
        block(iron, [x + s * 0.04, 1.156, z], 0.066, 0.075, 0.078);
        [0.811, 1.051, 1.165].forEach((h) => bead(brass, [x + s * 0.073, h, z], 0.014));
      }
    }
    block(cedar, [s * 0.454, 0.997, 0.241], 0.072, 0.42, 0.325);
    if (!low) {
      block(accent, [x + 0.033 * s, 1.032, -0.34], 0.014, 0.018, 1.641);
      if (variety < 2) {
        const h = variety === 1 ? 1.318 : 1.429;
        tube(flax, [[s * 0.62, 1.08, -1.14], [s * 0.36, h, -0.943],
          [s * 0.347, h + 0.005, -0.417], [s * 0.596, 1.048, -0.224]], 0.013, 17);
      }
      for (let j = 0; j < 7; j += 1) {
        const z = 0.671 + j * 0.274;
        const y = 0.706 + (z - 0.57) * 0.143;
        const a = (0.49 - (z - 0.57) * 0.03) * s;
        const r = 0.058 - 0.0024 * j;
        rod(j % 3 ? hide : iron, [a, y, z], [a, y + 0.007, z + 0.051], r);
      }
    }
  });
  block(wood, [0, 1.198, 0.246], 1.148, 0.069, 0.416);
  block(hide, [0, 1.242, 0.254], 0.95, 0.035, 0.369);
  block(cedar, [0, 0.968, -0.115], 1.086, 0.344, 0.049);
  block(paint, [0, 1.155, -0.115], 1.114, 0.052, 0.066);
  block(cedar, [0, 0.837, 0.963], 1.171, 0.119, 0.07);
  block(cedar, [0, 1.164, -1.172], 1.175, 0.074, 0.062);
  if (variety >= 2) {
    marketCargo(shop, variety, low);
  } else if (variety === 1) {
    bundles(shop, low);
  } else {
    for (let i = 0; i < 6; i += 1) {
      const x = (i % 3 - 1) * 0.353;
      const z = i > 2 ? -0.407 : -0.935;
      amphora(shop, x, deck, z, (i + variety) % 3 ? clay : ochre, low);
    }
  }
}

function racing(shop, low) {
  const { block, rod, tube, bead } = shop;
  const deck = axle(true) + 0.175;
  block(cedar, [0, deck - 0.087, 0.052], 1.26, 0.122, 0.858);
  block(hide, [0, deck - 0.019, 0.052], 1.22, 0.041, 0.836);
  // 木轅由車軸伸至兩匹馬的牽胸帶之間，橫閂連至內側挽索環。
  rod(wood, [0, 0.601, -0.264], [0, 1.074, 2.709], 0.069, 0.046);
  rod(brass, [-0.111, 1.014, 2.328], [0.111, 1.014, 2.328], 0.03);
  bead(brass, [0, 1.074, 2.709], 0.064);
  block(cedar, [0, 1.084, 0.537], 0.073, 0.67, 0.087);
  bead(brass, [0, 1.131, 0.595], 0.143, 0.143, 0.043);
  bead(iron, [0, 1.131, 0.621], 0.122, 0.122, 0.031);
  if (!low) {
    bead(brass, [0, 1.131, 0.656], 0.039);
    for (let j = 0; j < 10; j += 1) {
      const a = j * tau / 10;
      rod(brass, [0.036 * cos(a), 1.131 + 0.036 * sin(a), 0.651],
        [0.108 * cos(a), 1.131 + 0.108 * sin(a), 0.641], 0.019, 0.003);
    }
  }
  sides.forEach((s) => {
    rod(cedar, [s * 0.612, 0.618, 0.214], [s * 0.92, 1.014, 2.334], 0.035, 0.027);
    rod(iron, [s * 0.615, 0.602, 0.357], [s * 0.621, 1.278, 0.357], 0.043);
    const trace = (y) => [[0, y + 0.116, 0.55], [0.51 * s, y + 0.082, 0.489],
      [0.62 * s, y, 0.324], [0.635 * s, y - 0.066, 0], [0.62 * s, y - 0.127, -0.357]];
    for (let j = 0; j < 7; j += 1) {
      const line = trace(0.758 + j * 0.078);
      const paint = j === 6 ? brass : red;
      tube(paint, line, 0.048, 14, 8);
    }
    tube(cedar, trace(0.717), 0.043, 14, 8);
    rod(cedar, [0.61 * s, 0.632, 0.314], [0.611 * s, 0.656, -0.329], 0.048);
    tube(brass, trace(1.325), 0.026, 14);
    rod(brass, [0.62 * s, 0.611, -0.357], [0.62 * s, 1.21, -0.357], 0.033);
    if (!low) {
      for (let j = 0; j < 7; j += 1) {
        const x = 0.103 + 0.084 * j;
        bead(brass, [x * s, 0.959 - 0.022 * j, 0.594 - 0.005 * j * j], 0.021);
      }
      const z = 0.504;
      bead(iron, [0.538 * s, 1.078, z], 0.094, 0.094, 0.043);
      bead(brass, [0.538 * s, 1.078, z + 0.036], 0.058, 0.058, 0.036);
      rod(brass, [0.635 * s, 0.713, -0.139], [0.639 * s, 1.253, -0.139], 0.016);
    }
  });
}

export function coach(variety, wheels, low) {
  const trot = variety === 3;
  const key = [wheels ? 'wheel' : 'coach', wheels ? +trot : variety, +low].join();
  if (caches.has(key)) return caches.get(key);
  const shop = workshop(low);
  const h = axle(trot);
  if (wheels) {
    wheel(shop, trot, low);
  } else {
    shop.rod(iron, [-0.892, h, 0], [0.892, h, 0], 0.078);
    if (trot) racing(shop, low);
    else carrier(shop, variety, low);
  }
  const shape = shop.batch();
  caches.set(key, shape);
  return shape;
}
