import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const staves = 16;
const pitch = 2 * Math.PI / staves;
const height = .426;
const pivot = .354;
const lift = .278;
const lean = .52;
const radius = (y) => .181 + .044 * y / height;
const turn = (profile, count = staves, start = -pitch / 2, arc = 2 * Math.PI) => (
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), count, start, arc)
);

// A continuous dark backing closes the joints and leaves an open interior.
// Its lathe profile also gives the walking index one round obstacle.
function lining() {
  return turn([
    [0, .009], [.163, .009], [.168, 0], [.174, 0],
    [.218, height - .004], [.215, height], [.204, height],
    [.201, height - .004], [.162, .036], [.157, .029], [0, .029],
  ]);
}

function timber() {
  const boards = Array.from({ length: staves }, (_, i) => {
    const h = height + .0024 * Math.sin(13.91 * i);
    const r = radius(h) + .0008 * Math.cos(4.17 * i);
    const profile = [
      [.171, .001], [.178, .001], [.181, .004], [r, h - .003],
      [r - .002, h], [r - .01, h], [r - .011, h - .005], [.171, .001],
    ];
    const shape = new THREE.Shape(profile.map(([x, y]) => new THREE.Vector2(x, y)));
    const board = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    // Fold the two ends of the extrusion onto radial planes, keeping the
    // recessed side faces between neighbouring boards a few millimetres apart.
    const p = board.attributes.position;
    for (let j = 0; j < p.count; j += 1) {
      const a = i * pitch + (.5 - p.getZ(j)) * (pitch - .012);
      const width = p.getX(j);
      p.setXYZ(j, Math.sin(a) * width, p.getY(j), Math.cos(a) * width);
    }
    board.computeVertexNormals();
    return board;
  });
  const grip = turn([
    [.007, -.079], [.015, -.079], [.019, -.075], [.019, -.068], [.016, -.064],
    [.018, -.051], [.02, 0], [.018, .051], [.016, .064], [.019, .068],
    [.019, .075], [.015, .079], [.007, .079],
  ], 12).rotateZ(-Math.PI / 2).translate(0, lift, 0).rotateX(lean).translate(0, pivot, 0);
  return mergeGeometries([...boards, grip.toNonIndexed()]);
}

function fittings() {
  const pieces = [.066, pivot].map((y) => {
    const low = y - .019;
    const high = y + .019;
    return turn([
      [radius(low) - .003, low], [radius(low) + .005, low],
      [radius(low) + .007, low + .002], [radius(high) + .007, high - .002],
      [radius(high) + .005, high], [radius(high) - .003, high],
    ]);
  });
  const path = new THREE.CatmullRomCurve3([
    [-.237, .014], [-.235, .132], [-.171, .238], [-.079, lift],
    [0, lift], [.079, lift], [.171, .238], [.235, .132], [.237, .014],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  pieces.push(new THREE.TubeGeometry(path, 32, .008, 7)
    .rotateX(lean).translate(0, pivot, 0));
  for (const side of [-1, 1]) {
    pieces.push(new THREE.TorusGeometry(.016, .006, 6, 12)
      .rotateY(Math.PI / 2).translate(side * .237, pivot, 0));
    pieces.push(turn([
      [.011, .207], [.011, .242], [.017, .243], [.017, .247], [.011, .252], [0, .254],
    ], 10).rotateZ(-side * Math.PI / 2).translate(0, pivot, 0));
  }
  return mergeGeometries(pieces);
}

export default function drawingPail(b) {
  const parts = [
    [b.mats.dockwood, lining(), 83],
    [b.mats.wood, timber(), 63],
    [b.mats.bronze, fittings(), 63],
  ];
  for (const [, geometry, distance] of parts) geometry.userData.detailDistance = distance;
  parts[0][1].userData.footRadius = radius(0);
  return (x, y, z, yaw = 0) => {
    for (const [material, geometry] of parts) b.add(material, geometry, x, y, z, yaw);
  };
}
