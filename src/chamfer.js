import * as THREE from 'three';

// 六張面各保留四個頂點，另外連接十二條倒角和八個三角角面。
// 幾何仍在單位盒內，陰影與碰撞共用同一份實例矩陣。
function makeBlock(trim) {
  const geo = new THREE.BoxGeometry();
  const { position, normal } = geo.attributes;
  const groups = new Map();
  const indices = Array.from(geo.index.array);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  function link(key, id) {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  }
  function tri(i, j, k) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, j).sub(a);
    c.fromBufferAttribute(position, k).sub(a);
    if (b.cross(c).dot(a) < 0) indices.push(i, k, j);
    else indices.push(i, j, k);
  }
  for (let i = 0; i < position.count; i += 1) {
    const corner = a.fromBufferAttribute(position, i).toArray().map(Math.sign);
    const axis = Math.floor(i / 8);
    link(corner.join(','), i);
    const point = corner.map((sign, j) => {
      if (j === axis) return sign * .5;
      const edge = [...corner];
      edge[j] = 0;
      link(edge.join(','), i);
      return sign * (.5 - trim[j]);
    });
    position.setXYZ(i, ...point);
    normal.setXYZ(i, ...corner.map((sign, j) => (j === axis ? sign : 0)));
  }
  groups.forEach(([i, j, k, l]) => {
    tri(i, j, k);
    if (l !== undefined) {
      // 方盒每面頂點的枚舉方向不同，用距離選出對角線。
      const d = (v) => a.fromBufferAttribute(position, i)
        .distanceToSquared(b.fromBufferAttribute(position, v));
      if (d(k) > d(l)) tri(i, k, l);
      else tri(j, k, l);
    }
  });
  geo.clearGroups();
  geo.setIndex(indices);
  geo.userData.chamfer = true;
  geo.userData.trim = trim;
  return geo;
}

export default function blockLibrary() {
  const blocks = new Map();
  return (w, h, d, bevel) => {
    const r = Math.min(w * .38, h * .38, d * .38, Math.max(.0001, bevel));
    const trim = [w, h, d].map((v) => Math.min(.38, 2 ** Math.round(Math.log2(r / v))));
    const key = trim.join('/');
    if (!blocks.has(key)) blocks.set(key, makeBlock(trim));
    return blocks.get(key);
  };
}
