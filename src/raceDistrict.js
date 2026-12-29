import * as THREE from 'three';
import { seeded } from './builder.js';
import { seating } from './seafront.js';
import rooflines from './rooflines.js';
import { horse } from './steed.js';
import { finish } from './saddlery.js';
import hippodromeSand from './hippodromeSand.js';
import raceProvisions from './raceProvisions.js';

const { PI, cos, sin } = Math;
const tau = PI * 2;
const sides = [-1, 1];
const floor = 12.055;

// 在看臺入口之間放較窄的棚，缺席的街段才容納馬廄或分列的攤位。
// 每段保留場內通行帶。朝場內為局部 +Z，主道兩側至少各空出二十公尺。
function districts() {
  const places = [];
  const random = seeded(44578);
  const seats = seating();
  for (const bank of [0, 1]) {
    const radius = bank ? 943.37 : 852.22;
    const step = tau / 93;
    const pitch = step * radius;
    const spans = new Map(seats.filter((p) => p.bank === bank).map((p) => [p.i, p.w / 2 + 1.3]));
    function add(angle, w, kind) {
      const d = bank ? 5.65 + random() * 2.4 : 2.91;
      places.push({
        x: radius * sin(angle), y: floor, z: radius * cos(angle),
        yaw: angle + PI * bank, kind, w, d, bank, angle, seed: Math.floor(random() * 1e7),
      });
    }
    for (let i = 0; i < 93; i += 1) {
      const here = spans.get(i);
      const next = spans.get((i + 1) % 93);
      const gate = i === 0 || i === 92;
      const middle = (i + .5) * step;
      const left = here ?? .39 * pitch;
      const right = next ?? .39 * pitch;
      const gap = pitch - left - right - 6.4;
      if (gate) {
        add(middle, bank ? 13.78 : 10.74, 'box');
      } else if (gap > 4.9 && random() < .57) {
        const w = Math.min(gap, 5.8 + 6.1 * random());
        add(middle + (left - right) / (2 * radius), w, random() > .5 ? 'awning' : 'stall');
      }
      if (i === 0 || here || random() < .087) continue;
      const a = i * step;
      const variant = random();
      if (bank && variant < .42) add(a, 26 + random() * 15, 'stable');
      else if (variant > .73) add(a, 15 + random() * 13, 'box');
      else {
        const count = 3 + Math.floor(random() * 3);
        const space = pitch * .672 / count;
        for (let j = 0; j < count; j += 1) {
          const dx = (j - (count - 1) / 2) * space;
          add(a + dx / radius, space - .8 - .96 * random(), random() < .6 ? 'stall' : 'awning');
        }
      }
    }
  }
  return places;
}

export function eventSites() {
  return districts().map(({ x, y, z, yaw, kind }) => ({ x, y, z, yaw, kind }));
}


