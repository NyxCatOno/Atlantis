import { seeded } from './builder.js';

// 圖上、地上的田界共用同一批長方形。橄欖園、田埂防風林另依每段的水分、
// 向陽面與村落選取，避免遠方反覆出現完全相同的林帶。
export const span = 1340;
const random = seeded(7960);
const plots = [];
function divide(x, z, w, d) {
  const mid = .33 + .34 * random();
  if (w > 174 + random() * 149 && w > d) {
    divide(x, z, w * mid, d);
    divide(x + w * mid, z, w * (1 - mid), d);
  } else if (d > 130 + random() * 115) {
    divide(x, z, w, d * mid);
    divide(x, z + d * mid, w, d * (1 - mid));
  } else {
    plots.push({ x, z, w, d, vertical: random() < .46 });
  }
}
divide(0, 0, span, span);
export const parcels = plots;

// 把扭曲後的農田座標反算回原本沖積平原，沿田界種下窄形樹種。
function undoIrrigation(u, v, put) {
  let a = u;
  let b = v;
  for (let i = 0; i < 7; i += 1) {
    const aa = u - 11 * Math.sin(.014 * a) - 22 * Math.sin(.004 * b) - 8 * Math.sin(.024 * b);
    b = v - 11 * Math.sin(.014 * b) - 22 * Math.sin(.004 * a) - 8 * Math.sin(.024 * a);
    a = aa;
  }
  put(.96 * a + .28 * b, -.28 * a + .96 * b);
}

// 從環形地面的兩個三角形直接插值，樹根落在畫面上實際的坡面。
function grade(geo) {
  const { innerRadius, outerRadius, thetaSegments, phiSegments } = geo.parameters;
  const { position } = geo.attributes;
  const step = (outerRadius - innerRadius) / phiSegments;
  const angle = Math.PI * 2 / thetaSegments;
  const sine = Math.sin(angle);
  return (x, z, radius) => {
    const t = Math.atan2(-z, x);
    const sector = (t < 0 ? t + Math.PI * 2 : t) / angle;
    const column = Math.floor(sector);
    const a = (sector - column) * angle;
    const dx = radius * Math.sin(angle - a) / sine;
    const dz = radius * Math.sin(a) / sine;
    const row = Math.floor((dx + dz - innerRadius) / step);
    const r = innerRadius + step * row;
    const id = row * (thetaSegments + 1) + column;
    const h0 = position.getY(id);
    const h1 = position.getY(id + thetaSegments + 1);
    const h2 = position.getY(id + thetaSegments + 2);
    const h3 = position.getY(id + 1);
    const u = (dx + dz - r) / step;
    if (u + dz / r < 1) return h0 + (h1 - h0) * u + (h3 - h0) * dz / r;
    return h2 + (h3 - h2) * (1 - u) + (h1 - h2) * dx / (r + step);
  };
}

export default function orchards(geo, plant) {
  const rnd = seeded(78014);
  const height = grade(geo);
  const fruit = [0x68764f, 0x61704b, 0x76815b, 0x596449, 0x747f53];
  for (let m = -6; m < 6; m += 1) {
    for (let n = -6; n < 6; n += 1) {
      parcels.forEach(({ x, z, w, d, vertical }) => {
        const u = m * span + x;
        const v = n * span + z;
        const r = Math.hypot(u + w / 2, v + d / 2);
        if (r < 6180 || r > 7700) return;
        const grove = rnd() < .143;
        const hedge = rnd() < .29;
        if (!grove && !hedge) return;
        const slim = !grove && rnd() < .57;
        const shade = slim ? 0x425536 : fruit[Math.floor(rnd() * fruit.length)];
        const size = grove ? 6.5 + 5.6 * rnd() : 11.6 + 8 * rnd();
        const gap = grove ? 12.6 + rnd() * 4.3 : 8.3 + 7.2 * rnd();
        const across = vertical ? w : d;
        const along = vertical ? d : w;
        const place = (px, pz) => {
          const radius = Math.hypot(px, pz);
          if (radius < 6390 || radius > 7560 || (pz > 0 && Math.abs(px) < 145)) return;
          const y = height(px, pz, radius);
          if (y < 9.6 || y > 127 || (radius > 7240 && 7240 + 320 * rnd() < radius)) return;
          const h = size * (.83 + .37 * rnd());
          const width = h * (slim ? .128 : .4 + .137 * rnd());
          plant(px, y - .35, pz, h, width, shade, .64 + .54 * rnd());
        };
        for (let i = grove ? 6 : 1.14; i < (grove ? across - 5 : 2); i += gap) {
          for (let j = 5; j < along - 5; j += gap) {
            if (rnd() < (grove ? .103 : .255)) continue;
            const xx = (vertical ? i : j) + 4 * rnd() - 2;
            const zz = (vertical ? j : i) + 4 * rnd() - 2;
            undoIrrigation(u + xx, v + zz, place);
          }
        }
      });
    }
  }
}
