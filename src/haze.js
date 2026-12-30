import { gather, interreflection, resolve } from './bounce.js';
import { detail } from './contact.js';
import { shadowField } from './groundLight.js';
import { skyCoordinates } from './skyField.js';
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
${shadowField}
${skyCoordinates}
uniform sampler2D surfaceDepth;
uniform mat4 projectionInv;
uniform float night;
uniform float shift;
varying vec2 vUv;
void main() {
  vec3 eye = viewToWorld[3].xyz;
  bool sacred = abs(eye.z+21.)<57. && abs(eye.x)<33. && eye.y>49. && eye.y<71.;
  // 殿內夜間保留燭煙，殿外此時混合階段不讀霧層。
  if (sunlight<=.001 && !sacred) {
    gl_FragColor = vec4(0.);
    return;
  }
  float sceneZ = texture2D(surfaceDepth,vUv).r;
  float invW = 1. / (projectionInv[2].w*(sceneZ*2.-1.) + projectionInv[3].w);
  vec3 viewRay = vec3((vUv*2.-1.)*vec2(projectionInv[0][0],projectionInv[1][1])
    + vec2(projectionInv[3][0],projectionInv[3][1]), -1.) * invW;
  float lengthToSurface = length(viewRay);
  vec3 ray = mat3(viewToWorld)*viewRay;
  float span = min(118.,lengthToSurface);
  vec3 dir = ray/lengthToSurface;
  float scatterAngle = clamp(dot(dir,sunDir),0.,1.);
  // Broad aerosol scattering plus a narrow forward lobe. Leave the
  // actual solar disc and optical glare for the sky and lens passes.
  float forward = 1./(1.+17.6*(1.-scatterAngle));
  float phase = .39+.67*scatterAngle*scatterAngle+3.16*forward*forward;
  vec3 origin = (sunSpace*vec4(eye,1.)).xyz;
  vec3 march = mat3(sunSpace)*(dir*span);
  float rand = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+shift);
  float sum = 0.;
  float lamps = 0.;
  float entrance = 0.;
  float transmission = textureLod(skyLightField,skyUV(sunDir),1.8).a;
  float beam = mix(.22,1.,transmission);
  vec2 toGate = sunDir.xy/max(.08,sunDir.z);
  float directGate = smoothstep(.08,.34,sunDir.z)*sunlight;
  for(int i=0;i<24;i++) {
    float t = (float(i)+fract(rand+.618034*float(i)))/24.;
    vec3 pt = origin + march*t;
    float visible = .0;
    if (sunlight>.001) {
      visible = sunWindow(pt,.68);
      float altitude = max(.0,eye.y+dir.y*(span*t));
      float saltAir = .82+.57*exp(-altitude*.063);
      float attenuation = 1. - smoothstep(40.,123.,span*t);
      sum += visible * attenuation * saltAir;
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
      // Intersect the solar ray with the real entrance. A roof or column
      // in front of the opening can still intercept that ray.
      vec2 gate = abs(vec2(p.x,p.y-57.78)+reach*toGate);
      float edge = .072+.00465*abs(reach)/max(.08,sunDir.z);
      vec2 aperture = 1.-smoothstep(vec2(3.96,5.79)-edge,vec2(3.96,5.79)+edge,gate);
      float shaft = aperture.x*aperture.y*directGate*visible*beam;
      float sky = .21/(1.+.024*dot(p.xy-vec2(0.,57.78),p.xy-vec2(0.,57.78)));
      entrance += (sky+shaft*3.47)*smoothstep(-.23,.04,reach)/(1.+.0085*reach*reach);
    }
  }
  float radiance = phase*span*sum*beam/24.;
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
uniform float hasBeams;
uniform mat4 viewToWorld;
uniform sampler2D skyLightField;
${skyCoordinates}
varying vec2 vUv;
${detail}
void main() {
  vec3 orig = texture2D(image,vUv).rgb;
  float z = texture2D(surfaceDepth,vUv).r;
  float invW = 1. / (projectionInv[2].w*(z*2.-1.) + projectionInv[3].w);
  vec3 viewPos = vec3((vUv*2.-1.)*vec2(projectionInv[0][0],projectionInv[1][1])
    + vec2(projectionInv[3][0],projectionInv[3][1]), -1.) * invW;
  float rangeToSurface = length(viewPos);
  float dist = min(200.,rangeToSurface);
  vec3 base = localLight(viewPos,dist,orig);
  float light = 0.;
  float w = .0001;
  vec2 sacred = vec2(0.);
  if (hasBeams > .5) {
    for(int j=0;j<4;j++){
      vec2 offset = (vec2(j%2,j/2)-.5)*texel;
      vec4 layer = texture2D(mist,vUv+offset);
      float gap = abs(dist-layer.g)/(.38+.038*dist);
      float weight = 1./(1.+gap*gap);
      light += layer.r*weight;
      w += weight;
      sacred += layer.ba*weight;
    }
  }
  ${resolve}
  // 天空自身已有散射。燭煙與門光可能疊到天空，先確認兩者皆未命中。
  if ((z >= 1. || (density == 0. && rangeToSurface <= 118.)) && all(equal(sacred,vec2(0.)))) {
    gl_FragColor = vec4(mix(orig,base,airMix),1.);
    return;
  }
  float integral = min(light/w,dist*3.6);
  vec3 dir = mat3(viewToWorld)*normalize(viewPos);
  float longPath = smoothstep(7.,93.,dist);
  // Cool skylight in shade, warm forward scatter in rising or setting sun.
  // The sky itself already contains the long atmospheric path.
  vec3 horizon = textureLod(skyLightField,skyUV(vec3(dir.x,.078,dir.z)),3.1).rgb;
  vec3 scattered = mix(sunColor,horizon,.46*longPath);
  float path = min(dist,90.)*density;
  float opacity = 1.-exp(-path*.72);
  float clear = 1.-smoothstep(.999998,.99999997,z);
  vec3 color = base*(1.-opacity)+horizon*opacity*.22+scattered*(1.-exp(-integral*density));
  color = mix(base,color,clear);
  // The local shaft march ends at 118 m. Beyond it, salt haze washes out
  // distant hulls and the water beneath them in the same light. Hand off
  // to the aerial scattering pass as the viewer climbs above the quays.
  if (z < 1. && rangeToSurface > 118.) {
    float salt = 1.-smoothstep(16.,104.,viewToWorld[3].y);
    float grazing = 1.-smoothstep(.045,.28,abs(dir.y));
    float column = min(4800.,rangeToSurface-118.)*(.00029+.065*density);
    float veil = salt*grazing*(1.-exp(-column));
    color = mix(color,horizon*.72,veil);
  }
  sacred /= w;
  color = mix(color, mix(vec3(.68,.73,.83),sunColor,.77), min(.132,sacred.x*.0037));
  color += vec3(.189,.071,.012)*sacred.y;
  gl_FragColor = vec4(mix(orig,color,airMix),1.);
}
`;

export default class Haze extends Pass {
  constructor(source, sun, direction, camera, mobile, nightLight, sky) {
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
      sunDepth: { value: null },
      sunSpace: { value: sun.shadow.matrix },
      sunDir: { value: direction },
      sunColor: { value: sun.color },
      viewToWorld: { value: camera.matrixWorld },
      skyLightField: { value: sky?.texture ?? null },
    };
    this.gi = this.layer.clone();
    this.returnLight = this.layer.clone();
    const shift = { value: 0 };
    const image = { value: null };
    this.bounce = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader, fragmentShader: gather,
      uniforms: { ...shared, shift, image, height: { value: 0 } },
      depthWrite: false, depthTest: false,
    }));
    this.indirect = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader, fragmentShader: interreflection,
      uniforms: {
        projectionInv: shared.projectionInv, shift, image, firstLight: { value: this.gi.texture },
        eyeToWorld: shared.viewToWorld, priorLight: { value: null },
      },
      depthWrite: false, depthTest: false,
    }));
    this.beams = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader, fragmentShader: scatter,
      uniforms: {
        ...shared,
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
        portraitPlane: { value: new THREE.Vector2() },
        image,
        mist: { value: this.layer.texture },
        irradiance: { value: this.gi.texture },
        texel: { value: new THREE.Vector2() },
        density: { value: 0 },
        airMix: { value: 1 },
        hasBeams: { value: 1 },
      },
      depthWrite: false, depthTest: false,
    }));
  }

  setHistory(uniforms) {
    Object.assign(this.indirect.material.uniforms, uniforms);
  }

  release() {
    this.enabled = false;
    this.layer.dispose();
    this.gi.dispose();
    this.returnLight.dispose();
    this.priorLight?.dispose();
    this.priorLight = null;
    this.indirect.material.uniforms.priorLight.value = null;
  }

  setSize(width, height) {
    this.priorLight?.dispose();
    this.priorLight = null;
    const x = Math.ceil(width / 3);
    const y = Math.ceil(height / 3);
    this.layer.setSize(x, y);
    this.gi.setSize(x, y);
    this.returnLight.setSize(x, y);
    this.mix.material.uniforms.texel.value.set(1 / x, 1 / y);
  }

  render(renderer, output, input) {
    const rays = this.beams.material.uniforms;
    rays.surfaceDepth.value = this.source.beautyRenderTarget.depthTexture;
    rays.sunDepth.value = this.sun.shadow.map?.texture || null;
    rays.sunlight.value = rays.sunDepth.value ? this.lightStrength : 0;
    rays.shift.value = (rays.shift.value + .618034) % 1;
    const eye = this.eye.position;
    const sacred = Math.abs(eye.z + 21) < 57 && Math.abs(eye.x) < 33 && eye.y > 49 && eye.y < 71;
    const needBeams = rays.sunlight.value > .001 || sacred;
    renderer.setRenderTarget(this.layer);
    this.beams.render(renderer);
    this.bounce.material.uniforms.height.value = eye.y;
    this.bounce.material.uniforms.image.value = input.texture;
    renderer.setRenderTarget(this.gi);
    this.bounce.render(renderer);
    const mix = this.mix.material.uniforms;
    mix.hasBeams.value = Number(needBeams);
    // Above the rooftops the gather has already faded out at this distance.
    mix.irradiance.value = this.gi.texture;
    if (this.eye.position.y < 114) {
      const indirect = this.indirect.material.uniforms;
      indirect.priorLight.value = null;
      if (indirect.reuseFrame?.value) {
        const last = this.returnLight;
        this.returnLight = this.priorLight ?? last.clone();
        this.priorLight = last;
        indirect.priorLight.value = last.texture;
      }
      renderer.setRenderTarget(this.returnLight);
      this.indirect.render(renderer);
      mix.irradiance.value = this.returnLight.texture;
    }
    mix.sunInView.value.copy(rays.sunDir.value).transformDirection(this.eye.matrixWorldInverse);
    mix.relief.value = 1 - .33 * (this.eye.userData.portrait ?? 0);
    const focus = this.eye.userData.eyeFocus;
    mix.portraitPlane.value.set(focus?.z ?? 0, focus?.w ?? 0);
    mix.airMix.value = THREE.MathUtils.smoothstep(this.eye.position.y, .16, .56);
    const strength = .00186 - .00108 * THREE.MathUtils.smoothstep(rays.sunDir.value.y, .16, .51);
    mix.density.value = this.lightStrength * strength * (1 - THREE.MathUtils.smoothstep(this.eye.position.y, 68, 119));
    renderer.setRenderTarget(output);
    this.mix.render(renderer);
  }
}
