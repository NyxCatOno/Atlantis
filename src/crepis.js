import * as THREE from 'three';
import { seeded } from './builder.js';

// 將同一階的鼻端、立面和踏面做成連續剖面。以公尺控制磨損深度，
// 到遠處只保留同一尺寸的方石。不同磨耗共用四個網格。
function wornBlock(variant, far) {
  const rng = seeded(54302 + variant);
  const points = [];
  const triangles = [];
  const uv = [];
  const axis = [0, .005, .018, .089, .21, .34, .5, .63, .75, .87, .97, .994, 1];
  const hollows = Array.from({ length: 3 }, () => [rng(), .028 + rng()*.26, rng()*.047]);
  const breaks = Array.from({ length: 2 }, () => [rng(), rng()*.053]);
  function ring(u, index) {
    const t = Math.min(u, 1-u);
    const end = 1 - THREE.MathUtils.smoothstep(t, 0, .012);
    const wear = hollows.reduce((d, [x, w, h]) => d + h * Math.exp(-(((u-x)/w) ** 2)), 0);
    const chip = breaks.reduce((d, [x, h]) => d + h * Math.exp(-(((u-x)/.047) ** 2)), 0);
    const fault = end*(.033+.089*rng()) + chip;
    const drop = wear + .74*fault + rng()*.008;
    const pitch = .5-drop;
    const front = .5 - fault*.44 - wear*.12 - .01*rng();
    const jog = (u-.5)*(1-end*(.002+.011*rng()));
    // 依序沿後緣、踏面、圓磨的鼻端、立面回到底面。
    const row = [
      [-.5, -.5], [.456, -.5], [.493-end*.02, -.496],
      [.498-end*.024,-.477],[.5-end*.039,-.31],
      [.5-.21*drop, .174], [pitch+.016, front-.058-.35*fault],
      [pitch, front-.022-fault*.16], [pitch-.035-fault*.32, front-.004],
      [pitch-.118-fault*.57, front], [-.39, front], [-.48, front-.014], [-.5, front-.024], [-.5, front-.05],
    ];
    const n = row.length;
    for (const [j, [y,z]] of row.entries()) {
      points.push(jog, Math.min(.5,y), z);
      uv.push(u, j/n);
      const k = index*n+j;
      const next = index*n+((j+1)%n);
      if (index) triangles.push(k-n, next-n, k, k, next-n, next);
    }
    if (index === 0 || index === axis.length - 1) caps.push([jog, row]);
  }
  const caps = [];
  axis.forEach(ring);
  // 封住端面，獨立法線不拉斜可見踏面。
  for (const [jog, row] of caps) {
    const offset = points.length / 3;
    for (const [y, z] of row) {
      points.push(jog, Math.min(.5,y), z);
      uv.push(z+.5, y+.5);
    }
    for (let j = 1; j < row.length - 1; j += 1) {
      const k = offset+j;
      if (jog>0) triangles.push(offset,k,k+1);
      else triangles.push(offset,k+1,k);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(triangles);
  shape.computeVertexNormals();
  shape.userData.distant = far;
  shape.userData.nearDistance = 20;
  return shape;
}

export default function crepis(b, options) {
  const { count, run, rise, centerZ, halfWidth, halfLength, base } = options;
  const rng = seeded(17037);
  const far = new THREE.BoxGeometry();
  const variants = Array.from({ length: 4 }, (_, i) => wornBlock(i, far));
  function course(n, y, span, edge) {
    let start = -span;
    while (start < span) {
      const width = (span-start < 3.21) ? span-start : 1.51 + 1.09*rng();
      const t = start + .5*width;
      const level = y - .5*rise - .002*rng();
      const out = edge - .5*run - .002 + .006*rng();
      const geometry = variants[Math.floor(rng()*variants.length)];
      const x = n % 2 ? (n === 1 ? out : -out) : t;
      const z = n % 2 ? t : (n === 0 ? out : -out);
      b.add('crepis', geometry, x, level, centerZ+z, .5*n*Math.PI, 0, 0, width-.009, rise+.002, run+.01);
      start += width;
    }
  }
  for (let i = 0; i < count; i += 1) {
    const extension = (count-1-i)*run;
    const w = halfWidth + extension;
    const d = halfLength + extension;
    const y = base + rise*(i+1);
    b.box('marble', 0, y-.5*rise, centerZ, 2*(w-run)-.012, rise, 2*(d-run)-.012);
    course(0, y, w, d);
    course(1, y, d-run, w);
    course(2, y, w, d);
    course(3, y, d-run, w);
  }
}
