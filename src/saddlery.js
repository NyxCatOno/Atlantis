import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import blockLibrary from './chamfer.js';
import { surfaceShader } from './carriageFinish.js';
import { seeded } from './builder.js';

const blocks = blockLibrary();
const unit = new THREE.Vector3(0, 1, 0);
const vector = (p) => new THREE.Vector3(...p);
const { PI } = Math;
export const sides = [-1, 1];

// 共用的銅扣、草繩、陶胎與皮革。第四欄是紋理種類，第五欄為馬毛染色比例。
export const brass = [0xd19a4a, 0.34, 0.78];
export const iron = [0x514037, 0.45, 0.61];
export const hide = [0x331c12, 0.56, 0.03, 3];
export const edge = [0x844422, 0.55, 0.03, 3];
export const flax = [0xb18752, 0.89, 0, 4];
export const wood = [0x865332, 0.68, 0, 2];
export const cedar = [0x59351e, 0.66, 0, 2];
export const red = [0x89321d, 0.65, 0, 2];
export const blue = [0x27514d, 0.6, 0, 2];

let grain;
const enamel = new Map();
function texture() {
  const n = 512;
  const values = new Uint8Array(n * n * 4);
  const random = seeded(7098);
  const strip = new Float32Array(n);
  for (let y = 0; y < n; y += 1) {
    const bias = (random() - 0.5) * 2;
    for (let x = 0; x < n; x += 1) {
      const i = (y * n + x) * 4;
      const f = 2 * PI * x / n;
      const g = 2 * PI * y / n;
      const ring = 35 * g + 2 * Math.sin(f + 2 * g) + 1.25 * Math.cos(3 * f - g);
      const pore = random() - 0.5;
      strip[x] = 0.87 * strip[x] + 0.13 * pore;
      values[i] = THREE.MathUtils.clamp(125 + 685 * strip[x] + 64 * pore, 0, 255);
      values[i + 1] = THREE.MathUtils.clamp(145 + 32 * bias + 38 * Math.sin(ring)
        - 72 * Math.pow(Math.cos(ring * 0.5), 18) + 65 * pore, 0, 255);
      values[i + 2] = 128 + 154 * pore + 29 * Math.cos(f * 83) + 16 * Math.sin(g * 122);
      values[i + 3] = 127 + 41 * Math.sin(13 * f + 11 * Math.cos(3 * g))
        + 36 * Math.cos(5 * g - 6 * Math.sin(7 * f)) + 71 * pore;
    }
  }
  const map = new THREE.DataTexture(values, n, n, THREE.RGBAFormat);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// 粗糙度、金屬度與材質寫在頂點上，整組馬具與馬身只需一次繪製。
// 四個紋理通道存沿梳理方向的短毛、木紋、皮革毛孔和磨耗。
export function finish(coat = 0xffffff) {
  if (!grain) grain = texture();
  if (enamel.has(coat)) return enamel.get(coat);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, map: grain });
  material.onBeforeCompile = (shader) => surfaceShader(shader, coat);
  enamel.set(coat, material);
  return material;
}

