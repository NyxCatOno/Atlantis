import * as THREE from 'three';

// 水面小波在約三米深處聚焦，取相鄰光束投影前後的面積比。
// 格線超出四周 2.5 米，跨界光線由鄰近週期補齊，交疊部分以加法累計。
const vertexShader = `
uniform float seconds;
uniform vec3 lightSource;
varying vec2 incident;
void wave(inout vec2 slope, vec2 count, float amplitude, float start) {
  vec2 k = count*(6.283185307/16.);
  float phase = dot(incident,k)-seconds*sqrt(9.81*length(k)) + start;
  slope += k*amplitude*(cos(phase)+.13*cos(phase*2.));
}
void main(){
  incident = position.xy;
  vec2 slope = vec2(0.);
  wave(slope,vec2(2.,-1.),.032,1.);
  wave(slope,vec2(3.,3.),.017,.75);
  wave(slope,vec2(-2.,4.),.02,1.82);
  wave(slope,vec2(7.,-2.),.022,2.42);
  wave(slope,vec2(4.,-11.),.012,.59);
  wave(slope,vec2(-17.,-10.),.006,1.41);
  wave(slope,vec2(11.,4.),.013,.31);
  wave(slope,vec2(12.,-9.),.008,4.);
  wave(slope,vec2(1.,19.),.004,2.72);
  wave(slope,vec2(-20.,6.),.0032,1.78);
  vec3 face = normalize(vec3(-slope.x,1.,-slope.y));
  vec3 refracted = refract(-lightSource,face,.7502);
  vec3 mean = refract(-lightSource,vec3(0.,1.,0.),.7502);
  vec2 bend = refracted.xz/max(.2,-refracted.y) - mean.xz/(-mean.y);
  gl_Position = vec4((incident+clamp(3.1*bend,-2.48,2.48))*.125,0.,1.);
}
`;
const fragmentShader = `
uniform float pixels;
varying vec2 incident;
void main(){
  vec2 a = dFdx(incident)*pixels;
  vec2 b = dFdy(incident)*pixels;
  float area = abs(a.x*b.y-a.y*b.x);
  gl_FragColor = vec4(min(.95,area*.145),0.,0.,1.);
}
`;

// 俯看和潛水共用同一個折射方向與世界座標。太深或離水面太近都會失焦。
export const shafts = `
uniform sampler2D lightSheet;
uniform vec3 lightSource;
uniform float lightPower;
vec3 refractedSun() {
  return -refract(-lightSource,vec3(0.,1.,0.),.7502);
}
float focusedLight(vec3 p) {
  if (lightPower < .001) return 1.;
  vec3 beam = refractedSun();
  float depth = max(0.,-p.y);
  vec2 at = p.xz + depth*beam.xz/beam.y;
  float blur = clamp(.62 + .123*abs(depth-3.1),.62,3.8);
  vec2 uv = at/16.+.5;
  float energy = textureLod(lightSheet,uv,blur).r;
  float extra = textureLod(lightSheet,uv,blur+1.).r;
  float focused = mix(energy,extra,.26)*6.897;
  float sharp = smoothstep(.04,1.88,depth)*(1.-.75*smoothstep(5.,21.,depth));
  return mix(1.,clamp(focused,.26,4.8),lightPower*sharp*.68);
}
`;

export default function caustics(mobile, source, night) {
  const size = mobile ? 320 : 512;
  const divisions = mobile ? 126 : 210;
  const plane = new THREE.PlaneGeometry(21,21,divisions,divisions);
  const target = new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RedFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false,
  });
  target.texture.name = 'Διαύγεια';
  const uniforms = {
    lightPower: { value: 0 }, lightSheet: { value: target.texture }, lightSource: source,
  };
  const seconds = { value: 0 };
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    transparent: true, forceSinglePass: true, blending: THREE.AdditiveBlending,
    uniforms: { lightSource: source, seconds, pixels: { value: size/16 } },
  });
  const sheet = new THREE.Mesh(plane, material);
  sheet.frustumCulled = false;
  const camera = new THREE.Camera();
  const old = new THREE.Color();
  let hasPrev = false;
  let prevTime = NaN;
  let prevX = NaN;
  let prevY = NaN;
  let prevZ = NaN;
  function update(renderer, time, active, water) {
    if (water === 0) {
      uniforms.lightPower.value = 0;
      if (target.width > 1) {
        target.setSize(1, 1);
        plane.dispose();
      }
      hasPrev = false;
      return;
    }
    const resolution = water === 50 ? 320 : water === 100 ? 512 : size;
    if (resolution !== target.width) {
      target.setSize(resolution, resolution);
      material.uniforms.pixels.value = resolution / 16;
      hasPrev = false;
    }
    const { x, y, z } = source.value;
    const gain = (1-night.value) * THREE.MathUtils.smoothstep(y,.08,.47);
    uniforms.lightPower.value = active ? gain : 0;
    if (!active || gain < .001) return;
    if (hasPrev && time === prevTime && x === prevX && y === prevY && z === prevZ) return;
    const canvas = renderer.getRenderTarget();
    renderer.getClearColor(old);
    const alpha = renderer.getClearAlpha();
    const pending = renderer.shadowMap.needsUpdate;
    try {
      seconds.value = time;
      renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0,0);
      renderer.render(sheet,camera);
      prevTime = time;
      prevX = x;
      prevY = y;
      prevZ = z;
      hasPrev = true;
    } finally {
      renderer.setClearColor(old,alpha);
      renderer.setRenderTarget(canvas);
      renderer.shadowMap.needsUpdate = pending;
    }
  }
  return { update, uniforms };
}
