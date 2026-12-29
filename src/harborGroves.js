import { landings } from './breakwater.js';
import * as THREE from 'three';
import { seeded } from './builder.js';

const tau = Math.PI * 2;

function basin() {
  const profile = [
    [1, 0], [1, 0.16], [0.92, 0.186], [0.92, 0.377], [0.97, 0.39],
    [0.97, 0.48], [0.84, 0.48], [0.78, 0.12],
  ];
  const form = (steps) => new THREE.LatheGeometry(profile.map(([r, y]) => (
    new THREE.Vector2(r, y)
  )), steps);
  const pot = form(20);
  pot.userData.distant = form(7);
  return pot;
}

// 沿水岸與看台之間的空地成組栽植，兩棵之間保留通路。
// 圓形植穴位於內側，既有棧橋、塔樓、儀式大道與跑道的範圍不種樹。
export default function harborGroves(b, plane, shrubs) {
  const rng = seeded(418355);
  const pot = basin();
  const soil = new THREE.CircleGeometry(0.89, 16);
  soil.rotateX(-Math.PI / 2);
  const plant = (r, angle, height, slender) => {
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    const width = Math.min(height * 0.105, 1.47);
    b.add('ashlar', pot, x, 12, z, angle, 0, 0, width, 1, width);
    b.add('grass', soil, x, 12.404, z, angle, 0, 0, width, 1, width);
    if (slender) b.tree(x, 12.404, z, height);
    else b.group(x, 12.404, z, angle, () => plane(0, 0, height));
    for (let j = 0; j < 5; j += 1) {
      const a = j * tau / 5 + angle;
      const scale = 0.62 + rng() * 0.55;
      b.add(shrubs.mat, shrubs.geometry, x + Math.sin(a) * width * 0.66,
        12.392, z + Math.cos(a) * width * 0.66, a, 0, 0, scale, scale * 0.76, scale);
    }
  };
  [350, 550, 750, 1050, 1350].forEach((shore, row) => {
    const sign = row % 2 ? -1 : 1;
    const r = shore + sign * 4.8;
    const count = Math.round((shore + sign * 3.9) * tau / (shore < 600 ? 109 : 143));
    const gap = tau / count;
    for (let k = 0; k < count; k += 1) {
      const block = (k + 0.5) * gap;
      const moisture = Math.sin(block * 7 + 3.47 * row) + 0.48 * Math.cos(block * 17);
      if (moisture < -0.72 || rng() < 0.11) continue;
      const group = Math.floor(3.8 + rng() * 3.3 + moisture);
      const stride = (gap * (0.32 + 0.17 * rng())) / group;
      const center = block + gap * 0.094 * (rng() - 0.5);
      const cypress = rng() > 0.74;
      const mature = 11 + rng() * 6.7;
      for (let j = 0; j < group; j += 1) {
        const angle = center + stride * (j + 0.5 - group / 2 + (rng() - 0.5) * 0.27);
        if (Math.cos(angle) > 0 && Math.abs(r * Math.sin(angle)) < 108) continue;
        if (shore === 1050 && [0.113, 0.17, 0.639, 1.409, 2.069, 2.789].some((a) => (
          Math.abs(a - Math.acos(Math.cos(angle))) < 0.047
        ))) continue;
        const tall = cypress || rng() < 0.28;
        const scale = 0.65 + 0.49 * rng();
        const height = mature * scale * (tall ? 1.32 : 1);
        plant(r + rng() * 0.71 - 0.35, angle, height, tall);
      }
    }
  });
  [846.82, 953.18].forEach((r, i) => {
    // 九十三區看台及一百八十四座界樁，按弧長避開兩者。
    for (let j = 0; j < 93; j += 1) {
      const a = (j + 0.5) * tau / 93;
      const x = Math.abs(r * Math.sin(a));
      if (Math.cos(a) > 0 && x < 221) continue;
      if (Math.abs(Math.sin(a * 4)) < 0.36 || rng() < 0.246) continue;
      const drift = Math.abs(a * 184 / tau - Math.round(a * 184 / tau));
      if (drift < 0.105) continue;
      plant(r, a, 12 + rng() * 9, (i + j) % 4 !== 0);
    }
  });  // 留出兩岸牽道。花盆與樹蔭集中在上下貨處，各埠樹距、朝向和高度不同。
  for (const { side, z, length } of landings) {
    if (z < 1760) continue;
    const x = side * 29.95;
    const center = z - side * (length * .28 + rng() * 5);
    for (let i = 0; i < 3; i += 1) {
      const p = center + i * (8 + rng() * 2);
      plant(Math.hypot(x, p), Math.atan2(x, p), 8.4 + rng() * 4.4, rng() < .48);
    }
  }
}
