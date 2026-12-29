import * as THREE from 'three';
import { netting, tackleColor, deckShade } from './tackleSurface.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { seeded } from './builder.js';
import { sceneTexture } from './sceneTextures.js';
import { auxiliaryDye, vesselVertex, vesselColor, sailCut } from './sailmakers.js';
import { rigVertex } from './sailTrim.js';

// 甲板與配件合併成同一批；材質編號常數亦供片段著色器使用。
export const finish = {
  timber: 0, hull: 1, deck: 2, mast: 3, rope: 4, bronze: 5, clay: 6, iron: 7, eye: 8, handle: 9,
  wale: 10, strake: 11, stopper: 12, blade: 13, net: 14, bob: 15, wicker: 16,
  fishingDeck: 17, cargoDeck: 18, seal: 19,
};

export function isDeck(kind) {
  return kind === finish.deck || kind === finish.fishingDeck || kind === finish.cargoDeck;
}

// 陰影深度與主畫面共用形變，帆桁、四角及側緣維持在繫索的位置。
export const billow = `
  vec4 mastOrigin = vec4(0.,0.,0.,1.);
  #ifdef USE_INSTANCING
    mastOrigin = instanceMatrix * mastOrigin;
  #endif
  // 陣風以世界座標前進。遠近切換或改變陰影鏡頭時，同一艘船還在同一陣風裡。
  float breeze = clock - dot((modelMatrix * mastOrigin).xz, vec2(.077,.112));
  float ribs = 25.132741 * uv.x;
  float panel = uv.y > 1.5 ? 0. : sin(ribs);
  float draft = sin(uv.y * 3.14159265);
  float gust = 1.46 * breeze + 5.29 * uv.x - 2.87 * uv.y;
  float flutter = 2.67 * breeze - 17. * uv.x + 8.1 * uv.y;
  float pressure = .043 * sin(gust) + .015 * sin(flutter);
  // The whole mainsail takes a gust before the individual panels flutter.
  // Its corner ropes, head lashings and rolled cloth remain pinned.
  float mainsail = (1. - step(1.5, uv.x)) * (1. - step(1.5, uv.y));
  float yardYaw = mainsail * sailPlans[int(floor(owner+.5))].x;
  float push = .086 * sin(.83 * breeze + floor(owner+.5)*1.711)
    + .047 * sin(1.71*breeze - .43);
  float span = max(0., 4.*uv.x*(1.-uv.x))*mainsail;
  float deflection = canvasDepth*draft*(panel*panel*pressure + span*push);
  transformed.xz += vec2(yardYaw,sqrt(1.-yardYaw*yardYaw)) * deflection;
`;

function dressRig(source) {
  return rigVertex + source.replace('#include <beginnormal_vertex>', `
    #include <beginnormal_vertex>
    vec3 fitted = position;
    float canvasDepth = setRig(fitted,objectNormal,owner);
  `);
}

