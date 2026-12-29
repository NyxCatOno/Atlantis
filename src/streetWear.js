// The two freight loops stop on opposite sides of the hippodrome. Their
// wheels follow arcs at the turnarounds and spread out on the approaches.
export const deliveryBeds = [[205, 818], [982, 1324]];
export const turnRadius = 3.79;
const halfTrack = 0.787;
const distanceToTurn = deliveryBeds.map(([a, b]) => `min(z-${a}.,${b}.-z)`);

// Reuse the scans' ambient occlusion to locate joints, and the material's
// relief and roughness channels so the wear follows the sun at grazing angles.
export const streetWear = `
  if (textureSize(map,0).x > 128 && closeUp > 0. && f.y > .98 && abs(vStone.y-12.) < .04) {
    float x = abs(vStone.x);
    float z = vStone.z;
    float joints = 1.-smoothstep(.75,.94,orm.r);
    float fleck = clamp(.5+pores*.66+(speck-.19)*3.7,0.,1.);
    float deposit = smoothstep(.24,.83,1.65*speck+.49*erosion+.26*pores);
    float shelter = smoothstep(.12,.68,cover);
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

    float swept = (1.-.73*joints)*max(rub,tread);
    float grime = max(.73*shelter,verge) * (.22+.78*deposit) * (1.-.78*swept);
    float grit = max(grime, joints*(.12+.77*deposit)) * (1.-.62*furrow);
    float moss = smoothstep(.19,.73,grime*joints+grit*.27*fleck);
    vec3 stain = mix(vec3(.54,.36,.21),vec3(.21,.26,.083),moss);
    vec3 tint = mix(vec3(1.),stain,clamp(grit*.87+.21*grime,0.,1.));
    tint *= 1.-furrow*vec3(.42,.47,.51)-rub*.115+tread*.079;
    diffuseColor.rgb *= mix(vec3(1.),tint,closeUp);
    finishHeight += (.0012*grit+.0017*moss)*proximity;
    finishRoughness += closeUp * (.17*grit-.179*swept-.087*furrow);
  }
`;
