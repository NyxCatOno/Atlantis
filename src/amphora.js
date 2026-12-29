import * as THREE from 'three';

// 甲板貨架內的雙耳甕。各自拉坯，三個位置留相同的肩寬讓纜繩受力。
const contour = [
  [.014, 0], [.058, .01], [.083, .053], [.107, .096], [.129, .151],
  [.166, .213], [.204, .297], [.225, .378], [.231, .438], [.23, .483],
  [.217, .524], [.193, .55], [.134, .582], [.094, .595], [.079, .615],
  [.073, .646], [.067, .699], [.072, .72], [.087, .724], [.096, .735],
  [.097, .751], [.093, .763], [.081, .769], [.065, .767], [.058, .753],
  [.058, .732], [.054, .69],
];

export default function amphora(x, z, variation) {
  const profile = contour.map(([radius, h]) => {
    const belly = Math.sin(Math.PI * Math.min(h / .619, 1));
    return new THREE.Vector2(radius + .019 * variation * belly, h + .026 * variation * belly);
  });
  const shape = new THREE.LatheGeometry(profile, 44);
  const { position } = shape.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const u = position.getX(i);
    const v = position.getZ(i);
    const a = Math.atan2(u, v);
    const h = position.getY(i);
    const eccentric = 1 + .009 * Math.sin(3 * a + h * 8 + variation)
      + .007 * Math.sin(2 * a + h * 6 - x);
    position.setXYZ(i, x + u * eccentric, .73 + h + .0018 * Math.cos(4 * a + h * 22), z + v * eccentric);
  }
  return shape;
}
