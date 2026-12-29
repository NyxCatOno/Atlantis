import * as THREE from 'three';
import { impactRadius } from './fountainJet.js';
import { seeded } from './builder.js';

// 每顆水滴離開碰撞圈後拋物落回水面。以相機空間的短軸和長軸畫液滴，避免側看只剩一片三角形。
const vertexShader = `
  attribute vec4 seed;
  uniform float tidalClock;
  uniform float nightLight;
  uniform int harborCount;
  uniform vec4 harborSources[16];
  varying vec2 drop;
  varying vec3 light;
  void main(){
    float phase = instanceMatrix[0].x*.377 + instanceMatrix[3].z*.251;
    float tau = seed.y;
    float age = fract(tidalClock/tau + seed.x + phase);
    float t = tau*age;
    float wobble = sin(6.2831853*(age+phase)+seed.z*31.);
    vec3 at = position + normal*(t*seed.z);
    at.y += 4.905*t*(tau-t);
    vec4 eye = modelViewMatrix * instanceMatrix * vec4(at,1.);
    vec3 velocity = normal*seed.z+vec3(0.,4.905*(tau-2.*t),0.);
    vec2 axis = normalize((modelViewMatrix*instanceMatrix*vec4(velocity,0.)).xy+vec2(.0001));
    vec2 side = vec2(axis.y,-axis.x);
    eye.xy += seed.w*(side*uv.x+axis*uv.y*(1.18+1.8*abs(age-.5)));
    drop = uv;
    float warmth = 0.;
    if (nightLight>.001) {
      vec3 world = (modelMatrix*instanceMatrix*vec4(at,1.)).xyz;
      vec3 view = normalize(world-cameraPosition);
      for (int i=0;i<16;i++) {
        if (i>=harborCount) break;
        vec4 wick = harborSources[i];
        vec3 beam = wick.xyz-world;
        float m = dot(beam,beam);
        if (m>182. || wick.w<=.001) continue;
        float facing = dot(view,beam)*inversesqrt(m+.001);
        warmth += wick.w*(1.-smoothstep(81.,182.,m))*(.22+.78*facing*facing)/(1.+m);
      }
    }
    light = vec3(.61+.38*wobble, .23+.61*sin(3.14159*age),warmth);
    gl_Position = projectionMatrix*eye;
  }
`;
const fragmentShader = `
  varying vec2 drop;
  varying vec3 light;
  uniform float nightLight;
  void main(){
    float rim = dot(drop,drop);
    float alpha = (1.-smoothstep(.44,1.,rim))*light.y;
    float flash = 1.-smoothstep(.012,.39,length(drop-vec2(.24,.31)));
    vec3 sky = mix(vec3(.74,.904,1.),vec3(.018,.029,.043),nightLight);
    vec3 color = sky*(.18+.45*rim+2.3*flash+.73*light.x);
    color += light.z*vec3(1.,.48,.18)*(.10+.42*rim+flash*(.8+1.4*light.x));
    gl_FragColor = vec4(color,alpha);
  }
`;

export default function splash(tidalClock, nightLight, springFire = {}) {
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms: { tidalClock,nightLight },
    transparent: true, depthWrite: false,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, springFire);
  };
  const geometry = new THREE.BufferGeometry();
  const random = seeded(414);
  const vertices = [];
  const index = [];
  const motion = [];
  const seeds = [];
  const uv = [];
  for (let i = 0; i < 124; i += 1) {
    const angle = i*2.39996;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const seed = [random(),.122+.345*random()**2,.39+.64*random(),.0026+.0069*random()**2];
    const r = .012+.064*random();
    const n = 4*i;
    for (const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      vertices.push(impactRadius+x*r,0,z*r);
      motion.push(x+.28,0,z);
      seeds.push(...seed);
      uv.push(u,v);
    }
    index.push(n,n+1,n+2,n,n+2,n+3);
  }
  geometry.setIndex(index);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(motion,3));
  geometry.setAttribute('seed',new THREE.Float32BufferAttribute(seeds,4));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.userData.detailDistance = 35;
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .73;
  return { geometry, material };
}
