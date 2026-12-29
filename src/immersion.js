import { meniscus } from './meniscus.js';
import * as THREE from 'three';
import { waterLight, integrate, WaterPass, waterPath } from './waterLight.js';
import { shafts } from './caustics.js';
import silt from './silt.js';
import seabed from './seabed.js';
import waterDetail from './waterDetail.js';

const fragmentShader = `
uniform sampler2D tDiffuse, depths, currents, shaftField;
uniform mat4 observer, projector;
uniform vec3 sun;
${shafts}
${waterLight}
${meniscus}
uniform float seconds, nightLight;
varying vec2 vUv;

// 同一條視線上，分別求眼睛至表面、眼睛至實體的距離。保留船底剪影。
// 光線進入空氣的臨界角之外，以水下散射與海底反光代替天空。
vec2 swell(vec2 p) {
  return texture2D(currents,p*.067+seconds*vec2(.012,-.006)).rg-.5;
}
float lightField(vec2 p) {
  vec2 d = swell(p*.68);
  vec2 n = swell(p*1.7+d*.36);
  vec2 q = swell(p.yx*1.4-d*.59);
  return pow(max(0.,1.-abs(n.x+q.y)),12.) + .79*pow(max(0.,1.-abs(n.y+q.x)),14.);
}
void main() {
  ${waterPath}
  vec3 q = eye + D*path;
  float noon = smoothstep(.04,.49,sun.y);
  float scatter = .52 + .48*noon;
  vec3 water = mix(vec3(.0015,.027,.066),vec3(.015,.285,.482),smoothstep(-.74,1.08,D.y));
  float canal = smoothstep(1310.,1410.,eye.z)*(1.-smoothstep(6325.,6405.,eye.z))
    *(1.-smoothstep(22.,36.,abs(eye.x)));
  // 懸浮砂使內河的透射距離略短、色澤偏綠，海口逐漸回到外海的藍色。
  water *= mix(vec3(1.),vec3(1.27,1.066,.872),canal);
  // The sunward cone stays brighter than the water behind the observer.
  water *= scatter * exp(-depth*.067);
  vec2 normal = swell(q.xz) + .67*swell(q.zx*2.35);
  vec3 skyRay = refractedSun();
  float facing = max(0.,dot(D,skyRay));
  water *= .88 + .39 * facing * facing;
  water += vec3(.002,.039,.058)*pow(facing,6.)*scatter;
  // 散射只積分到 68 公尺。超出這個距離的天空和山稜不應穿過海水。
  vec3 transmittance = exp(-path * (vec3(.133,.065,.055)+canal*vec3(.012,.005,.015)))
    * (1.-smoothstep(38.,68.,path));
  vec3 base = texture2D(tDiffuse,vUv).rgb;
  float below = max(0.,-q.y);
  ${integrate}
  vec3 filterColor = mix(vec3(1.),vec3(.54,.84,.96),smoothstep(0.,10.,below));
  vec3 sea = base * filterColor * caustics;
  if (D.y > .001 && dist > air+.057) {
    float lace = lightField(pool);
    vec3 N = normalize(vec3(normal.x*.42,1.,normal.y*.42));
    float dotN = clamp(dot(N,D),0.,1.);
    float window = smoothstep(.636,.697,dotN);
    vec2 slope = (transpose(mat3(observer))*vec3(N.x,0.,N.z)).xy;
    vec2 warped = vUv + slope * vec2(.163,.19);
    vec3 beyond = min(texture2D(tDiffuse,clamp(warped,.002,.998)).rgb, vec3(3.9));
    float sunSpot = max(0.,dot(D+vec3(N.x,0.,N.z)*.26,skyRay));
    vec3 ripple = water*(.44 + .85*dotN + .45 *normal.x) + vec3(.03,.13,.118) * lace*.265;
    vec3 sky = beyond * vec3(.62,.83,.89) + vec3(.094,.181,.237)*exp(-depth*.14);
    sky += vec3(1.,.95,.78)*pow(clamp(sunSpot,0.,1.),88.)*penetration*3.2;
    sea = mix(ripple, sky, window);
  }
  vec3 lit = mix(water,sea,transmittance) + shafts;
  lit *= mix(vec3(1.),vec3(.082,.124,.176),nightLight);
  float level = lensHeight(eye,D,seconds);
  float submerge = 1.-smoothstep(.003,.018,level);
  float downward = 1.-smoothstep(-.023,.075,D.y);
  float immersion = mix(smoothstep(.004,.21,-eye.y),submerge,downward);
  gl_FragColor = vec4(mix(base,lit,immersion),1.);
}
`;

export default function immersion(scene, camera, sun, sea, ao, nightLight, mobile) {
  const root = new THREE.Group();
  root.name = '水下世界';
  root.userData.dynamic = true;
  root.visible = false;
  scene.add(root);
  const bed = seabed(root, sea.time);
  const pass = new WaterPass(fragmentShader, mobile);
  Object.assign(pass.uniforms, {
    stoneDepth: { value: null }, sunSpace: { value: null }, shadowReady: { value: 0 },
    ...sea.light, nightLight, currents: sea.capillaries, seconds: sea.time, sun: { value: sun },
    observer: { value: camera.matrixWorld }, projector: { value: camera.projectionMatrixInverse },
  });
  const sediment = silt(pass.uniforms, mobile);
  root.add(sediment);
  return {
    pass, root,
    refresh(lamp, shadows) {
      const { position } = camera;
      if (camera.userData.quality?.water === 0) pass.field.setSize(1, 1);
      root.visible = position.y < .31;
      pass.enabled = root.visible;
      sediment.visible = position.y < 0 && nightLight.value < .98;
      if (!root.visible && !root.userData.throughSurface) return;
      if (pass.enabled) {
        const { movingSun, sunBlend, solarAtlas, sunPitch } = shadows;
        const u = pass.uniforms;
        const shared = { movingSun, sunBlend, solarAtlas, sunPitch };
        Object.assign(u, shared);
        Object.assign(sediment.material.uniforms, shared);
        u.stoneDepth.value = lamp.shadow.map?.texture ?? null;
        u.shadowReady.value = Number(Boolean(u.stoneDepth.value));
        u.sunSpace.value = lamp.shadow.matrix;
      }
      const minimum = waterDetail(camera) === 0;
      bed(position, !pass.enabled && minimum, pass.enabled && !minimum);
      pass.uniforms.depths.value = ao.beautyRenderTarget.depthTexture;
    },
  };
}
