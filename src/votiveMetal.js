import * as THREE from 'three';

const { cos, sin, PI } = Math;
const tau = 2 * PI;

// 頸與腹的直徑相差很大。小箍減少環向取樣，把頂點留給正對觀者的紋帶。
export const edging = (r, y, size) => new THREE.TorusGeometry(
  r, size, 7, THREE.MathUtils.clamp(Math.ceil(r * 432), 16, 96),
).rotateX(PI / 2).translate(0, y, 0);

// 緯線首尾共點但 UV 分開。重算法線後要再接回經線，否則壺正面有垂直亮縫。
function joinSeam(geometry, rows) {
  const { normal } = geometry.attributes;
  const end = normal.count - rows;
  const axis = new THREE.Vector3();
  const other = new THREE.Vector3();
  for (let j = 0; j < rows; j += 1) {
    axis.fromBufferAttribute(normal, j);
    other.fromBufferAttribute(normal, end + j);
    axis.add(other).normalize();
    normal.setXYZ(j, axis.x, axis.y, axis.z);
    normal.setXYZ(end + j, axis.x, axis.y, axis.z);
  }
}

// 依器形剖面的第三、四欄指定錘揲起伏和凹處深淺。色差烘在器物本身，
// 凸起的瓣脊露出磨亮的金屬，瓣谷與口沿下方留有擦不到的暗色。
export function spun(profile, petals = 0) {
  const n = petals ? petals * 7 : 120;
  const lathe = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), n);
  if (!petals) return lathe;
  const p = lathe.attributes.position;
  const shade = new THREE.Uint8BufferAttribute(new Uint8Array(3 * p.count), 3, true);
  lathe.setAttribute('color', shade);
  for (let i = 0; i < p.count; i += 1) {
    const [r, h, depth = 0, crease = 0] = profile[i % profile.length];
    const angle = tau * Math.floor(i / profile.length) / n;
    const phase = petals * angle + .37 * sin(13 * h) + .13 * sin(7 * angle);
    const valley = (.5 - .5 * cos(phase)) ** 2.2;
    const crown = (.5 + .5 * cos(phase)) ** .56;
    const hand = .52 * sin(3 * angle + 7 * h) + .48 * sin(9 * angle - 23 * h);
    const radius = r + depth * (1.24 * crown - .17 * valley + .079 * hand);
    p.setXYZ(i, radius * sin(angle), h, radius * cos(angle));
    const groove = Math.min(1, 203 * depth) * valley;
    const patina = (.36 + .062 * hand) * groove + .88 * crease;
    shade.setXYZ(i, 1 - patina, 1 - .84 * patina, 1 - .71 * patina);
  }
  lathe.computeVertexNormals();
  joinSeam(lathe, profile.length);
  return lathe;
}

// 金線和銀線沿同一條圓柱面交替起落，交點只讓其中一股浮出，避免兩色閃爍。
export function wire(r, y, height, count, width, phase = 0, overlap = 0) {
  const steps = count * 24;
  const points = Array.from({ length: steps }, (_, i) => {
    const a = tau * i / steps;
    const t = count * a + phase;
    const radius = r + overlap * Math.max(0, cos(t)) ** 8;
    return new THREE.Vector3(radius * sin(a), y + height * sin(t), radius * cos(a));
  });
  const curve = new THREE.CatmullRomCurve3(points, true);
  curve.arcLengthDivisions = steps * 2;
  return new THREE.TubeGeometry(curve, steps, width, 6, true);
}

// 鉚珠和包邊以背面朝向估計嵌入深度，藉色差讓相連金屬的接觸處仍可辨認。
export function inset(g) {
  if (g.attributes.color) return;
  const { position, normal } = g.attributes;
  const tint = new THREE.Uint8BufferAttribute(new Uint8Array(3 * position.count), 3, true);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const radial = (x * normal.getX(i) + z * normal.getZ(i)) / Math.max(.001, Math.hypot(x, z));
    const tone = .64 + .36 * THREE.MathUtils.smoothstep(radial, -.69, .53);
    tint.setXYZ(i, tone, tone, tone);
  }
  g.setAttribute('color', tint);
}
