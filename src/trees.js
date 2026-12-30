import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';
import { bark, blade, dormantSpur, limb, rootFlare } from './botany.js';
import { canopy, leafLight, sprayMap } from './innerCanopy.js';
import { frondPattern } from './frondPattern.js';

const circle = Math.PI * 2;
const olives = new WeakMap();

// 細枝的底部藏在樹冠中，末端的鱗葉或披針形單葉構成外輪廓。
function frond(olive, rng) {
  const canvas = document.createElement('canvas');
  const size = 1024;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size - 5);
  ctx.scale(size / 384, size / 384);
  const pattern = frondPattern(ctx, size, olive ? 'olive' : 'cypress');
  const palette = olive
    ? ['#8e9a68', '#697e56', '#b2b898', '#566b45', '#788b5b', '#425e48']
    : ['#4d6f43', '#44704c', '#36583f', '#425f3c', '#70874b', '#809251'];

  function branch(length, depth, base = 0) {
    const bend = length * Math.sin(length * .93) * .075;
    const rise = length > 260 ? 0 : length * Math.sin(length * .62) * .27;
    ctx.lineWidth = depth * (olive ? .86 : .69);
    ctx.strokeStyle = olive ? '#695737' : '#435232';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(0, -length * .5, bend, -length);
    ctx.stroke();
    pattern.twig(-length, bend, ctx.lineWidth, base, rise);
    const count = olive ? 22 : 14;
    for (let i = 0; i < count; i += 1) {
      const t = i / count;
      ctx.save();
      const h = .045 + t * .94;
      ctx.translate(bend * h * h, -length * h);
      const opening = .45 + rng() * .85 - .23 * t;
      ctx.rotate((i % 2 === 0 ? 1 : -1) * opening * (!olive && depth === 1 ? .54 : 1));
      if (depth > 1) {
        const len = length * (0.33 + (rng() * 0.2)) * (1.2 - (0.95 * t * t));
        // 下層枝束長短不一，縮短一部分側枝，讓後層針葉從縫隙穿出。
        const reach = olive ? 1 : .902 + .138 * Math.sin(i * 4.04 + length);
        branch(len * reach, depth - 1, base + rise * h);
      } else {
        const width = olive ? 1.31 + rng() * 1.62 : .57 + rng() * .89;
        const height = olive ? 9 + rng() * 9 : 3.6 + rng() * 4.9;
        ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
        const turn = (rng() - .5) * .63;
        const reach = -height * (olive ? 1.16 : 1.65);
        pattern.blade(width, reach, turn, base + rise * h);
        blade(ctx, width, reach, turn, olive ? 'olive' : 'cypress');
      }
      ctx.restore();
    }
  }
  branch(olive ? 317 : 298, olive ? 2 : 3);

  const map = sprayMap(ctx, size, olive ? 'olive' : 'cypress');
  pattern.attach(map);
  return map;
}

function leafMaterial(olive, rng) {
  const mat = new THREE.MeshLambertMaterial({
    name: olive ? 'olive' : 'cypress',
    map: frond(olive, rng),
    vertexColors: true,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });
  return leafLight(mat);
}

