import * as THREE from 'three';
import { seeded } from './builder.js';

const { PI, sin, cos, sqrt } = Math;
const tau = 2 * PI;
const golden = 2.39996323;
const up = new THREE.Vector3(0, 1, 0);
const vector = (x, y, z) => new THREE.Vector3(x, y, z);
const side = (a) => vector(cos(a), 0, -sin(a));
const axis = (a, y = 0) => vector(sin(a), y, cos(a));
const choose = (rng, palette) => palette[Math.floor(rng() * palette.length)];

// 銀葉岩薔薇、雛菊、銀蓮花、紫色番紅花的輪廓。每朵的花萼、蕊柱和花瓣共用斜生的花軸。
const flowers = [
  { petals: 5, width: .71, radius: .075, cup: .36, color: [0xffefcd, 0xf5dfca, 0xe4ce9e] },
  { petals: 13, width: .18, radius: .061, cup: .21, color: [0xd18d28, 0xf6bd4c, 0xe8a23c] },
  { petals: 6, width: .63, radius: .084, cup: .48, color: [0xc34b36, 0xda5f43, 0xac3833] },
  { petals: 6, width: .48, radius: .066, cup: .94, color: [0x9963b0, 0xd7b7df, 0xb88ad1] },
];

const greens = [
  [0x718348, 0x88974f, 0x536837, 0x4f622d],
  [0x778653, 0x95a374, 0x667d57, 0x496644],
  [0x435c32, 0x71824b, 0x5b733c, 0x385034],
  [0x9c9d46, 0x879c46, 0x637835, 0xb4aa58],
];
const crocusBlades = [0x647339, 0x445631, 0x3b5b36, 0x6c8345];
const leafWidths = [.025, .018, .058];

