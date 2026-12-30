// 小件器物、腳底、葉緣的遮蔽只延伸數公分。以實際像素中心還原深度，
// 避免斜射時量到深度紋理的相鄰台階。遠景沿用大尺度環境遮蔽。
export const detail = `
uniform float shift;
uniform vec3 sunInView;
uniform float relief;
uniform vec2 portraitPlane;
uniform float sunlight;
// Trace a short segment toward the sun. It bridges the gap made by the
// shadow map bias under feet, pottery bases and the lips of steps.
float sunContact(vec3 p, vec3 light, float pixel, float phase, float closeFace) {
  float lengthRay = mix(min(.42, .126 + .015 * abs(p.z)), .028, closeFace);
  vec2 focal = .5/vec2(projectionInv[0][0],projectionInv[1][1]);
  float blocked = 0.;
  for (int i=0; i<7; ++i) {
    float t = (float(i)+.64+.48*phase)/7.;
    vec3 q = p + light*(lengthRay*t*(.37+.63*t));
    if (q.z >= -.07) break;
    vec2 uv = vUv + focal*(q.xy/-q.z - p.xy/-p.z);
    float edge = min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
    if (edge<=0.) break;
    float z = texture2D(surfaceDepth,uv).r;
    float delta = -1./(projectionInv[2].w*(z*2.-1.)+projectionInv[3].w) - q.z;
    // Sky and unrelated silhouettes several metres away cast no shadow.
    float front = smoothstep(.002+pixel,.004+pixel*2.6 + .005*closeFace,delta);
    float behind = 1.-smoothstep(.036,.114+pixel*3.,delta);
    blocked = max(blocked,front*behind*smoothstep(.0,.018,edge)*(1.-.69*t*t));
  }
  return blocked;
}
vec3 localLight(vec3 point, float distanceEye, vec3 inputLight) {
  vec3 across = dFdx(point);
  vec3 along = dFdy(point);
  if (distanceEye > 35. || distanceEye < .083 || relief <= .0) return inputLight;
  float peak = max(inputLight.r,max(inputLight.g,inputLight.b));
  if (peak >= 2.24) return inputLight;
  vec3 n = cross(across,along);
  n *= inversesqrt(max(1.e-24,dot(n,n)));
  vec2 dims = vec2(textureSize(surfaceDepth,0));
  vec2 width = -2.*point.z*vec2(projectionInv[0][0], projectionInv[1][1])/dims;
  float pixel = max(width.x,width.y);
  float span = clamp(.092 + .035*distanceEye,.087,.46);
  span = min(span,pixel*115.);
  float weight = relief * (1.-smoothstep(16.,35.,distanceEye));
  // 消除前後景深度不連續處的假陰影。
  weight *= 1.-smoothstep(.11,.53,(abs(across.z)+abs(along.z))/span);
  if (weight <= .001) return inputLight;
  vec3 light = normalize(sunInView);
  float phase = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))) + shift);
  vec2 ray = vec2(cos(6.283185*phase),sin(6.283185*phase));
  float blocks = .0;
  vec2 invDims = 1. / dims;
  float spanOverPixel = span / pixel;
  float invSpan2 = 1. / (span * span);
  float invTaps = 1. / float(TAPS);
  vec2 pScale = vec2(projectionInv[0][0], projectionInv[1][1]);
  vec2 pShift = vec2(projectionInv[3][0], projectionInv[3][1]);
  float p2w = projectionInv[2].w;
  float p3w = projectionInv[3].w;
  for (int j = 0; j < TAPS; j++) {
    float fraction = (float(j)+.26+.57*phase)*invTaps;
    ray = mat2(-.737369,.67549,-.67549,-.737369) * ray;
    float radius = 1.38 + spanOverPixel*(.053+.89*fraction)*fraction;
    vec2 uv = vUv + round(ray*radius)*invDims;
    float z = texture2D(surfaceDepth,uv).r;
    float invW = 1. / (p2w*(z*2.-1.) + p3w);
    vec3 delta = vec3((uv*2.-1.)*pScale + pShift, -1.)*invW - point;
    float square = dot(delta,delta);
    vec3 axis = delta * inversesqrt(max(.00000001,square));
    float angle = max(dot(n,axis)-.102,0.);
    float influence = 1.-smoothstep(.016,1.,square*invSpan2);
    float facing = max(0.,dot(axis,light));
    float sunWeight = .88+.74*facing*facing;
    float edge = min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
    blocks += angle*influence*sunWeight*smoothstep(.0,.012,edge);
  }
  float darken = clamp(blocks*invTaps,.0,.49) * weight;
  // 特寫時用眼睛所在景深區隔臉與背景。三角面方向只拿來調節接觸陰影，
  // 鼻翼和唇溝由材質的平滑法線受光，避免畫面空間的硬三角陰影重複加深。
  float closeFace = portraitPlane.y*(1.-smoothstep(.125,.31,abs(-point.z-portraitPlane.x)));
  float facingSun = mix(smoothstep(.08,.39,dot(n,light)), .19, closeFace);
  float gain = sunlight*weight*facingSun
    * smoothstep(.043,.27,dot(inputLight,vec3(.21,.72,.07)));
  float sunBlock = 0.;
  if (gain>.015) sunBlock = sunContact(point,light,pixel,phase,closeFace)*gain;
  float emissive = smoothstep(.76,2.24,peak);
  vec3 occlusion = vec3(2.61,2.81,2.95)*darken + vec3(.86,.77,.64)*sunBlock;
  return inputLight * exp(-occlusion*(1.-emissive));
}
`;
