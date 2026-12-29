import { pose, likeness } from './portraits.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';

// Suspended, fluted hem behind a seated figure. Both ends tuck into the
// existing mantle. This is part of the casting and stays completely still.
function mantle(variant, p) {
  const left = variant % 2 ? -1 : 1;
  const height = [.26, .21, .38, .32, .24][variant % 5] - .04 * Math.sin(variant);
  const origin = pose(left * .06, p.seat === 2 ? 1.28 : 1.33, -.025, p);
  const hip = pose(left * .071, .964, -.015, p);
  const vertices = [];
  const triangles = [];
  const sections = 45;
  const ribs = 18;
  const lines = [[], []];
  for (let i = 0; i <= sections; i += 1) {
    const t = i / sections;
    const sweep = Math.sin(Math.PI * t);
    const width = Math.pow(sweep, .82);
    for (let j = 0; j <= ribs; j += 1) {
      const v = j / ribs - .5;
      const curve = v * 21 + t * 5 + Math.sin(t * 7.3 + variant) * .45;
      const wave = width * (.022 * Math.cos(curve) + .013 * Math.sin(curve * 1.96));
      const x = left * (sweep * (.552 + .098 * Math.sin(variant * 1.88) + v * .10) + wave)
        + origin[0] * (1 - t) + hip[0] * t;
      const y = origin[1] * (1 - t) + hip[1] * t + height * Math.sin(2 * Math.PI * t + sweep * .8 * Math.sin(variant))
        + width * ((.267 + .057 * Math.cos(9 * t)) * v + wave);
      const z = origin[2] * (1 - t) + hip[2] * t - .182 * sweep + .081 * Math.sin(t * 6.283) + v * .144 * sweep + wave;
      vertices.push(x, y, z);
      if (j === 0 || j === ribs) lines[j ? 1 : 0].push(new THREE.Vector3(x, y, z));
      if (i > 0 && j > 0) {
        const n = i * (ribs + 1) + j;
        triangles.push(n, n - 1, n - ribs - 2, n, n - ribs - 2, n - ribs - 1);
      }
    }
  }
  const silk = new THREE.BufferGeometry();
  silk.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  silk.setIndex(triangles);
  silk.computeVertexNormals();
  silk.userData.detailDistance = 85;
  silk.userData.statuary = true;
  const edges = lines.map((points) => {
    const border = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 45, .008, 5);
    border.userData.detailDistance = 39;
    return border;
  });
  return { silk, edges };
}

export default function garments(b) {
  const gold = b.mats.gold.clone();
  gold.onBeforeCompile = b.mats.gold.onBeforeCompile;
  gold.color.setHex(0xd39849);
  gold.roughness = .46;
  gold.side = THREE.DoubleSide;
  return (variant, id, angle) => {
    const { silk, edges } = mantle(variant, likeness(id));
    const border = mergeGeometries(edges);
    border.userData.detailDistance = 23;
    b.add(gold, silk, -.038, -.004, .035, angle);
    b.add('gold', border, -.038, -.004, .035, angle);
  };
}
