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

export default function roofTerrace(b) {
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
    b.add('limestone', sill, u, y, v, turn);
    b.add('wood', lid, u, y, v, turn);
    b.add('bronze', straps, u, y, v, turn);
    if (random() < .68) b.add('ochreJar', jars, x, y, z + .34, random() * 6.28);
  }
  return { deck, furnish };
}
