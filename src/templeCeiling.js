import { inlay } from './acroteria.js';
import * as THREE from 'three';

// 大殿原有的柱身、格梁、菱形木板和圓形金飾均保留。
// 扇貝、棕櫚葉、浪紋與鏨花是為這座殿設計的紋樣。
const { PI, cos, sin, sqrt } = Math;
const TAU = 2 * PI;
const QUARTER = PI / 2;
const sides = [-1, 1];
const columnPitch = 10.91;
const pitches = [.5, 1.5, 2.5].map((n) => n * columnPitch);
const bay = 94 / 15;

// 將同一件鑄飾的各道剖面放進同一張網格。亮邊、褪色處和積銅綠的凹線
// 由剖面插值，表面的錘痕、反光和殿內的天光沿用原有材質。
function casting(draw) {
  const pos = [];
  const tint = [];
  const faces = [];
  function sheet(m, n, sample, reverse = false) {
    const start = pos.length / 3;
    for (let i = 0; i <= m; i += 1) {
      for (let j = 0; j <= n; j += 1) {
        const [x, y, z, tone, verdigris = 0] = sample(i / m, j / n, i, j);
        pos.push(x, y, z);
        tint.push(tone * (1 - .81 * verdigris), tone, tone * (1 + verdigris * 1.69));
        if (i === m || j === n) continue;
        const a = start + i * (n + 1) + j;
        const b = a + n + 1;
        if (reverse) faces.push(a, a + 1, b, b, a + 1, b + 1);
        else faces.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  function turn(profile, count = 40) {
    sheet(profile.length - 1, count, (_, t, row) => {
      const [r, y, shade, patina] = profile[row];
      return [r * cos(TAU * t), y, r * sin(TAU * t), shade, patina];
    });
  }
  // 木框的截面連續轉過四個斜接角，各邊保持獨立的稜線。
  function frame(profile, angle = 0) {
    for (let k = 0; k < 4; k += 1) {
      const a = k * QUARTER + angle;
      sheet(profile.length - 1, 1, (_, u, row) => {
        const [r, y, shade, patina] = profile[row];
        const d = r * (2 * u - 1);
        return [r * cos(a) - d * sin(a), y, r * sin(a) + d * cos(a), shade, patina];
      });
    }
  }
  draw(sheet, turn, frame);
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  mesh.setIndex(faces);
  mesh.computeVertexNormals();
  mesh.userData.detailDistance = 90;
  return mesh;
}

function metal(b, name, surface) {
  const source = b.mats[name];
  const material = source.clone();
  material.vertexColors = true;
  material.name = '殿內雕飾';
  material.roughness = surface;
  material.onBeforeCompile = source.onBeforeCompile;
  return material;
}

// 每塊藻井的外緣為逐層斜收的銅包木線板，中央補菱形窄壓條。
function coffers() {
  return casting((sheet, turn, frame) => {
    frame([
      [1.69, .265, .28], [1.716, .222, .64], [1.744, .215, 1.02],
      [1.768, .221, .62], [1.788, .242, .31, .51], [1.836, .226, .45],
      [1.912, .105, .78], [1.927, .034, .35], [1.968, .023, .56],
      [1.975, -.014, .87], [2.006, -.024, 1.12], [2.053, -.021, .53],
    ]);
    frame([
      [1.134, .131, .45], [1.145, .096, .88], [1.171, .085, 1.24],
      [1.196, .104, .66], [1.216, .145, .18, .74], [1.254, .146, .66],
      [1.31, .196, .46],
    ], PI / 4);
  });
}

// 花瓣由花心向外展開，兩層尖瓣略微錯開，凹面中留一條微凸的中肋。
function rosette(lobes) {
  return casting((sheet, turn) => {
    turn([
      [0, -.188, .89], [.064, -.183, 1.24], [.108, -.162, .86],
      [.139, -.107, .55], [.155, -.095, .29, .54], [.183, -.111, .77],
      [.209, -.116, 1.14], [.236, -.091, .89], [.243, -.04, .42],
    ], 24);
    turn([
      [.218, -.039, .25, .64], [.393, -.027, .41], [.431, -.038, .83],
      [.474, -.016, 1.03], [.509, .039, .51], [.594, .116, .34],
    ], 24);
    const fan = lobes === 8;
    for (let j = 0; j < lobes; j += 1) {
      const start = TAU * j / lobes;
      const length = (fan ? .986 : .886) + .025 * cos(j * 2.74);
      sheet(9, 6, (q, u) => {
        const t = .5 - .5 * cos(PI * q);
        const v = u * 2 - 1;
        const open = sin(PI * t) ** .54;
        const r = .204 + (length - .204) * t;
        const angle = start + PI / lobes * (v * open + .15 * sin(2 * PI * t));
        const shoulder = (1 - v * v) * open;
        const fold = Math.exp(-v * v * 39) * open;
        const h = -.057 + .187 * THREE.MathUtils.smoothstep(r, .469, .827)
          - .071 * shoulder - .047 * fold;
        const shade = .408 + .48 * shoulder + .377 * fold;
        return [r * cos(angle), h, r * sin(angle), shade, .29 * v * v];
      });
      // 內層短瓣在金盤下緣收口，露出暗色的銅底。
      sheet(4, 4, (t, u) => {
        const r = .206 + .347 * t;
        const v = u * 2 - 1;
        const open = sin(PI * t) ** .51;
        const a = start + PI / lobes * (1 + v * open * .58);
        const crest = open * (1 - Math.abs(v));
        const y = -.068 + .102 * t - .087 * crest;
        return [r * cos(a), y, r * sin(a), .50 + crest * .72, .31 * v * v];
      });
    }
  });
}

// 四隅的葉片較低，暗面只保留葉脈與銅邊。
function spandrels() {
  return casting((sheet) => {
    for (let k = 0; k < 4; k += 1) {
      for (let j = -2; j <= 2; j += 1) {
        const a = QUARTER * k + PI / 4;
        const length = .784 - .098 * Math.abs(j);
        sheet(4, 4, (t, u) => {
          const v = u * 2 - 1;
          const open = sin(PI * t) ** .48;
          const pivot = a + j * (.279 + .116 * t);
          const r = length * t;
          const d = (.009 + .108 * open) * v;
          const crest = open * (1 - Math.abs(v));
          return [
            1.535 * cos(a) + r * cos(pivot) - d * sin(pivot), .262 - .058 * crest,
            1.535 * sin(a) + r * sin(pivot) + d * cos(pivot), .44 + .64 * crest, .28,
          ];
        });
      }
    }
  });
}

// 橫梁邊緣加圓角的銅包條，交接處露出一圈方榫扣與半球鉚頭。
function bronzeRib() {
  return casting((sheet) => {
    const profile = [
      [-.041, .012, .29], [-.034, -.019, .39], [-.023, -.033, .71],
      [-.002, -.042, 1.07], [.024, -.033, .63], [.047, .02, .27],
    ];
    sheet(1, profile.length - 1, (t, _, row, j) => {
      const [z, y, shade] = profile[j];
      return [(t - .5) * 26.87, y, z, shade];
    });
  });
}

function crossing() {
  return casting((sheet, turn, frame) => {
    turn([[0, -.112, 1.18], [.041, -.096, 1.04], [.072, -.064, .82], [.083, -.044, .41]], 10);
    frame([
      [.043, -.04, .39], [.12, -.057, .79], [.146, -.048, .44],
      [.169, -.03, .89], [.202, -.026, 1.09], [.245, -.014, .55],
      [.25, .072, .45], [.212, .129, .33],
    ]);
  });
}

function ceiling(b, metals) {
  const frame = coffers();
  const panel = inlay(b);
  const leaves = spandrels();
  const lotus = rosette(8);
  const daisy = rosette(12);
  const edge = bronzeRib();
  const clamp = crossing();
  const y = 17.27;
  for (let row = -7; row <= 7; row += 1) {
    for (let i = -2; i <= 2; i += 1) {
      if (Math.abs(i) === 2 && pitches.some((p) => Math.abs(p - Math.abs(row * 4.5)) < 2.2)) continue;
      b.add(metals.bronze, clamp, i * 4.5, 17.124, row * 4.5);
    }
    for (const s of sides) {
      b.add(metals.bronze, edge, 0, 17.216, row * 4.5 + .129 * s);
    }
  }
  for (let row = 0; row < 14; row += 1) {
    const z = (row - 6.5) * 4.5;
    for (const s of sides) {
      for (let col = 0; col < 3; col += 1) {
        const x = s * (2.25 + 4.5 * col);
        // 邊井若正下方已有柱頭，避免在石板裡再鑄一朵花。
        if (col === 2 && pitches.some((p) => Math.abs(p - Math.abs(z)) < 2.7)) {
          if (pitches.every((p) => Math.abs(p - Math.abs(z)) > 2.25)) {
            b.add(metals.bronze, lotus, x, y, z, PI / 8);
          }
          continue;
        }
        panel(x, y, z);
        b.add(metals.bronze, frame, x, y, z);
        const large = col === 0 && (row === 3 || row === 4 || row === 9 || row === 10);
        if (col === 0) b.add(metals.bronze, leaves, x, y, z);
        const flower = (large || col === 1) ? daisy : lotus;
        const tone = col === 0 ? metals.gold : metals.bronze;
        b.add(tone, flower, x, y, z, row * .07 + PI / 8);
      }
    }
  }
}

// 內柱柱頭的鐘形曲線依舊柱頂下窄上寬的斜面展開。
// 二十四枚蛋鏢飾各自承接一道柱槽，鏢尖和蛋形之間有陰線。
function echinus() {
  return casting((sheet, turn) => {
    turn([
      [1.286, .211, .41], [1.354, .254, .82], [1.374, .303, 1.1],
      [1.424, .306, .68], [1.542, .418, .37], [1.714, .603, .31],
      [1.792, .741, .48], [1.829, .814, .26],
      [1.859, .837, .66], [1.864, .875, 1.1],
    ], 72);
    for (let j = 0; j < 24; j += 1) {
      const base = j * TAU / 24;
      sheet(8, 8, (t, u) => {
        const v = u * 2 - 1;
        const bulb = sin(PI * t) ** .54;
        const a = base + v * .119 * (.16 + .87 * sin(PI * t * .785) ** .56);
        const lip = Math.exp(-((Math.abs(v) - .79) ** 2) * 190);
        const round = Math.max(0, 1 - v * v * 1.91);
        const r = 1.414 + .409 * t + bulb * (.061 + .124 * round + .039 * lip);
        const y = .31 + .515 * t - .059 * round * bulb;
        const tone = .275 + .73 * round + .48 * lip;
        return [r * cos(a), y, r * sin(a), tone, .46 * (1 - round)];
      });
    }
  });
}

function neck() {
  return casting((sheet, turn, frame) => {
    turn([
      [1.197, -.594, .41], [1.233, -.55, .89], [1.224, -.518, .68],
      [1.242, -.484, .29, .69], [1.231, -.395, .59],
      [1.278, -.372, .83], [1.284, -.331, 1.14], [1.258, -.313, .47],
    ], 48);
    turn([
      [1.236, .036, .43], [1.292, .081, .78], [1.299, .149, .37],
      [1.362, .165, .96], [1.369, .222, 1.16], [1.348, .245, .64],
    ], 48);
    turn([
      [1.772, .778, .26], [1.848, .782, .74], [1.885, .809, 1.23],
      [1.875, .845, .69], [1.847, .875, .46],
    ], 72);
    turn([
      [1.827, .979, .38], [1.944, 1.002, .71], [1.978, 1.066, 1.23],
    ], 64);
    for (let j = 0; j < 24; j += 1) {
      const base = (j + .5) * TAU / 24;
      sheet(6, 4, (t, u) => {
        const v = u * 2 - 1;
        const a = base + v * (.011 + .029 * sin(t * PI) + .022 * t);
        const height = (1 - Math.abs(v)) * sin(t * PI);
        const r = 1.381 + .46 * t + .132 * sin(PI * t) + height * .068;
        return [r * cos(a), .264 + .572 * t, r * sin(a), .47 + height * .72];
      });
      // 頸飾的銅舌沿凹槽伸向柱身，葉片短於上方蛋鏢。
      sheet(5, 4, (t, u) => {
        const v = u * 2 - 1;
        const a = base + v * (.001 + .077 * sin(t * PI * .77) ** .64);
        const ridge = (1 - Math.abs(v)) * sin(t * PI);
        const r = 1.192 + .06 * t + .043 * ridge;
        return [r * cos(a), -.866 + .393 * t, r * sin(a), .33 + .59 * ridge];
      });
    }
    frame([
      [1.89, 1.056, .36], [1.963, 1.004, .68], [2.023, 1.006, 1.02],
      [2.047, 1.033, .82], [2.042, 1.074, .41], [1.982, 1.106, .61],
    ]);
    frame([
      [1.98, 1.152, .52], [2.046, 1.189, .87], [2.071, 1.245, .64],
      [2.061, 1.325, .29, .68], [2.089, 1.388, 1.1], [2.062, 1.427, .66],
      [1.988, 1.478, .53],
    ]);
    // 石板四角朝下雕出的葉束。貼著內圈起頭，避免切入銀色柱身。
    for (let k = 0; k < 4; k += 1) {
      const mid = k * QUARTER + PI / 4;
      for (let j = -2; j <= 2; j += 1) {
        const a = mid + .503 * j;
        sheet(5, 4, (t, u) => {
          const r = t * (.67 - .085 * Math.abs(j));
          const v = (2 * u - 1);
          const swell = sin(PI * t) ** .5;
          const d = v * (.014 + .096 * swell);
          const rib = (1 - Math.abs(v)) * swell;
          return [1.942 * cos(mid) + r * cos(a) - d * sin(a), 1.046 - .083 * rib,
            1.942 * sin(mid) + r * sin(a) + d * cos(a), .51 + .62 * rib];
        });
      }
    }
  });
}

function capitals(b, metals) {
  const silver = echinus();
  const grooves = neck();
  for (const s of sides) {
    for (let i = 0; i < 6; i += 1) {
      const z = (i - 2.5) * columnPitch;
      b.add(metals.silver, silver, s * 10.5, 16, z);
      b.add(metals.gold, grooves, s * 10.5, 16, z);
    }
  }
}

// 以起伏截面沿曲線推進，讓波卷的脊線與兩側凹痕各自接光。
function volute(sign = 1) {
  const arc = new THREE.CatmullRomCurve3([
    [-.526, -.211], [-.311, -.176], [-.145, -.074], [.018, .105],
    [.129, .189], [.262, .216], [.392, .174], [.454, .057], [.435, -.053],
    [.353, -.125], [.239, -.117], [.171, -.049], [.18, .039], [.251, .083],
    [.31, .062], [.317, .01], [.271, -.009],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  return casting((sheet) => {
    sheet(30, 4, (t, u) => {
      const dir = arc.getTangent(t);
      const p = arc.getPoint(t);
      const w = .061 + .033 * sin(TAU * t) - .033 * t;
      const d = (2 * u - 1) * w;
      const h = sin(PI * u);
      return [sign * (p.x - d * dir.y), p.y + d * dir.x, -.006 + .079 * h, .33 + .68 * h, .37 * (1 - h)];
    }, sign < 0);
    sheet(9, 4, (t, u) => {
      const h = sin(PI * t) ** .64;
      const d = sin(PI * u);
      return [
        sign * (-.333 + .468 * t), -.224 + .071 * t + u * .135 * h,
        -.004 + .055 * d * h, .34 + .536 * h * d,
      ];
    }, sign < 0);
  });
}

function shell(small = false) {
  return casting((sheet) => {
    // 扇貝兩端在鉸合處收窄。每道放射肋的弧度和邊緣都分開塑形。
    sheet(small ? 7 : 14, 13 * (small ? 4 : 6), (t, u) => {
      const a = (u * 2 - 1) * 1.158;
      const rib = .5 - .5 * cos(TAU * u * 13);
      const lobe = .042 * rib + .017 * cos(6 * a);
      const r = .044 + t * (.907 - .201 * a * a + lobe);
      const arch = sin(PI * t) ** .635;
      const crown = arch * (1 - .544 * a * a);
      const height = .244 * crown + .079 * rib * sqrt(t) + .047 * t;
      const lip = THREE.MathUtils.smoothstep(t, .862, 1);
      return [r * sin(a), r * cos(a) - .432, height,
        .406 + rib * .437 + .25 * crown + lip * .141, .52 * (1 - rib) * (1 - t)];
    }, true);
    for (const s of sides) {
      sheet(6, 4, (t, u) => {
        const h = sin(PI * u) * sin(PI * t);
        return [s * (.38 * t + .025), -.432 - .041 * t + .198 * u * t, .03 + .094 * h, .61 + .5 * h];
      }, s < 0);
    }
  });
}

// 跌澀的檐部由整段木條轉折，凹槽用深色的銅片包覆。
// 局部座標的 +Z 始終朝殿內，讓側牆與門楣的轉角連續。
function ledge() {
  const line = [
    [-.556, -.267, .35], [-.532, .038, .73], [-.501, .085, 1.03],
    [-.462, .092, .71], [-.431, .063, .55], [-.411, .043, .38],
    [-.38, .049, .73], [-.343, .029, .46], [-.325, -.01, .28, .43],
    [.294, -.015, .35], [.312, .075, .59], [.342, .104, 1.02],
    [.382, .096, .78], [.421, .056, .38], [.482, .172, .95],
    [.526, .178, .78], [.56, .137, .46], [.58, -.045, .33],
  ];
  return casting((sheet) => {
    sheet(1, line.length - 1, (t, _, row, j) => {
      const [y, z, shade, patina] = line[j];
      return [t - .5, y, z, shade, patina];
    });
  });
}

// 內門兩翼用同一組葉脈，葉軸的曲率依距離中心遠近而變。
function palm() {
  return casting((sheet) => {
    for (let i = -6; i <= 6; i += 1) {
      const rank = Math.abs(i) / 6;
      const width = .168 + .11 * (1 - rank);
      sheet(14, 8, (t, u) => {
        const v = u * 2 - 1;
        const open = sin(PI * t) ** .49;
        const angle = i * (.238 - .132 * t + .022 * cos(PI * t));
        const dist = (5.74 - 3.14 * rank ** 1.745) * t;
        const d = v * width * open * (.51 + .87 * t);
        const vein = Math.exp(-v * v * 37);
        const bend = (1 - v * v) * open;
        const z = .17 * bend + .068 * vein * open - .007;
        return [
          dist * sin(angle) + d * cos(angle), dist * cos(angle) - d * sin(angle) - .68 * rank * rank * t,
          z, .288 + .53 * bend + .325 * vein, .47 * (1 - bend),
        ];
      }, true);
    }
  });
}

function frieze(b, metals) {
  const wave = volute();
  const opposite = volute(-1);
  const leaves = palm();
  const crest = shell();
  const seals = shell(true);
  const moulding = ledge();
  function crown(width, count) {
    const pitch = width / count;
    b.add(metals.bronze, moulding, 0, 16.702, 0, 0, 0, 0, width);
    for (let j = 0; j < count; j += 1) {
      const x = (j - (count - 1) / 2) * pitch;
      b.add(metals.gold, wave, x, 16.697, .008, 0, 0, 0, pitch * .977, 1.052, .87);
    }
  }

  function panel(k) {
    b.group(k * 9.808, 0, 0, 0, () => {
      b.detailBox('teal', 0, 9.429, .036, 5.263, 11.682, .218);
      for (const side of sides) {
        b.detailBox('bronze', side * 2.616, 9.42, .158, .187, 11.705, .142);
        b.detailBox('gold', side * 2.452, 9.42, .155, .054, 11.411, .056);
        b.detailBox('bronze', 0, 9.42 + side * 5.82, .152, 5.371, .181, .175);
        b.detailBox('gold', 0, 9.42 + side * 5.637, .157, 4.916, .048, .047);
        b.add(metals.gold, side < 0 ? opposite : wave, side * 1.036,
          7.764, .168, 0, 0, 0, 1.94, 2.423, 1.605);
      }
      b.add(metals.gold, leaves, 0, 8.061, .147);
      b.add(metals.bronze, leaves, 0, 7.285, .151, 0, 0, PI, .517, .581, .783);
      b.cyl('bronze', 0, 7.671, .269, .411, .474, .254, 28, 0, QUARTER);
      b.cyl('gold', 0, 7.671, .411, .345, .375, .117, 28, 0, QUARTER);
      b.cyl('teal', 0, 7.671, .49, .238, .288, .106, 24, 0, QUARTER);
    });
  }

  function trim(k) {
    // 門楣的兩根邊柱僅貼著既有牆面，與門扇之間留有空隙。
    const jamb = k * 5.315;
    b.detailBox('marble', jamb, 7.026, .031, 1.265, 11.898, .544);
    b.detailBox('bronze', jamb, 6.969, .308, 1.024, 11.702, .113);
    for (const side of sides) {
      b.detailBox('gold', jamb + .451 * side, 6.959, .387, .046, 11.735, .087);
    }
    b.detailBox('marble', jamb, .259, .094, 1.502, .462, .786);
    b.detailBox('bronze', jamb, .79, .072, 1.368, .683, .651);
    b.detailBox('gold', jamb, 1.151, .087, 1.404, .131, .662);
    b.detailBox('bronze', jamb, 12.799, .124, 1.467, .496, .658);
    b.add(metals.gold, moulding, jamb, 12.813, .474, 0, 0, 0, 1.506, .464, .498);
    b.detailBox('dark', k * 9.87, 1.158, .037, 7.986, 2.288, .475);
    b.detailBox('gold', k * 9.87, 2.391, .051, 8.02, .186, .51);
  }

  for (const s of sides) {
    b.group(s * 13.548, 0, 0, -s * QUARTER, () => {
      crown(67.5, 54);
      for (let i = -5; i <= 5; i += 1) {
        const x = i * bay;
        b.add(metals.bronze, moulding, x, 15.917, .083, 0, 0, 0, 1.91, .57, .76);
        b.add(metals.gold, seals, x, 15.917, .091, 0, 0, 0, .401, .376, .39);
        for (const k of sides) {
          b.detailBox('gold', x + k * .723, 15.907, .128, .102, .107, .061, 0, 0, PI / 4);
        }
      }
    });
    b.group(0, 0, s * 33.873, s < 0 ? 0 : PI, () => {
      // 內門楣沿兩側回折，保留門檻、門扇與光線的淨空。
      b.detailBox('bronze', 0, 16.731, .055, 27.46, .857, .575);
      b.group(0, 0, .352, 0, () => crown(27.4, 22));
      b.detailBox('wood', 0, 17.385, .177, 27.46, .285, .934);
      b.detailBox('gold', 0, 17.264, .406, 27.14, .083, .531);
      b.detailBox('bronze', 0, 13.383, .177, 12.13, .689, .596);
      b.detailBox('gold', 0, 13.744, .241, 12.23, .092, .582);
      b.detailBox('teal', 0, 14.747, .039, 12.102, 1.937, .387);
      b.detailBox('bronze', 0, 15.773, .139, 12.41, .224, .53);
      b.detailBox('gold', 0, 15.913, .209, 12.63, .104, .525);
      b.add(metals.gold, crest, 0, 14.69, .241, 0, 0, 0, 1.72, 1.706, 1.04);
      b.add(metals.bronze, moulding, 0, 13.371, .499, 0, 0, 0, 12.05, .614, .866);
      for (const k of sides) {
        const scroll = k < 0 ? opposite : wave;
        for (let j = -1; j <= 1; j += 1) {
          b.add(metals.gold, scroll, k * 3.62 + j * 1.384, 14.693, .241, 0, 0, 0, 1.346, 2.046, 1.74);
        }
        panel(k);
        trim(k);
        b.detailBox('bronze', k * 5.66, 14.695, .212, .128, 1.857, .192);
        b.detailBox('gold', k * 5.78, 14.695, .207, .068, 1.861, .203);
        for (let j = 0; j < 8; j += 1) {
          b.detailBox('marble', k * (j + .5) * .749, 16.045, .101, .372, .179, .387);
        }
      }
    });
  }
}

export default function templeCeiling(b) {
  const metals = {
    gold: metal(b, 'gold', .335),
    bronze: metal(b, 'bronze', .408),
    silver: metal(b, 'silver', .33),
  };
  b.group(0, 51, -21, 0, () => {
    ceiling(b, metals);
    capitals(b, metals);
    frieze(b, metals);
  });
}