export function workshop(low) {
  const parts = [];
  const color = new THREE.Color();
  function add(paint, geometry, shade, axis = 0) {
    const { position } = geometry.attributes;
    const [tint, rough = .75, metal = 0, type = 0, dye = 0] = paint;
    const tubing = geometry.type === 'TubeGeometry';
    const length = tubing ? geometry.parameters.path.getLength() : 0;
    const source = geometry.attributes.uv;
    const shaft = geometry.type === 'CylinderGeometry' && type === 2;
    const turned = geometry.type === 'LatheGeometry' && type === 2;
    const rgb = new Float32Array(position.count * 3);
    const uv = new Float32Array(position.count * 2);
    const craft = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      color.setHex(tint);
      craft.set([rough, metal, type, dye], i * 4);
      if (tubing && (type === 3 || type === 4 || type === 7)) {
        const u = source.getX(i);
        const v = source.getY(i);
        uv[i * 2] = type === 7 ? v : length * u;
        uv[i * 2 + 1] = type === 7 ? u : v;
      } else if (shaft) {
        // 車輻與轅桿沿木料軸向取紋，旋轉車輪時木紋跟隨。
        uv[i * 2] = .73 * source.getY(i) * geometry.parameters.height + .23 * x;
        uv[i * 2 + 1] = source.getX(i) + .03 * z;
      } else if (turned) {
        uv[i * 2] = source.getX(i) * 3;
        uv[i * 2 + 1] = (x + Math.hypot(y, z)) * 1.76;
      } else if (type === 2 && axis) {
        uv[i * 2] = (axis === 1 ? x : axis === 2 ? y : z) * .681;
        uv[i * 2 + 1] = (axis === 1 ? y + z : axis === 2 ? x + z : x + y) * 1.48;
      } else if (type === 1) {
        uv[i * 2] = 1.73 * (z + x * 0.73 + 0.52 * y + 0.093 * Math.sin(z * 7 + y * 3));
        uv[i * 2 + 1] = 1.76 * (y - 0.33 * z + 0.52 * x);
      } else {
        uv[i * 2] = 1.42 * z + 1.31 * x;
        uv[i * 2 + 1] = 1.52 * y + 0.21 * x - 0.065 * z;
      }
      if (shade) shade(x, y, z, color, craft, i * 4);
      color.toArray(rgb, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('craft', new THREE.BufferAttribute(craft, 4));
    parts.push(geometry);
    return geometry;
  }
  function block(paint, p, width, height, depth, tilt = 0, bevel = 0.009) {
    const box = low ? new THREE.BoxGeometry() : blocks(width, height, depth, bevel).clone();
    const along = width > Math.max(height, depth) ? 1 : (height > depth ? 2 : 3);
    return add(paint, box.scale(width, height, depth).rotateX(tilt).translate(...p), null, along);
  }
  function rod(paint, a, b, r, t = r, n = 8) {
    const axis = vector(b).sub(vector(a));
    const length = axis.length();
    const spin = new THREE.Quaternion().setFromUnitVectors(unit, axis.normalize());
    const mid = vector(a).lerp(vector(b), 0.5);
    return add(paint, new THREE.CylinderGeometry(t, r, length, low ? 5 : n)
      .applyQuaternion(spin).translate(...mid.toArray()));
  }
  function bead(paint, p, x, y = x, z = x, tilt = 0, yaw = 0) {
    const small = low || x < 0.021;
    return add(paint, new THREE.SphereGeometry(1, small ? 7 : 12, small ? 5 : 8)
      .scale(x, y, z).rotateX(tilt).rotateY(yaw).translate(...p));
  }
  function tube(paint, points, width, steps = 10, edges = 6, stretch = 1) {
    const path = new THREE.CatmullRomCurve3(points.map(vector));
    const count = low ? Math.max(3, Math.ceil(steps * 0.5)) : steps;
    const n = low ? 4 : edges;
    const geometry = new THREE.TubeGeometry(path, count, 1, n);
    const { position, normal } = geometry.attributes;
    const tangent = new THREE.Vector3();
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const r = typeof width === 'function' ? width(t) : width;
      const point = path.getPointAt(t);
      for (let j = 0; j <= n; j += 1) {
        const k = i * (n + 1) + j;
        tangent.fromBufferAttribute(normal, k).multiplyScalar(r);
        tangent.x *= stretch;
        tangent.add(point);
        position.setXYZ(k, tangent.x, tangent.y, tangent.z);
      }
    }
    if (stretch !== 1) geometry.computeVertexNormals();
    return add(paint, geometry);
  }
  function turned(paint, outline, p, n = 24, tilt = 0) {
    const profile = outline.map(([r, y]) => new THREE.Vector2(r, y));
    return add(paint, new THREE.LatheGeometry(profile, low ? 10 : n)
      .rotateZ(tilt).translate(...p));
  }
  function batch() {
    const geometry = mergeGeometries(parts);
    geometry.computeBoundingSphere();
    return geometry;
  }
  return { add, block, rod, bead, tube, turned, batch };
}
