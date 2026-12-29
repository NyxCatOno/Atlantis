import * as THREE from 'three';

const { Vector3 } = THREE;

// 樹冠下緣能從側面、下方同時看見葉子。讓實體小枝從既有葉簇中央伸出，
// 葉片兩側共用隆起的中脈，尖端逐漸彎垂。與原本枝葉合併，不增加繪製批次。
export default function shoots(sprays, olive) {
  const points = [];
  const normals = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const up = new Vector3(0, 1, 0);
  const tint = new THREE.Color(olive ? 0x556b45 : 0x527338);
  const silver = new THREE.Color(olive ? 0xaab18c : 0x94ab5a);
  const brown = new THREE.Color(0x66513e);
  function add(p, n, color, gain) {
    points.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    colors.push(color.r * gain, color.g * gain, color.b * gain);
    uvs.push(0.501, color === brown ? .503 : .501);
  }
  // 讓葉簇的枝柄從實際木質分岔長出。近處用錐形小枝，遠處僅保留貼圖中的枝柄。
  if (olive) {
    for (const { attributes, userData } of sprays) {
      const { anchor } = userData;
      if (!anchor) continue;
      const base = new Vector3().fromBufferAttribute(attributes.position, 7);
      const axis = base.clone().sub(anchor);
      if (axis.lengthSq() < .000001) continue;
      axis.normalize();
      const radial = new Vector3().crossVectors(up, axis).normalize();
      const first = points.length / 3;
      for (let i = 0; i < 3; i += 1) {
        const side = radial.clone().applyAxisAngle(axis, i * Math.PI * 2 / 3);
        add(anchor.clone().addScaledVector(side, .0016), side, brown, .72);
        add(base.clone().addScaledVector(side, .00078), side, brown, 1);
        const j = first + i * 2;
        const k = first + (i + 1) % 3 * 2;
        indices.push(j, k, j + 1, j + 1, k, k + 1);
      }
    }
  }
  const stems = olive ? 14 : 18;
  const length = olive ? 0.064 : 0.071;
  for (let j = 0; j < stems; j += 1) {
    const k = Math.floor(j * sprays.length / stems);
    const { position } = sprays[k].attributes;
    const root = new Vector3().fromBufferAttribute(position, 4);
    if (root.y > 0.88) continue;
    const axis = new Vector3(root.x, 0, root.z).normalize();
    const dx = new Vector3().crossVectors(up, axis);
    const lean = Math.sin(k * 1.7);
    const out = axis.clone().addScaledVector(dx, lean * 0.54);
    const fall = -0.27 + 0.67 * Math.sin(k * 0.71 + 3);
    const arc = (t) => root.clone().addScaledVector(out, length * t)
      .addScaledVector(up, length * t * (fall - 0.37 * t));
    for (let i = 0; i < 6; i += 1) {
      const t = i / 5;
      const p = arc(t);
      const v = points.length / 3;
      const width = 0.0011 - t * 0.00089;
      add(p.clone().addScaledVector(dx, width), up, brown, 1);
      add(p.clone().addScaledVector(dx, -width), up, brown, 0.85);
      if (i > 0) indices.push(v - 2, v - 1, v, v, v - 1, v + 1);
    }
    for (let i = 0; i < 10; i += 1) {
      const t = olive ? (Math.floor(i / 2) + 1) / 5 : (i + 1) / 10;
      const p = arc(t);
      const v = points.length / 3;
      const twist = Math.sin(i * 3.98 + j * 1.791);
      const side = i % 2 === 0 ? 1 : -1;
      const leaf = dx.clone().multiplyScalar(side * (1.04 - 0.51 * t))
        .addScaledVector(out, 0.48 + 0.27 * t)
        .addScaledVector(up, 0.38 * twist - 0.24 * t).normalize();
      const span = new Vector3().crossVectors(up, leaf).normalize();
      span.applyAxisAngle(leaf, twist * 0.95);
      const n = new Vector3().crossVectors(leaf, span).normalize();
      const color = tint.clone().lerp(silver, 0.38 + 0.37 * twist);
      const size = (olive ? 0.011 : 0.016) * (1.03 + twist * 0.24);
      const width = size * (olive ? 0.136 : 0.26);
      const droop = .094 + .132 * twist;
      add(p, n, color, .43);
      for (const u of [.31, .69]) {
        const rise = .067 - u * u * droop;
        const mid = p.clone().addScaledVector(leaf, size * u).addScaledVector(n, size * rise);
        const bend = n.clone().addScaledVector(leaf, 2 * droop * u).normalize();
        add(mid, bend, color, 1.12);
        for (const s of [1, -1]) {
          const edge = mid.clone().addScaledVector(span, s * width * (.96 + .17 * twist * s))
            .addScaledVector(n, width * (-.34 + s * twist * (u - .49)));
          add(edge, bend.clone().addScaledVector(span, s * .47).normalize(), color, .82 + s * .09);
        }
      }
      const end = p.addScaledVector(leaf, size).addScaledVector(span, width * twist * .55)
        .addScaledVector(n, -size * droop);
      add(end, n.clone().addScaledVector(leaf, .47).normalize(), color, 1.14);
      indices.push(v, v + 1, v + 2, v, v + 3, v + 1,
        v + 1, v + 4, v + 2, v + 2, v + 4, v + 5,
        v + 1, v + 3, v + 4, v + 4, v + 3, v + 6,
        v + 4, v + 7, v + 5, v + 4, v + 6, v + 7);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}
