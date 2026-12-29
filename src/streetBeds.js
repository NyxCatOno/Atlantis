import * as THREE from 'three';
import { seeded } from './builder.js';

// 以樹幹的包圍範圍決定植穴大小，沿街的舊地界是上限。切角後仍容得下
// 寬度 84% 內的樹幹。植穴和腳下短草使用相同的切角距離。
const cut = .26;
const rim = [
  [1, 1 - cut], [1, cut - 1], [1 - cut, -1], [cut - 1, -1],
  [-1, cut - 1], [-1, 1 - cut], [cut - 1, 1], [1 - cut, 1],
];
const plot = new THREE.BufferGeometry();
const vertices = [0, .5, 0];
const faces = [];
const uv = [2, 1];
rim.forEach(([x, z], i) => {
  vertices.push(.5 * x, .5, .5 * z, .5 * x, -.5, .5 * z);
  uv.push(2, 0, 2, 0);
  const j = 1 + 2 * i;
  const next = 1 + 2 * ((i + 1) % rim.length);
  faces.push(0, j, next, j, j + 1, next, next, j + 1, next + 1);
});
plot.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
plot.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
plot.setIndex(faces);
plot.computeVertexNormals();
plot.userData.cornerCut = cut;

export function bedClearance(x, z, w, d, corner = cut) {
  const a = w - Math.abs(x);
  const b = d - Math.abs(z);
  return Math.min(a, b, (a * d + b * w - corner * w * d) / Math.hypot(w, d));
}

function bounds(values, limit) {
  const a = Math.min(...values);
  const b = Math.max(...values);
  const start = Math.max(a - 3.4, -limit / 2);
  const end = Math.min(b + 3.4, limit / 2);
  return [(start + end) / 2, (end - start) / 2];
}

export function streetBed(b, trees, width, x, z, yaw, unedged = false) {
  const [u, w] = bounds(trees.map((tree) => tree[0]), width);
  const [v, d] = bounds(trees.map((tree) => tree[1]), 18.7);
  if (!b.streetBeds) b.streetBeds = [];
  b.streetBeds.push({ trees, x, z, yaw, u, v, w, d, unedged });
  // Orchard trees grow in the underlying soil painted by harborGround.
  // Only planted street beds need a raised grass surface and stone rim.
  if (unedged) return;
  b.add('grass', plot, u, .04, v, 0, 0, 0, 2 * w, .08, 2 * d);
  // 矮石緣留在樹穴內。高度低於腳踝門檻，原有行人可繼續通行。
  rim.forEach(([a, t], i) => {
    const [c, s] = rim[(i + 1) % rim.length];
    const dx = (c - a) * w;
    const dz = (s - t) * d;
    const length = Math.hypot(dx, dz);
    const height = .216 + .022 * Math.sin(x * 2.31 + z + i);
    b.box('ashlar', u + (a + c) * .5 * w + .187 * dz / length, height / 2,
      v + (s + t) * .5 * d - .187 * dx / length, length - .074, height, .37,
      -Math.atan2(dz, dx));
  });
}

// 草木與城內庭園共用實例池和遠近層級，獨立取樣以免改動後續街區。
export function plantStreetBeds(b, plant) {
  const random = seeded(28717);
  for (const { trees, x, z, yaw, u, v, w, d, unedged } of b.streetBeds || []) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const [tx, tz] of trees) {
      const bearing = random() * 6.28;
      const groups = 2 + Math.floor(random() * 4);
      for (let i = 0; i < groups; i += 1) {
        const angle = bearing + i * 2.4;
        const radius = 1.22 + random() * 2.66;
        const size = .75 + random() * .84;
        const kind = 8 + Math.floor(4 * random());
        for (let j = 0; j < 5; j += 1) {
          const dx = tx + radius * Math.cos(angle) + (random() - .5) * 1.6;
          const dz = tz + radius * Math.sin(angle) + (random() - .5) * 1.6;
          if (bedClearance(dx - u, dz - v, w, d) < .54
            || trees.some(([a, t]) => Math.hypot(dx - a, dz - t) < .84)) continue;
          const height = size * (.49 + .57 * random());
          const bloom = j === 4 && random() < .48;
          plant(bloom ? kind - 8 : kind, x + dx * c + dz * s, unedged ? 12 : 12.073, z - dx * s + dz * c,
            random() * 6.28, height * 1.18, height);
        }
      }
    }
  }
  delete b.streetBeds;
}
