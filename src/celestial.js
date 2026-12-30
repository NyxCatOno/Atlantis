import * as THREE from 'three';
import { solarBeam } from './day.js';
import { sceneTexture } from './sceneTextures.js';
import skyField from './skyField.js';

// 在遠裁切面上依相機光線著色，保留天空深度為 1，讓山稜、建築和透空葉隙遮住天體。
// 從本次繪製的投影矩陣取光線，包含水面鏡像與子像素取樣的偏移。
const vertexShader = `
varying vec3 bearing;
void main() {
  vec2 slope = (position.xy + projectionMatrix[2].xy)
    / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  bearing = vec3(slope,-1.) * mat3(viewMatrix);
  gl_Position = vec4(position.xy,1.,1.);
}
`;

const fragmentShader = `
varying vec3 bearing;
uniform sampler2D lunarMap, cloudMap, weather;
uniform mat3 sidereal;
uniform vec3 sunRay, moonRay;
uniform vec3 solarTint;
uniform float darkness, daylight, twilight, seconds;
const float PI = 3.14159265;
const float radiusSun = .00465;
const float radiusMoon = .00456;

vec3 randomPoint(vec2 p) {
  vec3 h = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
  h += dot(h,h.yzx + 33.33);
  return fract((h.xxy+h.yzz)*h.zyx);
}

// 三組投影面避免天極附近的星點被拉長。星空隨天球轉動，亮星有微弱閃爍。
vec3 stars(vec3 d, float pixel) {
  vec3 q = abs(d);
  float longest = max(q.x,max(q.y,q.z));
  vec3 axis = d / longest;
  vec2 cell = axis.xy;
  float base = sign(axis.z)*121.;
  if (q.x == longest) {
    cell = axis.yz;
    base = sign(axis.x)*361.;
  } else if (q.y == longest) {
    cell = axis.zx;
    base = sign(axis.y)*602.;
  }
  vec2 grid = cell*87.;
  vec3 seed = randomPoint(floor(grid)+base);
  vec2 offset = fract(grid) - (.17+.66*seed.xy);
  float limit = min(.19,max(.007,pixel*61./longest));
  float r = dot(offset,offset)/(limit*limit);
  float energy = smoothstep(.90,1.,seed.z);
  energy *= .072 + 1.86*pow(energy,12.);
  float flicker = .94 + .06*sin(seconds*1.66 + seed.x*51.);
  float strength = (exp(-1.34*r) + .019*exp(-.3*r))*energy*flicker;
  return mix(vec3(.66,.81,1.),vec3(1.,.84,.58),seed.y*seed.y) * strength;
}

// 近側中央經線為 0°，北極朝上。以球面法線取樣 LROC 月海，明暗界線隨日月夾角改變。
vec3 moon(vec3 d, float distanceMoon, float pixel, vec3 sky, float sight) {
  vec3 right = normalize(cross(moonRay,vec3(0.,1.,0.)) + vec3(1.e-6,0.,0.));
  vec3 north = cross(right,moonRay);
  vec2 uv = vec2(dot(d,right),dot(d,north))/radiusMoon;
  float z = sqrt(max(.0,1.-dot(uv,uv)));
  vec3 normal = uv.x*right + uv.y*north - z*moonRay;
  vec2 surface = .5+vec2(atan(uv.x,max(.0001,z))*.5, asin(clamp(uv.y,-1.,1.)))/PI;
  vec3 albedo = texture2D(lunarMap,surface).rgb;
  float phase = clamp(dot(sunRay,normal),.0,1.);
  float value = .013 + 2.78*pow(phase,.56);
  vec3 air = mix(vec3(1.29,.76,.39),vec3(.93,.99,1.14),smoothstep(.005,.21,d.y));
  float edge = smoothstep(-.54,.54,(radiusMoon - distanceMoon)/pixel);
  return mix(sky,albedo * value * air + sky * .78,edge*sight);
}

void main() {
  #ifdef HEMISPHERE
    float azimuth = PI*bearing.x;
    float level = bearing.y*.5+.5;
    float radius = sqrt(max(.0,1.-level*level));
    vec3 d = vec3(radius*cos(azimuth),level,radius*sin(azimuth));
  #else
    vec3 d = normalize(bearing);
  #endif
  float pixel = max(length(dFdx(d)),length(dFdy(d)));
  float height = max(0.,d.y);
  float horizon = exp(-height*6.5);
  float distanceSun = length(d-sunRay);
  float distanceMoon = length(d-moonRay);
  float visible = smoothstep(-.018,.022,d.y);
  float facing = max(0.,dot(d,sunRay));
  float warm = facing*facing*facing;

  // 晴天全景的固定太陽只用來提取雲層濃淡，日輪和散射由當前光線重建。
  vec2 coord = vec2(atan(d.z,d.x)*.5, asin(clamp(d.y,-1.,1.)))/PI + .5;
  coord.x = fract(coord.x-.006*sin(seconds*.05236));
  vec3 scan = texture2D(weather,coord).rgb;
  vec2 skyUV = d.xz / (1.51 + height) + vec2(.41,.33);
  float veil = texture2D(cloudMap,skyUV).r;
  float lace = texture2D(cloudMap,skyUV*2.75+.13).r;
  float thickness = smoothstep(.05,.63,scan.r - .18*horizon);
  vec2 windUV = skyUV + .025*vec2(veil,lace);
  float curl = texture2D(cloudMap,windUV*5.37).r;
  float clouds = smoothstep(.5,1.22,thickness*.88 + .35*veil + .15*lace + .105*curl);
  clouds *= smoothstep(-.03,.11,d.y);
  float transmission = 1.-clouds*.84;

  // 天頂至海平面的光程變化。背日方以藍天為主，迎日才有白亮的散射暈。
  float airMass = exp(-height*3.8);
  float phase = dot(d,sunRay);
  float rayleigh = .91+.26*phase*phase;
  vec3 zenith = vec3(.026,.112,.303)*rayleigh;
  vec3 clear = mix(zenith,vec3(.29,.467,.693),airMass);
  clear = mix(clear,vec3(.529,.636,.732),exp(-height*14.));
  float forward = pow(facing,5.);
  clear += vec3(.37,.389,.392)*forward*(.76+.46*airMass);
  clear += vec3(.28,.251,.211)*pow(facing,32.);

  vec3 lit = mix(vec3(.34,.408,.55),vec3(1.57,1.65,1.76),clamp(veil*.47+.39*scan.r+.13*lace,0.,1.));
  // 將日光投向全景圖的局部經緯線。迎光的薄邊和厚雲下方取自同一片雲，
  // 水面反射與直接仰望沿用相同的透光率，天頂附近逐漸收斂。
  float latitude = max(.02,dot(d.xz,d.xz));
  vec2 tangent = vec2(.5*(d.x*sunRay.z-d.z*sunRay.x)/latitude,
    (sunRay.y-d.y*phase)*inversesqrt(latitude));
  vec2 reach = tangent*(.006/PI);
  float lip = texture2D(weather,vec2(fract(coord.x+reach.x),coord.y+reach.y)).r;
  float body = texture2D(weather,vec2(fract(coord.x+4.7*reach.x),coord.y+4.7*reach.y)).r;
  float cover = smoothstep(.07,.55,.57*lip+.43*body-.18*horizon);
  float rimLight = smoothstep(.016,.31,scan.r-.66*lip-.34*body);
  float sunlit = .86+.52*warm+.23*rimLight;
  lit *= mix(vec3(1.09,1.06,1.),vec3(.59,.68,.79),cover*thickness)*sunlit;
  lit += vec3(1.,.924,.81)*rimLight*(.17+.75*forward);
  lit += vec3(.21,.29,.41)*max(.0,veil-lace)*thickness;
  vec3 blue = mix(clear,lit,clouds);
  // 日落時，低空積雲背光處偏冷，朝日的一緣仍接得到斜射光。
  // 兩層薄雲投影到不同高度，雲底越靠近地平線，透視壓縮越明顯。
  float lowSun = smoothstep(.035,.86,twilight);
  float bank = 0.;
  float wisps = 0.;
  float litEdge = 0.;
  if (twilight + darkness > .001) {
    vec2 plane = d.xz / (.22 + height);
    vec2 wind = vec2(seconds*.00029,seconds*.00007);
    vec2 band = vec2(.24,.36) + wind + plane*.183;
    float large = texture2D(cloudMap,band).r;
    float fine = texture2D(cloudMap,band*3.1+vec2(.042,.13)).r;
    float billow = .65*large + .23*fine + .12*lace;
    bank = smoothstep(.49,.84,billow) * smoothstep(.005,.14,height);
    vec2 shift = .009*sunRay.xz;
    float sunward = texture2D(cloudMap,band+shift).r;
    litEdge = clamp((large-sunward)*1.85+.19-.2*bank,0.,1.);
    vec2 highUV = vec2(.29,.63) + (plane + vec2(.064*large,.018*fine))*vec2(.54,.142)-wind;
    float cirrus = texture2D(cloudMap,highUV).r;
    float flecks = texture2D(cloudMap,highUV*2.4+wind*.23).r;
    wisps = smoothstep(.33,.83,.78*cirrus+.22*flecks)*smoothstep(.04,.28,height);
    transmission *= 1.-(.62*bank+.12*wisps)*max(lowSun,darkness);
  }
  vec3 high = mix(vec3(.105,.188,.339),vec3(.021,.058,.136),height);
  vec3 low = mix(vec3(.368,.233,.207),vec3(1.27,.363,.082),warm);
  float lower = exp(-height*6.3);
  vec3 sunset = mix(high,low,lower);
  sunset += vec3(.235,.076,.044)*warm*exp(-pow(abs(height-.17)*6.,2.));
  float ring = exp(-distanceSun*6.3);
  vec3 rim = vec3(1.36,.47,.109) * (.25+.75*warm) * (.38 + .96*ring);
  vec3 shade = mix(vec3(.061,.073,.112),vec3(.19,.103,.092),lower);
  float thick = clamp(.84*bank+.38*clouds*(1.-lowSun),0.,1.);
  sunset += (.093 + .185*warm)*vec3(1.,.57,.421)*wisps;
  sunset = mix(sunset,shade+rim*(litEdge+.3*veil),thick);
  sunset += vec3(.69,.216,.046)*ring;
  float silverRim = exp(-distanceMoon*3.5);
  vec3 night = mix(vec3(.0025,.0055,.012),vec3(.018,.027,.047),horizon);
  if (darkness > .001) {
    vec3 firmament = sidereal*d;
    float lat = dot(firmament,vec3(.59,.267,-.76));
    vec2 mist = firmament.xy*.48+firmament.z*vec2(.37,.22);
    float dust = texture2D(cloudMap,mist).r*texture2D(cloudMap,mist*4.91).r;
    float belt = exp(-abs(lat+.062*dust)*11.4);
    float sight = smoothstep(.016,.28,d.y)*pow(transmission,2.);
    night += sight*(stars(firmament,pixel)*darkness + vec3(.026,.026,.038)*dust*belt);
    float moonHigh = smoothstep(-.03,.17,moonRay.y);
    vec3 silverEdge = vec3(.11,.168,.238) * silverRim * moonHigh;
    night += silverEdge * (.49+.34*wisps);
    vec3 grey = vec3(.009,.016,.027)*(.57+veil) + silverEdge * (.42+litEdge);
    night = mix(night,grey,thick);
    night += .014*vec3(1.,.59,.36)*exp(-height*13.);

  }
  float setting = smoothstep(.05,.72,twilight);
  vec3 sky = mix(blue,sunset,mix(twilight,1.,setting))*(.156+.844*daylight);
  sky = mix(sky,night,darkness);
  #ifdef HEMISPHERE
    // The sea integrates the solar and lunar discs with its own roughness.
    // A second, undersampled copy in the field would sparkle between texels.
    gl_FragColor = vec4(sky,transmission);
  #else
  float disk = smoothstep(-.54,.54,(radiusSun-distanceSun)/pixel);
  float air = smoothstep(.063,.36,sunRay.y);
  vec3 sunlight = mix(solarTint,vec3(1.,.92,.78),.13+.19*air);
  // Forward scattering in the sky is independent of optical glare.
  // Darken the limb of the solar disc without enlarging its radius.
  float mu = sqrt(max(0.,1.-pow(distanceSun/radiusSun,2.)));
  float aureole = .155*exp(-distanceSun*5.) + .66*exp(-distanceSun*26.)
    + 2.95*exp(-distanceSun*103.);
  aureole *= 1.-.29*lowSun;
  sky += sunlight * (disk*(.51+.49*mu)*(23.+74.*air)+aureole) * visible
    * smoothstep(-.061,.001,sunRay.y)*transmission;
  float silver = visible*smoothstep(-.053,.031,moonRay.y)*transmission;
  sky += silver*vec3(.71,.814,1.04)*(.006+.994*darkness)*
    (.017*exp(-distanceMoon*6.)+.18*exp(-distanceMoon*46.)+.36*exp(-distanceMoon*172.));
  if (distanceMoon < radiusMoon + pixel) {
    sky = moon(d,distanceMoon,pixel,sky,silver*(.16+.84*max(darkness,twilight)));
  }
  gl_FragColor = vec4(sky,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #endif
}
`;

