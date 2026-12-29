import * as THREE from 'three';
import { breakwater } from './breakwater.js';
import { atlas, grid } from './harbourFlow.js';
import { skyCoordinates } from './skyField.js';

// Surface nets. The four cells around a crossing all fetch the same
// vertices. An overturned crest can have several surfaces in one column.
export const extract = `
  ${atlas}
  layout(location=1) out vec4 direction;
  float level(ivec3 i) { return max(atCell(i).w,.0)-.41; }
  void crossing(inout vec4 sum, ivec3 base, ivec3 axis, float a, float b) {
    if ((a>.0)!=(b>.0)) sum += vec4(vec3(base)+vec3(axis)*(a/(a-b)),1.);
  }
  void main() {
    ivec3 i=cell();
    float a=level(i), b=level(i+X), c=level(i+Y), d=level(i+X+Y);
    float e=level(i+Z), f=level(i+X+Z), g=level(i+Y+Z), h=level(i+X+Y+Z);
    bool inside=a>.0;
    int mask = ((b>.0)!=inside ? 1 : 0) + ((c>.0)!=inside ? 2 : 0)
      + ((e>.0)!=inside ? 4 : 0) + (inside ? 8 : 0);
    vec4 sum=vec4(0.);
    crossing(sum,ivec3(0),X,a,b);
    crossing(sum,Y,X,c,d);
    crossing(sum,Z,X,e,f);
    crossing(sum,Y+Z,X,g,h);
    crossing(sum,ivec3(0),Y,a,c);
    crossing(sum,X,Y,b,d);
    crossing(sum,Z,Y,e,g);
    crossing(sum,X+Z,Y,f,h);
    crossing(sum,ivec3(0),Z,a,e);
    crossing(sum,X,Z,b,f);
    crossing(sum,Y,Z,c,g);
    crossing(sum,X+Y,Z,d,h);
    vec3 gradient=vec3(a+c+e+g-b-d-f-h,a+b+e+f-c-d-g-h,a+b+c+d-e-f-g-h);
    direction=vec4(gradient/max(length(gradient),.001),length(atCell(i).xyz));
    gl_FragColor=vec4(sum.xyz/max(1.,sum.w),float(mask));
  }
`;

const vertexShader = `
  ${grid}
  attribute vec3 block;
  uniform sampler2D net, normals, normalSampler;
  uniform float time;
  varying vec4 detail;
  varying vec3 point, facing, velocity;
  void main() {
    gl_Position=vec4(2.,2.,2.,1.);
    ivec3 i=ivec3(block)+Y*(gl_InstanceID%6);
    int axis=int(position.x);
    int mask=int(texelFetch(net,address(i),0).w);
    if ((mask & (1<<axis))==0 || any(lessThan(i,ivec3(1)))) return;
    ivec3 delta=ivec3(0,int(position.y),int(position.z));
    if (axis==1) delta=delta.zxy;
    if (axis==2) delta=delta.yzx;
    ivec3 corner=i-delta;
    ivec2 uv=address(corner);
    vec3 p=vec3(corner)+.5+texelFetch(net,uv,0).xyz;
    vec4 motion=texelFetch(normals,uv,0);
    vec4 column=textureLod(bed,p.xz/vec2(dim.xz),0.);
    vec3 local=lower+p*spacing;
    // Displace shared vertices, never triangle corners independently.
    vec2 pos=local.xz-vec2(sign(local.x)*${breakwater.centerX}.,${breakwater.headZ}.);
    vec2 curl=textureLod(normalSampler,pos*.52+vec2(local.y*.56,time*.18),2.).rg-.5;
    vec3 relief=vec3(curl.y,curl.x+.48*curl.y,curl.x);
    point=local+vec3(0.,column.x,0.)+relief*spacing*smoothstep(.01,.31,local.y);
    vec2 edge=min(p.xz,vec2(dim.xz)-p.xz)*spacing;
    detail=vec4(local.y,motion.w,min(edge.x,edge.y),column.y);
    facing=motion.xyz;
    velocity=atCell(corner).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
  }
`;

