import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';

// One draw per length class. A raised collar overlaps the preceding hollow
// clay tile. Beyond street scale, only the silhouette of the ridge remains.
function covers(count) {
  const profile = [new THREE.Vector2(.71, -.5)];
  for (let i = 0; i < count; i += 1) {
    const y = (t) => (i + t) / count - .5;
    profile.push(
      new THREE.Vector2(1.02, y(.013)),
      new THREE.Vector2(1.04, y(.082)),
      new THREE.Vector2(.937, y(.128)),
      new THREE.Vector2(.875, y(.989)),
    );
  }
  profile.push(new THREE.Vector2(0, .5));
  const mesh = new THREE.LatheGeometry(profile, 9);
  const distant = new THREE.CylinderGeometry(.889, .967, 1, 6);
  distant.userData.detailDistance = 283;
  mesh.userData.distant = distant;
  mesh.userData.detailDistance = 283;
  return mesh;
}

const runs = [3, 7, 12, 18, 26].map(covers);
function cover(b, a, p, radius) {
  const dx = p[0] - a[0];
  const dy = p[1] - a[1];
  const dz = p[2] - a[2];
  const span = Math.hypot(dx, dy, dz);
  const index = [2.66, 5.11, 8.43, 12.54].filter((d) => span > d).length;
  b.add('roof', runs[index], (a[0] + p[0]) * .5, (a[1] + p[1]) * .5 + .024,
    (a[2] + p[2]) * .5, Math.atan2(dx, dz), Math.atan2(Math.hypot(dx, dz), dy), 0,
    radius, span + .14, radius);
}

// Short vents above the cooking hearths. The lower masonry continues into
// the slope. A timber screen holds the cap clear of the smoke openings.
function feature(parts) {
  const geometry = mergeGeometries(parts.map(([x, y, z, w, h, d, angle = 0]) =>
    new THREE.BoxGeometry(w, h, d).rotateZ(angle).translate(x, y, z)));
  geometry.userData.detailDistance = 359;
  return geometry;
}
const stack = feature([[0, .008, 0, 1.09, 1.24, .84], [0, .603, 0, 1.227, .16, .945]]);
const screen = feature([-1, 1].flatMap((side) => [
  [0, .984, side * .344, 1.147, .091, .132],
  [side * .476, .816, 0, .115, .103, .791],
  ...[-1, 1].map((end) => [side * .476, .847, end * .355, .103, .446, .095]),
]));
const rainCap = feature([-1, 1].map((side) =>
  [side * .335, 1.107, 0, .759, .139, 1.077, -side * .34]));

// Seed only from the local roof. Changes to pottery or plants must not
// change the skyline. The narrowest gables stay clear of the corner hips.
export function roofPlan(w, d, h) {
  const random = seeded(Math.floor(71433 * w + 13111 * d + h * 151049));
  const variant = random();
  const shape = variant < .27 && w < d * 1.19 ? 0 : variant < .58 ? 1 : variant < .84 ? 2 : 3;
  const ridge = [.038, .208, .365, .431][shape];
  const offset = [0, -.039, .054, -.024][shape];
  const vent = w > 11 && d > 8 && random() < .42;
  const side = random() < .5 ? 1 : -1;
  const slope = .33 + random() * .24;
  const x = (random() - .5) * w * (.5 * slope + ridge);
  const z = d * (offset + (.5 * side - offset) * slope);
  return { ridge, offset, vent, x, y: h * (1 - slope), z };
}

export function capRoof(b, plan, w, d, h) {
  const { ridge, offset, vent, x, y, z } = plan;
  const ends = [-1, 1].map((sign) => {
    const crown = [sign * w * ridge, h, offset * d];
    // A full gable has two timber verges. Only the level joint needs
    // overlapping ceramic caps, since the two slopes never turn a corner.
    if (ridge === .5) return crown;
    for (const side of [-1, 1]) {
      cover(b, [sign * w * .5, 0, side * d * .5], crown, .132);
    }
    return crown;
  });
  cover(b, ends[0], ends[1], .176);
  if (vent) {
    b.add('plaster', stack, x, y, z);
    b.add('wood', screen, x, y, z);
    b.add('roof', rainCap, x, y, z);
  }
}
