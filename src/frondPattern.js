import * as THREE from 'three';

// The same canvas transforms drive both the distant silhouette and the
// unfolded foreground. Keep the original planting RNG and texture intact.
const patterns = new WeakMap();

export function frondPattern(ctx, size, species = 'olive') {
  const cypress = species === 'cypress';
  const grove = species === 'grove';
  const units = grove ? 512 : 384;
  const vertices = [];
  const indices = [];
  const stem = new THREE.Color(cypress ? 0x485934 : 0x786540);
  const leaf = new THREE.Color();
  const sections = cypress ? [.36] : grove ? [.18, .45, .74, .89] : [.09, .23, .42, .62, .79, .93];
  function vertex(m, x, y, depth, color, gain, offset, s = 0, t = 0) {
    const u = (m.a * x + m.c * y + m.e) / size;
    const v = 1 - (m.b * x + m.d * y + m.f) / size;
    // The original PlaneGeometry has three rows, starting at the tip.
    // Interpolate its actual triangles, including the bend at the base.
    const col = Number(u > .5);
    const row = Number(v < .5);
    const fx = 2 * u - col;
    const fy = 2 * (1 - v) - row;
    const k = row * 3 + col;
    const triangle = fx + fy <= 1
      ? [k, k + 1, k + 3, 1 - fx - fy, fx, fy]
      : [k + 4, k + 3, k + 1, fx + fy - 1, 1 - fx, 1 - fy];
    vertices.push({
      triangle, depth: depth / units, color: color.clone().multiplyScalar(gain),
      wood: color === stem, offset: offset / units, s, t,
    });
  }
  function twig(length, bend, thickness, base = 0, rise = 0) {
    const m = ctx.getTransform?.();
    if (!Number.isFinite(m?.a)) return;
    const segments = Math.max(2, Math.ceil(Math.abs(length) / 15));
    const sides = cypress || grove ? 3 : 4;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const k = vertices.length;
      for (let j = 0; j < sides; j += 1) {
        const angle = Math.PI * j * 2 / sides;
        const r = thickness * (.66 - .41 * t);
        vertex(m, bend * t * t + Math.cos(angle) * r, length * t,
          r * Math.sin(angle), stem, .86 + t * .36, base + rise * t);
        if (i > 0) {
          const a = k + j;
          const b = k + (j + 1) % sides;
          indices.push(a - sides, a, b - sides, a, b, b - sides);
        }
      }
    }
  }
  function blade(width, height, turn, offset = 0) {
    const m = ctx.getTransform?.();
    if (!Number.isFinite(m?.a)) return;
    const curl = Math.sin(height * .96 + turn);
    const tip = .79 * curl * width;
    const fold = Math.sin(4.1 * width + turn) * .47 * width;
    const roll = Math.sin(height * 3.42 + width) * 1.12;
    const bow = Math.cos(width * 17.49 + turn);
    const sin = Math.sin(turn);
    const cos = Math.cos(turn);
    leaf.set(ctx.fillStyle);
    const base = vertices.length;
    vertex(m, 0, 0, 0, leaf, .68, offset);
    for (const t of sections) {
      // Sample the two cubic contours of treeBlade; roll the edges around
      // the raised midrib and let individual tips curl out of the old plane.
      const a = 3 * (1 - t) ** 2 * t;
      const b = 3 * (1 - t) * t * t;
      const c = t ** 3;
      const mid = cypress ? tip * t * t : b * (.055 * width + fold) + c * tip;
      const span = cypress ? .78 * width : (a + b * 1.255) * width * (1 + .043 * Math.sin(31*t+height));
      const twist = roll + t * .43 * bow;
      const k = vertices.length;
      for (const side of [0, 1, -1]) {
        const x = mid + Math.cos(twist) * span * side;
        const y = height * (.24 * a + (.685 + side * .065) * b + c);
        const z = height * t * (.18 * bow + .42 * curl * (1 - t))
          + span * (Math.sin(twist) * side - .29 * Math.abs(side));
        vertex(m, x * cos - y * sin, y * cos + x * sin, z, leaf,
          .96 + .16 * t + .11 * side, offset, side, t);
      }
      if (k === base + 1) indices.push(base, k + 1, k, base, k, k + 2);
      else indices.push(k - 3, k - 2, k, k - 2, k + 1, k, k - 3, k, k - 1, k, k + 2, k - 1);
    }
    const k = vertices.length;
    vertex(m, tip * cos - height * sin, height * cos + tip * sin,
      height * .18 * bow, leaf, 1.16, offset, 0, 1);
    indices.push(k - 3, k - 2, k, k - 3, k, k - 1);
  }
  function attach(texture) {
    if (!vertices.length) return;
    // Pack an immutable interpolation stencil once. All nearby trees use
    // the same stencil even though the nine control points are different.
    const weights = new Float32Array(vertices.length * 10);
    const offsets = new Float32Array(vertices.length);
    const uv = new THREE.BufferAttribute(new Float32Array(vertices.length * 2), 2);
    const bladeUV = new THREE.Int8BufferAttribute(new Int8Array(vertices.length * 2), 2, true);
    vertices.forEach((v, i) => {
      weights.set(v.triangle, i * 10);
      offsets[i] = v.offset;
      weights[i * 10 + 6] = v.depth;
      v.color.toArray(weights, i * 10 + 7);
      uv.setXY(i, .501, v.wood ? .56 : .44);
      bladeUV.setXY(i, v.s, v.t);
    });
    patterns.set(texture, { weights, offsets, indices: new Uint16Array(indices), uv, bladeUV });
  }
  return { twig, blade, attach };
}

