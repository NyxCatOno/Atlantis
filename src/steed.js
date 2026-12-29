import * as THREE from 'three';
import equine from './equine.js';
import face from './horseFace.js';
import coat from './horseCoat.js';
import hoofPath from './hoofPath.js';
import { seeded } from './builder.js';
import {
  workshop, sides, brass, hide, edge, iron,
} from './saddlery.js';

const { PI, sin, cos } = Math;
const { smoothstep } = THREE.MathUtils;
const tau = PI * 2;
const fur = [0xffffff, 0.52, 0, 1, 1];
const hair = [0x2e2019, 0.56, 0, 7];
const hoof = [0x504239, 0.65, 0, 8];
const muzzle = new THREE.Color(0x292321);
const palettes = [0x9e5432, 0x5c3828, 0xc0b6a3, 0x372821, 0xba8758, 0x7f4026];
const templates = new Map();
const hoofBase = 19;
const tailTip = 23;
let grit;

// 沙地快步在著蹄位置揚起細塵。粒子和蹄印共用步幅與相位，重設時間仍然可重現。
function sand(cycle) {
  if (!grit) {
    const random = seeded(206);
    const positions = [];
    const scatter = [];
    for (let i = 0; i < 60; i += 1) {
      const fore = i % 4 < 2;
      const sign = i % 2 ? 1 : -1;
      positions.push(0.148 * sign, 0.02, fore ? 0.631 : -0.644);
      scatter.push(random() - 0.5, random(), random(), Number((sign > 0) === fore) * 0.5);
    }
    grit = new THREE.BufferGeometry();
    grit.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    grit.setAttribute('scatter', new THREE.Float32BufferAttribute(scatter, 4));
  }
  const material = new THREE.ShaderMaterial({
    uniforms: { stridePhase: { value: 0 }, span: { value: cycle }, pixels: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 scatter;
      uniform float stridePhase, span, pixels;
      varying float alpha;
      void main() {
        float age = fract(stridePhase + scatter.w - scatter.z * .16);
        vec3 p = position;
        p.z += span * (.207 - age * (1.03 + scatter.y * .18) - scatter.z * .16);
        p.x += scatter.x * (.08 + .61 * age);
        p.y += sin(age * 2.6) * (.035 + scatter.y * .242);
        alpha = (.032 + .108 * scatter.z) * (1. - age) * smoothstep(0., .12, age);
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(pixels * (.027 + age * .23) * projectionMatrix[1].y / -view.z, 1., 168.);
      }
    `,
    fragmentShader: `
      varying float alpha;
      void main() {
        vec2 p = 2. * gl_PointCoord - 1.;
        float dust = alpha * pow(max(0., 1. - dot(p, p)), 2.);
        gl_FragColor = vec4(.65, .396, .164, dust);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const spray = new THREE.Points(grit, material);
  const viewport = new THREE.Vector4();
  spray.onBeforeRender = (renderer) => {
    material.uniforms.pixels.value = renderer.getCurrentViewport(viewport).w;
  };
  spray.renderOrder = 5;
  return spray;
}

// 保留頭部與腳踝的輪廓，遠景將距離場密集的三角面合併至較粗的網格。
function simplify(body) {
  const { position } = body.attributes;
  const clusters = new Map();
  const vertices = [];
  const remap = new Uint16Array(position.count);
  const faces = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const step = y < 0.74 || z > 0.86 ? 0.04 : 0.069;
    const key = [step, x, y, z].map((v, j) => (j ? Math.round(v / step) : v)).join();
    if (!clusters.has(key)) {
      clusters.set(key, vertices.length);
      vertices.push([x, y, z, 1]);
    } else {
      const a = vertices[clusters.get(key)];
      a[0] += x;
      a[1] += y;
      a[2] += z;
      a[3] += 1;
    }
    remap[i] = clusters.get(key);
  }
  const ids = body.index.array;
  for (let i = 0; i < ids.length; i += 3) {
    const a = remap[ids[i]];
    const b = remap[ids[i + 1]];
    const c = remap[ids[i + 2]];
    if (a !== b && a !== c && b !== c) faces.push(a, b, c);
  }
  const p = vertices.flatMap(([x, y, z, n]) => [x / n, y / n, z / n]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

function pigment(x, y, z, color, attr, i) {
  const depth = 1 - smoothstep(y, 0.79, 1.49);
  const dark = Math.max(1 - smoothstep(y, 0.23, 0.73), smoothstep(z - y * 0.55, 0.21, 0.52));
  const spots = sin(41 * z - 2 * cos(17 * y + x)) * cos(57 * y + 2 * sin(23 * z - 4 * x));
  const sheen = 1 + 0.077 * cos(17 * y - 4 * z) + 0.12 * spots - 0.22 * depth;
  color.multiplyScalar(sheen);
  color.lerp(muzzle, dark ** 2);
  attr[i + 3] = 1 - smoothstep(dark, .91, 1);
}

function fringe({ tube }, low) {
  const random = seeded(711);
  const shades = [hair, hair, [0x432f25, 0.53, 0, 7], [0x21140f, 0.46, 0, 7]];
  // 鬃根有連續厚度，較亮的細毛沿著頸部兩側垂落。
  tube(hair, [[0, 2.075, 0.95], [0, 2.093, 0.796], [0.006, 2.021, 0.596],
    [0, 1.924, 0.475], [0, 1.77, 0.379], [0, 1.616, 0.303]],
  (t) => 0.054 + 0.045 * sin(t * PI), 22, 9, 0.78);
  const locks = low ? 10 : 161;
  for (let i = 0; i < locks; i += 1) {
    const t = i / (locks - 1);
    const angle = t * 1.39 + (low ? 0 : .031 * sin(i * 1.73));
    const y = 1.545 + 0.55 * cos(angle);
    const z = 0.93 - 0.547 * sin(angle);
    const side = i % 5 === 0 ? -1 : 1;
    const x = side * (.091 + .079 * random());
    const w = low ? .056 : .00151 + .0189 * random() ** 1.7;
    const end = .058 + .123 * random();
    const crown = low ? 0 : .001 + .016 * sin(i * 2.27);
    tube(shades[i % 4], [[0, y - 0.08, z + 0.092], [x * 0.45, y + 0.071 + crown, z - 0.037],
      [x * .82, y + .007 + crown, z - .071], [x, y - .084 - random() * .174, z - end]],
    (u) => w * (1 - u ** 2), 10, 4, low ? 1 : .347);
  }
  if (!low) {
    // 額前的鬃毛由根部成撮分開，髮尾垂在額帶和眉骨前。
    for (let i = 0; i < 55; i += 1) {
      const s = random() - .5;
      const clump = .009 * sin(i * .61);
      const tip = .146 * s - .025;
      const wide = .0011 + .005 * random() ** 1.34;
      tube(shades[i % 4], [[0,2.087,.923], [.082*s,2.117+clump,1.023],
        [.127*s+clump,2.068+clump,1.126], [.141*s-.018,2.028,1.206-.24*Math.abs(tip)],
        [tip,1.946+random()*.067,1.221+clump-.231*Math.abs(tip)]],
      (t) => wide * (1 - t ** 2), 11, 4);
    }
  }
  const strands = low ? 4 : 70;
  for (let i = 0; i < strands; i += 1) {
    const x = (random() - 0.5) * 0.138;
    const dz = (random() - 0.5) * 0.14;
    const r = low ? 0.078 : 0.003 + 0.019 * (random() ** 1.6);
    const bend = sin(0.26 * i) * 0.034;
    tube(shades[i % 4], [[0.5 * x, 1.45, -0.691], [x, 1.425, -0.918 + dz],
      [x * 1.15 + bend, 1.083, -1.017 + dz], [x * 1.25, 0.751, -1.076 + dz + bend],
      [x * 1.67 + 0.031, 0.239 + random() * 0.37, -1.158 + dz * 1.53 - bend]],
    (u) => r * (1 - u ** 3), 13, 5);
  }
}

function harness({ tube, bead, add }, low) {
  bead(brass, [0, 1.139, 0.826], 0.059, 0.059, 0.021);
  if (!low) {
    bead(iron, [0, 1.139, 0.838], 0.046, 0.046, 0.016);
    bead(brass, [0, 1.139, 0.848], 0.024);
    for (let i = 0; i < 8; i += 1) {
      const a = i * PI / 4;
      bead(brass, [0.036 * cos(a), 1.139 + 0.036 * sin(a), 0.85], 0.006);
    }
  }
  sides.forEach((s) => {
    const p = (x, y, z) => [x * s, y, z];
    tube(hide, [p(0, 1.639, 0.243), p(0.155, 1.56, 0.203), p(0.268, 1.419, 0.166),
      p(0.303, 1.211, 0.162), p(0.264, 1.034, 0.157), p(0.143, 0.927, 0.16),
      p(0, 0.895, 0.17)], 0.044, 18, 8, 0.54);
    tube(hide, [p(0, 1.139, 0.794), p(0.175, 1.136, 0.753), p(0.282, 1.124, 0.596),
      p(0.281, 1.105, 0.334), p(0.318, 1.057, 0.147), p(0.423, 1.01, -0.151)],
    0.047, 19, 8, 0.58);
    tube(hide, [p(0, 1.708, 0.371), p(0.248, 1.528, 0.434), p(0.285, 1.323, 0.479),
      p(0.285, 1.124, 0.478)], 0.029, 14, 7, 0.65);
    if (!low) {
      [0.9, 1.08, 1.25].forEach((k) => {
        const a = k - 1.02;
        tube(edge, [p(0, 1.139 + a * 0.17, 0.826), p(0.18, 1.136 + a * 0.17, 0.778),
          p(0.297, 1.124 + a * 0.17, 0.596), p(0.296, 1.105 + a * 0.17, 0.334),
          p(0.334, 1.057 + a * 0.17, 0.147)], 0.007, 15);
      });
      for (let j = 0; j < 6; j += 1) {
        const t = j / 5;
        bead(brass, p(0.309 + 0.033 * t, 1.127 - 0.067 * t, 0.556 - 0.383 * t), 0.01);
      }
      bead(brass, p(0.302, 1.117, 0.477), 0.018, 0.062, 0.062);
      bead(iron, p(0.315, 1.117, 0.477), 0.012, 0.048, 0.048);
      bead(brass, p(0.33, 1.117, 0.477), 0.017, 0.029, 0.029);
      add(brass, new THREE.TorusGeometry(0.054, 0.008, 6, 18)
        .rotateZ(PI / 2).translate(...p(0.424, 1.01, -0.15)));
    }
  });
}

function bindWeights(geometry) {
  const { position, craft } = geometry.attributes;
  const ids = new Uint16Array(position.count * 4);
  const weights = new Float32Array(ids.length);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const k = i * 4;
    const tack = (craft.getZ(i) === 3 || craft.getY(i) > 0.2) && y > 0.4;
    if (z < -0.86 || y > 1.414 || z > 0.86 || tack) {
      const tail = z < -0.86;
      const blend = tail ? smoothstep(-z, 0.862, 1.104)
        : smoothstep(z * 0.69 + y, 1.689, 2.184);
      const tip = tail ? smoothstep(1.31 - y, 0, .58) : 0;
      ids[k] = tail ? 2 : 1;
      weights[k] = blend * (1 - tip);
      weights[k + 1] = 1 - blend;
      ids[k + 2] = tailTip;
      weights[k + 2] = blend * tip;
    } else {
      const leg = (z > 0 ? 0 : 2) + Number(x > 0);
      const top = 3 + leg * 4;
      const influence = (1 - smoothstep(y, 0.895, 1.287))
        * smoothstep(Math.abs(z), 0.12, 0.375)
        * (1 - smoothstep(y, 0.837, 0.977) * (1 - smoothstep(Math.abs(x), 0, 0.168)))
        * (1 - smoothstep(Math.abs(x), 0.226, 0.342));
      const middle = leg < 2 ? 0.958 : 0.894;
      let start = top;
      let blend = 0;
      if (y > 0.706) blend = 1 - smoothstep(y, middle - 0.083, middle + 0.125);
      else if (y > 0.356) {
        start += 1;
        blend = 1 - smoothstep(y, 0.495, 0.623);
      } else {
        start += 2;
        blend = 1 - smoothstep(y, 0.111, 0.21);
      }
      ids[k] = start;
      ids[k + 1] = start + 1;
      weights[k] = influence * (1 - blend);
      weights[k + 1] = influence * blend;
      weights[k + 2] = 1 - influence;
      // The hoof capsule is rigid even when the pastern flexes under load.
      if (y < .145) {
        const rigid = craft.getZ(i) === 8 ? 1 : 1 - smoothstep(y, .071, .145);
        ids[k + 3] = hoofBase + leg;
        weights[k] *= 1 - rigid;
        weights[k + 1] *= 1 - rigid;
        weights[k + 2] *= 1 - rigid;
        weights[k + 3] = rigid;
      }
    }
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ids, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2);
}

export function horse(low) {
  if (templates.has(low)) return templates.get(low);
  const shop = workshop(low);
  const { body, feet } = equine(0, true);
  shop.add(fur, low ? simplify(body) : body, pigment);
  face(shop, low, fur, body);
  harness(shop, low);
  fringe(shop, low);
  feet.forEach(({ anchor: [x, , z] }) => {
    // 蹄壁自冠帶向下逐漸展寬，底緣磨圓，蹄踵內收。
    const outline = low ? [[0,.001], [.065,.001], [.067,.013],
      [.053,.072], [.049,.078], [0,.082]]
      : [[0,.007], [.042,.005], [.06,.001], [.066,.001], [.067,.004],
        [.066,.009], [.067,.011], [.066,.014], [.059,.042], [.051,.061],
        [.049,.068], [.05,.072], [.048,.078], [.044,.081], [0,.083]];
    const shoe = shop.turned(hoof, outline, [x,0,z], 20);
    const { position, color } = shoe.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const dz = position.getZ(i) - z;
      const h = position.getY(i);
      position.setZ(i, z + dz * 1.17 + 0.023 - h * 0.42);
      position.setY(i, h * (0.94 + dz * 3.7));
      if (!low) {
        const angle = Math.atan2(position.getX(i) - x, dz);
        const heel = 1 - smoothstep(dz, -.064, -.018);
        const groove = Math.sin(angle * 11. + x * 13.) * .01;
        const taper = 1 - heel * .14 + groove;
        position.setX(i, x + (position.getX(i) - x) * taper);
        const patina = .984 + .108 * sin(angle * 7.1 + x * 3) + heel * .09;
        color.setXYZ(i, color.getX(i)*patina, color.getY(i)*patina, color.getZ(i)*patina);
      }
    }
    shoe.computeVertexNormals();
  });
  const geometry = shop.batch();
  bindWeights(geometry);
  templates.set(low, geometry);
  return geometry;
}

// 骨骼以馬身局部座標表示。首尾關節各自定位，兩端夾角與微量伸縮由同一矩陣解出。
function bone(joint, x, y, z, endY, endZ, toX, toY, toZ, tipX, tipY, tipZ, yaw = 0) {
  const dy = endY - y;
  const dz = endZ - z;
  const length = dy * dy + dz * dz;
  const tx = tipX - toX;
  const ty = tipY - toY;
  const tz = tipZ - toZ;
  // 用新的骨軸建立正交基，轉向時沿軸扭轉，避免把腿橫向剪切。
  const plane = Math.hypot(ty, tz);
  const span = Math.hypot(tx, plane);
  const ny = -tz / plane;
  const nz = ty / plane;
  const c = cos(yaw);
  const s = sin(yaw);
  const xx = c * plane / span;
  const xy = s * ny - c * nz * tx / span;
  const xz = s * nz + c * ny * tx / span;
  const nx = -s * plane;
  const by = c * ny * span + s * nz * tx;
  const bz = c * nz * span - s * ny * tx;
  const yx = (tx * dy - nx * dz) / length;
  const yy = (ty * dy - by * dz) / length;
  const yz = (tz * dy - bz * dz) / length;
  const zx = (tx * dz + nx * dy) / length;
  const zy = (ty * dz + by * dy) / length;
  const zz = (tz * dz + bz * dy) / length;
  joint.matrix.set(
    xx, yx, zx, toX - xx * x - yx * y - zx * z,
    xy, yy, zy, toY - xy * x - yy * y - zy * z,
    xz, yz, zz, toZ - xz * x - yz * y - zz * z,
    0, 0, 0, 1,
  );
  joint.matrixWorldNeedsUpdate = true;
}

// 常步四拍，快步則以對角肢交替承重。回收期用 Hermite 曲線連接兩端的速度與位置。
function stride(joints, leg, step, cycle, trot, rise, print, detail, path, steer) {
  const fore = leg < 2;
  const stance = trot ? 0.414 : 0.601;
  const toe = fore ? 0.631 : -0.644;
  const side = (leg % 2 ? 1 : -1) * (fore ? .145 : .156);
  const offset = 0.5 * (leg % 2) + (fore ? 0 : (trot ? 0.5 : 0.235));
  const beat = Math.floor(step + offset);
  const u = step + offset - beat;
  const swing = Math.max(0, (u - stance) / (1 - stance));
  const blend = swing * swing * (3 - 2 * swing);
  const placement = path?.place(leg, beat - offset + stance * .5, toe, side, blend);
  const yaw = placement?.yaw ?? 0;
  const ca = cos(yaw);
  const sa = sin(yaw);
  const load = u < stance ? sin(PI * u / stance) ** 2 : 0;
  const arc = sin(PI * swing) ** 2;
  const recovery = cos(PI * swing);
  const lift = arc * (trot ? .224 : .126) * (fore ? 1 : .82)
    * (1 + detail * (fore ? .34 : -.13) * recovery);
  // Ease into breakover, tuck the toe early, then level it before impact.
  const roll = arc * (.39 + .94 * recovery) * (fore ? 1 : .82);
  const c = cos(roll);
  const s = sin(roll);
  const footX = (placement?.x ?? side) + side * arc * Math.abs(steer) * .35;
  const footZ = placement?.z ?? toe + cycle * (stance * 0.5 - u + blend);
  const reach = footZ - toe;
  const footY = .069 * c + lift + (roll > 0 ? .102 : -.056) * s;
  const shoe = joints[hoofBase + leg];
  const base = .069 * s + toe * c;
  shoe.matrix.set(
    ca, sa * s, sa * c, footX - side * ca - sa * base,
    0, c, -s, footY - .069 * c + toe * s,
    -sa, ca * s, ca * c, footZ + side * sa - ca * base,
    0, 0, 0, 1,
  );
  shoe.matrixWorldNeedsUpdate = true;
  // The fetlock descends and moves aft under load without pitching the shoe.
  const flex = roll - load * detail * (trot ? .241 : .156);
  const ankleY = footY + .091 * cos(flex) + .06 * sin(flex);
  const pastern = -.06 * cos(flex) + .091 * sin(flex);
  const ankleZ = footZ + ca * pastern;
  const ankleX = footX + sa * pastern;
  const upperY = fore ? 0.958 : 0.894;
  const upperZ = fore ? 0.49 : -0.356;
  let axisZ = upperZ + (fore ? 0.43 : 0.36) * reach + (fore ? 0 : 0.38) * lift;
  let axisY = upperY + rise * .38 - detail * load * (trot ? .029 : .021) + (fore
    ? 0.25 * lift - 0.194 * reach * reach - 0.052 * reach
    : 0.41 * lift + 0.076 * reach);
  let rootX = side + (fore ? .063 : -.024) * steer;
  let axisX = rootX + .32 * (ankleX - rootX);
  const pivotY = fore ? 1.271 : 1.334;
  const pivotZ = fore ? .585 : -.585;
  let rootY = pivotY + rise;
  let rootZ = pivotZ + .15 * reach;
  const a = fore ? .414 : .517;
  const b = fore ? .395 : .399;
  const upper = Math.hypot(pivotY - upperY, pivotZ - upperZ);
  if (path) {
    // 先讓股骨繞髖部轉動，肩胛則保留較大的滑動範圍。重心從內腿移向
    // 外腿時，肘與膝沿球面擺動，避免只在正側面限制骨長。
    const swingRadius = Math.hypot(axisX - rootX, axisY - rootY, axisZ - rootZ);
    const arcWeight = (fore ? .14 : .79) * (1 - upper / swingRadius);
    axisX += (rootX - axisX) * arcWeight;
    axisY += (rootY - axisY) * arcWeight;
    axisZ += (rootZ - axisZ) * arcWeight;
    // 蹄已在地面鎖定。剩餘伸展交由身體前移與肩胛下沉吸收，接近
    // 伸直時保留少量彎曲，避免過伸或在單幀內翻膝。
    const span = Math.hypot(ankleX - axisX, ankleY - axisY, ankleZ - axisZ);
    const excess = span - (a + b - .004);
    const follow = .5 * (excess + Math.hypot(excess, .009)) / span;
    axisX += (ankleX - axisX) * follow;
    axisY += (ankleY - axisY) * follow;
    axisZ += (ankleZ - axisZ) * follow;
  }
  const dx = ankleX - axisX;
  const dy = ankleY - axisY;
  const dz = ankleZ - axisZ;
  const plane = Math.hypot(dy, dz);
  const distance = Math.hypot(dx, plane);
  const along = (a * a - b * b + distance * distance) / (2 * distance);
  // A soft extension limit avoids the knee snapping between bent and straight.
  const bend = a * a - along * along;
  const height = (fore ? 1 : -1) * Math.sqrt(.5 * (bend + Math.hypot(bend, .0018)));
  const kneeX = axisX + dx * along / distance;
  const kneeY = axisY + dy * along / distance + dz * height / plane;
  const kneeZ = axisZ + dz * along / distance - dy * height / plane;
  const start = 3 + leg * 4;
  const jointY = fore ? 0.555 : 0.557;
  const jointZ = fore ? 0.584 : -0.748;
  if (path || (fore && detail > 0)) {
    const length = Math.hypot(rootX - axisX, rootY - axisY, rootZ - axisZ);
    const glide = (path ? 1 : detail * .88) * (1 - upper / length);
    rootX -= glide * (rootX - axisX);
    rootY -= glide * (rootY - axisY);
    rootZ -= glide * (rootZ - axisZ);
  }
  bone(joints[start], side, pivotY, pivotZ, upperY, upperZ,
    rootX, rootY, rootZ, axisX, axisY, axisZ, yaw * .16);
  bone(joints[start + 1], side, upperY, upperZ, jointY, jointZ,
    axisX, axisY, axisZ, kneeX, kneeY, kneeZ, yaw * .37);
  bone(joints[start + 2], side, jointY, jointZ, 0.16, toe - 0.06,
    kneeX, kneeY, kneeZ, ankleX, ankleY, ankleZ, yaw * .72);
  bone(joints[start + 3], side, 0.16, toe - 0.06, 0.069, toe,
    ankleX, ankleY, ankleZ, footX, footY, footZ, yaw);
  print.x = footX;
  print.z = footZ;
  print.scale = (1 - smoothstep(lift, .01, .177)) * (.91 + .12 * load);
}

export default function steed(seed, trot, contact, shadow, route) {
  const group = new THREE.Group();
  const joints = Array.from({ length: tailTip + 1 }, () => {
    const joint = new THREE.Bone();
    joint.matrixAutoUpdate = false;
    return joint;
  });
  const bones = new THREE.Skeleton(joints);
  const color = palettes[seed % palettes.length];
  const mesh = new THREE.SkinnedMesh(horse(true), coat(color));
  mesh.add(...joints);
  mesh.bind(bones);
  mesh.receiveShadow = true;
  mesh.boundingSphere = mesh.geometry.boundingSphere.clone();
  group.add(mesh);
  const projected = shadow(mesh, horse(true));
  group.add(projected);
  const prints = [0, 1, 2, 3].map((i) => {
    const mark = contact(group, (i % 2 ? 1 : -1) * 0.15, 0, 0.38, 0.46);
    return mark;
  });
  contact(group, 0, 0.08, 1.6, 3.36);
  const eye = new THREE.Matrix4();
  const bit = new THREE.Vector3(0, 1.615, 1.245);
  const rings = sides.map(() => new THREE.Vector3());
  const cycle = (trot ? 2.19 : 1.447) + 0.023 * (seed % 5);
  const path = route && hoofPath(route, cycle, group, seed * .147);
  const spray = trot ? sand(cycle) : null;
  if (spray) group.add(spray);
  function animate(distance, high, cast, detail = Number(high), x, z, yaw) {
    mesh.geometry = horse(!high);
    projected.visible = cast;
    const step = path ? path.begin(distance, x, z, yaw) : distance / cycle;
    const steer = path?.steering(distance) ?? 0;
    const strideStep = step + seed * .147;
    const phase = strideStep - Math.floor(strideStep);
    if (spray) {
      spray.visible = cast;
      spray.material.uniforms.stridePhase.value = phase;
    }
    const time = phase * tau;
    // Weight passes over the planted foreleg. At a walk the pelvis is
    // almost a quarter stride ahead of the shoulder; the trot is diagonal.
    const breath = sin(distance * .887 + seed * 3.61);
    const rise = (trot ? .045 : .015) * cos(time * 2 + .19)
      + detail * (.004 * breath - .006 * cos(4 * time - .88));
    const bank = detail * (trot ? .023 : .044) * sin(time - .32) - .063 * steer;
    const pitch = detail * (trot ? .018 : .032) * sin(2 * time + .63);
    const sway = .014 * sin(time) - detail * .028 * sin(time - .62) + .021 * steer;
    const nod = .025 + (trot ? .043 : .069) * sin(time * 2 - .4)
      + detail * (.022 * breath + .016 * sin(time * 4 - .99));
    joints[0].matrix.makeTranslation(sway, 1.24 + rise, 0)
      .multiply(eye.makeRotationY(.076 * steer))
      .multiply(eye.makeRotationZ(bank)).multiply(eye.makeRotationX(pitch))
      .multiply(eye.makeTranslation(0, -1.24, 0));
    joints[0].matrixWorldNeedsUpdate = true;
    const look = 0.047 * sin(distance * 0.86 + seed) + 0.035 * sin(time) + .246 * steer;
    joints[1].matrix.copy(joints[0].matrix).multiply(eye.makeTranslation(0, 1.35, .45))
      .multiply(eye.makeRotationY(look)).multiply(eye.makeRotationX(nod - pitch * .74))
      .multiply(eye.makeRotationZ(-bank * .67))
      .multiply(eye.makeTranslation(0, -1.35, -0.45));
    joints[1].matrixWorldNeedsUpdate = true;
    bit.set(0, 1.615, 1.245).applyMatrix4(joints[1].matrix);
    for (let i = 0; i < 2; i += 1) {
      rings[i].set(.095 * sides[i], 1.615, 1.225).applyMatrix4(joints[1].matrix);
    }
    joints[2].matrix.copy(joints[0].matrix).multiply(eye.makeTranslation(0, 1.38, -.825))
      .multiply(eye.makeRotationX(0.09 + sin(time + 0.48) * 0.063))
      .multiply(eye.makeRotationZ(0.131 * sin(time + 1) + 0.065 * sin(distance * 2.1)))
      .multiply(eye.makeTranslation(0, -1.38, 0.825));
    joints[2].matrixWorldNeedsUpdate = true;
    const flick = smoothstep(sin(distance * .741 + seed * 1.93), .58, 1);
    joints[tailTip].matrix.copy(joints[2].matrix)
      .multiply(eye.makeTranslation(0, 1.15, -1.01))
      .multiply(eye.makeRotationZ(detail * (.082 * sin(time - .66) + .36 * flick * sin(distance * 4.3))))
      .multiply(eye.makeRotationX(detail * (.06 * sin(time * 2 - .48) + .13 * flick)))
      .multiply(eye.makeTranslation(0, -1.15, 1.01));
    joints[tailTip].matrixWorldNeedsUpdate = true;
    for (let i = 0; i < 4; i += 1) {
      const side = i % 2 ? 1 : -1;
      const shoulder = rise - (i < 2 ? .585 : -.585) * pitch + side * .156 * bank;
      stride(joints, i, strideStep, cycle, trot, shoulder, prints[i], detail, path, steer);
    }
    return steer;
  }
  return { group, bit, rings, animate };
}
