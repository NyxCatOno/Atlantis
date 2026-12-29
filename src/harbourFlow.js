import { breakwater } from './breakwater.js';
import { brim, swellPhase, waveSurface } from './surf.js';

// Store horizontal slices of a staggered grid in one half-float atlas.
// RGB = velocities on the three positive faces, A = cell-centred liquid
// fraction. A negative fraction denotes an impermeable solid.
export const grid = `
  uniform ivec3 dim;
  uniform int columns;
  uniform float spacing;
  uniform vec3 lower;
  uniform sampler2D fluid, bed;
  const ivec3 X = ivec3(1,0,0), Y = ivec3(0,1,0), Z = ivec3(0,0,1);
  ivec2 address(ivec3 i) {
    i = clamp(i,ivec3(0),dim-1);
    return i.xz + dim.xz*ivec2(i.y%columns,i.y/columns);
  }
  vec4 atCell(ivec3 i) { return texelFetch(fluid,address(i),0); }
`;

export const atlas = `
  ${grid}
  ivec3 cell() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    return ivec3(p.x%dim.x,p.x/dim.x+(p.y/dim.z)*columns,p.y%dim.z);
  }
`;

// A moving vertical datum follows the displaced ocean. Evaluate the wave
// and the solid boundary once per water column, not once per voxel.
export const boundary = `
  uniform vec3 lower, observer;
  uniform float spacing, time;
  ${swellPhase}
  ${brim}
  ${waveSurface.replaceAll('cameraPosition', 'observer')}
  void main() {
    vec2 p = lower.xz + spacing*gl_FragCoord.xy;
    vec3 swell;
    vec2 slope;
    waveAt(p,time,swell,slope);
    waveAt(p-swell.xz,time,swell,slope);
    vec2 q = vec2(abs(p.x)-${breakwater.centerX}.,p.y-${breakwater.headZ}.);
    float face = length(vec2(q.x,max(.0,q.y)))-${breakwater.width / 2}-rockLip(p,false);
    float drum = length(q)-${breakwater.radius}.-rockLip(p,true);
    vec2 n = drum<face ? normalize(q) : vec2(sign(q.x),0.);
    n.x *= sign(p.x);
    float gap = min(face,drum);
    vec2 point = p - n*gap;
    float station = drum<face ? atan(n.x,n.y)*${breakwater.radius}. : -q.y*sign(p.x);
    float phase = incoming(point,time)-.13+.15*sin(station*1.54);
    float train = smoothstep(.24,.99,cos(phase));
    float rough = sin(3.14*station+1.35*sin(station*1.19)+time*.74);
    float focus = .49+.27*rough+.17*sin(station*12.1+rough-time*3.2)
      +.21*sin(5.4*station-2.7*time);
    focus = smoothstep(-.23,1.1,focus);
    float pulse = train*focus*(.52+.57*packet(point,time-.31));
    gl_FragColor = vec4(swell.y,gap,pulse,atan(n.y,n.x));
  }
`;