// ribs 記錄各片的左右、根尖及組織類型。近景以此在著色器補上細脈。
function tissue(macro = false) {
  const coords = [];
  const shades = [];
  const ribs = [];
  const pigment = [];
  const indices = [];
  const tint = new THREE.Color();
  const variant = seeded(975043);
  function grid(rowCount, columnCount, kind, color, point, type = 0, fixedPhase) {
    tint.set(color);
    let rows = rowCount;
    let columns = columnCount;
    // Subdivide the same growth curves only within arm's reach. A petal's
    // scalloped lip needs more points than a tubular floret or a grass blade.
    if (macro) {
      if (kind === 2) {
        rows += type === 4 ? 2 : 4;
        columns += type === 1 ? 2 : 4;
        if (type === 4) columns = 15;
      } else if (kind === 1 && columns === 2) {
        rows += 2;
        columns += 2;
      } else if (kind === 3) {
        rows += 3;
      } else if (kind === 4) {
        rows += 1;
        columns += 3;
      }
    }
    const stride = columns + 1;
    const phase = fixedPhase ?? Math.floor(variant() * 256);
    for (let j = 0; j <= rows; j += 1) {
      for (let i = 0; i <= columns; i += 1) {
        const n = coords.length / 3;
        const t = j / rows;
        const s = 2 * i / columns - 1;
        const [p, light] = point(t, s);
        coords.push(p.x, p.y, p.z);
        shades.push(tint.r * light, tint.g * light, tint.b * light);
        ribs.push(s, t, kind);
        pigment.push(type, phase);
        if (i && j) indices.push(n - stride - 1, n - 1, n - stride, n - stride, n - 1, n);
      }
    }
  }
  function stalk(path, r, color, n = 4, width = 4) {
    // A tube perpendicular to the tangent also has thickness where a
    // trailing hedge stem turns through horizontal. Transport the frame
    // along the stem to avoid axial twists and pinching at its elbow.
    const tangent = new THREE.Vector3();
    const lateral = vector(1, 0, 0);
    const depth = new THREE.Vector3();
    grid(macro ? n + 3 : n, macro ? width + 2 : width, 0, color, (t, s) => {
      if (s === -1) {
        tangent.subVectors(path(Math.min(1, t + .012)), path(Math.max(0, t - .012))).normalize();
        depth.crossVectors(lateral, tangent);
        if (depth.lengthSq() < .0001) depth.crossVectors(up, tangent);
        depth.normalize();
        lateral.crossVectors(tangent, depth).normalize();
      }
      const scale = r * (1.08 - .58 * t);
      const point = path(t).addScaledVector(lateral, scale * sin(PI * s))
        .addScaledVector(depth, scale * cos(PI * s));
      return [point, .31 + .65 * t];
    });
  }
  function bulb(origin, rotation, r, h, color, n = 3, segments = 7, pollen = false) {
    grid(n, segments, pollen ? 4 : 0, color, (t, s) => {
      const p = axis(PI * s).multiplyScalar(r * (.018 + sin(t * PI)));
      p.y = -h * cos(t * PI);
      return [p.applyQuaternion(rotation).add(origin), .48 + .93 * t];
    });
  }
  function leaf(root, angle, rise, reach, width, sag, twist, color, tone, near, folded = false, plant = -1) {
    const forward = axis(angle);
    const across = side(angle);
    const blade = folded && width < .018;
    const steps = width < (folded ? .025 : .013) ? 7 : 10;
    const segments = near ? steps : 2;
    const crocus = plant === 3;
    const cleft = plant === 2;
    const turn = sin(6.71 * angle + rise * 40);
    const skew = cos(3.33 * angle - reach * 26);
    grid(segments, near ? 2 : 1, blade ? 3 : 1, color, (t, s) => {
      const u = t ** (folded ? .53 : 1.23);
      const tooth = 1 + .043 * sin(t * 19 + 3 * angle + s)
        + (blade ? 0 : .059) * sin(t * 28 + 6 * angle + .61 * s);
      const curl = Math.abs(s) * Math.sin(PI * t) * sin(14 * t + 3 * angle + 2 * s);
      // Crocus leaves are folded straps. Anemone leaves carry lobes on a slender petiole.
      let span = (.021 + sin(PI * u) ** (folded ? .68 : .79)) * tooth;
      if (crocus) span = (.79 + .21 * t) * (1 - .91 * t ** 9);
      if (cleft) {
        const lobes = .64 + .34 * sin(23.5 * (t - .215) + .38 * skew * s);
        span = .04 + lobes * Math.min(1, Math.max(0, (t - .19) * 6)) * sin(PI * t) ** .41;
      }
      const w = width * span * (1 + .115 * skew * s);
      const roll = twist * (t - .25) + .35 * sin(t * 5 + 6 * angle) + turn * .31 * t;
      const edge = crocus ? .66 : -.28 + .16 * sin(5.3 * t + angle);
      const arch = (s * s * .72 + .28 * Math.abs(s)) * edge;
      const y = rise * t - sag * t * t + arch * w + s * w * sin(roll)
        + w * .11 * sin(t * 10 + angle) - t ** 4 * sag * (.11 + .13 * cos(angle));
      const p = root.clone().addScaledVector(forward,
        reach * t * (blade ? .53 + .47 * t : 1) + (cleft ? .53 * w * Math.abs(s) : 0))
        .addScaledVector(across, s * w * cos(roll) + width * twist * t * t
          + .12 * reach * skew * sin(PI * t));
      p.y += y + curl * w * .16;
      const shade = .44 + .63 * t + .132 * sin(PI * t);
      return [p, tone * shade * (1.08 - .13 * Math.abs(s) + s * .064)];
    }, plant + 1);
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
    geometry.setAttribute('ribs', new THREE.Float32BufferAttribute(ribs, 3));
    geometry.setAttribute('pigment', new THREE.Uint8BufferAttribute(pigment, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
  return { grid, stalk, bulb, leaf, finish, macro };
}

function blossom(work, kind, point, normal, opening, rng, level) {
  const flower = flowers[kind];
  const near = level <= 0;
  const far = level === 2;
  const align = new THREE.Quaternion().setFromUnitVectors(up, normal);
  const radius = flower.radius * (.71 + .43 * rng());
  const color = choose(rng, flower.color);
  const first = rng() * tau;
  const bud = opening < .23;
  const core = kind === 2 ? 0x422131 : 0xd28a29;
  const calyx = point.clone().addScaledVector(normal, -radius * .054);
  if (near) work.bulb(calyx, align, radius * .157, radius * .123, 0x5c7232);
  if (far) {
    work.bulb(point, align, radius * opening, radius * .37, color, 2, 4);
    return;
  }
  const count = bud ? 5 : flower.petals;
  for (let j = 0; j < count; j += 1) {
    const phi = first + tau * (j + rng() * .137) / count;
    const outward = axis(phi).applyQuaternion(align);
    const lateral = side(phi).applyQuaternion(align);
    const curl = .79 + rng() * .32;
    const len = radius * (.91 + .225 * rng());
    const bowl = (flower.cup + .17 * (rng() - .5)) * curl;
    const width = flower.width * (.88 + rng() * .22);
    const tint = bud && j % 2 === 0 ? 0x729040 : color;
    const columns = near ? (kind === 1 ? 4 : 10) : 2;
    const mature = bud ? 0 : opening;
    // Stagger the upper and lower whorls. The exposed lip rolls out at maturity.
    const inset = j % 2 === 0 ? -1 : 1;
    const twist = .079 * sin(6.31 * phi) + .038 * inset;
    const turn = cos(5.12 * phi + first);
    const unfurl = mature * mature * (.091 + .074 * turn - .049 * inset);
    const crimp = kind === 3 ? .14 : .44;
    const skew = sin(3.79 * first - phi * 7.51);
    const wound = Math.max(0, cos(11.27 * phi) - .71) * mature;
    const rim = .63 * skew;
    work.grid(near ? 8 : 2, columns, 2, tint, (t, s) => {
      const shoulder = kind === 3 ? .073 + .044 * turn : .12 + .037 * turn;
      const profile = .026 + sin(PI * t ** 1.25 * (1 - shoulder * mature)) ** (kind === 3 ? .64 : .42);
      const wave = sin(s * 8 + phi + 5 * t);
      const w = profile * width * len * (.27 + .73 * opening)
        * (s * (1 + .053 * wave) + t * twist);
      // An occasional split in the exposed rim curls inward. Both
      // the close and intermediate petal use the same growth axis.
      const split = wound * Math.max(0, 1 - Math.abs(s - rim) * 3.1) ** 2;
      const notch = (kind === 3 ? .014 : .037) * (1 - Math.abs(s)) ** 9 + .23 * split;
      const reach = .046 + t * opening + (1 - opening) * .21 * sin(PI * t)
        - mature * t ** 4 * (.12 * s * s + notch + .03 * sin(phi + s * 9) + .047 * skew * s
          - .041 * turn + .044 * inset);
      const lip = (.034 * sin(7 * s + phi) * t ** 4 + .022 * wave * t
        + .023 * sin(15 * s + 2 * phi) * t ** 3
        + .029 * t * sin(3 * phi + 5.6 * s) + .012 * sin(13 * t + phi) * s ** 4)
        * (1 + crimp) * profile;
      // The top lip of each tepal curls out at its own angle. Its two
      // shoulders unfold at different rates as the bud opens.
      const reflex = mature * ((.078 + .046 * turn) * (1. - s * s)
        + .037 * skew * s - .17 * split) * t ** 6;
      const lift = (1 - opening) * t + opening * bowl * t ** 1.79
        + .124 * sin(PI * t) + .107 * s * s * profile + lip + .026 * inset
        + mature * t * (s * twist + .039 * inset) - unfurl * t ** 4;
      const p = point.clone().addScaledVector(outward, len * (reach + .57 * reflex))
        .addScaledVector(lateral, w).addScaledVector(normal, len * (lift - reflex));
      const edge = .66 + .34 * t + .081 * wave + .14 * Math.abs(s) + .095 * turn;
      const shadow = .84 + .16 * t + inset * .11 * (1 - t) - .93 * split * t ** 6;
      return [p, edge * shadow];
    }, kind);
  }
  if (work.macro && kind !== 3) {
    // Small pointed sepals beneath the head. Use the same floral axis
    // and leave bloom coordinates, pigment and plant RNG unchanged.
    for (let i = 0; i < 5; i += 1) {
      const angle = first + i * tau / 5;
      const out = axis(angle).applyQuaternion(align);
      const cross = side(angle).applyQuaternion(align);
      work.grid(5, 2, 1, 0x778f4a, (t, s) => {
        const w = .111 * (.02 + sin(PI * t));
        const p = calyx.clone().addScaledVector(out, radius * (t * (bud ? .26 : .49) + w * .57))
          .addScaledVector(cross, radius * w * s)
          .addScaledVector(normal, radius * (-.076 + (bud ? .61 : .135) * t - w * s * s * .48));
        return [p, .49 + .79 * t];
      }, kind + 1, 17 + 49 * i);
    }
  }
  if (bud) return;
  const base = point.clone().addScaledVector(normal, radius * .069);
  work.bulb(base, align, radius * (kind === 3 ? .092 : .21), radius * .113, core,
    near ? 5 : 2, near ? 11 : 5, true);
  if (!near) return;
  // 環列花絲的頂端各有獨立花藥。紫色的長蕊伸出杯狀外輪。
  const n = kind === 3 ? 3 : 16;
  for (let i = 0; i < n; i += 1) {
    const phi = first + (kind === 3 ? i * tau / 3 : i * golden);
    const radial = axis(phi).applyQuaternion(align);
    const across = side(phi).applyQuaternion(align);
    const r = radius * (.105 + .14 * sqrt((i + .5) / n));
    const h = radius * ((kind === 3 ? .54 : .165) + .12 * rng());
    const tip = base.clone().addScaledVector(radial, r).addScaledVector(normal, h);
    const shade = kind === 2 ? 0x342234 : 0xe8a53b;
    work.grid(kind === 3 ? 4 : 1, work.macro ? 5 : 1, 0, shade, (t, s) => {
      const p = base.clone().addScaledVector(radial, r * (.41 + t * .59 + .19 * sin(t * PI)))
        .addScaledVector(normal, h * t);
      const width = radius * (.019 - .009 * t);
      if (work.macro) p.addScaledVector(radial, width * cos(PI * s));
      p.addScaledVector(across, width * (work.macro ? sin(PI * s) : s));
      return [p, .77 + .46 * t];
    });
    const anther = new THREE.Quaternion().setFromUnitVectors(up,
      normal.clone().addScaledVector(radial, .14 + .39 * sin(phi)).normalize());
    work.bulb(tip, anther, radius * .032, radius * (kind === 3 ? .132 : .051),
      kind === 2 ? 0x392931 : 0xf3b627, 3, 5, true);
    if (kind === 3) {
      // 番紅花中央的花柱分成三道彎曲、帶紅橙色的柱頭。
      work.grid(9, 2, 0, 0xce3010, (t, s) => {
        const width = .009 + .012 * t ** 3 - .018 * t ** 11;
        const height = (.78 + .091 * sin(phi * 4)) * t - .059 * t ** 9;
        const p = base.clone().addScaledVector(normal, radius * height)
          .addScaledVector(radial, radius * (-.257 * t ** 4 + .01 * s * s * t))
          .addScaledVector(across, radius * (.046 * sin(5 * t) + s * width));
        return [p, .55 + .82 * t];
      });
    }
  }
}

// 同一組種子決定莖的著生、花心位置和傾角。遠近兩級改變採樣密度，保持每一朵的顏色和位置。
export function wildflowers(kind, variation = 0, level = 0) {
  const base = 621179 + 1931 * variation + 13457 * kind;
  const work = tissue(level < 0);
  const near = level <= 0;
  const far = level === 2;
  const heads = [];
  for (let i = 0; i < 8; i += 1) {
    const rng = seeded(base + 297143 * i);
    const a = golden * i + rng() * .69;
    const length = .15 + .224 * rng();
    const h = .54 + .48 * rng() - .25 * length;
    const bend = (rng() - .5) * .13;
    const normal = axis(a + rng() * 1.87 - .93, .67 + 1.85 * rng()).normalize();
    const opening = i === 7 ? .09 : i === 4 ? .55 : .78 + .21 * rng();
    const path = (t) => {
      const p = axis(a).multiplyScalar(length * (.29 + .71 * t * t));
      p.y = h * t - .017;
      return p.addScaledVector(side(a), bend * sin(t * PI * 1.25));
    };
    const head = path(1);
    heads.push([...head.toArray(), opening]);
    if (far) {
      work.grid(1, 1, 0, 0x849052, (t, s) => [path(t).addScaledVector(side(a), s * .009), .7]);
    } else {
      const crocus = kind === 3;
      work.stalk(path, crocus ? .0056 : .0047, crocus ? 0x889549 : 0x647637, near ? 6 : 3, near ? 5 : 3);
      const form = seeded(base + i * 43131);
      for (let j = 0; j < 4; j += 1) {
        const direction = a + j * golden + .81 * form();
        if (crocus) {
          work.leaf(path(.019), direction, h * (.62 + form() * .55), .095 + .17 * form(),
            .005 + .007 * form(), .067 + .16 * form(), form() * 2 - 1,
            choose(rng, crocusBlades), 1.32, near, true, kind);
        } else {
          const t = kind === 2 ? .51 + .14 * form() : .12 + .135 * j + .083 * form();
          const length = (.095 + .073 * form()) * (1.37 - t);
          const width = leafWidths[kind] * (.75 + .48 * form());
          work.leaf(path(t), direction, length * (.62 + .67 * form()), length, width,
            length * (.36 + .31 * form()), 1.43 * (form() - .5),
            choose(rng, greens[kind]), .95 * (1 + t), near, false, kind);
        }
      }
    }
    blossom(work, kind, head, normal, opening, seeded(base + i * 1867), level);
  }
  if (!far) {
    const rng = seeded(base + 330);
    for (let i = 0; i < (near ? 39 : 18); i += 1) {
      const a = i * golden;
      const width = kind === 3 ? .006 + .006 * rng() : .018 + .025 * rng();
      const rise = .26 + .37 * rng();
      work.leaf(axis(a).multiplyScalar(.17 * rng()), a + .5 * rng(), rise,
        .08 + rng() * .24, width, .11 + .054 * sin(2 * a), .84 * sin(a),
        choose(rng, kind === 3 ? crocusBlades : greens[kind]), 1.22, near, true, kind);
    }
  }
  const geo = work.finish();
  geo.userData.blooms = heads;
  return geo;
}

// 禾本科的穎片收尖成芒；薰衣草小花則以短管向外張開，下唇稍微下垂。
function spikelet(work, p, angle, rise, color, tuft, near) {
  const radial = axis(angle);
  const lateral = side(angle);
  const scale = (.79 + .23 * sin(7 * angle)) * (1.13 - .36 * rise);
  const start = tuft ? .014 : .009;
  const reach = tuft ? .014 : .026;
  const lip = tuft ? .036 : .023;
  if (tuft) {
    work.grid(near ? 3 : 2, near ? 5 : 3, 3, color, (t, s) => {
      const r = .0047 * (.09 + sin(t * PI));
      const point = p.clone().addScaledVector(radial, scale * (reach * t + r * cos(PI * s)))
        .addScaledVector(lateral, r * sin(PI * s));
      point.y += scale * (lip * t - r * cos(PI * s));
      return [point, .43 + .77 * t];
    });
  } else {
    // The lowest florets flare first. The upper ones still close around the bud.
    // Ten points around the rim resolve the five lobes. Using fewer rows on
    // narrow leaves keeps the triangle count below the previous plant model.
    const open = THREE.MathUtils.smoothstep(1 - rise + .18 * sin(4.1 * angle), .12, .71);
    work.grid(2, near ? 10 : 3, 2, color, (t, s) => {
      const a = PI * s;
      const fold = cos(a);
      // Roll the upper lip back and let three lower lobes unfurl below
      // it. The throat remains round at every opening angle.
      const flare = open * t ** 2.8;
      const lower = .5 + .5 * fold;
      const lobes = cos(5 * a) * .5 + .5;
      const bowl = .0032 + .0023 * sin(PI * t) + .0005 * t;
      const r = (bowl + flare * (.0049 + .0029 * lobes)) * scale;
      const rim = .0027 * lobes * t ** 5;
      const run = reach * t * (.76 + .24 * open) + flare * (.0058 * lower + rim);
      const point = p.clone().addScaledVector(radial, scale * run + .68 * r * fold)
        .addScaledVector(lateral, r * sin(a) * (1. + .13 * lower));
      point.y += scale * (lip * (t - .26 * flare) + rim - .0048 * flare * lower) - .69 * r * fold;
      return [point, .48 + .34 * t + (.35 + .29 * lobes) * flare];
    }, 4);
  }
  if (!near) return;
  work.grid(tuft ? 2 : 1, 1, tuft ? 3 : 1, tuft ? 0xe1bc76 : 0x686548, (t, s) => {
    const k = tuft ? .89 + 1.31 * t : .5 * t;
    const point = p.clone().addScaledVector(radial, scale * reach * k + t * start)
      .addScaledVector(lateral, .007 * (tuft ? .22 : 1) * s * (1 - .94 * t));
    point.y += scale * lip * k;
    return [point, .64 + .46 * t];
  });
}

// 低矮芳香草本、銀綠葉薰衣草、灌木及乾穗禾草混植。不同分支由自己的種子決定節距和顏色。
export function undergrowth(kind, level = 0) {
  const near = level <= 0;
  const work = tissue(level < 0);
  const tuft = kind === 3;
  const count = tuft ? (near ? 104 : 51) : 12;
  for (let i = 0; i < count; i += 1) {
    const rng = seeded(5477 * (kind + 1) + i * 970673);
    const a = i * golden + rng() * .91;
    const distance = .08 + .33 * sqrt(rng());
    const length = (.72 + .46 * rng()) * (1.07 - .77 * distance);
    const color = choose(rng, greens[kind]);
    const flex = rng() * .89;
    const reach = .16 + .43 * rng();
    if (tuft && i > 4) {
      const root = axis(a).multiplyScalar(.57 * distance);
      work.leaf(root, a + .54 * rng(), length * .91, reach * .57, .006 + rng() * .011,
        reach * .69, flex, color, .74 + .51 * rng(), near, true);
      continue;
    }
    const path = (t) => {
      const p = axis(a).multiplyScalar(distance * (.34 + .72 * t + .083 * sin(t * PI)));
      p.y = t * length - .022;
      return p.addScaledVector(side(a), .086 * flex * t * sin(5 * t));
    };
    const spike = tuft || (kind === 1 && i % 3 !== 0);
    work.stalk(path, spike ? .0037 : .0062, tuft ? 0xaa914c : 0x727039, near ? 6 : 4, near ? 5 : 3);
    const leaves = tuft ? 2 : 13;
    for (let j = 0; j < leaves; j += 1) {
      const t = (.095 + .88 * (j + .51 * rng()) / leaves) * (spike ? .8 : 1);
      const phi = j * golden + a + .46 * rng();
      const span = (.082 + rng() * .094) * (1.29 - .53 * t);
      const w = [.033, .01, .026, .006][kind];
      const tone = (.93 + .57 * t) * (.72 + .61 * rng());
      const fold = 1.33 * (rng() - .5);
      work.leaf(path(t), phi, span * (.61 + .65 * t), span, w * (.77 + .33 * rng()),
        span * (.54 - t * .18), fold, choose(rng, greens[kind]), tone, near);
    }
    if (!spike) {
      work.leaf(path(.998), a, .096, .044, .017, .026, flex, color, 1.26, near);
    }
    if (spike) {
      const n = near || !tuft ? 13 : 6;
      for (let j = 0; j < n; j += 1) {
        const flower = tuft ? 0xc6a663 : choose(rng, [0x735989, 0x9a77ae, 0xb295c1]);
        if (!near && !tuft && (j === 0 || j % 2)) continue;
        const t = tuft ? j / n : (Math.floor(j / 3) * 3 + .61 * sin(8.31 * j + a)) / n;
        const a1 = tuft ? j * golden + a : j * tau / 3 + a + Math.floor(j / 3) * golden;
        const p = path(.828 + .175 * t);
        spikelet(work, p, a1, t, flower, tuft, near);
      }
    }
  }
  return work.finish();
}

// 綠籬從頂面探出的枝條沿外緣下垂，深淺不同的葉片朝向光線。
export function overhang(level = 0) {
  const work = tissue(level < 0);
  const rng = seeded(332815);
  const near = level <= 0;
  for (let i = 0; i < 11; i += 1) {
    const x = (i / 10 - .5) * .38;
    const height = .11 + .19 * rng();
    const reach = .146 + .118 * rng();
    const turn = (rng() - .5) * .39;
    const drop = i % 4 ? height + .19 + .34 * rng() : .04;
    const wave = sin(i * 7.18);
    const path = (t) => vector(x + turn * t + .045 * sin(t * 7 + i),
      height * t - drop * t ** 1.91 + .026 * sin(9.5 * t + i) * t,
      -.18 + reach * 1.51 * (1 - (1 - t) ** 3.2) + .043 * sin(8 * t + i) * t);
    work.stalk(path, .0045, 0x6b6c36, near ? 6 : 3, 3);
    for (let j = 0; j < 10; j += 1) {
      const t = (j + .69 * rng()) / 10;
      const a = (j % 2 ? 1 : -1) * (.31 + 1.14 * rng()) + .19 * wave;
      const length = (.062 + .083 * rng()) * (1.12 - .28 * t ** 3);
      const green = choose(rng, greens[i % 3]);
      const tilt = .043 + .11 * rng() - t * .077 + .031 * wave;
      const tone = (.79 + .49 * rng()) * (1.36 - .29 * t);
      const yaw = sin(2.7 * i + j * 1.3);
      const sag = .023 + t * (.068 + wave * .033);
      work.leaf(path(t), a, tilt, length, .022 + .023 * rng(), sag, yaw * 1.22, green, tone, near);
    }
  }
  if (near) {
    // Cover the exposed crest between the two trailing faces. Rosettes
    // share a root and a local light level; older outer leaves lie flat
    // against the hedge while the smaller central ones push through.
    const shoots = seeded(429371);
    const leaves = [0x5f7334, 0x70803f, 0x647737, 0x425929, 0x839053];
    for (let i = 0; i < 9; i += 1) {
      const root = vector((shoots() - .5) * .34, -.004, -.12 - .39 * shoots());
      const tint = .67 + .62 * shoots();
      const yaw = i * golden;
      const size = .045 + .058 * shoots();
      for (let j = 0; j < 6; j += 1) {
        const outward = axis(yaw + j * golden);
        const lateral = side(yaw + j * golden);
        const length = size * (1.18 - .12 * j) * (.77 + .49 * shoots());
        const curl = .49 + shoots() * .48;
        const age = j === 0 && shoots() < .33;
        const color = age ? 0x987039 : choose(shoots, leaves);
        const sag = age ? .07 : .17 + .061 * j;
        work.grid(4, 2, 1, color, (t, s) => {
          const width = .26 * (.025 + sin(PI * t ** .92));
          const p = root.clone().addScaledVector(outward, length * t)
            .addScaledVector(lateral, length * (width * s + t * t * .13 * sin(yaw)));
          p.y += length * (sag * t + width * (curl - s * s * .53 + s * .41 * sin(j)));
          return [p, tint * (.4 + .54 * t + .22 * (1 - s * s))];
        });
      }
    }
  }
  return work.finish();
}
