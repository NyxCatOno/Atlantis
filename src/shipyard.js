import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';
import blockLibrary from './chamfer.js';
import rigTextile from './auxiliaryRig.js';
import rigging from './sailTrim.js';
import fishingTackle from './fishingTackle.js';
import steeringOar, { steeringAxis } from './steeringOar.js';
import { steeringLine } from './steeringLine.js';
import { bowBitts, cargoSeal, stemCap } from './merchantFittings.js';
import amphora from './amphora.js';
import { finish } from './marineFinish.js';

export { billow, riggingMaterials } from './marineFinish.js';

const { PI, sin, cos, abs } = Math;
const sides = [-1, 1];
const point = (p) => new THREE.Vector3(...p);
const brass = 0xc38d3b;
const tar = 0x251b15;
const ash = 0x896042;
const twine = 0xb29265;
const plankBlock = blockLibrary();
function plank(width, height, depth) {
  const board = plankBlock(width, height, depth, .008).clone();
  return board.scale(width, height, depth);
}

const lapis = 0x1e4f57;
const profiles = [
  [0x983c23, .96, 1], [0x164751, 1.09, 1.04],
  [0x5e2419, .8, .88], [0x2c474e, .83, 1.155],
];

export function vesselSize(type) {
  const [, beam, length] = profiles[type];
  return { half: 1.83 * beam, long: 7.22 * length };
}

