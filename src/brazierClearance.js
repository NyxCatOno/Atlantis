import * as THREE from 'three';
import shoreLights from './shoreLights.js';

const gardenLamps = shoreLights().filter((lamp) => lamp.y === 12.81);

// 用相同的中心、寬度與高程保留綠籬實例。僅在火盤相交的短段修剪弧形缺口，
// 讓細部枝條及遠景的底層綠籬都不會穿過承盤。
export function gardenHedge(b, x, y, z, width, depth) {
  const near = gardenLamps.filter((lamp) => Math.abs(x - lamp.x) < width / 2 + .41
    && Math.abs(z - lamp.z) < depth / 2 + .41);
  if (!near.length) {
    b.box('hedge', x, y, z, width, .55, depth);
    return;
  }
  const hedge = new THREE.BoxGeometry(1, 1, 1, Math.ceil(width * 8), 1, 1);
  const { position } = hedge.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const px = position.getX(i) * width + x;
    const pz = position.getZ(i) * depth + z;
    for (const lamp of near) {
      const dx = Math.abs(px - lamp.x);
      const radius = .945 * lamp.holder;
      if (dx >= radius || (pz - z) * (lamp.z - z) <= 0) continue;
      const edge = Math.sqrt(radius * radius - dx * dx);
      const inset = Math.min(depth - .08, edge - (pz - lamp.z) * Math.sign(z - lamp.z));
      if (inset > 0) position.setZ(i, (pz - z + inset * Math.sign(z - lamp.z)) / depth);
    }
  }
  hedge.computeVertexNormals();
  b.add('hedge', hedge, x, y, z, 0, 0, 0, width, .55, depth);
}

// 與火焰共用真實燈位。在御苑完成植栽後只查一次近、中兩級的葉片，
// 只把伸進鼎身或焰心的整株往花床內移，維持原本尺寸與數量。
export default function clearBrazierLeaves(cells, catalog) {
  for (const { x, y, z, holder } of gardenLamps) {
    const radius = holder * .418;
    const heel = y;
    const top = y + 1.55 * holder;
    const inward = z > 226 ? 1 : -1;
    for (const { u, v, entries } of cells.values()) {
      if (Math.abs(u - x) > 10 || Math.abs(v - z) > 10) continue;
      for (const plant of entries) {
        if (Math.abs(plant.x - x) > 2 || Math.abs(plant.z - z) > 2) continue;
        const m = plant.transform.elements;
        if (m[13] > top || m[13] + m[5] * 1.4 < heel) continue;
        let crosses = false;
        let shift = 0;
        for (const mesh of catalog[plant.variety].slice(0, 2)) {
          const p = mesh.geometry.attributes.position;
          for (let i = 0; i < p.count; i += 1) {
            const h = p.getY(i) * m[5] + m[13];
            if (h < heel - .025 || h > top) continue;
            const dx = m[0] * p.getX(i) + m[8] * p.getZ(i) + m[12] - x;
            if (Math.abs(dx) > radius) continue;
            const dz = (m[2] * p.getX(i) + m[10] * p.getZ(i) + m[14] - z) * inward;
            const edge = Math.sqrt(radius * radius - dx * dx);
            if (Math.abs(dz) <= edge) crosses = true;
            shift = Math.max(shift, edge - dz);
          }
        }
        if (crosses) {
          plant.z += inward * (shift + .03);
          plant.transform.setPosition(plant.x, m[13], plant.z);
        }
      }
    }
  }
}
