import * as THREE from 'three';

const { PI, sin, cos } = Math;
export const tau = PI * 2;
export const sides = [-1, 1];
const up = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3(1, 0, 0);

export function sequence(seed) {
  let state = seed;
  return () => {
    state = Math.imul(state, 1664525) + 1013904223;
    return (state >>> 0) / 4294967296;
  };
}

// 一個人物只使用一張皮膚與布料圖集和一個有骨架的網格。
export class Figure {
  constructor(detail) {
    this.detail = detail;
    this.positions = [];
    this.colors = [];
    this.indices = [];
    this.joints = [];
    this.weights = [];
    this.uv = [];
    this.fabric = [];
  }

  vertex(x, y, z, color, bone, light = 1, u = 0, v = 0, fabric = 0) {
    const id = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.colors.push(color.r * light, color.g * light, color.b * light);
    this.uv.push(u, v);
    this.fabric.push(color.surface ?? (fabric === 1 ? 8 : fabric));
    if (Array.isArray(bone)) {
      const [a, b, w, c = 0, k = 0] = bone;
      this.joints.push(a, b, c, 0);
      this.weights.push(1 - w - k, w, k, 0);
    } else {
      this.joints.push(bone, 0, 0, 0);
      this.weights.push(1, 0, 0, 0);
    }
    return id;
  }

  band(start, n, closed = true) {
    for (let j = 0; j < (closed ? n : n - 1); j += 1) {
      const a = start + j;
      const b = start + (j + 1) % n;
      this.indices.push(a, b, a + n, b, b + n, a + n);
    }
  }

  // 由下往上的橢圓截面，切線沿 +X，前方為 +Z。
  rings(rows, n, color, bone, alter) {
    rows.forEach(([y, rx, rz, x = 0, z = 0, value = 1], i) => {
      const start = this.positions.length / 3;
      for (let j = 0; j < n; j += 1) {
        const a = tau * j / n;
        const k = x + sin(a) * rx;
        const m = z + cos(a) * rz;
        if (alter) alter(k, y, m, a, i, value);
        else this.vertex(k, y, m, color, bone, value);
      }
      if (i) this.band(start - n, n);
    });
  }

  oval(center, radius, color, bone, n = 8, levels = 5) {
    const [x, y, z] = center;
    const [rx, ry, rz] = radius;
    const rows = Array.from({ length: levels + 1 }, (_, i) => {
      const a = (i / levels - 0.5) * 3.136;
      return [y + sin(a) * ry, cos(a) * rx, cos(a) * rz, x, z, 0.87 + 0.13 * sin(a)];
    });
    this.rings(rows, n, color, bone);
  }

  cord(points, color, bone, n = 5) {
    let axis;
    const path = points.map((p) => new THREE.Vector3(...p));
    path.forEach((p, i) => {
      const t = new THREE.Vector3().subVectors(path[Math.min(i + 1, path.length - 1)],
        path[Math.max(i - 1, 0)]).normalize();
      if (!axis) axis = Math.abs(t.y) < 0.87 ? up.clone() : right.clone();
      axis.addScaledVector(t, -axis.dot(t)).normalize();
      const side = new THREE.Vector3().crossVectors(axis, t);
      const start = this.positions.length / 3;
      const r = points[i][3];
      for (let j = 0; j < n; j += 1) {
        const a = tau * j / n;
        const q = p.clone().addScaledVector(axis, r * cos(a)).addScaledVector(side, r * sin(a));
        this.vertex(q.x, q.y, q.z, color, bone, points[i][4] ?? 1);
      }
      if (i) this.band(start - n, n);
    });
  }

  finish() {
    const g = new THREE.BufferGeometry();
    g.setIndex(this.indices);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    // 半精度顏色保留大於 1 的膚色校正。最後一個有效權重取餘數，總和保持為 1。
    const colorSrc = this.colors;
    const colors = new Uint16Array(colorSrc.length);
    const toHalf = THREE.DataUtils.toHalfFloat;
    for (let i = 0; i < colorSrc.length; i += 1) colors[i] = toHalf(colorSrc[i]);
    const weights = new Uint16Array(this.weights.length);
    for (let i = 0; i < weights.length; i += 4) {
      weights[i + 1] = Math.round(this.weights[i + 1] * 65535);
      weights[i + 2] = Math.min(65535 - weights[i + 1], Math.round(this.weights[i + 2] * 65535));
      weights[i] = 65535 - weights[i + 1] - weights[i + 2];
    }
    g.setAttribute('color', new THREE.Float16BufferAttribute(colors, 3));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.joints, 4));
    g.setAttribute('skinWeight', new THREE.Uint16BufferAttribute(weights, 4, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('surface', new THREE.Uint8BufferAttribute(this.fabric, 1));
    g.computeVertexNormals();
    return g;
  }
}

export function rig(geometry, material) {
  const person = new THREE.SkinnedMesh(geometry, material);
  const bones = [];
  function joint(parent, x, y, z) {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    (parent === -1 ? person : bones[parent]).add(b);
    bones.push(b);
  }
  joint(-1, 0, 0.935, 0);
  joint(0, 0, 0.17, 0);
  joint(1, 0, 0.413, 0.008);
  sides.forEach((s, i) => {
    const off = 3 + i * 5;
    joint(0, s * 0.093, 0, 0);
    joint(off, 0, -0.425, 0);
    joint(off + 1, 0, -0.42, 0);
    joint(1, s * 0.195, 0.295, 0);
    joint(off + 3, 0, -0.286, 0);
  });
  joint(2, 0, 0.109, 0.073);
  // 顎關節向耳側後移，張口時頦部繞顳顎關節向下後方轉。
  joint(2, 0, 0.061, 0.02);
  joint(12, 0, -0.339, 0);
  person.bind(new THREE.Skeleton(bones));
  person.frustumCulled = false;
  person.receiveShadow = true;
  return person;
}
