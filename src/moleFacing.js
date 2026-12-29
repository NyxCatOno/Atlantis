import * as THREE from 'three';
import { seeded } from './builder.js';
import { breakwater } from './breakwater.js';

// One near-field mesh shared by both moles. The ragged dressed faces stand
// proud of the core but never project beyond the existing string course.
export default function moleFacing() {
  const random = seeded(73054);
  const xyz = [];
  const uv = [];
  const colors = [];
  const faces = [];
  const { width, radius, fromZ, headZ } = breakwater;
  const half = (headZ - fromZ) * .5;
  const limit = half - Math.sqrt(radius ** 2 - (width * .5 + .12) ** 2);
  const stone = new THREE.Color();
  const courses = [[-.65, -.023], [-.022, .573], [.58, 1.192], [1.503, 2.275]];
  for (const side of [-1, 1]) {
    courses.forEach(([low, high], row) => {
      let start = -half + .23;
      while (start < limit) {
        let end = start + .94 + random() * 1.47;
        if (limit - end < .73) end = limit;
        const bevel = .012 + random() ** 2 * .047;
        const relief = .048 + random() * .05;
        const tint = random();
        const warm = tint < .41 ? 0x928368 : 0x887561;
        stone.setHex(tint < .16 ? 0x645b51 : warm);
        stone.multiplyScalar(.76 + .46 * random());
        const base = xyz.length / 3;
        const bed = Math.floor(random() * 11) + row * 11;
        const corners = Array.from({ length: 4 }, () => .019 + random() ** 3 * .124);
        for (let face = 0; face < 2; face += 1) {
          const trim = .005 + face * bevel;
          const a = start + trim;
          const b = end - trim;
          const foot = low + trim;
          const top = high - trim;
          const [bl, br, tr, tl] = corners;
          const loop = [[a + bl, foot], [b - br, foot], [b, foot + br], [b, top - tr],
            [b - tr, top], [a + tl, top], [a, top - tl], [a, foot + bl]];
          for (const [z, y] of loop) {
            const depth = face ? relief - random() ** 3 * .029 : -.023;
            const level = (y - low) / (high - low);
            xyz.push(side * (width / 2 + depth), y, z);
            uv.push(-2, (bed + .06 + .88 * level) / 11);
            const shade = face ? .99 : .42;
            colors.push(stone.r * shade, stone.g * shade, stone.b * shade);
          }
        }
        // Front fan and the eight splayed edges. The buried back is open.
        const triangle = (a, b, c) => {
          if (side < 0) faces.push(base + a, base + b, base + c);
          else faces.push(base + a, base + c, base + b);
        };
        for (let i = 0; i < 8; i += 1) {
          const j = (i + 1) % 8;
          triangle(i, j, j + 8);
          triangle(i, j + 8, i + 8);
          if (i > 0 && i < 7) triangle(8, i + 8, j + 8);
        }
        start = end;
      }
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  // The area-weighted normal at a clipped corner otherwise favours a
  // single narrow bevel and bends the reflection across the whole block.
  const { position, normal } = geo.attributes;
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    if (Math.abs(x) < width / 2) continue;
    n.fromBufferAttribute(normal, i);
    n.x += 1.77 * Math.sign(x);
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  // Cull each shore independently even with just two shared instances.
  geo.userData.nearDistance = 1;
  geo.userData.detailDistance = 152;
  return geo;
}
