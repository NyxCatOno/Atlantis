import { beatenSilver } from './portico.js';

// 材質共用一份程式。原本只在地坪讀高度的紋理單元，在其他表面改讀工藝細節，
// 避免有天光、燭光、地面倒影與水面的機位超過 WebGL 的 16 個片段紋理單元。
export const craft = {
  limestone: 1, ashlar: 1, red: 1, dark: 1, foundation: 1,
  plaster: 2, paint: 2, teal: 2, oceanBlue: 2,
  marble: 3, crepis: 15, wood: 4, bronze: 5, copper: 5,
  tin: 6, silver: 6, gold: 6, argent: 14,
  roof: 7, cloth: 8, indigo: 8, ivory: 9,
  dockwood: 10, hemp: 11, ochreJar: 12, wineJar: 12, quay: 13,
};

export const cuttingPlane = `
  // 三維局部座標以公尺計。木料固定沿最長一軸下鋸，正反面共用切向。
  vec3 stock = position * size;
  vec3 grainAxis = abs(normal);
  #if !defined(METAL_CRAFT) && !defined(TREASURY_FINISH)
  if (craft == 15.) {
    // 留下實際半寬，在片段才取絕對值。方石四角的邊距均為零，不可內插。
    // z 用負值，與木料、牆面投影的正值識別碼分開。
    vStock = vec4(stock.xz,-.5*size.x,position.y);
  } else if (craft == 14.) {
    vStock = vec4(stock.xz,0.,position.y);
  } else if (craft == 11.) {
    // 盤繩依離地高度變暗，繫樁上纜繩的陰影集中在靠柱面和相鄰繩圈。
    float shade = 0.;
    if (uv.y > 3.5) {
      float core = 1.-smoothstep(.239,.288,length(position.xz));
      float tension = smoothstep(-.008,.042,position.y)*(1.-smoothstep(.18,.227,position.y));
      shade = .52*core+.24*abs(normal.y)*tension;
    } else if (uv.y > 1.5) {
      shade = .68*(1.-smoothstep(.003,.033,position.y));
    }
    vStock = vec4(uv,0.,shade);
  } else if (craft == 12.) {
    vStock = vec4(uv.x,position.y,0.,position.x*position.x+position.z*position.z);
  } else if (craft == 4. || craft == 10.) {
    if (size.x > max(size.y,size.z)) {
      stock = stock.yxz;
      grainAxis = grainAxis.yxz;
    } else if (size.z > size.y) {
      stock = stock.xzy;
      grainAxis = grainAxis.xzy;
    }
    bool head = grainAxis.y > max(grainAxis.x,grainAxis.z);
    vStock = vec4(head ? stock.xz : vec2(grainAxis.x>grainAxis.z ? stock.z : stock.x,stock.y),
      1.,float(head));
  } else
  #endif
  if (craft != 0. && max(grainAxis.x,max(grainAxis.y,grainAxis.z))>.99999 &&
     all(lessThanEqual(abs(position),vec3(.50001)))) {
    vec2 planeUV = grainAxis.x>.99 ? stock.zy : grainAxis.y>.99 ? stock.xz : stock.xy;
    vStock = vec4(planeUV,1.,0.);
  }
`;

export const craftFunctions = `
// 局部紋理的法線也要跟著門扇與斜樑旋轉。只用平面偏導數，不需儲存逐頂點切向。
vec3 sawnNormal(vec3 pos, vec2 coord, vec3 axis, vec2 rg) {
  vec2 u = dFdx(coord);
  vec2 v = dFdy(coord);
  vec3 x = dFdx(pos);
  vec3 y = dFdy(pos);
  vec3 tx = cross(y,axis);
  vec3 ty = cross(axis,x);
  vec3 a = tx*u.x + ty*v.x;
  vec3 b = tx*u.y + ty*v.y;
  float gain = sign(dot(x,tx)) * inversesqrt(max(1.e-19,max(dot(a,a),dot(b,b))));
  return gain * (a*rg.x+b*rg.y);
}
`;

