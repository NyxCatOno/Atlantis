import { registerTexture } from './textureBudget.js';
import * as THREE from 'three';
import { Figure, sides } from './peopleMesh.js';
import { costume, garment, sandals, textileGLSL } from './chiton.js';
import { uniforms, relief, scatter } from './dermis.js';
import coiffure from './coiffure.js';
import { grasp } from './basketGrip.js';
import streetSandals from './streetSandals.js';

// MakeHuman hm08，CC0 1.0。僅保留成年角色的頭頸、前後臂和膝下等外露部位，
// 依眼窩、肩肘及膝踝參照點改為行人的中立姿態，左右肢體共用半邊的資料。
// https://www.makehumancommunity.org/mpfb/faq/build_other_chargen.html
export function outlines(data, sculpt, shade) {
  let start = 0;
  const part = () => {
    const [count, indices] = new Uint16Array(data, start, 2);
    start += 4;
    const points = new Uint16Array(data, start, count * 10);
    start += count * 20;
    const order = new Uint16Array(data, start, indices);
    start += indices * 2;
    return { points, order };
  };
  const shapes = Array.from({ length: 6 }, () => {
    const [eye, top] = new Float32Array(data, start, 2);
    start += 8;
    return { eye, top, face: part(), leg: part(), arm: part() };
  });
  if (!sculpt) return shapes;
  // 每輪存六種頭型，各頂點 XYZ 相對位移的單位為 0.2 mm。
  const stride = shapes.reduce((sum, { face }) => sum + (face.points.length / 10) * 3, 0);
  if (sculpt.byteLength !== stride * 8) throw new Error('Invalid portrait data');
  let offset = 0;
  shapes.forEach(({ face }) => {
    const count = (face.points.length / 10) * 3;
    face.blends = Array.from({ length: 8 }, (_, index) => (
      new Int8Array(sculpt, stride * index + offset, count)
    ));
    offset += count;
  });
  if (shade) {
    let startAt = 0;
    for (let i = 0; i < 66; i += 1) {
      const { type } = costume(i % 48, i >= 48);
      const { face } = shapes[type];
      const count = face.points.length / 10;
      face.shadows ??= new Map();
      face.shadows.set(i, new Uint8Array(shade, startAt, count));
      startAt += count;
    }
    if (startAt !== shade.byteLength) throw new Error('Invalid portrait illumination');
  }
  return shapes;
}

function material(atlas) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.83, side: THREE.DoubleSide,
  });
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  registerTexture(atlas);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.skinMap = { value: atlas };
    shader.uniforms.swatches = { value: complexion };
    const varyings = 'varying vec3 vCloth; varying vec3 vMask;\n';
    shader.vertexShader = varyings + 'attribute float surface;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vCloth = position + vec3(0.,dress.y,0.);
        vMask = vec3(uv, surface);
      `);
    shader.fragmentShader = varyings + uniforms
      + shader.fragmentShader
        .replace('#include <lights_physical_fragment>', relief + textileGLSL + '\n#include <lights_physical_fragment>')
        .replace('#include <opaque_fragment>', scatter + '\n#include <opaque_fragment>');
  };
  return m;
}

async function portraitData(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status})`);
  return response.arrayBuffer();
}

export async function portraits() {
  const [skin, data, sculpt, shade] = await Promise.all([
    new THREE.TextureLoader().loadAsync(new URL('./complexions.webp', import.meta.url).href),
    portraitData(new URL('./people.bin', import.meta.url)),
    portraitData(new URL('./visages.bin', import.meta.url)),
    portraitData(new URL('./portraitShade.bin', import.meta.url)),
  ]);
  return { forms: outlines(data, sculpt, shade), material: material(skin) };
}

const sources = [0, 1, 2, 1, 3, 1];
const complexion = [0xe9b99c, 0xefc3a5, 0xf0b994, 0xdaaf91].map((c) => new THREE.Color(c));

export function skin(g, style, part, mirror = 0) {
  const { points, order } = part;
  const { type } = style;
  const delta = part.blends?.[Math.floor(style.seed / (style.passenger ? 3 : 6)) % 8];
  const occlusion = part.shadows?.get(style.seed + (style.passenger ? 48 : 0));
  const patch = sources[type];
  // 臉頸共用同一膚色。底圖校色改到片段取樣時處理，混合面不再插值兩種色域。
  const pigment = style.skin.clone();
  const first = g.positions.length / 3;
  const shift = mirror > 0 ? 5 : 0;
  for (let i = 0; i < points.length; i += 10) {
    let x = (points[i] / 25000 - 0.5) * (mirror || 1);
    let y = points[i + 1] / 25000 - 0.5;
    let depth = points[i + 2] / 25000 - 0.5;
    if (delta) {
      const j = (i / 10) * 3;
      x += delta[j] * 0.0002;
      y += delta[j + 1] * 0.0002;
      depth += delta[j + 2] * 0.0002;
    }
    let handShade = 1;
    if (part === style.grippingArm && mirror === 1 && y < .814) {
      [x, y, depth, handShade] = grasp(x, y, depth);
    } else if (!style.driver && mirror && y < 0.766 && y > 0.61 && Math.abs(x) > 0.17) {
      const arc = (0.766 - y) * (8.1 + 2.7 * Math.sin(77 * depth + style.seed));
      x -= mirror * 0.058 * (1 - Math.cos(arc));
      y += 0.058 * (arc - Math.sin(arc));
    }
    const neck = !mirror ? THREE.MathUtils.smoothstep(y, 1.43, 1.486) : 1;
    const z = depth * (0.64 + 0.36 * neck);
    const bone = [points[i + 3] + shift, points[i + 4] + shift, points[i + 5] / 65535];
    const u = points[i + 7] / 32765 - 1;
    const v = points[i + 8] / 32765 - 1;
    const face = u >= 0;
    const cover = occlusion ? occlusion[i / 10] / 255 : 0;
    const k = (points[i + 6] / 40000) * (1 - 0.749 * cover) * handShade;
    const texU = face ? (Math.min(.9999, u) + patch) * .25 : 0;
    g.vertex(x * (0.69 + 0.31 * neck), y, z, face ? pigment : style.skin, bone, k, texU, face ? v : 0, face ? 3 : 0);
  }
  for (let j = 0; j < order.length; j += 3) {
    // 半身裁切時殘留的對側腋下碎面不能隨手臂移動。
    if (mirror && (points[order[j] * 10] < 12500 || points[order[j + 1] * 10] < 12500
      || points[order[j + 2] * 10] < 12500)) continue;
    const a = order[j] + first;
    const b1 = order[j + 1] + first;
    const c = order[j + 2] + first;
    g.indices.push(a, mirror < 0 ? c : b1, mirror < 0 ? b1 : c);
  }
}

export function portrait(g, style, forms) {
  const shape = forms[style.type];
  skin(g, style, shape.face);
  coiffure(g, style, shape);
}

export function citizenBody(style, forms) {
  const g = new Figure(true);
  const shape = forms[style.type];
  portrait(g, style, forms);
  let sole;
  sides.forEach((s, i) => {
    skin(g, style.basket ? { ...style, grippingArm: shape.arm } : style, shape.arm, s);
    const first = g.positions.length;
    const start = g.indices.length;
    skin(g, style, shape.leg, s);
    if (style.passenger && !style.deck) sandals(g, s, 5 + i * 5);
    else sole = streetSandals(g, style, s, 5 + i * 5, first, start);
  });
  garment(g, style, false);
  const geometry = g.finish();
  if (sole) geometry.userData.sole = sole;
  return geometry;
}