// 色線、捻紗及磨耗只生成一次，棚頂與立旗使用同批麻布。
function textile(base, edge, striped) {
  const size = 256;
  const rgba = new Uint8Array(size * size * 4);
  const random = seeded(9230);
  const threads = Array.from({ length: size }, () => .92 + random() * .16);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const u = Math.min(i, 255 - i);
      const v = Math.min(j, 255 - j);
      const hem = u < 2 || (u > 6 && u < 11) || (u > 14 && u < 16)
        || v < 2 || (v > 5 && v < 9) || (v > 22 && v < 25);
      const bead = Math.abs(i % 18 - 9) + Math.abs(v - 15) < 5;
      const stripe = striped && u > 17 && v > 26 && ((i + 15) % 32 < 14);
      const pigment = hem || bead || stripe ? edge : base;
      const wear = .922 + random() * .159 + .041 * sin(i * .11 + sin(j * .019));
      const thread = wear * threads[j] * threads[i] * (i % 32 === 0 ? .78 : 1);
      const k = (j * size + i) * 4;
      for (let c = 0; c < 3; c += 1) rgba[k + c] = Math.min(255, pigment[c] * thread);
      rgba[k + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(rgba, size, size);
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({
    name: '織錦', map, bumpMap: map, bumpScale: .011, side: THREE.DoubleSide, roughness: .928,
  });
}

// 棚布的中央由繫在橫木上的縱脊支承，兩面向簷下垂，前端有垂絛。
function hanging(kind, low = false) {
  const flag = kind === 'flag';
  const roof = kind === 'roof';
  const segX = low ? (flag ? 3 : 6) : (flag ? 8 : 32);
  const segY = low ? (roof ? 3 : (flag ? 4 : 2)) : (roof ? 10 : (flag ? 14 : 6));
  const geo = new THREE.PlaneGeometry(1, 1, segX, segY);
  const { position, uv } = geo.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const u = uv.getX(i);
    const v = 1 - uv.getY(i);
    const fold = sin(47 * u + v) + .58 * sin(32 * u - v * 3.8) + .26 * cos(66 * u - v);
    const sag = sin(PI * u) ** 2;
    if (roof) {
      const lift = 1 - Math.abs(2 * v - 1);
      const y = lift - .164 * sin(PI * lift) - .105 * sag + .041 * fold * sin(v * PI);
      position.setXYZ(i, u - .5, y, v - .5);
    } else if (flag) {
      const drift = sin(v * 4.6 + 1.9 * u);
      position.setXYZ(i, u - .5 + v * (.244 + .111 * drift),
        -.925 * v + v * (.046 * drift - .252 * Math.abs(u - .5)),
        v * (.156 * sin(7 * u - 4 * v) + .09 * sin(14 * u + v * 4) + .117 * v));
    } else {
      const arc = sin(PI * u) ** .72;
      const fall = v * (.529 + .112 * sin(7 * PI * u) ** 2);
      position.setXYZ(i, u - .5, -.251 * arc * v - fall + .028 * fold,
        .025 * fold + .055 * sin(PI * v) + .069 * v);
    }
  }
  geo.computeVertexNormals();
  if (!low) geo.userData.distant = hanging(kind, true);
  return geo;
}

// 以一簇下垂的草莖覆蓋外層，草堆輪廓向上收口，底部保留鬆散的短枝。
function fodder() {
  const random = seeded(104);
  const positions = [];
  const colors = [];
  const triangle = (a, b, c, tone) => {
    for (const [x, y, z] of [a, b, c]) {
      const warmth = tone * (.56 + .49 * Math.max(0, y));
      positions.push(x, y, z);
      colors.push(warmth, warmth * .72, warmth * .323);
    }
  };
  const stem = (r, a, y) => [cos(a) * r, y, .727 * sin(a) * r];
  for (let i = 0; i < 396; i += 1) {
    const a = i * 2.399;
    const r = .946 + random() * .247;
    const t = .416 + random() * .412;
    const x = stem(r * .079, a - .24, 1.44 + random() * .263);
    const p = stem(r * .768, a + .014, t);
    const q = stem(r * .763, a + .129, t + .046);
    const d = stem(r, a + random() * .39, random() * .171);
    triangle(x, p, q, .59 + .478 * random());
    triangle(p, d, q, .46 + .465 * random());
    triangle(x, d, stem(r, a + .132, .016), .392);
  }
  const pile = new THREE.BufferGeometry();
  pile.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  pile.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  pile.computeVertexNormals();
  pile.userData.detailDistance = 141;
  return pile;
}