export const handFinish = `
  float finishHeight = 0.;
  float finishRoughness = 0.;
  #if defined(STREET_PAVING) || defined(HIPPODROME_SAND)
  float nearCraft = 0.;
  #else
  float nearCraft = 1.-smoothstep(23.,95.,range);
  if (craft > .5 && nearCraft > .001) {
    vec2 cutUV = flatCut ? vStock.xy : plane;
    vec2 detailUV = cutUV + 3.8 * vSalt.xy;
    #ifdef PORTICO_SILVER
      ${beatenSilver}
    #elif defined(METAL_CRAFT)
      // 鍛打痕與受力方向較長的磨痕。綠鏽停在銅器的凹處，磨亮的邊緣保留反射。
      float forging = texture2D(displacement,detailUV*1.73).b;
      vec2 abrasion = mat2(.76,.65,-.65,.76)*detailUV;
      float tool = texture2D(displacement,abrasion*vec2(4.3,1.9)).g;
      float scratch = 1.-smoothstep(.05,.39,tool);
      float polish = smoothstep(.25,.79,forging+.39*lip);
      float pit = (1.-smoothstep(.08,.3,forging)) * (.37+.63*erosion);
      float precious = float(craft == 6.);
      patina *= (1.-.82*polish)*(1.-.93*precious);
      diffuseColor.rgb *= 1. + nearCraft*(.12*polish-.29*pit+.086*scratch);
      finishHeight = .00028*(forging-.5)-.00032*pit-.00011*scratch;
      finishRoughness = -.068*polish + .143*pit + .132*scratch + .08*patina;
    #else
    // 石板上的礦脈與積塵尺度不同，轉角與圓柱上的脈線由體座標延續。
    // 鏨刻件沿用原本的蝕痕底層。金、銀、銅都不走石紋、木材、繩索或織物。
    #ifndef TREASURY_FINISH
    if (craft == 3. || craft == 9. || craft == 15.) {
      vec2 bed = vec2(vStone.x+.68*vStone.z, vStone.y-.43*vStone.z+.23*vStone.x);
      bed += 3.17 * vSalt.xy;
      vec2 fold = mat2(.85,.52,-.52,.85)*bed;
      vec3 deposit = texture2D(displacement,fold/2.78).rgb;
      float line = texture2D(displacement,(bed + deposit.b*.047)/1.18).r;
      float marble = craft == 9. ? .28 : 1.;
      float vein = max(0.,.54-deposit.r) + .31 * max(0.,.48-line);
      float pearl = max(0.,deposit.r-.54);
      float crystal = (deposit.b-.5)*.089*closeUp;
      float scar = smoothstep(.12,.43,vein);
      vec3 mineral = vec3(.92,1.08,1.17)*(.78*vein) + vec3(.05,.026,.001)*scar;
      diffuseColor.rgb *= 1. + nearCraft*marble*(vec3(pearl*.69+crystal)-mineral);
      finishHeight = marble * (.00018*crystal - .00036*scar);
      finishRoughness = marble * (.085*vein - .036 + .08*crystal);
      if (craft == 15.) {
        // 石縫、踢面根部和兩端積下砂土。往來踏亮的前緣反射更集中。
        vec2 face = vec2(vStock.x,vStock.y+vStock.w*.168);
        vec3 grit = texture2D(displacement,face*3.83+vSalt.yx).rgb;
        float endGap = max(0.,-vStock.z-abs(vStock.x));
        float crevice = min(endGap,min(vStock.y+.2,(vStock.w+.5)*.168));
        float sand = 1.-smoothstep(.003,.051,crevice+.041*(grit.b-.5)+.009*pores);
        float nose = smoothstep(.08,.18,vStock.y)*smoothstep(.21,.49,vStock.w);
        float dark = (.27+.73*smoothstep(.26,.76,grit.b))*sand;
        float scrape = smoothstep(.34,.74,grit.g);
        float shine = (1.-sand)*(.38+.62*scrape)*nose*(1.-chips);
        float gritLight = (grit.b-.5)*closeUp;
        // 少數石材從鼻端一側開細縫。將立面沿鼻端展開，讓裂隙連到踏面。
        float splitSide = sign(vSalt.x-.5);
        float origin = (.14+.61*vSalt.y)*vStock.z*splitSide;
        float turn = .207-vStock.y + (.5-vStock.w)*.168;
        float run = face.x-origin + (.7*vSalt.y-.48)*turn;
        run += .015*(grit.b-.5)+.011*(grit.r-.5)+.0024*pores;
        float pixel = max(.0005,fwidth(face.x)+.35*fwidth(face.y));
        float fracture = (1.-smoothstep(.0006,.0029+pixel,abs(run)))
          * (1.-smoothstep(.003,.017,pixel)) * smoothstep(.29,.43,abs(vSalt.x-.5))
          * (1.-smoothstep(.044,.146+.08*vSalt.y,turn));
        float opened = smoothstep(.35,.89,chips+.61*gritLight);
        vec3 stoneTint = (vSalt.y-.5)*vec3(.139,.177,.221);
        diffuseColor.rgb *= 1.+nearCraft*(stoneTint+.072*shine-.42*dark+.26*gritLight-.51*fracture);
        vec3 soil = vec3(.147,.093,.057)*(.79+.48*grit.b);
        diffuseColor.rgb = mix(diffuseColor.rgb,soil,nearCraft*(.31*sand+.21*opened));
        finishHeight += .00042*gritLight + .00085*dark - .0017*fracture - .0012*opened;
        finishRoughness += .17*sand-.21*shine+.13*opened+.08*fracture;
        // Successive steps share the same worn path. The rolled edge
        // and the individual losses along it continue onto the riser.
        float way = vStone.x + .22*sin(vStone.z*.47);
        float sidePath = abs(way)-5.3;
        float path = exp(-.37*way*way)+.63*exp(-.81*sidePath*sidePath);
        float roll = 1.-smoothstep(.004,.053+.035*path,turn);
        float tooth = abs(face.x - (.51-vSalt.y)*1.46*vStock.z);
        float notch = length(vec2(tooth*.38,turn))+.009*(grit.b-.5)+.007*gritLight;
        float bruise = (1.-smoothstep(.014,.025,notch))*smoothstep(.52,.89,vSalt.x);
        float abraded = path*roll*(.7+.3*scrape)*(1.-bruise);
        diffuseColor.rgb *= 1.+closeUp*(.063*abraded-.23*bruise);
        finishHeight -= .0021*abraded+.0054*bruise;
        finishRoughness += .16*bruise-.097*abraded;
      }
    } else if (craft == 11.) {
      // 三股麻纜。沿弧長每隔固定距離絞合，濕纖維顏色較深。
      float lay = 3.*vStock.y - vStock.x*16.45;
      vec2 thread = vec2(.52*vStock.x, lay / 3.) + vSalt.xy;
      vec3 wear = texture2D(displacement,thread).rgb;
      float twist = lay+.116*(wear.b-.5);
      float mask = 1.-smoothstep(.14,.71,fwidth(twist));
      float strand = sqrt(max(0.,1.-abs(fract(twist)*2.-1.)));
      float spin = twist*5.+vStock.x*42.+.64*wear.g;
      float yarn = sin(6.283185*spin)*(1.-smoothstep(.22,.68,fwidth(spin)));
      float fuzz = texture2D(displacement,thread*vec2(6.,4.)).b-.5;
      float stain = smoothstep(.53,.79,wear.r+.14*wear.g);
      float fibres = .92 + (strand-.76)*.87*mask + .58*fuzz + .13*yarn + .41*(wear.g-.5);
      diffuseColor.rgb *= max(.09,fibres)*(1.-vStock.w)*(1.-vec3(.22,.26,.32)*stain);
      finishHeight = .0037*strand*mask + .00026*yarn + .0003*fuzz;
      finishRoughness = .064*fuzz - .083*stain;
    } else if (craft == 12.) {
      // 陶輪留下的橫向拉坯痕。顏料隨瓶肩起伏，口內沿只留素胎。
      vec2 pot = vStock.xy;
      vec3 soil = texture2D(displacement, detailUV*2.4).rgb;
      float wobble = sin(pot.x*18.84956+vSalt.x*6.2832);
      float h = pot.y + .0021*wobble + .002*(soil.b-.5);
      float wheel = sin(h*386. + 2.1*sin(h*48.))*(1.-smoothstep(.002,.01,fwidth(h)));
      float shoulder = abs(h-.893);
      float lipPaint = min(abs(h-1.19)-.022,abs(h-.612)-.016);
      float strip = min(min(abs(shoulder-.09)-.011,abs(shoulder-.065)-.004),lipPaint);
      float kaolin = 1.-smoothstep(.047,.055,shoulder);
      float motif = step(.45,vSalt.x);
      float scroll = mix(sin(100.53096*pot.x + 1.6*soil.r),
        4.*abs(fract(pot.x*23.)-.5)-1.,motif);
      float curl = abs(h-.893-.027*scroll);
      float line = 1.-smoothstep(.003,.009+fwidth(h),curl);
      float dye = max(1.-smoothstep(-.002,.002+fwidth(h),strip),line);
      float slip = smoothstep(.811,.928,vSalt.y);
      kaolin = mix(kaolin,.7*(1.-smoothstep(.105,.111,abs(h-.759))),slip);
      dye = mix(dye,1.-smoothstep(0.,.005,min(abs(abs(h-.671)-.029)-.008,
        abs(abs(h-.857)-.01)-.006)),slip);
      float flake = smoothstep(.08,.32,soil.b);
      float footing = smoothstep(.0,.22,h+.02*soil.g);
      float pigment = nearCraft*flake;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.66,.475,.233)*(.73+.38*soil.b),kaolin*pigment);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.05,.02,.014)*(.65+.72*soil.b),dye*pigment);
      diffuseColor.rgb *= (1.+.044*wheel + .27*(soil.b-.5))*(.61+.39*footing);
      if (h<1.27 && h>.09 && vStock.w<.043) diffuseColor.rgb *= .34;
      finishHeight = .00022*wheel + .00049*(soil.b-.5);
      finishRoughness = -.19*dye*pigment + .135*(1.-footing);
    } else if (craft == 4. || craft == 10.) {
      vec3 cut = texture2D(displacement,detailUV*vec2(1.2,.78)).rgb;
      float grain = cut.g;
      if (vStock.w>.99) {
        vec2 heart = vStock.xy + (vSalt.xy-.5)*.27;
        float radius = length(heart*vec2(1.,.91))+.005*cut.b;
        float rings = 1.-smoothstep(.0018,.009,fwidth(radius));
        grain = .423 + .09*rings*sin(radius*628.+cut.b*2.) + .29*(cut.b-.5);
      }
      float split = 1.-smoothstep(.085,.39,grain);
      float wax = smoothstep(.5,.74,grain)*(.67+.33*cut.b);
      float rub = lip * (.52+.6*cut.b);
      diffuseColor.rgb *= 1. + nearCraft*((grain-.52)*vec3(.98,1.15,1.23)
        + rub*vec3(.26,.35,.41) - .17*split);
      finishHeight = .00059*(grain-.5) - .00088*split;
      finishRoughness = .18*split - .105*wax - .11*rub;
      if (craft == 10.) {
        float tide = 1.-smoothstep(.03,.42,vStone.y+.21*cut.b-.09);
        float bloom = 1.-smoothstep(.08,.83,abs(vStone.y-.48)+.34*(cut.b-.5));
        float scour = max(0.,.22-grain)*.25 + smoothstep(.47,.8,cut.b)*.11;
        diffuseColor.rgb *= mix(vec3(1.13,1.08,.99),vec3(.51,.69,.61),tide) + scour;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.061,.068,.026),.72*tide*(1.-grain));
        diffuseColor.rgb += vec3(.13,.114,.081)*bloom*smoothstep(.44,.76,cut.b);
        finishRoughness -= .194*tide+.085*bloom;
      }
    } else if (craft == 8.) {
      vec2 weave = detailUV * 245.;
      vec2 mask = 1.-smoothstep(vec2(.08),vec2(.55),fwidth(weave));
      vec2 thread = sin(6.283185*weave)*mask;
      float yarn = thread.x + thread.y + .5*thread.x*thread.y;
      diffuseColor.rgb *= 1.+.094*yarn;
      finishHeight = .000115*yarn;
    } else
    #endif
    {
      // 粉刷層的水痕在牆腳與缺角附近剝蝕，粗石保留露出的孔洞和錾痕。
      vec3 grit = texture2D(displacement,detailUV*.93).rgb;
      float hole = 1.-smoothstep(.06,.31,grit.b);
      float crust = texture2D(displacement,detailUV*vec2(.45,.074)).b;
      float runoff = (1.-w.y)*smoothstep(.31,.74,crust)*(.21+.79*bottom);
      float chalk = smoothstep(.55,.84,grit.b) * runoff;
      float rind = smoothstep(.58,.8,.93*grit.b + .23*lip+.15*runoff+.1*chips);
      float damage = (craft == 2. ? .57 : .21)*rind*clamp(.34*salt+.47*lip+.48*bottom,0.,1.);
      if (craft == 13.) {
        float brine = 1.-smoothstep(1.46,2.67,vStone.y+.46*(grit.b-.5)+.17*crust);
        float damp = (1.-smoothstep(.28,.68,crust-.27*brine)) * (.31+.69*brine);
        diffuseColor.rgb *= mix(vec3(1.),vec3(.46,.56,.48),damp * nearCraft);
        diffuseColor.rgb += vec3(.074,.081,.058)*chalk*brine;
        finishRoughness -= .28*damp;
      }
      float dye = grit.b-.51;
      diffuseColor.rgb *= 1.+nearCraft*(.18*dye-.29*hole-.158*runoff+.18*chalk);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.46,.357,.24)*(.8+.37*dye),nearCraft*damage);
      finishHeight = .0008*dye - .001*hole - .0022*damage;
      finishRoughness += .13*hole+.19*damage-.06*chalk;
      if ((craft == 1. || craft == 2.) && w.y < .4 && closeUp > .0) {
        // The damp front migrates from the foot of the wall. Pale salt
        // gathers at the drying edge, the friable lime lifts on its wet
        // side. Work in metres and reuse the cut-stone and tool samples.
        float edgeLoss = 1.-smoothstep(.0,.073+.087*crust,edge);
        float dampLine = vStone.y-vSalt.z-(.17+.62*flow+.24*salt+.18*crust);
        dampLine += .084*dye+.096*(grit.r-.5);
        float tide = (1.-smoothstep(.014,.12,abs(dampLine)))*(.42+.58*bottom);
        float scoured = .38*edgeLoss+.31*bottom+.17*runoff;
        #ifdef BONDED_ASHLAR
          if (course) {
            // Follow the measured bed rather than drawing new joints.
            float joint = .5-abs(fract(uncut.y*11.)-.5);
            scoured += .39*(1.-smoothstep(.013,.059+.071*crust,joint));
          }
        #endif
        float lime = float(craft == 2.);
        float age = (.52+.48*vSalt.y)*closeUp*(1.-w.y);
        float fault = scoured+.34*grit.b+.17*grit.g+.25*speck+.095*lime;
        float lifted = smoothstep(.79,.91,fault)*age;
        float rim = (1.-smoothstep(.0,.067,abs(fault-.795)))*age;
        vec3 core = mix(diffuseColor.rgb*.67,vec3(.238,.151,.094),.57*lime);
        diffuseColor.rgb = mix(diffuseColor.rgb,core*(.82+.39*grit.g),lifted);
        diffuseColor.rgb *= 1.-.18*rim+.19*tide*age*(1.-lifted);
        finishHeight += .00069*rim+.00042*tide*age-(.0022+.0013*lime)*lifted;
        finishRoughness += .14*lifted+.073*rim+.052*tide*age;
      }
    }
    #endif
  }
  #endif
`;
