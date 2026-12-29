import * as THREE from 'three';
import { fishTypes } from './fishForm.js';

// 擺動由頭後傳往尾柄，橫切面跟著中心線轉動。胸鰭另外收放，尾鰭末端有相位差。
const bend = `
  float station = clamp(.5 - position.x,0.,1.);
  float beat = gait.y;
  float r = max(0., station-.137);
  float wave = beat - station*5.97;
  float amplitude = .119 * (.53 + .54 * gait.z);
  float sway = amplitude*sin(wave) + gait.w*.079;
  float offset = r*r*sway + .006*cos(beat*.73);
  float slope = r*r*amplitude*cos(wave)*5.97 - 2.*r*sway;
  float invLen = inversesqrt(1.+slope*slope);
  mat2 turn = mat2(1.,slope,-slope,1.) * invLen;
  objectNormal.xz = turn*objectNormal.xz;
`;
const stroke = `
  vRegion = region;
  vAnimal = vec4(position,gait.x);
  mat3 basis = normalMatrix * mat3(instanceMatrix);
  vForward = normalize(basis * vec3(invLen,0.,invLen*slope));
  vDorsal = normalize(basis[1]);
  if (gait.x < 0.) {
    if (region.x > 5.5) transformed.xy = mix(vec2(.381,.051),transformed.xy,.846);
    if (abs(region.x-2.) < .25) transformed.y -= .008*region.y;
  }
  transformed.y *= 1. + .08*sin(3.62*abs(gait.x));
  transformed.z *= 1. + .068*cos(2.13*gait.x);
  if (abs(region.x-4.)<.25) {
    float fin = sin(beat*.52 + sign(position.z)*.46 - region.y*1.08);
    transformed.z *= 1. + .27*region.y*fin;
    transformed.y += .018*region.y*cos(beat*.52);
    transformed.x -= .014*region.y*sin(gait.x*5.1);
  } else if (abs(region.x-2.)<.25) {
    transformed.y += region.y*.0054*sin(gait.x*3. + region.z*4.);
    transformed.z += .0038*region.y*sin(beat*.34+region.z*4.);
  } else if (region.x < .5 && station < .24) {
    float breath = .5+.5*sin(clockSea*(4.3+.57*cos(gait.x))+gait.x);
    float cover = smoothstep(.153,.207,station)*(1.-smoothstep(.207,.224,station));
    transformed.z *= 1.+.053*cover*breath;
    transformed.y -= .0041*(1.-smoothstep(.004,.074,station))*breath
      * (1.-smoothstep(-.012,.002,position.y));
  } else if (abs(region.x - 1.) < .5) {
    transformed.z += .016*region.y*region.y*cos(beat-1.62+region.z*.46);
  }
  transformed.x += (1. - invLen) * r * .187;
  transformed.xz += (turn - mat2(1.)) * vec2(0.,transformed.z);
  transformed.z += offset;
`;

const vary = `
  varying vec3 vRegion;
  varying vec4 vAnimal;
  varying vec3 vForward;
  varying vec3 vDorsal;
`;

