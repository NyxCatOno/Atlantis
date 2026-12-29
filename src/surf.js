import * as THREE from 'three';
import { seeded } from './builder.js';
import { breakwater } from './breakwater.js';
import { skyCoordinates } from './skyField.js';

// A shoreward train with oblique interference. Position and period are shared
// by the water vertices, broken crest and droplets released at the harbour.
export const swellPhase = `
float incoming(vec2 point, float seconds) {
  vec2 q = point - vec2(0.,${breakwater.headZ.toFixed(1)});
  return .116*q.x + .359*q.y + .69*sin(.081*q.x-.041*q.y+seconds*.34)
    + 1.927*seconds;
}
float packet(vec2 point, float seconds) {
  return .53 + .27*sin(.19*point.x-.082*point.y+1.482*seconds)
    + .20*sin(.097*point.x+.079*point.y-.71*seconds);
}
`;

// The root of a breaking sheet rises with the same displaced surface as the
// sea. The sheet compiler discards the unused horizontal offset and slope.
export const waveSurface = `
// Deep water dispersion, with horizontal compression on the leading face.
void roll(vec2 p, vec2 dir, float k, float height, float phase, inout vec3 offset, inout vec2 gradient){
  float w = dot(p,dir)*k - time*sqrt(9.81*k) + phase;
  float crest = sin(w);
  float rise = cos(w);
  offset.xz += .67*dir*height*rise;
  offset.y += height*crest;
  gradient -= dir*(k*height*rise)*(1.+crest*.24);
}
void waveSurface(vec2 p, out vec3 offset, out vec2 gradient) {
  offset = vec3(0.);
  gradient = vec2(0.);
  float reach = length(p-cameraPosition.xz);
  float nearWave = 1. - smoothstep(12.,37.,reach);
  float broad = 1. - smoothstep(29.,92.,reach);
  roll(p,vec2(.89,-.456),.58,.115*broad,.1,offset,gradient);
  roll(p,vec2(.69,.724),.917,.063*broad,.75,offset,gradient);
  roll(p,vec2(-.452,.892),1.609,.031*broad,1.82,offset,gradient);
  roll(p,vec2(.962,-.273),2.894,.022*nearWave,2.42,offset,gradient);
  roll(p,vec2(.308,-.951),4.5,.012*nearWave,.59,offset,gradient);
  roll(p,vec2(-.866,-.5),7.91,.006*nearWave,1.41,offset,gradient);
  if (p.y > 6060. && broad > .0) {
    float lee = smoothstep(6060.,6300.,p.y)
      * max(smoothstep(6420.,6505.,p.y),smoothstep(140.,166.,abs(p.x)));
    float phase = incoming(p,time);
    float amp = broad*lee*(.087+.192*packet(p,time));
    float ridge = cos(phase);
    offset.y += amp*(ridge+.16*(2.*ridge*ridge-1.));
    gradient += vec2(.116,.359)*amp*sin(phase)*(1.+.64*ridge);
    // The first rebound runs out from the actual round head or vertical
    // face. It lifts the froth then leaves a short trough behind each jet.
    vec2 head = vec2(abs(p.x)-${breakwater.centerX.toFixed(1)},p.y-${breakwater.headZ.toFixed(1)});
    if (abs(head.x)<19. && head.y<18. && p.y>${breakwater.fromZ + 4}.) {
      vec2 toWall = head-vec2(0.,clamp(head.y,${breakwater.fromZ - breakwater.headZ}.,0.));
      float span = length(head)-${breakwater.radius.toFixed(1)};
      float side = length(toWall)-${breakwater.width / 2};
      vec2 outward = span<side ? head : toWall;
      outward *= vec2(sign(p.x),1.)/max(.001,length(outward));
      float gap = max(.0,min(span,side));
      float hit = phase-1.58*gap-.36;
      float pressure = .115*broad*exp(-.83*gap)*smoothstep(-.68,.59,head.x*.28+max(.0,head.y)*.095)
        *smoothstep(${breakwater.fromZ + 4}.,${breakwater.fromZ + 9}.,p.y);
      float splash = pressure*(.62+.63*cos(hit)+.18*cos(2.*hit));
      offset.y += splash;
      gradient += outward*(.83*splash-1.58*pressure*(.63*sin(hit)+.36*sin(2.*hit)));
    }
  }
  // 防止波峰越過鏡頭和近裁切面。只在鏡頭真的接近水線時逐漸壓低眼前的起伏。
  float windowRadius = smoothstep(.47,2.5,reach);
  float crestScale = mix(windowRadius,1.,smoothstep(.225,.61,cameraPosition.y));
  offset *= crestScale;
  gradient *= crestScale;
}
`;

