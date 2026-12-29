import { releaseStaticPixels } from './textureBudget.js';
import * as THREE from 'three';
import { doorPull, rosetteAt, vasePattern } from './castings.js';
import offerings from './offerings.js';
import { seeded } from './builder.js';

const TAU = Math.PI * 2;
const SIDES = [-1, 1];
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i));

// 將一圈圈不同尺寸的石片嵌入同一平面。色料與縫隙高度分別保存，避免金屬片浮空。
export function mosaicStone() {
  const rand = seeded(5585);
  const side = 1536;
  const color = new Uint8Array(side * side * 4);
  const relief = new Uint8Array(side * side * 4);
  const clay = [163, 70, 42];
  const chalk = [227, 209, 175];
  const ink = [50, 53, 54];
  const lapis = [44, 88, 106];
  const honey = [208, 152, 78];
  const sea = [66, 127, 118];
  const rings = 151;
  const choose = (r, t, i) => {
    if ([1, 11, 15, 18, 25, 91, 97, 103, 130, 135, 145, 149].includes(i)) return ink;
    if (i < 11) return honey;
    if (i < 18) return i < 15 ? chalk : sea;
    if (i < 26 || (i > 91 && i < 97)) return Math.cos(32 * t) < 0 ? clay : honey;
    if (i <= 91) {
      const a = Math.sin(t * 8 + r * 1.36);
      const w = Math.max(0, (0.595 - r) * 2.22);
      if (Math.abs(a) < w) return a < 0 ? lapis : sea;
      if (Math.abs(a) < w + 0.105) return ink;
      if (Math.abs(a) > 0.86 && r < 0.49) return clay;
      return chalk;
    }
    if (i < 104 || (i > 135 && i < 145)) return i < 104 ? chalk : clay;
    if (i < 130) {
      const v = (i - 104) / 25;
      const u = (t * 24) / TAU;
      const a = Math.sin(TAU * u) * 0.305;
      const delta = Math.abs(Math.abs(v - 0.5) - Math.abs(a));
      if (delta < 0.072) return Math.cos(TAU * u) * (v - 0.5) < 0 ? honey : chalk;
      if (delta < 0.14) return ink;
      return Math.abs(v - 0.5) < Math.abs(a) ? clay : lapis;
    }
    return i > 145 ? ink : honey;
  };
  const rows = repeat(rings, (i) => {
    const count = Math.max(1, Math.round(TAU * (i + 0.5)));
    return repeat(count, (j) => {
      const rgb = choose((i + 0.5) / rings, ((j + 0.5) * TAU) / count, i);
      const tone = rand() < 0.012 ? 0.57 : 0.81 + rand() * 0.27;
      return { rgb, tone, h: 178 + rand() * 36, shift: rand() * 0.09 };
    });
  });
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const dx = x - side / 2;
      const dy = y - side / 2;
      const r = Math.sqrt(dx * dx + dy * dy) * (2 * rings / side);
      const layer = Math.floor(r);
      if (layer >= rings) continue;
      const row = rows[layer];
      const a = (Math.atan2(dy, dx) / TAU + 0.5) * row.length;
      const t = Math.floor(a);
      const { rgb, tone, h, shift } = row[t % row.length];
      const gap = Math.min(r - layer, a - t + shift * 0.5) < 0.096 + shift;
      const p = ((y * side) + x) * 4;
      const light = tone * (0.9 + 0.15 * rand());
      color[p] = gap ? 93 : rgb[0] * light;
      color[p + 1] = gap ? 77 : rgb[1] * light;
      color[p + 2] = gap ? 59 : rgb[2] * light;
      color[p + 3] = 255;
      relief[p] = gap ? 77 : h + rand() * 17;
    }
  }
  const texture = (data) => {
    const tex = new THREE.DataTexture(data, side, side);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    releaseStaticPixels(tex);
    tex.needsUpdate = true;
    return tex;
  };
  const map = texture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map, bumpMap: texture(relief), bumpScale: 0.045, roughness: 0.65, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
}

function lathe(profile, sections = 26) {
  return new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sections);
}

function handle(points, radius) {
  const path = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  return new THREE.TubeGeometry(path, 12, radius, 6, false);
}

