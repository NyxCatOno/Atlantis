import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { altar, regalia } from './poseidonGold.js';
import treasury from './treasury.js';

const tau = Math.PI * 2;
const vector = (v) => new THREE.Vector3(...v);

// 主像以 SMK KAS2100 掃描重新擺姿、簡化，並把凹處的半球遮蔽烘入頂點色。
export async function sculpture() {
  const model = await new GLTFLoader().loadAsync('./sculpture/driver.glb');
  return model.scene.getObjectByProperty('isMesh', true).geometry;
}

// 腰布是連續曲面，從束帶到下緣逐步放寬，外層另繞一道斜披褶。
function pleats(b, cast, jade) {
  const columns = 288;
  const rows = 62;
  const rings = [];
  const verts = [];
  const indices = [];
  for (let j = 0; j <= rows; j += 1) {
    const t = j / rows;
    const loop = [];
    for (let i = 0; i < columns; i += 1) {
      const u = i * tau / columns;
      const flow = u + .185 * t + .13 * Math.sin(3 * u + 2 * t) * t
        + .112 * Math.cos(u + 2.7 * t) * Math.sin(Math.PI * t);
      const a = 15 * flow + 1.31 * Math.sin(5 * flow - t) + .29 * Math.sin(2 * u + t);
      const valley = .074 * Math.sin(a) + .028 * Math.sin(2 * a - .96)
        + .036 * Math.cos(8 * flow - 1.4) + .017 * Math.cos(32 * flow);
      // 受力集中於束帶，向下展寬的長摺在邊緣收成較銳利的槽。
      const fold = valley * (.157 + 1.31 * Math.sqrt(t)) * (1.03 + .26 * Math.cos(3 * u))
        + .073 * Math.sin(3.6 * Math.PI * t + 2.29 * Math.sin(u + 1.2)) * Math.sin(Math.PI * t);
      const rx = 1.233 + .86 * t + .21 * Math.sin(Math.PI * t) + fold;
      const rz = 1.094 + .36 * t + fold;
      const y = 7.29 - t * (3.64 + .31 * Math.sin(u - .9) + .16 * Math.cos(4 * u + t));
      const p = [rx * Math.sin(u) + .124 * t, y, rz * Math.cos(u) + t * .054];
      loop.push(vector(p));
      verts.push(...p);
      if (j > 0) {
        const a = (j - 1) * columns + i;
        const c = (j - 1) * columns + (i + 1) % columns;
        indices.push(a, a + columns, c, c, a + columns, c + columns);
      }
    }
    rings.push(loop);
  }
  // 外層斜披下襬由兩側腰窩垂向大腿，沿著內層的長褶轉折。
  const layers = 27;
  let edge;
  for (let j = 0; j <= layers; j += 1) {
    const t = j / layers;
    const contour = [];
    const row = verts.length / 3;
    for (let i = 0; i < columns; i += 1) {
      const u = i * tau / columns;
      const span = .46 - .177 * Math.sin(u + .374) + .086 * Math.cos(2 * u + 1.41);
      const k = 5 + rows * t * span;
      const j0 = Math.floor(k);
      const pt = rings[j0][i].clone().lerp(rings[j0 + 1][i], k - j0);
      const relief = (Math.sin(14 * t + 1.64 * Math.cos(u) + .28 * Math.sin(6 * u))
        + .36 * Math.sin(27 * t + 1.34 * Math.cos(u))) * .066;
      const lift = .012 + .133 * t + (.079 + relief) * Math.sin(Math.PI * t);
      pt.x += lift * Math.sin(u);
      pt.z += lift * Math.cos(u);
      contour.push(pt);
      verts.push(...pt.toArray());
      if (j > 0) {
        const a = row - columns + i;
        const c = row - columns + (i + 1) % columns;
        indices.push(a, a + columns, c, c, a + columns, c + columns);
      }
    }
    if (j === layers - 2 || j === layers) {
      const trim = new THREE.CatmullRomCurve3(contour, true);
      b.add(j === layers ? 'gold' : 'bronze',
        new THREE.TubeGeometry(trim, columns, j === layers ? .028 : .018, 7, true));
    }
    if (j === layers) edge = contour;
  }
  const row = verts.length / 3;
  edge.forEach((pt, i) => {
    const u = i * tau / columns;
    verts.push(pt.x - .19 * Math.sin(u), pt.y + .012, pt.z - .19 * Math.cos(u));
    const a = row - columns + i;
    const c = row - columns + (i + 1) % columns;
    indices.push(a, a + columns, c, c, a + columns, c + columns);
  });
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  cloth.setIndex(indices);
  cloth.computeVertexNormals();
  cloth.userData.detailDistance = 158;
  cloth.userData.statuary = true;
  b.add(cast, cloth);
  [0, 3, 6, 59, 62].forEach((j) => {
    const hem = new THREE.CatmullRomCurve3(rings[j], true);
    b.add(j === 3 ? jade : 'gold', new THREE.TubeGeometry(hem, columns, j === 3 ? .114 : .038, 7, true));
  });
  for (let i = 0; i < columns; i += 12) {
    const pt = rings[3][i];
    b.sphere('gold', pt.x * 1.082, pt.y, pt.z * 1.1, .046, .058, .046);
  }
}

export function poseidon(b, statue) {
  statue.userData.detailDistance = 157;
  statue.userData.statuary = true;
  const body = treasury(b.mats.gold, 'colossus');
  body.name = 'chryselephantine';
  body.vertexColors = true;
  // Burnished gold leaf over the cast, with a less polished copper-rich skirt.
  // The scan's baked vertex occlusion still roughens the recessed areas.
  body.color.setHex(0xf4bc6a);
  body.roughness = .264;
  body.metalness = .937;
  const chased = body.clone();
  chased.vertexColors = false;
  chased.side = THREE.DoubleSide;
  chased.onBeforeCompile = body.onBeforeCompile;
  chased.color.setHex(0xbb7d40);
  chased.roughness = .432;
  chased.metalness = .84;
  const enamel = b.mats.teal;
  altar(b);
  b.group(0, 55.59, -37, 0, () => {
    b.add(body, statue);
    b.detailBox('gold', 0, -.069, -.14, 4.51, .142, 2.98);
    pleats(b, chased, enamel);
    regalia(b);
    for (const s of [-1, 1]) {
      const strap = new THREE.CatmullRomCurve3([
        [.24 * s, 1.448, 1.77], [.74 + s * .19, 1.89, 2.01], [2.31 + s * .1, 3.44, 2.39],
        [3.72, 5.96, 3.32 + .14 * s], [4.015, 7.42, 3.55 + .11 * s],
      ].map(vector));
      b.add('gold', new THREE.TubeGeometry(strap, 56, .031, 8, false));
    }
  });
}