export function unfold(texture, card) {
  const { weights, offsets, indices, uv, bladeUV } = patterns.get(texture);
  const { position, shelter, color } = card.attributes;
  const across = new THREE.Vector3().fromBufferAttribute(position, 5);
  const up = new THREE.Vector3().fromBufferAttribute(position, 1);
  const temp = new THREE.Vector3();
  across.sub(temp.fromBufferAttribute(position, 3));
  up.sub(temp.fromBufferAttribute(position, 7));
  const scale = Math.sqrt(across.length() * up.length());
  const depth = across.cross(up).setLength(scale);
  const points = new THREE.BufferAttribute(new Float32Array(uv.count * 3), 3);
  const tint = new THREE.BufferAttribute(new Float32Array(uv.count * 3), 3);
  const shade = new THREE.Int8BufferAttribute(new Int8Array(uv.count * 3), 3, true);
  const relief = new THREE.Int16BufferAttribute(new Int16Array(uv.count * 3), 3, true);
  const p = new THREE.Vector3();
  const sample = (attr, j) => p.fromBufferAttribute(attr, weights[j])
    .multiplyScalar(weights[j + 3]).addScaledVector(temp.fromBufferAttribute(attr, weights[j + 1]), weights[j + 4])
    .addScaledVector(temp.fromBufferAttribute(attr, weights[j + 2]), weights[j + 5]);
  for (let i = 0; i < uv.count; i += 1) {
    const j = i * 10;
    sample(position, j).addScaledVector(depth, weights[j + 6]);
    points.setXYZ(i, p.x, p.y, p.z);
    relief.setXYZ(i, depth.x * offsets[i], depth.y * offsets[i], depth.z * offsets[i]);
    sample(color, j);
    tint.setXYZ(i, p.x * weights[j + 7], p.y * weights[j + 8], p.z * weights[j + 9]);
    sample(shelter, j).clampScalar(-1, 1);
    shade.setXYZ(i, p.x, p.y, p.z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setAttribute('position', points);
  geometry.setAttribute('color', tint);
  geometry.setAttribute('shelter', shade);
  geometry.setAttribute('twigOffset', relief);
  geometry.setAttribute('uv', uv.clone());
  geometry.setAttribute('bladeUV', bladeUV.clone());
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += scale * .24;
  return geometry;
}

export function hasPattern(texture) {
  return patterns.has(texture);
}