function regalia(b) {
  const linen = [226, 206, 159];
  const cloth = [
    textile([138, 42, 34], [229, 169, 87], false),
    textile([40, 84, 82], linen, false),
    textile([58, 68, 94], [218, 183, 111], false),
    textile(linen, [150, 54, 32], false),
    textile([165, 78, 52], linen, true),
    textile([72, 104, 98], [205, 187, 149], true),
    textile([188, 147, 88], linen, false),
  ];
  const flag = hanging('flag');
  const swag = hanging('swag');
  const shade = hanging('roof');
  const straps = new THREE.TorusGeometry(.24, .029, 5, 15);
  straps.userData.detailDistance = 92;
  const clay = seeded(92034);
  const roofs = rooflines(b, (a, z) => a + (z - a) * clay());
  // 保留同一套馬具和毛色，馬廄採原站姿，不參與賽道的骨骼更新。
  const resting = horse(true).clone();
  resting.deleteAttribute('skinIndex');
  resting.deleteAttribute('skinWeight');
  resting.userData.detailDistance = 132;
  const coats = [0x975230, 0x543226, 0xc0b5a4, 0x372821].map((tone) => finish(tone));
  const hay = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, vertexColors: true, roughness: .919, color: 0xd9ad67,
  });
  return { cloth, flag, swag, shade, ...raceProvisions(b), straps, roofs, resting, coats, hay, pile: fodder() };
}

function banner(b, g, x, z, height, dye, wide) {
  const w = wide ? 1.52 : 1.03;
  const h = wide ? 3.22 : 2.35;
  b.box('limestone', x, .184, z, .668, .368, .668);
  b.cyl('bronze', x, .527, z, .165, .264, .438, 8);
  b.cyl('wood', x, height / 2, z, .063, .106, height, 8);
  b.cyl('bronze', x, height - .289, z, .103, .118, .34, 8);
  b.cyl('gold', x, height + .108, z, .014, .141, .435, 8);
  b.box('wood', x, height - .247, z + .12, w + .263, .106, .126);
  b.add(dye, g.flag, x, height - .27, z + .17, 0, 0, 0, w, h, 1);
}

function provisions(b, g, site, random) {
  const { w, d } = site;
  const width = Math.min(w - 1.82, 3.83);
  const z = d / 2 - .549;
  b.detailBox('wood', 0, .881, z, width, .143, .752);
  for (const s of sides) b.box('wood', s * (width * .41), .439, z, .143, .877, .62);
  b.box('wood', 0, .567, z + .283, width * .905, .377, .071);
  b.add(g.cloth[3], g.swag, -.166 * width, .941, z + .406, 0, 0, 0, width * .384, .63, .492);
  const surface = .881 + .143 / 2;
  g.amphora(width * .318, surface, z, .831 + random() * .303);
  g.amphora(width * .138, surface, z + .072, .534, 1);
  g.serve(-.197 * width, surface, z, random() > .5, site.seed % 6283 / 1000);
  if (w > 5.4) g.amphora(w * .373, 0, -.22, 1.383);
}

function tent(b, g, site, random, dye) {
  const { w, d, kind } = site;
  const h = 2.751 + random() * .788;
  const rise = .681 + .123 * d;
  const span = w - .447;
  for (const s of sides) {
    const x = s * span / 2;
    b.box('wood', x, h / 2, 0, .142, h, .129);
    b.box('wood', x, h + rise / 2, 0, .136, rise, .126);
    for (const k of sides) {
      b.cyl('wood', x, h / 2, k * (d * .49), .072, .094, h, 7);
      b.box('wood', x, h + rise / 2 - .116, k * d * .25, .104, .134, Math.hypot(d / 2, rise),
        0, k * Math.atan2(rise, d / 2));
    }
    b.box('wood', 0, h - .176, s * (d * .483), w - .21, .13, .161);
  }
  b.box('wood', 0, h + .86 * rise, 0, w - .24, .112, .124);
  b.add(dye, g.shade, 0, h, 0, 0, 0, 0, w, rise, d);
  b.box('wood', 0, h - .111, d / 2 - .124, w - .031, .168, .236);
  b.add(dye, g.swag, 0, h - .079, d / 2 + .012, 0, 0, 0, w, .706, .567);
  if (kind === 'stall') provisions(b, g, site, random);
  else {
    const back = -d / 2 + .499;
    b.box('wood', 0, .519, back, w - .89, .134, .512);
    for (const s of sides) b.box('wood', s * (w * .374), .253, back, .145, .506, .437);
    if (random() < .68) g.amphora(w * .332, 0, .27, 1.31, 2);
  }
}

