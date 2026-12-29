import * as THREE from 'three';
import { springLight } from './springLight.js';

const spoutY = 2.516;
const spoutX = 1.47;
const speed = 1.36;
const gravity = 9.81;
const fall = Math.sqrt(2*spoutY/gravity);
export const impactRadius = spoutX + fall*speed;

// 忽略空氣阻力。截面隨落速縮窄，面積乘速度保持不變。
export function jet(t) {
  const elapsed = t*fall;
  const velocity = Math.hypot(speed,gravity*elapsed);
  return {
    x: spoutX + speed*elapsed,
    y: spoutY - .5*gravity*elapsed*elapsed,
    radius: .061*Math.sqrt(speed/velocity),
  };
}

function column(rows, sides) {
  const body = new THREE.PlaneGeometry(1,1,sides,rows);
  const { position, normal, uv } = body.attributes;
  const v = new THREE.Vector3();
  for (let j = 0; j <= rows; j += 1) {
    const t = j/rows * 1.017;
    const { x, y, radius } = jet(t);
    const angle = Math.atan(gravity*t*fall/speed);
    for (let k = 0; k <= sides; k += 1) {
      const n = j*(sides+1)+k;
      const a = -k*2*Math.PI/sides;
      v.set(Math.sin(angle)*Math.cos(a),Math.cos(angle)*Math.cos(a),Math.sin(a));
      normal.setXYZ(n,v.x,v.y,v.z);
      position.setXYZ(n,x+radius*v.x,y+radius*v.y,radius*v.z);
      uv.setXY(n,t,a);
    }
  }
  return body;
}

const line = `
  varying vec4 flow;
  uniform float tidalClock;
`;
const motion = `
  float phi = dot(instanceMatrix[0].xz,vec2(7.21,-4.3)) + dot(instanceMatrix[3].xz,vec2(.62,-.31));
  float t = uv.x-tidalClock/${fall};
  float a = uv.y;
  float d = sin(t*52.+phi+sin(3.*a+phi+t*12.))+.68*sin(t*29.+2.*a+phi);
  d += .48*cos(a*5.+phi*.7+t*83.)+.31*sin(6.*a-t*134.+phi*.41);
  vec3 transformed = position + normal * d * (.0012+.0038*uv.x);
  transformed.z += uv.x*uv.x*(.009*cos(21.*t+phi)+.006*sin(51.*t+phi));
  flow = vec4(uv.x,t,phi,d);
`;

const liquid = `
  ${springLight}
  uniform sampler2D behind;
  uniform float transmissionWeight;
  uniform float nightLight;
`;
const bend = `
  float eta = .751;
  float h = flow.x;
  float angle = flow.z;
  float t = flow.y;
  float width = max(.001,fwidth(t));
  float streak = sin(147.*t+angle+flow.w*3.4);
  float cap = sin(t*268.+angle*3.2+flow.w*2.2);
  float noise = (.32*streak + .16*cap) * (1.-smoothstep(.004,.023,width));
  float air = (.09+.82*h*h)*smoothstep(.43,1.61,flow.w+.99*noise);
  float edge = max(.0, dot(normal,normalize(vViewPosition)));
  float gloss = .027+.69*pow(1.-edge,3.6);
  vec3 through = reflectedLight.indirectDiffuse + .14*reflectedLight.directDiffuse;
  float refracted = transmissionWeight*(1.-smoothstep(8.,26.,length(vViewPosition)));
  if (refracted > .001) {
    vec2 size = vec2(textureSize(behind,0));
    vec2 screen = gl_FragCoord.xy/size;
    vec3 p = refract(-normalize(vViewPosition),normal,eta);
    float bend = .134/(.53+length(vViewPosition));
    vec2 warp = (p.xy*1.7+normal.xy*(1.52+noise*.46))*bend*vec2(size.y/size.x,1.);
    float boundary = min(min(screen.x,screen.y),1.-max(screen.x,screen.y));
    vec2 coord = clamp(screen + warp*smoothstep(.0,.056,boundary),.001,.999);
    vec3 scene = texture2D(behind,coord).rgb * vec3(.91,.985,.997);
    through = mix(through,min(vec3(4.),scene),refracted);
  }
  vec3 glint = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  vec3 sky = mix(vec3(.58,.81,1.08),vec3(.017,.029,.049),nightLight);
  vec3 sheen = sky*(.54+.26*flow.w+.24*noise);
  vec3 foam = sky*.42 + reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  vec3 jet = mix(through,sheen,gloss+.21*abs(noise)+.073);
  outgoingLight = mix(jet,foam,.41*air)+min(glint,vec3(3.1))*(.67+.23*noise);
  if (nightLight>.001) {
    vec3 delta = vViewPosition*mat3(viewMatrix);
    vec3 N = normal*mat3(viewMatrix);
    outgoingLight += wickLight(cameraPosition-delta,N,normalize(delta),.12,.09+.36*air+.19*gloss);
  }
  diffuseColor.a = clamp(.36+.72*gloss+.45*refracted+.36*air+.081*flow.w,.16,.99);
`;

// 只在池邊、透明水柱尚未繪製前，複製一次當前不透明背景。不重繪整座城市。
function glass(cover) {
  const behind = { value: null };
  const transmissionWeight = { value: 0 };
  const water = new THREE.MeshStandardMaterial({
    transparent: true, roughness: .113, depthWrite: false, color: 0xddeeed, envMapIntensity: 1.1,
  });
  water.name = 'cascade';
  water.onBeforeRender = (renderer, scene, camera) => {
    const target = renderer.getRenderTarget();
    transmissionWeight.value = 0;
    if (!scene.userData.isBeautyTarget?.(target)) return;
    const { x,y,z } = camera.position;
    const d = Math.hypot(Math.abs(x)-135.5,y-22.8,z-Math.max(49,Math.min(109,z)));
    if (d >= 26) return;
    const { width,height } = target;
    const texture = behind.value;
    if (texture?.image.width !== width || texture?.image.height !== height) {
      texture?.dispose();
      const buffer = new THREE.FramebufferTexture(width,height);
      buffer.type = target.texture.type;
      buffer.minFilter = THREE.LinearFilter;
      buffer.magFilter = THREE.LinearFilter;
      behind.value = buffer;
    }
    renderer.copyFramebufferToTexture(behind.value);
    transmissionWeight.value = 1-THREE.MathUtils.smoothstep(d,15,26);
  };
  water.onBeforeCompile = (shader) => {
    const { springFire, ...shared } = cover;
    Object.assign(shader.uniforms, { behind, transmissionWeight, ...shared, ...springFire });
    shader.vertexShader = line + shader.vertexShader.replace('#include <begin_vertex>',motion);
    shader.fragmentShader = line + liquid + shader.fragmentShader
      .replace('#include <opaque_fragment>',bend+'\n#include <opaque_fragment>');
  };
  water.addEventListener('dispose', () => behind.value?.dispose());
  return water;
}

export default function fountainJet(cover) {
  const stream = column(78,14);
  stream.userData.distant = column(23,6);
  stream.userData.detailDistance = 186;
  const water = glass(cover);
  return { stream, water };
}
