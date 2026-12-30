import { GLSL3 } from 'three';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { skyCoordinates } from './skyField.js';

// Integrate an exponential density from the eye to the surface. Use the
// midpoint limit for horizontal rays, including those looking out to sea.
const column = `
uniform highp sampler2D viewDepth;
uniform sampler2D atmosphere;
uniform sampler2D radianceField;
uniform mat4 eyeToWorld;
uniform mat4 inverseProjection;
uniform vec3 solarRay;
uniform vec3 beamTint;
uniform float nightLight;
${skyCoordinates}
// A camera can see the scattering sky around the sun even when a column
// blocks the disc. Only the visible fraction of the disc veils the lens.
// Use the same jittered projection and depth as this exposure, never a
// stale visibility query. The solar radius is in radians, not pixels.
vec3 sunVeil(vec2 uv) {
  if (solarRay.y<=0. || eyeToWorld[3].y<.16) return vec3(0.);
  vec3 toSun = solarRay*mat3(eyeToWorld);
  if (toSun.z>=-.04) return vec3(0.);
  vec2 lens = vec2(inverseProjection[0][0],inverseProjection[1][1]);
  vec2 shift = inverseProjection[3].xy;
  vec2 slope = toSun.xy/-toSun.z;
  vec2 center = .5+.5*(slope-shift)/lens;
  float border = min(min(center.x,center.y),min(1.-center.x,1.-center.y));
  if (border<=.0) return vec3(0.);
  vec3 ray = normalize(vec3((uv*2.-1.)*lens+shift,-1.));
  float angle = length(ray-toSun);
  if (angle>.94) return vec3(0.);
  vec2 radius = (.5*.00465/-toSun.z)*sqrt(1.+slope*slope)/lens;
  float visible = step(1.,textureLod(viewDepth,center,0.).r);
  vec2 sampleDir = vec2(1.,0.);
  for (int i=0;i<12;i++) {
    sampleDir = mat2(-.737369,.67549,-.67549,-.737369)*sampleDir;
    vec2 offset = sampleDir*sqrt((float(i)+.65)/12.);
    visible += step(1.,textureLod(viewDepth,center+radius*offset,0.).r);
  }
  if (visible==0.) return vec3(0.);
  float filterSun = textureLod(radianceField,skyUV(solarRay),.0).a;
  float energy = (visible/13.)*filterSun*smoothstep(.0,.072,solarRay.y)
    *smoothstep(.0,.054,border)*(1.-smoothstep(.58,.94,angle));
  float veil = .008/(1.+7.*angle*angle) + .036/(1.+94.*angle*angle);
  float bloom = .146*exp(-23.*angle)+.42*exp(-85.*angle);
  return energy*(veil+bloom)*mix(beamTint,vec3(1.,.85,.69),.18);
}
float meanDensity(float a, float b, float scale) {
  float change = (b-a)/scale;
  if (abs(change)<.005) return exp(-.5*(a+b)/scale);
  return (exp(-a/scale)-exp(-b/scale))/change;
}
vec3 airColumn(vec3 color, vec2 uv) {
  vec3 eye = eyeToWorld[3].xyz;
  float overhead = smoothstep(34.,156.,eye.y);
  if (eye.y<.1) return color;
  float z = texture2D(viewDepth,uv).r;
  if (z >= 1.) return color;
  vec4 vp = inverseProjection*vec4(uv*2.-1.,z*2.-1.,1.);
  vec3 ray = mat3(eyeToWorld)*(vp.xyz/vp.w);
  float path = length(ray);
  // The far end of the canal is visible even from street height. Leave
  // nearby stonework and interiors to the local scattering pass.
  float reach = max(overhead,.76*smoothstep(94.,625.,path));
  if (reach<.001) return color;
  vec3 ground = eye+ray;
  vec3 dir = ray/path;
  float run = length(ray.xz);
  float forward = max(.0,dot(dir,solarRay));
  float lowSun = 1.-smoothstep(.045,.44,solarRay.y);
  float day = smoothstep(-.036,.23,solarRay.y);
  float height = max(ground.y,0.);
  float mist = meanDensity(eye.y,height,374.);
  float air = meanDensity(eye.y,height,4560.);
  // Sample the same broken cloud deck from the ground and from the
  // densest part of the slant path. Shadowed air scatters less sunlight.
  vec2 slope = solarRay.xz/max(.40,solarRay.y);
  vec2 projected = (ground.xz+max(.0,872.-height)*slope)/8530.;
  vec2 lower = mat2(.759,.651,-.651,.759)*projected;
  float billow = texture2D(atmosphere,lower*.44+.39,1.).r;
  vec2 plane = projected*.87+.35+billow*.038;
  float cloud = texture2D(atmosphere,plane,1.25+lowSun).r;
  float shadow = smoothstep(.472,.78,billow*.45+cloud*.55);
  float deck = 1.-smoothstep(501.,882.,height);
  float direct = day*deck*(1.-.78*smoothstep(3300.,10300.,run));
  float amount = shadow*direct;
  vec3 surface = color*(1.+vec3(.081,.066,.041)*direct-vec3(.573,.466,.327)*amount);
  // Keep a cool diffuse contribution in cloud shadow. Do not extinguish
  // the terrestrial lights after sunset.
  vec2 travel = (ray.xz-ray.y*slope)*(.87/8530.);
  float shade = textureLod(atmosphere,plane-travel*.23,2.65).r;
  float gap = 1.-smoothstep(.38,.72,shade*.67+billow*.33);
  float aerial = smoothstep(167.,1680.,run)*day;
  if (aerial>.001) {
    // Trace across the broken deck, weighting each segment by the
    // mass of low, humid air along it. Avoid projecting cloud shapes
    // onto the ground twice when the eye looks straight down.
    vec2 samplePair = vec2(textureLod(atmosphere,plane-.53*travel,2.9).r,
      textureLod(atmosphere,plane-.84*travel,3.1).r);
    vec2 light = 1.-smoothstep(vec2(.39),vec2(.70),samplePair*.77+.23*billow);
    vec3 mass = exp(-max(vec3(0.),height-ray.y*vec3(.23,.53,.84))/374.);
    mass += .028;
    gap = mix(gap,dot(vec3(gap,light),mass)/dot(mass,vec3(1.)),aerial);
  }
  float coastal = 1.-smoothstep(.0,2.,abs(ground.y));
  float humidity = 1.+.22*coastal+.27*(billow-.5);
  humidity += aerial*(.35+.26*gap)*exp(-height/227.);
  float dust = mist*.000093*humidity;
  float molecules = air*.000018;
  vec3 thickness = path*(vec3(.83,.961,1.12)*dust+vec3(.63,.98,1.6)*molecules);
  vec3 through = exp(-thickness);
  // Use a wide solid angle for the sea horizon. Looking straight down,
  // fade away dependence on azimuth before reaching the pole.
  vec2 horizon = skyUV(vec3(dir.x,.096,dir.z));
  float tilt = smoothstep(.05,.92,-dir.y);
  // 在天空圖上取固定立體角，避免縮放和經度接縫改變霧色。正下方則使用
  // 最小 mip 的半球平均，消除單一方向的日落高光投射在整座城市的現象。
  float level = log2(float(textureSize(radianceField,0).y));
  vec3 dome = textureLod(radianceField,horizon,level-3.2).rgb;
  vec3 zenith = textureLod(radianceField,vec2(.5),level+2.).rgb;
  vec3 sky = mix(dome,zenith,tilt);
  vec3 ambient = mix(vec3(.077,.133,.207),vec3(.009,.014,.025),nightLight);
  vec3 scattered = ambient*.42+sky*mix(.32,.19,nightLight);
  float shaft = (gap-.54)*deck*day*(1.-.47*tilt);
  scattered *= 1.+shaft*(.54+.67*lowSun+.21*aerial);
  vec3 tint = mix(vec3(.22,.27,.31),vec3(.52,.214,.065),lowSun);
  scattered += tint*pow(forward,7.)*(.32+.68*gap)*(1.-nightLight);
  return mix(color,surface*through+scattered*(1.-through),reach);
}
`;

