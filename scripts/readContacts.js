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

  function capture(seconds, quality, x = 154.97) {
    camera.position.set(x, .79, 6386.76);
    camera.userData.quality = { percent: quality };
    uniforms.time.value = seconds;
    updateSpray(banks, camera, true);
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
    frames.push({ width, slopes, bubbles });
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
    return { frames, invalid, repeat, gl: gl.getError() };
  } finally {
    renderer.dispose();
  }
}
