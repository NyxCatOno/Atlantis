// The two freight loops stop on opposite sides of the hippodrome. Their
// wheels follow arcs at the turnarounds and spread out on the approaches.
export const deliveryBeds = [[205, 818], [982, 1324]];
export const turnRadius = 3.79;
const halfTrack = 0.787;
const distanceToTurn = deliveryBeds.map(([a, b]) => `min(z-${a}.,${b}.-z)`);

// A subset of worn flags has been lifted and reset with smaller blocks.
// Bound each job to its own lot so the shape cannot be cut at a cell edge.
// The repair is in world metres, independent of the repeating scan.
export const repairLot = [5.4, 6.1];
export const repairDrift = [1.95, 2.6];
const infill = `
    const vec2 lotSize = vec2(${repairLot.join(',')});
    vec2 lot = floor(vStone.xz/lotSize);
    vec3 draw = fract(lot.x*vec3(.607,.314,.723)+lot.y*vec3(.173,.674,.576)
      +vec3(.93,.28,.31));
    vec2 rel = vStone.xz - (lot+.5)*lotSize - vec2(${repairDrift.join(',')})*(draw.xy-.5);
    if (draw.z<.31 && max(abs(rel.x),abs(rel.y))<1.56 && length(vStone.xz)>350.) {
      // A setter works in short courses, fitting cut pieces at the ends.
      float yaw = (draw.x-.5)*.76;
      vec2 stone = mat2(1.,-yaw,yaw,1.)*rel;
      float age = fract(draw.z*18.6+draw.x*.352);
      // Settled courses follow the bedding. The same distortion on both
      // sides of a joint prevents the blocks from crossing or leaving gaps.
      stone += .029*sin(11.7*stone.yx+age*8.)+.013*sin(18.4*stone+stone.yx*23.);
      stone += vec2(.029*pores,.052*(speck-.17)+.018*(erosion-.5));
      float size = .234+.114*draw.y;
      float row = floor(stone.y/size+.5);
      float cut = fract(row*.618+draw.x*3.17);
      float width = .322+.203*cut;
      float u = stone.x/width+cut;
      float block = floor(u);
      float manner = fract(3.72*draw.y+block*.692+row*.317);
      vec2 center = vec2((block+.5-cut)*width,row*size);
      vec2 extent = vec2(.46+.39*draw.y,.45+.54*draw.x);
      float job = length(center/extent);
      if (job<.96+.17*cut && pixel<.16) {
        vec2 d = vec2((.5-abs(fract(u)-.5))*width,size*.5-abs(stone.y-row*size));
        float chipped = .004+.006*age+.014*(fleck-.5)+.007*erosion;
        float corner = .051+.045*manner;
        vec2 roundCut = vec2(corner)-d;
        float edgeDist = corner - length(max(roundCut,0.))
          - min(max(roundCut.x,roundCut.y),0.) - chipped;
        float mortar = 1.-smoothstep(-.43*pixel,.007+.39*pixel,edgeDist);
        float bevel = 1.-smoothstep(-.005,.019+.45*pixel,edgeDist);
        // Feather the relief at cut ends too. Without this, a derivative
        // quad spanning the rim of a repair creates a bright jagged line.
        float seating = smoothstep(0.,.009+.47*pixel,min(d.x,d.y));
        float bond = closeUp*(1.-smoothstep(.043,.16,pixel));
        float weathered = clamp(.79+.17*manner+.24*pores+.51*(speck-.19),.57,1.17);
        vec3 recycled = mix(vec3(.383,.277,.175),vec3(.246,.163,.095),age);
        vec3 blockFace = recycled*weathered*(.58+.47*manner+.27*fineTone);
        vec3 grout = vec3(.09,.059,.036)*(.55+.71*fleck);
        vec3 reset = mix(blockFace,grout,.84*mortar);
        float margin = 1.-smoothstep(.33,1.27,job+.28*(fleck-.5));
        diffuseColor.rgb = mix(diffuseColor.rgb,reset,bond*(.33+.5*margin)*(.72+.28*seating));
        finishHeight += bond*seating*(.0024*manner+.0014*pores+.001-.005*bevel);
        finishRoughness += bond*(.085+.19*mortar-.12*age);
        inset = bond*(.5+.42*margin)*(.51+.49*seating);
      }
    }
`;

// Keep the scan's fine grain but discard the old seams below the new work.
export const resetRelief = `
  if (inset>0.) {
    normal = normalize(mix(normal,mat3(viewMatrix)*(bevelN+.19*detail),inset));
  }
`;

