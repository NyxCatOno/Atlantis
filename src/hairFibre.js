// 頭皮採緯度和經度，凸起的髮束沿自身方向取樣。依投影大小淡出細絲，
// 只在原來的人物著色器裡改變髮色、反光和髮根覆蓋，不另疊透明表面。
export default `
  roughnessFactor = .71 + noise*.064;
  float closeRoot = facialDetail ? (1.-smoothstep(1.05,2.21,vViewPosition.z))
    * smoothstep(1.63,1.666,vCloth.y)*smoothstep(.006,.053,vCloth.z) : 0.;
  float hairEdge = .0;
  if (vMask.y > .001 || vMask.y < -.001) {
    bool baseHair = vMask.y > .001;
    float rise = abs(vMask.y);
    float wind = -sin(6.2831853*vMask.x+.11*cos(living.z));
    float sweep = wind*(.094*rise+.011*sin(8.*rise+living.z*.11));
    float wave = .008*sin(5.*rise+living.z*.37+vMask.x*25.13274);
    float flow = baseHair ? (vMask.x-sweep+wave)*627. : vMask.x*12.+.21*sin(rise*8.+living.z);
    bool plait = vMask.y < -1.05;
    if (plait) {
      flow = vMask.x*32. + 1.67*sin(3.7*rise+living.z) + .34*sin(14.*rise+vMask.x*7.);
    }
    float footprint = fwidth(flow);
    float fine = 1.-smoothstep(.32,1.12,footprint);
    float medium = 1.-smoothstep(.71,2.61,footprint);
    float phase = flow + .36*sin(13.*rise+.68*flow);
    float glints = grain(vec2(phase,rise*4.17));
    float tuft = grain(vec2(phase*.28,rise*3.03));
    float clump = grain(vec2(phase*.077,rise*2.67));
    float filament = (glints-.5)*fine + .63*(tuft-.5)*medium + .28*(clump-.5);
    vec2 gradient = vec2(dFdx(flow),dFdy(flow));
    vec3 comb = dFdx(vViewPosition)*gradient.y - dFdy(vViewPosition)*gradient.x;
    vec3 tangent = comb*inversesqrt(max(1.e-19,dot(comb,comb)));
    if (baseHair) {
      // 髮根倚著皮膚生長，順梳理方向留下細小縫隙。
      float irregular = .008*sin(vMask.x*248.+living.z)+.016*(tuft-.5)+.023*(clump-.5);
      // 頭皮前緣以沿髮流的細絲分出根部，不讓整個三角面一起截斷。
      float rootsFlow = grain(vec2(flow*2.48+.34*tuft,3.31*rise));
      float line = rise + .62*irregular + .033*(glints-.5)*medium + .043*(rootsFlow-.5)*fine;
      // 側臉斜掠髮際時，內側的殼面原本會透過髮根間隙露成一整塊黑面。
      // 沿耳前逐漸疏開髮束，保留下面顳骨和獨立的鬢髮。
      float temple = smoothstep(.061,.074,abs(vCloth.x))
        * smoothstep(-.014,.012,vCloth.z)*(1.-smoothstep(1.646,1.673,vCloth.y));
      if (!gl_FrontFacing && temple>.12) discard;
      line -= temple*(.039+.027*(glints-.5));
      // 髮束先隨頭皮起伏，最外緣改由實際散髮補齊。縮小切口的振幅，
      // 讓側光下的髮線不再沿著底層網格呈鋸齒狀。
      line -= closeRoot*(.029*(glints-.5)*medium+.04*(rootsFlow-.5)*fine+.33*irregular);
      if (line<.074-.013*closeRoot) discard;
      float roots = 1.-smoothstep(.072,.138,line);
      vec3 scalp = vec3(.35,.16,.085)*(.61+.31*rootsFlow)*(1.-.16*living.x);
      diffuseColor.rgb = mix(diffuseColor.rgb,scalp,roots*(.27+.31*glints+.25*roots));
      diffuseColor.rgb += vec3(.069,.038,.018)*temple*(.36+.72*clump);
      hairEdge = closeRoot*(1.-smoothstep(.069,.133,line))*(.99-.23*rootsFlow);
    }
    // 相鄰髮束的朝向不同。將法線差納入粗糙度估算，避免整個頭頂像光滑硬殼。
    vec3 across = cross(normal,tangent);
    float tilt = .46*filament + .19*(clump-.5);
    normal = normalize(normal + across*tilt + tangent*((tuft-.5)*.16));
    if (baseHair) {
      float strand = grain(vec2(flow*1.13,rise*24.))-.5;
      nonPerturbedNormal = normalize(normal + across*(1.37*strand) + tangent*(.52*noise));
      vec3 view = normalize(vViewPosition);
      float grazing = 1.-max(0.,dot(view,normal));
      normal = normalize(normal + view*(.147*grazing));
    }
    // 角質層的帶狀反光橫跨髮束，隨頭部旋轉及日照方向移動。
    float sheen = 0.;
    #if NUM_DIR_LIGHTS > 0
      vec3 halfLight = normalize(normalize(vViewPosition)+directionalLights[0].direction);
      float along = dot(halfLight,tangent)+.16*(clump-.5);
      float sun = max(0.,dot(normal,directionalLights[0].direction));
      sheen = exp(-37.*along*along)*(.19+.81*sun)*medium;
      if (facialDetail && vViewPosition.z<2.24) {
        hairTransmission = (.11+.24*glints)*medium*exp(-9.*along*along);
      }
    #endif
    diffuseColor.rgb *= max(.32,1.14+1.04*filament+.13*sharp*noise);
    diffuseColor.rgb += vec3(.041,.029,.018)*sheen*(.31+glints);
    roughnessFactor = .799-.062*sheen-.091*filament;
    if (!baseHair) {
      // 髮辮的寬束有不同捻向，內部仍有一束束明暗不一的髮絲。
      float curl = grain(vec2(flow*2.93+.83*tuft,.91*rise));
      float strand = (curl-.5)*fine + .88*(glints-.5)*medium;
      float tint = .65*strand + .32*(tuft-.5);
      diffuseColor.rgb *= 1.15 + tint;
      diffuseColor.rgb += vec3(.031,.016,.009)*max(0.,strand+.25)*(.36+.67*sheen);
      roughnessFactor -= .064+.149*strand;
      if (plait) {
        // 每股辮子有緩緩分岔、收攏的髮綹。近距離由細絲打散反光，
        // 對焦落在眼睛時仍能讀出較寬髮綹的轉折與遮蔽。
        float bend = flow*.19 + .37*sin(3.9*rise+.15*flow);
        float bundle = grain(vec2(bend,.81*rise));
        float stroke = grain(vec2(flow*.48+.78*bundle,rise*1.32));
        float fringe = smoothstep(.43,.89,stroke)*medium;
        float crest = smoothstep(.27,.84,bundle) * (.36+.64*fringe);
        float groove = sin(flow*1.24+2.1*bundle+.54*rise+living.z);
        float streak = smoothstep(.19,.95,groove)*medium;
        float split = (.78*stroke+.48*bundle-.63)*medium;
        float lay = (.19+.84*medium)*(.35+.65*sheen);
        normal = normalize(normal + across*(1.06*split+.29*strand+.22*groove*medium));
        nonPerturbedNormal = normalize(normal + across*(filament+.62*strand));
        diffuseColor.rgb *= (.26+.46*stroke+.34*bundle+.77*crest)*(.99+.45*groove*medium);
        diffuseColor.rgb += vec3(.231,.134,.077)*lay*(.47*crest+.36*fringe
          +streak*(.47+1.18*crest))*(.87+.49*filament);
        roughnessFactor = clamp(.86-.21*crest-.106*strand,.54,.93);
        hairTransmission *= .39+1.21*fringe;
      }
    }
  } else {
    // 細鬚和鬢角的末梢讓膚色透出，保留個人的底髮色和灰白鬚。
    float tip = smoothstep(.29,.99,-vMask.x);
    // 極近距離的前額散髮在髮根處比一個像素還細，降低黑色斷點的對比。
    hairEdge = closeRoot*(1.-smoothstep(.034,.54,-vMask.x))*.57;
    if (vMask.x < -1.5) {
      float strand = follicle(vec2(floor(-vMask.x),.53));
      float grey = smoothstep(.48,.84,living.x)*smoothstep(.59,.76,strand);
      tip = fract(-vMask.x);
      diffuseColor.rgb *= (.51+.67*strand)*(.68+.57*tip);
      diffuseColor.rgb += vec3(.36,.31,.24)*grey*(.42+.58*tip);
      roughnessFactor = .76-.13*grey;
    }
    diffuseColor.rgb *= 1.08+.19*sharp*noise;
    diffuseColor.rgb += vec3(.039,.022,.014)*(.11+.48*tip);
  }
  if (hairEdge>.0) {
    vec3 tint = vec3(.41,.197,.114)*skinTone*(.84+.19*sharp*noise);
    diffuseColor.rgb = mix(diffuseColor.rgb,tint,hairEdge);
    // 前額細絲側面的反光隨覆蓋率降低。
    roughnessFactor = mix(roughnessFactor,.79,hairEdge);
  }
`;

