import * as THREE from 'three';
import { axle, coach, hitch } from './coachwork.js';
import { horse } from './steed.js';
import { passenger } from './passenger.js';
import { costume } from './chiton.js';
import { identity } from './identity.js';

const coats = [0x9e5432, 0x5c3828, 0xc0b6a3, 0x372821, 0xba8758, 0x7f4026]
  .map((color) => new THREE.Color(color));
const dapple = 'fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))';
const plates = new Map();

// 使用車上乘員同一組衣料、皮膚和頭髮染色，打包成四個可精確表示的 RGB 整數。
export function riderColors(seed, pair) {
  const style = costume(seed % 9, true);
  const looks = identity(seed * 71 + 109, style, !pair);
  const tint = (base, factor) => new THREE.Color(
    base.r * factor.x, base.g * factor.y, base.b * factor.z,
  ).getHex();
  return [tint(style.base, looks.base), tint(style.hair, looks.hair),
    tint(style.skin, looks.skin), tint(style.border, looks.trim)];
}

// 每件零件獨立簡化。各格內保留極點、其餘位置取平均，不改輪軸、足底或座面。
// 車輪只壓縮局部網格，旋轉時皆以輪心為基準。
function simplify(source, pitch, type) {
  const { position, color, craft, surface, normal } = source.attributes;
  const remap = new Uint32Array(position.count);
  const cells = new Map();
  const verts = [];
  const faces = [];
  const p = new THREE.Vector3();
  if (!source.boundingBox) source.computeBoundingBox();
  const { min, max } = source.boundingBox;
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i);
    // 馬腿與車輪比軀體細，橫向保留關節及輪圈內緣。
    const step = type === 1 && p.y < 0.853 && p.z > -0.98 ? pitch * 0.61 : pitch;
    const x = type === 4 ? Number(p.x > 0) : Math.round(p.x / step);
    // 皮帶貼著馬身、袖緣貼著手臂。跨材質合併會把皮帶的深色混成一大片。
    let sheet = 0;
    // 車欄、麻繩與布面分層，避免簡化車身時把貨色混成木色。
    if (type === 0) sheet = craft.getZ(i);
    if (type === 1) sheet = craft.getZ(i) === 1 ? 1 + Number(craft.getW(i) > 0) : 3;
    if (type === 3) sheet = surface.getX(i);
    const key = ((x * 256 + Math.round(p.y / pitch)) * 256 + Math.round(p.z / step)) * 16 + sheet;
    if (!cells.has(key)) {
      cells.set(key, verts.length);
      verts.push({
        center: new THREE.Vector3(), direction: new THREE.Vector3(),
        color: new THREE.Color(0, 0, 0), anchor: [], dye: 0, count: 0,
      });
    }
    const id = cells.get(key);
    const v = verts[id];
    v.count += 1;
    v.center.add(p);
    for (let j = 0; j < 3; j += 1) {
      const q = p.getComponent(j);
      if (q === min.getComponent(j) || q === max.getComponent(j)) v.anchor[j] = q;
    }
    v.direction.x += normal.getX(i);
    v.direction.y += normal.getY(i);
    v.direction.z += normal.getZ(i);
    v.color.r += color.getX(i);
    v.color.g += color.getY(i);
    v.color.b += color.getZ(i);
    if (type === 3) {
      const tag = surface.getX(i);
      if (tag) v.dye = tag === 4 ? 3 : tag;
    } else if (craft) v.dye += craft.getW(i);
    remap[i] = id;
  }
  verts.forEach((v) => {
    v.center.divideScalar(v.count);
    v.anchor.forEach((value, axis) => v.center.setComponent(axis, value));
    // 薄板兩面可能落在同一格，反向法線相消時不可將零向量送進 PBR。
    if (v.direction.lengthSq() < 1e-8) v.direction.set(0, 1, 0);
    else v.direction.normalize();
    v.color.multiplyScalar(1 / v.count);
    if (type !== 3) v.dye /= v.count;
  });
  const index = source.index.array;
  const seen = new Set();
  for (let i = 0; i < index.length; i += 3) {
    const a = remap[index[i]];
    const b = remap[index[i + 1]];
    const c = remap[index[i + 2]];
    if (a === b || b === c || c === a) continue;
    const lo = Math.min(a, b, c);
    const hi = Math.max(a, b, c);
    const id = (lo * verts.length + (a + b + c - hi - lo)) * verts.length + hi;
    if (!seen.has(id)) {
      faces.push(a, b, c);
      seen.add(id);
    }
  }
  return { verts, faces };
}

export function profile(variant, far) {
  const pair = variant === 3;
  const positions = [];
  const normals = [];
  const tones = [];
  const ids = [];
  const motion = [];
  function part(key, source, pitch, type, dx, dy, dz) {
    const name = key + far;
    if (!plates.has(name)) plates.set(name, simplify(source(), pitch, type));
    const { verts, faces } = plates.get(name);
    const base = positions.length / 3;
    verts.forEach(({ center, direction, color, dye }) => {
      positions.push(center.x + dx, center.y + dy, center.z + dz);
      normals.push(direction.x, direction.y, direction.z);
      tones.push(color.r, color.g, color.b);
      motion.push(type, dye);
    });
    faces.forEach((id) => ids.push(base + id));
  }
  part('cargo' + variant, () => coach(variant, false, true), far ? 0.208 : 0.105, 0, 0, 0, 0);
  const wheel = () => coach(variant, true, false);
  [-1, 1].forEach((s, i) => part('wheel' + pair, wheel, far ? 0.188 : 0.087,
    4 + i, 0.787 * s, axle(pair), 0));
  part('rider' + pair, () => passenger(0, pair ? 'driver' : 'seated').children.at(-1).geometry,
    far ? 0.184 : 0.072, 3, 0, pair ? 0.702 : 0.795, pair ? 0 : 0.252);
  (pair ? [-1, 1] : [0]).forEach((side, i) => part('horse', () => horse(true),
    far ? 0.259 : 0.108, i + 1, side * 0.489, 0, hitch(pair)));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
  geometry.setAttribute('body', new THREE.Float32BufferAttribute(motion, 2));
  geometry.setIndex(ids);
  return geometry;
}