// Reuse the scans' ambient occlusion to locate joints, and the material's
// relief and roughness channels so the wear follows the sun at grazing angles.
export const streetWear = `
  float inset = 0.;
  float pixel = length(fwidth(vStone.xz));
  if (textureSize(map,0).x > 128 && closeUp > 0. && f.y > .98 && abs(vStone.y-12.) < .04) {
    float x = abs(vStone.x);
    float z = vStone.z;
    float joints = 1.-smoothstep(.75,.94,orm.r);
    float fleck = clamp(.5+pores*.66+(speck-.19)*3.7,0.,1.);
    float deposit = smoothstep(.24,.83,1.65*speck+.49*erosion+.26*pores);
    float shelter = smoothstep(.12,.68,cover);
    float fineTone = clamp(value,.46,1.42);
    float tread = 0.;
    float furrow = 0.;
    float rub = 0.;
    float verge = 0.;
    float bed = max(${distanceToTurn.join(',')});
    if (x < 5.4 && bed > -5.4) {
      float side = sign(vStone.x);
      float phase = z*.096+side*1.93;
      float lane = 1.59+.214*sin(phase)+.094*sin(.201*z-side*.8);
      float straight = smoothstep(0.,24.,bed);
      float offset = length(vec2(x,min(0.,bed)))-mix(${turnRadius},lane,straight);
      float tyre = abs(abs(offset)-${halfTrack});
      float hollow = 1.-smoothstep(.014,.146,tyre);
      // A fainter second passage veers away and crosses the old groove.
      float drift = (.37+.27*sin(phase+side))*straight;
      float trace = 1.-smoothstep(.018,.116,abs(abs(offset+drift)-${halfTrack}));
      float uneven = .12*sin(z*.98+vStone.x*1.29)+.09*sin(z*.48-vStone.x*3.7);
      float pressure = smoothstep(.36,.82,.68*fleck+1.15*dust-.16*erosion+uneven);
      float scuff = (.04+.88*pressure)*(.26+.74*proximity);
      furrow = max(.33*trace, hollow) * scuff;
      rub = (1.-smoothstep(.035,.33,tyre)) * (.09+.79*deposit)*scuff;
      tread = (1.-smoothstep(.052,1.35,abs(offset)))*(.48+.47*fleck);
      finishHeight -= (.005*hollow+.0016*trace)*(.18+.82*scuff);
    }

    // The curb stones run about 2.34 m out from the east market's doors.
    float aisle = abs(vStone.x-85.);
    float stalls = 1.-smoothstep(45.,52.,abs(z-434.74));
    if (aisle < 5. && stalls > 0.) {
      float gutter = abs(aisle-1.61+.12*sin(z*.79)+.36*(dust-.28));
      float doorstep = smoothstep(2.48,3.72,aisle)*(1.-smoothstep(4.,5.,aisle));
      verge = stalls * max(1.-smoothstep(.025,.59,gutter),doorstep);
      tread = stalls * (1.-smoothstep(.27,1.75,aisle+.59*(speck-.19)));
    }

    // A dusty shoulder flanks the cleared trade route. Rain pools in
    // shallow cracks near tree beds and where the curb restricts drainage.
    float clear = harborBed.r*(1.-.83*harborBed.g);
    float vergeDust = max(harborBed.g,.79*harborBed.b);
    float sediment = max(.5*verge,vergeDust)*(.34+.38*deposit);
    float runoff = max(verge,harborBed.g)*smoothstep(.12,.73,
      .53*joints+.62*deposit+.26*erosion-.28*fleck);
    tread = max(tread,.53*clear);
    verge = max(verge,.57*vergeDust+.23*harborBed.a);
    ${infill}
    joints *= 1.-inset;
    float swept = (1.-.73*joints)*max(rub,tread);
    float grime = max(.73*shelter,verge) * (.22+.78*deposit) * (1.-.78*swept);
    float grit = max(grime, joints*(.12+.77*deposit)) * (1.-.62*furrow);
    float moss = smoothstep(.19,.73,grime*joints+grit*.27*fleck);
    vec3 stain = mix(vec3(.54,.36,.21),vec3(.21,.26,.083),moss);
    vec3 tint = mix(vec3(1.),stain,clamp(grit*.87+.21*grime,0.,1.));
    tint *= 1.-furrow*vec3(.42,.47,.51)-rub*.115+tread*.079;
    tint *= 1.-runoff*vec3(.21,.19,.17);
    diffuseColor.rgb *= mix(vec3(1.),tint,closeUp);
    vec3 gritColor = vec3(.238,.157,.086)*(.74+.49*fleck+.23*pores);
    diffuseColor.rgb = mix(diffuseColor.rgb,gritColor,closeUp*sediment*.56*(1.-runoff));
    finishHeight += (.0012*grit+.0017*moss+.0013*sediment-.001*runoff)*proximity;
    finishRoughness += closeUp * (.17*grit-.179*swept-.087*furrow
      +.24*sediment-.39*runoff);
  }
`;
