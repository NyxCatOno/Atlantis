import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { breakwater } from './breakwater.js';
import { boundary, advect, divergence, relax, project } from './harbourFlow.js';
import { extract, surface, surfaceBlocks } from './surgeSkin.js';
import waterDetail from './waterDetail.js';

const { smoothstep } = THREE.MathUtils;
const frequency = 40;
const span = 5.4;

// Follow the exposed side of either breakwater, including its circular head.
// Scroll by whole cells so that walking does not drag water with the eye.
export function patch(position, direction, quality) {
  const { x, y, z } = position;
  const { centerX, headZ, radius, width, fromZ } = breakwater;
  if (quality < 50 || y <= .31 || y >= 9 || z < fromZ + 8 || z > headZ + radius + 5) return null;
  const dx = Math.abs(x) - centerX;
  const dz = z - headZ;
  const distance = Math.hypot(dx, dz);
  const head = distance - radius < dx - width / 2 || dz >= 0;
  if (head && Math.atan2(dx, dz) < -.89) return null;
  const gap = head ? distance - radius : dx - width / 2;
  if (gap < -.55 || gap >= 5) return null;
  const nx = Math.sign(x) * (head ? dx / distance : 1);
  const nz = head ? dz / distance : 0;
  const along = (direction.z * nx - direction.x * nz) * 1.18;
  const widthCells = quality >= 75 ? 64 : 48;
  const spacing = span / widthCells;
  const snap = (meters) => Math.round((meters - span / 2) / spacing);
  return {
    widthCells, spacing,
    x: snap(x + (.75 - gap) * nx - along * nz),
    z: snap(z + (.75 - gap) * nz + along * nx),
    strength: smoothstep(y, .31, .63) * (1 - smoothstep(y, 5.2, 9))
      * (1 - smoothstep(gap, 3, 5)) * smoothstep(z, fromZ + 8, fromZ + 11),
  };
}

function target(count = 1) {
  return new THREE.WebGLRenderTarget(1, 1, {
    count, type: THREE.HalfFloatType, depthBuffer: false,
    magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false,
  });
}

export default function breakerVolume(scene, sea) {
  const bed = target();
  const flow = target();
  const provisional = target();
  const first = target();
  const second = target();
  const net = target(2);
  const volumes = [flow, provisional, first, second, net];
  const shared = {
    dim: { value: new THREE.Vector3() }, lower: { value: new THREE.Vector3() },
    spacing: { value: 0 }, columns: { value: 0 }, bed: { value: bed.texture },
  };
  const uniforms = {
    ...shared,
    seed: { value: false }, scrollOnly: { value: false }, observer: { value: new THREE.Vector3() }, time: { value: 0 },
    stepTime: { value: 1 / frequency }, shift: { value: new THREE.Vector3() },
    fluid: { value: flow.texture }, pressure: { value: first.texture },
  };
  const pass = (fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'void main() { gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader, depthTest: false, depthWrite: false,
  }));
  const walls = pass(boundary);
  const carry = pass(advect);
  const flux = pass(divergence);
  const poisson = pass(relax);
  const correct = pass(project);
  const crossings = pass(extract);
  const strength = { value: 0 };
  const mesh = surface({
    ...sea, ...shared, strength, fluid: { value: flow.texture },
    provisional: { value: provisional.texture },
    net: { value: net.texture }, normals: { value: net.textures[1] },
  });
  scene.add(mesh);
  const direction = new THREE.Vector3();
  let previous = null;
  let tick = -1;

  return (renderer, camera, visible, quality = waterDetail(camera) ?? 0) => {
    const region = visible && quality >= 50
      && patch(camera.position, camera.getWorldDirection(direction), quality);
    mesh.visible = false;
    if (!region || !renderer.extensions.has('EXT_color_buffer_float')) {
      if (quality < 50 && bed.width > 1) {
        bed.setSize(1, 1);
        volumes.forEach((buffer) => buffer.setSize(1, 1));
        mesh.geometry.dispose();
      }
      previous = null;
      return;
    }
    const { x, z, widthCells: size, spacing } = region;
    const next = Math.floor(sea.time.value * frequency);
    strength.value = region.strength;
    const dx = x - (previous?.x ?? x);
    const dz = z - (previous?.z ?? z);
    const stationary = previous?.widthCells === size && tick === next && !dx && !dz;
    const eye = uniforms.observer.value;
    // Near the waterline the ocean limits wave height around the lens.
    // Refresh this datum without integrating another step on a paused sea.
    const changed = !eye.equals(camera.position) && Math.min(eye.y, camera.position.y) < .61;
    if (stationary && !changed) {
      mesh.visible = true;
      return;
    }

    const cold = previous?.widthCells !== size || next < tick || next - tick > 8
      || Math.max(Math.abs(dx), Math.abs(dz)) > size / 2;
    const columns = size / 8;
    if (bed.width !== size) {
      bed.setSize(size, size);
      volumes.forEach((buffer) => buffer.setSize(size * columns, size * 4));
      shared.dim.value.set(size, size / 2, size);
      shared.columns.value = columns;
      shared.spacing.value = spacing;
    }
    if (previous?.widthCells !== size || dx || dz) {
      surfaceBlocks(mesh.geometry, region);
    }
    shared.lower.value.set(x * spacing, -.675, z * spacing);
    eye.copy(camera.position);
    uniforms.scrollOnly.value = !cold && next === tick;
    const saved = renderer.getRenderTarget();
    const pending = renderer.shadowMap.needsUpdate;
    const clear = renderer.autoClear;
    const draw = (quad, buffer) => {
      renderer.setRenderTarget(buffer);
      quad.render(renderer);
    };
    try {
      renderer.shadowMap.needsUpdate = false;
      renderer.autoClear = false;
      if (stationary) {
        draw(walls, bed);
        mesh.visible = true;
        return;
      }
      previous = null;
      // Cold entry also works for a frozen camera or a jump in sea time.
      const start = cold ? next - 5 : Math.min(tick + 1, next);
      for (let frame = start; frame <= next; frame += 1) {
        uniforms.time.value = frame / frequency;
        uniforms.seed.value = cold && frame === start;
        uniforms.shift.value.set(frame === start ? dx : 0, 0, frame === start ? dz : 0);
        draw(walls, bed);
        uniforms.fluid.value = flow.texture;
        draw(carry, provisional);
        uniforms.fluid.value = provisional.texture;
        if (uniforms.scrollOnly.value) {
          draw(correct, flow);
          continue;
        }
        draw(flux, first);
        const iterations = size === 48 ? 8 : 12;
        for (let j = 0; j < iterations / 2; j += 1) {
          uniforms.pressure.value = first.texture;
          draw(poisson, second);
          uniforms.pressure.value = second.texture;
          draw(poisson, first);
        }
        uniforms.pressure.value = first.texture;
        draw(correct, flow);
      }
      uniforms.fluid.value = flow.texture;
      draw(crossings, net);
      mesh.visible = true;
      previous = region;
      tick = next;
    } finally {
      renderer.setRenderTarget(saved);
      renderer.autoClear = clear;
      renderer.shadowMap.needsUpdate = pending;
    }
  };
}
