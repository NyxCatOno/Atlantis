import * as THREE from 'three';

const { Vector3 } = THREE;

// 樹冠下緣能從側面、下方同時看見葉子。讓實體小枝從既有葉簇中央伸出，
// 葉片兩側共用隆起的中脈，尖端逐漸彎垂。與原本枝葉合併，不增加繪製批次。
export default function shoots(sprays, species, fringe = false) {
  const olive = species === 'olive';
  const cypress = species === 'cypress';
  const shade = [];
  const shelter = new Vector3();
  const points = [];
  const normals = [];
  const colors = [];
  const uvs = [];
  const tissue = [];
  const indices = [];
  const up = new Vector3(0, 1, 0);
  const tint = new THREE.Color(cypress ? 0x345738 : olive ? 0x556b45 : 0x527338);
  const silver = new THREE.Color(cypress ? 0x849a51 : olive ? 0xaab18c : 0x94ab5a);
  const brown = new THREE.Color(0x66513e);
  function add(p, n, color, gain, u = .501, v = color === brown ? .503 : .501, s = 0, t = 0) {
    points.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    colors.push(color.r * gain, color.g * gain, color.b * gain);
    // Keep each twig's shelter and its blade/stem tag in the same
    // vertex stream even when the species grow different leaf counts.
    if (fringe) {
      uvs.push(u, color === brown ? .63 : .37);
      shade.push(shelter.x, shelter.y, shelter.z);
    } else uvs.push(u, v);
    tissue.push(Math.round(s * 127), Math.round(t * 127));
  }
  // 讓葉簇的枝柄從實際木質分岔長出。近處用錐形小枝，遠處僅保留貼圖中的枝柄。
  if (olive && !fringe) {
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
  // A second woody shoot follows each grove fork out beyond the large
  // leaves. Curl its five-point tuft back around the twig in three axes.
  // Keep the same draw call and spend fewer triangles on interior leaves.
  if (!olive && !fringe) {
    const fan = [[0, 0], [1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < sprays.length; i += 2) {
      const { position, color } = sprays[i].attributes;
      const root = new Vector3().fromBufferAttribute(position, 4);
      const outward = new Vector3(root.x, 0, root.z).normalize();
      const across = up.clone().cross(outward);
      const roll = Math.sin(i * 1.341);
      const pitch = Math.cos(i * 4.584);
      const axis = outward.clone().addScaledVector(across, roll * .94)
        .addScaledVector(up, pitch * .71 - .32).normalize();
      const end = root.clone().addScaledVector(axis, .098 + .041 * roll * roll);
      for (const direction of [up, across]) {
        const k = points.length / 3;
        add(root.clone().addScaledVector(direction, .0028), direction, brown, .71);
        add(root.clone().addScaledVector(direction, -.0028), direction, brown, .64);
        add(end, axis, brown, .93);
        indices.push(k, k + 1, k + 2);
      }
      const span = up.clone().cross(axis).normalize().applyAxisAngle(axis, roll * 2.31);
      const rise = axis.clone().cross(span);
      const scale = .124 + pitch * .032;
      const gain = new THREE.Color().fromBufferAttribute(color, 4);
      const apex = points.length / 3;
      fan.forEach(([x, y], j) => {
        const reach = j === 0 ? 0 : -.58 + .27 * Math.sin(j * 4.19 + i);
        const side = span.clone().multiplyScalar(x).addScaledVector(rise, y * .93);
        const p = end.clone().addScaledVector(side, scale).addScaledVector(axis, scale * reach);
        const n = axis.clone().addScaledVector(side, .88).addScaledVector(up, .45).normalize();
        const light = (j === 0 ? 1.25 : 1.02) + n.y * .25;
        add(p, n, gain, light, .5 + x * .5, .5 + y * .5);
        if (j) indices.push(apex, apex + j, apex + (j % 4) + 1);
      });
    }
  }
  const stems = fringe ? sprays.length : olive ? 14 : 18;
  // The lower fringe is seen against the sky from the path. Grow from
  // the outermost of adjacent forks instead of burying leaves in the crown.
  const score = ({ attributes: { position } }) => (
    Math.hypot(position.getX(4), position.getZ(4)) - .64 * position.getY(4)
  );
  for (let j = 0; j < stems; j += 1) {
    const first = Math.floor(j * sprays.length / stems);
    const next = Math.floor((j + 1) * sprays.length / stems);
    let k = first;
    for (let i = first + 1; i < next; i += 1) {
      if (score(sprays[i]) > score(sprays[k])) k = i;
    }
    const { position } = sprays[k].attributes;
    const root = new Vector3().fromBufferAttribute(position, 4);
    if (root.y > (fringe ? .97 : .88)) continue;
    if (fringe) {
      const { array } = sprays[k].attributes.shelter;
      shelter.fromArray(array, 4 * 3);
    }
    const axis = new Vector3(root.x, 0, root.z).normalize();
    const dx = new Vector3().crossVectors(up, axis);
    const lean = Math.sin(k * 1.7);
    const out = axis.clone().addScaledVector(dx, lean * .54);
    if (fringe) out.applyAxisAngle(up, 1.01 * (k % 2 ? 1 : -1));
    const length = cypress ? .019 + lean * .008
      : (olive ? .078 : .102) + (fringe ? .034 * Math.cos(k * 7.21) : .018 * lean);
    const fall = cypress ? 2.6 + .89 * lean
      : fringe ? -.42 + .72 * Math.sin(k * .81) : -.36 + .49 * Math.sin(k * .71 + 3);
    // Three triangular sections remain visible from below and from the side.
    // Interpolate attachment points on the actual segments, including the tip.
    const spine = [];
    for (let i = 0; i <= 3; i += 1) {
      const t = i / 3;
      const p = root.clone().addScaledVector(out, length * t)
        .addScaledVector(up, length * t * (fall - .37 * t));
      spine.push(p);
      const tangent = out.clone().addScaledVector(up, fall - .74 * t).normalize();
      const radial = up.clone().cross(tangent).normalize();
      const v = points.length / 3;
      const width = (.00141 - t * .00103) * (cypress ? .48 : 1);
      for (let side = 0; side < 3; side += 1) {
        const n = radial.clone().applyAxisAngle(tangent, side * Math.PI * 2 / 3);
        add(p.clone().addScaledVector(n, width), n, brown, .91 + .13 * n.y);
        const a = v + side;
        const b = v + (side + 1) % 3;
        if (i > 0) indices.push(a - 3, b - 3, a, a, b - 3, b);
      }
    }
    const count = cypress ? 12 : olive ? 10 : 7;
    for (let i = 0; i < count; i += 1) {
      const t = olive || cypress ? (Math.floor(i / 2) + 1) * 2 / count : (i + 1) / count;
      const segment = Math.min(2, Math.floor(3 * t));
      const p = spine[segment].clone().lerp(spine[segment + 1], 3 * t - segment);
      const v = points.length / 3;
      const twist = Math.sin(i * 3.98 + j * 1.791);
      const side = i % 2 === 0 ? 1 : -1;
      const leaf = dx.clone().multiplyScalar(side * (1.04 - 0.51 * t))
        .addScaledVector(out, 0.48 + 0.27 * t)
        .addScaledVector(up, 0.38 * twist - 0.24 * t).normalize();
      if (cypress) leaf.addScaledVector(up, 1.07 + .86 * t).normalize();
      const span = new Vector3().crossVectors(up, leaf).normalize();
      span.applyAxisAngle(leaf, twist * 0.95);
      const n = new Vector3().crossVectors(leaf, span).normalize();
      const color = tint.clone().lerp(silver, 0.38 + 0.37 * twist);
      const size = (cypress ? .009 : olive ? .012 : .018) * (1.08 + twist * .24 - t ** 3 * .17);
      const width = size * (cypress ? .11 : olive ? .163 : .26);
      const droop = .094 + .132 * twist;
      add(p, n, color, .43);
      for (const u of [.31, .69]) {
        const rise = .067 - u * u * droop;
        const mid = p.clone().addScaledVector(leaf, size * u).addScaledVector(n, size * rise);
        const bend = n.clone().addScaledVector(leaf, 2 * droop * u).normalize();
        add(mid, bend, color, 1.03, .501, .501, 0, u);
        for (const s of [1, -1]) {
          const edge = mid.clone().addScaledVector(span, s * width * (.96 + .17 * twist * s))
            .addScaledVector(n, width * (-.34 + s * twist * (u - .49)));
          add(edge, bend.clone().addScaledVector(span, s * .47).normalize(),
            color, .82 + s * .09, .501, .501, s, u);
        }
      }
      const end = p.addScaledVector(leaf, size).addScaledVector(span, width * twist * .55)
        .addScaledVector(n, -size * droop);
      add(end, n.clone().addScaledVector(leaf, .47).normalize(), color, 1.14, .501, .501, 0, 1);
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
  geometry.setAttribute('bladeUV', new THREE.Int8BufferAttribute(tissue, 2, true));
  if (fringe) geometry.setAttribute('shelter', new THREE.Int8BufferAttribute(shade, 3, true));
  return geometry;
}
