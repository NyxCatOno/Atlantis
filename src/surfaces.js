import { ashlarCourses } from './ashlar.js';
import { harborFinish } from './harborGround.js';
import { cuttingPlane, craftFunctions, handFinish } from './workshop.js';
import { porticoReflection } from './portico.js';
import { transport } from './radiance.js';
import { templeTransport } from './templeOcclusion.js';

export const vary = `
varying vec3 vStone;
varying vec3 vFace;
varying vec4 vMargin;
varying float vBreak;
varying vec3 vSalt;
varying vec4 vStock;
// 既有專用材質共用固定工藝編碼，讓編譯器移除永遠不會進入的工藝分支。
#if defined(STREET_PAVING) || defined(HIPPODROME_SAND)
  const float craft = 0.;
#elif defined(BONDED_ASHLAR)
  const float craft = 1.;
#elif defined(PORTICO_SILVER)
  const float craft = 14.;
#else
  uniform float craft;
#endif
`;

export const vertex = `
  vec4 stonePos = vec4(transformed, 1.);
  vMargin = vec4(2.);
  vBreak = max(0.,-uv.x-3.);
  vSalt = vec3(0.);
  vStock = vec4(0.);
  #ifdef USE_BATCHING
    mat4 instanceMatrix = batchingMatrix;
  #endif
  #if defined(USE_INSTANCING) || defined(USE_BATCHING)
    stonePos = instanceMatrix * stonePos;
    vec3 size = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),
      length(instanceMatrix[2].xyz));
    if (all(equal(abs(position),vec3(.5)))) {
      vec2 lengths = abs(normal.x) > .5 ? size.zy : abs(normal.y) > .5 ? size.xz : size.xy;
      vMargin = vec4(uv * lengths, (1.-uv)*lengths);
    }
    ${cuttingPlane}
    vec3 seed = instanceMatrix[3].xyz;
    vSalt = vec3(fract(seed.x*.721 + seed.y*.175),fract(seed.z*.393 + seed.x*.258),
                 seed.y - size.y * .5);
  #endif
  vStone = (modelMatrix * stonePos).xyz;
  vFace = inverseTransformDirection(transformedNormal, viewMatrix);
`;

export const functions = `
${craftFunctions}
${ashlarCourses}
uniform bool bonded;
uniform samplerCube vault;
uniform float vaultActive;
uniform float tidalClock;
uniform float keyPower;
uniform sampler2D capillaries;
uniform sampler2D stoneGrain;
uniform sampler2D weather;
uniform vec3 substrate;
uniform sampler2D cavities;
uniform float silverTime;
uniform sampler2D displacement;
uniform vec4 finish;
uniform vec4 surface;
vec3 projectStone(sampler2D tex,vec3 p,vec3 weights) {
  if(weights.y>.995) return texture2D(tex,p.xz).rgb;
  if(weights.x>.995) return texture2D(tex,p.zy).rgb;
  if(weights.z>.995) return texture2D(tex,p.xy).rgb;
  return texture2D(tex,p.zy).rgb*weights.x + texture2D(tex,p.xz).rgb*weights.y
       + texture2D(tex,p.xy).rgb*weights.z;
}
// 對近處的石縫做有遮擋的視差，遠處用原有 mip 層，移動時不會產生斷面。
vec2 recess(vec2 uv, vec3 viewDir, float fade) {
  vec2 du = dFdx(uv);
  vec2 dv = dFdy(uv);
  vec2 parallax = viewDir.xz / max(.31,abs(viewDir.y)) * surface.x * fade;
  vec2 shift = parallax/8.;
  vec2 hit = uv + parallax*.415;
  float depth = 0.;
  float delta = 0.;
  float lastDelta = 0.;
  for(int k=0;k<9;k++) {
    float h = textureGrad(displacement,hit,du,dv).r;
    delta = clamp((.5-h)*1.72 + .5,0.,1.)-depth;
    if (delta<=0.) break;
    lastDelta = delta;
    depth += .125;
    hit -= shift;
  }
  return hit + shift * clamp(-delta/max(.001,lastDelta-delta),0.,1.);
}
vec3 addRelief(vec3 n,vec3 point,float height,float strength) {
  vec3 dx = dFdx(point);
  vec3 dy = dFdy(point);
  vec3 tangent = cross(dy,n);
  vec3 bitangent = cross(n,dx);
  float det = dot(dx,tangent);
  vec3 slope = tangent * dFdx(height) + bitangent * dFdy(height);
  return normalize(n - strength * sign(det) * slope/max(abs(det),.000000001));
}
`;