function form(olive, rng, broad = false) {
  const wood = [];
  const sprays = [];
  const far = [];
  function stem(points, radii, sides) {
    far.push(limb(points, radii, sides, 0.02));
    const thick = sides >= 7;
    wood.push(limb(points, radii, thick ? sides * 3 - 2 : sides * 2, thick ? 0.17 : 0.13));
  }

  function spray(x, y, z, yaw, tilt, width, height, tone, tips) {
    const geo = new THREE.PlaneGeometry(width, height, 2, 2);
    const { position, uv } = geo.attributes;
    const phase = yaw * 7.37 + y * 17.4;
    // The two sides of a spray curl independently around the stalk.
    // Scales spiral away from the cypress leader. An olive twig arches
    // under the weight of its leaves before turning back toward the sky.
    for (let i = 0; i < position.count; i += 1) {
      const u = uv.getX(i) - 0.5;
      const v = uv.getY(i);
      const twist = Math.sin(phase + v * 4.67);
      const spread = Math.cos(phase * 2.03 + v * 7.28 + u * 2.82);
      const dip = (.89 + .37 * spread) * u * u;
      const arch = olive ? (v - .35) ** 2 * .44 : .091 * v * twist;
      const tiltOut = u * twist * (olive ? .49 : .59);
      const reach = 1 + .18 * spread - (olive ? .041 : .16) * v * v;
      position.setZ(i, width * (arch - dip + tiltOut));
      position.setX(i, width * (u * reach + .082 * v * v * twist));
    }
    geo.rotateZ((rng() - 0.5) * (olive ? 1.41 : 0.79));
    geo.rotateX(tilt);
    geo.rotateY(yaw);
    geo.translate(x, y, z);
    if (tips) {
      // 枝梢頂端仍由原本的冠幅控制，底部向最近一處實體分岔彎回。
      const foot = new THREE.Vector3().fromBufferAttribute(position, 7);
      const anchor = tips.reduce((a, b) => (foot.distanceToSquared(a) < foot.distanceToSquared(b) ? a : b));
      const pull = anchor.clone().sub(foot).multiplyScalar(.61);
      for (let k = 6; k < 9; k += 1) {
        position.setXYZ(k, position.getX(k) + pull.x, position.getY(k) + pull.y,
          position.getZ(k) + pull.z);
      }
      geo.userData.anchor = anchor;
    }
    const tint = [];
    const light = tone * (0.79 + (rng() * 0.34));
    for (let i = 0; i < position.count; i += 1) {
      const tip = uv.getY(i);
      const p = new THREE.Vector3().fromBufferAttribute(position, i);
      const phi = yaw + (uv.getX(i) - 0.5) * (olive ? 1.53 : 0.84);
      const n = new THREE.Vector3(Math.sin(phi), 0.14 + tip * 0.48, Math.cos(phi));
      // 朝向取枝簇與整體樹冠的折衷，避免迎陽面各層出現整齊明暗帶。
      const outward = new THREE.Vector3(p.x, olive ? p.y - 0.5 : 0.036 * p.y, p.z).normalize();
      n.normalize().lerp(outward, olive ? 0.59 : 0.67).normalize();
      geo.attributes.normal.setXYZ(i, n.x, n.y, n.z);
      const k = light * (olive ? 0.69 + 0.5 * tip : 0.87 + 0.28 * tip);
      tint.push(k, k, k);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    sprays.push(geo);
  }

  if (olive) {
    // 分岔的橄欖樹幹與平展的樹梢。
    const fork = [0.031, 0.22, 0];
    stem([[0, -0.011, 0], [0.003, 0.042, 0.013], [-0.003, 0.09, 0.006],
      [0.018, 0.18, 0.009], fork, [0.026, 0.27, 0]],
    [0.072, 0.052, 0.041, 0.041, 0.046, 0.016], 9);
    wood.push(...rootFlare(0.053, 0.131, 7));
    for (let i = 0; i < 7; i += 1) {
      const a = (i * circle) / 7 + rng() * .49;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      const twist = Math.sin(3.7 * a);
      const joint = [.106 * dx - .032 * dz * twist, .31 + rng() * .12,
        .118 * dz + .046 * dx * twist];
      const reach = i === 6 ? 0.03 : 0.22 + (rng() * 0.16);
      const x = dx * reach;
      const y = i === 6 ? 0.83 : 0.51 + (rng() * 0.22);
      const z = dz * reach;
      const offset = .024 * Math.sin(3.1 * a);
      // Pull each shoulder around its parent before the bough turns out.
      // The joint and tips remain unchanged so the leaf stalks stay seated.
      const spur = (broad ? -.024 : .022) * (.7 + .3 * twist);
      const flare = [.026 + dx * .041 + dz * spur, .23 + offset, dz * .037 - dx * spur];
      const cross = .032 + .035 * twist;
      const elbow = [cross * dz + x * .69, joint[1] * .42 + .58 * y - twist * .031,
        z * .7 - dx * cross];
      const scale = .84 + .19 * Math.cos(5.1 * a);
      const radii = [.031, .024, .016, .009, .002].map((r) => r * scale);
      stem([[0.023, 0.174 + offset, 0.004], flare, joint, elbow, [x, y, z]], radii, 4);
      if (i % 2 === 0) wood.push(dormantSpur(joint, a + .91 + .61 * twist, radii[2], twist * .83));
      const tips = [new THREE.Vector3(x, y, z)];
      for (let p = -1; p <= 1; p += 2) {
        const lead = .73 + .104 * p * twist;
        const mid = [x * lead + p * dz * .067, y - .083 + p * twist * .05,
          z * lead - p * dx * .067];
        const end = [x + p * dz * 0.137, y + 0.067, z - p * dx * 0.137];
        const side = p < 0 ? elbow : joint;
        wood.push(limb([side, mid, end], [.0081, .0048, .0011], 7));
        tips.push(new THREE.Vector3(...end));
      }
      for (let j = 0; j < 13; j += 1) {
        const theta = j * 2.4 + a;
        const radius = 0.145 * Math.sqrt(rng());
        const tilt = -0.29 + (rng() * 2.49);
        spray(x + (radius * Math.sin(theta)), y + (rng() * 0.13), z + (radius * Math.cos(theta)),
          theta, tilt, 0.264 + (rng() * 0.143), 0.283 + (rng() * 0.131), 0.59 + (y * 0.72),
          tips);
      }
    }
  } else {
    // 柏樹在下半部最寬，樹頂收成不規則的狹尖。
    stem([[0, -.01, 0], [.001, .022, .002], [.005, .067, -.001],
      [-.003, .172, .004], [.007, .41, 0], [0, .87, 0]],
    [.024, .017, .014, .012, .009, .003], 7);
    wood.push(...rootFlare(0.021, 0.093, 5));
    for (let j = 0; j < 17; j += 1) {
      const a = j * 2.4;
      const y = 0.098 + j * 0.018;
      wood.push(limb([[0, y, 0], [Math.sin(a) * 0.032, y + 0.021, Math.cos(a) * 0.032],
        [Math.sin(a) * 0.057, y + 0.083, Math.cos(a) * 0.057]], [0.0053, 0.003, 0.001], 4));
    }
    for (let i = 0; i < 76; i += 1) {
      const t = i / 76;
      // 兩種主枝姿態都有下垂、分叉和局部稀葉。用枝序取樣，不改植穴的亂數。
      const phi = i * 2.4 + Math.sin(i * 1.938) * .42;
      const knots = Math.sin(phi * 3 + 14 * t) * .16 + Math.sin(19.7 * t + phi) * .19;
      const flush = Math.sin(27.1 * t + Math.sin(phi + 1.74 * t) * 1.87);
      const span = (1 - t ** (broad ? 1.82 : 3.14)) ** (broad ? .66 : .92);
      const r = span * (broad ? .99 : .83) * (.041 + rng() * .034) * (1 + knots);
      const y = .17 + t * .803 + Math.sin(phi * 3.17) * .027 + .018 * flush * span;
      const w = (.096 + rng() * .055) * span * (1 + knots * .79) + .019;
      const h = (.12 + rng() * .082) * span * (1 - knots) + .076;
      const lift = .015 + rng() * .44;
      const yaw = phi + (rng() - .5) * .86;
      const lean = t * t * (broad ? .038 : -.017);
      const side = Math.sin(t * 11.8) * t * .019;
      spray(r * Math.sin(phi) + lean, y, r * Math.cos(phi) + side,
        yaw, lift * (.32 + span * .39), w * (1 + .14 * flush),
        h * (1 + .095 * flush), .76 + .57 * t + .113 * flush);
    }
  }
  const close = mergeGeometries(wood);
  close.userData.distant = mergeGeometries(far);
  close.userData.canopy = true;
  return [close, canopy(sprays, olive ? 'olive' : 'cypress')];
}

export default function createTrees(b) {
  const rnd = seeded(28424);
  const shapes = [false, true].map((olive) => ({
    variants: [form(olive, rnd), form(olive, rnd, true)],
    tuft: leafMaterial(olive, rnd),
  }));
  if (b.scene) olives.set(b.scene, shapes[1]);
  return (x, y, z, h, type = 'cypress') => {
    const { variants, tuft } = shapes[Number(type === 'olive')];
    const [stem, leaves] = variants[rnd() > 0.5 ? 0 : 1];
    const spread = rnd();
    const width = h * (0.99 + 0.58 * spread);
    const height = h * (0.94 + 0.26 * Math.cos(z * 1.1 + x * 0.81 + spread * 4.15) ** 2);
    const angle = rnd() * circle;
    const depth = width * (0.81 + 0.33 * Math.cos(angle) ** 2);
    // 步行與避讓讀取樹幹矩陣。只改變樹冠外展，保留幹徑和植穴。
    const reach = type === 'olive' ? 1 : .81 + .31 * Math.sin(angle * 8.24) ** 2;
    b.add(bark, stem, x, y, z, angle, 0, 0, width, height, depth);
    b.add(tuft, leaves, x, y, z, angle, 0, 0, width * reach, height, depth * reach);
  };
}

// Reuse the same bark, foliage and two forked crown shapes that are
// already resident on the palace island. No new textures or planting RNG.
export function streetOlives(scene, source) {
  const shapes = olives.get(scene);
  if (!shapes || !source.count) return null;
  const parts = [];
  const model = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const count = source.count;
  const centre = new THREE.Vector3();
  for (let i = 0; i < count; i += 1) {
    source.getMatrixAt(i, model);
    const { elements: m } = model;
    const x = m[12];
    const y = m[13] + .59;
    const z = m[14];
    const w = Math.hypot(m[0], m[2]);
    const h = m[5];
    centre.add(new THREE.Vector3(x, y + h * .55, z));
    // Restore the root flare to paving level. Vary the two axes of the
    // crown independently while keeping its fork seated on the trunk.
    const depth = 1.72 + .29 * Math.sin(x + .37 * z);
    model.scale(scale.set(1.97, .93, depth)).setPosition(x, y, z);
    const variant = i % shapes.variants.length;
    shapes.variants[variant].forEach((geometry, part) => {
      const index = variant * 2 + part;
      if (!parts[index]) {
        const mesh = new THREE.InstancedMesh(geometry, part ? shapes.tuft : bark, count);
        mesh.name = 'Market olives';
        mesh.userData.suburb = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.count = 0;
        mesh.visible = false;
        scene.add(mesh);
        parts[index] = mesh;
      }
      const mesh = parts[index];
      mesh.setMatrixAt(mesh.count, model);
      const tone = .92 + .11 * Math.sin(w * 3.72);
      mesh.setColorAt(mesh.count, new THREE.Color(tone, tone * .99, tone * .94));
      mesh.count += 1;
    });
  }
  centre.divideScalar(count);
  parts.forEach((mesh) => mesh.computeBoundingSphere());
  return (eye, enabled = true) => {
    const close = enabled && centre.distanceToSquared(eye) < 91 ** 2;
    parts.forEach((mesh) => {
      mesh.visible = close;
      if (!enabled) {
        mesh.dispose();
        mesh.geometry.dispose();
      }
    });
    // Suppress the proxy in the depth pass as well as the color pass.
    source.count = close ? 0 : count;
  };
}
