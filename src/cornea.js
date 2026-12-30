// Per-fragment iris, sclera and tear film shared by all close character materials.
export default `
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
    float a = atan(q.y,q.x+.000001);
    // 上瞼角度取自同一副骨架。眼皮落下時，角膜上的暗帶和遮光同步向下。
    float high = .63-.255*lidDepth-.087*articulation.z-.137*cornea.x*cornea.x-.038*towardNose;
    float low = -.677+.182*articulation.z+.124*cornea.x*cornea.x-.031*towardNose;
    high = mix(high,low,clamp(vLid,0.,1.));
    float gap = high-cornea.y;
    float cove = smoothstep(-.095,.52,gap);
    float border = smoothstep(.93,2.19,abs(cornea.x));
    float light = (.26+.74*cove)*(.49+.51*smoothstep(-.09,.32,cornea.y-low))*(1.-.59*border);
    float aa = clamp(fwidth(radius),.014,.18);
    // 沿瞳孔邊緣分岔的纖維。眼睛兩側共享底色，紋路則各自生成。
    float irisPhase = 1.7*sign(vCloth.x)+sin(living.z);
    float twist = .19*grain(2.7*q+irisPhase)+.07*radius;
    a += irisPhase+twist;
    float streak = grain(vec2(32.*a,4.*radius))-.5;
    float spoke = grain(vec2(19.*a+4.*radius,9.*radius));
    float halo = 1.-smoothstep(.026,.17,abs(radius-.55-.085*streak));
    vec3 pigment = vec3(.066,.036,.019)*eyeTone*(.97+streak*.81+.72*spoke);
    pigment += vec3(.021,.012,.003)*halo;
    pigment *= (1.-.71*smoothstep(.76,.98,radius))*(1.-.57*cornea.y);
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
    // 角膜折射後，下半虹膜的纖維會接到較多上方入射光。
    // 保持色調沿用該角色的虹膜，在眨眼和拉遠時退去。
    float crescent = (1.-smoothstep(-.71,.04,q.y))
      * (1.-smoothstep(.13,.32,abs(radius-.66)));
    pigment *= 1.+.64*closeEye*crescent*cove*(.81+.49*spokes);
    pigment = mix(vec3(.0019,.0014,.0012),pigment,smoothstep(pupil-aa*.6,pupil+aa*.58,radius));
    vec3 white = diffuseColor.rgb*vec3(.59,.594,.613);
    float limbus = 1.-smoothstep(.88,1.24,radius);
    irisLight = limbus*closeEye*cove;
    // 避免半閉眼時眼白和瞳孔之間出現硬邊。虹膜邊緣由角膜下方的
    // 色素向灰藍鞏膜過渡，瞳孔不受這層邊緣散射影響。
    float rimScatter = portrait*closeEye*smoothstep(.77,.95,radius);
    pigment += vec3(.015,.018,.022)*rimScatter;
    float underLid = 1.-smoothstep(-.01,.38,high-cornea.y);
    white *= vec3(1.-.23*limbus)*(1.-.29*underLid);
    float canthus = smoothstep(1.27,1.92,towardNose+.054*sin(19.*cornea.y));
    float innerEdge = smoothstep(.72,1.84,towardNose);
    float capillary = abs(grain(vec2(1.63*cornea.x+irisPhase,7.3*cornea.y+.87*grain(cornea*5.)))-.5);
    float fineVein = 1.-smoothstep(.009,.082,capillary);
    white *= 1.-vec3(.021,.113,.124)*fineVein*closeEye*(border+.74*innerEdge);
    float vessel = grain(vec2(cornea.x*5.,cornea.y*32.+3.5*grain(cornea*4.)));
    white *= 1.-vec3(.032,.188,.226)*closeEye*border*smoothstep(.63,.96,vessel);
    float red = smoothstep(.63,.91,grain(3.24*cornea+sin(5.*cornea.yx)));
    white *= 1.-vec3(.047,.26,.284)*border*(1.+.77*red);
    white = mix(white,vec3(.34,.103,.076),canthus);
    float fringe = radius + .018*closeEye*(crypt-.5);
    diffuseColor.rgb = mix(pigment,white,smoothstep(.898-aa*.45,1.044+aa*.55+.047*rimScatter,fringe))*light;
    // 在原有眼球上重建角膜曲率，讓反射沿弧面移動。只改變光學法線，
    // 眼球幾何仍與六種頭型的眼皮密合，眨眼時不會穿出眼皮。
    float corneal = 1.-smoothstep(.74,1.16,radius);
    vec3 tangentX = tx-normal*dot(tx,normal);
    tangentX /= max(length(tangentX),1.e-11);
    vec3 tangentY = cross(normal,tangentX);
    tangentY *= sign(dot(ty,tangentY));
    vec3 bulge = tangentX*q.x+tangentY*q.y;
    normal = normalize(normal+.37*corneal*bulge);
    float shade = smoothstep(-.06,.23,gap);
    float fresnel = pow(1.-clamp(dot(eyeRay,normal),.0,1.),4.);
    vec3 reflectedRay = reflect(-eyeRay,normal);
    float sky = dot(reflectedRay,viewMatrix[1].xyz);
    float skyLight = smoothstep(-.14,.58,sky);
    // 取目前場景旋轉過的 HDR 天空，抑制太陽附近少量極亮紋素。
    #ifdef USE_ENVMAP
      if (facialDetail && closeEye>.02) {
        vec3 env = getIBLRadiance(eyeRay,normal,.099);
        corneaLight = env / (1.+env*.56) * (.091+.34*fresnel) * closeEye
          * (.34+.66*skyLight) * (.39+.61*corneal) * shade;
      }
    #endif
    float rimLight = .0;
    #if NUM_DIR_LIGHTS > 0
      float sun = max(0.,dot(reflectedRay,directionalLights[0].direction));
      rimLight = smoothstep(.993,.99984,sun);
    #endif
    // 上方採光口在角膜上的狹窄倒影，眨眼時由瞼緣遮住。
    float side = dot(reflectedRay,tangentX);
    vec2 aperture = vec2(side+.154-.17*sky,sky-.311+.16*side);
    float opening = length(aperture*vec2(.86,1.33));
    float ribbon = (1.-smoothstep(.006,.087+aa,opening))*(.49+.51*smoothstep(.0,.4,gap));
    float penumbra = (1.-smoothstep(.032,.29,opening))*(.46+.54*skyLight);
    sunGlint = shade*rimLight*(.18+.82*corneal);
    highlights = shade*(.57*ribbon+.048*penumbra)*closeEye*(.18+.82*corneal);
    float lash = 1.-smoothstep(.014,.062+aa*.36,abs(gap-.076));
    float meniscus = 1.-smoothstep(.008,.058+aa*.51,abs(cornea.y-low-.054));
    float tearFilm = meniscus*(1.-.76*border)*(.22+.78*grain(vec2(cornea.x*9.,cornea.y*2.)));
    // 近拍以實體瞼緣決定積液位置。估測曲線僅保留在眼角，避免一條
    // 亮線橫過低垂的虹膜，或在眼瞼形狀不同時浮在眼白中間。
    float film = 1.-portrait*(1.-.47*innerEdge);
    eyeWetness = (.007+.013*skyLight)*skyLight*shade*(1.-lash*.66)
      + (.145+.071*closeEye)*tearFilm*film + .04*fresnel*shade;
    roughnessFactor = mix(.35,.235,corneal)+.032*border;
`;