export const fragment = `
  vec3 f = dot(vFace,vFace)>.00001 ? normalize(vFace) : vec3(0.,1.,0.);
  vec3 w = pow(abs(f),vec3(7.));
  w /= dot(w,vec3(1.));
  vec3 toEye = cameraPosition-vStone;
  float range = length(toEye);
  float proximity = 1.-smoothstep(3.5,18.,range);
  float closeUp = 1.-smoothstep(10.,40.,range);
  vec3 p = vStone * finish.x;
  vec2 local = vStone.xz + vStone.yy * vec2(.461,.395);
  vec2 plane = vStone.zy*w.x + vStone.xz*w.y + vStone.xy*w.z;
  float dust = texture2D(weather, local*.029).r;
  float speck = texture2D(weather, plane*.256 + vSalt.xy).g;
  vec4 localSky = streetSky(vStone,f);
  float cover = localSky.x;
  float edge = min(min(vMargin.x,vMargin.y),min(vMargin.z,vMargin.w));
  float roundEdge = .019 + .018 * speck;
  float lip = max(0.,1. - edge / roundEdge);
  float bottom = 1.-smoothstep(.06,1.28,vStone.y - vSalt.z + dust*.4 - speck*.28);
  // 每件石材或木件有獨立的截取位置，地面維持連續的紋理。
  #ifdef STREET_PAVING
  if(surface.x > 0. && w.y>.98 && closeUp>.01) p.xz = recess(p.xz,toEye/range,closeUp);
  // 石板的一條接縫小於像素後，同一塊掃描的明暗仍會每隔數公尺重複。
  // 依實際投影寬度同時收斂顏色、凹陷、粗糙度和法線，保留港區與商路的分布。
  float pixelSpan = max(length(dFdx(vStone.xz)),length(dFdy(vStone.xz)));
  float farPaving = smoothstep(.085,.43,pixelSpan)*smoothstep(46.,162.,range)*w.y;
  #else
  p += vSalt.xyx * vec3(.83,.66,.57);
  #endif
  bool flatCut = vStock.z>.9999;
  vec2 cutTex = vStock.xy*finish.x + vSalt.xy;
  #ifdef STONE_CRAFT
  if (craft == 4.) cutTex *= vec2(1.27,.87);
  #endif
  vec2 uncut = cutTex;
  vec2 bedDX = dFdx(cutTex), bedDY = dFdy(cutTex);
  vec3 albedo;
  #ifdef BONDED_ASHLAR
  bool course = bonded && flatCut && w.y<.01;
  if (course) {
    vec3 laid = laidStone(cutTex, abs(bedDX)+abs(bedDY));
    cutTex = laid.xy;
    albedo = textureGrad(map,cutTex,bedDX,bedDY).rgb*laid.z;
  } else {
    albedo = flatCut ? texture2D(map,cutTex).rgb : projectStone(map,p,w);
  }
  #else
  albedo = flatCut ? texture2D(map,cutTex).rgb : projectStone(map,p,w);
  #endif
  #ifdef STREET_PAVING
  if (farPaving > .001) {
    vec3 average = textureLod(map,vec2(.5),12.).rgb;
    albedo = mix(albedo,average*clamp(.88+.86*dust,.85,1.18),farPaving);
  }
  #endif
  float value = dot(albedo,vec3(.30,.54,.16))*finish.y;
  vec3 stained = mix(vec3(value),albedo*finish.y,.23);
  diffuseColor.rgb *= mix(vec3(1.),clamp(stained,.065,2.24),finish.z);
  float ground = .56*smoothstep(1510.,1754.,length(vStone.xz) + dust*35.);
  diffuseColor.rgb *= 1. - ground*vec3(.52,.42,.71);
  float wetness = 1.-smoothstep(.15,2.15,vStone.y+value*.3);
  diffuseColor.rgb *= mix(vec3(1.),vec3(.26,.36,.32),wetness);
  // 立面雨痕、礦物脈紋、牆根反濺與磨掉顏料的邊角。
  float flow = texture2D(weather,vec2((vStone.x+vStone.z)*.28,vStone.y*.031)+vSalt.xy).r;
  float salt = clamp(.48 + (dust-.18)*1.2 + (speck-.16)*1.9 + (flow-.16)*.82,0.,1.);
  float wear = smoothstep(.54,.92,salt+lip*.47)*surface.w;
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.41,.306,.194)*(.74+speck),wear);
  diffuseColor.rgb *= clamp(.89 + (dust-.14)*.84 + speck*.61,.61,1.21);
  float baseDirt = max(bottom,1.-smoothstep(.03,1.9,abs(vStone.y-12.)-.35*salt));
  diffuseColor.rgb *= 1. - (1.-w.y)*baseDirt*(.21 + .34*salt);
  diffuseColor.rgb *= 1. - (.7-dust)*.27*cover;
  float patina = 0.;
  #ifdef METAL_CRAFT
  if (surface.z>.5) {
    patina = smoothstep(.53,.97,flow*1.18 + bottom*.095 + dust*.61 + (1.-value)*.22);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.054,.156,.122),patina*.68);
  }
  #endif
  vec3 orm = vec3(1.,.74,0.);
  // 銀柱的 cavities 綁定柱廊光照，只供後段的環境反射使用。
  #ifndef PORTICO_SILVER
  if(surface.y>.5) {
    orm = flatCut ? texture2D(cavities,cutTex).rgb : projectStone(cavities,p,w);
    #ifdef STREET_PAVING
      orm = mix(orm,vec3(.966,.77,0.),farPaving);
    #endif
    diffuseColor.rgb *= mix(.36,1.02,orm.r*orm.r);
  }
  #endif
  // 受踩踏的淺色石板與暗色接縫。
  float seam = 0.;
  float chips = 0.;
  float pores = 0.;
  float erosion = 0.;
  if (proximity>.001) {
    // 距離愈近愈能分辨石粒，金屬的擦痕和斑駁的銅綠。
    vec3 fine = projectStone(weather,vStone*2.3 + vSalt.xyx,w);
    vec3 coarse = projectStone(weather,vStone*.78 + vSalt.yxy,w);
    float grain = smoothstep(.065,.317,fine.g);
    float mottled = clamp((coarse.r-.14)*4.+(fine.r-.13)*1.4,.0,1.);
    pores = (grain-.4) * proximity;
    chips = clamp(vBreak * (.66 + grain * .75),0.,1.);
    erosion = smoothstep(.24,.77,coarse.r*2.16+grain*.23-.15);
    #if !defined(METAL_CRAFT) && !defined(PORTICO_SILVER)
    float spall = substrate.x * proximity;
    if (spall>0.) {
      float cavity = (1.-smoothstep(.02,.093,fine.g)) * (.36+.64*erosion);
      diffuseColor.rgb *= 1. + spall * (.16*pores-.41*cavity - .11*erosion);
      diffuseColor.rgb *= 1. - spall * chips * (.33+grain*.24);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.373,.286,.177)*(.67+grain),
        spall*chips*.42*mottled);
    }
    #endif
    #if defined(METAL_CRAFT) || defined(PORTICO_SILVER)
    if (substrate.y>0.) {
      float tarnish = smoothstep(.24,.66,2.12*coarse.g - fine.r*.55 + .29*patina);
      #ifdef METAL_CRAFT
      float oxidized = smoothstep(.62,1.18,mottled+tarnish*.19+.11*salt);
      #endif
      diffuseColor.rgb *= 1.+proximity*(pores*.164-.13*tarnish);
      #ifdef METAL_CRAFT
      if (surface.z>.5) {
        float oxide = oxidized*proximity*.43;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.042,.145,.111)*(.47+grain),oxide);
        patina = max(patina,oxide);
      }
      #endif
    }
    #endif
  }
  ${handFinish}
  #ifdef HIPPODROME_SAND
  if(substrate.z>.5) {
    // 圓跑道的壓實車轍，沿跑道切線拉長，邊沿混入夯土與細礫。
    float radius = length(vStone.xz);
    vec2 t = vec2(atan(vStone.z,vStone.x)*907.,radius);
    float cell = texture2D(weather, vStone.xz*.012).r;
    float soils = texture2D(weather, vStone.xz*.002).g;
    float bed = texture2D(weather, t*vec2(.011,.11)).r;
    float rake = texture2D(weather, t*vec2(.024,.68)).r;
    float drift = (cell-.14)*1.24 + .46*sin(t.x*.009) + .27*sin(t.x*.082);
    float lane = t.y + .5*drift;
    // 十二條實際競速路線。兩道輪緣壓痕遇到舊車轍和鬆沙，邊緣時斷時續。
    float lane1 = min(abs(lane-858.),abs(lane-862.));
    float lane2 = min(abs(lane-867.),abs(lane-873.));
    float lane3 = abs(lane - (881.+7.*clamp(floor((lane-877.5)/7.),0.,6.)));
    float offset = min(min(lane1,lane2),min(lane3,abs(lane-928.)));
    float rut = abs(offset-.787);
    float footprint = min(fwidth(lane),2.5);
    float track = (1.-smoothstep(.036,.17+.44*footprint,rut))/(1.+footprint*1.24);
    float curb = smoothstep(24.,49.,abs(lane-900.)+11.*cell);
    float dustPath = 1.-smoothstep(2.,6.,abs(lane-872.));
    float scuff = clamp(.62+.98*bed +.58*rake+1.1*cell-.17*track-.15*curb-.16*dustPath,.39,1.4);
    diffuseColor.rgb *= vec3(.79,.78,.72)*scuff * (.61+soils*1.66);
    float rutNoise = (texture2D(weather,t*vec2(.002,.044)).r-.11)*2.24;
    float rolled = sin(radius*.446+drift*.3)*.064+sin(radius*1.63+.23*drift)*.061;
    float shoulder = smoothstep(29.,42.,abs(lane-900.));
    // 遠處以多層砂土取代整幅重複的沙地掃描。
    float farSand = smoothstep(52.,380.,range);
    float wornPath = .22*smoothstep(.03,.14,bed)+.12*sin(.372*radius+drift*.51);
    float rutBands = smoothstep(.36,.64,rake + .062*rolled + .19*bed);
    vec3 soilColor = vec3(.418,.23,.097) * (.47+.74*cell + 1.34*bed + wornPath - .18*rutBands);
    soilColor *= 1.-.16*smoothstep(34.,40.,abs(lane-900.));
    diffuseColor.rgb = mix(diffuseColor.rgb,soilColor,.92*farSand);
    diffuseColor.rgb *= clamp(.91+rutNoise+rolled-.22*shoulder,.44,1.26);
    float scoured = .57+.17*sin(t.x*.031+lane*.69)+.18*sin(t.x*.076-lane*.53)+.14*cos(t.x*.123+lane*.21);
    float wear = (1.-smoothstep(.44,2.08+.5*footprint,offset))*scoured;
    float grit = clamp(.43+1.72*cell+1.4*bed,.42,1.);
    diffuseColor.rgb *= 1.-(.28*track+.245*wear)*grit;
    diffuseColor.rgb *= 1.+.056*smoothstep(.99,1.78,offset);
    float verge = smoothstep(931.,936.,lane) + (1.-smoothstep(851.,856.,lane));
    diffuseColor.rgb *= mix(vec3(1.),vec3(.64,.64,.55),verge);
    float worn = abs(lane-936.1);
    diffuseColor.rgb *= 1.+.41*(1.-smoothstep(1.,2.,worn));
    diffuseColor.rgb *= mix(vec3(1.),vec3(.61,.70,.57),curb*smoothstep(.13,.27,bed));
  }
  #endif
  #ifdef STREET_PAVING
  if(surface.x>0.) {
    float h = texture2D(displacement,p.xz).r;
    float grime = mix(smoothstep(.04,.48,.52-h),.09,farPaving);
    diffuseColor.rgb *= (.8 + .19*value + .16*salt) * (1.-.48*grime);
    diffuseColor.rgb *= mix(vec3(.82,.81,.78),vec3(1.08,1.,.93),smoothstep(.09,.24,dust));
  }
  #endif
  ${harborFinish}
  #ifdef STONE_CRAFT
  if (surface.z<-.5 && w.y>.9 && abs(vStone.y-51.)<.12 && abs(vStone.x)>4.99) {
    vec2 coord = vStone.xz/vec2(1.52,1.04);
    coord.x += .5 * mod(floor(coord.y),2.);
    vec2 border = .5-abs(fract(coord)-.5);
    seam = 1.-smoothstep(.001,.005+fwidth(coord.x)*.4,min(border.x,border.y));
    diffuseColor.rgb *= (1.-seam*.56)*(.81+.21*fract(dot(floor(coord),vec2(.738,.637))));
  }
  #endif
`;