// 兩層以互補像素交接。同一位置不混合半透明表面，保留原有深度和遮擋。
// 近景各材質原本的紋理與著色器仍獨立，所有零件共用本車的交接比例。
export function transition(group) {
  const blend = { value: 0 };
  const copies = new Map();
  group.traverse((object) => {
    if (!object.isMesh || object.material.transparent) return;
    const { material } = object;
    if (!copies.has(material)) {
      const copy = material.clone();
      copy.userData.zPrepass = false;
      copy.customProgramCacheKey = () => material.customProgramCacheKey() + '-team';
      copy.onBeforeCompile = (shader, renderer) => {
        material.onBeforeCompile(shader, renderer);
        shader.uniforms.dissolve = blend;
        shader.fragmentShader = 'uniform float dissolve;\n'
          + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          if (dissolve > 0. && ${dapple} < dissolve) discard;
        `);
      };
      copies.set(material, copy);
    }
    object.material = copies.get(material);
  });
  return blend;
}

export function herd(pair) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.71,
  });
  material.customProgramCacheKey = () => (pair ? 'trot' : 'walk');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.coats = { value: coats };
    shader.fragmentShader = 'varying float cover;\n'
      + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      if (cover < 1.) {
        float sampleTeam = ${dapple};
        if (cover > 0. ? sampleTeam >= cover : sampleTeam < -cover) discard;
      }
    `);
    shader.vertexShader = `
      attribute vec2 body;
      attribute vec4 gait, dyes;
      ${pair ? 'const vec2 corner = vec2(0.);' : 'attribute vec2 corner;'}
      uniform vec3 coats[6];
      varying float cover;
      vec3 decodeDye(float v) {
        vec3 srgb = mod(floor(v / vec3(65536., 256., 1.)), 256.) / 255.;
        return pow((srgb + .055) / 1.055, vec3(2.4));
      }
      ${shader.vertexShader}`.replace('#include <begin_vertex>', `
      cover = gait.w;
      vec3 transformed = position;
      if (body.x == 1. || body.x == 2.) {
        float horse = gait.x + 7. * (body.x - 1.);
        float cycle = ${pair ? '2.19' : '1.447'} + mod(horse, 5.) * .023;
        float t = fract(gait.y / cycle + .147 * horse + corner.x);
        float z = position.z - ${hitch(pair)};
        float x = position.x - ${pair ? '(body.x - 1.5) * .978' : '0.'};
        float rise = ${pair ? '.045' : '.015'} * cos(t * 12.56637 + .19);
        if (position.y < 1.28 && abs(z) > .21 && z > -.99 && abs(x) < .318) {
          float u = fract(t + step(0., x) * .5 + step(0., -z) * ${pair ? '.5' : '.235'});
          float stance = ${pair ? '.414' : '.601'};
          float swing = max(0., (u - stance) / (1. - stance));
          float reach = cycle * (.5 * stance - u + smoothstep(0., 1., swing));
          reach *= 1. - .25 * abs(corner.y);
          float weight = 1. - smoothstep(.045, 1.26, position.y);
          float lift = sin(3.141593 * swing);
          transformed.z += reach * weight;
          transformed.x += corner.y * weight * reach * (.71 + .26 * z);
          transformed.y += lift * lift * weight * ${pair ? '.253' : '.15'};
        } else if (position.y > 1.414 && z > .414) {
          float nod = .025 + ${pair ? '.043' : '.069'} * sin(t * 12.56637 - .4);
          float weight = smoothstep(1.689, 2.184, z * .69 + position.y);
          transformed.y -= weight * nod * (z - .45);
          transformed.z += weight * nod * (position.y - 1.35);
        } else if (z < -.98) {
          float swish = smoothstep(.862, 1.104, -z) * (1.38 - position.y);
          transformed.x += swish * (.131 * sin(t * 6.28318 + 1.) + .065 * sin(gait.y * 2.1));
          transformed.z -= swish * (.09 + .063 * sin(t * 6.28318 + .48));
        }
        transformed.x += corner.y * (.021 + .076 * z
          + .245 * max(0., z - .45) * smoothstep(1.3, 1.6, position.y));
        transformed.y += rise * smoothstep(.34, 1.27, position.y);
        vColor.rgb *= mix(vec3(1.), coats[int(mod(horse, 6.))], body.y);
      } else if (body.x == 3.) {
        float sway = position.y - ${pair ? '.702' : '.795'};
        transformed.x -= .018 * sin(gait.y * 4.4 + gait.x) * sway;
        transformed.z += .021 * sin(gait.y * 8.39 - .6) * sway;
        if (body.y == 1.) vColor.rgb = decodeDye(dyes.x);
        if (body.y == 2.) vColor.rgb = decodeDye(dyes.y);
        if (body.y == 3.) vColor.rgb = decodeDye(dyes.z);
        if (body.y == 5.) vColor.rgb = decodeDye(dyes.w);
      } else if (body.x >= 4.) {
        float wheel = ${axle(pair)};
        float angle = (gait.y - (body.x - 4.5) * 1.574 * gait.z) / wheel;
        vec2 hub = vec2(wheel, 0.);
        transformed.yz = hub + mat2(cos(angle), sin(angle), -sin(angle), cos(angle))
                            * (position.yz - hub);
      }
      `);
  };
  return material;
}