const pattern = `
  float finType = vRegion.x;
  vec2 rayUV = vRegion.yz;
  float station = .5 - vAnimal.x;
  float height = vAnimal.y / shape.y;
  float phase = fract(abs(vAnimal.w)*.613);
  float scaleGrain = .0;
  float scaleGlint = .0;
  float nacre = .0;
  float gloss = .0;
  vec2 relief = vec2(0.);
  float spec = .0;
  bool eye = finType>5.5;
  bool fin = finType>.5 && !eye;
  bool salema = shape.x<.5;
  bool bream = abs(shape.x-1.)<.5;
  bool gilt = bream && vAnimal.w<0.;
  bool small = abs(shape.x-2.)<.5;
  vec3 pigment;
  if (eye) {
    // 虹膜位於弧形角膜之下。斜視時瞳孔稍偏移，眼窩外圈的色澤接回魚皮。
    float r = length(rayUV);
    vec3 toward = normalize(vViewPosition);
    vec2 look = vec2(dot(toward,vForward),dot(toward,vDorsal));
    vec2 lens = rayUV - vec2(.043,-.036) + look * (.17 - .13*r*r);
    float a = atan(lens.y,lens.x+.00001);
    float rho = length(lens*vec2(.96,1.04))*(.973+.056*phase);
    float radial = a*32. + 1.15*sin(13.*a+phase) + 1.81*sin(7.*a+5.*rho);
    float fiber = sin(radial)+.54*cos(a*91. + rho*33.) + .44*sin(a*57.-rho*51.);
    float fleck = smoothstep(.63,1.63,fiber) * (1.-smoothstep(.57,.82,rho));
    vec3 tint = bream || small ? vec3(.323,.364,.282) : vec3(.416,.296,.091);
    vec3 iris = mix(tint, vec3(.862,.723,.379),.18 + .46*phase - .35*rayUV.y);
    iris *= (.65 + .18*fiber + .21*fleck)*(1.-.81*smoothstep(-.09,.76,rayUV.y));
    iris *= .52+.48*smoothstep(.422,.61,rho);
    float contour = rho+.011*sin(a*3.)+.006*sin(a*5.+phase*4.);
    float rimGrain = .5+.32*cos(radial*.31+phase*8.)+.18*sin(72.*a);
    iris += vec3(.33,.232,.097)*(.21+rimGrain)*(1.-smoothstep(.004,.044,abs(contour-.525)));
    iris *= mix(vec3(1.08,.94,.79),vec3(.76,.92,1.15),rimGrain);
    iris += vec3(.41,.337,.209)*fleck*rimGrain;
    float pupil = smoothstep(.498,.526,contour);
    pigment = mix(vec3(.003,.005,.008),iris,pupil);
    float rim = smoothstep(.672,.822,r+.015*sin(6.*a+phase));
    pigment = mix(pigment,vec3(.027,.036,.03),rim);
    pigment += vec3(.203,.225,.199)*smoothstep(.792,.97,r) * (1.-.87*rayUV.y)*(.61+.74*rimGrain);
    spec = (1.-smoothstep(.57,.95,r)) * (1.-.55*pupil);
  } else if (fin) {
    // 從鰭基延伸的硬棘、鰭膜及狹窄邊緣。
    float rays = finType<1.5 ? 24. : finType<2.5 ? (small ? 11. : 22.) : finType<3.5 ? 11. : 12.;
    float u = rayUV.x;
    float v = rayUV.y;
    float ray = v*rays + .064*sin(6.*u+v) + .043*sin(v*37.+phase)
      + .11*sin(u*3.14159)*cos(1.7+v*5.3+phase*4.);
    float branching = smoothstep(.41,.93,u) * (.18 + .07*cos(v*43.+phase));
    float ribs = sin(ray*6.283);
    float f = abs(fract(ray+.5)-.5);
    float visibility = 1.-smoothstep(.32,1.3,fwidth(v*rays));
    float fork = branching * (.83 + .18*cos(7.*ray));
    float ridge = (1.-smoothstep(.012,mix(.183,.099,u),abs(f-fork))) * visibility;
    float segment = .5+.5*sin(124.*u+1.6*sin(9.*ray)+4.*v);
    float joints = visibility*smoothstep(.68,.996,segment)*(1.-smoothstep(.75,1.,u));
    float border = smoothstep(.874,.986,u);
    vec3 gold = mix(vec3(.267,.229,.122),vec3(.521,.394,.128),u);
    vec3 blue = mix(vec3(.092,.119,.128),vec3(.247,.34,.355),u);
    pigment = salema ? gold : bream ? blue*.82 : small ? blue : vec3(.81,.134,.039);
    if (finType>3.5) pigment = mix(pigment,vec3(.345,.366,.295),.53);
    float filaments = .08 * sin(v * rays * 12.566 + 1.8*u + cos(v*69.)) * visibility;
    float ribTint = .89 + .096*sin(1.43*ray+phase) + .082*cos(ray*3.72-u*13.);
    pigment *= (.62 + .68*ridge + filaments) * (1.-border*.37) * ribTint;
    relief.y = visibility*(.077*ribs+.033*joints);
    pigment *= 1.-.33*joints*ridge;
    pigment *= mix(vec3(.82,.91,1.12),vec3(1.24,1.08,.87),phase);
    if (finType < 1.5) {
      vec3 stem = salema ? vec3(.177,.17,.087) : bream ? vec3(.117,.152,.158) : pigment*.72;
      if (gilt) stem = vec3(.234,.267,.258);
      pigment = mix(stem,pigment,smoothstep(.05,.34,u+.085*abs(v-.5)+.037*ribs));
      if (gilt) pigment *= 1.-.8*max(border,smoothstep(.43,.5,abs(v-.5)));
    } else if (gilt && finType < 2.5) {
      pigment *= 1.-.64*smoothstep(.57,.76,u+.039*ribs);
    }
    if (abs(finType-4.)<.5) {
      float rim = smoothstep(.879,.988,v);
      diffuseColor.a *= .49 + ridge*.44 + rim*.26 - .29*u + .059*ribs*visibility;
      pigment *= mix(.57,1.06,smoothstep(.04,.56,u));
      pigment += vec3(.265,.218,.124) * (rim + ridge * .37)*(1.-joints*.3);
    }
    pigment += vec3(.081,.114,.086) * smoothstep(.13,.52,u) * (1.-ridge);
    scaleGrain = ridge;
  } else {
    float lateral = .013 + .019*sin(station*5.9) - .012*station;
    float streak = sin(36.*station+phase*5.+height*54.) + .56*cos(97.*height+13.*station);
    float back = smoothstep(-.039,.139,height + .006*streak);
    float belly = 1.-smoothstep(-.115,-.025,height);
    float cheek = 1.-smoothstep(.187,.255,station);
    vec3 silver = mix(vec3(.61,.63,.566),vec3(.395,.509,.528),smoothstep(-.136,.011,height));
    vec3 mantle = vec3(.061,.134,.136);
    if (salema) {
      // 金色縱帶隨尾柄收束。靠近側線的色帶較窄。
      float narrow = .87 - .56*smoothstep(.48,.82,station);
      float band = (height - lateral) * (28.3 + phase*1.38) / narrow
        + .028*sin(52.*station) + .019*sin(station*137.+height*63.);
      float col = abs(fract(band+.54)-.5);
      float width = min(.4,fwidth(band)*.5);
      float yellow = (1.-smoothstep(.107-width,.206+width,col))
        * smoothstep(.145,.28,station)*(1.-smoothstep(.107,.15,abs(height)));
      silver = mix(silver,vec3(.93,.526,.051),yellow*(.78+.11*phase)*(1.-smoothstep(.715,.811,station)));
      mantle = vec3(.077,.154,.123);
      silver *= 1.-.89*(1.-smoothstep(.007,.017,length(vec2(station-.212,height+.008))));
    } else if (gilt) {
      // Sparus aurata，額帶、鰓斑及鰭緣參照 FAO 魚種圖錄。
      float stripe = (height-.67*lateral)*203. + .21*streak;
      float tracks = smoothstep(.31,.93,cos(stripe))*(1.-smoothstep(.65,2.8,fwidth(height)*203.));
      silver *= (1.-.21*tracks*smoothstep(.18,.31,station))*vec3(.92,.94,1.);
      mantle = vec3(.079,.125,.149);
    } else if (bream) {
      float neck = abs(station-.244+.18*height);
      float root = abs(station-.732-.24*height);
      float stripe = (1.-smoothstep(.017,.049,neck))*smoothstep(-.069,.015,height);
      stripe += 1.-smoothstep(.023,.05,root);
      silver *= 1. - stripe*.958;
      silver *= .924+.065*sin((height-.031*sin(station*4.7))*267.);
      silver *= 1.-.124*smoothstep(.08,.25,station)*(.51+.47*sin(station*61.-height*18.));
      mantle = vec3(.065,.076,.078)*(1.-.66*stripe);
    } else if (small) {
      mantle = vec3(.024,.112,.192);
      silver += vec3(.082,.235,.31)*smoothstep(-.04,.085,height);
      float dotRow = length(vec2((fract(station*24.)-.5)*.04,height-.052));
      silver *= 1.-smoothstep(.19,.32,station)*.74*(1.-smoothstep(.001,.012,dotRow));
    } else {
      // 礁邊隆頭魚的色帶在鰓後轉向，腹部顏色較淡。
      mantle = vec3(.054,.135,.081);
      float wave = .012+.035*sin(station*5.7)+.007*cos(47.*station);
      silver = mix(vec3(.69,.55,.322),vec3(.042,.48,.41),smoothstep(-.11,-.04,height));
      silver = mix(silver,vec3(.923,.151,.042),1.-smoothstep(.018,.033,abs(height-wave)));
      silver *= 1.-.65*(1.-smoothstep(.015,.062,length(vec2(station-.283,height+.022))));
    }
    float shadow = smoothstep(.071,.13,height);
    pigment = mix(silver,mantle,back*.959);
    pigment += vec3(.096,.118,.117)*exp(-pow(abs((height-lateral)*25.),2.))*(1.-cheek);
    pigment *= 1. - .153*shadow;
    pigment *= 1. + .048*streak + .045*sin(station*116.+height*41.+phase*11.);
    pigment = mix(pigment,pigment*vec3(1.19,1.13,1.02),belly);
    float base = smoothstep(.713,.822,station);
    vec3 tailTone = salema ? vec3(.177,.17,.087) : bream ? vec3(.117,.152,.158) : pigment*.74;
    if (gilt) tailTone = vec3(.234,.267,.258);
    pigment = mix(pigment,tailTone,base);
    pigment *= 1.+.14*sin(height*1053.+37.*station)*base*(1.-smoothstep(.002,.009,fwidth(height)));
    pigment *= mix(vec3(.84,.949,1.06),vec3(1.075,1.,.817),phase);
    pigment += vec3(.12,.148,.104) * (1.-smoothstep(.001,.0045,abs(height-lateral)))
      * (1.-cheek) * (1.-smoothstep(.55,.8,station));
    // 半覆瓦狀的鱗片保留交錯的弧邊。遠到不足一個像素時只留魚種特徵。
    vec2 uv = vec2(station,height);
    vec2 p = vec2(station*73., (height-.42*lateral)*91.);
    p += .213*vec2(sin(74.*station+21.*height+phase),cos(44.*height-station*19.));
    p.y += .37*height*streak;
    p.x -= 2.6*(height-.026)*(height-.026) * (2.1 + 16.*station);
    p.y *= 1. + .36*smoothstep(.483,.795,station);
    p += .056*sin(p.yx*1.29 + phase) + .129*sin(p*.746+p.yx*.32);
    float fade = 1.-smoothstep(.34,1.2,max(fwidth(station)*73.,fwidth(height)*91.));
    // 同時計算奇、偶兩排鱗片的弧形後緣，從頭部方向覆住下一排。
    vec2 rows = 2.*floor(.5*(p.y+vec2(1.,0.)))+vec2(0.,1.);
    vec2 dy = p.y-rows;
    vec2 centers = ceil(p.x-.5 + dy*dy*.91 - vec2(0.,.5)) + vec2(0.,.5);
    vec2 cell = centers.x<centers.y ? vec2(centers.x,rows.x) : vec2(centers.y,rows.y);
    vec2 local = p-cell;
    float arc = local.x + local.y*local.y*.91;
    vec3 grain = fract(cell.xyx*vec3(.1031,.103,.0973)+phase);
    grain += dot(grain,grain.zyx+33.33);
    float flake = fract((grain.x+grain.y)*grain.z);
    float bevel = smoothstep(.358,.49,arc);
    scaleGrain = fade*(1.-cheek)*(1.-smoothstep(.679,.81,station));
    float arcLight = smoothstep(.008,.19,arc)*(1.-smoothstep(.23,.43,arc));
    float spark = smoothstep(.861,.989,flake) * arcLight;
    // 鱗片後緣露出薄薄一層虹彩。讓相鄰薄片反射不同角度的水面光，
    // 並在一片鱗小於兩個像素前將尖銳高光併入較寬的亮帶。
    float oblique = smoothstep(.065,.376,arc)*(1.-smoothstep(.376,.485,arc));
    float ridge = 1.-smoothstep(.009,.077,abs(arc-.429));
    float grainBrightness = .38+.62*fract(flake*9.67);
    nacre = scaleGrain*grainBrightness*(.059+.176*oblique+.122*ridge+.091*spark);
    gloss = (.45+flake)*(.63+.37*arcLight);
    pigment *= 1.+scaleGrain*(.195*(flake-.5)+.078*arc-.107*bevel+.061*arcLight);
    pigment *= 1.+scaleGrain*(.072*ridge-.078*bevel);
    pigment *= mix(vec3(1.),mix(vec3(.82,.916,1.17),vec3(1.14,1.061,.866),flake),scaleGrain*.54);
    pigment += vec3(.013,.017,.021)*spark*scaleGrain;
    scaleGlint = scaleGrain * (.089*arc + .075*flake - .06*bevel + spark*.106);
    relief = vec2(.127*arc-.084*bevel+.11*(flake-.47),.119*local.y+.101*(fract(flake*7.03)-.5))*scaleGrain;
    // 皮下深淺不一的銀色細斑和金屬光澤會穿過鱗片的交界。
    vec2 speck = uv*vec2(287.,341.) + 1.7*sin(uv.yx*131.+phase) + phase;
    vec2 seedCell = floor(speck);
    vec3 salt = fract(seedCell.xyx*vec3(.1031,.103,.0973));
    salt += dot(salt,salt.yxz+31.41);
    vec3 jitter = fract((salt.xxy+salt.yzz)*salt.zyx);
    float mote = jitter.z;
    float fine = 1.-smoothstep(.47,1.6,fwidth(speck.x)+fwidth(speck.y));
    float veil = sin(82.*station+sin(137.*height+phase)) * cos(97.*height+sin(127.*station));
    vec2 point = fract(speck)-.5-.48*(jitter.xy-.5);
    float freckle = (mote-.49)*(1.-smoothstep(.069,.23+.11*jitter.x,length(point)))*fine;
    pigment *= 1.+.058*veil*(.43+cheek) + (.39+.38*cheek)*freckle;
    pigment += vec3(.033,.048,.073) * max(0.,veil)*cheek*fade;
    scaleGlint += .127*freckle;
    float gillTip = station + height*height*2.93 - .033*height
      + .00104*veil + .00181*sin(61.*height+3.*phase);
    float ridges = sin(198.*gillTip + veil*.83 + 1.93*sin(44.*height+phase));
    float cut = (1.-smoothstep(.029,.06,abs(gillTip-.192)))*cheek;
    pigment *= 1.+.083*ridges*cut*fade;
    pigment *= 1.-.29*cheek*smoothstep(.05,.115,height);
    pigment += vec3(.035,.077,.134)*cheek*max(0.,streak)*smoothstep(-.094,.082,height);
    relief.x += (.018*ridges*cut+.064*freckle)*fade;
    pigment *= 1.-.235*(1.-smoothstep(.005,.047,abs(height+.077)))*cheek;
    vec2 eyeSocket = vec2(station-(shape.x>1.5 ? .098 : .119),vAnimal.y-(shape.x>1.5 ? .039 : .047)*shape.y);
    float orbit = length(eyeSocket * vec2(1.,1.07))/(shape.z * (gilt ? .846 : 1.));
    pigment *= .37+.63*smoothstep(.82,1.28,orbit);
    pigment += vec3(.123,.104,.064)*(1.-smoothstep(.023,.138,abs(orbit-1.16)))*smoothstep(-.025,.02,-eyeSocket.y);
    vec2 finBase = vec2(station-.224,height+.02);
    float occlusion = length(vec2(finBase.x*.57,finBase.y));
    pigment *= 1.-.69*(1.-smoothstep(.0,.027,occlusion));
    // 鰓蓋接縫、上頜、鼻孔。
    float slit = abs(gillTip-.213);
    float gill = (1.-smoothstep(.001,.006,slit)) * (1.-smoothstep(.076,.119,abs(height)));
    float lips = height + .009 + station*.13 - .005*sin(45.*station) + .00064*veil;
    float mouth = abs(lips);
    float edge = abs(gillTip-.204);
    float fold = (1.-smoothstep(.0008,.0064,edge))*smoothstep(.0,.081,.12-abs(height));
    pigment += vec3(.297,.271,.19)*fold*(.82+.31*veil+.23*streak);
    // 鰓蓋邊緣有一層銀光，鰓下有幾道隨肌肉收束的細紋。
    float plate = smoothstep(.068,.136,station)*cut*(1.-smoothstep(.016,.084,height));
    float crease = sin(gillTip*694.+3.71*veil+height*93.);
    pigment *= 1.+plate*(.054*streak+.097*veil+.038*crease*fade);
    relief.x += .046*fold+.017*plate*crease*fade;
    nacre += plate*(.042+.016*ridges+.053*fold);
    pigment = mix(pigment,vec3(.082,.036,.023),gill*.84);
    pigment *= 1.-.26*(1.-smoothstep(.0,.022,abs(gillTip-.201)))*cheek;
    if (gilt) {
      float offset = station-.206-.017*phase;
      float mark = length(vec2(offset*.91,height-.061-.012*phase-.23*offset));
      float margin = .0025*streak+.0031*veil+.019*freckle+.007*scaleGrain*(flake-.5);
      float rust = 1.-smoothstep(.007,.032,length(vec2((gillTip-.211)*1.51,height-.031))+margin);
      pigment = mix(pigment,vec3(.392,.117,.079)*(.93+.08*ridges),rust*(.47+.29*phase));
      pigment *= 1.-(.912+.037*veil)*(1.-smoothstep(.014,.043,mark+margin));
      float arc = abs(station-.072-.44*(height-.05)+.002*veil+.0043*(phase-.5)+.006*freckle);
      float arch = smoothstep(.023,.056,height);
      pigment *= 1.-.69*arch*(1.-smoothstep(.024,.038,arc));
      pigment = mix(pigment,vec3(.87,.469,.059)*(.78+.16*streak+.17*veil+.56*freckle),
        arch*(1.-smoothstep(.012,.024,arc)));
    }
    relief.x += .112*gill;
    pigment += vec3(.19,.126,.082)*(1.-smoothstep(.005,.016,mouth))*(1.-smoothstep(.01,.079,station));
    float jaw = 1.-smoothstep(.045,.085,station);
    pigment *= 1.-.93*(1.-smoothstep(.0013,.0042,mouth))*jaw;
    pigment += vec3(.256,.173,.099)*jaw*(1.-smoothstep(.001,.008,abs(lips+.007)));
    pigment *= 1.-.41*(1.-smoothstep(.0,.006,abs(lips+.009)))*jaw;
    pigment += vec3(.294,.216,.132)*(1.-smoothstep(.001,.005,abs(lips-.006)))*jaw;
    vec2 nostril = vec2(station-.057,height-.026);
    float pore = length(vec2(nostril.x,1.42*nostril.y+.45*nostril.x));
    pigment *= 1.-.91*(1.-smoothstep(.002,.0059,pore));
    pigment += vec3(.24,.182,.146)*(1.-smoothstep(.0,.0022,abs(pore-.006)))*step(nostril.y,0.);
  }
  diffuseColor.rgb *= pigment;
`;

