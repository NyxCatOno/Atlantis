// 窗洞後的視差空間只服務從街上望進去的視角。沿牆的局部座標以公尺計，
// 依序求牆面、家具和窗簾的相交點，回傳日間反照率及夜裡能透出的燈光比例。
export const interior = `
  float roomMask(float distanceToEdge,float pixel) {
    return 1.-smoothstep(-pixel,pixel,distanceToEdge);
  }
  vec4 throughWall(vec2 xy, vec2 slope, vec2 bay, vec2 aperture, float seed, float pixel) {
    float style = fract(seed*6.72+.17);
    float side = style>.53 ? 1. : -1.;
    vec2 radius = max(aperture+.28,vec2(min(bay.x*.484,2.51),min(bay.y*.433,1.86)));
    float rear = 2.81+1.35*style;
    vec2 edge = (radius-sign(slope)*xy)/max(abs(slope),vec2(.0001));
    float t = min(rear,min(edge.x,edge.y));
    vec2 hit = xy+t*slope;
    bool flank = edge.x<rear && edge.x<edge.y;
    bool level = edge.y<rear && edge.y<=edge.x;
    vec2 surface = level ? vec2(hit.x,t) : vec2(flank ? t : hit.x,hit.y);
    float px = max(.005,pixel);
    float lod = clamp(log2(254.*px),0.,6.);
    float plaster = textureLod(chipped,.37*surface+seed,lod).g;
    float timber = textureLod(shutters,.55*surface.yx+style,lod).r;
    float above = hit.y+radius.y;
    float reveal = level ? radius.x-abs(hit.x) : radius.y-abs(hit.y);
    if (t<rear) reveal = min(reveal,rear-t);
    else reveal = min(reveal,radius.x-abs(hit.x));
    float shade = (.38+.62*smoothstep(.0,.57,reveal))*(.67+1.25*plaster);
    vec3 wall = mix(vec3(.136,.112,.087),vec3(.102,.119,.128),style);
    float light = .89;
    if (level) {
      // 斜仰時看見木樑，俯視則是有接縫的紅陶地坪。
      if (hit.y>.0) {
        float beam = roomMask(abs(fract(t*.92+style)-.5)-.087,px);
        wall = vec3(.068,.039,.019)*(.35+2.49*timber)*(1.-.65*beam);
        light = .39-.22*beam;
      } else {
        vec2 joint = abs(fract(surface*2.)-.5);
        float seam = roomMask(min(joint.x,joint.y)-.012,px*2.);
        wall = vec3(.107,.069,.043)*(1.-.49*seam);
        light = .62-.28*seam;
      }
    } else {
      float trim = roomMask(above-.98,px);
      float border = roomMask(abs(above-1.083)-.031,px);
      wall *= mix(vec3(1.),vec3(.78,.44,.34),max(border,trim));
      light *= 1.-.37*trim-.54*border;
      float u = surface.x - (flank ? rear*.65 : radius.x*side*.37);
      float lintel = max(abs(u)-.563,above-2.28);
      float portal = roomMask(lintel+.091,px);
      float frame = roomMask(lintel,px)-portal;
      wall *= 1.-.85*portal-.64*frame;
      light *= 1.-.87*portal-.66*frame;
    }
    vec2 lamp = vec2(-side*.83,-.28);
    vec3 delta = vec3(hit-lamp,t-1.54);
    light *= shade*(.29+2.01/(.91+dot(delta,delta)));
    wall *= shade*(.46+.82/(.72+t));
    // 內牆前的長凳和水甕。器物在窗後約一公尺，觀察者側移時會與後牆錯開。
    float bench = 1.08+.63*style;
    if (bench<t && seed>.13) {
      vec2 q = xy+bench*slope;
      q.x = side*q.x-.48;
      q.y += radius.y-1.04;
      float shelf = max(abs(q.x)-1.02,abs(q.y+.051)-.051);
      float legs = max(abs(abs(q.x)-.77)-.044,q.y);
      float h = q.y/(.65+.24*seed);
      float r = .084+.162*smoothstep(.0,.45,h)-.16*smoothstep(.57,.85,h)
        +.042*smoothstep(.88,.94,h);
      float turn = clamp(q.x/r,-1.,1.);
      float curve = sqrt(max(.0,1.-turn*turn));
      float pot = max(abs(q.x)-r,max(-q.y,h-1.));
      vec2 lug = (vec2(abs(q.x),h)-vec2(.167,.765))*vec2(1.,.64);
      float handle = abs(length(lug)-.077)-.017;
      float jar = min(pot,handle);
      float silhouette = roomMask(min(min(shelf,legs),jar),px);
      vec2 uvClay = vec2(asin(turn)*.41,h);
      float pores = textureLod(chipped,uvClay+seed,lod).r;
      float line = abs(h-.621);
      float band = max(roomMask(abs(line-.068)-.009,px),
        roomMask(abs(h-.621-.019*sin(27.*uvClay.x))-.014,px));
      band = max(band,roomMask(abs(h-.962)-.017,px));
      float glaze = pow(max(.0,.82*curve-.572*turn),17.)*smoothstep(.29,.57,h);
      float contact = .48+.52*smoothstep(0.,.21,h);
      float form = (.23+.72*curve-.18*turn)*contact*(.68+1.91*pores);
      vec3 clay = mix(vec3(.148,.067,.029),vec3(.036,.021,.012),band)*form;
      clay += glaze*vec3(.026,.019,.012);
      vec3 oak = vec3(.041,.024,.014)*(.57+1.68*timber);
      float foot = exp(-23.*q.x*q.x);
      wall = mix(wall,q.y>0. ? clay : oak*(1.-.45*foot),silhouette);
      light = mix(light,q.y>0. ? .23*form*(1.-.67*band) : .066,silhouette);
    }
    if (style>.16 && t>.42) {
      vec2 cloth = xy+.42*slope;
      float cord = exp(-2.9*(cloth.y+.17)*(cloth.y+.17));
      float u = side*cloth.x-aperture.x*(.27+.41*style+.32*cord)+.039*sin(4.*cloth.y+seed);
      float curtain = roomMask(-u,px);
      vec2 thread = vec2(u,cloth.y);
      float fabric = textureLod(chipped,vec2(1.9,1.36)*thread+style,lod).g;
      float folds = sin(37.*u+1.6*cord)+.34*sin(81.*u-2.1*cord+.76*fabric);
      folds += .16*sin(114.*u+.81*cord+3.1*cloth.y);
      float hem = roomMask(abs(u-.064)-.019,px);
      hem = max(hem,roomMask(abs(u-.122)-.009,px));
      float weave = (.83+.27*folds-.34*hem)*(.65+1.17*fabric);
      weave *= .59+.41*smoothstep(.0,.28,aperture.y-cloth.y);
      vec3 linen = mix(vec3(.224,.177,.108),vec3(.092,.137,.128),step(.54,seed));
      wall = mix(wall,linen*weave,curtain);
      light = mix(light,(.29+.11*style)*weave,curtain);
    }
    return vec4(max(vec3(.002),wall),max(.016,light));
  }
`;
