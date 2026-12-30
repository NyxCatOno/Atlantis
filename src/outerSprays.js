import * as THREE from 'three';

// Seven fine sprays form one branch. Reduce them together so each branch
// still grows from the same side of the tree when the viewer flies past.
export default function outerSprays(sprays, kind, stem, girth) {
  const upright = kind >= 5;
  const span = upright ? .195 : .386;
  const points = [];
  const normals = [];
  const light = [];
  const uv = [];
  const indices = [];
  const up = new THREE.Vector3(0, 1, 0);

  // Taper the trunk into the continuous core behind the lower forks.
  for (let i = 0; i < 3; i += 1) {
    const angle = i * Math.PI * 2 / 3;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    points.push(x * girth * 1.28, -.04, z * girth * 1.28,
      stem.x + x * girth * .6, stem.y + .21, stem.z + z * girth * .6);
    normals.push(x, 0, z, x, 0, z);
    uv.push(i / 3, 0, i / 3, 1);
    light.push(-1, -1);
    const a = 2 * i;
    const b = (a + 2) % 6;
    indices.push(a, a + 1, b, b, a + 1, b + 1);
  }

  function lobe(centre, radius, turn, tilt, shade, id) {
    const out = new THREE.Vector3(Math.cos(turn), tilt, Math.sin(turn)).normalize();
    const roll = upright ? .84 * Math.sin(id * 2.71) : id * 2.71;
    const right = up.clone().cross(out).normalize().applyAxisAngle(out, roll);
    const lift = out.clone().cross(right);
    const tile = upright ? 3 : (kind + id) % 3;
    const first = points.length / 3;
    // Tilt and bow each branch independently. Neighbours can still
    // occlude its sides when the view crosses the top of the tree.
    for (let j = 0; j < 5; j += 1) {
      const u = j === 4 ? .5 : j % 2;
      const v = j === 4 ? .5 : Math.floor(j / 2);
      const edge = right.clone().multiplyScalar((upright ? 2.72 : 2.18) * (u - .5))
        .addScaledVector(lift, 2.04 * (v - .5));
      const n = out.clone().addScaledVector(edge, .79).normalize();
      const bulge = j === 4 ? .43 : -.32 + .19 * Math.sin(2.61 * j + id);
      edge.addScaledVector(out, bulge);
      edge.y *= span;
      const p = centre.clone().addScaledVector(edge, radius);
      const r = Math.hypot(p.x, p.z);
      const taper = r < .69 ? 1 : (.69 + .31 * Math.tanh((r - .69) / .36)) / r;
      const top = p.y < .83 ? p.y : .83 + .16 * Math.tanh((p.y - .83) / .18);
      points.push(p.x * taper, Math.max(.15, top), p.z * taper);
      normals.push(n.x, n.y, n.z);
      uv.push((tile % 2 + .04 + .92 * u) * .5, (Math.floor(tile / 2) + .04 + .92 * v) * .5);
      light.push(shade * ((j === 4 ? 1.12 : .85) + n.y * .15 + edge.y * .41));
    }
    const tip = first + 4;
    indices.push(first, first + 1, tip, first + 1, first + 3, tip,
      first + 3, first + 2, tip, first + 2, first, tip);
  }
  for (let i = 0; i < sprays.length; i += 7) {
    const centre = new THREE.Vector3();
    let radius = 0;
    let shade = 0;
    for (let j = i; j < i + 7; j += 1) {
      const spray = sprays[j];
      centre.add(spray.centre);
      radius += spray.radius;
      shade += spray.exposure;
    }
    centre.multiplyScalar(1 / 7);
    const id = i / 7;
    const turn = Math.atan2(centre.z, centre.x);
    // Open an irregular slot of sky between neighbouring limbs.
    const flare = Math.sin(id * 6.84 + kind * 2.48);
    centre.x *= 1.05 + .11 * flare;
    centre.z *= 1.05 - .08 * flare;
    centre.y += (upright ? .014 : .037) * flare;
    const tilt = (centre.y - .53) * (upright ? .9 : 2.9) + .29 * Math.sin(id * 4.33);
    lobe(centre, radius * (.25 + .027 * flare), turn, tilt, shade / 7, id);
  }
  // The innermost forks fill the spaces behind the open outer branch tips.
  for (let i = 0; i < 3; i += 1) {
    const turn = kind * 2.31 + .28 + Math.PI * i;
    const offset = upright ? 0 : .091 * i;
    const centre = new THREE.Vector3(stem.x + Math.cos(turn) * offset,
      .43 + i * (upright ? .149 : .112), stem.z + Math.sin(turn) * offset);
    lobe(centre, upright ? .62 - .118 * i : .54 - i * .05, kind + 2.4 * i, .71 * i, .66 + .18 * i, i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('light', new THREE.Float32BufferAttribute(light, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}
