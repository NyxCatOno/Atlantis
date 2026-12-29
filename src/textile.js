import marketDetails from './marketDetails.js';

// 細紗按實際公尺換算，像素蓋過數根纖維時逐漸只留下染色與緞帶。
export default `
  ${marketDetails}
  // 皮帶和鞋面以帶長及橫向裁邊定位。所有紋理隨原來的足骨和腰帶一起運動。
  if (abs(vMask.z - 14.) < .1 && vMask.x > .001) {
    float width = abs(vMask.y);
    float fine = 1. - smoothstep(.0015,.0049,texel);
    float scuff = grain(vec2(vMask.x*58.,vMask.y*11.));
    float ridge = 1. - smoothstep(.026,.147,abs(width-.837));
    float aa = min(.131,fwidth(vMask.y));
    float seam = (1. - smoothstep(.009,.083 + aa*.5,abs(width-.664))) * fine;
    float stepUV = 173.*vMask.x + .144*scuff;
    float thread = seam * (.19+.81*smoothstep(-.19,.36,cos(6.283185*stepUV)));
    diffuseColor.rgb *= .792+.384*scuff + .39*ridge - .53*seam;
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.49,.294,.122),thread*fine*.613);
    roughnessFactor -= fine * (.183*ridge+.093*thread);
  }
  if (vMask.x > 1.5) {
    float bolt = floor(vMask.x) - 2.;
    vec2 clothST = vec2(fract(vMask.x), vMask.y);
    float repeatWidth = bolt < 1. ? 1.23 : bolt < 2. ? .483 : bolt < 3. ? .478 : 1.112;
    clothST.x *= repeatWidth;
    float fibreScale = .86+.3*fract(living.z*.296);
    float neck = bolt == 0. ? smoothstep(1.247,1.301,vCloth.y) : 0.;
    vec2 loomST = clothST;
    float crinkle = sin(19.*loomST.x + 7.*loomST.y + living.z);
    loomST.x += .0021*crinkle + .0011*sin(loomST.y*31.-.68*crinkle);
    loomST.y += .0013*sin(37.*loomST.x+11.*loomST.y+living.z);
    vec2 crimp = loomST * vec2(409.,443.) * fibreScale;
    crimp += vec2(.109,.142) * sin(crimp.yx * .28 + 2. * sin(crimp.xy * .051));
    vec2 visibleThreads = 1. - smoothstep(vec2(.21),vec2(.58),fwidth(crimp));
    vec2 spun = sin(crimp * 6.283185) * visibleThreads;
    float interlace = sin(crimp.x * 3.14159) * sin(crimp.y * 3.14159);
    float reliefThread = mix(spun.x, spun.y, .5 + .48 * interlace);
    float slub = sin(clothST.y * 792. + .46 * sin(clothST.x * 38.))
               * cos(clothST.y * 208. - 17. * clothST.x);
    float wear = sin(clothST.x * 181. - 1.87 * cos(clothST.y * 17.)) *
                 cos(clothST.x * 92. + 16. * clothST.y);
    float bandHeight = mix(bolt == 1. ? .014 : bolt == 3. ? .023 : .021,.043,neck);
    float coordinate = clothST.y / bandHeight;
    // 領口的周長較衣襬短，按肩部曲率收窄紋樣。袖緣與披肩採雙排暗經。
    float threadX = clothST.x*mix(23.,13.,neck);
    vec2 pattern = vec2(threadX,coordinate);
    vec2 lineWidth = clamp(fwidth(pattern),.009,.47);
    // 以人物固定的染色參數選擇素邊、雙道、點列、折線、菱形和海波紋。
    float loom = mod(floor(living.z)+3.*bolt,8.);
    float phase = fract(pattern.x);
    float satin = abs(coordinate-.5);
    float guide = abs(satin-.338);
    float sewing = mix(.6,1.,smoothstep(.22,.73,sin(clothST.x * 893.)));
    float goldLine = 1. - smoothstep(.023,.066+lineWidth.y,guide);
    float border = 1. - smoothstep(.386,.496,satin);
    float design = 0.;
    float welt = .274;
    vec3 silk = vec3(.68,.381,.11);
    if (loom < 2.) {
      welt = 0.;
    } else if (loom < 3.) {
      silk = vec3(.79,.67,.46);
    } else if (loom < 4.) {
      float dots = length(vec2(fract(phase*2.)-.5, (coordinate-.5)*.89));
      design = 1. - smoothstep(.069,.134+lineWidth.x,dots);
      silk = vec3(.843,.774,.56);
    } else if (loom < 5.) {
      float chevron = abs(abs(phase-.5)*1.17-coordinate+.223);
      design = 1. - smoothstep(.021,.063+lineWidth.x,chevron);
      silk = vec3(.54,.314,.126);
    } else if (loom < 6.) {
      float wave = abs(.5+.206*sin(pattern.x*6.283185)-coordinate);
      design = 1. - smoothstep(.031,.073+lineWidth.x,wave);
      silk = vec3(.752,.641,.438);
    } else if (loom < 7.) {
      float diamond = abs(abs(phase-.5) + satin - .344);
      design = 1. - smoothstep(.025,.068+lineWidth.x,diamond);
    } else {
      float braid = abs(abs(phase - .5) - satin);
      design = 1. - smoothstep(.042,.074+lineWidth.x,braid);
      welt = .45;
    }
    float edgeAmount = max(.59 * design * border, welt * sewing * goldLine) *
                       (1. - smoothstep(.18,.45,max(lineWidth.x,lineWidth.y)));
    float nap = grain(loomST*vec2(171.,312.));
    float cloud = grain(clothST*vec2(31.,19.));
    float twist = grain(loomST*vec2(11.,382.));
    float warp = grain(loomST*vec2(254.,14.));
    float weft = grain(loomST*vec2(8.,128.));
    float overlap = (warp-.49)*(weft-.51);
    float faded = grain(loomST*vec2(5.,9.));
    float density = 1.-smoothstep(.002,.007,max(fwidth(clothST.x),fwidth(clothST.y)));
    float hemstitch = 1.-smoothstep(.00036,.0013+fwidth(clothST.y),
      abs(clothST.y-bandHeight*1.12-.00022*(cloud-.54)));
    float stitch = (.58+.37*sin(clothST.x*1276.))*hemstitch*density;
    float hem = 1. - smoothstep(.0002,.00079+fwidth(clothST.y),abs(clothST.y-.0024));
    float trim = .84*hem + .6*hemstitch;
    float foldHeight = .000144*reliefThread + .00057*edgeAmount + .00034*wear
      + density*(.00031*nap+.00019*twist+.00038*stitch+.00028*warp) + .00096*cloud
      + .00061*weft + .00071*trim;
    vec3 tx = dFdx(-vViewPosition);
    vec3 ty = dFdy(-vViewPosition);
    vec3 sideX = cross(ty, normal);
    vec3 sideY = cross(normal, tx);
    float det = dot(tx, sideX) * faceDirection;
    vec3 ridge = sideX*dFdx(foldHeight) + sideY*dFdy(foldHeight);
    float across = fwidth(clothST.y);
    normal = normalize(normal - sign(det)*ridge/max(abs(det)+1.22*length(ridge),1.e-10));
    float sheen = pow(clamp(1. - abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
    float yarnTone = 1. + .162*reliefThread + .061*slub *
                    (1.-smoothstep(.002,.006,across)) + .053*wear;
    float coarse = 1. - smoothstep(.0016,.008,max(fwidth(loomST.x),fwidth(loomST.y)));
    yarnTone *= .791+.189*cloud+.176*faded+.09*weft
      + density*(.137*(nap-.5)+.152*(twist-.5)+.211*(warp-.5)+.159*overlap);
    float stripe = (1.-smoothstep(.00035,.0019+across,abs(clothST.y-bandHeight*1.29)))
      + .64*(1.-smoothstep(.00013,.00091+across,abs(clothST.y-bandHeight*1.46)));
    float lock = .826+.174*sin(threadX*134. + 1.32*warp)*density;
    yarnTone *= 1.+coarse*(.51*trim-.33*stripe);
    diffuseColor.rgb *= yarnTone * (1. + .22*sheen);
    diffuseColor.rgb = mix(diffuseColor.rgb,silk*(.58+.69*nap),(.77*edgeAmount + stitch*.42+.27*stripe*coarse)*lock);
    roughnessFactor = clamp(.842 - .39*edgeAmount - .129*sheen + .086*spun.x,.3,.95);
  }
`;
