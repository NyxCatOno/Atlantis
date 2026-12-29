// 人物手上物品和佩飾沿用表面編號與原始頂點座標，毋須在骨架之外再掛網格。
export default `
  {
    float item = vMask.z;
    float grainScale = 1. - smoothstep(.00065,.0034,texel);
    float falloff = 1. - smoothstep(.0015,.0075,texel);
    float reliefHeight = 0.;
    float facingEye = clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
    if (item > 10.5 && item < 11.5) {
      vec2 vase = vec2(atan(vCloth.x,vCloth.z-.252)*1.90986,vCloth.y);
      float freckle = grain(st*707.);
      float clay = grain(vase*vec2(1.31,81.));
      float lathe = sin(vase.y*1321.+clay)*grainScale;
      float shape = abs(vase.y-1.055)*15.;
      float phase = 6.283185*(vase.x+.048*clay);
      float pattern = abs(shape-.43-.21*cos(phase*2.));
      float line = 1.-smoothstep(.037,.094+texel*14.,pattern);
      float band = 1.-smoothstep(.93,1.,shape);
      line = max(line,1.-smoothstep(.016,.038+texel*10.,abs(shape-.83)));
      float pigment = band*line*falloff;
      float shoulder = vase.y + .00098*(clay-.5);
      float belt = abs(abs(shoulder-1.149)-.031);
      float stamp = length(vec2(.026*(fract(vase.x+.5)-.5),shoulder-1.149));
      float ink = 1.-smoothstep(.0031,.0041+texel,belt);
      ink = max(ink,1.-smoothstep(.0012,.0021+texel,abs(stamp-.008)));
      ink = max(ink,1.-smoothstep(.0024,.0036+texel,abs(shoulder-1.228)));
      ink = max(ink,1.-smoothstep(.0081,.0091+texel,abs(shoulder-.934)));
      pigment = max(pigment,ink*falloff);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.042,.019,.011),pigment);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.76,.47,.22),falloff*
        (1.-smoothstep(.0023,.0032+texel,stamp)));
      diffuseColor.rgb *= vec3(1.,.91+.19*fract(living.z),.84+.31*fract(living.z));
      diffuseColor.rgb *= .81+.17*clay+.21*freckle+.037*lathe;
      roughnessFactor = .424-.14*pigment+.14*(freckle-.48);
      reliefHeight = (.000088*lathe+.00017*freckle)*grainScale;
    } else if (item > 11.5 && item < 12.5) {
      float height = vCloth.y;
      float fibreX = height + .005*sin(35.*st.x+7.*height);
      float cane = grain(vec2(71.*st.x,1192.*fibreX));
      float score = sin(fibreX*4216.+cane*2.3)*grainScale;
      float patina = grain(st*217.);
      diffuseColor.rgb *= (.71+.36*cane+.18*patina+.084*score)
        * (.67+.33*smoothstep(.402,.558,height));
      roughnessFactor = .68+.14*cane;
      reliefHeight = (.00021*score+.00062*cane)*falloff;
    } else if (item > 12.5 && item < 13.5) {
      // 用相鄰兩層雜訊在果肉的三維位置內插，避免側面投影把皮孔拖成條紋。
      vec3 site = vCloth*856.;
      vec2 start = site.xz + vec2(13.,43.)*floor(site.y);
      float dotting = mix(grain(start),grain(start+vec2(13.,43.)),
                          smoothstep(0.,1.,fract(site.y)));
      float wax = .48*grain(st*103.)+.52*grain(vCloth.zy*vec2(113.,61.));
      float bloom = (1.-facingEye)*(1.-facingEye);
      float speckle = smoothstep(.74,.9,dotting)*grainScale;
      diffuseColor.rgb *= vec3(.82,.61,.64)+vec3(.34,.77,.63)*wax;
      diffuseColor.rgb += speckle*vec3(.11,.061,.023) + bloom*.008;
      roughnessFactor = .309+.218*wax+.064*dotting;
      reliefHeight = grainScale*(.000104*dotting+.00014*wax);
    } else if (item > 13.5 && item < 14.5) {
      float scars = grain(vec2(84.,418.)*st);
      float hide = grain(st*639.);
      diffuseColor.rgb *= .71+.28*scars+.24*hide;
      roughnessFactor = .51+.20*hide;
      reliefHeight = (.00041*hide+.00043*scars)*falloff;
    } else if (item > 8.5 && item < 10.5 && vMask.x < 1.5) {
      float flake = grain(st*388.);
      float rimTint = pow(1.-facingEye,3.);
      if (item < 9.5) {
        float tarnish = smoothstep(.65,.94,flake);
        diffuseColor.rgb *= 1.13+.29*flake;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.081,.054,.027),.58*tarnish);
        roughnessFactor = .236+.15*flake+.08*tarnish;
        metalnessFactor = .72-.35*tarnish;
        reliefHeight = .00016*flake*grainScale;
      } else {
        diffuseColor.rgb *= vec3(.91,.92,.97)+.14*flake;
        diffuseColor.rgb += .11*rimTint*vec3(.52,.63,.79);
        roughnessFactor = .192+.047*flake;
      }
    } else if (item > 1.5 && item < 2.5 && vMask.y > .0 && vMask.x < 1.5) {
      // 髮冠的髮絲順著分線流向耳後，髮際細絲與眉鬚不取此座標。
      float arc = abs(vMask.x-.5);
      float lock = vMask.y+.41*arc+.022*sin(42.*arc+vMask.y*8.);
      float stroke = grain(vec2(64.*arc,311.*lock));
      float strand = grain(vec2(46.*arc,1176.*lock));
      diffuseColor.rgb *= .69+.62*stroke+.39*(strand-.44)*grainScale;
      roughnessFactor = .473+.21*stroke;
      reliefHeight = (.00017*strand+.00034*stroke)*grainScale;
    }
    if (vMask.x < 1.5 && (item > 8.5 || (item > 1.5 && item < 2.5 && vMask.y > .0))) {
      vec3 tx = dFdx(-vViewPosition);
      vec3 ty = dFdy(-vViewPosition);
      vec3 sideX = cross(ty,normal);
      vec3 sideY = cross(normal,tx);
      float det = dot(tx,sideX)*faceDirection;
      vec3 slope = sideX*dFdx(reliefHeight)+sideY*dFdy(reliefHeight);
      normal = normalize(normal-sign(det)*slope/max(abs(det)+length(slope)*1.63,1.e-10));
    }
  }
`;
