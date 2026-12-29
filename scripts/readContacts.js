// Loaded by checkDrops through Vite so this test uses the same renderer,
// materials and half-float attachments as the city.
import * as THREE from 'three';
import impactField from '../src/impactField.js';
import { spray, updateSpray } from '../src/surf.js';

export default function readContacts() {
  const renderer = new THREE.WebGLRenderer();
  const camera = new THREE.PerspectiveCamera();
  const uniforms = { time: { value: 0 } };
  const banks = spray(uniforms);
  const contacts = impactField(banks, uniforms);
  const gl = renderer.getContext();
  const frames = [];
  let invalid = 0;

  function capture(seconds, quality, x = 154.97, z = 6386.76, mask = false) {
    camera.position.set(x, .79, z);
    camera.userData.quality = { percent: quality };
    uniforms.time.value = seconds;
    updateSpray(banks, camera, true);
    // Remove exactly the two daughters of the sampled collision, retaining
    // both parent remnants and every other source of the impact field.
    if (mask) {
      const table = banks.userData.encounters.uniforms.collisionTable.value;
      const { data } = table.image;
      let children = 0;
      for (let i = 0; i < data.length; i += 16) {
        if (data[i + 11] === 6 && Math.abs(data[i + 3] - 30.61426) < .00002) {
          data[i + 11] = -1;
          children += 1;
        }
      }
      if (children !== 2) throw new Error('Missing sampled collision');
      table.clearUpdateRanges();
      table.needsUpdate = true;
    }
    contacts(renderer, camera);
    if (!uniforms.fieldActive.value) throw new Error('Contact field inactive');
    const target = uniforms.dropField.value.renderTarget;
    const { width, height } = target;
    const pixels = new Uint16Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    const half = THREE.DataUtils.fromHalfFloat;
    let slopes = 0;
    let bubbles = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const dx = half(pixels[i]);
      const dz = half(pixels[i + 1]);
      const rim = half(pixels[i + 2]);
      const air = half(pixels[i + 3]);
      if (!Number.isFinite(dx + dz + rim + air) || rim < 0 || air < 0) invalid += 1;
      if (dx * dx + dz * dz > 1e-8) slopes += 1;
      if (rim + air > .0001) bubbles += 1;
    }
    if (seconds < 30) frames.push({ width, slopes, bubbles });
    return pixels;
  }
  try {
    const first = capture(1.45, 50);
    // Force a clear, switch banks and resolutions, then seek back.
    capture(2.7, 50);
    capture(1.45, 75, -154.97);
    capture(1.45, 100);
    const last = capture(1.45, 50);
    const repeat = first.every((value, i) => value === last[i]);
    const full = capture(30.995, 50, 154.78, 6384.64);
    capture(30.96, 50, 154.78, 6384.64);
    const without = capture(30.995, 50, 154.78, 6384.64, true);
    // Check independent, spatially disjoint footprint predictions from
    // integrating the two post-breakup states against waterHeight.
    const { x, y: z, z: scale, w: size } = uniforms.field.value;
    const footprints = [[154.79, 6384.07], [154.18, 6384.85]].map(([px, pz]) => {
      const u = Math.floor(((px - x) * scale + .5) * size);
      const v = Math.floor(((pz - z) * scale + .5) * size);
      let pixels = 0;
      for (let j = v - 7; j <= v + 7; j += 1) {
        for (let i = u - 7; i <= u + 7; i += 1) {
          const k = (j * size + i) * 4;
          if (full[k] !== without[k] || full[k + 1] !== without[k + 1]) pixels += 1;
        }
      }
      return pixels;
    });
    return { frames, invalid, repeat, footprints, gl: gl.getError() };
  } finally {
    renderer.dispose();
  }
}
