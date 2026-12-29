// 頭皮採緯度和經度，凸起的髮束沿自身方向取樣。依投影大小淡出細絲，
// 只在原來的人物著色器裡改變髮色、反光和髮根覆蓋，不另疊透明表面。
export default `
  roughnessFactor = .71 + noise*.064;
  if (vMask.y > .001 || vMask.y < -.001) {
    bool baseHair = vMask.y > .001;
    float rise = abs(vMask.y);
    float wind = -sin(6.2831853*vMask.x+.11*cos(living.z));
    float sweep = wind*(.094*rise+.011*sin(8.*rise+living.z*.11));
    float wave = .008*sin(5.*rise+living.z*.37+vMask.x*25.13274);
    float flow = baseHair ? (vMask.x-sweep+wave)*627. : vMask.x*12.+.21*sin(rise*8.+living.z);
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
      float line = rise + irregular + .073*(glints-.5)*medium;
      if (line<.056) discard;
      float roots = 1.-smoothstep(.052,.148,line);
      diffuseColor.rgb += vec3(.291,.133,.073)*roots*(.74-.48*glints);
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
    #endif
    diffuseColor.rgb *= max(.32,1.14+1.04*filament+.13*sharp*noise);
    diffuseColor.rgb += vec3(.041,.029,.018)*sheen*(.31+glints);
    roughnessFactor = .799-.062*sheen-.091*filament;
  } else {
    // 細鬚和鬢角的末梢讓膚色透出，保留個人的底髮色和灰白鬚。
    float whisker = smoothstep(.47,1.,-vMask.x);
    diffuseColor.rgb *= 1.11+.33*sharp*noise;
    diffuseColor.rgb += vec3(.055,.03,.016)*(.12+.53*whisker);
  }
`;

// 皮膚上的鬚根與立體鬍鬚沿同一條下頜線漸淡，保留嘴角和耳輪的膚色。
export const beardFibre = `
  float beardU = atan(vCloth.x,vCloth.z-.018)*.079;
  float jaw = 1.54 + 1.19*max(.0,p.x-.014) + .002*sin(255.*p.x)
    + .019*smoothstep(.052,.067,p.x);
  float along = p.y-jaw + mottle*.008;
  float shade = (1.-smoothstep(-.013,.012,along)) * smoothstep(1.499,1.526,p.y);
  float temple = smoothstep(.054,.069,p.x)*(1.-smoothstep(.073,.083,p.x))
    * smoothstep(.017,.033,vCloth.z)*(1.-smoothstep(.045,.066,vCloth.z))
    * (1.-smoothstep(1.621,1.648,p.y));
  float lipArc = p.y-1.565+.0055*pow(min(1.,p.x/.027),2.);
  float moustache = (1.-smoothstep(.002,.007,abs(lipArc))) *
    (1.-smoothstep(.021,.032,p.x)) * smoothstep(.0,.005,p.x);
  float corner = (1.-smoothstep(.003,.012,abs(p.x-.026)))
    * (1.-smoothstep(.002,.011,abs(p.y-1.554)));
  float density = max(shade,max(moustache,corner*.59))*smoothstep(-.016,.048,vCloth.z);
  density = max(density,temple*.87)*(1.-lips*.76);
  float slope = mix(317.,-887.,moustache);
  float strands = grain(vec2(beardU*1688.+(p.y-1.565)*slope*sign(vCloth.x),p.y*495.));
  facialHair = density*clamp(living.y*1.16+(strands-.52)*.66*sharp+mottle*.25,.0,1.);
  vec3 roots = beardTone*(.53+.87*strands) + diffuseColor.rgb*vec3(.103,.084,.071);
  diffuseColor.rgb = mix(diffuseColor.rgb,roots,facialHair*.88);
`;