export default function celestial(scene, clouds) {
  const lunarMap = typeof Image === 'undefined' ? null
    : sceneTexture('./textures/lroc_color_2k.jpg');
  if (lunarMap) lunarMap.colorSpace = THREE.SRGBColorSpace;
  const axis = new THREE.Vector3(0, .61566, -.78801).normalize();
  const rotation = new THREE.Matrix4();
  const uniforms = {
    lunarMap: { value: lunarMap },
    cloudMap: { value: clouds },
    weather: { value: null },
    sidereal: { value: new THREE.Matrix3() },
    sunRay: { value: new THREE.Vector3() },
    moonRay: { value: new THREE.Vector3() },
    solarTint: { value: new THREE.Color() },
    seconds: { value: 0 },
    darkness: { value: 0 },
    daylight: { value: 1 },
    twilight: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, depthWrite: false, depthFunc: THREE.LessEqualDepth,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  sky.name = 'Οὐρανός';
  sky.frustumCulled = false;
  sky.renderOrder = 9000;
  sky.matrixAutoUpdate = false;
  sky.userData.dynamic = true;
  scene.add(sky);
  const field = skyField(uniforms, fragmentShader);
  function update(seconds, cycle) {
    uniforms.weather.value = scene.environment || scene.background;
    uniforms.darkness.value = cycle.night;
    uniforms.daylight.value = cycle.daylight;
    uniforms.twilight.value = cycle.dusk;
    uniforms.seconds.value = seconds;
    uniforms.sunRay.value.copy(cycle.sun).normalize();
    solarBeam(cycle.sun.y, uniforms.solarTint.value);
    uniforms.moonRay.value.copy(cycle.moon).normalize();
    rotation.makeRotationAxis(axis, cycle.hour * Math.PI / 12);
    uniforms.sidereal.value.setFromMatrix4(rotation);
  }
  return { update, field };
}
