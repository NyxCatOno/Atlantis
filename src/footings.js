import * as THREE from 'three';

// Retain the footprint at the support plane even when the occluder itself
// is hidden by the edge of the frame. Never use a vessel's belly as its foot.
export function collectBases(batches) {
  const bases = [];
  for (const { geometry, material, instanceMatrix, count } of batches) {
    const { footRadius, chamfer } = geometry.userData;
    if (material.transparent || !(footRadius || chamfer || geometry.type === 'BoxGeometry')) continue;
    const a = instanceMatrix.array;
    for (let i = 0; i < count * 16; i += 16) {
      const height = a[i + 5];
      if (height < .06 || Math.abs(a[i + 4]) + Math.abs(a[i + 6]) > .001) continue;
      const y = a[i + 13] - (footRadius ? 0 : .5 * height);
      if (!footRadius && Math.abs(y - 12) > .009) continue;
      const x = a[i + 12];
      const z = a[i + 14];
      const scale = footRadius || .5;
      const w = scale * Math.hypot(a[i], a[i + 2]);
      const d = scale * Math.hypot(a[i + 8], a[i + 10]);
      if (!footRadius) {
        if (w < .046 || d < .046 || w > 15 || d > 15) continue;
        // Only the flat rings have continuous pavement at this level.
        const radius = Math.hypot(x, z);
        const pad = Math.hypot(w, d) + .6;
        const pavement = (radius + pad < 250)
          || (radius - pad > 350 && radius + pad < 550)
          || (radius - pad > 750 && radius + pad < 850)
          || (radius - pad > 950 && radius + pad < 1050)
          || (radius - pad > 1350 && radius + pad < 1760 && (z < 0 || Math.abs(x) > 25 + pad));
        if (!pavement) continue;
      }
      const limit = footRadius && y > 12.6 ? .061 : .52;
      const margin = Math.min(limit, height * .73, .067 + 1.63 * Math.min(w, d));
      bases.push({ x, y: footRadius ? y : 12, z, yaw: Math.atan2(-a[i + 2], a[i]), w, d, margin, round: !!footRadius });
    }
  }
  return bases;
}

// The narrow umbra follows the exact support, the wider diffuse lobe tapers
// to zero inside the quad. Multiplicative blending keeps local stone colour
// in daylight and cannot emit a patch of colour on an unlit street.
const vertexShader = `
varying vec2 local;
varying vec3 footprint;
varying float distanceEye;
void main() {
  vec2 halfSize = .5*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
  local = position.xz*halfSize*2.;
  footprint = instanceColor;
  vec4 p = modelViewMatrix * instanceMatrix * vec4(position,1.);
  distanceEye = length(p.xyz);
  gl_Position = projectionMatrix * p;
}`;
const fragmentShader = `
varying vec2 local;
varying vec3 footprint;
varying float distanceEye;
void main() {
  vec2 offset = max(abs(local)-footprint.xy,0.);
  float gap = footprint.z<0. ? length(local)-footprint.x : length(offset);
  float reach = abs(footprint.z);
  float t = max(gap,0.)/reach;
  float edge = 1.-smoothstep(.4,1.,t);
  float blend = 1.-smoothstep(15.,35.,distanceEye);
  float under = .45*exp(-t*15.)+.29*exp(-t*3.7);
  float depth = under*edge*blend*(1.-smoothstep(.47,.96,fwidth(gap)/reach));
  gl_FragColor = vec4(1.-vec3(.94,.98,1.)*depth,1.);
}`;

export default function footings(batches) {
  const bases = collectBases(batches);
  const plane = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
  plane.userData.detailDistance = 36;
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false,
    premultipliedAlpha: true, blending: THREE.MultiplyBlending, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const mesh = new THREE.InstancedMesh(plane, material, bases.length);
  mesh.name = 'Footings';
  mesh.matrixAutoUpdate = false;
  const m = new THREE.Matrix4();
  const size = new THREE.Vector3();
  const profile = new THREE.Color();
  bases.forEach(({ x, y, z, yaw, w, d, margin, round }, i) => {
    m.makeRotationY(yaw).scale(size.set(2 * (w + margin), 1, 2 * (d + margin)));
    mesh.setMatrixAt(i, m.setPosition(x, y + .001, z));
    mesh.setColorAt(i, profile.setRGB(w, d, round ? -margin : margin));
  });
  mesh.computeBoundingSphere();
  return mesh;
}
