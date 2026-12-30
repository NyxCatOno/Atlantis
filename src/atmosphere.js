import { motionFilter, reprojection } from './temporal.js';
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
uniform sampler2D viewDepth;
uniform sampler2D history;
uniform mat4 eyeToWorld;
uniform mat4 inverseProjection;
uniform float retention;
uniform float shutter;
uniform float nightLight;
${reprojection}
${motionFilter}
`;

export const grade = `
  vec3 center = texture2D(tDiffuse,vUv).rgb;
  float high = smoothstep(42.,402.,eyeToWorld[3].y);
  float altitude = smoothstep(140.,1800.,eyeToWorld[3].y);
  vec3 rgb = mix(ApplyFXAA(tDiffuse,resolution.xy,vUv).rgb,center,
    (.33 + .63*retention)*(1.-.13*high));
  // 微反差取樣在靜止多幀平均之前完成，避開邊緣過衝。
  vec2 r = resolution.xy*1.26;
  vec3 surround = texture2D(tDiffuse,vUv+r).rgb + texture2D(tDiffuse,vUv-r).rgb
    + texture2D(tDiffuse,vUv+vec2(-r.x,r.y)).rgb + texture2D(tDiffuse,vUv+vec2(r.x,-r.y)).rgb;
  vec3 neighborhood = surround*.25;
  vec3 detail = center-neighborhood;
  // 俯瞰時只恢復屋頂與樹冠內部的低反差細節。保留 FXAA 的強邊緣，
  // 以免海天交界出現光圈或在小於像素的瓦縫間閃爍。
  float edge = max(abs(detail.r),max(abs(detail.g),abs(detail.b)));
  float contrast = 1.-smoothstep(.062,.235-.045*altitude,edge);
  float gain = mix(.164 + .119*retention,(.162 + .083*retention)*contrast,high);
  rgb += clamp(detail,vec3(-.095),vec3(.095))*gain;
  float luma = dot(rgb,vec3(.2126,.7152,.0722));
  // 映入陰影的天光保留色溫。極亮處壓低彩度，避免日照下白石偏黃。
  float daylight = 1.-nightLight;
  float top = smoothstep(.66,1.,luma);
  float shade = 1.-smoothstep(.0,.44,luma);
  rgb = mix(vec3(luma),rgb,.953 + high*.011 - .15*top - .094*shade);
  rgb += (daylight*.018+.006)*shade*vec3(.84,1.,1.26);
  rgb = (rgb-.5)*(1.044+.005*high)+.5;
  float blueBias = rgb.b-rgb.r;
  vec2 fromCenter = vUv - .5;
  rgb *= 1.013 - (.31-high*.11) * dot(fromCenter,fromCenter);
  rgb += (1.-smoothstep(.02,.69,luma))*vec3(.008,.021,.035);
  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  rgb += (grain-.5)*.011*(1.-high);
  // 快門子曝光只做等權累積。換鏡或第一幀既無可用重投影，也沒有歷史權重。
  if (shutter == 1.) {
    gl_FragColor = vec4(mix(rgb,texture2D(history,vUv).rgb,retention),1.);
    return;
  }
  if (retention == 0. && !reuseFrame) {
    gl_FragColor = vec4(rgb,1.);
    return;
  }
  float depth = texture2D(viewDepth,vUv).r;
  float movingWater = 0.;
  vec2 oldUv = vec2(-1.);
  bool distant = false;
  if (depth < .99999995) {
    vec4 vp = inverseProjection*vec4(vUv*2.-1.,depth*2.-1.,1.);
    vec3 ground = (eyeToWorld*vec4(vp.xyz/vp.w,1.)).xyz;
    vec2 prior;
    distant = -vp.z/vp.w > 152.;
    if (reuseFrame && ground.y > 1.2 && historyPoint(vp.xyz/vp.w,vUv,prior,distant)) {
      // 先保存對應座標，水面仍採用當前畫面的移動容限。
      oldUv = prior;
    }
    float basin = abs(mod(ground.y-12.65+4.5,9.)-4.5);
    movingWater = max(1.-smoothstep(.35,.72,abs(ground.y)),
      (1.-smoothstep(.04,.102,basin))*smoothstep(.022,.08,blueBias));
  }
  // 移動時若已找到前一幀的同一個點，只讀重投影位置的歷史。
  if (oldUv.x > 0. && movingWater < .01) {
    vec3 resolved = distant ? distantAverage(rgb,detail,vUv,oldUv)
      : movingAverage(tDiffuse,rgb,center,vUv,oldUv);
    gl_FragColor = vec4(resolved,1.);
    return;
  }
  if (retention == 0.) {
    gl_FragColor = vec4(rgb,1.);
    return;
  }
  vec3 old = textureLod(history,vUv,0.).rgb;
  // 固定鏡位下也會有行人、車船經過。限制歷史顏色以免移動輪廓殘留。
  vec3 margin = .037 + (.18+.26*high)*abs(neighborhood-center);
  vec3 memory = clamp(old, rgb - margin, rgb + margin);
  float change = smoothstep(.034,.115,length(old-rgb));
  float stable = high*(1.-shutter);
  vec3 temporal = mix(rgb,memory,
    retention*(1.-max(movingWater*(.86-.46*stable),change*(1.-.67*stable))));
  gl_FragColor = vec4(temporal,1.);
`;
