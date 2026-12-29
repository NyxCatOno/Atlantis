import cornea from './cornea.js';
import hairFibre, { beardFibre } from './hairFibre.js';

// 所有細節鎖在綁定姿勢的公尺座標上，轉頭或變換姿勢時不會滑動。
export const uniforms = `
  uniform sampler2D skinMap;
  uniform bool facialDetail;
  uniform vec3 swatches[4];
  uniform vec4 living;
  uniform vec3 beardTone, eyeTone;
  uniform vec3 expression;
  uniform vec4 articulation, diction;
  uniform vec2 gaze;
  float follicle(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33+living.z);
    return fract((q.x+q.y)*q.z);
  }
  float grain(vec2 p) {
    vec2 a = floor(p);
    vec2 t = smoothstep(vec2(0.),vec2(1.),fract(p));
    return mix(mix(follicle(a),follicle(a+vec2(1.,0.)),t.x),
               mix(follicle(a+vec2(0.,1.)),follicle(a+1.),t.x),t.y);
  }
`;

export const relief = `
  float faceMask = step(vMask.x,1.5);
  float skinArea = faceMask*step(2.99,vMask.z)*step(vMask.z,4.01);
  float faceWeight = skinArea*clamp(4.-vMask.z,0.,1.);
  float complexion = smoothstep(.05,.96,faceWeight);
  float fibre = faceMask * (1. - step(.45,abs(vMask.z-2.)));
  float eyeball = faceMask * (1. - step(.43,abs(vMask.z-7.)));
  vec2 st = vec2(vCloth.x+.33*vCloth.z,vCloth.y+.175*vCloth.z);
  vec2 p = vec2(abs(vCloth.x),vCloth.y);
  if (skinArea > .5) {
    if (p.y>1.415 && p.x<.147) {
      float neckRadius = mix(.042,.077,smoothstep(1.441,1.558,p.y));
      st = vec2(neckRadius*atan(vCloth.x, vCloth.z-.009),p.y);
    } else if (p.x>.138 && p.y>.67) {
      // 手掌的指節會穿過前臂投影軸，在腕下改沿手背展開。
      if (p.y<.85) st = vec2(vCloth.z+.28*p.x,p.y-.37*p.x);
      else st = vec2(.047*atan(vCloth.x-.192*sign(vCloth.x), vCloth.z),p.y);
    }
  }
  float texel = length(fwidth(st));
  float sharp = 1.-smoothstep(.00031,.00136,texel);
  float noise = follicle(floor(st*2150.))-.5;
  float highlights = 0.;
  float lips = 0.;
  float facialHair = 0.;
  float age = living.x;
  float blush = 0.;
  float eyelid = 0.;
  float eyeWetness = 0.;
  vec3 corneaLight = vec3(0.);
  float browHair = 0.;
  float underJaw = 0.;
  float lipSheen = 0.;
  float translucent = 0.;
  // 下頜交界的三角面只有一或兩個有效 UV，除以其重心權重才能正確還原。
  vec2 sampleAt = faceWeight > .001 ? vMask.xy/faceWeight : vec2(0.);
  float scanIndex = clamp(floor(4.*sampleAt.x),0.,3.);
  sampleAt.x = clamp(sampleAt.x,.25*scanIndex+.0007,.25*scanIndex+.2493);
  vec2 gradU = dFdx(sampleAt);
  vec2 gradV = dFdy(sampleAt);
  if (skinArea > .5) {
    vec3 scan = vec3(1.);
    if (complexion > 0.) {
      scan = textureGrad(skinMap,sampleAt,gradU,gradV).rgb / swatches[int(scanIndex)];
    }
    vec2 surface = st*1192.;
    float pore = grain(surface);
    float mottle = grain(st*151.)-.5;
    float freckle = smoothstep(.81,.956,grain(st*656.));
    float spots = grain(st*185.)*.51+grain(st*62.)*.49;
    float front = smoothstep(.018,.071,vCloth.z);
    float cheeks = 1. - smoothstep(.006,.038,distance(p,vec2(.041,1.59)));
    float orbit = 1. - smoothstep(.007,.023,distance(p,vec2(living.w,1.627)));
    float nose = 1. - smoothstep(.006,.023,distance(p,vec2(0.,1.59)));
    // 六副頭骨的上下唇接合線分屬兩組。以綁定前的座標跟隨肌肉，
    // 即使下巴張開，唇紋和濕潤邊緣也不會留在原位。
    float longFace = smoothstep(.02917,.02954,living.w);
    float centre = mix(1.56594,1.55531,longFace);
    float lipU = clamp(p.x/.024,0.,1.);
    float arc = .00141*sin(3.14159*lipU)-.00038*lipU;
    float mouth = p.y-centre-arc-.00041*mottle;
    float lipSpan = (1.-.81*lipU*lipU)*mix(.0102,.0082,longFace);
    float bow = 1.-smoothstep(.001,.006,p.x);
    float rimWidth = lipSpan*(1.-.26*bow*smoothstep(.0,.002,mouth));
    lips = front*(1.-smoothstep(.017,.025,p.x))*
      (1.-smoothstep(.54*rimWidth,rimWidth+.00088,abs(mouth)));
    float side = sign(vCloth.x);
    float smile = clamp(expression.x+.58*side*articulation.x,0.,1.);
    float squint = clamp(articulation.z+.44*smile,0.,1.);
    float raised = clamp(expression.y+side*articulation.y,0.,1.);
    float cheekTone = grain(st*vec2(48.,82.)+3.1);
    float chin = 1.-smoothstep(.006,.025,distance(p,vec2(.007,1.534)));
    // Deep and shallow colour changes follow the curved face, separating
    // sun-exposed areas from the cooler temples and the sides of the neck.
    float temple = smoothstep(.038,.072,p.x)*(1.-smoothstep(.021,.055,abs(p.y-1.63)));
    // 從局部面積及長寬的改變判斷皮膚是攤平還是受擠壓，並讓
    // 壓合的唇緣短暫褪色，鼻翼及臉頰保留較暖的漫射光。
    float bunch = smoothstep(.02,.235,vStrain.x);
    float tension = smoothstep(.024,.29,-vStrain.x);
    float unroll = smoothstep(.025,.36,abs(vStrain.y));
    float warm = .47+.71*cheekTone;
    blush = front*(cheeks*(1.+.26*smile)+.71*nose+.29*chin)*warm;
    vec3 flush = vec3(.077,-.073,-.088) * (blush+.93*lips);
    vec3 tissue = vec3(1.) + (spots-.5)*vec3(.164,.235,.28) + flush - orbit*vec3(.103,.093,.071)*front;
    tissue *= 1.-temple*vec3(.088,.064,.029);
    float mouthPress = lips * (.8*diction.x+.29*diction.y) + .51*bunch*lips;
    tissue *= 1.+mouthPress*vec3(.019,.135,.113);
    tissue *= 1.+front*(cheeks*bunch+.52*nose*diction.w+.34*smile*cheeks)*vec3(.094,-.049,-.074);
    float neck = smoothstep(1.392,1.449,p.y)*(1.-smoothstep(1.509,1.582,p.y))
      *(1.-smoothstep(.051,.109,p.x));
    underJaw = neck * smoothstep(-.024,.027,vCloth.z) * (1.-smoothstep(.034,.094,vCloth.z));
    float atEye = (p.x-living.w)*79.;
    float width = front * (1.-smoothstep(.79,1.21,abs(atEye)));
    float arch = .0039*(1.-atEye*atEye);
    float top = 1.6273 + arch + .0008*atEye - .0024*longFace;
    float tear = 1.6264 - arch + .00052*atEye;
    float crease = 1.-smoothstep(.00016,.00105,abs(p.y-top-.0036-.00038*mottle));
    float inner = 1.-smoothstep(.00046,.0025,abs(p.y-top));
    float lower = 1.-smoothstep(.00029,.00134,abs(p.y-tear));
    // 闔眼時上眼皮攤開，壓淡底圖與靜態遮蔽留下的褶線，保留睫毛根。
    float taut = smoothstep(.05,.71,vLid);
    crease *= 1.-.84*taut;
    scan = mix(scan,vec3(.91,.68,.57),.62*taut);
    diffuseColor.rgb *= 1.+taut*.12;
    eyelid = width*((.21+.19*squint)*crease+(.30-.14*taut)*inner+.14*lower);
    float rimWet = width * (1.-smoothstep(.00011,.00072+texel,abs(p.y-tear+.00036)));
    lipSheen = .56*rimWet*sharp*(.5+.65*pore);
    tissue *= 1.-vec3(.49,.63,.62)*eyelid;
    tissue *= 1.+vec3(.119,.042,.027)*width*
      (1.-smoothstep(.00033,.0028,abs(p.y-tear+.0017)));
    float browShape = clamp((p.x-.012)/.044,0.,1.);
    float eyebrow = 1.641+.0055*sin(3.4*browShape-.32)-.003*browShape;
    float browBase = smoothstep(.008,.017,p.x)*(1.-smoothstep(.044,.059,p.x))*
      (1.-smoothstep(.00081,.0053,abs(eyebrow-p.y)))*front;
    vec2 browPlane = vec2(p.x,p.y-eyebrow);
    float lay = 1.-smoothstep(.02,.47,browShape);
    float tuft = grain(vec2(353.*p.x,611.*p.y));
    float stroke = grain(vec2((browPlane.y-.017*tuft*browPlane.x-lay*p.x)*1768.,187.*p.x));
    browHair = browBase*(.253+.56*stroke+.29*tuft);
    tissue *= 1.-browHair*.81;
    // Break up parallel forehead lines and let the outer lid folds fan
    // away from the temple, with fine detail filtered at walking distance.
    float arcing = p.y + p.x*p.x*(1.84+.47*cheekTone) + .00067*mottle
      + .0015*sin(vCloth.x*114.+living.z);
    float wrinkle = pow(max(0.,cos(972.*arcing+living.z)),8.) *
      (1.-smoothstep(.004,.014,abs(arcing-1.664))) * (1.-smoothstep(.038,.055,p.x))
      * smoothstep(.22,.65,cheekTone)*sharp;
    float corner = p.x-living.w-.012;
    float fold = abs(p.y-1.627+.0013+.0012*mottle+.24*corner);
    float fan = min(fold,abs(fold-.41*corner));
    float crow = smoothstep(.001,.005,corner)*(1.-smoothstep(.007,.023,corner))
      * (1.-smoothstep(.00008,.00106,fan))*sharp;
    float trough = p.y-1.615-7.*pow(abs(p.x-living.w),2.);
    float bag = (1.-smoothstep(.00018,.0015,abs(trough))) *
      (1.-smoothstep(.012,.021,abs(p.x-living.w)));
    float turn = (1.578-p.y) * 42.;
    float ridge = p.x-.018-.0118*turn+.0031*turn*turn-.00031*mottle-.0014*longFace;
    float furrow = 1.-smoothstep(.00015,.00296,abs(ridge));
    float nasolabial = furrow * smoothstep(1.544,1.562,p.y) * (1.-smoothstep(1.574,1.586,p.y));
    float cheekFold = nasolabial*(.53*age+.84*smile+.34*bunch)*(1.-.53*tension);
    float eyeFold = (.61*age+.54*squint+.4*bunch)*crow;
    float foreheadFold = (.69*age+.51*raised)*wrinkle;
    tissue *= 1. - front*.164*cheekFold;
    // 雀斑聚集在顴骨與鼻梁，面積跨越幾個毛孔，按像素足跡衰減。
    vec2 sunPatch = vec2(st.x*381.+1.67*mottle,st.y*468.+2.6*cheekTone);
    float mottling = smoothstep(.69,.953,grain(sunPatch+living.z*.43));
    float sunMark = front*sharp*mottling*(.42+.58*spots)
      * (cheeks+.69*nose+.31*temple)*(.16+.21*age+.091*sin(living.z));
    tissue *= 1.-sunMark*vec3(.61,.93,1.);
    float dots = freckle * (.125+.41*age) * (cheeks + .65*nose);
    float scatterAge = grain(st*188.)*.46+.54;
    tissue *= 1.-front*(dots*sharp + (.21*foreheadFold+.21*age*bag+.26*eyeFold)*scatterAge);
    float crack = 1.-smoothstep(.00011,.00092,abs(mouth));
    float lipLine = grain(vec2(955.*st.x+1.3*mottle+lipU*mouth*143.,98.*st.y));
    float lipGroove = sharp*lips*(1.-smoothstep(.05,.32,lipLine))*(1.-.69*tension);
    float press = (1.-smoothstep(.00025,.0027,abs(mouth+.00062)))*mouthPress;
    tissue *= 1.-.14*lipGroove+.077*press;
    lipSheen += lips*(1.-smoothstep(.00045,.0035,abs(mouth+.0036+.00071*mottle)))
      *(.45+.51*lipLine+.23*articulation.w)*(1.-.51*mouthPress);
    tissue *= 1.-lips*((.31-.14*articulation.w)*crack+.1*(1.-lipLine)*sharp+.14*smoothstep(-.001,.004,mouth));
    float heat = grain(st*37.)-.5;
    float tendon = p.x-.018-.31*(p.y-1.44);
    float throatRelief = exp(-6900.*tendon*tendon)*underJaw;
    vec3 throat = vec3(.89,.839,.797) + heat*vec3(.092,.137,.133)
      + .089*throatRelief + (spots-.5)*vec3(.123,.164,.199);
    float transition = complexion*(.58+.42*smoothstep(.035,.075,vCloth.z));
    diffuseColor.rgb *= mix(mix(vec3(1.),throat,neck),scan*tissue,transition);
    diffuseColor.rgb *= (1.+.094*mottle + (.106*(pore-.5)+.028*noise)*sharp)
      *(1.-underJaw*vec3(.176,.237,.246));
    diffuseColor.rgb = mix(diffuseColor.rgb,beardTone*(.65+cheekTone),.47*browHair);
    if (living.y > .0 && p.y>1.485 && p.y<1.657 && p.x<.107) {
      ${beardFibre}
    }
    // 毛孔和唇紋沿曲面的局部切線改變法線，特寫轉身時細節仍固定於皮膚。
    float ridges = grain(vec2(st.x*394.+.76*mottle,st.y*1405.+1.32*spots));
    float reliefSkin = (pore-.5)*.000059*(1.-.45*tension) + (ridges-.5)*(.000023+.000038*bunch);
    float heightSkin = (reliefSkin - freckle*.000053 + lipLine*lips*.000103) * sharp
      - .000061*lipGroove
      + .000103*mottle + .00142*throatRelief - front*(crease*width*.00031
      + foreheadFold*.00016+eyeFold*.00019+cheekFold*.00037 + crack*lips*.00022);
    vec3 dxSkin = dFdx(-vViewPosition);
    vec3 dySkin = dFdy(-vViewPosition);
    vec3 U = cross(dySkin,normal);
    vec3 V = cross(normal,dxSkin);
    float det = dot(dxSkin,U)*faceDirection;
    vec3 slope = U*dFdx(heightSkin)+V*dFdy(heightSkin);
    normal = normalize(normal - sign(det)*slope/max(abs(det)+3.32*length(slope),1.e-10));
    float forehead = front*(1.-smoothstep(.019,.051,abs(p.y-1.668)))*(1.-smoothstep(.009,.051,p.x));
    roughnessFactor = clamp(.543 + .13*mottle + sharp*noise*.071 - lips*.081 - lipSheen*.177
      - .084*front*nose - .061*forehead - .036*unroll + .053*bunch + .176*facialHair + .12*browHair,.29,.83);
    float ear = smoothstep(.063,.077,p.x)*(1.-smoothstep(.023,.048,abs(p.y-1.605)))
      *(1.-smoothstep(.025,.051,abs(vCloth.z-.004)));
    translucent = ear + front*(.43*nose+.22*cheeks+.49*lips+.34*width);
  } else if (eyeball > .5) {
    ${cornea}
  } else if (vMask.z == 0. && vMask.x > 1.1 && vMask.x < 1.4) {
    float margin = abs(vMask.x-1.25)/.12;
    float thinEdge = 1.-smoothstep(.02,.21,vMask.y);
    float enamelStripe = grain(vec2(vMask.x*145.,vMask.y*1.7));
    float incisor = clamp((vMask.x-1.25)/.12,-1.,1.);
    float wet = grain(vec2(incisor*3.,.52*vMask.y));
    float gum = smoothstep(.18,.9,vMask.y);
    vec3 enamelTint = vec3(.938,.956,1.)+vec3(-.078,.024,.079)*thinEdge;
    enamelTint *= 1.-vec3(.18,.29,.36)*gum;
    diffuseColor.rgb *= enamelTint*(.953+.076*enamelStripe)*(1.-.21*margin*margin);
    roughnessFactor = .343+.123*margin+.087*wet;
  } else if (abs(vMask.z-15.) < .1) {
    // 眉毛末梢比像素細，混入下方膚色來減少遠處的黑線和鋸齒。
    float stem = sin(-3.14159*vMask.x);
    float density = mix(.47,.79,stem*sharp);
    float individual = grain(vCloth.xy*vec2(392.,197.));
    diffuseColor.rgb = mix(diffuseColor.rgb*.49,beardTone*(.69+.64*individual),density);
    roughnessFactor = .75;
  } else if (abs(vMask.z-9.) < .45) {
    roughnessFactor = .289 + noise * .091;
    metalnessFactor = .86;
  } else if (abs(vMask.z-10.) < .45) {
    roughnessFactor = .212;
  } else if (fibre>.5) {
    ${hairFibre}
  }
`;

