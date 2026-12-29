import hairFibre, { beardFibre } from './hairFibre.js';

// 所有細節鎖在綁定姿勢的公尺座標上，轉頭或變換姿勢時不會滑動。
export const uniforms = `
  uniform sampler2D skinMap;
  uniform vec3 swatches[4];
  uniform vec4 living;
  uniform vec3 beardTone, eyeTone;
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
  float browHair = 0.;
  float underJaw = 0.;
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
    lips = front * (1. - smoothstep(.004,.011,length((p-vec2(0.,1.556))*vec2(.4,1.))));
    float cheekTone = grain(st*vec2(48.,82.)+3.1);
    float chin = 1.-smoothstep(.006,.025,distance(p,vec2(.007,1.534)));
    float warm = .53+.55*cheekTone;
    blush = front*(cheeks+.59*nose+.29*chin)*warm;
    vec3 flush = vec3(.068,-.084,-.096) * (blush+1.02*lips);
    vec3 tissue = vec3(1.) + (spots-.5)*vec3(.164,.235,.28) + flush - orbit*vec3(.103,.093,.071)*front;
    float neck = smoothstep(1.392,1.449,p.y)*(1.-smoothstep(1.509,1.582,p.y))
      *(1.-smoothstep(.051,.109,p.x));
    underJaw = neck * smoothstep(-.024,.027,vCloth.z) * (1.-smoothstep(.034,.094,vCloth.z));
    float atEye = (p.x-living.w)*79.;
    float width = front * (1.-smoothstep(.79,1.21,abs(atEye)));
    float arch = .0039*(1.-atEye*atEye);
    float top = 1.6273 + arch + .0008*atEye - .0024*smoothstep(.02917,.02954,living.w);
    float tear = 1.6264 - arch + .00052*atEye;
    float crease = 1.-smoothstep(.00016,.00105,abs(p.y-top-.0036-.00038*mottle));
    float inner = 1.-smoothstep(.00046,.0025,abs(p.y-top));
    float lower = 1.-smoothstep(.00029,.00134,abs(p.y-tear));
    eyelid = width*(.25*crease+.32*inner+.18*lower);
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
    float arcing = p.y + p.x*p.x*2.08 + .00045*mottle;
    float wrinkle = pow(max(0.,cos(1080.*arcing+living.z)),10.) *
      (1.-smoothstep(.004,.014,abs(arcing-1.664))) * (1.-smoothstep(.038,.055,p.x));
    float trough = p.y-1.615-7.*pow(abs(p.x-living.w),2.);
    float bag = (1.-smoothstep(.00018,.0015,abs(trough))) *
      (1.-smoothstep(.012,.021,abs(p.x-living.w)));
    float furrow = 1. - smoothstep(.0006,.0027,abs(p.x-.018-(1.577-p.y)*.49));
    float nasolabial = furrow * smoothstep(1.544,1.562,p.y) * (1.-smoothstep(1.574,1.586,p.y));
    tissue *= 1. - front*age*.159*nasolabial;
    float dots = freckle * (.125+.41*age) * (cheeks + .65*nose);
    float scatterAge = grain(st*188.)*.46+.54;
    tissue *= 1.-front*(dots*sharp + (.209*wrinkle+.31*bag)*age*scatterAge);
    float mouth = p.y-1.556+.0012*cos(187.*p.x)-.00084*mottle;
    float crack = 1.-smoothstep(.00011,.00092,abs(mouth));
    float lipLine = grain(vec2(955.*st.x,98.*st.y));
    tissue *= 1.-lips*(.33*crack+.185*(1.-lipLine)*sharp);
    float heat = grain(st*37.)-.5;
    vec3 throat = vec3(.93,.882,.841) + heat*vec3(.092,.137,.133);
    float transition = complexion*(.58+.42*smoothstep(.035,.075,vCloth.z));
    diffuseColor.rgb *= mix(mix(vec3(1.),throat,neck),scan*tissue,transition);
    diffuseColor.rgb *= (1.+.157*mottle + (.21*(pore-.5)+.044*noise)*sharp)
      *(1.-underJaw*vec3(.142,.187,.197));
    diffuseColor.rgb = mix(diffuseColor.rgb,beardTone*(.65+cheekTone),.47*browHair);
    if (living.y > .0 && p.y>1.485 && p.y<1.657 && p.x<.107) {
      ${beardFibre}
    }
    // 毛孔和唇紋沿曲面的局部切線改變法線，特寫轉身時細節仍固定於皮膚。
    float heightSkin = (pore*.000058 - freckle*.000058 + lipLine*lips*.000133) * sharp
      + .000124*mottle - front*(crease*width*.00031 + age*wrinkle*.000105);
    vec3 dxSkin = dFdx(-vViewPosition);
    vec3 dySkin = dFdy(-vViewPosition);
    vec3 U = cross(dySkin,normal);
    vec3 V = cross(normal,dxSkin);
    float det = dot(dxSkin,U)*faceDirection;
    vec3 slope = U*dFdx(heightSkin)+V*dFdy(heightSkin);
    normal = normalize(normal - sign(det)*slope/max(abs(det)+3.32*length(slope),1.e-10));
    roughnessFactor = clamp(.563 + .123*mottle + sharp*noise*.084 - lips*.169
      - .096*front*nose + .161*facialHair + .12*browHair,.344,.83);
  } else if (eyeball > .5) {
    vec2 cornea = (vMask.xy-.5)*6.37;
    float lidDepth = smoothstep(.02917,.02954,living.w);
    float towardNose = -cornea.x * sign(vCloth.x);
    vec2 q = (cornea-gaze*.81-vec2(-.026*sign(vCloth.x),.073-.035*lidDepth))*.97;
    // 由轉頭後的角膜切線估計視線偏角。色素層在角膜後方，斜視時只有虹膜位移。
    vec3 eyeRay = normalize(vViewPosition);
    vec3 rx = dFdx(-vViewPosition);
    vec3 ry = dFdy(-vViewPosition);
    vec2 cx = dFdx(cornea);
    vec2 cy = dFdy(cornea);
    float hand = sign(cx.x*cy.y-cx.y*cy.x);
    vec3 tx = (rx*cy.y-ry*cx.y)*hand;
    vec3 ty = (ry*cx.x-rx*cy.x)*hand;
    vec2 sight = vec2(dot(eyeRay,tx)/max(length(tx),1.e-9), dot(eyeRay,ty)/max(length(ty),1.e-9));
    sight = clamp(sight,vec2(-.89),vec2(.89));
    q -= .102*sight;
    float radius = length(q);
    float a = atan(q.y,q.x);
    float high = .61-.263*lidDepth-.137*cornea.x*cornea.x-.038*towardNose;
    float low = -.677+.124*cornea.x*cornea.x-.031*towardNose;
    float cove = smoothstep(-.12,.54,high-cornea.y);
    float border = smoothstep(.91,2.14,abs(cornea.x));
    float light = (.36+.64*cove)*(.61+.39*smoothstep(-.06,.39,cornea.y-low))*(1.-.59*border);
    float aa = clamp(fwidth(radius),.014,.18);
    float streak = grain(vec2(32.*a,4.*radius))-.5;
    float spoke = grain(vec2(19.*a+4.*radius,9.*radius));
    float halo = 1.-smoothstep(.026,.17,abs(radius-.55-.085*streak));
    vec3 pigment = vec3(.066,.036,.019)*eyeTone*(.97+streak*.81+.72*spoke);
    pigment += vec3(.021,.012,.003)*halo;
    pigment *= (1.-.79*smoothstep(.76,.98,radius))*(1.-.45*cornea.y);
    // 放射狀纖維、瞳孔周圍的色素環及虹膜外緣。筆觸比像素窄時收斂成平均色。
    float closeEye = 1.-smoothstep(.033,.157,aa);
    float spokes = grain(vec2(55.*a+streak, 3.*radius + spoke));
    float crypt = grain(q*vec2(15.,17.) + 1.3*spoke);
    float ring = radius-.546-.048*streak-.083*(spoke-.5);
    float band = (1.-smoothstep(.018,.086,abs(ring)))*(.2+.8*crypt);
    pigment *= 1.+closeEye*(.34*(crypt-.5)+.89*(spokes-.5));
    pigment += vec3(.049,.023,.008)*band*closeEye;
    pigment *= .82+.18*smoothstep(.38,.68,radius);
    pigment *= .77+.23*smoothstep(.048,.54,.47-cornea.y);
    float pupil = .426+.033*sin(living.z);
    #if NUM_DIR_LIGHTS > 0
      pupil += .12-.173*smoothstep(.09,2.35,directionalLights[0].color.r);
    #endif
    pigment = mix(vec3(.0019,.0014,.0012),pigment,smoothstep(pupil-aa*.6,pupil+aa*.58,radius));
    vec3 white = diffuseColor.rgb*vec3(.47,.493,.52);
    float canthus = smoothstep(1.39,1.91,towardNose);
    float vessel = grain(vec2(cornea.x*5.,cornea.y*32.+3.5*grain(cornea*4.)));
    white *= 1.-vec3(.032,.188,.226)*closeEye*border*smoothstep(.63,.96,vessel);
    float red = smoothstep(.63,.91,grain(3.24*cornea+sin(5.*cornea.yx)));
    white *= 1.-vec3(.047,.26,.284)*border*(1.+.77*red);
    white = mix(white,vec3(.34,.103,.076),canthus);
    diffuseColor.rgb = mix(pigment,white,smoothstep(.917-aa*.45,1.04+aa*.55,radius))*light;
    // 濕潤的角膜反射天空與光源方向。眼球轉動時，反光不會鎖死在瞳孔上。
    vec2 glint = vec2(-.26,.154-.19*lidDepth);
    #if NUM_DIR_LIGHTS > 0
      glint += .17*directionalLights[0].direction.xy;
    #endif
    vec2 reflected = cornea - .24*gaze - .31*sight;
    float point = length(reflected-glint);
    float skyPatch = length((reflected-glint)*vec2(.64,1.74));
    float shade = smoothstep(-.083,.24,high-cornea.y);
    float reflectedSky = smoothstep(-.59,.41,reflect(-normalize(vViewPosition),normal).y);
    float meniscus = 1.-smoothstep(.008,.058+aa*.51,abs(cornea.y-low-.054));
    highlights = shade*(1.07*(1.-smoothstep(.025,.091+aa*.31,point))
      + .079*(1.-smoothstep(.032,.36,skyPatch)));
    // 映出大面積的天光和兩側遮簷。瞳孔本身不發光，細亮線沿下瞼的淚膜行走。
    float fresnel = pow(1.-clamp(dot(eyeRay,normal),.0,1.),3.);
    float upperSky = smoothstep(.055,.174+aa,reflected.y+.047*sin(reflected.x*4.1)-sight.y*.17);
    float skyCut = smoothstep(.024,.069+aa,abs(reflected.x+reflected.y*.24+.193));
    float sheet = shade * upperSky*(.48+.52*skyCut)*(.018+.027*reflectedSky);
    float lash = 1.-smoothstep(.014,.059+aa*.36,abs(cornea.y-high+.076));
    float tearFilm = meniscus*(1.-.76*border)*(.22+.78*grain(vec2(q.x*9.,q.y*2.)));
    eyeWetness = sheet*(1.-lash*.66)+.162*tearFilm + .042*fresnel*shade
      + .016*shade*reflectedSky*(1.-smoothstep(.12,.6,abs(cornea.y-.173+.089*cornea.x)));
    roughnessFactor = .154+.025*border;
  } else if (abs(vMask.z-15.) < .1) {
    // 眉毛末梢比像素細，混入下方膚色來減少遠處的黑線和鋸齒。
    float stem = sin(-3.14159*vMask.x);
    float density = mix(.57,.87,stem*sharp);
    diffuseColor.rgb = mix(diffuseColor.rgb*.39,beardTone,density);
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
  #endif
  if (skinArea>.5) {
    float broad = dot(outgoingLight,vec3(.30,.52,.18));
    float warm = 1.-smoothstep(.11,.51,broad);
    outgoingLight *= vec3(.931,.939,.952)+vec3(.045,.063,.081)*warm;
    outgoingLight += diffuseColor.rgb * vec3(1.17,.79,.679) * soft * (1.-facialHair)
      * (1.-.61*eyelid-.63*browHair) * (1.+.11*blush)*(1.-.55*underJaw);
  }
  outgoingLight += vec3(.96,.99,1.) * highlights;
  if (eyeball > .5) {
    outgoingLight = outgoingLight/(1.+outgoingLight*.69) + eyeWetness*vec3(.72,.86,1.);
  }
`;
