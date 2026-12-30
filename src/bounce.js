import { reprojection } from './temporal.js';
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
  float invW = 1. / (projectionInv[2].w*(z*2.-1.) + projectionInv[3].w);
  return vec3((at*2.-1.)*vec2(projectionInv[0][0],projectionInv[1][1])
    + vec2(projectionInv[3][0],projectionInv[3][1]), -1.) * invW;
}
void main() {
  vec3 p = viewPoint(vUv);
  float depth = length(p);
  float reach = mix(4.6,17.,smoothstep(19.,103.,depth));
  if (depth>166. || depth<.08) {
    gl_FragColor = vec4(0.,0.,0.,200.);
    return;
  }
  vec2 lens = vec2(projectionInv[0][0],projectionInv[1][1]);
  vec2 stepUV = 1./vec2(textureSize(surfaceDepth,0));
  // The derivative of the reduced image spans several pixels of the
  // full depth buffer. Fit each tangent on the same side of a silhouette
  // as the receiver, avoiding light streaks across a face or a column.
  vec3 left = p-viewPoint(vUv-vec2(stepUV.x,0.));
  vec3 right = viewPoint(vUv+vec2(stepUV.x,0.))-p;
  vec3 down = p-viewPoint(vUv-vec2(0.,stepUV.y));
  vec3 up = viewPoint(vUv+vec2(0.,stepUV.y))-p;
  vec3 dx = abs(left.z) < abs(right.z) ? left : right;
  vec3 dy = abs(down.z) < abs(up.z) ? down : up;
  vec3 n = cross(dx,dy);
  float pitch = max(.00001,-2.*p.z*stepUV.y*lens.y);
  float discontinuity = max(abs(dx.z),abs(dy.z));
  vec3 normal = n*inversesqrt(max(1e-24,dot(n,n)));
  float confidence = 1.-smoothstep(.024+6.*pitch,.091+21.*pitch,discontinuity);
  // 保留原始距離供雙邊濾波辨識前後景，權重為零時不用追蹤二十條光路。
  float blend = (1.-smoothstep(91.,164.,depth))*(1.-smoothstep(67.,119.,height));
  if (confidence <= 0. || blend <= 0.) {
    gl_FragColor = vec4(0.,0.,0.,depth);
    return;
  }
  // Limit the projected radius in pixels, keeping the footprint round on
  // wide screens. Nearby corners need more samples than the far arcades.
  vec2 limit = .5 * min(.46*lens.y,reach/-p.z)/lens;
  float seed = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+shift);
  float phase = seed*6.283185;
  vec2 dir = vec2(cos(phase),sin(phase));
  vec3 light = vec3(0.);
  float reach2 = reach * reach;
  float invReach2 = 1. / reach2;
  for (int i=0; i<20; ++i) {
    dir = mat2(-.737369,.67549,-.67549,-.737369)*dir;
    float radius = (float(i)+.47+.48*seed)*.05;
    vec2 at = vUv + limit*dir*radius*(.38+.62*radius);
    float edge = min(min(at.x,at.y),min(1.-at.x,1.-at.y));
    if (edge <= 0.) continue;
    vec3 q = viewPoint(at);
    vec3 delta = q-p;
    float len2 = dot(delta,delta);
    if (len2 > reach2) continue;
    float invLen = inversesqrt(max(.00001,len2));
    float facing = dot(normal,delta)*invLen;
    if (facing <= .048) continue;
    // Estimate the emitter's facing in the plane containing both camera
    // rays. The underside of a lintel must not be lit by its own upper face.
    vec3 inward = viewPoint(at - dir*stepUV*1.65) - q;
    vec3 sourceN = cross(cross(inward,q),inward);
    sourceN *= -inversesqrt(max(1.e-21,dot(sourceN,sourceN)));
    float emit = max(0.,dot(sourceN,-delta)*invLen);
    float weight = (facing-.048)*(.19+.81*emit)*(1.-smoothstep(.018,1.,len2*invReach2));
    // Reject a point hidden by the nearer edge of a door, pillar or pot.
    float mid = viewPoint((vUv+at)*.5).z;
    float intercept = mid - 2.*p.z*q.z/(p.z+q.z);
    weight *= 1.-smoothstep(.044,.17,intercept/(.42+len2*invLen));
    if (weight <= 0.) continue;
    vec3 source = max(texture2D(image,at).rgb,vec3(0.));
    // Limit highlights with one scalar, keeping the hue of a hot oil lamp.
    float peak = max(source.r,max(source.g,source.b));
    light += (source/(1.+.28*peak))*weight*smoothstep(0.,.026,edge);
  }
  vec3 pavement = streetReturn(p,normal,seed);
  gl_FragColor = vec4((light/20.+pavement)*blend*confidence,depth);
}`;

// The first gather stores *incoming* radiance and distance along the ray.
// Reflect it once at the source, then integrate over the receiver. Keep both
// bounces in the current frame before validating the previous irradiance.
export const interreflection = `
${reprojection}
uniform sampler2D priorLight;
uniform mat4 eyeToWorld;
uniform sampler2D firstLight;
uniform sampler2D image;
uniform mat4 projectionInv;
uniform float shift;
varying vec2 vUv;
vec3 pointOnRay(vec2 uv, float d) {
  return normalize(vec3((uv*2.-1.)*vec2(projectionInv[0][0],projectionInv[1][1])
    + vec2(projectionInv[3][0],projectionInv[3][1]), -1.))*d;
}
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec4 first = texelFetch(firstLight,here,0);
  vec3 p = pointOnRay(vUv,first.a);
  vec3 du = dFdx(p);
  vec3 dv = dFdy(p);
  vec3 n = cross(du,dv);
  n *= inversesqrt(max(1.e-20,dot(n,n)));
  gl_FragColor = first;
  if (first.a > 72. || first.a < .1) return;
  vec2 size = vec2(textureSize(firstLight,0));
  float pitch = -2.*p.z*projectionInv[1][1]/size.y;
  float radius = min(4.8+first.a*.052,pitch*size.y*.24);
  // Reject sky, silhouette discontinuities and nearly coplanar transfers.
  float edge = (abs(du.z)+abs(dv.z))/(.057+pitch);
  float fade = (1.-smoothstep(3.,9.,edge))*(1.-smoothstep(39.,72.,first.a));
  if (fade <= .0) return;
  float seed = fract(52.982*fract(dot(gl_FragCoord.yx,vec2(.06711056,.00583715)))+shift);
  vec2 dir = vec2(cos(seed*6.283185),sin(seed*6.283185));
  vec3 sum = vec3(0.);
  for (int i=0;i<12;++i) {
    dir = mat2(-.737369,.67549,-.67549,-.737369)*dir;
    float t = (float(i)+seed)/12.;
    ivec2 cell = here + ivec2(round(dir*(1.6+t*(.21+.79*t)*radius/pitch)));
    if (any(lessThan(cell,ivec2(1))) || any(greaterThanEqual(cell,ivec2(size)-1))) continue;
    vec4 incoming = texelFetch(firstLight,cell,0);
    if (abs(incoming.a-first.a) > radius || all(equal(incoming.rgb,vec3(0.)))) continue;
    vec2 uv = (vec2(cell)+.5)/size;
    vec3 q = pointOnRay(uv,incoming.a);
    vec3 v = q-p;
    float d = max(.0001,length(v));
    float receive = dot(n,v)/d;
    if (receive < .065 || d > radius) continue;
    ivec2 stepIn = ivec2(round(-dir));
    float depth = texelFetch(firstLight,cell+stepIn,0).a;
    vec3 tangent = pointOnRay(uv+vec2(stepIn)/size,depth)-q;
    vec3 facing = cross(cross(tangent,q),tangent);
    float emit = dot(facing,v)*inversesqrt(max(1.e-20,dot(facing,facing)))/d;
    if (emit <= .0) continue;
    // A pillar nearer than the projected midpoint breaks the light path.
    ivec2 mid = (cell+here)/2;
    float blocker = texelFetch(firstLight,mid,0).a;
    float gap = length(mix(p,q,p.z/(p.z+q.z)))-blocker;
    float clear = 1.-smoothstep(.02+pitch,.05+pitch*2.+.09*d,gap);
    if (clear <= 0.) continue;
    vec3 color = max(texture2D(image,uv).rgb,vec3(0.));
    float peak = max(color.r,max(color.g,color.b));
    vec3 pigment = sqrt(color/max(.13,peak))*(.43+.41*smoothstep(.0,.38,peak));
    float weight = receive*emit*clear*(1.-smoothstep(.17,1.,d/radius));
    sum += incoming.rgb*pigment*weight;
  }
  gl_FragColor.rgb += sum*(fade/12.);
  // 用同距離的鄰域限制上一幀的間接光。留住本幀的小尺度二次反射。
  vec2 at;
  if (reuseFrame && (eyeToWorld*vec4(p,1.)).y > 1.2 && oldSurface(p,vUv,at)) {
    vec3 history = textureLod(priorLight,at,0.).rgb;
    vec3 lo = first.rgb;
    vec3 hi = first.rgb;
    for (int j=-1; j<=1; ++j) {
      for (int i=-1; i<=1; ++i) {
        ivec2 cell = clamp(here+ivec2(i,j),ivec2(0),ivec2(size)-1);
        vec4 incoming = texelFetch(firstLight,cell,0);
        if (abs(incoming.a-first.a) < .02*first.a) {
          lo = min(lo,incoming.rgb);
          hi = max(hi,incoming.rgb);
        }
      }
    }
    vec3 delta = clamp(history-gl_FragColor.rgb,lo-first.rgb,hi-first.rgb);
    float trust = 1.-smoothstep(.016,.09,length(history-gl_FragColor.rgb));
    gl_FragColor.rgb += .68*trust*delta;
  }
}
`;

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
