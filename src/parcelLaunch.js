import { MathUtils } from 'three';
import { breakwater } from './breakwater.js';

const { sin, cos, sqrt, fround, PI } = Math;
const { smoothstep, euclideanModulo } = MathUtils;
const { headZ, radius, centerX, width, fromZ } = breakwater;
const tau = 2 * PI;

// Both the shader and the airborne solver use this same dispersion spectrum.
// The latter only runs inside the full-detail near-water envelope.
const waves = [
  [.89, -.456, .58, .115, .1],
  [.69, .724, .917, .063, .75],
  [-.452, .892, 1.609, .031, 1.82],
  [.962, -.273, 2.894, .022, 2.42],
  [.308, -.951, 4.5, .012, .59],
  [-.866, -.5, 7.91, .006, 1.41],
];

export const rolls = waves.map(([x, z, k, h, phase], i) => (
  `roll(seconds,p,vec2(${x},${z}),${k},${h}*${i < 3 ? 'broad' : 'nearWave'},${phase},offset,gradient);`
)).join('\n  ');

function incoming(x, z, t) {
  const local = z - headZ;
  return .116 * x + .359 * local + .69 * sin(.081 * x - .041 * local + .34 * t) + 1.927 * t;
}

function packet(x, z, t) {
  return .53 + .27 * sin(.19 * x - .082 * z + 1.482 * t)
    + .20 * sin(.097 * x + .079 * z - .71 * t);
}

// Invert horizontal displacement before evaluating the moving free surface.
// The shader does the same near both jetties. Clipping at the eye is only
// active if the camera dips into the crest.
export function waterHeight(x, z, t, eye) {
  let px = x;
  let pz = z;
  let height = 0;
  for (let j = 0; j < 2; j += 1) {
    let offX = 0;
    let offZ = 0;
    let gx = 0;
    let gz = 0;
    height = 0;
    for (let i = 0; i < waves.length; i += 1) {
      const [dx, dz, k, h, phase] = waves[i];
      const a = (px * dx + pz * dz) * k - t * sqrt(9.81 * k) + phase;
      const rise = cos(a) * h;
      const crest = sin(a);
      height += crest * h;
      offX += .67 * dx * rise;
      offZ += .67 * dz * rise;
      gx -= dx * k * rise * (1 + .24 * crest);
      gz -= dz * k * rise * (1 + .24 * crest);
    }
    const phase = incoming(px, pz, t);
    const lee = Math.max(smoothstep(pz, 6420, 6505), smoothstep(Math.abs(px), 140, 166));
    const amp = lee * (.087 + .192 * packet(px, pz, t));
    const ridge = cos(phase);
    const grad = amp * sin(phase) * (1 + .64 * ridge);
    height += amp * (ridge + .16 * (2 * ridge * ridge - 1));
    gx += .116 * grad;
    gz += .359 * grad;
    const a = Math.abs(px) - centerX;
    const b = pz - headZ;
    const along = b - MathUtils.clamp(b, fromZ - headZ, 0);
    const span = sqrt(a * a + b * b) - radius;
    const side = sqrt(a * a + along * along) - width / 2;
    const gap = Math.max(0, Math.min(span, side));
    const hit = phase - 1.58 * gap - .36;
    const pressure = .115 * Math.exp(-.83 * gap) * smoothstep(.28 * a + .095 * Math.max(0, b), -.68, .59)
      * smoothstep(pz, fromZ + 4, fromZ + 9);
    const splash = pressure * (.62 + .63 * cos(hit) + .18 * cos(2 * hit));
    height += splash;
    const normalZ = span < side ? b : along;
    const slope = (.83 * splash - 1.58 * pressure * (.63 * sin(hit) + .36 * sin(2 * hit)))
      / Math.max(.001, sqrt(a * a + normalZ * normalZ));
    gx += Math.sign(px) * a * slope;
    gz += normalZ * slope;
    const scale = eye.y >= .61 ? 1 : MathUtils.lerp(
      smoothstep(Math.hypot(px - eye.x, pz - eye.z), .47, 2.5), 1, smoothstep(eye.y, .225, .61),
    );
    if (j === 1) {
      height = scale * (height + gx * (px - x + offX * scale) + gz * (pz - z + offZ * scale));
    }
    px = x - offX * scale;
    pz = z - offZ * scale;
  }
  return height;
}

// Preserve the single-precision seeds of the two GPU spray passes.
function fraction(seed, factor) {
  const value = fround(seed * fround(factor));
  return value - Math.floor(value);
}

// Reserved tail of the shared instance array. Positive origin.y identifies
// a detached fragment, which has a birth state but no recurring wall launch.
export const fragmentSlots = 4096;

export function launches(attributes, eye, from, until) {
  const { origin, launch } = attributes;
  const drops = [];
  const x0 = eye.x;
  const z0 = eye.z;
  for (let id = 0; id < origin.count; id += 1) {
    if (origin.getY(id) > 0) break;
    const px = origin.getX(id);
    const pz = origin.getZ(id);
    if ((px - x0) ** 2 + (pz - z0) ** 2 > 49) continue;
    const kick = launch.getW(id);
    const seed = launch.getZ(id);
    const delay = .27 * (seed - .5) + .09 - .78 * fraction(kick, 71.23);
    const phase = incoming(px, pz, until);
    const newest = Math.floor((phase + delay) / tau);
    const angle = .081 * px - .041 * (pz - headZ);
    // A window may span the end of one wave and the start of the next.
    for (let n = newest; n >= newest - 1; n -= 1) {
      const target = tau * n - delay;
      let t = until - (phase - target) / 1.927;
      for (let i = 0; i < 3; i += 1) {
        t += (target - incoming(px, pz, t)) / (1.927 + .2346 * cos(angle + .34 * t));
      }
      if (t < from) break;
      const nx = launch.getX(id);
      const nz = launch.getY(id);
      const force = smoothstep(packet(px, pz, t) + .31 * (seed - .5), .14, .92);
      const post = Math.abs(euclideanModulo(pz - 6364 + 2.5, 5) - 2.5);
      const lip = Math.abs(nz) > .0001 ? .237 : .142 + .14 * (1 - smoothstep(post, .31, .56));
      const x = fround(px + nx * (lip - .045));
      const z = fround(pz + nz * (lip - .045));
      const grain = fraction(kick, 1161.78);
      const diameter = .0021 + (.007 + .012 * (1 - kick)) * grain * grain;
      const gust = sin(1.372 * t + .131 * (pz - headZ) + .18 * px);
      const forward = .26 + 1.53 * fraction(kick, 189.47) + .24 * seed;
      const across = (.5 - fraction(kick, 541.7)) * 1.92 + .21 * gust;
      const vy = (1.77 + 4.4 * force) * (.47 + .61 * kick);
      drops.push({
        id: id + (n & 1) * origin.count,
        // Necking of energetic rim ligaments. The sheet supplies the
        // transverse strain energy, in units of twice the work per mass.
        strain: force > .49 && diameter > .008 && seed > .57
          ? (.17 * force * vy) ** 2 : 0,
        x, z, y: waterHeight(x, z, t, eye) + .034 + .061 * force,
        vx: nx * forward + nz * across, vy, vz: nz * forward - nx * across,
        diameter, wx: .48 + .26 * gust, wz: -.17 + .18 * cos(1.4 * t),
        time: t, end: t + Math.min(1.72, .35 + 2 * vy / 9.81),
      });
    }
  }
  return drops;
}
