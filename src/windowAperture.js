import { windowDepth } from './facade.js';

// 既有油燈矩陣的中心、朝向和大小也供倒影與遠處的燈暈使用。只擴展近景著色範圍。
export const paneOffset = .029;
const varyings = `
  varying vec2 pane;
  varying float seed, fade, nearRoom;
  varying vec4 joinery, opening;
  varying vec3 eyeAtPane;
`;

export const windowVertex = varyings + `
  attribute vec4 casement;
  void main() {
    vec4 world = instanceMatrix * vec4(position,1.);
    vec3 lamp = instanceMatrix[3].xyz;
    seed = fract(dot(lamp,vec3(.8723,.385,.129)));
    nearRoom = casement.x > 0. ? 1.-smoothstep(34.,136.,length(cameraPosition-lamp)) : 0.;
    pane = uv;
    joinery = casement;
    opening = vec4(0.,0.,1.,1.);
    eyeAtPane = vec3(0.,0.,1.);
    if (nearRoom > .0) {
      vec3 side = instanceMatrix[0].xyz;
      vec3 rise = instanceMatrix[1].xyz;
      vec2 span = vec2(length(side),length(rise)) / vec2(.73,.82);
      vec2 center = vec2(.062,.016);
      vec2 local = mix(position.xy * vec2(.73,.82) + center, position.xy * (1. + .21 / span), nearRoom);
      opening = vec4(local + .5, span);
      world.xyz = lamp + (local.x-center.x) * side / .73 + (local.y-center.y) * rise / .82;
      vec3 eye = cameraPosition-world.xyz;
      eyeAtPane = vec3(dot(eye,normalize(side)),dot(eye,normalize(rise)),dot(eye,normalize(instanceMatrix[2].xyz)));
    }
    vec4 p = viewMatrix * world;
    fade = 1.-smoothstep(700.,2460.,-p.z);
    gl_Position = projectionMatrix*p;
  }
`;

export const windowFragment = varyings + `
  uniform float afterDark, asleep;
  uniform float flameTime;
  float border(vec2 coord, vec2 size) {
    vec2 edge = min(coord,1.-coord) * size;
    return min(edge.x,edge.y);
  }

  // 油燈落在木扇之後。由外框回推窗洞內緣，光線只穿過實際開口與八片木板的縫。
  vec3 behindShutters(vec3 tint) {
    vec2 span = opening.zw;
    vec2 viewSlope = eyeAtPane.xy / max(eyeAtPane.z, max(.01,length(eyeAtPane)*.32));
    vec2 front = opening.xy - ${paneOffset} * viewSlope / span;
    vec2 rear = front - ${windowDepth} * viewSlope / span;
    vec2 units = joinery.xy;
    vec2 pixel = max(fwidth(front), .001);
    float aa = clamp(.56*max(pixel.x*span.x,pixel.y*span.y),.003,.056);
    float edge = border(front,span);
    float frame = smoothstep(-aa,aa,edge);
    vec2 low = vec2(2.,7.)*units;
    vec2 high = 1.-vec2(5.,4.)*units;
    vec2 reveal = min(rear-low,high-rear)*span;
    float depth = min(reveal.x,reveal.y);
    float aperture = smoothstep(-aa,aa,depth);
    float shutter = 1.-smoothstep(joinery.z-pixel.x,joinery.z+pixel.x,rear.x);
    float blade = (high.y-rear.y)*8./(high.y-low.y);
    float gap = abs(fract(blade+.5)-.5);
    float blur = min(.32,pixel.y*8./(high.y-low.y));
    float slit = 1.-smoothstep(.032-blur,.052+blur,gap);
    float post = 1.;
    if (joinery.w>0.) {
      post = smoothstep(-pixel.x,pixel.x,abs(rear.x-.47-joinery.w*.5)-joinery.w*.5);
    }
    float transmission = mix(1.,.017+.36*slit,shutter) * mix(.022,1.,post);
    float falloff = smoothstep(.0,.16,depth) * smoothstep(.0,.13,edge);
    vec2 source = vec2(.31+.45*seed,.21+.23*fract(seed*13.));
    vec2 delta = (rear-source)*span - .39*viewSlope;
    float energy = exp(-2.6*dot(delta,delta));
    float interior = (.055+.64*energy) * (.36+.64*falloff);
    float bounce = .025+.11*energy;
    float sill = 1.-smoothstep(.0,.085,abs(edge));
    float surround = (1.-aperture)*(.32+.68*smoothstep(-.32,.03,depth));
    vec3 wood = vec3(1.1,.39,.079)*bounce*(.29*sill+surround)*frame;
    float glancing = smoothstep(.054,.28,eyeAtPane.z / max(.01,length(eyeAtPane)));
    return (wood + tint * frame * aperture * transmission * interior) * glancing;
  }

  void main(){
    vec2 p = pane - vec2(.37+.31*seed,.32);
    float light = .23+.73*exp(-6.*dot(p,p));
    float shutter = step(.38,seed)*step(pane.x,.19+.33*seed);
    float slits = smoothstep(.26,.43,fract(pane.y*9.));
    float flux = .92+.06*sin(flameTime*6.+seed*31.)+.045*cos(flameTime*13.+seed*54.);
    vec3 tint = mix(vec3(1.56,.47,.09),vec3(1.14,.67,.25),seed);
    float dark = 1.-shutter*(.92-.18*slits);
    float flicker = smoothstep(seed*.55,seed*.55+.45,afterDark);
    vec3 glow = tint*light*dark;
    if (nearRoom>0.) glow = mix(glow,behindShutters(tint),nearRoom);
    gl_FragColor = vec4(glow*flux, fade*flicker*(1.-smoothstep(seed*.92,seed*.92+.18,asleep)));
  }`;