function woodScan(channel) {
  const map = sceneTexture(`./textures/rough_wood_${channel}.jpg`);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

const plankVary = 'varying vec4 vShip; varying vec3 vLatch;\n';
const surface = `
  vec3 timber = vShip.xyz;
  float coat = floor(vShip.w+.5);
  bool fishing = coat == ${finish.fishingDeck}.;
  bool laden = coat == ${finish.cargoDeck}.;
  float kind = fishing || laden ? ${finish.deck}. : coat;
  bool tackle = kind == ${finish.net}. || kind == ${finish.bob}. || kind == ${finish.wicker}.;
  bool hullSide = kind == ${finish.hull}. || kind == ${finish.strake}.;
  vec2 fitting = vLatch.xy;
  float level = vLatch.z;
  float ownerTag = floor(vOwner+.5);
  float weathering = fract(ownerTag*.381967+.117);
  vec3 bindingColor = groundPigment(ownerTag);
  // 木料紋路沿板材縱向延伸。每塊舷板沿自身弧長取樣，銜接處留下捻縫與焦油。
  vec2 timberUV = vec2(timber.y + .33 * timber.x, timber.z) * vec2(.92,.34);
  if (hullSide) timberUV = vec2(fitting.y * .186 + vColor.r * 8.7, timber.z * .34);
  if (kind == ${finish.deck}.) timberUV = vec2(timber.z * 1.62 + vColor.r, timber.x * .63);
  bool footboard = kind == ${finish.deck}. && fitting.x < 0.;
  if (footboard) {
    // 依每塊板的鋸面與色差錯開取材，長紋順著橫板走，不跨越相鄰的捻縫。
    timberUV = vec2(timber.z * 1.23 + timber.y * .32, timber.x * .44)
      + fract(vColor.r * vec2(26.19,54.37) + fitting.x * vec2(3.7,1.21));
  }
  if (kind == ${finish.mast}.) timberUV = vec2(fitting.x, timber.y * .36);
  if (kind == ${finish.bob}.) timberUV = fitting*vec2(1.,.19);
  if (kind == ${finish.blade}.) timberUV = vec2(sin(fitting.x*6.2831853)*.31,fitting.y*.47);
  timberUV += vec2(weathering,fract(ownerTag*.1991));
  vec2 washUV = footboard ? timber.zx * vec2(.79,.35) + weathering + fitting.x
    : vec2(timber.z + timber.x, timber.y + .31 * timber.x) * .37;
  vec2 scourUV = footboard ? timberUV * vec2(3.78,1.87) + .37
    : (timber.zy + timber.xx * vec2(.73,.56)) * 2.68;
  float coarse = texture2D(oak, washUV).r;
  float grain = texture2D(oak, timberUV).r;
  float scour = texture2D(oak, scourUV).g;
  // Dried salt and marine growth belong to the timber. The moving wet front
  // follows the three largest swells of the water mesh in world space.
  float waterLevel = level;
  float washLight = 0.;
  if ((hullSide || kind == ${finish.wale}. || kind == ${finish.blade}.) && level < 1.15) {
    vec2 site = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
    float nearHull = 1. - smoothstep(29.,92.,length(site-cameraPosition.xz));
    if (nearHull > 0.) {
      vec3 waves = vec3(dot(site,vec2(.89,-.456)),dot(site,vec2(.69,.724)),
        dot(site,vec2(-.452,.892))) * vec3(.58,.917,1.609)
        - washTime * sqrt(9.81*vec3(.58,.917,1.609)) + vec3(.1,.75,1.82);
      waterLevel -= nearHull * dot(sin(waves),vec3(.115,.063,.031));
      float wavelet = sin(dot(site, vec2(4.1,-3.2)) + 8.7*waterLevel - 3.31*washTime);
      float lens = sin(waves.y*3.+wavelet)+sin(waves.z*1.7+wavelet*.57);
      float glint = pow(max(0.,1.-.66*abs(lens)),3.);
      washLight = nearHull * (1.-smoothstep(.05,1.15,waterLevel))
        * smoothstep(-.44,.013,waterLevel) * (.19+glint+.09*wavelet);
    }
  }
  float wet = 1. - smoothstep(.045,.39,waterLevel + .14 - .47 * coarse + .078 * sin(3.6*timber.z));
  float salt = (1. - smoothstep(.00,.064,abs(timber.y - .38 * coarse - .018))) * scour;
  float gloss = .75 - .38 * wet + .58 * (grain - .39);
  float metal = 0.;
  vec2 chip = (texture2D(normalMap,timberUV).xy * 2. - 1.) * .63;
  float age = clamp((coarse - .39) * 1.83 + (scour - .39) * .92, -.31, .34);
  if (kind == ${finish.bronze}. || kind == ${finish.iron}.) {
    // 銅釘與護舷帶的磨亮處反射天空，凹痕裡保留銅綠。鐵箍的氧化色偏紅。
    bool copper = kind == ${finish.bronze}.;
    float patina = smoothstep(.094,.31,age + .06 * sin(timber.z * 4.6));
    vec3 oxide = copper ? vec3(.041,.108,.076) : vec3(.125,.043,.021);
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.22 - age), oxide, patina * .78);
    metal = .88 - .57 * patina;
    gloss = .28 + .37 * patina;
    chip *= .29;
  } else if (kind == ${finish.rope}.) {
    // 以索長及圓周角計算三股搓繩。單股短於像素時只保留明暗平均值。
    float twist = fitting.x * 34. - fitting.y * 3.;
    float visible = 1. - smoothstep(.18,.83,fwidth(twist));
    float yarn = sin(twist * 6.2831853);
    float ridge = smoothstep(-.98,-.23,yarn);
    diffuseColor.rgb *= (.87 + age) * mix(1., .47 + .73 * ridge,visible);
    chip = vec2(.31,-.42) * cos(6.2831853 * twist) * visible + chip * .33;
    float thin = 1.-smoothstep(.032,.17,fwidth(twist));
    float ply = cos(6.2831853*(twist*4.+fitting.y*2.+age*.65))*thin;
    diffuseColor.rgb *= 1.+.126*ply;
    chip += vec2(.082,-.097)*ply;
    gloss = .85+.07*ply;
  } else if (tackle) {
    ${tackleColor(finish)}
  } else if (kind == ${finish.clay}. || kind == ${finish.handle}.) {
    // 陶土另依轉盤的水平紋與肩部彩繪分區，保留口沿內側的陰影。
    float jar = floor((timber.z+1.72)/.56+.5)+step(.0,timber.x)*3.;
    float lot = fract((jar+3.13)*.618+weathering);
    float clayGrain = texture2D(oak,timber.zy*9.4+timber.xx*3.7).g-.39;
    float theta = fitting.x * 6.2831853;
    float throwLine = sin(timber.y * 387. + age * 1.03 + .37*sin(theta*2.));
    float fine = 1.-smoothstep(.003,.013,fwidth(timber.y));
    diffuseColor.rgb *= (.94 + age*.40 + .045*throwLine*fine + .51*clayGrain);
    diffuseColor.rgb *= mix(vec3(.929,.84,.74),vec3(1.17,1.22,1.26),lot);
    gloss = .802 + .18*age;
    if (kind == ${finish.clay}.) {
      float slip = timber.y - 1.152 - lot * .071
        + .0037*sin(theta*2.+lot) + .0026*sin(3.*theta) + .0021*throwLine;
      float band = abs(slip - .023);
      float aa = min(.025, fwidth(slip)) + .0004;
      float line = (1.-smoothstep(.0023,.0031+aa,abs(band-.035)))*fine;
      float border = 1.-smoothstep(.012,.013+aa,band);
      float ink = max(line,border);
      if (lot>.41) {
        float curl = sin(theta*17.) * .015;
        float wave = 1.-smoothstep(.0025,.0037+aa,abs(slip-.023-curl));
        ink = max(line,max(.97*wave,.76*(1.-smoothstep(.002,.003+aa,abs(band-.021)))));
      }
      float lip = 1.-smoothstep(.003,.005+aa,abs(timber.y-1.469));
      ink = max(ink,lip) * (1.-.60*smoothstep(.13,.34,age+clayGrain*.72));
      vec3 pigment = mix(vec3(.022,.009,.004),vec3(.115,.023,.01),lot);
      diffuseColor.rgb = mix(diffuseColor.rgb,pigment,ink*.94);
      diffuseColor.rgb *= 1.-smoothstep(.894,.996,fitting.y)*.90;
      diffuseColor.rgb *= .57+.43*smoothstep(.842,1.058,timber.y);
      gloss -= .32*ink;
    }
    chip = chip*.27 + vec2(.14*clayGrain,.083*throwLine*fine);
  } else if (kind == ${finish.seal}.) {
    float radial = fitting.y;
    float spokes = 4. + mod(ownerTag,4.);
    float mark = radial - .111 - .052*cos(spokes*fitting.x*6.2831853);
    float resolution = min(.08, fwidth(mark));
    float incised = (1.-smoothstep(.012,.024+resolution,abs(mark)))
      * (1.-smoothstep(.024,.078,resolution));
    float powder = texture2D(oak, timber.xz*37.).g-.39;
    diffuseColor.rgb *= mix(vec3(.64,.47,.41),vec3(1.33,1.74,1.92),weathering)
      * (.93+age+1.2*powder)*(1.-.65*incised-.48*smoothstep(.59,.99,radial));
    chip = vec2(powder, .22*sign(mark)*incised);
    gloss = .67 + .19*age;
  } else if (kind == ${finish.stopper}.) {
    vec2 top = timber.xz - vec2(sign(timber.x)*.844,round((timber.z+1.72)/.56)*.56-1.72);
    float fleck = texture2D(oak,top*22.56).b;
    float lip = smoothstep(.045,.062,length(top));
    diffuseColor.rgb *= (.66+age+fleck)*(1.-.45*lip);
    chip = .18*chip + lip * top*6.;
    gloss = .90;
  } else {
    float seam = min(fitting.y, 1. - fitting.y);
    float bevel = 1. - smoothstep(.012,.082,seam);
    float wood = clamp(.98 + 2.6 * (grain - .39) + age * .65, .37, 1.64);
    diffuseColor.rgb *= mix(wood, 1., kind == ${finish.eye}. ? .67 : 0.);
    if (hullSide) {
      if (kind == ${finish.strake}.) {
        float scars = smoothstep(.22,.43,age+.25*scour);
        diffuseColor.rgb = mix(bindingColor * (.42+.57*wood),vec3(.185,.081,.029),scars*.68);
        gloss = .46+scars*.36;
      }
      float detail = 1. - smoothstep(.18,.67,fwidth(fitting.y));
      diffuseColor.rgb *= 1. - bevel * .66 * detail;
      chip.y += sign(fitting.y-.5) * .43 * bevel * detail;
      float scourLine = smoothstep(.10,.31,age) * smoothstep(.29,.54,scour);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.129,.071,.039),.62 * scourLine);
      diffuseColor.rgb *= mix(vec3(.88,.77,.61),vec3(1.17,1.18,1.23),weathering);
      // 外板兩端的搭接縫和加固釘。各道木板交錯收尾，遠景以像素寬度過濾。
      float run = timber.z + 6.31*fract(12.7*vColor.r+.323*weathering);
      vec2 rivet = vec2(abs(fract(run/1.26+.5)-.5)*1.26,abs(fitting.y-.5)*.155);
      float pixelWidth = min(.19,fwidth(run));
      float visible = 1.-smoothstep(.019,.062,pixelWidth);
      float plug = (1.-smoothstep(.011,.015+pixelWidth,length(rivet)))*visible;
      float cut = (1.-smoothstep(.003,.007+pixelWidth,abs(fract((run+.062)/5.04+.5)-.5)*5.04))*visible;
      float stain = (1.-smoothstep(.005,.033+pixelWidth,rivet.x+.017*age))
        * (1.-smoothstep(.39,.67,fitting.y)) * visible;
      diffuseColor.rgb *= (1.-.49*cut) * mix(vec3(1.),vec3(.68,.51,.38),stain);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.089,.049,.022),plug);
      chip += plug*vec2(sin(run*143.),(fitting.y-.5)*3.)*.29;
    }
    if (kind == ${finish.blade}.) {
      float s = fitting.y;
      float edge = abs(sin(6.2831853*fitting.x));
      float wear = smoothstep(.53,.92,.74*edge + .62*age + .18*scour);
      float band = 1.-smoothstep(.009,.02,abs(abs(s-1.044)-.064));
      float paint = max(1.-smoothstep(.91,.92,s),band);
      diffuseColor.rgb = mix(diffuseColor.rgb,bindingColor*(.47+.59*wood),paint*(1.-.94*wear));
      diffuseColor.rgb = diffuseColor.rgb*.78 + vec3(.065,.034,.015)*wear*wear;
      gloss = .51+.38*age;
    }
    if (kind == ${finish.wale}.) {
      float loss = smoothstep(.14,.37,age+scour*.26);
      diffuseColor.rgb = mix(bindingColor * (.58+.44*wood),vec3(.156,.069,.029),loss*.74);
      gloss = .48+loss*.33;
    }
    if (kind == ${finish.eye}.) {
      float erosion = smoothstep(.11,.345,(scour-.328)*.74 + age + weathering*.054);
      float lightSlip = smoothstep(.37,.86,vColor.r);
      diffuseColor.rgb *= mix(vec3(.95),vec3(.81,.72,.58),lightSlip);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.158,.064,.032),erosion*.64);
      gloss = .46+.35*erosion;
    }
    if (footboard) {
      float fibres = clamp(scour-.39,-.24,.24);
      float walked = 1.-smoothstep(.19,.86,abs(timber.x)+.38*age);
      float endwood = 1.-smoothstep(.03,.47,-fitting.x-abs(timber.x)+.23*age);
      float damp = smoothstep(.12,.33,age + .21*endwood - .11*walked);
      float edge = seam + .016*fibres;
      float caulk = 1.-smoothstep(.008,.024,edge);
      float lip = 1.-smoothstep(.015,.097,edge);
      vec2 seat = vec2(abs(timber.x)+fitting.x,(fitting.y-.5)*.46);
      float dent = 1.-smoothstep(.016,.032,length(seat));
      float oxide = 1.-smoothstep(.019,.084,length(seat*vec2(.64,1.38))+.036*age);
      float foot = 1.-smoothstep(.219,.34,length(timber.xz-vec2(0.,.12)));
      vec3 rubbed = vec3(.259,.169,.104) * (.53+.49*wood);
      diffuseColor.rgb = mix(diffuseColor.rgb,rubbed,.36*walked+.09);
      diffuseColor.rgb *= (1.+1.22*fibres) * (1.-.16*endwood-.29*damp-.61*foot);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.73,.49,.38),oxide);
      diffuseColor.rgb *= 1.-.43*dent-.28*lip-.32*caulk;
      gloss = .78-.13*walked-.26*damp+.13*edge+.24*fibres;
      ${deckShade}
      chip *= 1.09-.28*walked;
      chip.x += sign(fitting.y-.5)*(.18*lip+.17*caulk);
    } else if (kind == ${finish.deck}.) {
      float seamShade = 1.-smoothstep(.0,.062,seam);
      float scuff = smoothstep(.02,.24,age) * smoothstep(.34,.57,scour);
      float walked = 1.-smoothstep(.0,.9,abs(timber.x)+.148*age);
      float waterStain = smoothstep(.16,.34,.092*sin(timber.z*3.)+coarse*.81-scour*.69);
      diffuseColor.rgb *= 1.-.19*seamShade-.17*scuff-.27*waterStain;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.27,.166,.091),.109*walked);
      gloss -= .163*walked+.23*waterStain;
      chip *= .91-.26*walked;
    }
    diffuseColor.rgb *= mix(vec3(1.),vec3(.35,.44,.39),wet);
    diffuseColor.rgb += vec3(.072,.081,.064) * salt;
    // 乾溼交界薄薄的海藻附在捻縫與毛糙的瀝青上。浸入水中的木面不再反射白色天光。
    float immersed = 1.-smoothstep(-.18,.026,waterLevel);
    if (hullSide && timber.y < .29) {
      float joint = 1.-smoothstep(.0,.216,seam);
      float belt = 1.-smoothstep(.058,.278,abs(timber.y+.44*coarse+.25*age-.049));
      float moss = smoothstep(.035,.308,age+scour*.27+joint*.12);
      float stain = clamp(moss*(belt*.74 + .23*(1.-smoothstep(-.14,.04,timber.y))),0.,.89);
      vec3 fouling = mix(vec3(.017,.019,.007),vec3(.098,.097,.027),scour);
      diffuseColor.rgb = mix(diffuseColor.rgb,fouling,stain);
      chip += vec2(.64*age,.72*(scour-.39))*stain;
      gloss += .25*stain;
    }
    gloss = mix(gloss,.73 + .18*age,immersed);
  }
`;

function plankShader(shader, grain, time) {
  shader.uniforms.oak = { value: grain };
  shader.uniforms.washTime = time;
  shader.vertexShader = vesselVertex + plankVary + 'attribute float boatFinish;\n' + dressRig(shader.vertexShader).replace(
    '#include <begin_vertex>', `
      #include <begin_vertex>
      transformed = fitted;
      vec4 afloat = vec4(fitted,1.);
      #ifdef USE_INSTANCING
        afloat = instanceMatrix * afloat;
      #endif
      vShip = vec4(position,boatFinish);
      vOwner = owner;
      vLatch = vec3(uv,(modelMatrix * afloat).y);
    `,
  );
  shader.fragmentShader = vesselColor + plankVary + netting + 'uniform sampler2D oak; uniform float washTime;\n' + shader.fragmentShader
    .replace('void main() {', 'void main() {\n seaFade();')
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + surface)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gloss,.23,.97);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
    .replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        vec3 bounce = diffuseColor.rgb*vec3(.22,.53,.51)+vec3(.003,.008,.009);
        outgoingLight += washLight*bounce*directionalLights[0].color;
      #endif
      #include <opaque_fragment>
    `)
    .replace('#include <normal_fragment_maps>', `
      if (kind == ${finish.rope}. || kind == ${finish.clay}. || kind == ${finish.handle}.
          || kind == ${finish.seal}. || tackle) {
        normal = normalize(tbn * vec3(chip, 1.));
      } else {
        mat3 frame = getTangentFrame(-vViewPosition, normal, timberUV);
        normal = normalize(frame * vec3(chip, 1.));
      }
    `);
}

// 帆布獨立於木料。沿兩向紗線分別記錄粗細，另兩個通道保存纖維結和大片風化痕跡。
function flax() {
  const size = 128;
  const rng = seeded(4752);
  const patina = new ImprovedNoise();
  const pix = new Uint8ClampedArray(size * size * 4);
  const warp = Array.from({ length: size }, () => rng() * 118);
  const weft = Array.from({ length: size }, () => rng() * 118);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = 4 * (x + y * size);
      const u = (x + .37) / size;
      const v = (y + .51) / size;
      pix[i] = warp[x] + rng() * 137;
      pix[i + 1] = weft[y] + rng() * 137;
      pix[i + 2] = 127 + 174 * patina.noise(u * 27, v * 22, 5.18);
      pix[i + 3] = 127 + 214 * patina.noise(u * 5, v * 3, 1.28);
    }
  }
  const map = new THREE.DataTexture(pix, size, size);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function sailShader(shader, linen, time) {
  shader.uniforms.clock = time;
  shader.uniforms.flax = { value: linen };
  const vary = 'varying vec2 weave, sailSlope; varying float boundCloth, clothType; varying vec3 spar;\n';
  shader.vertexShader = vesselVertex + vary + 'uniform float clock;\n' + dressRig(shader.vertexShader).replace(
    '#include <begin_vertex>', `
      #include <begin_vertex>
      transformed = fitted;
      vOwner = owner;
      boundCloth = step(1.5,uv.y);
      clothType = floor(uv.x*.5);
      weave = uv-2.*vec2(clothType,boundCloth);
      ${billow}
      // 風壓沿經緯的導數供近景法線使用，邊緣與收束帆的風壓為零。
      vec2 tension = vec2(5.29,-2.87) * .043 * cos(gust)
        + vec2(-17.,8.1) * .015 * cos(flutter);
      vec2 slope = vec2(50.265482 * panel * cos(ribs) * draft,
        panel * panel * 3.14159265 * cos(uv.y*3.14159265));
      vec2 pressureGradient = vec2(4.*(1.-2.*uv.x)*draft*mainsail,span*PI*cos(PI*uv.y));
      sailSlope = canvasDepth * (slope * pressure + tension * panel * panel * draft
        + pressureGradient*push) / vec2(7.35,4.74);
      vec3 radial = vec3(transformed.x,0.,transformed.z-.12);
      #ifdef USE_INSTANCING
        radial = mat3(instanceMatrix)*radial;
      #endif
      float yardHeight = position.y - .001*rigTie.y + .063;
      spar = vec3((mat3(modelMatrix)*radial).xz, yardHeight + .4 - transformed.y);
    `,
  );
  shader.fragmentShader = vesselColor + vary + 'uniform sampler2D flax;\n' + shader.fragmentShader
    .replace('void main() {', 'void main() {\n seaFade();')
    .replace('#include <color_fragment>', `
      #include <color_fragment>
      // 十二幅拼帆的布縫、補強邊與斑駁。兩條紗線交疊時交替露出經紗和緯紗。
      vec2 dyeOffset = fract(floor(vOwner+.5) * vec2(.34129,.17817));
      vec4 weather = texture2D(flax,weave * vec2(.94,.89) + .025 + dyeOffset) - .5;
      ${sailCut}
      ${auxiliaryDye}
      float folds = weave.y*62.83185 + 1.22*sin(weave.x*31.+cos(weave.y*18.85))
        + .57*cos(weave.x*65.+weave.y*6.28318);
      float ridge = .5+.5*cos(folds);
      float tie = abs(sin(weave.x*37.6991));
      float cavity = (1.-smoothstep(.01,.64,ridge))*(.51+.49*tie);
      float damp = texture2D(flax,vec2(weave.x*7.,weave.y)).a;
      if (boundCloth > .5) {
        float stains = smoothstep(.44,.79,damp+.15*weather.b);
        float gathered = 1.-smoothstep(.0,.55,tie);
        diffuseColor.rgb *= (1.-.36*cavity-.32*gathered-.31*stains)*vec3(.86,.86,.84);
      }
      float warp = texture2D(flax,weave * vec2(5.61,.38)).r - .5;
      float weft = texture2D(flax,weave * vec2(.64,4.77)).g - .5;
      vec2 linen = weave * vec2(894.,562.) + vec2(weft,warp) * .24;
      vec2 pitch = fwidth(linen);
      float closeUp = 1. - smoothstep(.20,.90,max(pitch.x,pitch.y));
      vec2 threads = sin(linen * 6.2831853);
      float yarn = mix(threads.x,threads.y,.5 + .5 * sin(linen.x * PI) * sin(linen.y * PI));
      float slub = (warp + weft) * .37 + closeUp * .18 * yarn + weather.b * .33;
      vec2 joints = weave*vec2(12.,4.);
      vec2 texel = min(vec2(.5),fwidth(joints));
      float seam = abs(fract(joints.x+.5)-.5);
      float rim = abs(fract(joints.y+.5)-.5);
      float seamEdge = (1. - smoothstep(.006,.033+texel.x*.5,seam)) * (.041/(.041+texel.x*.5));
      float hem = (1. - smoothstep(.011,.026+texel.y*.5,rim)) * (.037/(.037+texel.y*.5));
      float stitching = (1. - smoothstep(.006,.013+texel.x*.5,abs(seam - .035)))
        * (1.-smoothstep(.018,.083,texel.x));
      float thread = smoothstep(-.7,.1,cos(weave.y*782.)) * (1. - smoothstep(.002,.011,fwidth(weave.y)));
      float curl = weave.x*75.398 + .22 * sin(weave.y*8. + weave.x*5.);
      float stain = smoothstep(.034,.31,weather.a + weather.b * .61 + .15 * (1. - weave.y));
      // 帆角有兩層斜裁襯布。斜邊的壓線和針腳隨像素尺寸淡出。
      float workingSail = (1.-boundCloth) * (1.-step(.5,clothType));
      // The yard pulls at discrete points in the head, the sheets pull at the clews.
      // Use the same spacing as the eyelets in the mesh and filter per pixel.
      float top = 1.-weave.y;
      float headFold = joints.x + .65*top*(weave.x-.5) + .21*top*sin(joints.x*2.7);
      float clench = (1.-smoothstep(.004,.18+top*.6,abs(fract(headFold+.5)-.5)))
        * exp(-9.*top) * workingSail * (1.-smoothstep(.09,.57,texel.x));
      float fanPhase = 91.*(weave.y-.84*folded)+6.*sin(folded*6.+.89*weave.y)+weather.b;
      float fan = workingSail*(1.-smoothstep(.053,.63,folded*1.26+weave.y))
        * (1.-smoothstep(.24,2.5,fwidth(fanPhase)));
      float ridgeShade = fan*pow(.5+.5*cos(fanPhase),3.);
      float diagonal = folded * 1.58 + weave.y + .009*weather.b;
      float doubleCloth = (1. - smoothstep(.232,.235+filterWidth,diagonal))*workingSail;
      float foldLine = abs(abs(diagonal-.218)-.009);
      float tack = (1.-smoothstep(.0013,.0023+filterWidth,foldLine))*doubleCloth;
      float tackThread = smoothstep(-.7,.1,cos((weave.y-weave.x)*849.))
        * (1.-smoothstep(.002,.007,filterWidth));
      float dart = sin(38.*(weave.y-folded*1.7) + sin(47.*folded+weave.y));
      float stress = (1.-smoothstep(.09,.6,diagonal)) * workingSail;
      float crease = stress * (.5+.5*dart);
      float bridle = abs(fract(weave.x*8.+.5)-.5);
      float ropeSeat = (1.-smoothstep(.001,.029,bridle)) * workingSail
        * (1.-smoothstep(.016,.08,fwidth(bridle)));
      float heel = (1.-smoothstep(.027,.181,weave.y+.023*weather.g))*workingSail;
      float brine = heel * smoothstep(-.19,.17,weather.a+.33*weather.b);
      float polish = smoothstep(.11,.29,weather.b+.17*slub);
      diffuseColor.rgb *= 1.-.172*crease-.132*doubleCloth-.243*tack*(.64+tackThread)
        -.123*ropeSeat-.214*brine;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.681,.543,.338),colored * .196 * polish);
      diffuseColor.rgb *= (.963 + slub + .075*sin(curl)) * (1. - .36 * seamEdge - .12 * hem)
        * (1.-.39*clench-.22*ridgeShade);
      diffuseColor.rgb *= (1. - .31 * stitching * thread) * mix(vec3(1.), vec3(.79,.71,.64),stain);
    `)
    .replace('#include <normal_fragment_maps>', `
      vec2 fibers = vec2(weft,warp) * .68 + threads * closeUp * .116;
      fibers -= sailSlope * (1.-smoothstep(.02,.12,fwidth(weave.x)));
      fibers += vec2(.105*sign(weave.x-.5),.078) * (stress*dart-.76*tack);
      fibers += vec2(.123*sign(weave.x-.5),.216)*sin(fanPhase)*fan;
      fibers.x -= .29 * clench * sign(fract(headFold+.5)-.5);
      fibers.x += .086 * cos(curl) + .18 * seamEdge * sign(fract(weave.x*12.+.5)-.5);
      fibers.y += .39*sin(folds)*boundCloth*tie;
      normal = normalize(tbn * vec3(fibers,1.));
    `)
    .replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        vec3 sunray = directionalLights[0].direction;
        float through = max(0.,-dot(sunray,normal));
        float halo = max(0.,-dot(sunray,normalize(vViewPosition)));
        vec3 ray = inverseTransformDirection(sunray,viewMatrix);
        float path = -dot(spar.xy,ray.xz)/max(.001,dot(ray.xz,ray.xz));
        float beam = length(spar.xy+ray.xz*path);
        float penumbra = .022 + .065 * max(0.,path) + min(.14,fwidth(beam));
        float sparMask = (1.-smoothstep(.066,.102+penumbra,beam))*workingSail
          * smoothstep(.02,.28,path)*smoothstep(.0,.16,spar.z-ray.y*path);
        float flux = (.036 + .158 * through + .073 * halo * halo) * (1. - .56 * seamEdge - .19 * hem);
        flux *= (1.-.53*doubleCloth-.34*ropeSeat)*(1.-.43*mend-.29*binding);
        flux *= (1.-.83*sparMask)*(1.-.41*clench-.29*ridgeShade);
        outgoingLight += diffuseColor.rgb * directionalLights[0].color * flux * vec3(1.,.95,.81) * (1.-.95*boundCloth);
      #endif
      #include <opaque_fragment>
    `);
}

export function riggingMaterials(time) {
  const grain = woodScan('diff');
  const linen = flax();
  const normalMap = woodScan('nor_gl');
  const shared = { side: THREE.DoubleSide, vertexColors: true, normalMap };
  const planks = new THREE.MeshStandardMaterial({ ...shared, roughness: .69 });
  planks.defaultAttributeValues = { rigTie: [0, 0, 0, 0] };
  planks.onBeforeCompile = (shader) => plankShader(shader, grain, time);
  const sail = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, normalMap, roughness: .93 });
  sail.userData.sailClock = time;
  sail.onBeforeCompile = (shader) => sailShader(shader, linen, time);
  return { planks, sail };
}