// Sample both kinds of spray at the same stones. Use stratified coverage
// along the outer walls, leaving the sheltered side of the jetty calm.
function impacts() {
  const { centerX, headZ, radius, width } = breakwater;
  const random = seeded(938425);
  const contacts = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 154; i += 1) {
      const arc = i < 68;
      const angle = arc ? (i + random()) / 68 * 2.49 - .83 : Math.PI / 2;
      const nx = Math.sin(angle) * side;
      const nz = Math.cos(angle);
      const x = centerX * side + nx * (arc ? radius : width / 2);
      const z = headZ + (arc ? radius * nz : -10 - 82 * (i - 68 + random()) / 86);
      const span = (.45 + random() * .49) * (arc ? .75 : 1.26);
      contacts.push({ x, z, nx, nz, span, seed: random() });
    }
  }
  return contacts;
}

// The positions are release coordinates in world space. Individual drops
// retain the same launch parameters throughout their entire flight.
export function sprayGeometry(contacts = impacts()) {
  const random = seeded(932709 + Math.sign(contacts[0]?.x || 0));
  const xyz = [];
  const launch = [];
  for (const { x, z, nx, nz, span, seed } of contacts) {
    const count = Math.round(53 + 84 * span);
    for (let i = 0; i < count; i += 1) {
      const spread = span * (.83 * random() + .66 * random() - .745);
      xyz.push(x + nx * .045 + nz * spread, 0, z + nz * .045 - nx * spread);
      launch.push(nx, nz, seed, random());
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('launch', new THREE.Float32BufferAttribute(launch, 4));
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 5;
  return geometry;
}

function instances(base, xyz, launch, sphere) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', base.attributes.position);
  geometry.setAttribute('origin', new THREE.InstancedBufferAttribute(xyz, 3));
  geometry.setAttribute('launch', new THREE.InstancedBufferAttribute(launch, 4));
  geometry.setIndex(base.index);
  geometry.instanceCount = launch.length / 4;
  geometry.boundingSphere = sphere;
  return geometry;
}

const impact = `
  uniform float time;
  uniform vec3 sunDirection;
  attribute vec3 origin;
  attribute vec4 launch;
  varying float exposed;
  ${swellPhase}
  // A crest arrives at different times along the same face. Variations in
  // stone relief advance the release at lips and delay it inside recesses.
  float impactPhase(vec2 p) {
    return incoming(p,time) + .27*(launch.z-.5);
  }
  float strength(vec2 p, float age) {
    return smoothstep(.14,.92,packet(p,time-age)+.31*(launch.z-.5));
  }
  float illumination() {
    return smoothstep(-.36,.17,dot(launch.xy,sunDirection.xz));
  }
  float aboveSurface() {
    // The mirrored camera lies the same distance below the mean level.
    return smoothstep(.31,.60,abs(cameraPosition.y));
  }
`;

const colour = `
  uniform float nightLight, keyPower;
  uniform vec3 sunColor;
  varying float exposed;
  vec3 lightSpray(float scattering) {
    vec3 ambient = vec3(.101,.152,.181);
    vec3 sun = sunColor*(.085+scattering*exposed)*keyPower;
    return (ambient+sun)*mix(vec3(1.),vec3(.043,.069,.11),nightLight);
  }
`;

// Velocity projected through the lens sets the orientation and shutter
// length. A drop heading directly at the camera stays approximately round.
const dropVertex = `
  ${impact}
  uniform float imageHeight;
  varying vec2 uvDrop;
  varying vec2 tumble;
  varying vec4 optics;
  void main() {
    vec2 p = origin.xz;
    vec3 delta = cameraPosition-origin;
    float range2 = dot(delta,delta);
    gl_Position = vec4(2.,2.,2.,1.);
    if (range2>11025.) return;
    vec3 scatter = fract(launch.w*vec3(71.23,189.47,541.7));
    float age = mod(impactPhase(p)+.09-.78*scatter.x,6.2831853)/1.927;
    if (age>1.41) return;
    float force = strength(p,age);
    float kick = launch.w;
    float vertical = (1.77+4.4*force)*(.47+.61*kick);
    float rise = .13+age*(vertical-4.905*age);
    if (rise<-.31) return;
    float grain = fract(launch.w*1161.78);
    float size = .0028 + (.008+.017*(1.-kick))*grain*grain;
    vec2 tangent = vec2(launch.y,-launch.x);
    vec2 ejection = launch.xy*(.18+1.67*scatter.y+.28*launch.z)
      + tangent*(.5-scatter.z)*1.98;
    // Fine spray is carried downwind as the heavier slugs fall back.
    float drag = .41+.87*grain;
    vec2 wind = vec2(.46,-.19);
    float decay = exp(-age*drag);
    p += launch.xy*.117 + wind*age+(ejection-wind)*((1.-decay)/drag);
    vec2 current = wind+(ejection-wind)*decay;
    vec3 velocity = mat3(viewMatrix)*vec3(current.x,vertical-9.81*age,current.y);
    vec4 mv = modelViewMatrix*vec4(p.x,rise,p.y,1.);
    if (mv.z>-.10) return;
    float ppm = imageHeight*projectionMatrix[1][1]*.5/(-mv.z);
    vec2 screenVelocity = velocity.xy - velocity.z*mv.xy/mv.z;
    float speed = length(screenVelocity);
    vec2 along = speed>.001 ? screenVelocity/speed : vec2(0.,1.);
    vec2 right = vec2(along.y,-along.x);
    float radius = max(.66/ppm,size*.5);
    float span = radius+min(speed*.0062,4.2*radius);
    mv.xy += position.x*radius*right + position.y*span*along;
    gl_Position = projectionMatrix*mv;
    uvDrop = position.xy;
    tumble = vec2(sin(grain*27.+age*4.7),cos(39.*kick+age*7.1));
    exposed = illumination();
    float fade = aboveSurface()*smoothstep(.0,.057,age)*(1.-smoothstep(48.,105.,sqrt(range2)))
      *smoothstep(-.19,.16,rise)*smoothstep(.16,.56,-mv.z);
    float coverage = min(1.,size*size/(4.*radius*span));
    float opacity = fade*(.23+.54*force)*min(1.,coverage*2.26);
    vec3 light = mat3(viewMatrix)*sunDirection;
    optics = vec4(opacity,clamp(radius*ppm*.39,.0,1.),dot(light.xy,right),dot(light.xy,along));
  }
`;

const dropFragment = `
  ${colour}
  varying vec2 uvDrop;
  varying vec2 tumble;
  varying vec4 optics;
  void main() {
    vec2 q = uvDrop;
    q.x = q.x*(1.08-.29*q.y*tumble.y)+.21*tumble.x*(q.y*q.y-.43);
    float r2 = dot(q,q);
    float alpha = optics.x*(1.-smoothstep(.17+.26*optics.y,.96,r2));
    float rim = smoothstep(.18,.78,r2);
    vec2 focus = q-.42*optics.zw-.14*tumble;
    float glint = exp(-18.*dot(focus,focus));
    // Resolved droplets transmit a darker, water-coloured core and a
    // narrow upside-down caustic. Subpixel spray integrates to diffuse light.
    float lens = max(.0,dot(-optics.zw,q));
    vec3 core = mix(vec3(.36,.49,.51),vec3(.91,.97,1.),rim+.15*lens);
    vec3 rgb = lightSpray(.79)*mix(vec3(1.),core,optics.y);
    float spec = keyPower*(1.-nightLight)*(.08+exposed);
    rgb += sunColor*spec*(2.87*glint+.49*lens)*optics.y;
    alpha *= mix(1.,.51+.41*rim+.54*glint,optics.y);
    gl_FragColor = vec4(rgb,alpha);
  }
`;

// The sheet bends out of the wall. Its upper edge fragments first. Width,
// curvature and duration depend on the local impact, not the view.
const sheetVertex = `
  ${impact}
  ${waveSurface}
  varying vec3 fromEye;
  varying vec4 streak;
  varying vec2 flux;
  void main() {
    vec2 base = origin.xz;
    float range = distance(origin,cameraPosition);
    gl_Position = vec4(2.,2.,2.,1.);
    if (range>71.) return;
    float phase = impactPhase(base);
    float age = mod(phase+.24,6.2831853)/1.927;
    if (age>1.41) return;
    float energy = strength(base,age);
    float u = position.x;
    float v = position.y;
    float seed = launch.z;
    float dt = age - .064*u - .057*sin(u*5.41+seed*27.1);
    float drive = smoothstep(.0,.31,dt)*(1.-smoothstep(.39,.66+.56*energy,dt));
    float span = launch.w;
    float scallop = .85+.09*sin(7.3*u+seed*27.16+3.*dt)+.083*sin(17.*u-3.7*dt);
    float peak = (.35+.89*energy)*drive*scallop*(1.-.36*u*u);
    float fold = .71+.29*sin(7.*u+29.*seed+3.1*v);
    float distanceOut = .192 + .095*seed + fold*(.029+.58*dt)*v*v
      + .081*sin(v*4.7+u*3.68)*drive;
    vec2 tangent = vec2(launch.y,-launch.x);
    vec2 p = base + launch.xy*distanceOut + tangent*(u*span*(.74+.49*v)+v*dt*(seed-.5));
    vec3 displacement;
    vec2 slope;
    waveSurface(p,displacement,slope);
    float height = mix(displacement.y-.042,peak+.128+displacement.y*.42,v);
    // Keep derivatives in camera-relative coordinates. A world-space Z
    // around 6400 m can round away sub-millimetre changes near the lens.
    fromEye = vec3(p.x,height,p.y)-cameraPosition;
    gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*fromEye,1.);
    exposed = illumination();
    streak = vec4(u,v,seed,dt);
    flux = vec2(energy,drive*aboveSurface()*smoothstep(.0,.13,age)*(1.-smoothstep(26.,71.,range)));
  }
`;

const sheetFragment = `
  ${colour}
  ${skyCoordinates}
  uniform sampler2D normalSampler, distantSky;
  varying vec3 fromEye;
  varying vec4 streak;
  varying vec2 flux;
  void main() {
    vec2 q = streak.xy*vec2(.41,.39)+vec2(streak.z*8.3,-.39*streak.w);
    vec4 swirl = texture2D(normalSampler,q*.19);
    vec4 noise = texture2D(normalSampler,q+swirl.xy*.059);
    float v = streak.y;
    // A stretched aerated film is distinct from the closed cells that sit
    // on the horizontal surface. Keep bubble rims at the finest scale only.
    vec2 strand = texture2D(normalSampler,q*vec2(3.7,1.23)+.087*noise.xy).rg;
    float fine = texture2D(normalSampler,q*vec2(10.7,6.4)+.17*strand).a;
    float density = .28*swirl.r+.26*noise.g+.29*strand.g+.17*fine;
    float torn = v+.073*abs(streak.x)+.68*(.5-density)+.123*(.5-noise.r);
    float channel = smoothstep(.21,.62,density-.18*v*v);
    float edge = (1.-smoothstep(.78,1.,abs(streak.x)))*(1.-smoothstep(.81,1.,torn))
      *(1.-smoothstep(.91,1.,v));
    float foam = smoothstep(.21,.73,.41*strand.x+.21*fine+.43*density);
    float opacity = flux.y*edge*(.064+.94*channel)*(.51+.34*flux.x);
    opacity *= smoothstep(.043,.38,v+.127*(noise.r-.5)+.098*(strand.x-.5));
    vec3 normal = normalize(cross(dFdx(fromEye),dFdy(fromEye)));
    // Soften the crease where the curling sheet folds back through
    // itself. At grazing angles the individual droplets carry the edge.
    opacity *= .33+.67*smoothstep(.035,.42,abs(dot(normal,normalize(fromEye))));
    normal = normalize(normal+vec3(noise.r-.5,swirl.g-.5,noise.g-.5)*.85);
    vec3 ray = reflect(normalize(fromEye),normal);
    vec3 reflected = textureLod(distantSky,skyUV(ray),1.61).rgb;
    vec3 aerated = lightSpray(.78)*mix(vec3(.22,.45,.49),vec3(.97,1.,.98),foam);
    float gloss = .36*(1.-foam)*smoothstep(.12,.74,abs(normal.y));
    gl_FragColor = vec4(mix(aerated,reflected,gloss),opacity);
  }
`;

export function spray({ time, sunColor, sunDirection, nightLight, keyPower, normalSampler, distantSky }) {
  const group = new THREE.Group();
  const contacts = impacts();
  const uniforms = { time, sunColor, sunDirection, nightLight, keyPower };
  const grid = new THREE.PlaneGeometry(2, 1, 24, 9).translate(0, .5, 0);
  const quad = new THREE.PlaneGeometry(2, 2);
  const film = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, normalSampler, distantSky },
    vertexShader: sheetVertex,
    fragmentShader: sheetFragment,
    side: THREE.DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
  });
  const imageHeight = { value: 640 };
  const beads = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, imageHeight },
    vertexShader: dropVertex,
    fragmentShader: dropFragment,
    transparent: true,
    depthWrite: false,
  });
  const screen = new THREE.Vector4();
  // The two impact zones are farther apart than twice the visibility
  // distance. Never submit the opposite shore, even if it is in the frustum.
  for (const side of [-1, 1]) {
    const sites = contacts.filter(({ x }) => x * side > 0);
    const source = sprayGeometry(sites);
    const { position, launch } = source.attributes;
    const { boundingSphere } = source;
    const anchors = new Float32Array(sites.flatMap(({ x, z }) => [x, 0, z]));
    const flows = new Float32Array(sites.flatMap(({ nx, nz, span, seed }) => [nx, nz, seed, span]));
    const sheet = new THREE.Mesh(instances(grid, anchors, flows, boundingSphere), film);
    const drops = new THREE.Mesh(instances(quad, position.array, launch.array, boundingSphere), beads);
    drops.onBeforeRender = (renderer) => {
      imageHeight.value = renderer.getCurrentViewport(screen).w;
    };
    sheet.renderOrder = 1;
    drops.renderOrder = 2;
    const bank = new THREE.Group();
    bank.userData.side = side;
    bank.add(sheet, drops);
    group.add(bank);
  }
  return group;
}

export function nearSpray({ position: { x, y, z }, userData }, visible) {
  const { centerX, headZ, fromZ } = breakwater;
  return visible && userData.quality?.percent >= 50 && y > .31 && y < 105
    && Math.abs(Math.abs(x) - centerX) < 117 && z > fromZ - 105 && z < headZ + 117;
}

export function updateSpray(group, camera, visible) {
  group.visible = nearSpray(camera, visible);
  if (!group.visible) return;
  for (const bank of group.children) bank.visible = bank.userData.side * camera.position.x > 0;
}
