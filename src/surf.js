import * as THREE from 'three';
import { seeded } from './builder.js';
import { breakwater } from './breakwater.js';

// A shoreward train with oblique interference. Position and period are shared
// by the water vertices, broken crest and droplets released at the harbour.
export const swellPhase = `
float incoming(vec2 point, float seconds) {
  vec2 q = point - vec2(0.,${breakwater.headZ.toFixed(1)});
  return .116*q.x + .359*q.y + .69*sin(.081*q.x-.041*q.y+seconds*.34)
    + 1.927*seconds;
}
float packet(vec2 point, float seconds) {
  return .53 + .27*sin(.19*point.x-.082*point.y+1.482*seconds)
    + .20*sin(.097*point.x+.079*point.y-.71*seconds);
}
`;

// Exposed side only. Clusters share a release time, but individual drops
// have different masses and launch velocities. No simulation state to reset.
export function sprayGeometry() {
  const { centerX, headZ, radius, width } = breakwater;
  const random = seeded(938425);
  const xyz = [];
  const launch = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 164; i += 1) {
      const arc = random() < .59;
      const angle = arc ? random() * 2.49 - .83 : Math.PI / 2;
      const nx = Math.sin(angle) * side;
      const nz = Math.cos(angle);
      const x = centerX * side + nx * (arc ? radius : width / 2);
      const z = headZ + (arc ? radius * nz : -10 - 82 * random());
      const mass = random();
      for (let j = 0; j < 46; j += 1) {
        const spread = random() - .5;
        const kick = random();
        xyz.push(x + nx * .065 + nz * spread, 0, z + nz * .065 - nx * spread);
        launch.push(nx, nz, mass, kick);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('launch', new THREE.Float32BufferAttribute(launch, 4));
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 4;
  return geometry;
}

export function spray({ time, sunColor, sunDirection, nightLight, keyPower }) {
  const screen = new THREE.Vector4();
  const height = { value: 640 };
  const points = new THREE.Points(sprayGeometry(), new THREE.ShaderMaterial({
    uniforms: { time, sunColor, sunDirection, nightLight, keyPower, height },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time, height;
      uniform vec3 sunDirection;
      attribute vec4 launch;
      varying float coverage, exposed;
      ${swellPhase}
      void main() {
        vec2 p = position.xz;
        float radius = distance(cameraPosition,position);
        // Launch delay must be independent of velocity to avoid drawing a
        // solid triangular fan when looking along the incoming wave.
        vec3 scatter = fract(launch.w*vec3(71.23,189.47,541.7));
        float age = mod(incoming(p,time)+.24-.61*scatter.x,6.2831853)/1.927;
        if (age>1.14 || radius>105.) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 1.;
          coverage = 0.;
          return;
        }
        float energy = smoothstep(.21,.91,packet(p,time-age)+.31*(launch.z-.5));
        float kick = launch.w;
        float vertical = (1.54 + 4.2*energy)*(.47+.58*kick);
        float rise = .11+age*(vertical-4.905*age);
        float outward = .14+1.54*scatter.y+launch.z*.46;
        vec2 tangent = vec2(launch.y,-launch.x);
        p += age*(launch.xy*outward + vec2(.27,0.) + tangent*(.5-scatter.z)*1.93);
        vec4 mv = modelViewMatrix*vec4(p.x,rise,p.y,1.);
        gl_Position = projectionMatrix*mv;
        float px = (.023+.115*(1.-kick))*height*projectionMatrix[1][1]*.5/max(.2,-mv.z);
        gl_PointSize = clamp(px,1.,47.);
        exposed = smoothstep(-.36,.17,dot(launch.xy,sunDirection.xz));
        coverage = (.11+.49*energy)*(1.-kick*.63)*smoothstep(.0,.13,rise)
          *(1.-smoothstep(55.,105.,radius))*min(1.,px*px);
      }`,
    fragmentShader: `
      uniform float nightLight, keyPower;
      uniform vec3 sunColor;
      varying float coverage, exposed;
      void main() {
        vec2 q = gl_PointCoord*2.-1.;
        float alpha = coverage*(1.-smoothstep(.06,.98,dot(q,q)));
        vec3 light = vec3(.122,.169,.193) + sunColor*(.12+.55*exposed)*keyPower;
        gl_FragColor = vec4(light*mix(vec3(1.),vec3(.043,.069,.11),nightLight),alpha);
      }`,
  }));
  points.onBeforeRender = (renderer) => {
    height.value = renderer.getCurrentViewport(screen).w;
  };
  return points;
}

export function nearSpray({ position: { x, y, z }, userData }, visible) {
  const { centerX, headZ, fromZ } = breakwater;
  return visible && userData.quality?.percent >= 50 && y > .31 && y < 105
    && Math.abs(Math.abs(x) - centerX) < 117 && z > fromZ - 105 && z < headZ + 117;
}