export function workshops(b) {
  const rng = seeded(2879);
  const pixels = new Uint8Array(64 * 64 * 4);
  const noise = seeded(52);
  for (let i = 0; i < 4096; i += 1) {
    const x = i % 64 - 31.5;
    const y = Math.floor(i / 64) - 31.5;
    const d = Math.hypot(Math.max(Math.abs(x) - 16, 0), Math.max(Math.abs(y) - 16, 0));
    const a = Math.max(0, 1 - (d / 15));
    pixels.set([39, 26, 18, 127 * a * a * (0.81 + noise() * 0.26)], i * 4);
  }
  const dust = new THREE.DataTexture(pixels, 64, 64);
  dust.magFilter = THREE.LinearFilter;
  dust.needsUpdate = true;
  const shade = new THREE.MeshBasicMaterial({
    map: dust, transparent: true, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const slab = new THREE.PlaneGeometry();
  const footing = (x, y, z, w, d) => {
    b.add(shade, slab, x, y + 0.007, z, 0, -Math.PI / 2, 0, w * 1.94, d * 1.94, 1);
  };
  const clay = lathe([
    [0, 0], [0.195, 0], [0.216, 0.016], [0.218, 0.034], [0.172, 0.061],
    [0.168, 0.082], [0.196, 0.119], [0.29, 0.25], [0.346, 0.386],
    [0.384, 0.522], [0.396, 0.591], [0.405, 0.705], [0.399, 0.75],
    [0.374, 0.807], [0.348, 0.831], [0.276, 0.867], [0.185, 0.93],
    [0.154, 0.97], [0.161, 1.045], [0.18, 1.144], [0.216, 1.162],
    [0.231, 1.181], [0.23, 1.204], [0.215, 1.217], [0.17, 1.221],
    [0.152, 1.208], [0.121, 0.977], [0.161, 0.899], [0.333, 0.77], [0, 0.679],
  ], 40);
  const loop = handle([[0.336, 0.8], [0.414, 0.98], [0.397, 1.14], [0.273, 1.17], [0.162, 1.12]], 0.034);
  const bowlProfile = [
    [0, 0], [0.407, 0], [0.44, 0.022], [0.448, 0.061], [0.42, 0.078], [0.344, 0.089],
    [0.308, 0.105], [0.291, 0.13], [0.286, 0.19], [0.324, 0.26], [0.384, 0.296],
    [0.667, 0.381], [0.73, 0.42], [0.801, 0.49], [0.835, 0.55], [0.846, 0.65],
    [0.833, 0.711], [0.796, 0.75], [0.808, 0.779], [0.904, 0.85],
    [0.927, 0.878], [0.93, 0.92], [0.859, 0.939], [0.82, 0.92],
    [0.754, 0.793], [0.697, 0.6], [0, 0.355],
  ];
  const cup = lathe(bowlProfile, 44);
  const highCup = lathe(bowlProfile.filter((p, i) => i % 2 === 0 || i === 23), 24);
  const ear = handle([[0.78, 0.49], [1.02, 0.59], [1.075, 0.77], [1.005, 0.898], [0.845, 0.862]], 0.043);
  const rim = new THREE.TorusGeometry(1, 0.037, 6, 32);
  const pin = new THREE.SphereGeometry(1, 9, 5);
  const farPin = new THREE.IcosahedronGeometry(1, 0);
  pin.userData.detailDistance = 90;
  farPin.userData.detailDistance = 90;
  const hoop = (mat, x, y, z, size) => {
    b.add(mat, rim, x, y, z, 0, Math.PI / 2, 0, size, size, size);
  };
  const stud = (mat, x, y, z, r, far = false) => {
    b.add(mat, far ? farPin : pin, x, y, z, 0, 0, 0, r, r, r);
  };
  const vessel = (x, y, z, scale, mat = 'bronze') => {
    b.group(x, y, z, rng() * 0.3 - 0.15, () => {
      const above = y > 6 && scale > 1;
      b.add(mat, above ? highCup : cup, 0, 0, 0, 0, 0, 0, scale, scale, scale);
      SIDES.forEach((s) => {
        b.add('bronze', ear, 0, 0, 0, s > 0 ? 0 : Math.PI, 0, 0, scale, scale, scale);
      });
      hoop('gold', 0, 0.913 * scale, 0, 0.909 * scale);
      hoop('gold', 0, 0.478 * scale, 0, 0.793 * scale);
      b.cyl('dark', 0, scale * 0.68, 0, scale * 0.74, scale * 0.74, 0.03, 32);
      if (!above) {
        hoop('teal', 0, 0.758 * scale, 0, 0.804 * scale);
        hoop('bronze', 0, 0.236 * scale, 0, 0.318 * scale);
      }
      repeat(18, (i) => {
        const t = (i * TAU) / 18;
        const r = 0.839 * scale;
        stud('gold', r * Math.sin(t), scale * 0.634, r * Math.cos(t), scale * 0.048, above);
      });
    });
  };
  const jar = (x, y, z, size = 1) => {
    const height = size * (0.79 + rng() * 0.37);
    const width = size * (0.87 + rng() * 0.27);
    const color = rng() > 0.26 ? 'roof' : 'paint';
    footing(x, y, z, 0.5 * width, 0.5 * width);
    b.group(x, y, z, rng() * Math.PI, () => {
      b.add(color, clay, 0, 0, 0, 0, 0, 0, width, height, width);
      SIDES.forEach((s) => {
        b.add(color, loop, 0, 0, 0, s > 0 ? 0 : Math.PI, 0, 0, width, height, width);
      });
      if (size > 0.8) vasePattern(b, width, height);
      else {
        hoop('dark', 0, height * 0.588, 0, width * 0.392);
        hoop('dark', 0, height * 0.648, 0, width * 0.401);
        hoop('dark', 0, height * 0.753, 0, width * 0.393);
      }
      b.cyl('shadow', 0, height * 0.902, 0, width * 0.16, width * 0.168, 0.038, 20);
    });
  };
  return { hoop, stud, vessel, jar, footing };
}

// 橫桿下的織物由重力垂落，橫向褶皺和兩邊不同長度的下擺直接進入幾何。
export function hangingCloth() {
  const cloth = new THREE.PlaneGeometry(1, 1, 36, 14);
  const p = cloth.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i);
    const down = 0.5 - p.getY(i);
    const folds = Math.sin(28 * x + down * 1.36) + 0.38 * Math.cos(57 * x + down);
    const sway = Math.sin(5 * x + down * 1.34);
    const dx = down * down * (sway * 0.044 + 0.018);
    const dy = down * (0.08 * Math.cos(6.1 * x) + 0.014 * folds);
    p.setXYZ(i, x + dx, -down - dy, 0.043 * folds + down * down * (0.19 + 0.06 * sway));
  }
  cloth.computeVertexNormals();
  return cloth;
}