export const scatter = `
  float rim = 1. - clamp(dot(normal,normalize(vViewPosition)),.0,1.);
  float soft = .061 + .106*rim;
  #if NUM_DIR_LIGHTS > 0
    float nl = dot(normal,directionalLights[0].direction);
    soft += .183*max(0.,.68-abs(nl+.14));
    float daylight = smoothstep(.08,2.72,directionalLights[0].color.r);
    outgoingLight += diffuseColor.rgb*fibre*pow(rim,2.4)*mix(.085,.57,daylight);
    soft *= mix(.136,1.,daylight);
    highlights *= mix(.046,1.,daylight);
    eyeWetness *= mix(.037,1.,daylight);
    corneaLight *= mix(.12,1.,daylight);
  #endif
  if (skinArea>.5) {
    // 唇膜在橫光下可能蓋掉原本的膚色。讓高光平滑滾降，保留唇紋。
    vec3 gloss = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
    float peak = max(gloss.r,max(gloss.g,gloss.b));
    float film = clamp(.69*lips+.66*lipSheen,0.,1.);
    outgoingLight -= gloss * film * peak / (.205 + peak);
    float broad = dot(outgoingLight,vec3(.30,.52,.18));
    float warm = 1.-smoothstep(.11,.51,broad);
    // Roll off direct light on the oily brow and cheeks in linear space.
    float exposed = smoothstep(.48,1.36,broad)*complexion;
    outgoingLight *= (vec3(.931,.939,.952)+vec3(.045,.063,.081)*warm)*(1.-.17*exposed);
    outgoingLight += diffuseColor.rgb * vec3(1.17,.79,.679) * soft * (1.-facialHair)
      * (1.-.61*eyelid-.63*browHair) * (1.+.11*blush)*(1.-.55*underJaw);
    #if NUM_DIR_LIGHTS > 0
      // 薄皮膚的暖色透光以實際照明為上限，逆光耳輪和鼻翼最明顯。
      vec3 eyeDir = normalize(vViewPosition);
      float back = max(0.,dot(-eyeDir,directionalLights[0].direction));
      float wrap = max(0.,1.-abs(nl+.18)*1.15);
      float thin = translucent*(.17+rim)*(.19+.81*back)*wrap*daylight;
      outgoingLight += vec3(.53,.102,.045)*thin*min(.45,broad+.026);
      // 逆光沿面頰邊緣顯出細絨毛，避免在鬍鬚、鼻孔或眉弓覆蓋第二層反光。
      float nap = smoothstep(.41,.86,rim) * (1.-smoothstep(.90,1.,rim));
      float peach = (1.-facialHair)*(1.-lips)*(1.-browHair)*(1.-eyelid);
      outgoingLight += vec3(1.,.81,.6)*nap*peach*daylight*complexion
        *(.1+.9*back)*(.68+.56*sharp*noise)*min(.064,broad*.41);
      float sky = smoothstep(-.16,.58,dot(reflect(-eyeDir,normal),viewMatrix[1].xyz));
      outgoingLight += vec3(.76,.84,.93)*sky*lipSheen*daylight*min(.097,broad*.22);
    #endif
  }
  outgoingLight += vec3(.96,.99,1.) * highlights;
  if (eyeball > .5) {
    vec3 wetSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
    outgoingLight -= wetSpecular*.53;
    outgoingLight = outgoingLight/(1.+outgoingLight*.69) + corneaLight + eyeWetness*vec3(.76,.821,.90);
  }
`;
