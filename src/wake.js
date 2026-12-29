// 在原水面上以世界座標追蹤泡沫。浪尖隨船前進，船後殘留的氣泡只隨水流散開。
export const wake = `
  if (d < 350. && vessels[0].x < 9e4) {
    for (int i=0; i<8; ++i) {
      vec4 vessel = vessels[i];
      if (vessel.x >= 9e4) break;
      vec2 delta = p-vessel.xy;
      if (dot(delta,delta) > 1370.) continue;
      vec4 hull = vesselForms[i];
      // Its speed also carries the offshore fade. Leave no stationary white
      // outline at the moment a vessel drops below the visibility threshold.
      if (hull.z <= .001) continue;
      float along = -dot(delta,vessel.zw);
      float across = dot(delta,vec2(vessel.w,-vessel.z));
      if (along < -hull.y-.39 || abs(across) > hull.x+1.45+.36*(along+hull.y)) continue;
      float visible = (1.-smoothstep(.75*wakeLimit,wakeLimit,length(eye-vec3(vessel.x,0.,vessel.y))))
        * smoothstep(.0,.71,hull.z);
      if (visible < .001) continue;

      // 由 shipyard 的木板剖面反求浪面和船身相接的高度、半寬與首尾位置。
      float u = clamp(-along/(.936*hull.y),-1.,1.);
      float sheer = (.74+.174*u)*u*u*u*u;
      float height = clamp((1.04+waveFront.z-.56*sheer)/(2.26+.52*sheer),.09,.62);
      float reach = hull.y*(.904+.096*height);
      float beam = hull.x*(.038+.948*sin(height*1.68))*pow(max(.008,1.-u*u),.665);
      float gap = length(max(vec2(abs(across)-beam,abs(along)-reach),vec2(0.)));
      float run = along+reach;
      float stern = max(0.,along-reach);
      float age = stern/hull.z;
      float speed = smoothstep(.97,2.3,hull.z);
      float width = abs(across-.5*hull.w*stern*(stern+2.*reach));
      float head = 1.-smoothstep(.38,.97,run/reach);
      float rail = 1.-smoothstep(.0,.21+.085*head,gap);
      rgb *= 1.-visible*(.29*rail+.27*(1.-smoothstep(.0,.79,gap)));
      if (run < -.75 || age > 15.) continue;

      // 水上浮沫、大渦和微小氣孔分開取樣，浪紋受表層流速推移。遠景濾去次像素斑點。
      vec2 drift = p+vec2(-.09,.063)*time+.117*n+.084*gust;
      float eddyA = foamField(drift*1.07);
      vec2 spun = mat2(.819,.574,-.574,.819)*drift;
      float eddyB = foamField(spun*3.73+.102*time);
      float disorder = eddyA-.5+.32*n.x+.15*chop.y+.34*(eddyB-.5);
      float coarse = .56*eddyA+.44*eddyB;
      float foam = coarse+.13*chop.y+.47*waveFront.z;
      float fine = 1.-smoothstep(.021,.102,pixel);
      float pores = .5;
      if (fine > .001) {
        float grain = foamField(spun*11.67+.27*time);
        float close = 1.-smoothstep(.004,.038,pixel);
        if (close > .001) {
          float groups = foamField(drift*34.27+.46*time);
          vec2 cell = textureLod(normalSampler,spun*1.28+.012*time,
            max(0.,log2(650.*pixel+.001))).rg-.5;
          pores += close*(groups-.5+.73*cell.x+.46*cell.y);
        }
        foam += fine*(.56*(grain-.5)+.47*(pores-.5));
      }
      float laceRing = 1.-smoothstep(.025,.136+.143*head,abs(gap+.125*disorder));
      float fringe = smoothstep(.407,.751,foam+.093*head);
      float breaker = (.43+.55*head)*laceRing*(.29+.71*fringe);
      breaker += head*.67*fringe*(1.-smoothstep(.03,.51,abs(gap+.226*disorder)));

      // 船首排開的水沿舷側掀起斜向小浪，浪峰間距隨船速改變。亮面與背光槽交替，
      // 只有局部浪尖翻白，兩側不留連續的白線。
      float diverge = .68*hull.x+(.198+.074*speed)*max(0.,along+.28*reach);
      float offset = width-diverge+disorder*(.32+.081*age)+.16*waveFront.y;
      float spread = .18+.033*max(0.,along+.55*reach);
      float flank = smoothstep(.23,.91,run/reach)*(1.-smoothstep(.1,10.,age));
      float crest = 1.-smoothstep(.0,spread*1.29,abs(offset));
      float lip = crest*smoothstep(.465,.874,foam);
      float trough = 1.-smoothstep(.0,spread*1.07,abs(offset-.207*hull.z));
      float ripple = flank*(.23+.77*coarse);
      rgb *= 1.+visible*.22*(crest-trough)*ripple;
      rgb += visible*ripple*crest*vec3(.029,.065,.064)*(.32+.68*shade);

      // Transverse crests trail the stern. The phase is stationary relative
      // to the ship while foam drifts across it with the surface current.
      // Short wavelengths on slow launches fall below pixel size first.
      float wavelength = .64049*hull.z*hull.z;
      float resolved = 1.-smoothstep(.106,.37,pixel/max(.21,wavelength));
      if (resolved > 0. && stern > 0.) {
        float offsetY = .23*across*across/(1.2+stern);
        float phase = 6.2831853*(stern+offsetY+.173*disorder)/max(.21,wavelength);
        float ribbon = sin(phase);
        float train = smoothstep(.0,.84,stern) * (1.-smoothstep(.8,5.6,age))
          * (1.-smoothstep(.36*diverge,diverge,width)) * resolved;
        float flash = train*(.12+.88*speed)*(.19+.81*coarse);
        rgb *= 1.+visible*flash*(.31*ribbon+.08*cos(phase*2.));
        rgb += visible*flash*pow(max(0.,ribbon),4.)*vec3(.058,.109,.103)*(.32+.68*shade);
        breaker = max(breaker,flash*fringe*smoothstep(.45,.98,ribbon)*.52);
      }

      // 舵槳沿斜桿入水。波峰越高，碰水點越靠近船身，槳葉間保留水色。
      if (d < 36. && along > .58*hull.y && along < 1.26*hull.y) {
        vec4 line = oarLines[2*i+(across>0.?1:0)];
        vec2 point = delta-line.xy-waveFront.z*line.zw;
        vec2 rel = vec2(dot(point,vec2(vessel.w,-vessel.z)),-dot(point,vessel.zw));
        vec2 swirl = vec2(.054*disorder,.076*chop.x+.042*eddyA);
        float trace = length((rel+swirl)*vec2(1.,.61));
        float trail = length((rel+swirl-vec2(sign(across)*.068,.29))*vec2(1.,.42));
        float flow = 1.-smoothstep(.064,.286,min(trace,trail+.071));
        float edge = 1.-smoothstep(.017,.11,abs(trace-.076));
        float activeBlade = 1.-smoothstep(21.,36.,d);
        rgb *= 1.-visible*activeBlade*flow*.33;
        breaker = max(breaker,activeBlade*(.28+.72*fringe)*max(edge,flow*.76));
      }

      // 船艉水流向內捲入又擴散，中央仍能看到較深的海水。
      float fringeWidth = .61+.211*age;
      float join = .34*hull.x+.14*age+.58*disorder;
      float vortex = width-join+(.23+.07*age)*sin(1.58*along+5.2*eddyA+.96*across);
      float wash = smoothstep(.42,.95,along/reach)*(1.-smoothstep(.0,fringeWidth,abs(vortex)))
        * exp(-.278*age);
      float fizz = smoothstep(.36,.81,foam+.06*eddyB-.019*age);
      float churn = wash*(.05+.95*fizz);
      float bubbles = smoothstep(.71,1.03,along/reach)*exp(-.26*age)
        * (1.-smoothstep(.0,1.67+.152*age,width))*(.18+.82*coarse);
      float fade = visible*(1.-smoothstep(10.,14.,age));
      rgb = mix(rgb,vec3(.108,.269,.255)*(.39+.61*shade),
        fade*(.26+.45*speed)*bubbles);
      // Broken shoulders at the bow merge with the divergent waves further aft.
      float shoulder = 1.-smoothstep(.019,.39+.154*speed,abs(gap-.16*head+.11*disorder));
      float bead = smoothstep(.37,.76,foam+.12*head+.052*speed);
      float spray = shoulder * head * smoothstep(-.11,.42,run) * (.23+.77*bead) * (.54+.46*speed);
      float foamMask = max(max(breaker,spray),max(churn,lip*flank*.76));
      float porous = .34+.66*smoothstep(.09,.61,pores);
      white = max(white,fade*(.68+.31*speed)*min(1.,foamMask)*porous);
    }
  }
`;