export const relief = `
  vec3 bumpWorld;
  vec2 by;
  if (flatCut) {
    vec2 cutN = textureGrad(normalMap,cutTex,bedDX,bedDY).rg*2.-1.;
    bumpWorld = sawnNormal(vStone,uncut,f,cutN);
    by = bumpWorld.xz;
  } else {
    vec2 bx = w.x>.001 ? texture2D(normalMap,p.zy).rg*2.-1. : vec2(0.);
    by = w.y>.001 ? texture2D(normalMap,p.xz).rg*2.-1. : vec2(0.);
    vec2 bz = w.z>.001 ? texture2D(normalMap,p.xy).rg*2.-1. : vec2(0.);
    bumpWorld = vec3(0.,bx.y,bx.x)*w.x + vec3(by.x,0.,by.y)*w.y + vec3(bz,0.)*w.z;
  }
  // 紋理座標的導數仍跨越距離界線。只有微凹凸權重非零時才讀取石粒。
  vec2 gritUv = plane*1.37 + vSalt.xy;
  vec2 grainX = dFdx(gritUv), grainY = dFdy(gritUv);
  vec3 detail = vec3(0.);
  if (closeUp > 0.) {
    vec2 micro = (substrate.z < -.5 ? textureGrad(normalMap,gritUv,grainX,grainY).rg
      : textureGrad(stoneGrain,gritUv,grainX,grainY).rg)*2.-1.;
    detail = vec3(0.,micro.y,micro.x)*w.x + vec3(micro.x,0.,micro.y)*w.y
      + vec3(micro,0.)*w.z;
  }
  vec3 bevelN = addRelief(f,vStone,-roundEdge*.38*lip*lip - .004*seam + finishHeight,closeUp);
  float rough = substrate.x*(1.+chips*1.56);
  float raised = -.00046*pores - .0014*erosion - .0011*chips;
  bevelN = addRelief(bevelN,vStone,raised,proximity*(rough+substrate.y*.35));
  float flank = 1. + chips * proximity;
  vec3 relief = bumpWorld * finish.w + detail*(.18*closeUp*min(1.,finish.w*1.8));
  #ifdef STREET_PAVING
    relief *= 1.-farPaving;
  #endif
  normal = normalize(mat3(viewMatrix) * (bevelN + relief*flank));
  #ifdef STREET_PAVING
  float polish = surface.x>0. ? .204*clamp(.67 + (dust-.13)*2. - cover*.37,0.,1.) : 0.;
  #else
  float polish = 0.;
  #endif
  roughnessFactor = clamp(roughnessFactor + nearCraft*finishRoughness + (.98-value)*.133 - wetness*.14
    + (orm.g-.74)*.52 - polish + (salt-.54)*.18 - .14*lip + proximity*(.22*chips+.16*pores+.08*substrate.y*erosion),.11,.99);
  #ifdef STREET_PAVING
    // Unresolved stone faces redistribute the specular lobe. The
    // vanished relief must not leave a flat white stripe facing the sun.
    float spread = farPaving*(.37+.09*smoothstep(.05,.28,dust));
    roughnessFactor = min(.98,sqrt(roughnessFactor*roughnessFactor+spread+.038*(1.-wetness)));
  #endif
  metalnessFactor *= 1.-clamp(patina*.88+wear*.5,0.,.88);
`;

