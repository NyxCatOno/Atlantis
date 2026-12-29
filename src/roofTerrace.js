import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';

// 保留既有灰泥的掃描紋理、微法線和日夜照明。屋面另有補灰、積塵及排水帶。
// 邊距取自每戶原有的屋面尺寸，用公尺定寬，避免窄屋和寬屋的邊石比例不一。
function limeDeck(plaster) {
  const material = plaster.clone();
  material.name = 'roof terrace';
  material.color.setHex(0xd4b998);
  const compile = plaster.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      if (f.y>.98) {
        vec3 clay = vec3(.59,.415,.29);
        vec3 chalk = vec3(1.08,1.13,1.18);
        diffuseColor.rgb *= mix(clay,chalk,smoothstep(.03,1.,vSalt.x));
        if (range<450.) {
          float nearDeck = 1.-smoothstep(164.,450.,range);
          float broad = texture2D(weather,vStone.xz*.07+vSalt.xy).g;
          float chalking = smoothstep(.09,.35,broad + .32*speck);
          float grime = 1.-smoothstep(.35,1.23,edge+.4*chalking);
          float drain = 1.-smoothstep(.07,.16,abs(edge-.52));
          float mottling = clamp(.77+.35*chalking+.47*(dust-.15),.63,1.29);
          vec2 nearest = min(vMargin.xy,vMargin.zw);
          float along = nearest.x<nearest.y ? vMargin.y : vMargin.x;
          float seamGap = abs(fract(along*.81+vSalt.x)-.5);
          float joint = (1.-smoothstep(.01,.03,seamGap))*(1.-smoothstep(.38,.48,edge));
          joint *= 1.-smoothstep(14.,51.,range);
          diffuseColor.rgb *= mix(1.,mottling*(1.-.32*grime-.28*drain-.32*joint),nearDeck);
        }
      }
    `);
  };
  return material;
}

function linen(weave) {
  const material = weave.clone();
  const compile = weave.onBeforeCompile;
  material.name = 'terrace linen';
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    const varying = 'varying vec2 vSelvedge;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vSelvedge = position.xz;
    `);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float selvage = min(2.64-abs(vSelvedge.x), 2.-abs(vSelvedge.y));
      float band = 1.-smoothstep(.032,.056,abs(selvage-.088));
      float thread = 1.-smoothstep(.009,.016,abs(selvage-.188));
      vec3 madder = mix(vec3(.39,.105,.064),vec3(.049,.142,.197),step(.56,vSalt.y));
      float widthwise = abs(fract(vSelvedge.x*.758)-.5);
      float seamShadow = (1.-smoothstep(.005,.018,widthwise))*(1.-smoothstep(8.,27.,range));
      float pigment = (band+.82*thread)*(1.-smoothstep(40.,114.,range));
      diffuseColor.rgb *= mix(vec3(.83,.79,.67),madder,pigment)*(1.-.26*seamShadow);
    `);
  };
  return material;
}

function join(parts, range) {
  const geometry = mergeGeometries(parts);
  geometry.userData.detailDistance = range;
  return geometry;
}

const bar = (x, y, z, w, h, d, roll = 0) => new THREE.BoxGeometry(w, h, d)
  .rotateZ(roll).translate(x, y, z);
const signs = [-1, 1];

// 低緣留出泄水口，四角短邊止於長條內緣。
const rim = join([
  ...signs.map((s) => bar(s * .488, .136, 0, .019, .28, .991)),
  bar(0, .125, -.486, .957, .258, .019),
  bar(-.155, .13, .486, .647, .268, .019),
  bar(.337, .13, .486, .283, .268, .019),
], 214);

// 掀板蓋住通往露臺的梯孔。板材、橫閂、砌好的一圈檻石均在屋面以上。
const lid = join([
  ...Array.from({ length: 8 }, (_, i) => bar((i - 3.5) * .185, .254, 0, .18, .075, 2.12)),
  ...signs.map((s) => bar(0, .332, s * .76, 1.48, .09, .125)),
], 138);
const sill = join([bar(0, .107, 0, 1.63, .224, 2.24)], 138);
const straps = join([
  ...signs.flatMap((s) => [
    bar(s * .44, .301, -.934, .082, .026, .22),
    new THREE.CylinderGeometry(.033, .033, .16, 8).rotateZ(Math.PI / 2)
      .translate(s * .44, .284, -1.06),
  ]),
  bar(0, .294, .526, .14, .026, .124),
  new THREE.TorusGeometry(.087, .015, 6, 16).rotateX(1.39).translate(0, .323, .436),
], 62);

// 五根縱梁共同承托一張遮陽布。布面只在相鄰兩根梁之間下垂。
const frame = join([
  ...signs.flatMap((s) => [
    bar(0, 2.18, s * 1.47, 5.56, .2, .17),
    ...signs.flatMap((q) => [
      bar(q * 2.41, 1.04, s * 1.47, .167, 2.1, .167),
      bar(q * 2.08, 1.77, s * 1.47, .107, .94, .14, q * .79),
    ]),
  ]),
  ...[-2, -1, 0, 1, 2].map((n) => bar(n * 1.32, 2.35, 0, .112, .15, 3.83)),
  bar(0, .422, -1.19, 3.71, .093, .42),
  ...signs.map((s) => bar(1.49 * s, .19, -1.19, .175, .39, .36)),
], 214);
const awning = new THREE.BoxGeometry(5.28, .025, 4, 32, 1, 6);
const cloth = awning.attributes.position;
for (let i = 0; i < cloth.count; i += 1) {
  const x = cloth.getX(i);
  const z = cloth.getZ(i);
  const sag = (.131 + .021 * Math.sin(z * 4 + x)) * Math.sin(x * Math.PI / 1.32) ** 2;
  const fringe = Math.abs(z) > 1.99 ? .15 + .018 * Math.cos(11 * x) : 0;
  if (Math.abs(z) > 1 && !fringe) cloth.setZ(i, Math.sign(z) * 1.92);
  cloth.setY(i, cloth.getY(i) + 2.434 - sag - fringe);
}
awning.computeVertexNormals();
awning.userData.detailDistance = 214;

function ewer(x, z, size) {
  const shape = [[.185, 0], [.19, .09], [.343, .35], [.397, .6], [.346, .75],
    [.131, .857], [.128, .91], [.174, .955], [.163, 1], [.128, 1], [.098, .82], [0, .6]];
  return new THREE.LatheGeometry(shape.map(([r, y]) => new THREE.Vector2(r, y)), 12)
    .scale(size, size * 1.15, size).translate(x, 0, z);
}
const jars = join([ewer(-.5, .04, 1.01), ewer(.38, -.15, .782), ewer(.05, .56, .61)], 93);

function hatch(b, u, y, v, turn) {
  b.add('limestone', sill, u, y, v, turn);
  b.add('wood', lid, u, y, v, turn);
  b.add('bronze', straps, u, y, v, turn);
}

// 開口院保留通往中央的動線。單翼把梯口留在空側，雙翼則放在有頂的側廊。
// 露臺甕組成的平面半徑小於一公尺，依柱距收小，避開兩排木柱與矮牆。
export function courtFittings(b, { w, d, room, returns }) {
  const random = seeded(Math.round(room.d * 12401 + w * 57787 + room.h * 3541));
  const [main, secondary] = returns;
  const single = !secondary;
  const sign = Math.sign(main.x);
  const open = main.solid ? secondary : main;
  if (single) {
    const x = -sign * (w / 2 - 1.61 - random() * .66);
    hatch(b, x, 0, d / 2 - 2.12 - random() * .73, 0);
  } else if (secondary.w > 3.06 && secondary.d > 3.54) {
    hatch(b, secondary.x, 0, secondary.z, 0);
  }
  if (open && open !== secondary) {
    const scale = Math.min(.77 + random() * .53, open.w * .33, open.d * .36);
    const z = open.z + (random() - .5) * (open.d - 2.37 * scale);
    b.add('ochreJar', jars, open.x, 0, z, random() * 6.28, 0, 0, scale, scale, scale);
  } else if (single || w > 14) {
    const scale = .75 + .22 * random();
    const x = sign * (w / 2 - main.w - 1.47);
    b.add('ochreJar', jars, x, 0, d / 2 - 1.54, random() * 6.28, 0, 0, scale, scale, scale);
  }
}

// The back of a broad terrace can shelter a weaving or drying room. Keep
// a loggia open on the deck side and a clerestory in the two short walls.
// The heavy parts stay in the skyline when the small rails are culled.
const walls = mergeGeometries([
  bar(0, 1.42, -.475, .88, 2.84, .05),
  ...signs.flatMap((s) => [
    bar(s * .47, .695, -.0125, .06, 1.39, .975),
    bar(s * .47, 2.555, -.0125, .06, .57, .975),
    bar(s * .47, 1.83, -.328, .06, .88, .344),
    bar(s * .47, 1.83, .323, .06, .88, .286),
  ]),
]);
// A continuous plinth on the exposed sides keeps the lime course off the wet deck.
const plinth = mergeGeometries([
  bar(0, .168, -.498, 1.033, .346, .039),
  ...signs.map((s) => bar(s * .499, .168, -.001, .035, .346, .953)),
]);
const lintels = mergeGeometries([
  bar(0, .39, -.498, 1.027, .104, .031),
  bar(0, 2.791, -.5, 1.039, .111, .044),
  bar(0, 2.76, .449, 1.016, .233, .069),
  bar(0, 2.91, 0, 1.09, .166, 1.092),
  ...signs.flatMap((s) => [
    bar(s * .499, .39, -.002, .031, .104, .951),
    bar(s * .496, 2.791, -.006, .042, .111, .984),
    bar(s * .47, 1.38, 0, .082, .098, .4),
    bar(s * .47, 2.24, 0, .082, .112, .4),
    bar(s * .47, 1.81, .01, .038, .82, .019),
    bar(s * .18, 1.35, .448, .038, 2.72, .046),
  ]),
]);
const screen = join([
  ...Array.from({ length: 9 }, (_, i) => bar(.47, 1.49 + i * .082, .01, .058, .052, .35)),
  bar(0, .91, .45, .92, .116, .041),
  ...Array.from({ length: 13 }, (_, i) => bar((i - 6) * .065, .44, .45, .013, .88, .021)),
], 164);

export function loggiaPlan(w, d, side, random) {
  if (w < 13 || d < 13 || (w < 22 && random() > .32)) return null;
  const width = Math.min(w * .43, 5.77 + 2.39 * random());
  const depth = Math.min(d * .37, 4.72 + 1.95 * random());
  const x = -side * (w * .5 - width * .5 - 1.13 - random() * .89);
  const z = -d * .5 + depth * .5 + 1.07;
  return { x, z, width, depth };
}

export default function roofTerrace(b, roof) {
  const lime = limeDeck(b.mats.plaster);
  const linenCloth = linen(b.mats.cloth);
  const deck = (roof) => (roof === 'ashlar' ? lime : roof);

  // 原先已有亭、樓或花架的房屋不另設棚。偏向前側，讓出後方附翼的空間。
  // 各戶另以尺寸起種，不消耗街坊與行人的亂數。
  function furnish(w, d, y, parapet) {
    const random = seeded(Math.round(w * 32419 + d * 104729 + y * 1277));
    const side = random() < .5 ? -1 : 1;
    if (!parapet && random() < .74) {
      b.add('limestone', rim, 0, y, 0, Math.PI * Number(side > 0), 0, 0, w, .8 + random(), d);
    }
    if (w < 8.5 || d < 11.5) return;
    const length = Math.min(d - 7.65, 5.36);
    const span = Math.min(w * .403, 7.92);
    const x = side * (w * .5 - span * .5 - 1.23);
    const z = d * .5 - length * .5 - 1.41;
    if (w > 12 && (y > 11 || random() < .53)) {
      const scales = [span / 5.56, .91 + .24 * random(), length / 4];
      b.add('wood', frame, x, y, z, 0, 0, 0, ...scales);
      b.add(random() < .16 ? 'indigo' : linenCloth, awning, x, y, z, 0, 0, 0, ...scales);
    }
    const u = -side * (w * .5 - 2.11 - random() * 1.2);
    const v = d * (.19 + .12 * random());
    const turn = random() < .5 ? Math.PI * .5 : 0;
    hatch(b, u, y, v, turn);
    if (random() < .68) b.add('ochreJar', jars, x, y, z + .34, random() * 6.28);
    const room = loggiaPlan(w, d, side, random);
    if (room) {
      const scale = .94 + random() * .23;
      const place = (mat, part) => b.add(mat, part, room.x, y, room.z, 0,
        0, 0, room.width, scale, room.depth);
      place(random() < .25 ? 'red' : 'plaster', walls);
      place('ashlar', plinth);
      place('wood', lintels);
      place('wood', screen);
      roof(room.x, y + 2.984 * scale, room.z, 1.1 * room.width, 1.1 * room.depth,
        room.depth * (.153 + .127 * random()));
    }
  }
  return { deck, furnish };
}
