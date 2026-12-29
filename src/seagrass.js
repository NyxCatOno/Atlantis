import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { seeded } from './builder.js';

const field = new ImprovedNoise();
export const shootsPerTile = 34;

// Persistent runners grow along the submerged contours. The broader current
// field is shared across the 16 m streaming cells, so bare sand forms channels.
export function runners(i, j, bed) {
  const random = seeded(Math.imul(i + 3119, 72331) ^ Math.imul(j + 203, 790611));
  const meadow = [];
  for (const root of bed) {
    if (!root.grass) continue;
    const swell = field.noise(root.x * .087, root.z * .071, 6.71);
    const angle = 1.05 + 2.8 * swell + .68 * random();
    const amount = Math.round(3 + 7 * Math.min(1, Math.max(0, .43 + 2 * swell)));
    const hue = random();
    const length = .67 + .45 * random();
    for (let k = 0; k < amount; k += 1) {
      const across = (random() - .5) * (1.2 + .2 * k);
      const along = (k % 2 ? -1 : 1) * (.49 + .39 * k + .38 * random());
      const x = root.x + along * Math.cos(angle) - across * Math.sin(angle);
      const z = root.z + along * Math.sin(angle) + across * Math.cos(angle);
      const density = .76 + .44 * field.noise(x * .36, z * .42, 2.4);
      const w = (.75 + random() * .75) * density;
      const h = Math.min(1.32, length * (.57 + random() * .63) * density);
      const yaw = random() * Math.PI * 2;
      if (bed.some((p) => !p.grass && Math.hypot(x - p.x, z - p.z) < .76 * p.w + .26)) continue;
      meadow.push({
        x, z, w, h, d: w * .72, yaw, grass: true, hue,
        shade: .52 + .56 * random(),
      });
      if (meadow.length === shootsPerTile) return meadow;
    }
  }
  return meadow;
}
