import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import crownSpray from './crownSpray.js';
import midFrond from './midFrond.js';

// The same canvas transforms drive both the distant silhouette and the
// unfolded foreground. Keep the original planting RNG and texture intact.
const patterns = new WeakMap();
const middle = new WeakMap();
const crowns = new WeakMap();

// A section contains whole blades or twigs. Group their attachment points
// spatially, but retain the complete extent of each curved piece. In each
// triangle two independent barycentric coefficients give a conservative
// bounding rectangle even when the original card is folded sharply.
function sectionsFor(parts, vertices, indices) {
  const cells = new Map();
  parts.forEach(({ first, index }, i) => {
    const end = parts[i + 1]?.first ?? vertices.length;
    const last = parts[i + 1]?.index ?? indices.length;
    const root = vertices[first];
    // Long spines need their own bounds. A single low branch with a
    // high tip must not drag nearby low leaves through every level.
    const id = root.wood ? 'stem-' + i : Math.floor(root.u * 22) * 64 + Math.floor(root.v * 22);
    if (!cells.has(id)) cells.set(id, { slot: cells.size, size: 0, faces: new Map() });
    const cell = cells.get(id);
    Object.assign(parts[i], { slot: cell.slot, end, last });
    cell.size += last - index;
    for (let j = first; j < end; j += 1) {
      const { triangle, depth } = vertices[j];
      const [a, b, c, , x, y] = triangle;
      const key = a * 10 + b;
      if (!cell.faces.has(key)) {
        cell.faces.set(key, { a, b, c, left: x, right: x, bottom: y, top: y, low: depth, high: depth });
      }
      const face = cell.faces.get(key);
      face.left = Math.min(face.left, x);
      face.right = Math.max(face.right, x);
      face.bottom = Math.min(face.bottom, y);
      face.top = Math.max(face.top, y);
      face.low = Math.min(face.low, depth);
      face.high = Math.max(face.high, depth);
    }
  });
  return [...cells.values()];
}

