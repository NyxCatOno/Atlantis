import * as THREE from 'three';

// 中點沿兩端切平面形成的三次曲線偏移。邊只作一次，讓相鄰的三角面
// 共用位置、UV 和骨重。眼瞼縫、口腔內緣、圖集邊界與衣物保持原樣。
function formEdges(source, length) {
  const { position, normal, surface, skinIndex } = source.attributes;
  const ids = source.index.array;
  const edges = new Map();
  const halves = new Int32Array(length);
  const pairs = [];
  const stride = position.count;
  for (let i = 0; i < length; i += 1) {
    const a = ids[i];
    const b = ids[i % 3 === 2 ? i - 2 : i + 1];
    if (surface.getX(a) !== 3 || surface.getX(b) !== 3) continue;
    if (position.getZ(a) < .023 || position.getZ(b) < .023) continue;
    if (skinIndex.getX(a) !== 2 || skinIndex.getX(b) !== 2
        || skinIndex.getY(a) !== skinIndex.getY(b)) continue;
    const prev = edges.get(b * stride + a);
    if (prev === undefined) {
      edges.set(a * stride + b, i);
      continue;
    }
    const dx = position.getX(b) - position.getX(a);
    const dy = position.getY(b) - position.getY(a);
    const dz = position.getZ(b) - position.getZ(a);
    const chord = dx * dx + dy * dy + dz * dz;
    if (chord < .0021 ** 2 || chord > .022 ** 2) continue;
    const alignment = normal.getX(a) * normal.getX(b) + normal.getY(a) * normal.getY(b)
      + normal.getZ(a) * normal.getZ(b);
    if (alignment < .49) continue;
    const id = stride + pairs.length / 2;
    halves[prev] = id;
    halves[i] = id;
    pairs.push(a, b);
  }
  return { halves, pairs };
}

function tessellate(source, length, halves, count) {
  const ids = source.index.array;
  const out = [];
  for (let i = 0; i < length; i += 3) {
    const ab = halves[i];
    const bc = halves[i + 1];
    const ca = halves[i + 2];
    const a = ids[i];
    const b = ids[i + 1];
    const c = ids[i + 2];
    if (ab && bc && ca) {
      out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    } else if (!ab && !bc && !ca) {
      out.push(a, b, c);
    } else {
      // 循環重排為第一條邊已切、最後一條未切，保持繞序。
      let k = 2;
      if (ab && !ca) k = 0;
      else if (bc && !ab) k = 1;
      const j = i + k;
      const next = i + ((k + 1) % 3);
      const last = ids[i + ((k + 2) % 3)];
      out.push(ids[j], halves[j], last);
      if (halves[next]) out.push(halves[j], ids[next], halves[next], halves[j], halves[next], last);
      else out.push(halves[j], ids[next], last);
    }
  }
  const Index = count >= 65535 ? Uint32Array : Uint16Array;
  const indices = new Index(out.length + ids.length - length);
  indices.set(out);
  indices.set(ids.subarray(length), out.length);
  return new THREE.BufferAttribute(indices, 1);
}

export function refine(source, length) {
  const { halves, pairs } = formEdges(source, length);
  const refined = new THREE.BufferGeometry();
  const first = source.attributes.position.count;
  for (const [name, original] of Object.entries(source.attributes)) {
    const { itemSize, array, normalized } = original;
    const count = (first + pairs.length / 2) * itemSize;
    const attribute = original.isFloat16BufferAttribute
      ? new THREE.Float16BufferAttribute(count, itemSize)
      : new THREE.BufferAttribute(new array.constructor(count), itemSize, normalized);
    attribute.array.set(array);
    for (let j = 0; j < pairs.length; j += 2) {
      const a = pairs[j];
      const b = pairs[j + 1];
      const q = first + j / 2;
      if (name === 'skinWeight') {
        const amount = Math.round((array[4 * a + 1] + array[4 * b + 1]) / 2);
        attribute.array[q * 4] = 65535 - amount;
        attribute.array[q * 4 + 1] = amount;
      } else if (original.isFloat16BufferAttribute) {
        attribute.setXYZ(q, (original.getX(a) + original.getX(b)) * .5,
          (original.getY(a) + original.getY(b)) * .5, (original.getZ(a) + original.getZ(b)) * .5);
      } else {
        for (let k = 0; k < itemSize; k += 1) {
          const left = original.getComponent(a, k);
          const right = original.getComponent(b, k);
          attribute.setComponent(q, k, (left + right) * .5);
        }
      }
    }
    refined.setAttribute(name, attribute);
  }
  const { position, normal } = refined.attributes;
  const edge = new THREE.Vector3();
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (let j = 0; j < pairs.length; j += 2) {
    const a = pairs[j];
    const b = pairs[j + 1];
    const q = first + j / 2;
    left.fromBufferAttribute(normal, a);
    right.fromBufferAttribute(normal, b);
    edge.fromBufferAttribute(position, b).sub(point.fromBufferAttribute(position, a));
    const curve = .125 * THREE.MathUtils.smoothstep(left.dot(right), .49, .88);
    point.addScaledVector(edge, .5).addScaledVector(left, -curve * left.dot(edge))
      .addScaledVector(right, curve * right.dot(edge));
    position.setXYZ(q, point.x, point.y, point.z);
    left.add(right).normalize();
    normal.setXYZ(q, left.x, left.y, left.z);
  }
  refined.setIndex(tessellate(source, length, halves, position.count));
  Object.assign(refined.userData, source.userData);
  return refined;
}

// 極近景只保留最近使用的四套服飾與臉部網格，避免沿路把整座城市的模型複製一遍。
export default function closeFaces() {
  const cache = new Map();
  return (source, length) => {
    if (cache.has(source)) {
      const geometry = cache.get(source);
      cache.delete(source);
      cache.set(source, geometry);
      return geometry;
    }
    if (cache.size >= 4) {
      const oldest = cache.keys().next().value;
      cache.get(oldest).dispose();
      cache.delete(oldest);
    }
    const geometry = refine(source, length);
    cache.set(source, geometry);
    return geometry;
  };
}
