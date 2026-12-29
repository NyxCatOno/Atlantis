import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

// 以世界座標投影雲影。雲層只需建一次，移動相機不會讓明暗隨著螢幕漂移。
export function cloudAtlas() {
  const n = 512;
  const noise = new ImprovedNoise();
  const buffer = new Uint8Array(n * n);
  for (let i = 0; i < buffer.length; i += 1) {
    const x = ((i % n) / n - .5) * 16.2;
    const y = (Math.floor(i / n) / n - .5) * 19;
    let light = 0;
    let gain = .77;
    for (let level = 0; level < 6; level += 1) {
      const f = 2.13 ** level;
      light += gain * noise.noise(f * x + .38, f * (y + x * .37), 14 + level * 2.34);
      gain *= .53;
    }
    buffer[i] = THREE.MathUtils.clamp(.5 + light, 0, 1) * 255;
  }
  // Match opposite edges before filtering both sky and ground projections.
  function blend(a, b, gain) {
    const offset = Math.round((buffer[a] - buffer[b]) * gain);
    buffer[a] -= offset;
    buffer[b] += offset;
  }
  for (let i = 0; i < 24; i += 1) {
    const gain = .5 * (1 - THREE.MathUtils.smoothstep(i, 0, 24));
    const other = n - 1 - i;
    for (let j = 0; j < n; j += 1) blend(j * n + i, j * n + other, gain);
    for (let j = 0; j < n; j += 1) blend(i * n + j, other * n + j, gain);
  }
  const texture = new THREE.DataTexture(buffer, n, n, THREE.RedFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export const airUniforms = `
uniform sampler2D atmosphere;
uniform sampler2D viewDepth;
uniform sampler2D history;
uniform mat4 eyeToWorld;
uniform mat4 inverseProjection;
uniform float retention;
uniform float shutter;
uniform float nightLight;
uniform vec3 solarRay;
`;

export const grade = `
  vec3 center = texture2D(tDiffuse,vUv).rgb;
  vec3 rgb = mix(ApplyFXAA(tDiffuse,resolution.xy,vUv).rgb,center,.33 + .63*retention);
  // 微反差取樣在靜止多幀平均之前完成，避開邊緣過衝。
  vec2 r = resolution.xy*1.26;
  vec3 surround = texture2D(tDiffuse,vUv+r).rgb + texture2D(tDiffuse,vUv-r).rgb
    + texture2D(tDiffuse,vUv+vec2(-r.x,r.y)).rgb + texture2D(tDiffuse,vUv+vec2(r.x,-r.y)).rgb;
  rgb += clamp(center-surround*.25,vec3(-.095),vec3(.095))*(.164 + retention*.119);
  float luma = dot(rgb,vec3(.2126,.7152,.0722));
  float high = smoothstep(84.,590.,eyeToWorld[3].y);
  // 映入陰影的天光保留色溫。極亮處壓低彩度，避免日照下白石偏黃。
  float daylight = 1.-nightLight;
  float top = smoothstep(.66,1.,luma);
  float shade = 1.-smoothstep(.0,.44,luma);
  rgb = mix(vec3(luma),rgb,.953 + high*.011 - .15*top - .094*shade);
  rgb += (daylight*.018+.006)*shade*vec3(.84,1.,1.26);
  rgb = (rgb-.5)*(1.044+.005*high)+.5;
  float depth = texture2D(viewDepth,vUv).r;
  float movingWater = 0.;
  if (depth < .99999995) {
    vec4 vp = inverseProjection*vec4(vUv*2.-1.,depth*2.-1.,1.);
    vec3 ground = (eyeToWorld*vec4(vp.xyz/vp.w,1.)).xyz;
    float basin = abs(mod(ground.y-12.65+4.5,9.)-4.5);
    movingWater = max(1.-smoothstep(.35,.72,abs(ground.y)),
      (1.-smoothstep(.04,.102,basin))*smoothstep(.022,.08,rgb.b-rgb.r));
    if (high > 0.) {
      // A higher camera looks through less dense air when looking down.
      // Across the plain the long horizontal path instead softens each ridge.
      vec3 ray = ground - eyeToWorld[3].xyz;
      float run = length(ray.xz);
      float valley = exp(-max(ground.y-80.,0.)*.0021);
      float forward = max(0.,dot(normalize(ray),solarRay));
      float warmth = (1.-smoothstep(-.03,.41,solarRay.y))*daylight;
      float air = smoothstep(880.,8180.,run);
      float depthFog = high*air*(.053+.117*valley+.093*forward*forward);
      vec3 mist = mix(vec3(.587,.697,.796),vec3(.916,.636,.459),warmth*(.27+.73*forward));
      mist = mix(mist,vec3(.11,.167,.249),nightLight);
      // Project a low, broken deck along the solar vector. Broader, softer
      // penumbrae near sunset keep minute-long sunsets free from strobing.
      vec2 slope = solarRay.xz/max(.4,solarRay.y);
      vec2 uv = (ground.xz + (806.-ground.y)*slope)/9240.;
      vec2 coarse = mat2(.759,.651,-.651,.759)*uv;
      float billow = texture2D(atmosphere,coarse*.44+.39,1.).r;
      float cloud = texture2D(atmosphere,uv*.87+.35+billow*.038,1.25+warmth).r;
      float cover = smoothstep(.47,.81,billow*.52+cloud*.48);
      float direct = smoothstep(-.01,.24,solarRay.y);
      float shadeMix = high*direct*(1.-air*.81);
      float cloudShade = cover*shadeMix;
      rgb *= 1.+vec3(.044,.036,.031)*shadeMix - vec3(.327,.26,.184)*cloudShade;
      rgb += vec3(.013,.028,.043)*cloudShade;
      rgb = mix(rgb,mist,depthFog);
      rgb += vec3(.045,.022,.009)*high*warmth*pow(forward,4.)*smoothstep(200.,3250.,run);
    }
  }
  vec2 fromCenter = vUv - .5;
  rgb *= 1.013 - (.31-high*.11) * dot(fromCenter,fromCenter);
  rgb += (1.-smoothstep(.02,.69,luma))*vec3(.008,.021,.035);
  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  rgb += (grain-.5)*.011*(1.-high);
  vec3 old = texture2D(history, vUv).rgb;
  // 固定鏡位下也會有行人、車船經過。限制歷史顏色以免移動輪廓殘留。
  vec3 margin = .037 + .18 * abs(surround*.25 - center);
  vec3 memory = clamp(old, rgb - margin, rgb + margin);
  float change = smoothstep(.034,.115,length(old-rgb));
  vec3 temporal = mix(rgb,memory,retention*(1.-max(movingWater*.86,change)));
  gl_FragColor = vec4(mix(temporal,mix(rgb,old,retention),shutter),1.);
`;
