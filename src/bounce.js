// 一次漫反射。以當幀 HDR 畫面作光源，將深度還原成相機空間座標。
// 拒絕同平面、遠景和投影邊界，避免把天空或遠處的亮牆灑到近景。
export const gather = `
uniform sampler2D image;
uniform sampler2D surfaceDepth;
uniform mat4 projectionInv;
uniform float shift;
uniform float height;
varying vec2 vUv;
vec3 viewPoint(vec2 at) {
  float z = texture2D(surfaceDepth,at).r;
  vec4 p = projectionInv*vec4(at*2.-1.,z*2.-1.,1.);
  return p.xyz / p.w;
}
void main() {
  vec3 p = viewPoint(vUv);
  vec3 n = cross(dFdx(p),dFdy(p));
  vec3 normal = n*inversesqrt(max(1e-21,dot(n,n)));
  float depth = length(p);
  float reach = mix(3.9,17.,smoothstep(22.,103.,depth));
  if (depth>166. || depth<.08) {
    gl_FragColor = vec4(0.,0.,0.,200.);
    return;
  }
  vec2 limit = min(vec2(.18), .5*reach/(-p.z*vec2(projectionInv[0][0],projectionInv[1][1])));
  float seed = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))) + shift);
  float phase = seed*6.283185;
  vec2 dir = vec2(cos(phase),sin(phase));
  vec3 light = vec3(0.);
  for (int i=0; i<20; ++i) {
    dir = mat2(-.737369,.67549,-.67549,-.737369)*dir;
    float radius = (float(i)+.67+.28*seed)/20.;
    vec2 at = vUv + limit*dir*radius*(.3+.7*radius);
    vec3 q = viewPoint(at);
    vec3 delta = q - p;
    float len2 = dot(delta,delta);
    vec3 incoming = delta * inversesqrt(max(len2,.00001));
    float facing = max(0.,dot(normal,incoming)-.065);
    float footprint = min(at.x,min(at.y,min(1.-at.x,1.-at.y)));
    float falloff = 1.-smoothstep(.05,1.,len2/(reach*reach));
    float weight = facing*falloff*smoothstep(0.,.027,footprint);
    // Suppress rays crossing an object in front of both endpoints.
    float mid = viewPoint((vUv+at)*.5).z;
    float intercept = mid - 2.*p.z*q.z/(p.z+q.z);
    weight *= 1.-smoothstep(.06,.25,intercept/(.7+sqrt(len2)));
    vec3 sampleColor = clamp(texture2D(image,at).rgb,0.,1.8);
    light += weight*sampleColor;
  }
  float blend = (1.-smoothstep(91.,164.,depth))*(1.-smoothstep(67.,119.,height));
  gl_FragColor = vec4(light*(blend/20.),depth);
}`;

export const resolve = `
  vec3 bounce = vec3(0.);
  float total = .004;
  for (int i=-1; i<=1; ++i) {
    for(int j=-1; j<=1; ++j) {
      vec2 uv = vUv + vec2(i,j)*texel*1.17;
      vec4 sampleGI = texture2D(irradiance,uv);
      float dz = abs(dist-sampleGI.w)/(.046 + dist*.031);
      float weight = 1./((1.+dz*dz)*(1.+float(i*i+j*j)*.64));
      total += weight;
      bounce += sampleGI.rgb*weight;
    }
  }
  vec3 albedo = min(vec3(.98),sqrt(max(base,vec3(0.)))*1.54);
  vec3 spill = min(bounce/total,vec3(.33)) * albedo;
  base += .72*spill * (1. - .85*smoothstep(.14,.54,dot(base,vec3(.21,.72,.07))));
`;
