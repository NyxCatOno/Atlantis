import { gather, resolve } from './bounce.js';
import { detail } from './contact.js';
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy,0.,1.);
}
`;

// 從相機積分至場景深度。只累積通過日照的空氣，柱間和拱門的遮擋
// 直接取本幀的太陽深度圖，在低解析度計算並由深度差修正輪廓。
const scatter = `
#include <packing>
uniform sampler2D sunDepth;
uniform sampler2D surfaceDepth;
uniform mat4 sunSpace;
uniform mat4 viewToWorld;
uniform mat4 projectionInv;
uniform vec3 sunDir;
uniform float sunlight;
uniform float night;
uniform float shift;
varying vec2 vUv;
void main() {
  float sceneZ = texture2D(surfaceDepth,vUv).r;
  vec4 vp = projectionInv * vec4(vUv*2.-1.,sceneZ*2.-1.,1.);
  vec3 ray = (mat3(viewToWorld)*vp.xyz)/vp.w;
  vec3 eye = viewToWorld[3].xyz;
  float lengthToSurface = length(ray);
  float span = min(118.,lengthToSurface);
  vec3 dir = ray/lengthToSurface;
  float scatterAngle = clamp(dot(dir,sunDir),0.,1.);
  float phase = .64 + .52*pow(scatterAngle,2.) + 2.66*pow(scatterAngle,10.);
  vec3 origin = (sunSpace*vec4(eye,1.)).xyz;
  vec3 march = mat3(sunSpace)*(dir*span);
  float rand = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+shift);
  float sum = 0.;
  float lamps = 0.;
  float entrance = 0.;
  bool sacred = abs(eye.z+21.)<57. && abs(eye.x)<33. && eye.y>49. && eye.y<71.;
  if (sunlight<=.001 && !sacred) {
    gl_FragColor = vec4(0., min(lengthToSurface,200.),0.,0.);
    return;
  }
  for(int i=0;i<24;i++) {
    float t = (float(i)+rand)/24.;
    vec3 pt = origin + march*t;
    if (sunlight>.001) {
      float shadowDepth = unpackRGBAToDepth(texture2D(sunDepth,pt.xy));
      float visible = step(pt.z-.000004,shadowDepth);
      float attenuation = 1. - smoothstep(40.,123.,span*t);
      sum += visible * attenuation;
    }
    if (sacred) {
      // 依相機至場景深度積分。兩列燈的光暈遇到前方雕像、祭器和柱身便停止。
      vec3 p = eye+dir*(span*t);
      float line = p.z>-6.5 ? -1. : p.z>-18.075 ? -12. : p.z>-36.775 ? -24.15 : -49.4;
      vec3 v = vec3(abs(p.x)-5.53,p.y-53.18,p.z-line);
      float d2 = dot(v,v);
      float veil = 1./(1.+2.8*d2);
      lamps += veil*veil * smoothstep(-.62,-.08,v.y);
      float reach = 13.47-p.z;
      vec2 gate = vec2(p.x+.124*reach,p.y-57.78+.187*reach);
      float penumbra = max(.6,reach*.36);
      float light = (1.-smoothstep(3.83,4.21+penumbra,abs(gate.x)))
        * (1.-smoothstep(5.22,6.66+penumbra,abs(gate.y)));
      entrance += light * smoothstep(-.83,.11,reach)/(1.+.0085*reach*reach);
    }
  }
  float radiance = phase*span*sum/24.;
  gl_FragColor = vec4(radiance,min(lengthToSurface,200.),
    entrance*span*(1.-night)/24.,lamps*span*night/24.);
}
`;

const composite = `
uniform sampler2D mist;
uniform sampler2D irradiance;
uniform sampler2D surfaceDepth;
uniform sampler2D image;
uniform vec3 sunColor;
uniform vec2 texel;
uniform mat4 projectionInv;
uniform float density;
uniform float airMix;
varying vec2 vUv;
${detail}
void main() {
  vec3 base = texture2D(image,vUv).rgb;
  float z = texture2D(surfaceDepth,vUv).r;
  vec4 position = projectionInv * vec4(vUv*2.-1.,z*2.-1.,1.);
  float dist = min(200.,length(position.xyz/position.w));
  base = localLight(position.xyz/position.w,dist,base);
  float light = 0.;
  float w = .0001;
  vec2 sacred = vec2(0.);
  for(int j=0;j<4;j++){
    vec2 offset = (vec2(j%2,j/2)-.5)*texel;
    vec4 layer = texture2D(mist,vUv+offset);
    float weight = 1./(1. + abs(dist-layer.g)*.65);
    light += layer.r*weight;
    w += weight;
    sacred += layer.ba*weight;
  }
  ${resolve}
  float integral = min(light/w,dist*2.);
  float absorption = exp(-density*min(dist,90.)*.76);
  float longPath = smoothstep(8.,97.,dist);
  vec3 scattered = mix(sunColor,sunColor*vec3(.61,.83,1.22),.72*longPath);
  vec3 color = base*absorption + scattered*(1.-exp(-integral*density));
  sacred /= w;
  color = mix(color, vec3(.79,.74,.66), min(.106,sacred.x*.00255));
  color += vec3(.189,.071,.012)*sacred.y;
  gl_FragColor = vec4(mix(texture2D(image,vUv).rgb,color,airMix),1.);
}
`;

export default class Haze extends Pass {
  constructor(source, sun, direction, camera, mobile, nightLight) {
    super();
    this.source = source;
    this.sun = sun;
    this.eye = camera;
    this.layer = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: false,
    });
    const shared = {
      surfaceDepth: { value: null },
      projectionInv: { value: camera.projectionMatrixInverse },
      sunlight: { value: 1 },
    };
    this.gi = this.layer.clone();
    const shift = { value: 0 };
    this.bounce = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader, fragmentShader: gather,
      uniforms: { ...shared, shift, image: { value: null }, height: { value: 0 } },
      depthWrite: false, depthTest: false,
    }));
    this.beams = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader, fragmentShader: scatter,
      uniforms: {
        ...shared,
        sunDepth: { value: null },
        sunSpace: { value: sun.shadow.matrix },
        viewToWorld: { value: camera.matrixWorld },
        sunDir: { value: direction },
        night: nightLight,
        shift,
      },
      depthWrite: false, depthTest: false,
    }));
    this.mix = new FullScreenQuad(new THREE.ShaderMaterial({
      defines: { TAPS: mobile ? 6 : 12 },
      vertexShader, fragmentShader: composite,
      uniforms: {
        ...shared,
        shift,
        sunInView: { value: new THREE.Vector3() },
        relief: { value: 1 },
        image: { value: null },
        mist: { value: this.layer.texture },
        irradiance: { value: this.gi.texture },
        sunColor: { value: sun.color },
        texel: { value: new THREE.Vector2() },
        density: { value: 0 },
        airMix: { value: 1 },
      },
      depthWrite: false, depthTest: false,
    }));
  }

  setSize(width, height) {
    const x = Math.ceil(width / 3);
    const y = Math.ceil(height / 3);
    this.layer.setSize(x, y);
    this.gi.setSize(x, y);
    this.mix.material.uniforms.texel.value.set(1 / x, 1 / y);
  }

  render(renderer, output, input) {
    const rays = this.beams.material.uniforms;
    rays.surfaceDepth.value = this.source.beautyRenderTarget.depthTexture;
    rays.sunDepth.value = this.sun.shadow.map?.texture || null;
    rays.sunlight.value = rays.sunDepth.value ? this.lightStrength : 0;
    rays.shift.value = (rays.shift.value + .618034) % 1;
    renderer.setRenderTarget(this.layer);
    this.beams.render(renderer);
    this.bounce.material.uniforms.height.value = this.eye.position.y;
    this.bounce.material.uniforms.image.value = input.texture;
    renderer.setRenderTarget(this.gi);
    this.bounce.render(renderer);
    const mix = this.mix.material.uniforms;
    mix.sunInView.value.copy(rays.sunDir.value).transformDirection(this.eye.matrixWorldInverse);
    mix.relief.value = 1 - .33 * (this.eye.userData.portrait ?? 0);
    mix.airMix.value = THREE.MathUtils.smoothstep(this.eye.position.y, .16, .56);
    mix.image.value = input.texture;
    const strength = .00186 - .00108 * THREE.MathUtils.smoothstep(rays.sunDir.value.y, .16, .51);
    mix.density.value = this.lightStrength * strength * (1 - THREE.MathUtils.smoothstep(this.eye.position.y, 68, 119));
    renderer.setRenderTarget(output);
    this.mix.render(renderer);
  }
}