export const advect = `
  ${atlas}
  uniform ivec3 shift;
  uniform bool seed, scrollOnly;
  uniform float stepTime, time;

  // Keep bilinear filtering inside each slice, then interpolate in Y.
  vec4 backtrace(vec3 p) {
    p = clamp(p,vec3(0.),vec3(dim)-1.001);
    ivec3 i = ivec3(floor(p));
    vec2 offset = fract(p.xz)+.5;
    vec2 inv = 1./vec2(textureSize(fluid,0));
    vec2 a = (vec2(address(i))+offset)*inv;
    vec2 b = (vec2(address(i+Y))+offset)*inv;
    return mix(textureLod(fluid,a,0.),textureLod(fluid,b,0.),fract(p.y));
  }
  void main() {
    ivec3 i = cell();
    vec4 wall = texelFetch(bed,i.xz,0);
    float gap = wall.y;
    if (gap<.0) { gl_FragColor=vec4(0.,0.,0.,-1.); return; }
    float h = lower.y + (float(i.y)+.5)*spacing;
    vec2 n = vec2(cos(wall.w),sin(wall.w));
    vec2 tangent = vec2(-n.y,n.x);
    vec2 world = lower.xz + (vec2(i.xz)+.5)*spacing;
    float along = abs(n.y)>.001 ? atan(n.x,n.y)*${breakwater.radius}.
      : (world.y-${breakwater.headZ}.)*sign(world.x);
    float eddy = sin(along*6.7+11.*gap-3.9*time+4.2*h);
    float impact = wall.z;
    float jet = impact*exp(-10.*gap*gap);
    float pool = clamp(.5-h/spacing,.0,1.);
    ivec3 j = i+shift;
    vec4 state;
    if (seed || any(lessThan(j,ivec3(0))) || any(greaterThanEqual(j,dim))) {
      state = vec4(0.,1.88*jet,0.,clamp(.5+(.31*jet-h)/spacing,0.,1.));
      if (scrollOnly) { gl_FragColor=state; return; }
    } else if (scrollOnly) {
      gl_FragColor=atCell(j);
      return;
    } else {
      vec3 flow = atCell(j).xyz;
      vec3 v = .5*(flow+vec3(atCell(j-X).x,atCell(j-Y).y,atCell(j-Z).z));
      state = backtrace(vec3(j)-v*(stepTime/spacing));
      // One-sided advection at the stone. Do not pull voids out of the wall.
      if (state.w<.0) state=atCell(j);
    }

    float fill = clamp(state.w,.0,1.);
    fill += .33*fill*(1.-fill)*(fill-.42);
    fill = max(fill,pool);
    fill = mix(fill,pool,smoothstep(1.6,2.35,gap));
    vec3 v = state.xyz;
    v *= exp(-stepTime*(.75+2.*smoothstep(.12,.68,-h)));
    // The open sea is already in hydrostatic balance below its datum.
    v.y -= 9.81*stepTime*smoothstep(-.20,.03,h);
    // Horizontal inflow below the crest, upward momentum against the
    // piles and an overturning lip. The return flow is pressure driven.
    float entry = (1.-smoothstep(-.05,.23,h))*(1.-smoothstep(.32,1.8,gap));
    float curl = smoothstep(.06,.35,h);
    v.xz += stepTime*n*(16.*jet*curl - 7.4*impact*entry);
    v.xz += stepTime*tangent*jet*(6.2*eddy-2.);
    v.y += stepTime*jet*(35.+12.*eddy)*(1.-smoothstep(.02,.36,h));
    if (i.y==0) v.y=0.;
    gl_FragColor = vec4(clamp(v,vec3(-3.6),vec3(3.6)),fill);
  }
`;

// Solve in grid units, incorporating dt/(rho*dx) into pressure. Walls
// use zero normal flux, exposed faces atmospheric pressure. The stencil
// uses precisely the same face velocities as the final projection.
export const divergence = `
  ${atlas}
  void main() {
    ivec3 i = cell();
    vec4 v = atCell(i);
    if (v.w<.28) { gl_FragColor=vec4(0.,0.,v.w,0.); return; }
    vec4 a=atCell(i-X), b=atCell(i-Y), c=atCell(i-Z);
    vec3 neg=vec3(a.x,b.y,c.z);
    vec3 open=step(vec3(0.),vec3(atCell(i+X).w,atCell(i+Y).w,atCell(i+Z).w));
    vec3 count=open+step(vec3(0.),vec3(a.w,b.w,c.w));
    float div=dot(open*v.xyz-neg,vec3(1.));
    gl_FragColor=vec4(0.,div,v.w,1./max(1.,dot(count,vec3(1.))));
  }
`;

const stencil = `
  ${atlas}
  uniform sampler2D pressure;
  vec4 readP(ivec3 i) { return texelFetch(pressure,address(i),0); }
`;
export const relax = `
  ${stencil}
  void main() {
    ivec3 i=cell();
    vec4 p=readP(i);
    if (p.w>.0) {
      float sum=readP(i+X).x+readP(i-X).x+readP(i+Y).x+readP(i-Y).x
        +readP(i+Z).x+readP(i-Z).x;
      p.x=(sum-p.y)*p.w;
    }
    gl_FragColor=p;
  }
`;
export const project = `
  ${stencil}
  uniform bool scrollOnly;
  void main() {
    ivec3 i=cell();
    vec4 v=atCell(i);
    if (scrollOnly || v.w<.0) { gl_FragColor=v; return; }
    vec4 a=readP(i+X), b=readP(i+Y), c=readP(i+Z);
    vec3 gradient=vec3(a.x,b.x,c.x)-readP(i).x;
    vec3 open=step(vec3(0.),vec3(a.z,b.z,c.z));
    v.xyz=(v.xyz-gradient)*open;
    gl_FragColor=v;
  }
`;
