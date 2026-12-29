// 小件器物、腳底、葉緣的遮蔽只延伸數公分。以實際像素中心還原深度，
// 避免斜射時量到深度紋理的相鄰台階。遠景沿用大尺度環境遮蔽。
export const detail = `
uniform float shift;
uniform vec3 sunInView;
uniform float relief;
vec3 localLight(vec3 point, float distanceEye, vec3 inputLight) {
  vec3 across = dFdx(point);
  vec3 along = dFdy(point);
  if (distanceEye > 35. || distanceEye < .083 || relief <= .0) return inputLight;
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
  vec3 light = normalize(sunInView);
  float phase = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))) + shift);
  vec2 ray = vec2(cos(6.283185*phase),sin(6.283185*phase));
  float blocks = .0;
  for (int j = 0; j < TAPS; j++) {
    float fraction = (float(j)+.26+.57*phase)/float(TAPS);
    ray = mat2(-.737369,.67549,-.67549,-.737369) * ray;
    float radius = 1.38 + (span/pixel)*(.053+.89*fraction)*fraction;
    vec2 uv = vUv + round(ray*radius)/dims;
    float z = texture2D(surfaceDepth,uv).r;
    vec4 q = projectionInv*vec4(uv*2.-1.,z*2.-1.,1.);
    vec3 delta = q.xyz/q.w - point;
    float square = dot(delta,delta);
    vec3 axis = delta * inversesqrt(max(.00000001,square));
    float angle = max(dot(n,axis)-.102,0.);
    float influence = 1.-smoothstep(.016,1.,square/(span*span));
    float facing = max(0.,dot(axis,light));
    float sunWeight = .88+.74*facing*facing;
    float edge = min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
    blocks += angle*influence*sunWeight*smoothstep(.0,.012,edge);
  }
  float darken = clamp(blocks/float(TAPS),.0,.49) * weight;
  float emissive = smoothstep(.76,2.24,max(inputLight.r,max(inputLight.g,inputLight.b)));
  return inputLight * exp(-vec3(2.37,2.53,2.71)*darken*(1.-emissive));
}
`;