function skin(nx, ny, position) {
  const vertices = [];
  const faces = [];
  const uv = [];
  for (let y = 0; y <= ny; y += 1) {
    for (let x = 0; x <= nx; x += 1) {
      const u = x / nx;
      const v = y / ny;
      vertices.push(...position(u, v));
      uv.push(u, v);
      const j = y * (nx + 1) + x;
      if (x * y) faces.push(j, j - 1, j - nx - 2, j, j - nx - 2, j - nx - 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

// 船首朝 +Z。剖面從龍骨翻至舷緣，頭尾提高；板條各有自己的色差和搭接陰影。
export default function shipyard(type, materials, detailed, docked = false, outfitted = false, far = false) {
  const [paint] = profiles[type];
  const parts = [];
  const fixtures = new THREE.Group();
  const rng = seeded(982 + type * 47);
  const { long, half } = vesselSize(type);
  const freighter = type !== 3 || (docked && !outfitted);
  const merchant = type === 0 || type === 1;
  const hasStay = (side) => type !== 1 || side === -1;
  // 近景只有踏板記錄載貨類型。座板、帆桁和貨架不套用腳邊的濕痕。
  const boardKind = type === 2 ? finish.fishingDeck : freighter ? finish.cargoDeck : finish.deck;
  function stain(g, color, strength = 1) {
    const values = new Float32Array(g.attributes.position.count * 3);
    const c = new THREE.Color(color).multiplyScalar(strength);
    for (let i = 0; i < values.length; i += 3) c.toArray(values, i);
    g.setAttribute('color', new THREE.BufferAttribute(values, 3));
    return g;
  }
  function add(g, color, tone, kind = finish.timber) {
    const surface = new Uint8Array(g.attributes.position.count);
    surface.fill(color === brass ? finish.bronze : kind);
    g.setAttribute('boatFinish', new THREE.BufferAttribute(surface, 1));
    parts.push(stain(g, color, tone));
    return g;
  }
  // 搓股的節距隨纜徑變化。閉環取完整周期，首尾不會突變。
  function lay(length, radius, loop = false) {
    const turns = length / Math.max(.012, 2.56 * radius);
    return (loop ? Math.max(1, Math.round(turns)) : turns) / 34;
  }
  function rope(nodes, thickness, color, n = 10, facets = 5, kind = finish.timber) {
    const path = new THREE.CatmullRomCurve3(nodes.map(point));
    const tube = new THREE.TubeGeometry(path, n, thickness, facets);
    if (kind === finish.rope) {
      const { uv } = tube.attributes;
      const length = lay(path.getLength(), thickness);
      for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) * length);
    }
    return add(tube, color, 1, kind);
  }
  function rod(a, b, radius, color, taper = .92, kind = finish.mast) {
    const v = point(b).sub(point(a));
    const shape = new THREE.CylinderGeometry(radius * taper, radius, v.length(), detailed ? 10 : far ? 4 : 5);
    if (kind === finish.rope) {
      const { uv } = shape.attributes;
      const length = lay(v.length(), radius);
      for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getY(i) * length, uv.getX(i));
    }
    shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()));
    const c = point(a).lerp(point(b), .5);
    return add(shape.translate(c.x, c.y, c.z), color, 1, kind);
  }
  function bead(p, scale, color) {
    const small = scale[0] < .05;
    add(new THREE.SphereGeometry(1, small ? 7 : 14, small ? 5 : 10).scale(...scale).translate(...p), color);
  }
  function binding(x, y, z, radius, cord = .012, color = twine) {
    const ring = new THREE.TorusGeometry(radius, cord, 5, 18);
    const { uv } = ring.attributes;
    const pitch = lay(2 * PI * radius, cord, true);
    for (let i = 0; i < uv.count; i += 1) uv.setX(i, uv.getX(i) * pitch);
    add(ring.rotateX(PI / 2).translate(x, y, z), color, 1, finish.rope);
  }
  const frame = (u, t, s, seam = 0) => {
    const width = half * Math.max(.008, 1 - u * u) ** .665;
    const flare = .038 + .948 * sin(t * 1.68);
    const sheer = (.74 + .174 * u) * u ** 4;
    return [s * (flare * width + seam), -1.04 + 2.26 * t + sheer * (.56 + .52 * t),
      u * long * (.904 + .096 * t)];
  };
  const support = (side) => frame(-.654, 1, side);
  if (!detailed && !docked) {
    fixtures.userData.oars = [-1, 1].map((s) => steeringAxis(s, half, long, support(s)));
  }
  // 補齊龍骨與左右外板之間的縫，接縫位置一致，厚薄由板面中間的微拱控制。
  const cuts = detailed ? 50 : far ? 6 : 17;
  add(skin(cuts, 1, (u, v) => frame(u * 2 - 1, 0, v * 2 - 1)), tar);
  if (detailed) {
    if (merchant) bowBitts({ type, long, add, plank, rod, rope, binding });
    if (!docked) {
      fixtures.userData.steering = true;
      steeringLine({ half, long, support, rope });
    }
    const keel = Array.from({ length: 26 }, (_, i) => frame(i / 12.5 - 1, 0, 0));
    rope(keel, .092, 0x44352a, 26, 7);
  }
  for (const s of sides) {
    // 遠距保留相同的著色舷板和瀝青縫寬，其餘十二道板合併為四段。
    const boundaries = detailed ? Array.from({ length: 15 }, (_, j) => j)
      : far ? [0, 6, 12, 14] : [0, 3, 6, 9, 12, 13, 14];
    const layers = boundaries.length - 1;
    add(skin(1, detailed ? 28 : far ? 2 : 4, (u, v) => frame(s, v, 2 * u - 1)), tar);
    for (let i = 0; i < layers; i += 1) {
      const top = i === layers - 1;
      const color = top ? paint : i === layers - 2 ? tar : boundaries[i] < 6 ? 0x463024 : 0x8b5131;
      add(skin(cuts, detailed ? 2 : 1, (u, v) => (
        frame(u * 2 - 1, (boundaries[i] + v * (boundaries[i + 1] - boundaries[i])) / 14, s, .031 * v * (1 - v))
      )), color, .74 + .39 * rng(), top ? finish.strake : finish.hull);
    }
    const line = (t, offset, y) => Array.from({ length: 29 }, (_, i) => {
      const p = frame(i / 14 - 1, t, s, offset);
      p[1] += y;
      return p;
    });
    if (!far) rope(line(1, 0, .015), .085, 0x502e21, detailed ? 46 : 16, 7);
    if (detailed) {
      for (const [t, size, color] of [[.65,.044,tar], [.812,.047,paint], [.87,.023,brass], [.99,.028,brass]]) {
        const rails = line(t, .036, 0);
        if (t === .812 || t === .87) {
          // 護眼的兩條嵌帶在船首順著眼眶分開。
          for (let i = 21; i <= 28; i += 1) {
            const u = i / 14 - 1;
            const relief = 1 - THREE.MathUtils.smoothstep(abs(u - .798), .043, .189);
            rails[i] = frame(u, t + relief * (t === .812 ? -.119 : .092), s, .031);
          }
        }
        rope(rails, size, color, 46, 5, color === paint ? finish.wale : finish.timber);
      }
      for (let i = -13; i <= 13; i += 1) {
        const u = i / 14;
        const post = frame(u, 1, s, -.074);
        const foot = frame(u, .75, s, -.063);
        rod(foot, post, .051, 0x5a3b28);
        if (abs(u - .798) > .139) bead(frame(u, .919, s, .019), [.018, .031, .031], brass);
        if (i % 3 === 0) rod(post, [post[0], post[1] + .255, post[2]], .052, tar);
      }
      // 船首護眼的三層嵌材沿船殼彎曲。
      for (const [w, h, gap, tint] of [[.073,.116,.045,tar],[.069,.098,.051,0xeee0bc],
        [.031,.089,.062,lapis],[.019,.058,.074,tar],[.006,.021,.08,0xffefc2]]) {
        add(skin(34, 3, (u, v) => frame(.798 + w * cos(2 * PI * u) * v,
          .826 + h * sin(2 * PI * u) * v, s, gap)), tint, 1, finish.eye);
      }
    }
    // 兩端的彎木與舵槳。
    const stem = [frame(s, 0, 0), frame(s, .38, 0),
      frame(s, .83, 0), [0, 2.26, s * (long + .073)], [0, 2.63, s * (long - .31)],
      [0, 2.47, s * (long - .63)]];
    if (merchant) stem.splice(5, 0, [0, 2.484, s * (long - .512)]);
    rope(stem, .135, paint, detailed ? 39 : far ? 5 : 15, detailed ? 10 : far ? 4 : 6, finish.wale);
    if (detailed) {
      rope(stem.map(([, y, z]) => [.119, y, z]), .025, brass, 39);
      rope(stem.map(([, y, z]) => [-.119, y, z]), .025, brass, 39);
      if (merchant) stemCap(s, long, hasStay(s), { add, skin, rope, rod });
      else bead(stem[5], [.152,.16,.159], brass);
    }
    if (!far) steeringOar(s, half, long, support(s), detailed, { add, rod, rope, skin, plank });
  }
  add(skin(cuts, far ? 1 : 2, (u, v) => frame(u * 2 - 1, .758, .956 * (v * 2 - 1))), 0x39251a);
  if (detailed) {
    for (let k = -12; k <= 12; k += 1) {
      const z = k * long * .066;
      // 甲板板端依兩道相鄰肋骨中較窄者收短，避免穿出舷板。
      const span = (abs(z) / long + .033) / .95;
      const w = half * (1 - span ** 2) ** .7;
      const y = .704 + .49 * (z / long) ** 4;
      const depth = long * .065;
      const board = plank(w * 1.77, .074, depth);
      const stud = w * .81;
      // 踏板專用的負 U 記錄釘位。V 跨過倒角仍按實際板寬連續，讓捻縫跟住板緣。
      const { position, uv } = board.attributes;
      for (let i = 0; i < position.count; i += 1) {
        uv.setXY(i, -stud, position.getZ(i) / depth + .5);
      }
      add(board.translate(0, y, z), ash, .8 + rng() * .29, boardKind);
      for (const s of sides) {
        const iron = new THREE.CylinderGeometry(.013, .02, .004, 9);
        add(iron.rotateY(k * 1.73 * s).translate(s * stud, y + .0385, z), 0x584939, 1, finish.iron);
      }
    }
    for (const z of [-3.73, 2.32, 3.77]) {
      const span = half * Math.min(.698, .96 * (1 - ((abs(z) + .221) / long) ** 2) ** .72);
      add(plank(span * 2, .098, .435).translate(0, 1.158, z), ash, 1, finish.deck);
      for (const s of sides) {
        const x = s * (span - .098);
        add(new THREE.BoxGeometry(.091,.39,.26).translate(x,.925,z), 0x583e2c, 1, finish.mast);
        rod([x,1.2,z],[x,1.215,z],.024,brass);
      }
    }
    if (type === 2) {
      fishingTackle({ add, rod, rope, bead, skin, plank, binding, frame, half, long });
    } else if (freighter) {
      // 木槽和腰索固定罐腳，頸部以軟木、繩結封口。
      for (const s of sides) {
        const x = s * .844;
        for (const d of sides) {
          add(plank(.062,.163,1.69).translate(x + d * .157,.819,-1.72), 0x61442c);
          add(plank(.398,.178,.068).translate(x,.82,-1.72 + d * .82),
            0x735234, 1, finish.deck);
        }
        for (const d of [-1, 1]) {
          const u = x + d * .232;
          rope([[x, .861, -2.51], [u, 1.114, -2.34], [u, 1.098, -1.75],
            [u, 1.107, -1.1], [x, .861, -.93]], .015, twine, 12, 5, finish.rope);
        }
      }
      for (let j = -1; j <= 1; j += 1) {
        for (const s of sides) {
          const x = s * .844;
          const z = -1.72 + .56 * j;
          const tone = .68 + .43 * rng();
          add(amphora(x, z, sin(.84 * s + j * 2.2 + type)), 0xb76a40, tone, finish.clay);
          for (const d of sides) {
            rope([[x+d*.058,1.408,z], [x+d*.106,1.424,z], [x+d*.191,1.417,z+.009*s],
              [x+d*.218,1.386,z+.008*s], [x+d*.215,1.334,z], [x+d*.176,1.259,z]],
            .022, 0xb76a40, 14, 9, finish.handle);
          }
          const cork = new THREE.CylinderGeometry(.061,.056,.061,24);
          add(cork.translate(x,1.485,z), 0x865633, tone, finish.stopper);
          if (merchant) cargoSeal(x, z, { rope, skin, add });
          binding(x,1.45,z,.071,.0085);
          binding(x,1.434,z,.072,.009);
        }
      }
      for (let j = 0; j < 5; j += 1) {
        binding(-.78 + .018 * sin(j * 2), .76 + j * .041, .53, .29 + .014 * sin(j), .022);
      }
      rope([[-.496,.925,.55],[-.44,.762,.78],[-.54,.761,.927],[-.874,.76,1.004]],
        .021, twine, 15, 6, finish.rope);
    }
  }
  const height = type === 2 ? 6.3 : 7.41;
  const w = type === 2 ? 3.01 : 3.92;
  const trim = rigging(height, docked);
  rod([0,.3,.12], [0,height+.4,.12], .158, ash, .49);
  trim.tag(rod([-w - .35, height, .28], [w + .35, height, .28], .077, tar, .92, finish.deck));
  if (detailed) {
    rod([0,.69,.12],[0,.91,.12],.229,0x543922);
    rod([0,.87,.12],[0,.928,.12],.217,0x735538,1,finish.iron);
    for (let i = 0; i < 5; i += 1) binding(0, .964 + i * .032, .12, .157, .016);
    for (let i = -6; i <= 6; i += 1) {
      const radius = docked ? .131 : .1;
      const loop = new THREE.TorusGeometry(radius,docked ? .017 : .012,6,22);
      const { uv } = loop.attributes;
      const pitch = lay(2 * PI * radius, docked ? .017 : .012, true);
      for (let j = 0; j < uv.count; j += 1) uv.setX(j, uv.getX(j) * pitch);
      const at = w*i/6;
      trim.tag(add(loop.rotateY(PI / 2).translate(at, height - .028, .292), twine, 1, finish.rope));
      if (docked) {
        const drop = height - .11 + .018*sin(i*1.3);
        rope([[at-.036,drop+.04,.402],[at,drop+.022,.426],[at+.029,drop+.004,.403],
          [at+.003,drop-.014,.394],[at-.022,drop+.008,.42],[at+.008,drop+.01,.441]],
        .015, twine, 18, 6, finish.rope);
        rope([[at+.009,drop+.01,.436],[at+.02,drop-.044,.424],[at+.066,drop-.109,.393],
          [at+.062+.038*cos(i*4),drop-.17-.043*sin(i*3),.396]],
        .011, twine, 10, 6, finish.rope);
      }
    }
  }
  // 泊船將帆束在桁上。每道綁索之間自然下垂，輪廓跟著褶層改變。
  const cloth = (u, v) => {
    if (docked) {
      const loop = 2 * PI * v;
      const sag = abs(sin(PI * u * 12));
      const crease = loop*10 + 1.22*sin(31*u+cos(loop*3)) + .57*cos(65*u+loop);
      const ridge = .016*cos(crease) + .007*cos(loop*6+u*81);
      const loose = (.043+.013*cos(17*u))*sag;
      const radius = .119+loose+ridge*sag;
      return [w*(2*u-1),height-.028+radius*cos(loop)-loose*1.55,
        .292+radius*sin(loop)+.016*sag];
    }
    const x = u * 2 - 1;
    const loose = sin(PI * v);
    const tension = .76 + .24 * (1 - x * x);
    const hem = height - (type === 3 ? 4.72 : 2.98);
    const twist = .68 * sin(v * 4 + x * 6) + .31 * cos(u * 27 + 2 * v);
    // 兩角受斜下方的帆腳索牽拉，放射形的皺褶向帆心逐漸展平。
    const edge = 1 - abs(x);
    const tensionFold = .071 * sin(41 * (v - edge * .86) + 1.69 * sin(13 * edge + v))
      * Math.exp(-3.93 * edge - 4.5 * v) * (1 - Math.exp(-15 * (v + edge)));
    // Cloth sags between the thirteen yard lashings. Below each attachment
    // the load fans out on the bias and the short folds lose amplitude.
    const top = 1 - v;
    const head = sin(12 * PI * u) ** 2;
    const gather = .5 - .5 * cos(24 * PI * u + top * (6 * x + 1.8 * twist));
    const droop = (.046 + .014 * sin(29 * u + type)) * head * Math.exp(-8 * top);
    const fan = .078 * (gather - .4) * Math.exp(-5 * top) * (1 - Math.exp(-22 * top));
    const pocket = .088 * sin(8.4 * u + type) * sin(PI * v + x * .7) * loose;
    const clew = (1 - Math.exp(-11 * (v + edge))) * Math.exp(-2.98 * edge - 3.25 * v);
    const diagonal = .124 * clew * sin(17.1 * v - 9.3 * edge + .82 * twist);
    const ripple = (.044 * sin(24 * PI * u + twist) + .021 * cos(35 * PI * u - v * 1.8)
      + tensionFold) * (.93 - .47 * v);
    return [x * w * (1 - .13 * top ** 2 + .018 * loose) + .058 * sin(type + 5 * v) * loose,
      height - .046 - hem * top + (.186 - .38 * x * x + .021 * cos(24 * PI * u)) * top
        - droop + .052 * sin(u * 9 + 3 * v) * top * edge,
      .32 + 1.09 * loose * tension + ripple + pocket + diagonal + fan
        + top * .31 + .017 * sin(49 * PI * u + .19) * loose];
  };
  const textile = docked ? skin(detailed ? 168 : far ? 8 : 36, detailed ? 64 : far ? 4 : 8, cloth)
    : skin(detailed ? 96 : far ? 5 : 16, detailed ? 36 : far ? 3 : 5, cloth);
  if (docked) {
    const { uv } = textile.attributes;
    // y 在第二格表示收帆，讓陽光深度與彩色通道都略過風壓。
    for (let j = 0; j < uv.count; j += 1) uv.setY(j, uv.getY(j)+2);
  }
  const sails = docked && !outfitted ? textile : rigTextile(type, textile, {
    detailed, rod, rope, frame, skin, bead, long, height,
  });
  trim.attach(sails);
  const fabric = new THREE.Mesh(sails, materials.sail);
  fabric.receiveShadow = true;
  fixtures.add(fabric);
  if (!far) for (const s of sides) {
    const x = (s + 1) / 2;
    const corner = cloth(x, docked ? .5 : 0);
    const knot = frame(-3.1 / long, 1, s);
    trim.tag(rope([corner, knot], .024, twine, 3, 5, finish.rope), corner, knot);
    if (hasStay(s)) {
      const end = merchant ? [0, 2.766, s * (long - .31)] : [0, 2.02, s * long];
      rope([[0, height + .343, .12], end], .026, 0x493524, 3, 5, finish.rope);
    }
    const endPin = [s * w, height, .28];
    const anchor = frame(-.48, 1, s);
    trim.tag(rope([endPin, anchor], .019, 0x59432b, 3, 5, finish.rope), endPin, anchor);
    if (detailed) {
      if (!docked && merchant) {
        const [cx, cy, cz] = corner;
        const loop = new THREE.TorusGeometry(.067, .011, 6, 24);
        trim.tag(add(loop.rotateY(s * .31).translate(cx - .036 * s, cy + .041, cz), brass), corner);
        const end = point(knot).sub(point(corner)).normalize();
        const across = new THREE.Vector3(1, 0, 0).cross(end).normalize();
        const around = end.clone().cross(across);
        const splice = Array.from({ length: 51 }, (_, j) => {
          const a = j * PI / 5;
          return point(corner).addScaledVector(end, .092 + j * .0018)
            .addScaledVector(across, .029 * cos(a)).addScaledVector(around, .029 * sin(a)).toArray();
        });
        trim.tag(rope(splice, .0095, 0x745234, 64, 5, finish.rope), corner, knot);
      }
      const ends = [];
      for (let j = 0; j < 4; j += 1) {
        const foot = frame((-.58 * j - .61) / long, 1, s);
        rod([s*.036,height+.18,.12], foot, .018, 0x57402e, .91, finish.rope);
        ends.push(point(foot));
        bead(foot, [.047,.074,.046], 0x67442b);
      }
      const head = point([s*.036,height+.18,.12]);
      for (let j = 0; j < 13; j += 1) {
        const a = .94 - j*.052;
        rod(head.clone().lerp(ends[0],a).toArray(),head.clone().lerp(ends[3],a).toArray(),
          .012,twine,1,finish.rope);
      }
      if (docked) continue;
      for (let j = s === 1 ? 1 : 0; j < 5; j += 1) {
        const x0 = .5 + .125 * s * j;
        trim.tag(rope(Array.from({ length: 37 }, (_, k) => {
          const [a, b, c] = cloth(x0, k / 36);
          return [a, b, c + .021];
        }), .014, twine, 36, 5, finish.rope));
      }
    }
  }
  const hull = new THREE.Mesh(mergeGeometries(parts), materials.planks);
  trim.attach(hull.geometry, parts);
  hull.receiveShadow = true;
  fixtures.add(hull);
  return fixtures;
}
