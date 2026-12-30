import { MathUtils } from 'three';

const { smoothstep } = MathUtils;

// Convert a difference in packed orthographic depths to the radius of
// the solar disc projected onto the receiver, in shadow texels. Match
// celestial.js. Coarse aerial maps need the full antialiasing kernel.
export function solarFilter(resolution, texel, range, mobile) {
  const contact = mobile ? 0 : smoothstep(resolution, 1536, 2048)
    * (1 - smoothstep(texel, .09, .21));
  return {
    contact,
    radius: .00465 * range / texel,
    maxSlope: 5 * texel / range,
    normalBias: .006 + texel * .48 - contact * (.003 + texel * .21),
    bias: -(.006 + texel * .18 - contact * (.004 + texel * .096)) / range,
  };
}

// Three's PCFSoft map stores packed depths with nearest filtering.
// Reuse its sixteen samples, anchored to the light's texel centres.
// The weights interpolate continuously even when a column leaves the
// footprint. No screen-space noise or extra shadow pass is required.
const helpers = `
  #if defined(SHADOWMAP_TYPE_PCF_SOFT) && !defined(USE_REVERSED_DEPTH_BUFFER)
    uniform vec3 solarFilter;
    vec4 solarRow(sampler2D depths, vec2 base, float dx) {
      return vec4(
        unpackRGBAToDepth(texture2D(depths,base-vec2(dx,0.))),
        unpackRGBAToDepth(texture2D(depths,base)),
        unpackRGBAToDepth(texture2D(depths,base+vec2(dx,0.))),
        unpackRGBAToDepth(texture2D(depths,base+vec2(2.*dx,0.))));
    }
    float sunCoverage(sampler2D depths, vec2 mapSize, vec3 p, vec2 slope) {
      vec2 texel = 1./mapSize;
      vec2 f = fract(p.xy*mapSize-.5);
      vec2 base = p.xy-f*texel;
      vec2 dy = vec2(.0,texel.y);
      // Evaluate the receiver plane at the centre of each texel. This
      // keeps oblique walls from acting as their own distant blockers.
      vec4 z = p.z-dot(f,slope) + vec4(-1.,0.,1.,2.)*slope.x;
      vec4 a = z-slope.y-solarRow(depths,base-dy,texel.x);
      vec4 b = z-solarRow(depths,base,texel.x);
      vec4 c = z+slope.y-solarRow(depths,base+dy,texel.x);
      vec4 d = z+2.*slope.y-solarRow(depths,base+2.*dy,texel.x);
      vec4 litA = step(a,vec4(0.)), litB = step(b,vec4(0.));
      vec4 litC = step(c,vec4(0.)), litD = step(d,vec4(0.));
      vec4 across = vec4(1.-f.x,1.,1.,f.x);
      float light = dot(across,(1.-f.y)*litA+litB+litC+f.y*litD);
      if (solarFilter.x<=0. || light<=0. || light>=9.) return clamp(light/9.,0.,1.);
      vec4 gap = (1.-f.y)*max(a,.0)+max(b,.0)+max(c,.0)+f.y*max(d,.0);
      float disc = dot(across,gap)*solarFilter.y/max(.01,9.-light);
      float core = mix(mix(litB.y,litB.z,f.x),mix(litC.y,litC.z,f.x),f.y);
      float sharp = solarFilter.x*.86*(1.-smoothstep(.12,1.84,disc));
      return mix(light/9.,core,sharp);
    }
  #endif
`;

// Solve for depth change per shadow texel before the map boundary
// branch. Limit ill-conditioned gradients on grazing silhouettes.
const gradient = `
  #if defined(SHADOWMAP_TYPE_PCF_SOFT) && !defined(USE_REVERSED_DEPTH_BUFFER)
    vec2 slope = vec2(0.);
    if (solarFilter.x>0.) {
      vec3 dxSun = dFdx(shadowCoord.xyz), dySun = dFdy(shadowCoord.xyz);
      dxSun.xy *= shadowMapSize;
      dySun.xy *= shadowMapSize;
      vec3 plane = cross(dxSun,dySun);
      vec2 tilt = -plane.xy*sign(plane.z)/max(abs(plane.z),1.e-10);
      slope = clamp(tilt,-solarFilter.z,solarFilter.z)*solarFilter.x;
    }
  #endif
`;

export function solarPenumbra(source) {
  return source
    .replace('float getShadow(', helpers + '\nfloat getShadow(')
    .replace('if ( frustumTest ) {', gradient + '\nif ( frustumTest ) {')
    .replace('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', `
      #elif defined(SHADOWMAP_TYPE_PCF_SOFT) && !defined(USE_REVERSED_DEPTH_BUFFER)
        shadow = sunCoverage(shadowMap,shadowMapSize,shadowCoord.xyz,slope);
      #elif defined( SHADOWMAP_TYPE_PCF_SOFT )`);
}