export default function fishSkin(species, time, membrane = false) {
  const mat = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, roughness: .356, metalness: .34, envMapIntensity: .74,
    transparent: membrane, depthWrite: !membrane, opacity: membrane ? .88 : 1,
  });
  mat.forceSinglePass = true;
  mat.name = fishTypes[species].name;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.shape = { value: new THREE.Vector3(species, fishTypes[species].height, fishTypes[species].eye) };
    shader.uniforms.clockSea = time;
    shader.vertexShader = vary
      + 'uniform float clockSea; attribute vec3 region; attribute vec4 gait;\n'
      + shader.vertexShader
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + bend)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + stroke);
    shader.fragmentShader = vary + 'uniform vec3 shape;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + pattern)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = eye ? .176 : fin ? .487 : max(.179,.429 - scaleGlint*.66 - .127*nacre);
      `)
      .replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        metalnessFactor = eye ? .073 : fin ? .094 : .36 + scaleGlint;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // 鱗片起伏沿游動中的魚體軸線變化，離軸觀察時反光位置會隨視角移動。
        normal = normalize(normal + vForward * relief.x + vDorsal * relief.y);
      `)
      .replace('#include <opaque_fragment>', `
        float illumination = clamp(dot(irradiance,vec3(.18,.28,.07)),.0,1.);
        vec3 sight = normalize(vViewPosition);
        vec3 top = viewMatrix[1].xyz;
        vec3 source = top;
        #if NUM_DIR_LIGHTS > 0
          source = normalize(mix(top,directionalLights[0].direction,.62));
        #endif
        if (eye) {
          vec3 reflection = reflect(-sight,normal);
          float sky = smoothstep(.33,.71,dot(reflection,top));
          float hot = max(0.,dot(reflection,source));
          float lip = 1.-smoothstep(.013,.071,abs(length(rayUV)-.742));
          vec2 sheen = rayUV - vec2(.13+.12*dot(sight,vForward),.238-.071*dot(sight,vDorsal));
          float caustic = 1.-smoothstep(.021,.123,length(sheen*vec2(.81,1.47)));
          float arc = (1.-smoothstep(.014,.121,abs(dot(reflection,top)-.71)))
            *(1.-smoothstep(.0,.56,abs(dot(reflection,vForward)-.63)));
          outgoingLight += illumination * (vec3(.048,.114,.18)*sky*spec
            + vec3(.911,.968,1.) * (pow(hot,159.)*.49 + .049*pow(hot,22.) + .69*caustic + .18*arc)*spec
            + vec3(.119,.109,.083)*lip*(1.-smoothstep(-.5,.27,rayUV.y)));
        } else if (fin) {
          float membrane = smoothstep(.04,.78,rayUV.x)*(1.-.77*scaleGrain);
          float facing = abs(dot(normal,sight));
          float backlit = max(0.,-dot(normal,source));
          float through = smoothstep(-.27,.78,-dot(sight,source))*.49 + .51*backlit;
          vec3 tint = mix(vec3(.022,.149,.217),pigment*vec3(.92,.98,.94),.39);
          outgoingLight = mix(outgoingLight,tint*illumination,membrane*facing*.63);
          outgoingLight += illumination * (tint*(.19+1.13*through)*membrane
            + pigment*(.079 + scaleGrain*.14));
          // 外緣鰭需要保留深度，僅讓鰭條間的薄膜透出逆光的水色。
          float film = membrane*membrane*(.29+.58*facing);
          float lightness = smoothstep(.09,.73,rayUV.x);
          float sunlit = illumination;
          #if NUM_DIR_LIGHTS > 0
            sunlit = max(sunlit,smoothstep(.31,3.62,directionalLights[0].color.b));
          #endif
          vec3 transmitted = vec3(.016,.122,.168)*sunlit;
          float lip = .37-.156*smoothstep(.908,.993,rayUV.x);
          outgoingLight = mix(outgoingLight,transmitted,film*lightness*lip);
          outgoingLight += illumination*scaleGrain*vec3(.053,.061,.046)*lightness;
        } else {
          float glancing = pow(1.-clamp(dot(normal,sight),0.,1.),2.);
          float tilt = dot(reflect(-sight,normal),vDorsal);
          vec3 gleam = mix(vec3(.098,.19,.29),vec3(.22,.189,.092),smoothstep(-.39,.72,tilt));
          outgoingLight += pigment * illumination * (.073 + glancing*gleam + scaleGlint*.14);
          outgoingLight += gleam * scaleGrain * smoothstep(.18,.76,tilt) * illumination * (.26+scaleGlint);
          float lightArc = max(0.,1.-abs(tilt-.33+.16*phase)*1.47);
          float facet = lightArc*lightArc;
          vec3 pearl = mix(vec3(.222,.387,.521),vec3(.673,.562,.312),smoothstep(.22,.96,gloss));
          outgoingLight += illumination*nacre*pearl*(.24+facet*gloss*(.89+1.4*facet));
        }
        #include <opaque_fragment>
      `);
  };
  return mat;
}
