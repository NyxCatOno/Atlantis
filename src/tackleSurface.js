// 魚網的外層和束結由實體繩索構成。內卷的多層細線、浮子和藤片沿各自的局部座標著色。
// 解析度不足時保留股線的平均覆蓋率，避免遠處的網目忽明忽暗。
export const netting = `
  vec3 crossings(vec2 p) {
    vec2 d = abs(fract(p)-.5);
    vec2 width = clamp(.45*fwidth(p),vec2(.018),vec2(.52));
    vec2 strand = 1.-smoothstep(.137-width,.137+width,d);
    vec2 coverage = mix(strand,vec2(.274),smoothstep(.21,.82,width));
    float weave = coverage.x+coverage.y-coverage.x*coverage.y;
    vec2 rib = sin((p-.5)*6.2831853)*strand*(1.-smoothstep(.08,.38,width));
    return vec3(rib.x-rib.y,rib.x+rib.y,weave);
  }
`;

export function tackleColor(finish) {
  return `
  if (kind == ${finish.net}.) {
    float fold = fitting.x*6.2831853;
    vec2 wrap = fitting + vec2(.007*sin(26.*fitting.y+2.*fold),.009*cos(3.*fold-14.*fitting.y));
    vec2 mesh = vec2(15.*wrap.x+21.*wrap.y,15.*wrap.x-21.*wrap.y);
    vec3 front = crossings(mesh);
    vec3 back = crossings(vec2(19.*wrap.x+25.*wrap.y,17.*wrap.x-28.*wrap.y)+.31);
    float depth = .14+.65*back.z+front.z*(1.36-.37*back.z);
    float binding = min(abs(wrap.y-.24),abs(wrap.y-.736));
    float tied = 1.-smoothstep(.007,.068,binding);
    float shade = smoothstep(.74,.98,timber.y);
    diffuseColor.rgb *= depth*(.73+.54*shade)*(.93+age-.41*tied);
    chip = .22*back.xy*(1.-front.z)+.34*front.xy+.18*chip;
    gloss = .59+.16*shade+.09*age;
  } else if (kind == ${finish.bob}.) {
    // 浮子的 V 依車削剖面排序。兩端入孔、端面木紋與繞繩的切槽各自著色。
    float s = fitting.y;
    float bore = 1.-smoothstep(.047,.146,min(s,1.-s));
    float tie = 1.-smoothstep(.064,.15,abs(s-.553));
    float head = 1.-smoothstep(.12,.32,min(s,1.-s));
    float angle = 6.2831853*fitting.x;
    float split = smoothstep(.48,.87,sin(angle*13.+1.35*sin(6.*s)));
    float along = 6.*s+.13*sin(angle*3.) + .09*scour;
    float ring = cos(along*6.2831853)*(1.-smoothstep(.19,.56,fwidth(along)));
    float pores = texture2D(oak, fitting*vec2(4.,1.8)).g-.39;
    float mark = smoothstep(.073,.29,.6*age+.76*pores+.13*split);
    float stain = smoothstep(.018,.213,age+.15*pores);
    diffuseColor.rgb *= (.91+1.54*(grain-.39)+.62*pores+.14*ring*head)*(1.-.66*bore);
    diffuseColor.rgb *= (1.-.46*tie)*(1.-.26*mark)*mix(vec3(1.),vec3(.68,.54,.46),stain);
    chip = chip*.56+vec2(.14*mark,.078*ring*head+.21*sign(s-.553)*tie);
    gloss = .63+.26*mark-.20*stain;
  } else if (kind == ${finish.wicker}.) {
    // 每道藤片按真實籠骨交替繞行。向內彎折處和交點較暗，外緣露出細長的纖維。
    vec2 radial = timber.xz-vec2(-.546*1.83*.8,-1.261);
    float row = clamp((timber.y-.767)/.688,.0,1.);
    float turn = atan(radial.y,radial.x)-.22*row;
    float bend = cos(10.*turn+3.14159*floor(row*25.));
    float touch = smoothstep(.80,1.,abs(bend));
    float fade = 1.-smoothstep(.09,.46,fwidth(turn)*3.2);
    float grainLine = 146.*row+.38*sin(3.*turn)+.07*cos(8.*turn);
    float thread = sin(6.2831853*grainLine)*(1.-smoothstep(.16,.58,fwidth(grainLine)));
    float strand = texture2D(oak,vec2(row*7.,turn*.63661977)).r-.39;
    float wear = smoothstep(.19,.42,age+.26*scour);
    diffuseColor.rgb *= (.97+2.24*strand+.188*thread+.47*age)*(1.-fade*touch*(.24-.22*bend));
    diffuseColor.rgb *= mix(vec3(.62,.53,.43),vec3(1.),smoothstep(.0,.32,row));
    chip = vec2(.068*bend*fade,.54*strand+.091*thread)+.21*chip;
    gloss = .55+.29*wear+.13*strand;
  }
  `;
}

// 隨船搖晃的接觸陰影和潮痕，局部座標取自漁具底圈、網束收腰處以及裝甕的木槽。
// 最靠近物體的部分遮光，流出的水依板材磨耗與縫隙改變輪廓及高光。
export const deckShade = `
  if ((fishing || laden) && abs(timber.z+1.36)<2.75) {
    vec2 p = timber.xz;
    float gap;
    float splash;
    if (fishing) {
      float trap = length(p-vec2(-.546*1.83*.8,-1.261))-.288;
      float pail = length(p-vec2(-.531*1.83*.8,-2.013))-.264;
      float t = clamp(.5+(p.y+1.642)/1.71,0.,1.);
      vec2 axis = vec2(.52*1.83*.8+.032*sin(t*9.),-1.642+(t-.5)*1.71);
      float net = length((p-axis)*vec2(1.,1.82))-.095-.027*cos(t*18.);
      gap = min(min(trap,pail),net);
      splash = min(gap*.83, length((p-vec2(.63,-1.99))*vec2(1.,.54))-.18);
    } else {
      vec2 q = abs(vec2(abs(p.x)-.844,p.y+1.72))-vec2(.182,.847);
      gap = min(max(q.x,q.y),.0)+length(max(q,vec2(0.)));
      float coil = abs(length(p-vec2(-.78,.53))-.29)-.025;
      gap = min(gap,coil);
      splash = gap+.083;
    }
    float occlusion = .42*(1.-smoothstep(-.038,.047,gap))+.37*(1.-smoothstep(-.046,.29,gap));
    float run = .62*age+.33*fibres+.056*lip+.036*sin(p.y*15.);
    float wetPatch = (1.-smoothstep(.13,.43,splash)) * smoothstep(.0,.152,run+.127-.49*splash);
    diffuseColor.rgb *= (1.-occlusion)*mix(vec3(1.),vec3(.49,.48,.46),wetPatch);
    gloss = mix(gloss,.27+.19*grain,wetPatch);
    chip *= 1.-.37*wetPatch;
  }
`;