// 司賽人員的開敞木亭。柱間以對角撐承接陶瓦屋頂，中央一跨永遠留空。
function pavilion(b, g, site, random, dye) {
  const { w, d, bank, angle } = site;
  const gate = cos(angle) > .999;
  const h = (gate ? 5.91 : 4.43) + random() * .94;
  const spans = 2 * Math.floor(w / 6.83) + 1;
  const step = (w - 1) / spans;
  const depth = d / 2 - .373;
  const tint = gate || random() > .46 ? 'paint' : 'wood';
  const beam = gate ? 'gold' : 'bronze';
  for (const s of sides) {
    const z = depth * s;
    b.box('wood', 0, h, z, w - .11, .398, .326);
    b.box(beam, 0, h + .158, z + s * .169, w, .097, .125);
    if (s > 0) b.box('wood', 0, h + .117, z + .265, w - .206, .171, .237);
    for (let i = 0; i <= spans; i += 1) {
      const x = step * (i - spans / 2);
      b.detailBox('limestone', x, .157, z, .689, .314, .685);
      b.cyl(tint, x, h / 2, z, .171, .209, h - .077, 10);
      b.cyl(beam, x, .392, z, .219, .267, .194, 10);
      b.cyl(beam, x, h - .513, z, .307, .176, .234, 10);
      b.box('marble', x, h - .302, z, .625, .228, .557);
      if (i === spans) continue;
      if (s > 0) {
        b.add(dye, g.swag, x + step / 2, h + .073, z + .338, 0, 0, 0, step, 1.21, .996);
      }
      for (const k of sides) {
        b.box('wood', x + step / 2 + k * (step * .5 - .467), h - .658, z,
          .139, 1.402, .167, 0, 0, k * .781);
      }
      if (s < 0 || Math.abs(i - spans / 2 + .5) > .7) {
        b.box(tint, x + step / 2, 1.03, z, step, .15, .176);
        b.box('wood', x + step / 2, .318, z, step, .119, .142);
        b.box('wood', x + step / 2, .661, z, .124, .707, .124);
      }
    }
  }
  b.box('wood', 0, h + .301, 0, w, .251, d + .175);
  b.box('paint', 0, h + .429, 0, w + .306, .197, d + .387);
  const rise = (bank ? 2.06 : 1.278) + .621 * random();
  g.roofs.roof(0, h + .51, 0, w + .301, d + .382, rise);
  if (gate) {
    for (const s of sides) {
      b.cyl('bronze', s * w * .223, h + rise + .871, 0, .197, .372, .581, 10);
      b.cyl('gold', s * w * .223, h + rise + 1.573, 0, .028, .202, 1.017, 8);
      banner(b, g, s * (w / 2 + .648), 0, h + 2.749, dye, true);
    }
  }
  if (!bank) return;
  b.box('wood', 0, .94, -depth + .774, w - 2.002, .174, .927);
  for (const s of sides) {
    b.box('wood', s * (w * .371), .438, -depth + .774, .167, .878, .671);
    g.amphora(s * (w * .338), 1.027, -depth + .772, 1.413, 3);
  }
}

