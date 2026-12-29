// 斜視池底時，石片、細砂與環紋依折射後的投影面積淡出。上方盛水的金碗有獨立的淺底。
export const tesserae = `
float bubbleAt(vec2 at,float phase) {
  vec2 cell = floor(at);
  float seed = chips(cell);
  vec2 centre = .5+vec2(.354,.371)*sin(vec2(39.,75.)*seed+vec2(phase,1.3*phase));
  float radius = .046+.195*chips(cell+vec2(2.,5.));
  float edge = length(fract(at)-centre);
  return (1.-smoothstep(.012,.074,abs(edge-radius)))*(.31+.68*seed);
}

vec3 stones(vec2 at,vec2 d,float bowl,float flow,float footprint) {
  vec2 uv = at*vec2(5.6,5.15);
  uv.x += .5*mod(floor(uv.y),2.);
  vec2 mortar = abs(fract(uv)-.5);
  float grout = max(mortar.x,mortar.y);
  float grain = chips(floor(uv));
  vec2 cut = ripples(at*.671);
  float vein = sin(24.*at.x+13.*at.y+7.*cut.r);
  float mineral = .73+.24*grain+.246*cut.y+.052*vein;
  float seam = smoothstep(.462-grain*.012,.498,grout);
  vec3 limestone = mix(vec3(.25,.42,.344),vec3(.266,.752,.678),.42+.52*grain);
  vec3 stone = limestone * mineral * (1.-.44*seam);
  float size = length(d);
  if(flow>.0 && size<3.98) {
    float distanceToBand = abs(size-3.68);
    float angle = atan(d.y,d.x);
    float inlay = 1.-smoothstep(.18,.19,distanceToBand);
    float wire = 1.-smoothstep(.014,.022,abs(distanceToBand-.138));
    float scroll = 1.-smoothstep(.022,.045,abs(size-3.68-.068*sin(angle*48.)));
    float chip = chips(vec2(floor(24.*size),floor(140.*angle)));
    float glint = max(scroll,wire)*(.46+.53*chip);
    vec3 inset = mix(vec3(.038,.131,.151),vec3(.87,.75,.348),glint);
    stone = mix(stone,inset*(.72+.41*chip),inlay);
  }
  float fine = 1.-smoothstep(.019,.15,footprint);
  stone = mix(vec3(.211,.465,.403),stone,fine);
  if (bowl>.5) {
    float radial = cos(24.*atan(d.y,d.x));
    float gilding = .69+.21*radial*smoothstep(.18,.77,size)+.54*cut.y;
    stone = mix(vec3(.34,.171,.053),vec3(.864,.561,.18),gilding);
    stone *= 1.-.25*smoothstep(1.,1.23,size)-.34*(1.-smoothstep(.05,.23,size));
  }
  return stone;
}
`;

export const foam = `
  // 八道水各自的撞擊點。含氣水層、破裂泡壁和正在擴散的兩層波紋分開著色。
  if (strength>.025 && l<1.23 && dist<68.) {
    vec2 outward = r/max(.001,l);
    vec2 slide = vec2(.072,-.31)*t;
    vec2 mist = ripples(r*2.86+outward*.17*l+slide+slope*.28);
    vec2 cloud = ripples(r*6.92+slide*1.58+.38*mist);
    float nearby = 1.-smoothstep(2.,9.,dist);
    float rim = 0.;
    if (nearby>.01 && l<.62) {
      vec2 bubbly = r+mist*.034+cap*.013+outward*.017*cos(l*23.-t*3.);
      rim = .72*bubbleAt(bubbly*47.+slide*1.46,t*2.7);
      rim += .81*bubbleAt(bubbly.yx*97.-slide*1.23,t*4.);
    }
    float impact = exp(-max(.0,l-.047)*6.08);
    float snarl = smoothstep(-.11,.28,.24*cap.x+.69*small.y+.83*cloud.x+mist.y+.66*impact);
    float ring = sin(39.*l+1.3*mist.x-8.1*t);
    float circles = smoothstep(.78,1.,ring)*strength;
    float density = impact*(.23+.74*snarl+.34*rim*nearby) + .115*circles;
    float scattering = clamp(density,0.,.976);
    vec3 air = .5*poolDay+.86*reflectedLight.indirectDiffuse;
    vec3 tint = mix(vec3(.38,.73,.71),vec3(.97,1.,.94),snarl);
    liquid = mix(liquid,tint*air*(.88+nearby*rim*.21),scattering);
  }
  outgoingLight = liquid;
`;
