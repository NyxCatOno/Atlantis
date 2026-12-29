// Estimate spray once per building face. The quays follow the three annuli,
// a 50 m cut leads south, and the plain opens to the sea near its mouth.
export const exposure = `
  varying float vSpray;
  float sprayAt(vec2 site, vec3 aspect) {
    float r = length(site);
    vec3 toRing = r - vec3(300.,650.,1200.);
    vec3 banks = abs(toRing) - vec3(50.,100.,150.);
    float shore = min(banks.x,min(banks.y,banks.z));
    float canal = site.y>1350. ? abs(site.x)-25. : 1.e4;
    float sea = 6350.-site.y;
    float front = min(shore,min(canal,sea));
    float signToWater = shore==banks.x ? -sign(toRing.x)
      : (shore==banks.y ? -sign(toRing.y) : -sign(toRing.z));
    vec2 wind = front==sea ? vec2(0.,1.) :
      (front==canal ? vec2(-sign(site.x),0.) : site*signToWater/max(1.,r));
    return (1.-smoothstep(8.,177.,front))*(.65+.35*dot(aspect.xz,wind));
  }
`;

// Local coordinates are metres from the sill or threshold. Use the existing
// scans for broken edges, so the patches stay attached as the camera moves.
// The four channels are loss of finish, fresh lime, runoff, and a lifted lip.
export const limework = `
  varying float vSpray;
  vec4 limeHistory(vec2 q, float halfSpan, float door, float above,
      float baySeed, vec3 grain, float pixel) {
    float left = step(baySeed,.5);
    float pickSide = 1.-2.*left;
    float phase = fract(baySeed*7.371);
    float loose = fract(baySeed*17.74);
    float side = q.x*pickSide;
    float run = max(0.,-q.y);
    float rough = dot(grain-vec3(.266),vec3(.23,.44,.29));
    float dripEnd = abs(q.x)-halfSpan;
    float tongue = mix(.34,1.,step(.0,side))*(.61+phase*1.28);
    float thread = dripEnd+(.026-.053*loose)*run + .42*rough;
    float water = 1.-smoothstep(.015,.144+.052*run+pixel,abs(thread));
    float split = 1.-smoothstep(.006,.038+pixel,abs(thread+.104-.022*run));
    float damp = smoothstep(.0,.10,run)*(1.-smoothstep(.09,tongue,run+rough));
    float rain = (1.-door)*damp*(.83*water+.43*split)*(.76+.48*vSpray);

    // A ragged lower arris sheds lime first. Where the mason squared off
    // damage, overlap strokes feather into the earlier limewash.
    float tide = above-.27-.53*vSpray-.47*phase - 2.7*rough;
    float salts = (1.-smoothstep(.0,.21,abs(tide)))*(.28+.72*vSpray);
    vec2 fromJamb = vec2(side-halfSpan, q.y-mix(-.19,.53,door));
    vec2 reach = vec2(.13+.24*loose,.21+.24*phase);
    vec2 tool = fromJamb-vec2(.06,.03);
    tool.x += tool.y*(.43-.81*phase);
    vec2 stroke = abs(tool)-reach*.57;
    float dab = length(max(stroke,.0))+min(.0,max(stroke.x,stroke.y))-.127
      +1.48*rough+.034*(grain.x-.26);
    float fresh = (1.-smoothstep(-.053,.049+pixel,dab))*smoothstep(.61,.84,loose);
    // Cracks leave the loaded corner of the sill. At a door they climb
    // from the threshold instead. Taper their width and coverage separately
    // so that coarse pixels retain the larger flakes, not a thick black line.
    float travel = mix(-q.y,q.y,door);
    float fault = side-halfSpan-(.53-.76*phase)*travel;
    fault += (.58*grain.b-.43*grain.r-.04)+.24*rough;
    fault += (.22-.37*loose)*max(.0,travel-.23);
    float reachEnd = .39+.51*phase;
    float trace = smoothstep(.01,.13,travel)*(1.-smoothstep(.23,reachEnd,travel));
    float shear = trace*smoothstep(.28,.69,phase)*(1.-fresh);
    float splitEdge = abs(fault) + .004*travel;
    float fissure = shear*(1.-smoothstep(.002,.007+pixel,splitEdge))
      *(1.-smoothstep(.004,.039,pixel));
    float flaking = shear*(1.-smoothstep(.014,.126+pixel,splitEdge+1.35*rough));
    float decay = max(.0,1.-length(fromJamb/vec2(.33+.28*phase,.42+.37*loose)));
    float exposed = .73*decay+.24*flaking+.27*rain+.57*salts-3.3*rough
      +.27*(1.-smoothstep(-.08,.34,tide))+.12*phase;
    float loss = max(.49*fissure,smoothstep(.65,.79+pixel,exposed)*(1.-fresh));
    float curl = (1.-smoothstep(.024,.115+pixel,abs(exposed-.69)))*(1.-fresh)
      +.61*salts+.44*(1.-smoothstep(.004,.021+pixel,abs(dab)))*fresh;
    float seep = rain*(.49+.53*phase)+.38*flaking+.86*fissure;
    return vec4(loss,fresh,min(1.24,seep),curl*(1.-fissure));
  }

  vec3 limeColor(vec3 coat, vec4 state, float grain) {
    vec3 wet = coat*(1.-state.z*vec3(.38,.48,.54));
    vec3 repair = mix(wet,vec3(.62,.52,.40)*(.70+grain),.39*state.y);
    return repair+vec3(.112,.102,.084)*state.w;
  }

  // A few millimetres of missing render. Project screen derivatives back
  // onto the wall axes and limit the tilt at grazing incidence.
  vec2 limeSlope(vec4 state, vec2 du, vec2 dv) {
    float level = -.009*state.x+.003*state.y+.0016*state.w;
    vec2 slope = mat2(dv.y,-dv.x,-du.y,du.x)*vec2(dFdx(level),dFdy(level));
    float det = du.x*dv.y-du.y*dv.x;
    return -sign(det)*slope/max(.00000001,abs(det)+1.6*length(slope));
  }
`;
