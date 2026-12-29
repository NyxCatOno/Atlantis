// Loaded by Vite. Read the actual render targets without rendering the city.
import * as THREE from 'three';
import breakerVolume from '../src/breakerVolume.js';

function read(renderer, texture) {
  const { renderTarget: target, type } = texture;
  const { width, height } = target;
  const ArrayType = type === THREE.HalfFloatType ? Uint16Array : Float32Array;
  const data = new ArrayType(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, data);
  return data;
}

function floats(array) {
  return array instanceof Uint16Array ? Float32Array.from(array, THREE.DataUtils.fromHalfFloat) : array;
}

function measure(renderer, uniforms, snapshot) {
  const { dim, columns, spacing, lower } = uniforms;
  const [nx, ny, nz] = dim.value.toArray();
  const width = nx * columns.value;
  const dx = spacing.value;
  const pre = floats(read(renderer, uniforms.provisional.value));
  const post = floats(snapshot);
  const net = floats(read(renderer, uniforms.net.value));
  const index = (x, y, z) => 4 * (x + nx * (y % columns.value)
    + (z + nz * Math.floor(y / columns.value)) * width);
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const edges = [0, 0, 0];
  let wet = 0;
  let raised = 0;
  let blocked = 0;
  let leakage = 0;
  let before = 0;
  let after = 0;
  let invalid = 0;
  let maskErrors = 0;
  // Exclude the perimeter and bottom. Each voxel stores the velocity on
  // its positive faces; its negative faces belong to three neighbours.
  for (let y = 1; y < ny - 1; y += 1) {
    const elevated = lower.value.y + (y + .5) * dx > dx * .5;
    for (let z = 1; z < nz - 1; z += 1) {
      for (let x = 1; x < nx - 1; x += 1) {
        const i = index(x, y, z);
        const fill = post[i + 3];
        const flags = net[i + 3];
        if (fill !== pre[i + 3] || fill > 1 || (fill < 0 && fill !== -1)
          || !Number.isInteger(flags) || flags < 0 || flags > 15) invalid += 1;
        // Independently reconstruct the three crossing bits and inside flag.
        const inside = fill > .41;
        let expected = inside ? 8 : 0;
        let source = 0;
        let projected = 0;
        for (let d = 0; d < 3; d += 1) {
          const pos = d === 1 ? index(x, y + 1, z) : i + (d === 0 ? 4 : 4 * width);
          const neg = d === 1 ? index(x, y - 1, z) : i - (d === 0 ? 4 : 4 * width);
          if (!Number.isFinite(pre[i + d] + post[i + d] + net[i + d])) invalid += 1;
          if (elevated && (flags & (1 << d))) edges[d] += 1;
          if ((post[pos + 3] > .41) !== inside) expected |= 1 << d;
          const open = post[pos + 3] >= 0;
          if ((fill >= 0) !== open) {
            blocked += 1;
            leakage = Math.max(leakage, Math.abs(post[i + d]));
          }
          if (fill < .28) continue;
          low[d] = Math.min(low[d], post[i + d]);
          high[d] = Math.max(high[d], post[i + d]);
          source += (open ? pre[i + d] : 0) - pre[neg + d];
          projected += post[i + d] - post[neg + d];
        }
        if (flags !== expected) maskErrors += 1;
        if (fill < .28) continue;
        wet += 1;
        if (elevated) raised += 1;
        before += source ** 2;
        after += projected ** 2;
      }
    }
  }
  return {
    grid: [nx, ny, nz], wet, raised, edges, blocked, leakage, invalid, maskErrors,
    range: high.map((value, d) => value - low[d]),
    // RMS divergence in inverse seconds, with matching sets of liquid cells.
    before: Math.sqrt(before / wet) / dx, after: Math.sqrt(after / wet) / dx,
  };
}

export default function readFlow() {
  const renderer = new THREE.WebGLRenderer();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const time = { value: 0 };
  const update = breakerVolume(scene, { time });
  function step(x, z, t, quality = 50, height = 1.25) {
    time.value = t;
    camera.position.set(x, height, z);
    camera.userData.quality = { percent: quality };
    update(renderer, camera, true);
    return scene.getObjectByName('Breaking water');
  }
  function sample(x, z, t, quality) {
    const mesh = step(x, z, t, quality);
    if (!mesh?.visible) throw new Error(`Inactive wave volume at ${x}, ${z}`);
    const { uniforms } = mesh.material;
    const state = read(renderer, uniforms.fluid.value);
    return { state, metrics: measure(renderer, uniforms, state) };
  }
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  try {
    const east = [154.72, 6386.76, 4.125];
    const first = sample(...east);
    const pause = same(first.state, sample(...east).state);
    // Move by two cells with the sea clock stopped. Only the two
    // uncovered rows may change when we return to the initial view.
    const dz = .225;
    step(east[0], east[1] + dz, east[2]);
    const restored = sample(...east).state;
    const scroll = first.state.every((v, i) => Math.floor(i / (4 * 288)) % 48 < 2 || v === restored[i]);
    const { uniforms } = step(...east).material;
    const bed = read(renderer, uniforms.bed.value);
    step(...east, 50, .34);
    const refit = !same(bed, read(renderer, uniforms.bed.value))
      && same(restored, read(renderer, uniforms.fluid.value));
    step(...east);
    const next = sample(east[0], east[1], east[2] + 1 / 30);
    const west = sample(-154.72, 6386.76, 9.25, 75);
    const head = sample(148, 6467, 2.25, 100);
    const far = !step(0, 0, 3).visible;
    const low = step(...east, 25);
    const { width, height } = low.material.uniforms.fluid.value.renderTarget;
    const disabled = !low.visible && width === 1 && height === 1;
    const repeat = same(first.state, sample(...east).state);
    return {
      frames: [first.metrics, next.metrics, west.metrics, head.metrics],
      pause, repeat, scroll, refit, advanced: !same(first.state, next.state), far, disabled,
      gl: renderer.getContext().getError(),
    };
  } finally {
    renderer.dispose();
  }
}