export const illumination = `
  #ifdef STREET_PAVING
    // A glancing highlight on dry, worn limestone retains the aggregate
    // below it. Compress the hot core in linear RGB, keeping the sun hue.
    vec3 glare = reflectedLight.directSpecular;
    float peak = max(glare.r,max(glare.g,glare.b));
    float grainLimit = (.41+.74*clamp(value,.0,1.))*(1.-wetness);
    reflectedLight.directSpecular *= 1./(1.+grainLimit*max(.0,peak-.29));
  #endif
  // 近岸波紋把日照反射上碼頭和橋墩，離水愈高，反光愈散。
  if (vStone.y < 4.5 && range < 66.) {
    vec2 q = vStone.xz + vStone.y*(f.xz*.51+vec2(.67,.41));
    vec2 swirl = texture2D(capillaries,q/17.+tidalClock*.007).rg-.5;
    float a = texture2D(capillaries,q/6.73+swirl*.062+vec2(.016,-.009)*tidalClock).x;
    float b = texture2D(capillaries,q.yx/7.49+swirl*.053+vec2(-.008,.017)*tidalClock).y;
    float streak = pow(1.-abs(a-b),15.);
    float wet = (1.-smoothstep(.12,.49,vStone.y+.23*swirl.y))*(1.-smoothstep(33.,66.,range));
    float beam = (.082+.46*streak)*exp(-max(0.,vStone.y)*.92)*(1.-smoothstep(28.,66.,range));
    beam *= keyPower*(1.-.79*nightLight);
    reflectedLight.indirectDiffuse += vec3(.43,.78,.94)*diffuseColor.rgb*beam;
    reflectedLight.directDiffuse *= 1.-wet*.49;
    reflectedLight.indirectSpecular += vec3(.011,.022,.025)*wet*(.05+.95*keyPower);
  }
  float occlusion = 1.-.721*pow(cover,1.56);
  vec3 spill = mix(vec3(1.),vec3(1.17,.946,.778),cover*.79);
  reflectedLight.indirectDiffuse *= occlusion*spill;
  reflectedLight.indirectSpecular *= mix(1.,occlusion,.84)*spill;
  // 屋頂開口照亮殿門，向殿內逐漸轉為低照度的金色反光。
  float inHall = (1.-smoothstep(13.5,15.,abs(vStone.x))) *
    (1.-smoothstep(34.,37.,abs(vStone.z+21.))) * smoothstep(49.,51.,vStone.y);
  vec3 doorVec = vStone-vec3(0.,57.,14.);
  float skylight = 1./(1.+dot(doorVec,doorVec)*.008);
  float altar = exp(-.010*dot(vStone.xz-vec2(0.,-37.),vStone.xz-vec2(0.,-37.)));
  ${transport}
  ${templeTransport}
  ${porticoReflection}
  reflectedLight.indirectDiffuse += diffuseColor.rgb*localSky.yzw*(1.-inHall);
  float bounce = inHall*(skylight*.225*(1.-.92*nightLight) + altar*.046);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.,.76,.46) * bounce;
  #ifndef HIPPODROME_SAND
  // 內殿高處的側光與金屬屏風的反光。以實際表面法線決定鎏金的明暗。
  if (inHall>.001 && vStone.z < -15.) {
    float ring = inHall*(1.-smoothstep(6.2,11.,abs(vStone.x)))
      *(1.-smoothstep(6.,11.,abs(vStone.z+34.)))*smoothstep(50.,55.,vStone.y);
    if (ring > .001) {
      vec3 key = normalize(vec3(-6.8,67.6,-28.) - vStone);
      vec3 facet = inverseTransformDirection(normal,viewMatrix);
      vec3 vr = reflect(-normalize(toEye),facet);
      float gloss = mix(56.,9.,roughnessFactor);
      float glint = pow(max(0.,dot(vr,key)),gloss);
      float rim = pow(max(0.,dot(vr,normalize(vec3(.75,.22,-.58)))),gloss*.7);
      float nl = max(0.,dot(facet,key));
      vec3 goldTone = material.specularColor;
      vec3 tint = mix(vec3(1.,.87,.68),vec3(1.,.72,.46),nightLight);
      ring *= (.39+.62*alcoveAccess);
      vec3 entrance = normalize(vec3(2.,66.,-22.)-vStone);
      float facing = max(0.,dot(facet,entrance));
      float highlight = pow(max(0.,dot(vr,entrance)),18.);
      float faceLift = smoothstep(57.,64.,vStone.y);
      vec3 fill = vec3(1.,.85,.72)*ring*(.54+.68*faceLift);
      reflectedLight.indirectSpecular += fill*goldTone*(.087*facing+.92*highlight);
      reflectedLight.indirectDiffuse += fill*diffuseColor.rgb*(.023+.113*facing);
      // 銅盾、馬額和眉弓映出對面一對高燈，金屬磨耗使光斑有不同寬窄。
      vec3 leftLamp = normalize(vec3(-6.85,62.2,-21.)-vStone);
      vec3 rightLamp = normalize(vec3(6.85,62.2,-21.)-vStone);
      float gilded = mix(135.,27.,roughnessFactor);
      float sparks = pow(max(0.,dot(vr,leftLamp)),gilded)*pendantReach.x
        + pow(max(0.,dot(vr,rightLamp)),gilded)*pendantReach.z;
      reflectedLight.indirectSpecular += goldTone*ring*vec3(1.,.88,.67)*sparks*(1.14+1.37*nightLight);
      reflectedLight.indirectSpecular += goldTone*ring*tint
        *(.009+.245*nl+3.48*glint+2.18*rim);
      reflectedLight.indirectDiffuse += diffuseColor.rgb*ring*(.011+.181*nl);
    }
  }
  // 門外的白石台階形成一大片柔光源，照到向內推開的門扇與環扣。
  if (inHall>.01 && vStone.z>1.) {
    vec3 toCourt = vec3(0.,52.1,17.5)-vStone;
    float opening = inHall*smoothstep(1.,9.,vStone.z)/(1.+.021*dot(toCourt,toCourt));
    vec3 l = normalize(toCourt);
    vec3 facet = inverseTransformDirection(normal,viewMatrix);
    float incidence = .22+.78*max(0.,dot(facet,l));
    vec3 sunlight = vec3(1.,.87,.68)*opening*(1.-.97*nightLight);
    reflectedLight.indirectDiffuse += diffuseColor.rgb*sunlight*incidence*1.05;
    vec3 beam = reflect(-normalize(toEye),facet);
    float glint = pow(max(dot(beam,l),0.),mix(13.,3.,roughnessFactor));
    vec3 tint = mix(vec3(.034),material.specularColor,metalnessFactor);
    reflectedLight.indirectSpecular += tint*sunlight*incidence*(.19+2.95*glint);
  }
  #endif
`;
