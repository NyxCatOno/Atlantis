import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Equal solid angles per cell. At the horizon the first row still sees the
// narrow band of afterglow. Only longitude wraps across the texture edge.
export const skyCoordinates = `
vec2 skyUV(vec3 d) {
  float azimuth = dot(d.xz,d.xz) < 1.e-10 ? .0 : atan(d.z,d.x);
  return vec2(azimuth*.159154943+.5,clamp(d.y,.0,1.));
}
`;

export default function skyField(uniforms, fragmentShader) {
  const sky = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    type: THREE.HalfFloatType,
    wrapS: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
  });
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms,
    defines: { HEMISPHERE: 1 },
    vertexShader: `
      varying vec3 bearing;
      void main() {
        bearing = position;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  }));
  const direction = new THREE.Vector3();
  let previous = -Infinity;
  function draw(renderer, quality) {
    const width = quality < 50 ? 128 : 384;
    // Frozen daylight still allows slight cloud drift. A paused photograph
    // can reuse the same illumination for every subpixel sample.
    const time = uniforms.seconds.value;
    if (sky.width === width && Math.abs(time - previous) < .18
        && direction.distanceToSquared(uniforms.sunRay.value) < 1e-7) return;
    const pending = renderer.shadowMap.needsUpdate;
    const target = renderer.getRenderTarget();
    try {
      sky.setSize(width, width / 4);
      renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(sky);
      quad.render(renderer);
      previous = time;
      direction.copy(uniforms.sunRay.value);
    } finally {
      renderer.setRenderTarget(target);
      renderer.shadowMap.needsUpdate = pending;
    }
  }
  return { texture: sky.texture, draw };
}
