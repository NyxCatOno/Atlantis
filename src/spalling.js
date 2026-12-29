import * as THREE from 'three';

const signs = [-1, 1];
const picks = new Set(['limestone', 'marble', 'dark', 'ashlar']);
const keyOf = ([x, y, z]) => Number(x > 0) + 2 * Number(y > 0) + 4 * Number(z > 0);

// 每個角有三個接點，鄰面沿稜線共用裂口的輪廓。平整的面保留獨立法線，
// 崩落帶沿折線有獨立頂點，陰影、剪影和倒影都能看見缺口。
export function chippedBlock(trim, variant) {
  let state = 6712 + variant * 397;
  const rng = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const points = [];
  const uv = [];
  const indices = [];
  const planes = Array.from({ length: 6 }, () => []);
  const corners = Array.from({ length: 8 }, () => []);
  const offsets = corners.map(() => {
    const chip = rng() ** 2 * 2.7;
    return trim.map((r) => Math.min(.19, r * (1.09 + rng() * .69 + chip)));
  });
  function point(position, wear = 0) {
    uv.push(-3 - wear, 0);
    return points.push(new THREE.Vector3(...position)) - 1;
  }
  function tri(a, b, c, axis, sign) {
    const n = new THREE.Triangle(points[a], points[b], points[c]).getNormal(new THREE.Vector3());
    const facing = axis === undefined ? n.dot(points[a]) : n.getComponent(axis) * sign;
    if (facing < 0) indices.push(a, c, b);
    else indices.push(a, b, c);
  }

  for (let t = 0; t < 3; t += 1) {
    const u = (t + 1) % 3;
    const v = (t + 2) % 3;
    const n = Math.max(4, Math.min(23, Math.round(.22 / trim[t])));
    signs.forEach((su) => signs.forEach((sv) => {
      const corner = (st) => {
        const xyz = [];
        xyz[t] = st;
        xyz[u] = su;
        xyz[v] = sv;
        return keyOf(xyz);
      };
      const lo = -.5 + offsets[corner(-1)][t];
      const hi = .5 - offsets[corner(1)][t];
      const center = Math.floor(1 + rng() * (n - 1));
      const impact = .34 + 2.68 * rng() ** 1.4;
      const left = [];
      const right = [];
      for (let j = 0; j <= n; j += 1) {
        const offset = j === 0 || j === n ? 0 : rng() * .53 - .265;
        const axisPoint = lo + (hi - lo) * (j + offset) / n;
        const impactZone = Math.max(0, 1 - Math.abs(j - center) / 1.84) * impact;
        const dent = .37 + rng() * .37 + impactZone + rng() ** 6 * 1.93;
        const edge = (k) => Math.min(.179, trim[k] * dent * (.67 + .49 * rng()));
        const profile = (axis, other, sign) => {
          const onCorner = j === 0 || j === n;
          const c = corner(j === 0 ? -1 : 1);
          let id = corners[c][axis];
          if (!onCorner || id === undefined) {
            const p = [];
            p[t] = axisPoint;
            p[axis] = sign * .5;
            const inset = onCorner ? offsets[c][other] : edge(other);
            p[other] = (axis === u ? sv : su) * (.5 - inset);
            id = point(p);
            if (onCorner) corners[c][axis] = id;
          }
          return id;
        };
        left.push(profile(u, v, su));
        right.push(profile(v, u, sv));
      }
      // 面輪廓以各面局部的逆時針順序拼接。端點由下一段重用。
      planes[u * 2 + Number(su > 0)].push({ ids: left });
      planes[v * 2 + Number(sv > 0)].push({ ids: right });
      const bevel = (id) => point(points[id].toArray(), .28 + .33 * rng());
      const a = left.map(bevel);
      const b = right.map(bevel);
      for (let k = 1; k <= n; k += 1) {
        tri(a[k - 1], a[k], b[k], u, su);
        tri(b[k - 1], a[k - 1], b[k], v, sv);
      }
    }));
  }
  planes.forEach((edges, side) => {
    const axis = Math.floor(side / 2);
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    const contour = [];
    const remaining = edges.map(({ ids }) => ids);
    contour.push(...remaining.pop());
    while (remaining.length) {
      const last = contour.at(-1);
      const index = remaining.findIndex((line) => line[0] === last || line.at(-1) === last);
      const [line] = remaining.splice(index, 1);
      if (line[0] !== last) line.reverse();
      contour.push(...line.slice(1));
    }
    contour.pop();
    const shape = contour.map((i) => new THREE.Vector2(points[i].getComponent(u), points[i].getComponent(v)));
    THREE.ShapeUtils.triangulateShape(shape, []).forEach(([a, b, c]) => {
      tri(contour[a], contour[b], contour[c], axis, signs[side % 2]);
    });
  });
  corners.forEach((ids) => tri(...ids.map((id) => point(points[id].toArray(), .81))));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => p.toArray()), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.userData.chamfer = true;
  geometry.userData.spalled = true;
  return geometry;
}

export function stoneLibrary(simpleBlock) {
  const shapes = new Map();
  let index = 0;
  return (name, w, h, d, bevel) => {
    if (!picks.has(name) || Math.min(w, h, d) < .1 || Math.max(w, h, d) > 4.9) {
      return simpleBlock(w, h, d, bevel);
    }
    index += 1;
    const radius = bevel * (name === 'marble' ? .47 : .84);
    const trim = [w, h, d].map((v) => Math.min(.095, 2 ** Math.round(Math.log2(radius / v))));
    const variant = (index * 733 + Math.round(w * 101 + d * 371)) % 5;
    const id = [variant, ...trim].join('/');
    if (!shapes.has(id)) {
      const geometry = chippedBlock(trim, variant);
      geometry.userData.distant = simpleBlock(w, h, d, bevel);
      shapes.set(id, geometry);
    }
    return shapes.get(id);
  };
}