// 備馬處的低隔欄、飲水石槽、束草與掛挽具的橫桿。
function stable(b, g, site, random) {
  const { w, d } = site;
  const h = 3.57 + random() * 1.591;
  const front = d / 2 - 1.128;
  const rear = -d / 2 + .421;
  const count = 2 * Math.floor(w / 7.42) + 1;
  const width = (w - .976) / count;
  b.box('ashlar', 0, .634, rear, w, 1.268, .483);
  b.box('wood', 0, 2.054, rear, w, .146, .25);
  for (const z of [front, rear]) b.box('wood', 0, h - .134, z, w, .287, .295);
  b.box('wood', 0, h + .067, 0, w + .675, .221, d + .457);
  b.box('roof', 0, h + .127, d / 2 + .221, w + .712, .146, .147);
  g.roofs.roof(0, h + .15, 0, w + .66, d + .441, d * .308);
  for (let j = 0; j <= count; j += 1) {
    const x = width * (j - count / 2);
    for (const z of [front, rear]) {
      b.box('ashlar', x, .195, z, .548, .39, .551);
      b.box('wood', x, h / 2, z, .224, h, .221);
      b.box('bronze', x, .527, z, .244, .181, .245);
    }
    b.box('wood', x, h - .243, 0, .253, .191, d + .295);
    b.box('wood', x, .812, (front + rear) / 2, .105, .192, front - rear);
    b.box('wood', x, 1.279, (front + rear) / 2, .102, .126, front - rear);
    if (j === count || j === (count - 1) / 2) continue;
    const mid = x + width / 2;
    b.box('wood', mid, 1.168, front, width, .175, .148);
    if (random() < .58 || j === 0) {
      const z = front + .482;
      const size = .941 + .103 * random();
      const coat = g.coats[Math.floor(random() * g.coats.length)];
      b.add(coat, g.resting, mid + random() * .596 - .298, .002, front - 1.052,
        .42 * (random() - .5), 0, 0, size, size, size);
      b.box('limestone', mid, .31, z, width - .745, .62, .727);
      b.box('pool', mid, .621, z, width - .964, .02, .487);
      for (const s of sides) {
        b.box('ashlar', mid, .665, z + s * .308, width - .743, .127, .114);
        b.box('ashlar', mid + s * (width / 2 - .43), .665, z, .126, .127, .678);
      }
    } else {
      const z = rear + 1.009;
      b.add(g.hay, g.pile, mid, .013, z, .04 * j, 0, 0, 1.048, 1.037, 1.02);
      b.add(g.hay, g.pile, mid - .494, .013, z + .726, -.22, 0, 0, .798, .652, .776);
    }
    for (const s of sides) {
      b.add('dark', g.straps, x + .387 + s * .047, 1.007, front + .126, s * .37, 0, 0, .643, 1.162, .712);
    }
  }
}

// 遮簷、旗座都固定在側邊石牆或原有簷樑，八級看臺中央淨空。
function grandstands(b, g) {
  for (const { r, bank, a, i, w, ceremonial, roof } of seating()) {
    const dye = g.cloth[(i + bank) % 3];
    b.group(r * sin(a), 12, r * cos(a), a + bank * PI, () => {
      if (roof) {
        const n = 5;
        const span = w / n;
        if (ceremonial || i % 3 !== 0) {
          for (let j = 0; j < n; j += 1) {
            b.add(dye, g.swag, (j - 2) * span, 7.564, -.364, 0, 0, 0, span, 1.117, 1.069);
          }
        }
        if (ceremonial || i % 4 === 1) {
          for (const s of sides) {
            b.group(s * w / 2, 8.163, -5.21, 0, () => banner(b, g, 0, 0, 4.543, dye, true));
          }
        }
      } else if (i % 2) {
        for (const s of sides) {
          b.group(s * w / 2, 3.32, -3.37, 0, () => banner(b, g, 0, 0, 5.777, dye, true));
        }
      }
    });
  }
}

export default function raceDistrict(b) {
  hippodromeSand(b.mats.sand);
  const g = regalia(b);
  grandstands(b, g);
  for (const site of districts()) {
    const { x, y, z, yaw, kind, seed, bank, w, d } = site;
    const random = seeded(seed);
    const hue = Math.floor(random() * g.cloth.length);
    const dye = g.cloth[kind === 'box' ? hue % 3 : hue];
    b.group(x, y, z, yaw, () => {
      if (kind === 'box') pavilion(b, g, site, random, dye);
      else if (kind === 'stable') stable(b, g, site, random);
      else tent(b, g, site, random, dye);
      if (kind !== 'box' && random() < .28) {
        banner(b, g, -w / 2 - .239, bank ? d / 2 - .419 : .17, 5.83 + random() * 1.1,
          g.cloth[hue % 3], false);
      }
    });
  }
}