// 皮膚上的鬚根與立體鬍鬚沿同一條下頜線漸淡，保留嘴角和耳輪的膚色。
export const beardFibre = `
  float beardU = atan(vCloth.x,vCloth.z-.018)*.079;
  float jaw = 1.54 + 1.19*max(.0,p.x-.014) + .002*sin(255.*p.x)
    + .019*smoothstep(.052,.067,p.x);
  float along = p.y-jaw + mottle*.009 + .0028*sin(164.*vCloth.x+living.z);
  float shade = (1.-smoothstep(-.014,.016,along)) * smoothstep(1.499,1.526,p.y);
  float temple = smoothstep(.054,.069,p.x)*(1.-smoothstep(.073,.083,p.x))
    * smoothstep(.017,.033,vCloth.z)*(1.-smoothstep(.045,.066,vCloth.z))
    * (1.-smoothstep(1.621,1.648,p.y));
  float lipArc = p.y-1.565+.0055*pow(min(1.,p.x/.027),2.)+.0017*mottle;
  float moustache = (1.-smoothstep(.0017,.0071,abs(lipArc))) *
    (1.-smoothstep(.021,.032,p.x)) * (.38+.62*smoothstep(.0,.006,p.x));
  float corner = (1.-smoothstep(.003,.012,abs(p.x-.026)))
    * (1.-smoothstep(.002,.011,abs(p.y-1.554)));
  float density = max(shade,max(moustache,corner*.59))*smoothstep(-.016,.048,vCloth.z);
  density = max(density,temple*.87)*(1.-lips*.76);
  float dy = p.y-1.565;
  float fan = smoothstep(.01,.089,abs(beardU));
  float lay = beardU*1896.+dy*sign(vCloth.x)*mix(-763.*fan,1160.,moustache);
  lay += .67*sin(dy*356. + beardU*103.) + .42*mottle;
  float strands = grain(vec2(lay,p.y*262.));
  float follicles = grain(vec2(lay*.32,p.y*141.));
  float chinCurl = grain(vec2(lay*.081,p.y*98.));
  float strandTone = (strands-.52)*.94*sharp+(follicles-.5)*.64;
  float rootsCover = clamp(living.y*1.39 + strandTone + .42*(chinCurl-.5),.0,1.);
  facialHair = density*rootsCover;
  // 鹽胡椒色保留深色毛根，部分灰白毛集中成小簇。只在近距離保留單根對比。
  float salt = smoothstep(.67,.89,strands*.53+follicles*.47);
  float silver = smoothstep(.52,.84,living.x)*salt*sharp;
  vec3 roots = beardTone*max(.27,.73+strandTone+.41*(chinCurl-.5))
    + diffuseColor.rgb*vec3(.072,.057,.044) + vec3(.26,.22,.17)*silver;
  diffuseColor.rgb = mix(diffuseColor.rgb,roots,facialHair*.95);
`;
