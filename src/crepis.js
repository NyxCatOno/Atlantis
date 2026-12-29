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
  // 只在破口邊緣加密截面，避免寬闊踏面跟著崩角一起下陷。
  const scars = [[.31], [.125, .62], [.75], [.414, .905]];
  const breaks = scars[variant].map((center) => {
    const radius = .016 + rng() * .024;
    const depth = .077 + rng() * .107;
    const stations = [center - radius, center - radius * .32, center + radius * .13,
      center + radius * .64, center + radius];
    for (const s of stations) {
      if (axis.every((u) => Math.abs(u - s) > .003)) axis.push(s);
    }
    return { center, radius, depth };
  });
  axis.sort((a, b) => a - b);
  function ring(u, index) {
    const t = Math.min(u, 1-u);
    const end = 1 - THREE.MathUtils.smoothstep(t, 0, .012);
    const wear = hollows.reduce((d, [x, w, h]) => d + h * Math.exp(-(((u-x)/w) ** 2)), 0);
    const chip = breaks.reduce((d, { center, radius, depth }) => {
      const side = (u - center) / radius;
      return d + depth * Math.max(0, Math.min(1, 1.51 * (1 + side), 1.19 * (1 - side)));
    }, 0);
    const fault = end*(.033+.089*rng()) + chip;
    const drop = wear + .74*fault + rng()*.008;
    const pitch = .5-drop;
    // 破口止於鼻端。踢面恢復原石位置，不讓局部缺口拉成整道凹槽。
    const front = .5 - wear*.12 - .005*rng();
    const nose = front - fault*.24;
    const jog = (u-.5)*(1-end*(.001+.005*rng()));
    // 依序沿後緣、踏面、圓磨的鼻端、立面回到底面。
    const row = [
      [-.548, -.5], [.456, -.5], [.493-end*.02, -.496],
      [.498-end*.024,-.477],[.5-end*.039,-.31],
      [.5-.21*drop, .174], [pitch+.016, nose-.058-.35*fault],
      [pitch, nose-.022-fault*.16], [pitch-.035-fault*.32, nose-.004],
      // 立面下沿伸進下一階約 8 mm，壓住石料的高差與後緣倒角。
      [pitch-.118-fault*.57, front], [-.39, front], [-.48, front-.006],
      [-.548, front-.009],
    ];
    const n = row.length;
    for (const [j, [y,z]] of row.entries()) {
      points.push(jog, Math.min(.5,y), z);
      // 沿用切石材質的 vBreak，把崩裂斷面位置帶給法線與積塵，無須新屬性。
      const fracture = j >= 6 && j <= 8 ? Math.min(1, fault * 5.7) : 0;
      uv.push(-3 - fracture, j/n);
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
