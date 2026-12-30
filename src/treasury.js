// 內殿沿用既有的錘紋與磨痕通道。金箔、鑄件與薄壁器物各用不同的拋磨方向，
// 掃描件的頂點遮蔽還原到環境反射，避免窩槽被整片天光填平。
const chasing = `
  #include <color_fragment>
  #ifdef DOUBLE_SIDED
    if (!gl_FrontFacing) f = -f;
  #endif
  float recessTone = 0.;
  #if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
    recessTone = 1.-smoothstep(.24,.94,vColor.r);
  #endif
  float fillet = 0.;
  float hollow = 0.;
  float polishLine = 0.;
  float dent = 0.;
  float toolStroke = 0.;
  if (closeUp>.001) {
    vec3 stock = vAlloy;
    vec2 block = vec2(stock.x+.61*stock.z,stock.y+.31*stock.x-.22*stock.z);
    vec2 uvIron = block*1.314 + vSalt.xy;
    vec3 forge = texture2D(displacement,uvIron).rgb;
    vec3 grind = texture2D(displacement,vec2(1.91*block.x,5.*stock.y+stock.z*.23)+vSalt.yx).rgb;
    dent = (.52-forge.b)*.29 + (.52-grind.b)*.17;
    toolStroke = 1.-smoothstep(.061,.292,grind.g);
    if (metalShape==1.) {
      // 月桂冠下、鬍鬚刃溝與肩窩保留較暗的蜂蠟，胸肩較大片的平面反光仍連續。
      float top = smoothstep(10.25,10.84,stock.y);
      hollow = top * recessTone;
      fillet = smoothstep(11.792,12.015,stock.y)*.18;
    } else if (metalShape==2.) {
      // 衣褶底部和小腿上的陰影沿用每件像本身的遮蔽，不改變各尊的姿態。
      hollow = .71*recessTone+.31*(1.-smoothstep(.14,.69,stock.y));
      fillet = .17*(1.-smoothstep(.99,1.49,stock.y))*(.5+forge.r);
    } else if (metalShape==3.) {
      float saddle = length((stock.xy-vec2(-.042,.822))*vec2(3.64,5.85));
      float orbit = length((stock.xy-vec2(.599,.818))*vec2(16.,19.));
      hollow = .53*(1.-smoothstep(.15,1.12,saddle))+.48*(1.-smoothstep(.17,1.,orbit));
      fillet = .46*(1.-smoothstep(-.119,.09,stock.y-.32*stock.x-.655));
    } else if (metalShape==4.) {
      float distanceFromFoot = max(0.,stock.y+.003*(forge.g-.5));
      hollow = .4*(1.-smoothstep(.001,.039,distanceFromFoot));
      float line = stock.y*2456.+.76*sin(stock.x*27.+.93*stock.z)+.17*grind.b;
      polishLine = cos(line)*(1.-smoothstep(.63,3.1,fwidth(line)));
      fillet = smoothstep(.67,.86,abs(f.y));
    }
    float stain = clamp(.57*recessTone + .54*hollow + .27*fillet,0.,1.);
    diffuseColor.rgb *= 1.+closeUp*(vec3(.067*polishLine-.36*dent)
      -vec3(.17,.29,.42)*stain);
    finishHeight = .43*finishHeight-.00051*dent-.000037*toolStroke+.000012*polishLine;
  }
`;

const gloss = `
  // 粗糙度不跟建築外牆共用同一尺度；大拇指常觸到的口沿比底足更亮。
  float shine = roughness+.184*recessTone+.059*hollow+.18*dent
    + .089*toolStroke+.025*polishLine;
  if (metalShape==4.) shine -= .055*fillet;
  roughnessFactor = clamp(mix(roughnessFactor,shine,.73*closeUp),.154,.84);
  #ifdef DOUBLE_SIDED
    normal = faceforward(normal,-normalize(vViewPosition),normal);
  #endif
  #include <lights_physical_fragment>
`;

const occlude = `
  float occluded = closeUp*clamp(.37*recessTone + .49*hollow,0.,.58);
  totalSpecular -= reflectedLight.indirectSpecular * occluded;
  totalDiffuse -= reflectedLight.indirectDiffuse * (.49*occluded);
  #include <transmission_fragment>
`;

const shapes = { colossus: 1, nereid: 2, dolphin: 3, vessel: 4 };
export default function treasury(stock, form) {
  const surface = stock.clone();
  // 標記跟隨 onBeforeCompile，神像衣褶再次 clone 後仍沿用相同的鏨刻底層。
  const common = '#define TREASURY_FINISH\nvarying vec3 vAlloy;\n';
  surface.onBeforeCompile = (shader, renderer) => {
    stock.onBeforeCompile(shader, renderer);
    shader.uniforms.metalShape = { value: shapes[form] };
    shader.uniforms.finish.value.z *= .69;
    shader.uniforms.finish.value.w *= .47;
    shader.uniforms.substrate.value.y = .32;
    shader.vertexShader = common + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlloy = position;');
    shader.fragmentShader = common + 'uniform float metalShape;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', chasing)
      .replace('#include <lights_physical_fragment>', gloss)
      .replace('#include <transmission_fragment>', occlude);
  };
  return surface;
}