export function frondPattern(ctx, size, species = 'olive') {
  const cypress = species === 'cypress';
  const grove = species === 'grove';
  const units = grove ? 512 : 384;
  const vertices = [];
  const indices = [];
  const parts = [];
  const stem = new THREE.Color(cypress ? 0x66563a : 0x786540);
  const leaf = new THREE.Color();
  const sections = grove ? [.15, .45, .76] : [.076, .21, .39, .62, .8, .93];
  const smallBlades = [.28, .71];
  const shortScales = [.43];
  const longScales = [.28, .64];
  function writeVertex(target, m, x, y, depth, color, gain, offset, s = 0, t = 0) {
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
    target.push({
      u, v, triangle, depth: depth / units, color: color.clone().multiplyScalar(gain),
      wood: color === stem, offset: offset / units, s, t,
    });
  }
  const vertex = writeVertex.bind(null, vertices);
  const midVertices = [];
  const midParts = [];
  const midIndices = [];
  const midSpray = midFrond(species, writeVertex.bind(null, midVertices), midParts, midVertices, midIndices);
  const farVertices = [];
  const farIndices = [];
  const farParts = [];
  const far = crownSpray(species, writeVertex.bind(null, farVertices), farVertices, farParts, farIndices);
  function twig(length, bend, thickness, base = 0, rise = 0) {
    const m = ctx.getTransform?.();
    if (!Number.isFinite(m?.a)) return;
    parts.push({ first: vertices.length, index: indices.length });
    far.stem(m, length, bend, thickness, stem, base, rise);
    midSpray.stem(m, length, bend, thickness, stem, base, rise);
    // Use actual nodes along the supporting axes. Small terminal twigs
    // taper through just a few sections, but the trunk and its long forks
    // must pass through the same loci as the branches that grow from them.
    const support = Math.abs(length) > (grove ? 90 : cypress ? 135 : 55);
    const nodes = grove ? 8 : cypress ? 14 : 22;
    // For the shorter shoots, keep the chord error of the quadratic
    // below the local radius so the petioles still meet the stem.
    const minimum = Math.ceil(Math.sqrt(Math.abs(bend) / thickness));
    const segments = support ? nodes + 1 : Math.max(minimum, Math.ceil(Math.abs(length) / 22), 1);
    const sides = support ? 4 : 3;
    const phase = .93 * length + bend;
    for (let i = 0; i <= segments; i += 1) {
      let t = i / segments;
      if (support && i && i < segments) {
        t = grove ? (i - .5) / nodes : .045 + (i - 1) * .94 / nodes;
      }
      const k = vertices.length;
      const twist = .32 * t + .18 * Math.sin(phase + 6.2 * t);
      // Older nodes swell where a lateral shoot branches off. Preserve
      // the exact axis and the points supporting the next fork.
      const node = Math.sin(i * 2.39 + phase);
      const taper = thickness * (.66 - .38 * t) * (1 + .12 * node + .17 * Math.max(node, 0) ** 3);
      for (let j = 0; j < sides; j += 1) {
        const angle = Math.PI * j * 2 / sides + twist;
        const r = taper * (1 + .08 * Math.sin(angle * 2 + phase));
        const gain = .84 + t * .44 + .17 * Math.cos(angle * 3 + phase + .84 * i);
        // Stems have no leaf veins. Reuse that attribute for length along
        // the twig and a continuous transverse coordinate across the bark.
        vertex(m, bend * t * t + Math.cos(angle) * r, length * t,
          r * Math.sin(angle), stem, gain, base + rise * t, t, .86 * Math.sin(angle));
        if (i > 0) {
          const a = k + j;
          const b = k + (j + 1) % sides;
          if (length > 0) indices.push(a - sides, b - sides, a, a, b - sides, b);
          else indices.push(a - sides, a, b - sides, a, b, b - sides);
        }
      }
    }
  }
  function blade(width, height, turn, offset = 0) {
    const m = ctx.getTransform?.();
    if (!Number.isFinite(m?.a)) return;
    parts.push({ first: vertices.length, index: indices.length });
    const curl = Math.sin(height * .96 + turn);
    const tip = .79 * curl * width;
    const fold = Math.sin(4.1 * width + turn) * .47 * width;
    const roll = Math.sin(height * 3.42 + width) * 1.12;
    const bow = Math.cos(width * 17.49 + turn);
    const sin = Math.sin(turn);
    const cos = Math.cos(turn);
    leaf.set(ctx.fillStyle);
    far.leaf(m, width, height, turn, leaf);
    midSpray.leaf(m, width, height, turn, leaf, offset);
    const base = vertices.length;
    vertex(m, 0, 0, 0, leaf, .68, offset);
    // A long cypress scale needs a second shoulder. On the smaller
    // garden leaves two rows still span the full central rib and curl.
    let rows = sections;
    if (cypress) rows = Math.abs(height) > 12.35 ? longScales : shortScales;
    if (grove && width * height < 42) rows = smallBlades;
    const skew = Math.sin(width * 6.1 - height);
    for (const t of rows) {
      // Sample the two cubic contours of treeBlade; roll the edges around
      // the raised midrib and let individual tips curl out of the old plane.
      const a = 3 * (1 - t) ** 2 * t;
      const b = 3 * (1 - t) * t * t;
      const c = t ** 3;
      const mid = cypress ? tip * t * t : b * (.055 * width + fold) + c * tip;
      const neck = .31 + .69 * THREE.MathUtils.smoothstep(t, .05, .22);
      // The shoulder rows bound the cubic edge even between sections.
      // Preserve the narrow olive petiole while making the signed lateral
      // coordinate follow its actual width rather than a rectangular UV.
      const envelope = (a + b * 1.255) * (grove ? 1.16 : 1.13);
      // Overscan the shoulder so the rounded tip and curved scale edges
      // fit inside the same four triangles even on the shortest shoots.
      const scaleEdge = rows === longScales ? 3.8 * t * (1 - t) : 1;
      const silhouette = cypress ? scaleEdge : envelope;
      const breadth = grove ? 1 : neck;
      const span = silhouette * width * (cypress ? 1.07 : breadth);
      const twist = roll + t * .47 * bow + .23 * skew * Math.sin(Math.PI * t);
      const y = height * (.24 * a + .685 * b + c);
      const z = height * t * (.18 * bow + .42 * curl * (1 - t));
      const k = vertices.length;
      for (const side of [0, 1, -1]) {
        const ripple = Math.sin(24.6 * t + height + 2.1 * side);
        const extent = span * side * (1 + .13 * skew * side + .054 * ripple);
        // Roll the whole convex section. Holding the edge drop vertical
        // would flatten a blade viewed along its own plane.
        const lip = Math.abs(extent) * (.26 + .13 * ripple + .11 * t);
        const x = mid + Math.cos(twist) * extent + Math.sin(twist) * lip;
        const along = y + height * side * .065 * b;
        const depth = z + Math.sin(twist) * extent - Math.cos(twist) * lip;
        vertex(m, x * cos - along * sin, along * cos + x * sin, depth, leaf,
          .81 + .27 * t + .12 * side + .076 * ripple, offset, side * silhouette, t);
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
    midSpray.finish();
    const atlas = far.finish();
    if (atlas) {
      const spray = pack(farVertices, farIndices, farParts, .11);
      spray.atlas = atlas;
      crowns.set(texture, spray);
    }
    patterns.set(texture, pack(vertices, indices, parts, .06));
    middle.set(texture, pack(midVertices, midIndices, midParts, .08));
  }
  return { twig, blade, attach };
}

function pack(vertices, indices, parts, tag) {
  // Pack an immutable interpolation stencil once. All nearby trees use
  // the same stencil even though the nine control points are different.
  const weights = new Float32Array(vertices.length * 10);
  const offsets = new Float32Array(vertices.length);
  const uv = new THREE.BufferAttribute(new Float32Array(vertices.length * 2), 2);
  const bladeUV = tag === .11
    ? new THREE.Uint16BufferAttribute(new Uint16Array(vertices.length * 2), 2, true)
    : new THREE.Int8BufferAttribute(new Int8Array(vertices.length * 2), 2, true);
  vertices.forEach((v, i) => {
    weights.set(v.triangle, i * 10);
    offsets[i] = v.offset;
    weights[i * 10 + 6] = v.depth;
    v.color.toArray(weights, i * 10 + 7);
    uv.setXY(i, .501, v.wood ? .5 + tag : .5 - tag);
    bladeUV.setXY(i, v.s, v.t);
  });
  const cells = sectionsFor(parts, vertices, indices);
  return {
    weights, offsets, indices: new Uint16Array(indices), uv, bladeUV, cells, parts,
    bounds: new WeakMap(),
  };
}

function layout(pattern, card) {
  if (pattern.bounds.has(card)) return pattern.bounds.get(card);
  const { position } = card.attributes;
  const across = new THREE.Vector3().fromBufferAttribute(position, 5);
  const up = new THREE.Vector3().fromBufferAttribute(position, 1);
  const temp = new THREE.Vector3();
  across.sub(temp.fromBufferAttribute(position, 3));
  up.sub(temp.fromBufferAttribute(position, 7));
  const scale = Math.sqrt(across.length() * up.length());
  // Neighbouring sprays share the same botanical pattern but face into
  // opposite sides of a fork. Retain the projected silhouette while
  // varying which way the secondary twigs splay out of that silhouette.
  const phase = position.getX(4) * 123 + position.getY(4) * 75 + position.getZ(4) * 59;
  const splay = (Math.cos(phase) < 0 ? -1 : 1) * (1 + .17 * Math.sin(phase));
  const depth = across.cross(up).setLength(scale);
  const boxes = new Float32Array(pattern.cells.length * 6);
  const points = position.array;
  pattern.cells.forEach(({ faces }, i) => {
    const start = i * 6;
    boxes.fill(Infinity, start, start + 3);
    boxes.fill(-Infinity, start + 3, start + 6);
    for (const face of faces.values()) {
      for (let axis = 0; axis < 3; axis += 1) {
        const a = points[face.a * 3 + axis];
        const x = points[face.b * 3 + axis] - a;
        const y = points[face.c * 3 + axis] - a;
        const z = depth.getComponent(axis);
        const low = a + Math.min(x * face.left, x * face.right)
          + Math.min(y * face.bottom, y * face.top) + Math.min(z * face.low, z * face.high);
        const high = a + Math.max(x * face.left, x * face.right)
          + Math.max(y * face.bottom, y * face.top) + Math.max(z * face.low, z * face.high);
        const k = start + axis;
        boxes[k] = Math.min(boxes[k], low);
        boxes[k + 3] = Math.max(boxes[k + 3], high);
      }
    }
  });
  const data = { boxes, depth, scale, splay, phase };
  pattern.bounds.set(card, data);
  return data;
}

function select(pattern, card, focus, reach, mask) {
  if (!focus || !Number.isFinite(reach)) return pattern.indices.length;
  const { boxes } = layout(pattern, card);
  const { x, y, z } = focus;
  let count = 0;
  for (let i = 0; i < pattern.cells.length; i += 1) {
    const k = i * 6;
    const dx = Math.max(0, boxes[k] - x, x - boxes[k + 3]);
    const dy = Math.max(0, boxes[k + 1] - y, y - boxes[k + 4]);
    const dz = Math.max(0, boxes[k + 2] - z, z - boxes[k + 5]);
    if (dx * dx + dy * dy + dz * dz > (reach + .00001) ** 2) continue;
    if (mask) mask[i] = 1;
    count += pattern.cells[i].size;
  }
  return count;
}

export function patchCost(texture, card, focus, reach) {
  return select(patterns.get(texture), card, focus, reach) / 3;
}

export function midCost(texture, card, focus, reach) {
  return select(middle.get(texture), card, focus, reach) / 3;
}

export function unfold(texture, card, focus, reach) {
  return expand(patterns.get(texture), card, focus, reach);
}

export function unfoldMid(texture, card, focus, reach) {
  return expand(middle.get(texture), card, focus, reach);
}

function expand(pattern, card, focus, reach) {
  const { weights, offsets, parts } = pattern;
  const { position, shelter, color } = card.attributes;
  const { depth, scale, splay, phase } = layout(pattern, card);
  const mask = new Uint8Array(pattern.cells.length);
  const size = select(pattern, card, focus, reach, mask);
  const full = size === pattern.indices.length;
  let count = 0;
  for (const part of parts) {
    if (full || mask[part.slot]) count += part.end - part.first;
  }
  const indices = new Uint16Array(size);
  const points = new Float32Array(count * 3);
  const tint = new Float32Array(count * 3);
  const shade = new Int8Array(count * 3);
  const relief = new Int16Array(count * 3);
  const uv = new Float32Array(count * 2);
  const bladeUV = new pattern.bladeUV.array.constructor(count * 2);
  const axis = depth.toArray();
  const wood = position.array;
  const light = color.array;
  const occlusion = shelter.array;
  let next = 0;
  let face = 0;
  for (const part of parts) {
    if (!full && !mask[part.slot]) continue;
    // Give each unfolded blade a repeatable fingerprint. Use its original
    // part address, not the compacted index, as patches enter/leave the eye.
    // u > 1 is reserved for untextured blades. v keeps the LOD tag.
    const blade = pattern.uv.getY(part.first) < .5 && pattern.uv.getY(part.first) > .4;
    const id = Math.sin(phase * .723 + part.first * .61803398875) * 2735.11;
    const key = id - Math.floor(id);
    const pigment = blade ? 2 + key : .501;
    const displacement = next - part.first;
    for (let i = part.index; i < part.last; i += 1) {
      indices[face] = pattern.indices[i] + displacement;
      face += 1;
    }
    for (let i = part.first; i < part.end; i += 1) {
      const j = i * 10;
      const x = weights[j + 3];
      const y = weights[j + 4];
      const z = weights[j + 5];
      for (let k = 0; k < 3; k += 1) {
        const a = weights[j] * 3 + k;
        const b = weights[j + 1] * 3 + k;
        const c = weights[j + 2] * 3 + k;
        const n = next * 3 + k;
        points[n] = x * wood[a] + y * wood[b] + z * wood[c] + axis[k] * weights[j + 6];
        relief[n] = Math.round(axis[k] * offsets[i] * splay * 32767);
        tint[n] = weights[j + 7 + k] * (x * light[a] + y * light[b] + z * light[c]);
        const dim = x * occlusion[a] + y * occlusion[b] + z * occlusion[c];
        shade[n] = Math.max(-127, Math.min(127, Math.round(dim)));
      }
      for (let k = 0; k < 2; k += 1) {
        bladeUV[2 * next + k] = pattern.bladeUV.array[2 * i + k];
      }
      uv[2 * next] = pigment;
      uv[2 * next + 1] = pattern.uv.array[2 * i + 1];
      next += 1;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  geometry.setAttribute('shelter', new THREE.BufferAttribute(shade, 3, true));
  geometry.setAttribute('twigOffset', new THREE.BufferAttribute(relief, 3, true));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('bladeUV', new THREE.BufferAttribute(bladeUV, 2, true));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += scale * .24 * Math.abs(splay);
  return geometry;
}

export function crownPattern(texture) {
  return crowns.get(texture);
}

export function crownGeometry(texture, cards) {
  const spray = crowns.get(texture);
  const fans = cards.map((card, index) => {
    const geometry = expand(spray, card);
    // Individual forks follow the lighting hemisphere of their parent
    // crown. Raw triangle winding is arbitrary after the canvas rotations,
    // and would otherwise darken whole clumps even on the sunlit side.
    const { normal } = geometry.attributes;
    const { normal: parent } = card.attributes;
    const n = new THREE.Vector3();
    const out = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let i = 0; i < normal.count; i += 1) {
      if (spray.uv.getY(i) > .5) continue;
      out.set(0, 0, 0);
      for (let j = i * 10; j < i * 10 + 3; j += 1) {
        p.fromBufferAttribute(parent, spray.weights[j]);
        out.addScaledVector(p, spray.weights[j + 3]);
      }
      n.fromBufferAttribute(normal, i);
      if (n.dot(out) < 0) n.negate();
      n.lerp(out.normalize(), .67).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    const ids = new Uint8Array(geometry.attributes.position.count).fill(index + 1);
    geometry.setAttribute('leafFan', new THREE.BufferAttribute(ids, 1));
    return geometry;
  });
  const geometry = mergeGeometries(fans);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .12;
  return geometry;
}

export function hasPattern(texture) {
  return patterns.has(texture);
}
