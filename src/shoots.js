import * as THREE from 'three';

const { Vector3 } = THREE;
const leafTypes = {
  cypress: { young: 0x345738, mature: 0x849a51, length: .016, width: .073 },
  olive: { young: 0x556b45, mature: 0xaab18c, length: .012, width: .148 },
  grove: { young: 0x527338, mature: 0x94ab5a, length: .018, width: .266 },
};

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
  const type = leafTypes[species];
  const tint = new THREE.Color(type.young);
  const silver = new THREE.Color(type.mature);
  const sections = fringe && !cypress ? [.22, .49, .78] : [.32, .69];
  const brown = new THREE.Color(0x66513e);
  const growth = new THREE.Color(0x536833);
  function add(p, n, color, gain, u = .501, v = color === brown ? .503 : .501, s = 0, t = 0) {
    points.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    colors.push(color.r * gain, color.g * gain, color.b * gain);
    // Keep each twig's shelter and its blade/stem tag in the same
    // vertex stream even when the species grow different leaf counts.
    if (fringe) {
      uvs.push(u, color === brown || color === growth ? .63 : .37);
      shade.push(shelter.x, shelter.y, shelter.z);
    } else uvs.push(u, v);
    tissue.push(Math.round(s * 127), Math.round(t * 127));
  }
  function bridge(start, end, width, tip = width * .71, young = false) {
    const axis = end.clone().sub(start);
    if (axis.lengthSq() < 1e-9) return;
    axis.normalize();
    const across = new Vector3(1, 0, 0);
    if (Math.abs(axis.y) < .96) across.crossVectors(up, axis).normalize();
    else across.crossVectors(new Vector3(0, 0, 1), axis).normalize();
    const first = points.length / 3;
    for (let i = 0; i < 3; i += 1) {
      const n = across.clone().applyAxisAngle(axis, i * Math.PI * 2 / 3);
      add(start.clone().addScaledVector(n, width), n, brown, .69);
      add(end.clone().addScaledVector(n, tip), n, young ? growth : brown, .89);
      const a = first + i * 2;
      const b = first + (i + 1) % 3 * 2;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  // A compact, keeled scale overlaps each outer pair on the cypress.
  function cypressScale(p, direction, leaf, node, color, size, width) {
    const v = points.length / 3;
    const flank = direction.clone().cross(leaf).normalize().multiplyScalar(node % 2 ? 1 : -1);
    const bud = direction.clone().addScaledVector(flank, .43).normalize();
    const ridge = p.clone().addScaledVector(bud, .35 * size);
    const across = bud.clone().cross(flank).normalize();
    const face = across.clone().cross(bud).normalize();
    add(p, face, color, .77);
    add(ridge.clone().addScaledVector(face, width * .66), face, color, 1.05, .501, .501, 0, .46);
    for (const side of [1, -1]) {
      const edge = ridge.clone().addScaledVector(across, width * side * .84);
      const edgeNormal = face.clone().addScaledVector(across, side * .53).normalize();
      add(edge, edgeNormal, color, .97, .501, .501, side, .46);
    }
    add(p.clone().addScaledVector(bud, size * .77), face, color, 1.3, .501, .501, 0, 1);
    indices.push(v, v + 2, v + 1, v, v + 1, v + 3, v + 1, v + 2, v + 4, v + 1, v + 4, v + 3);
  }

  function blade(origin, leaf, span, n, color, size, width, twist, curl) {
    let p = origin;
    const droop = .083 + .16 * twist;
    const v = points.length / 3;
    // Tiny pointed petioles nest inside the parent stem. Keep the leaf
    // base a distinct vertex so its vein starts at the end of the stalk.
    if (fringe && !cypress) {
      const base = p.clone().addScaledVector(leaf, size * (.086 + .033 * curl));
      for (let side = 0; side < 3; side += 1) {
        const radial = span.clone().applyAxisAngle(leaf, side * Math.PI * 2 / 3);
        add(p.clone().addScaledVector(radial, size * .023), radial, brown, .83);
        indices.push(v + side, v + (side + 1) % 3, v + 3);
      }
      add(base, n, brown, 1.27);
      p = base;
    }
    const base = points.length / 3;
    add(p, n, color, .54);
    for (const u of sections) {
      const rise = u * (.25 - u * (.25 + droop));
      const mid = p.clone().addScaledVector(leaf, size * u)
        .addScaledVector(span, curl * width * .48 * u * u).addScaledVector(n, size * rise);
      const bend = n.clone().addScaledVector(leaf, 2 * (.25 + droop) * u - .25).normalize();
      const r = points.length / 3;
      add(mid, bend, color, .93 + .24 * u, .501, .501, 0, u);
      const breadth = Math.sin(Math.PI * u) ** .63 * (1 + (.51 - u) * (.22 + .26 * curl));
      for (const s of [1, -1]) {
        const w = breadth * width * (1 + .129 * twist * s);
        const fold = (cypress ? -.72 : -.39) + s * curl * (u - .35);
        const edge = mid.clone().addScaledVector(span, s * w).addScaledVector(n, w * fold);
        add(edge, bend.clone().addScaledVector(span, -s * fold).normalize(),
          color, .82 + s * .084 * curl, .501, .501, s, u);
      }
      if (r === base + 1) indices.push(base, r, r + 1, base, r + 2, r);
      else indices.push(r - 3, r, r - 2, r - 2, r, r + 1, r - 3, r - 1, r, r, r - 1, r + 2);
    }
    const tip = points.length / 3;
    const end = p.clone().addScaledVector(leaf, size).addScaledVector(span, width * curl * .48)
      .addScaledVector(n, -size * droop);
    add(end, n.clone().addScaledVector(leaf, .25 + 2 * droop).normalize(),
      color, 1.17, .501, .501, 0, 1);
    indices.push(tip - 3, tip, tip - 2, tip - 3, tip - 1, tip);
  }

  // 讓葉簇的枝柄從實際木質分岔長出。近處用錐形小枝，遠處僅保留貼圖中的枝柄。
  if (olive && !fringe) {
    for (const { attributes, userData } of sprays) {
      const { anchor } = userData;
      if (!anchor) continue;
      const base = new Vector3().fromBufferAttribute(attributes.position, 7);
      bridge(anchor, base, .0016, .00078);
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
      bridge(root, end, .0026, .00071);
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
  const exposed = olive ? 14 : 18;
  const stems = fringe ? sprays.length : exposed;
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
      if (olive) bridge(new Vector3().fromBufferAttribute(position, 7), root, .00114);
      if (species === 'grove' && k % 2) {
        bridge(new Vector3().fromBufferAttribute(sprays[k - 1].attributes.position, 4), root, .00186);
      }
      if (cypress) {
        const h = Math.min(.865, root.y - .057);
        bridge(new Vector3(0, h, 0), root, .00157);
      }
    }
    const axis = new Vector3(root.x, 0, root.z);
    if (axis.lengthSq() < 1e-8) axis.set(0, 0, 1);
    axis.normalize();
    const dx = new Vector3().crossVectors(up, axis);
    // Derive local variation from the branch itself, independent of the
    // planting RNG. Two variants with the same fork number grow differently.
    const phase = root.x * 137 + root.z * 91 + root.y * 41 + k * 2.37;
    const sway = Math.sin(phase * 2.91);
    const lean = Math.sin(k * 1.7);
    const out = axis.clone().addScaledVector(dx, lean * .54);
    if (fringe) out.applyAxisAngle(up, (.89 + .56 * sway) * (k % 2 ? 1 : -1));
    const reach = olive ? .078 : .102;
    let length = reach + (fringe ? .034 * Math.cos(k * 7.21) : .018 * lean);
    let fall = fringe ? -.42 + .72 * Math.sin(k * .81) : -.36 + .49 * Math.sin(k * .71 + 3);
    if (cypress) {
      // Project a portion of the sprays beyond the textured crown. Keep
      // the leader short and steep, the lower boughs longer and wider.
      length = (.031 + .009 * lean) * (1.19 - .58 * root.y);
      fall = 1.81 + .68 * sway + root.y;
    } else if (fringe && !olive) {
      length *= k % 2 ? 1.07 : 1.26;
      fall = fall * .71 - .084;
    }
    const turn = new Vector3().crossVectors(up, out).normalize().multiplyScalar(.51 * sway);
    // Three triangular sections remain visible from below and from the side.
    // Interpolate attachment points on the actual segments, including the tip.
    const spine = [];
    for (let i = 0; i <= 3; i += 1) {
      const t = i / 3;
      const p = root.clone().addScaledVector(out, length * t)
        .addScaledVector(turn, length * t * (1 - t))
        .addScaledVector(up, length * t * (fall - .37 * t));
      spine.push(p);
      const tangent = out.clone().addScaledVector(turn, 1 - 2 * t)
        .addScaledVector(up, fall - .74 * t).normalize();
      const radial = up.clone().cross(tangent).normalize();
      const v = points.length / 3;
      const width = (.00141 - t * .00103) * (cypress ? .48 : 1);
      for (let side = 0; side < 3; side += 1) {
        const n = radial.clone().applyAxisAngle(tangent, side * Math.PI * 2 / 3);
        add(p.clone().addScaledVector(n, width), n, cypress && i ? growth : brown, .91 + .13 * n.y);
        const a = v + side;
        const b = v + (side + 1) % 3;
        if (i > 0) indices.push(a - 3, b - 3, a, a, b - 3, b);
      }
    }
    // Opposite pairs rotate around the live stem. A cypress keeps its
    // overlapping scales upright, whereas grove leaves alternate singly.
    const pairs = olive || cypress;
    const nodes = (olive ? 5 : 7) + (fringe ? Math.round(sway) - 1 : 0);
    // Use a second flush on exposed branches. Cypress scales divide
    // between two leaders. Grove trees have a smaller pendent side twig.
    let sideNodes = 0;
    let fork;
    if (fringe && !olive && Math.cos(phase * 1.9) > -.33) {
      sideNodes = cypress ? 2 : 3;
      const side = k % 2 ? 1 : -1;
      const spread = up.clone().cross(out).normalize();
      fork = spine[1].clone().addScaledVector(out, length * .41)
        .addScaledVector(spread, length * side * (cypress ? .69 : .32))
        .addScaledVector(up, length * (cypress ? .81 + .17 * lean : -.39 + .24 * lean));
      bridge(spine[1], fork, cypress ? .00049 : .00088, cypress ? .00017 : .00024, cypress);
    }
    const mainNodes = cypress ? nodes - sideNodes : nodes;
    const roll = Math.cos(phase) * 1.61;
    for (let i = 0; i < (mainNodes + sideNodes) * (pairs ? 2 : 1); i += 1) {
      const node = pairs ? Math.floor(i / 2) : i;
      const lateral = node >= mainNodes;
      const count = lateral ? sideNodes : mainNodes;
      const start = (node - (lateral ? mainNodes : 0) + 1) / count;
      const t = start + Math.sin(node * 6.89 + phase) * (1 - start) * .24 / count;
      const segment = Math.min(2, Math.floor(3 * t));
      const from = lateral ? spine[1] : spine[segment];
      const to = lateral ? fork : spine[segment + 1];
      const p = from.clone().lerp(to, lateral ? t : 3 * t - segment);
      const direction = to.clone().sub(from).normalize();
      const twist = Math.sin(i * 3.98 + phase * 1.791);
      const curl = Math.cos(i * 2.31 + phase);
      const angle = roll + node * (pairs ? 1.52 : 2.39) + Math.sin(node + phase) * .29;
      const spread = new Vector3().crossVectors(up, direction).normalize()
        .applyAxisAngle(direction, angle);
      if (pairs && i % 2) spread.negate();
      const leaf = spread.multiplyScalar(1.07 - .43 * t + curl * .19)
        .addScaledVector(direction, (cypress ? .96 : .43) + .66 * t)
        .addScaledVector(up, .11 * twist - .15 * t).normalize();
      const span = new Vector3().crossVectors(up, leaf).normalize();
      span.applyAxisAngle(leaf, twist * .88);
      const n = new Vector3().crossVectors(leaf, span).normalize();
      const color = tint.clone().lerp(silver, .28 + .18 * twist + .14 * t + .07 * sway);
      if (!olive && lateral) color.lerp(silver, t * .26);
      const size = type.length * (1.11 + curl * .19 - t ** 3 * .19) * (lateral ? .84 : 1);
      const width = size * type.width * (1 + .13 * twist);
      if (cypress && i % 2 === 0) cypressScale(p, direction, leaf, node, color, size, width);
      blade(p, leaf, span, n, color, size, width, twist, curl);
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