// Apply the optical transfer in linear HDR, before ACES. Reuse the output
// pass and the live depth attachment, without another full-screen buffer.
export default function airColumn(frame, clouds, sky, sun, tint = [1, .928, .827]) {
  const pass = new OutputPass();
  const { viewDepth, eyeToWorld, inverseProjection, nightLight } = frame;
  Object.assign(pass.uniforms, {
    viewDepth, eyeToWorld, inverseProjection, nightLight,
    atmosphere: { value: clouds }, radianceField: { value: sky.texture }, solarRay: { value: sun },
    beamTint: { value: tint },
  });
  // OutputPass 使用 RawShaderMaterial，不會自動補上 WebGL2 的輸入輸出宣告。
  pass.material.glslVersion = GLSL3;
  pass.material.vertexShader = pass.material.vertexShader
    .replaceAll('attribute ', 'in ').replaceAll('varying ', 'out ');
  pass.material.fragmentShader = `out highp vec4 displayColor;
    #define gl_FragColor displayColor
    #define texture2D texture
    ${pass.material.fragmentShader.replaceAll('varying ', 'in ')}`
    .replace('void main()', `${column}\nvoid main()`)
    .replace('gl_FragColor = texture2D( tDiffuse, vUv );',
      '$&\n gl_FragColor.rgb = airColumn(gl_FragColor.rgb, vUv) + sunVeil(vUv);');
  return pass;
}
