import { groundLight, shadowField } from './groundLight.js';

// At one third resolution, integrate diffuse returns from visible surfaces.
// Work in linear HDR, before bloom, exposure, and tone mapping.
export const gather = `
#include <packing>
${shadowField}
${groundLight}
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
  float reach = mix(4.6,17.,smoothstep(19.,103.,depth));
  if (depth>166. || depth<.08) {
    gl_FragColor = vec4(0.,0.,0.,200.);
    return;
  }
  vec2 lens = vec2(projectionInv[0][0],projectionInv[1][1]);
  vec2 stepUV = 1./vec2(textureSize(surfaceDepth,0));
  // Limit the projected radius in pixels, keeping the footprint round on
  // wide screens. Nearby corners need more samples than the far arcades.
  vec2 limit = .5 * min(.46*lens.y,reach/-p.z)/lens;
  float seed = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+shift);
  float phase = seed*6.283185;
  vec2 dir = vec2(cos(phase),sin(phase));
  vec3 light = vec3(0.);
  for (int i=0; i<20; ++i) {
    dir = mat2(-.737369,.67549,-.67549,-.737369)*dir;
    float radius = (float(i)+.47+.48*seed)/20.;
    vec2 at = vUv + limit*dir*radius*(.38+.62*radius);
    float edge = min(min(at.x,at.y),min(1.-at.x,1.-at.y));
    if (edge <= 0.) continue;
    vec3 q = viewPoint(at);
    vec3 delta = q-p;
    float len2 = dot(delta,delta);
    float facing = dot(normal,delta)*inversesqrt(max(.00001,len2));
    if (facing <= .048 || len2 > reach*reach) continue;
    // Estimate the emitter's facing in the plane containing both camera
    // rays. The underside of a lintel must not be lit by its own upper face.
    vec3 inward = viewPoint(at - dir*stepUV*1.65) - q;
    vec3 sourceN = cross(cross(inward,q),inward);
    sourceN *= -inversesqrt(max(1.e-21,dot(sourceN,sourceN)));
    float emit = max(0.,dot(sourceN,-delta)*inversesqrt(max(.00001,len2)));
    float weight = (facing-.048)*(.19+.81*emit)*(1.-smoothstep(.018,1.,len2/(reach*reach)));
    // Reject a point hidden by the nearer edge of a door, pillar or pot.
    float mid = viewPoint((vUv+at)*.5).z;
    float intercept = mid - 2.*p.z*q.z/(p.z+q.z);
    weight *= 1.-smoothstep(.044,.17,intercept/(.42+sqrt(len2)));
    vec3 source = max(texture2D(image,at).rgb,vec3(0.));
    // Limit highlights with one scalar, keeping the hue of a hot oil lamp.
    float peak = max(source.r,max(source.g,source.b));
    light += (source/(1.+.28*peak))*weight*smoothstep(0.,.026,edge);
  }
  float blend = (1.-smoothstep(91.,164.,depth))*(1.-smoothstep(67.,119.,height));
  vec3 pavement = streetReturn(p,normal,seed);
  gl_FragColor = vec4((light/20.+pavement)*blend,depth);
}`;

export const resolve = `
  // Filter irradiance and depth as a pair. Interpolating depth first creates
  // bright seams where a dark column crosses a sunlit wall.
  vec2 slope = clamp(vec2(dFdx(dist),dFdy(dist)),vec2(-.08),vec2(.08));
  if (dist < 166.) {
    vec3 bounce = vec3(0.);
    float total = .002;
    vec2 grid = vUv/texel-.5;
    ivec2 center = ivec2(round(grid));
    ivec2 last = textureSize(irradiance,0)-1;
    vec2 cells = texel*vec2(textureSize(surfaceDepth,0));
    for (int i=-1; i<=1; ++i) {
      for (int j=-1; j<=1; ++j) {
        ivec2 cell = clamp(center+ivec2(i,j),ivec2(0),last);
        vec4 sampleGI = texelFetch(irradiance,cell,0);
        vec2 offset = vec2(cell)-grid;
        float dz = (dist + dot(offset*cells,slope)-sampleGI.w)/(.027 + dist*.016);
        float weight = 1./((1.+dz*dz)*(1.+dot(offset,offset)*.72));
        total += weight;
        bounce += sampleGI.rgb*weight;
      }
    }
    float luma = dot(base,vec3(.21,.72,.07));
    vec3 albedo = clamp(sqrt(max(base,vec3(0.)))*1.81,vec3(.086),vec3(.94));
    vec3 spill = min(bounce/total,vec3(.34)) * albedo;
    base += spill*(1.58-.98*smoothstep(.02,.52,luma));
  }
`;
