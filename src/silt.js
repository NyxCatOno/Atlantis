import * as THREE from 'three';
import { seeded } from './builder.js';
import { shafts } from './caustics.js';
import { waterLight } from './waterLight.js';

// 以相機周圍 20 公尺為週期。顆粒移出範圍前先淡去，轉頭不會跟著螢幕平移。
// 波面折射和日照遮擋沿用水下光束資料，船底和深水處的微粒不會自行發光。
const vertexShader = `
${shafts}
${waterLight}
uniform float seconds, pixels;
varying vec4 grain;
void main() {
  float phase = position.x*17.+position.y*23.;
  float speed = .084+.022*sin(.48*phase);
  vec3 flow = vec3(seconds*speed,-.016*seconds,seconds*.042);
  flow += vec3(.12*cos(seconds*.93+phase), .061*sin(seconds*.72+phase), .065*sin(seconds+phase));
  vec3 delta = mod(position+flow-cameraPosition+10.,20.)-10.;
  vec3 p = cameraPosition+delta;
  vec4 view = viewMatrix*vec4(p,1.);
  gl_Position = projectionMatrix*view;
  float range = length(delta);
  float fade = (1.-smoothstep(5.,9.9,range))*smoothstep(.27,1.18,range);
  fade *= smoothstep(.01,.47,-p.y)*smoothstep(.0,.24,-cameraPosition.y);
  vec3 sun = refractedSun();
  float direct = oceanAccess(p.xz-p.y*sun.xz/sun.y)*lightPower;
  float beam = direct*min(2.1,focusedLight(p));
  float seed = fract(phase*4.37);
  float facing = max(.0,dot(sun,delta/max(.01,range)));
  float radius = .0023+.0062*seed*seed;
  float diameter = radius*pixels*projectionMatrix[1].y/max(.1,-view.z);
  float size = clamp(diameter,1.3,9.);
  float energy = min(1.,diameter*diameter/(size*size));
  float glint = .66+.31*cos(phase+seconds*1.33)+.36*facing*facing;
  float alpha = fade*energy*(.036+.16*glint*beam);
  grain = vec4(mix(vec3(.18,.38,.39),vec3(.83,.91,.79),seed),alpha);
  gl_PointSize = size;
}`;

const fragmentShader = `
varying vec4 grain;
void main(){
  vec2 p = gl_PointCoord-.5;
  gl_FragColor = vec4(grain.rgb,grain.a*(1.-smoothstep(.004,.245,dot(p,p))));
}`;

export default function silt(light, mobile) {
  const geometry = new THREE.BufferGeometry();
  const random = seeded(74);
  const count = mobile ? 3800 : 7900;
  const dust = Float32Array.from({ length: count*3 }, () => (random()-.5)*20);
  geometry.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  const pixels = { value: 1 };
  const viewport = new THREE.Vector4();
  const particles = new THREE.Points(geometry, new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms: { ...light, pixels }, transparent: true, depthWrite: false,
  }));
  particles.name = 'Κόνις';
  particles.frustumCulled = false;
  particles.onBeforeRender = (renderer) => {
    pixels.value = renderer.getCurrentViewport(viewport).w;
  };
  return particles;
}