// 兩扇厚木門開向內室。門框上的波卷與門扇的鍛造件分開製作。
export function templeFittings(b, craft) {
  const curl = [];
  repeat(26, (i) => {
    const t = (i / 25) * TAU * 1.15;
    const r = 0.055 + 0.031 * t;
    curl.push([r * Math.cos(t), r * Math.sin(t)]);
  });
  const wave = handle(curl, 0.033);
  const leaf = new THREE.Shape();
  leaf.moveTo(0, 0);
  leaf.bezierCurveTo(-0.06, 0.25, -0.24, 0.64, 0, 1);
  leaf.bezierCurveTo(0.24, 0.64, 0.06, 0.25, 0, 0);
  const acanthus = new THREE.ExtrudeGeometry(leaf, {
    depth: 0.035, bevelThickness: 0.025, bevelSize: 0.015, bevelSegments: 1, curveSegments: 4,
  });
  const fan = (x, y, z, size, upsideDown = false) => {
    repeat(9, (i) => {
      const t = (i - 4) * 0.314;
      const length = (1.15 - 0.3 * t * t) * size;
      const rotation = t + (upsideDown ? Math.PI : 0);
      b.add('gold', acanthus, x, y, z + (0.007 * size * (i % 2)), 0, 0, rotation, size * 0.58, length, size);
    });
  };
  const doorway = () => {
    SIDES.forEach((s) => {
      // 青銅鑲板、門檻與柱腳。
      const jamb = s * 5.12;
      b.detailBox('dark', jamb, 0.29, 0.63, 2.3, 0.58, 2.07);
      b.detailBox('gold', jamb, 0.637, 0.64, 2.15, 0.122, 2);
      b.detailBox('bronze', jamb, 0.875, 0.63, 2.03, 0.345, 1.98);
      b.detailBox('teal', jamb, 7.12, 1.482, 1.18, 12.04, 0.088);
      SIDES.forEach((q) => {
        b.detailBox('gold', jamb + 0.581 * q, 7.07, 1.555, 0.099, 12.03, 0.109);
      });
      repeat(9, (i) => {
        const y = 1.56 + i * 1.307;
        b.add('bronze', wave, jamb, y, 1.542, 0, 0, 1.15, 1.77, 1.85, 1.33);
        craft.stud('gold', jamb, y, 1.59, 0.12, i > 1);
        if (i < 8) {
          b.detailBox('gold', jamb, y + 0.668, 1.553, 0.232, 0.232, 0.088, 0, 0, Math.PI / 4);
        }
      });
      b.detailBox('gold', s * 10.35, 3.76, 0.659, 6.02, 0.154, 0.14);
      b.detailBox('gold', s * 10.35, 15.53, 0.659, 6.02, 0.154, 0.14);
      SIDES.forEach((q) => {
        b.detailBox('gold', s * 10.35 + 2.94 * q, 9.66, 0.65, 0.14, 11.9, 0.11);
      });
      fan(s * 10.35, 4.4, 0.69, 2.1);
      fan(s * 10.35, 14.92, 0.69, 2.1, true);
      // 實木厚板、止口、銅釘和門環。門環的位置接近日常伸手高度。
      b.group(s * 4.226, 0, -2.41, -s * Math.PI / 2, () => {
        repeat(11, (i) => {
          const x = (i - 5) * 0.434;
          b.detailBox('wood', x, 6.4, 0.029, 0.425, 12.71, 0.103, 0, 0, 0, 0.016);
        });
        SIDES.forEach((q) => {
          b.detailBox('bronze', q * 2.309, 6.43, 0.083, 0.24, 12.73, 0.133);
          b.detailBox('bronze', q * 1.968, 6.43, 0.102, 0.069, 12.73, 0.075);
        });
        repeat(5, (i) => {
          const y = 0.59 + i * 2.87;
          b.detailBox('bronze', 0, y, 0.138, 4.81, 0.284, 0.128);
          repeat(10, (j) => {
            const x = (j - 4.5) * 0.491;
            craft.stud('gold', x, y, 0.215, 0.074, i > 1);
          });
        });
        repeat(4, (i) => {
          const y = 2.024 + i * 2.87;
          b.detailBox('wood', 0, y, 0.103, 3.51, 2.06, 0.098);
          SIDES.forEach((q) => {
            b.detailBox('bronze', 0, y + q * 0.971, 0.165, 3.53, 0.106, 0.106);
            b.detailBox('bronze', q * 1.694, y, 0.165, 0.106, 1.93, 0.106);
          });
          if (i < 2) {
            SIDES.forEach((q) => {
              SIDES.forEach((r) => {
                rosetteAt(b, q * 1.353, y + 0.626 * r, 0.149, 0.211, Math.PI / 8);
              });
            });
          }
          if (i === 0) {
            doorPull(b, 0, y, 0.151, 0.706);
            return;
          }
          b.cyl('bronze', 0, y, 0.155, 0.647, 0.734, 0.112, 28, 0, Math.PI / 2);
          b.cyl('teal', 0, y, 0.215, 0.577, 0.591, 0.092, 28, 0, Math.PI / 2);
          repeat(12, (j) => {
            const t = TAU * j / 12;
            craft.stud('gold', Math.sin(t) * 0.501, y + Math.cos(t) * 0.501, 0.26, 0.051, true);
          });
          fan(0, y - 0.187, 0.275, 0.485);
        });
      });
    });
    repeat(19, (i) => {
      const x = (i - 9) * 0.599;
      b.add('gold', wave, x, 13.672, 1.53, 0, 0, 0, 1.22, 1.22, 1.22);
    });
    b.detailBox('bronze', 0, 0.049, 0.4, 8.76, 0.094, 1.28);
    b.detailBox('gold', 0, 0.094, 0.91, 8.76, 0.018, 0.08);
  };

  const hall = () => {
    const rng = seeded(3489);
    // 大殿中的白石拼板，兩側用青銅嵌條固定。踏面與門檻相差不到十公分。
    repeat(42, (row) => {
      const z = (row - 20.5) * 2.375;
      let x = -4.94;
      while (x < 4.94) {
        const left = 4.94 - x;
        const width = left < 3.1 ? left : 1.82 + 0.57 * rng();
        b.detailBox('marble', x + width / 2, -0.036, z, width - 0.008,
          0.111, 2.363, 0, 0, 0, 0.014);
        x += width;
      }
    });
    // 井字梁與沉入式天花。
    repeat(7, (i) => {
      const x = (i - 3) * 4.5;
      b.detailBox('wood', x, 17.451, 0, 0.42, 0.569, 93.4);
      b.detailBox('bronze', x, 17.171, 0, 0.12, 0.088, 93.44);
    });
    repeat(20, (row) => {
      const z = (row - 9.5) * 4.5;
      b.box('wood', 0, 17.484, z - 2.25, 46, 0.42, 0.495);
      repeat(6, (i) => {
        const x = (i - 2.5) * 4.5;
        b.box('teal', x, 17.617, z, 3.52, 0.16, 3.52);
        b.box('bronze', x, 17.534, z, 2.781, 0.13, 2.781, Math.PI / 4);
        b.box('wood', x, 17.462, z, 2.42, 0.135, 2.42, Math.PI / 4);
        b.cyl('gold', x, 17.39, z, 0.652, 0.484, 0.24, 12);
      });
    });
    SIDES.forEach((s) => {
      // 壁龕、楣梁和供案。
      repeat(10, (i) => {
        const z = (i - 4.5) * 6.2667;
        b.detailBox('teal', s * 13.81, 9.33, z, 0.115, 11.83, 4.1);
        b.detailBox('gold', s * 13.723, 3.55, z, 0.12, 0.115, 4.23);
        b.detailBox('gold', s * 13.723, 15.16, z, 0.12, 0.115, 4.23);
        SIDES.forEach((q) => {
          b.detailBox('bronze', s * 13.73, 9.33, z + q * 2, 0.126, 11.79, 0.171);
        });
        b.group(s * 13.722, 6.61, z, -s * Math.PI / 2, () => {
          fan(0, 0, 0, 1.85);
          fan(0, 5.44, 0, 1.85, true);
        });
      });
      [20, 9, -3.15, -28.4].forEach((z, i) => {
        const x = s * 5.53;
        craft.footing(x, 0, z, 1.46, 1.46);
        b.detailBox('dark', x, 0.115, z, 1.46, 0.23, 1.46);
        b.cyl('marble', x, 0.649, z, 0.416, 0.549, 0.879, 18);
        b.detailBox('bronze', x, 1.146, z, 1.27, 0.143, 1.27);
        craft.vessel(x, 1.211, z, 0.838, i % 2 ? 'bronze' : 'gold');
      });
      // 入口祭案與壺罐。
      const x = 9.87 * s;
      b.detailBox('marble', x, 1.253, 37.1, 5.72, 0.26, 1.817);
      SIDES.forEach((q) => {
        craft.footing(x + q * 2.02, 0, 37.1, 0.516, 1.49);
        b.detailBox('dark', x + q * 2.02, 0.566, 37.1, 0.516, 1.134, 1.49);
        b.detailBox('bronze', x + q * 2.02, 0.96, 37.1, 0.69, 0.138, 1.61);
      });
      craft.jar(x + 1.79, 1.384, 37.1, 1.11);
      craft.jar(x + 0.9, 1.384, 37.3, 0.61);
      craft.vessel(x - 1.772, 1.383, 36.87, 0.67);
      craft.jar(x - 2.57, 0, 38.71, 1.38);
      // 祭臺邊緣的嵌釘與金帶。
      b.detailBox('bronze', s * 4.288, 1.992, -16, 0.135, 1.585, 7.69);
      b.detailBox('gold', 0, 1.992 + 0.616 * s, -12.21, 8.59, 0.123, 0.127);
      repeat(14, (i) => {
        craft.stud('gold', (i - 6.5) * 0.61, 1.992 + 0.41 * s, -12.24, 0.081);
      });
    });
    offerings(b);
  };
  return { doorway, hall };
}