const fragmentShader = `
  uniform float time, keyPower, nightLight, strength;
  uniform vec3 sunColor, sunDirection;
  uniform sampler2D normalSampler, distantSky, dropField;
  uniform vec4 field;
  uniform bool fieldActive;
  varying vec4 detail;
  varying vec3 point, facing, velocity;
  ${skyCoordinates}
  // Alternating backtraces carry small bubbles with the local flow.
  // The inactive trace resets before stretching into long streaks.
  vec4 flecks(vec3 p, vec2 outward, float phase) {
    vec3 q=p-.13*(phase-.5)*velocity;
    vec2 u=vec2(q.z-.58*q.x,dot(q.xz,outward)+.63*q.y);
    vec2 v=vec2(.74*u.x-.49*q.y,q.y+.36*dot(q.xz,outward)+.19*u.x);
    vec2 eddy=texture2D(normalSampler,u*.46).rg-.5;
    vec2 twist=texture2D(normalSampler,v*.71+.23*eddy).rg-.5;
    vec4 bubble=texture2D(normalSampler,u*1.47+.093*twist);
    vec2 foam=texture2D(normalSampler,v*vec2(3.1,2.72)+.117*eddy+.08*bubble.rg).ra;
    return vec4(.44*vec3(eddy.x,bubble.x-.5,eddy.y)+.27*vec3(foam.x-.5,bubble.y-.5,foam.y-.4),
      .39*bubble.a+.43*foam.y+.32*eddy.x+.28*twist.y);
  }
  void main() {
    float h=detail.x;
    float near=smoothstep(.19,.86,detail.z)*smoothstep(-.04,.11,h)*strength;
    if (near<.001) discard;
    vec3 eye=normalize(cameraPosition-point);
    vec3 n=normalize(facing+vec3(0.,.001,0.));
    // Suppress the back of the water and the faces against the stone.
    float front=smoothstep(-.21,.53,dot(n,eye));
    vec3 p=point-vec3(sign(point.x)*${breakwater.centerX}.,0.,${breakwater.headZ}.);
    vec2 outward=normalize(vec2(p.x,max(.0,p.z)));
    float lift=smoothstep(.03,.48,h);
    float phase=fract(time*2.31);
    vec4 spray=mix(flecks(p,outward,phase),flecks(p,outward,fract(phase+.5)),abs(phase*2.-1.));
    float hits=0.;
    if (fieldActive) {
      vec2 uv=(point.xz-field.xy)*field.z+.5;
      vec2 edge=abs(uv-.5);
      float weight=1.-smoothstep(.398,.465,max(edge.x,edge.y));
      hits=texture2D(dropField,uv).a*weight*(1.-smoothstep(.02,.22,h));
    }
    float tumble=smoothstep(.3,2.4,detail.y);
    float pores=spray.a;
    float froth=smoothstep(.13,.82,pores+.14*tumble+.18*clamp(hits,0.,1.));
    n=normalize(n+spray.xyz);
    vec3 reflected=reflect(-eye,n);
    vec3 sky=textureLod(distantSky,skyUV(reflected),.93+froth).rgb;
    float fresnel=.03+.97*pow(1.-abs(dot(n,eye)),5.);
    float guard=smoothstep(-.37,.27,dot(outward,sunDirection.xz));
    float light=.19+.46*guard+.13*n.y+.27*max(.0,dot(sunDirection,n));
    vec3 radiance=vec3(.116,.174,.21)+sunColor*keyPower*light;
    radiance*=mix(vec3(1.),vec3(.043,.069,.11),nightLight);
    vec3 tint=mix(vec3(.071,.26,.285),vec3(.98,1.,1.),froth);
    vec3 water=mix(radiance*tint,sky,(.18+.66*fresnel)*(1.-.76*froth));
    float glint=pow(max(dot(reflected,sunDirection),.0),115.);
    water+=sunColor*keyPower*glint*1.26;
    float occlusion=.74+.26*smoothstep(.0,.22,detail.w);
    float film=smoothstep(-.26,.44,pores-.21*lift+spray.x*.17);
    float alpha=near*front*film*(.21+.62*froth+.09*fresnel);
    gl_FragColor=vec4(water*occlusion,alpha);
  }
`;

// Each instance owns the three quads perpendicular to its positive axes.
export function surface(uniforms) {
  const geometry = new THREE.InstancedBufferGeometry();
  const vertices = [];
  const indices = [];
  for (let axis = 0; axis < 3; axis += 1) {
    const i = axis * 4;
    vertices.push(axis, 0, 0, axis, 0, 1, axis, 1, 0, axis, 1, 1);
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.setAttribute('block', new THREE.InstancedBufferAttribute(
    new Uint8Array(64 * 64 * 5 * 3), 3, false, 6,
  ).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    side: THREE.DoubleSide, transparent: true, forceSinglePass: true, depthWrite: false,
  }));
  mesh.name = 'Breaking water';
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = .5;
  return mesh;
}

// Submit only cells whose surface can become visible. Groups of six
// consecutive heights share one attribute. The entire pressure grid stays
// intact, including the submerged cells supplying the breaking crest.
export function surfaceBlocks(geometry, region) {
  const { x, z, widthCells: size, spacing } = region;
  const { centerX, headZ, width, radius } = breakwater;
  const { block } = geometry.attributes;
  let count = 0;
  for (let k = 1; k < size - 1; k += 1) {
    const dz = (k + z + .5) * spacing - headZ;
    for (let i = 1; i < size - 1; i += 1) {
      const dx = Math.abs((i + x + .5) * spacing) - centerX;
      const wall = Math.hypot(dx, Math.max(0, dz)) - width / 2;
      const drum = Math.hypot(dx, dz) - radius;
      const gap = Math.min(wall, drum);
      // Include the posts and one neighbour on each side of every edge.
      if (gap < .14 - 2 * spacing || gap > 2.64 + 2 * spacing) continue;
      for (let y = size / 8 - 1; y < size / 2 - 1; y += 6) {
        block.setXYZ(count, i, y, k);
        count += 1;
      }
    }
  }
  block.clearUpdateRanges();
  block.addUpdateRange(0, count * 3);
  block.needsUpdate = true;
  geometry.instanceCount = count * 6;
}
