// Sample the sun's own view of the street. Unlike a screen-space gather,
// a bright opening behind the camera still returns light onto the facade.
export const shadowField = `
uniform sampler2D sunDepth;
uniform mat4 sunSpace;
uniform mat4 viewToWorld;
uniform vec3 sunDir;
uniform float sunlight;
uniform sampler2D skyLightField;
float sunWindow(vec3 q, float openLight) {
  float edge = max(abs(q.x-.5),abs(q.y-.5));
  if (edge >= .5 || q.z<.0 || q.z>1.) return openLight;
  float z = unpackRGBAToDepth(texture2D(sunDepth,q.xy));
  // About 2 cm of bias over the full orthographic sun camera depth.
  float direct = smoothstep(-.000002,.000006,z-q.z+.000004);
  return mix(direct,openLight,smoothstep(.425,.5,edge));
}
`;

export const groundLight = `
uniform vec3 sunColor;
vec3 streetReturn(vec3 p, vec3 normal, float seed) {
  if (sunlight<.001 || length(p)>48.) return vec3(0.);
  vec3 world = (viewToWorld*vec4(p,1.)).xyz;
  vec3 face = mat3(viewToWorld)*normal;
  float radius = length(world.xz);
  // Only the flat coastal market is surveyed here. Do not project that
  // ground plane up the surrounding hills or out across the canal.
  vec2 quay = vec2(41.)-abs(world.xz-vec2(233.,6281.));
  float edge = min(quay.x,quay.y);
  float floorY = edge > 0. ? 11.91 : 12.;
  float level = world.y-floorY;
  if (level<.018 || level>13. || face.y>.76) return vec3(0.);
  // Keep the fitted street plane out of palace terraces, the hippodrome,
  // and ship lanes. Taper the effect before a sample crosses a quay.
  float land = max(min(radius-350.,550.-radius),min(radius-1350.,1760.-radius));
  if (world.z>0.) land = min(land,abs(world.x)-25.);
  land = max(land,edge);
  if (land<.6) return vec3(0.);
  vec2 front = face.xz/max(.001,length(face.xz));
  vec2 crossRoad = vec2(front.y,-front.x);
  float spread = min(land*.43,clamp(.42+level*.77,.57,4.4));
  vec3 origin = (sunSpace*vec4(world.x,floorY+.025,world.z,1.)).xyz;
  float energy = .0;
  for (int i=0;i<6;i++) {
    float index = float(i)+.5;
    float angle = (index-3.)*.421;
    float offset = fract(index*.618034+seed);
    vec2 foot = (cos(angle)*front+sin(angle)*crossRoad)*spread*(.37+1.61*offset);
    vec3 ray = vec3(foot.x,-level,foot.y);
    float receiver = max(.0,dot(face,ray)*inversesqrt(dot(ray,ray)));
    vec3 stepToFloor = mat3(sunSpace)*vec3(foot.x,.0,foot.y);
    float visible = sunWindow(origin+stepToFloor,0.);
    // A parapet or a second wall may occlude the return path. A lit
    // midpoint is supporting evidence, not a requirement in deep shade.
    vec3 middle = origin+.5*(stepToFloor+sunSpace[1].xyz*level);
    energy += receiver*visible*(.53+.47*sunWindow(middle,0.));
  }
  float heightFade = smoothstep(.018,.23,level)*(1.-smoothstep(5.,13.,level));
  float gain = heightFade*smoothstep(.6,2.,land)*(1.-smoothstep(26.,48.,length(p)));
  return sunColor*vec3(.137,.096,.056)*energy*(gain/6.)*sunlight*sunDir.y;
}
`;
