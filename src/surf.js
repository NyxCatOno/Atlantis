import * as THREE from 'three';
import { seeded } from './builder.js';
import { breakwater } from './breakwater.js';
import { skyCoordinates } from './skyField.js';
import encounters from './encounters.js';
import waterDetail from './waterDetail.js';
import { fragmentSlots, rolls } from './parcelLaunch.js';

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
void roll(float seconds, vec2 p, vec2 dir, float k, float height, float phase, inout vec3 offset, inout vec2 gradient){
  float w = dot(p,dir)*k - seconds*sqrt(9.81*k) + phase;
  float crest = sin(w);
  float rise = cos(w);
  offset.xz += .67*dir*height*rise;
  offset.y += height*crest;
  gradient -= dir*(k*height*rise)*(1.+crest*.24);
}
void waveAt(vec2 p, float seconds, out vec3 offset, out vec2 gradient) {
  offset = vec3(0.);
  gradient = vec2(0.);
  float reach = length(p-cameraPosition.xz);
  float nearWave = 1. - smoothstep(12.,37.,reach);
  float broad = 1. - smoothstep(29.,92.,reach);
  ${rolls}
  if (p.y > 6060. && broad > .0) {
    float lee = smoothstep(6060.,6300.,p.y)
      * max(smoothstep(6420.,6505.,p.y),smoothstep(140.,166.,abs(p.x)));
    float phase = incoming(p,seconds);
    float amp = broad*lee*(.087+.192*packet(p,seconds));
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
  // The reflection pass mirrors the camera below sea level.
  float crestScale = mix(windowRadius,1.,smoothstep(.225,.61,abs(cameraPosition.y)));
  offset *= crestScale;
  gradient *= crestScale;
}
void waveSurface(vec2 p, out vec3 offset, out vec2 gradient) {
  waveAt(p,time,offset,gradient);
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
      const index = arc ? i : i - 68;
      const step = arc ? 2.49 * radius / 68 : 82.2 / 86;
      const from = arc ? -.83 * radius : 9.8;
      const start = from + index * step;
      const end = from + (index + 1) * step;
      const station = start + random() * step;
      const angle = arc ? station / radius : Math.PI / 2;
      const nx = Math.sin(angle) * side;
      const nz = Math.cos(angle);
      const x = centerX * side + nx * (arc ? radius : width / 2);
      const z = headZ + (arc ? radius * nz : -station);
      const span = (.45 + random() * .49) * (arc ? .75 : 1.26);
      contacts.push({ x, z, nx, nz, span, seed: random(), arc, start, end });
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

// Shared by airborne droplets and the surface ringlets. Seed components
// are the local launch site, the release delay and the vertical kick.
export const sprayFlight = `
  float sprayAge(float phase, vec3 seed) {
    return mod(phase+.27*(seed.x-.5)+.09-.78*seed.y,6.2831853)/1.927;
  }
  float sprayLift(float force, float kick) {
    return (1.77+4.4*force)*(.47+.61*kick);
  }
  float sprayForce(vec2 point, float release, float seed) {
    return smoothstep(.14,.92,packet(point,release)+.31*(seed-.5));
  }
`;

export const brim = `
  // Match the facing stones of the drum and the projecting timbers that
  // carry the mooring rings along the quay. Avoid firing from inside them.
  float rockLip(vec2 point, bool drum) {
    if (drum) return .237;
    float post = abs(mod(point.y-6364.+2.5,5.)-2.5);
    return .142+.14*(1.-smoothstep(.31,.56,post));
  }
`;

// The impact atlas and the visible spray evaluate identical, absolute-time
// trajectories. No particle history to invalidate on a time warp or view jump.
export const dropPhysics = `
  ${brim}
  #ifdef AIRBORNE_CONTACTS
    uniform highp sampler2D collisionTable;
    uniform bool hasCollisions;
  #endif
  struct Parcel {
    vec3 start;
    vec3 speed;
    vec3 drift;
    float drag;
    float age;
    float flightAge;
    float encounter;
    vec4 axis;
    float force;
    float diameter;
    float grain;
    float scatter;
  };

  // Invert the horizontal Gerstner displacement, then use the residual
  // (negative surface gradient) for a first-order height correction.
  float sprayWater(vec2 p, float seconds) {
    vec3 offset;
    vec2 gradient;
    waveAt(p,seconds,offset,gradient);
    vec2 residual = -offset.xz;
    waveAt(p+residual,seconds,offset,gradient);
    return offset.y+dot(gradient,residual+offset.xz);
  }

  #ifdef AIRBORNE_CONTACTS
    ivec2 encounterSlot() {
      #ifdef IMPACT_POINTS
        int slot = gl_VertexID;
      #else
        int slot = gl_InstanceID;
      #endif
      return ivec2((slot % 256)*4,slot/256);
    }
    void readEncounter(inout Parcel parcel, ivec2 ref, vec4 info) {
      vec4 eventPoint = texelFetch(collisionTable,ref,0);
      vec4 state = texelFetch(collisionTable,ref+ivec2(1,0),0);
      parcel.axis = texelFetch(collisionTable,ref+ivec2(3,0),0);
      parcel.encounter = info.w;
      parcel.age = max(.0,time-eventPoint.w);
      parcel.start = eventPoint.xyz;
      parcel.speed = state.xyz;
      parcel.diameter = state.w;
      parcel.drag = .155+.0032/state.w;
      parcel.drift = vec3(info.x,-9.81/parcel.drag,info.y);
    }
  #endif

  bool releaseParcel(out Parcel parcel) {
    #ifdef AIRBORNE_CONTACTS
      // A detached daughter has no cyclic launch. Its slot becomes live
      // at the instant the neck breaks, in both the image and the atlas.
      if (origin.y>.5) {
        if (!hasCollisions) return false;
        ivec2 ref = encounterSlot();
        vec4 info = texelFetch(collisionTable,ref+ivec2(2,0),0);
        if (info.w<=.0 || time-info.z>2.22) return false;
        readEncounter(parcel,ref,info);
        parcel.flightAge = max(.0,time-info.z);
        parcel.grain = fract(info.z*71.89+parcel.diameter*217.6);
        parcel.force = clamp(length(parcel.speed)*.25,.38,1.);
        parcel.scatter = fract(info.z*277.14);
        return true;
      }
    #endif
    vec2 p = origin.xz;
    vec3 scatter = fract(launch.w*vec3(71.23,189.47,541.7));
    float phase = incoming(p,time);
    float age = sprayAge(phase,vec3(launch.z,scatter.x,launch.w));
    if (age>2.47) return false;
    // The swell speed includes an oscillating term. Invert it so samples
    // several frames apart recover the same birth instant for this crest.
    float target = phase-1.927*age;
    vec2 local = p-vec2(0.,${breakwater.headZ.toFixed(1)});
    float angle = .081*local.x-.041*local.y;
    for (int i=0;i<2;++i) {
      float release = time-age;
      age += (incoming(p,release)-target)/(1.927+.2346*cos(angle+.34*release));
    }
    float release = time-age;
    float force = sprayForce(p,release,launch.z);
    float kick = launch.w;
    float grain = fract(kick*1161.78);
    float diameter = .0021+(.007+.012*(1.-kick))*grain*grain;
    float lip = rockLip(p,abs(launch.y)>.0001);
    vec2 base = p+launch.xy*(lip-.045);
    vec2 tangent = vec2(launch.y,-launch.x);
    float gust = sin(1.372*release+.131*local.y+.18*local.x);
    vec2 wind = vec2(.48+.26*gust,-.17+.18*cos(1.4*release));
    vec2 ejection = launch.xy*(.26+1.53*scatter.y+.24*launch.z)
      + tangent*((.5-scatter.z)*1.92+.21*gust);
    float lift = sprayLift(force,kick);
    parcel.start = vec3(base.x,sprayWater(base,release)+.034+.061*force,base.y);
    parcel.speed = vec3(ejection.x,lift,ejection.y);
    // Linearized air resistance. Smaller beads relax faster to the wind.
    parcel.drag = .155+.0032/diameter;
    parcel.drift = vec3(wind.x,-9.81/parcel.drag,wind.y);
    parcel.age = max(0.,age);
    parcel.force = force;
    parcel.diameter = diameter;
    parcel.grain = grain;
    parcel.scatter = scatter.z;
    parcel.flightAge = parcel.age;
    parcel.encounter = 0.;
    parcel.axis = vec4(0.);
    #ifdef AIRBORNE_CONTACTS
      if (hasCollisions) {
        ivec2 ref = encounterSlot();
        vec4 info = texelFetch(collisionTable,ref+ivec2(2,0),0);
        // The slot is reused by successive waves. Match the original
        // birth before applying a deflection or removing a merged drop.
        if (info.w!=.0 && abs(info.z-release)<.04) {
          if (info.w<.0) return false;
          readEncounter(parcel,ref,info);
        }
      }
    #endif
    return true;
  }

  // Exact constant-wind solution of dv/dt = gravity - k (v - wind).
  vec3 flightAt(Parcel parcel, float seconds, out vec3 velocity) {
    float decay = exp(-seconds*parcel.drag);
    vec3 delta = parcel.speed-parcel.drift;
    velocity = parcel.drift+delta*decay;
    return parcel.start+parcel.drift*seconds+delta*((1.-decay)/parcel.drag);
  }

  float apexTime(Parcel parcel) {
    return log(1.+parcel.drag*max(.0,parcel.speed.y)/9.81)/parcel.drag;
  }

  // The water moves appreciably during a jump. Use the flat-water return
  // only as an initial guess. A safeguarded secant iteration resolves the
  // descending intersection with the wave train, including wall rebound.
  float touchdown(Parcel parcel, float apex) {
    float lo = 0.;
    float hi = 1.72;
    float guess = apex*(2.+.31*apex*parcel.drag)+.019;
    if (parcel.encounter>.5) {
      // A merged drop may already be descending far above the surface.
      // Seed the solve from its remaining height, not a fresh launch.
      float v = parcel.speed.y;
      float h = max(.0,parcel.start.y-sprayWater(parcel.start.xz,time-parcel.age));
      guess = clamp((v+sqrt(v*v+19.62*h))/9.81,apex+.001,hi);
    }
    float prior = 0.;
    float gap = 0.;
    for (int i=0;i<5;++i) {
      vec3 velocity;
      vec3 at = flightAt(parcel,guess,velocity);
      float error = at.y-sprayWater(at.xz,time-parcel.age+guess);
      if (abs(error)<.0009) break;
      if (error>.0) lo = guess;
      else hi = guess;
      float derivative = velocity.y;
      if (i>0 && abs(guess-prior)>.0001) derivative = (error-gap)/(guess-prior);
      float next = guess-error/min(-.38,derivative);
      prior = guess;
      gap = error;
      guess = next<=lo || next>=hi ? .5*(lo+hi) : next;
    }
    return guess;
  }

  float impactEnergy(Parcel parcel, vec3 velocity) {
    float size = clamp(parcel.diameter*82.,0.,1.);
    return clamp(size*size*max(.0,-velocity.y)*.37,.0,1.);
  }

  bool dropContact(out vec2 point, out float elapsed, out float energy, out vec2 velocity) {
    Parcel parcel;
    if (!releaseParcel(parcel)) return false;
    float apex = apexTime(parcel);
    if (parcel.age<apex || parcel.age>2.22) return false;
    float landed = touchdown(parcel,apex);
    elapsed = parcel.age-landed;
    if (elapsed<.0 || elapsed>.50) return false;
    vec3 speed;
    point = flightAt(parcel,landed,speed).xz;
    velocity = speed.xz;
    energy = impactEnergy(parcel,speed);
    return true;
  }
`;

const impact = `
  uniform float time;
  uniform vec3 sunDirection;
  attribute vec3 origin;
  attribute vec4 launch;
  varying float exposed;
  ${swellPhase}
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
  ${sprayFlight}
  ${waveSurface}
  ${dropPhysics}
  uniform float imageHeight;
  varying vec4 junction;
  varying float inFocus;
  varying vec2 uvDrop;
  varying vec3 incident;
  varying vec2 screenAxis;
  varying vec4 tumble;
  varying vec4 optics;
  void main() {
    vec3 delta = cameraPosition-origin;
    float range2 = dot(delta,delta);
    gl_Position = vec4(2.,2.,2.,1.);
    if (origin.y<.5 && range2>11025.) return;
    Parcel parcel;
    if (!releaseParcel(parcel) || parcel.age>1.91) return;
    if (origin.y>.5) range2 = dot(cameraPosition-parcel.start,cameraPosition-parcel.start);
    float age = parcel.age;
    float force = parcel.force;
    float grain = parcel.grain;
    float kick = origin.y>.5 ? parcel.scatter : launch.w;
    float size = parcel.diameter;
    float apex = apexTime(parcel);
    vec3 speedWorld;
    vec3 point = flightAt(parcel,age,speedWorld);
    float life = 1.;
    if (age>apex) {
      float landed = touchdown(parcel,apex);
      float since = age-landed;
      if (since>=.0) {
        // A larger impact kicks up a short-lived crown of entrained mist.
        // Reuse its spent particle slot for one smaller satellite.
        if (since>.18 || range2>256.) return;
        vec3 impactSpeed;
        vec3 hit = flightAt(parcel,landed,impactSpeed);
        float energy = impactEnergy(parcel,impactSpeed);
        if (energy<.31 || grain<.51) return;
        vec2 side = vec2(launch.y,-launch.x)*(parcel.scatter-.5);
        vec2 spur = impactSpeed.xz*.27+side*1.17;
        float lift = .54+.77*energy;
        life = 1.-smoothstep(.039,.115+.063*energy,since);
        point = hit+vec3(spur.x,lift-4.905*since,spur.y)*since;
        speedWorld = vec3(spur.x,lift-9.81*since,spur.y);
        size *= .43;
      }
    }
    vec3 velocity = mat3(viewMatrix)*speedWorld;
    vec4 mv = vec4(mat3(viewMatrix)*(point-cameraPosition),1.);
    if (mv.z>-.10) return;
    float ppm = imageHeight*projectionMatrix[1][1]*.5/(-mv.z);
    vec2 screenVelocity = velocity.xy - velocity.z*mv.xy/mv.z;
    float speed = length(screenVelocity);
    vec2 along = speed>.001 ? screenVelocity/speed : vec2(0.,1.);
    vec2 right = vec2(along.y,-along.x);
    incident = normalize(mv.xyz);
    screenAxis = along;
    float radius = max(.66/ppm,size*.5);
    inFocus = smoothstep(1.65,8.,radius*ppm);
    float span = radius+min(speed*mix(.0047,.0013,inFocus),3.2*radius);
    junction = vec4(.0);
    float extent = 1.;
    if (parcel.encounter>.5 && life==1. && age<.16) {
      // Capillary relaxation scales with radius^(3/2). The two lobes
      // pull together along the actual 3D contact axis, then oscillate.
      vec3 axis = mat3(viewMatrix)*parcel.axis.xyz;
      vec2 projected = vec2(dot(right,axis.xy),dot(along,axis.xy));
      float phase = age*sqrt(.000576/(radius*radius*radius));
      float ring = .17*exp(-.84*phase)*sin(phase*2.24);
      float neck = smoothstep(.0,1.25,phase);
      if (parcel.encounter==2.) {
        junction = vec4(projected,parcel.axis.w,1.-neck);
        extent += .91*(1.-neck);
      }
      float stretch = 1.+ring*(2.*projected.y*projected.y-dot(projected,projected));
      radius /= stretch;
      span *= stretch;
    }
    // During the initial pull, a ligament feeds the drop. Extend the
    // trailing side only so its leading end follows the ballistic path.
    float cord = (1.-smoothstep(.05,.32,parcel.flightAge))*smoothstep(.16,.65,force);
    if (parcel.encounter>.5) cord = .0;
    float trailing = cord*(.012+.041*parcel.scatter)*smoothstep(.15,2.6,speed);
    float behind = trailing+.56*span*grain;
    float longitudinal = position.y*span*extent-(1.-position.y)*.5*behind;
    mv.xy += position.x*radius*extent*right + longitudinal*along;
    gl_Position = projectionMatrix*mv;
    uvDrop = vec2(position.x*extent,longitudinal/span);
    // Larger drops relax more slowly after detaching from the lip.
    float vibration = parcel.flightAge*mix(53.,16.,smoothstep(.002,.019,size));
    tumble = vec4(sin(grain*27.+vibration),cos(39.*kick+vibration*1.42),behind/span,cord);
    exposed = illumination();
    float emergence = origin.y>.5 && parcel.encounter!=5. ? 1. : smoothstep(.0,.038,parcel.flightAge);
    float fade = aboveSurface()*emergence*(1.-smoothstep(48.,105.,sqrt(range2)))
      *life*smoothstep(.16,.56,-mv.z);
    float coverage = min(1.,size*size/(4.*radius*span));
    float opacity = fade*(.23+.54*force)*min(1.,coverage*2.26);
    vec3 light = mat3(viewMatrix)*sunDirection;
    optics = vec4(opacity,clamp(radius*ppm*.39,.0,1.),dot(light.xy,right),dot(light.xy,along));
  }
`;

const dropFragment = `
  ${colour}
  ${skyCoordinates}
  uniform sampler2D distantSky, behindSpray;
  uniform vec3 sprayWindow;
  varying vec2 uvDrop;
  varying vec4 junction;
  varying float inFocus;
  varying vec3 incident;
  varying vec2 screenAxis;
  varying vec4 tumble;
  varying vec4 optics;
  void main() {
    vec2 q = uvDrop;
    if (junction.w>.001) {
      // Blend signed distances rather than cross-fading two glints.
      // Each incoming radius is recovered from its share of the volume.
      float b = junction.z;
      vec2 radii = pow(vec2(1.-b,b),vec2(1./3.));
      vec2 delta = junction.xy*(radii.x+radii.y)*junction.w;
      vec2 aPos = q+b*delta;
      vec2 bPos = q-(1.-b)*delta;
      float da = length(aPos)-radii.x;
      float db = length(bPos)-radii.y;
      float k = .09+.44*(1.-junction.w);
      float h = clamp(.5+.5*(db-da)/k,.0,1.);
      float border = mix(db,da,h)-k*h*(1.-h);
      vec2 normal = mix(bPos/radii.y,aPos/radii.x,h);
      float d = 1.+border/mix(radii.y,radii.x,h);
      q = mix(q,normal*(max(.0,d)/max(.001,length(normal))),junction.w);
    }
    float stretch = max(.0,-q.y)/(.95+tumble.z);
    float distort = 1.-.74*inFocus;
    float wobble = (.23*tumble.x*stretch+.19*tumble.y*sin(stretch*7.))*distort;
    q.x = q.x*(1.04-.19*distort*tumble.y*clamp(q.y,-1.,1.))+wobble;
    // Surface tension oscillates the free edge rather than the whole
    // particle. Preserve the thin tail and suppress subpixel flicker.
    float resolved = optics.y*(1.-smoothstep(.75,1.2,abs(q.y)));
    vec2 lobe = vec2(q.x*q.x-q.y*q.y,2.*q.x*q.y);
    q *= 1.+distort*resolved*(.1+.19*dot(lobe,tumble.xy)+.13*tumble.y*q.x);
    float r2 = dot(q,q);
    float head = 1.-smoothstep(.13+.17*optics.y+.46*inFocus,.982,r2);
    // Pinching waves along a thread leave pearls and gaps as it snaps.
    float neck = .17+.14*sin(stretch*14.+2.3*tumble.y)+.18*tumble.w;
    float tail = (1.-smoothstep(.0,neck+.19,abs(q.x)))*smoothstep(.03,.51,stretch)
      *(1.-smoothstep(.73,.99,stretch))*smoothstep(.29,.66,tumble.z);
    float alpha = optics.x*max(head,tail*(.43+.55*tumble.w));
    vec2 focus = q-.42*optics.zw-.21*tumble.xy;
    float glint = exp(-mix(33.,116.,inFocus)*dot(focus,focus));
    // Resolved droplets transmit a darker, water-coloured core and a
    // narrow upside-down caustic. Subpixel spray integrates to diffuse light.
    float lens = smoothstep(.31,.74,dot(-optics.zw,q))*head;
    float sky = smoothstep(.03,.72,dot(q,tumble.xy));
    vec3 core = mix(vec3(.23,.36,.38),vec3(.96,.99,1.),max(sky,lens));
    vec3 rgb = lightSpray(.87)*mix(vec3(1.),core,optics.y);
    float spec = keyPower*(1.-nightLight)*(.08+exposed);
    rgb += sunColor*spec*(3.64*glint+.75*lens+.27*tail)*optics.y;
    alpha *= mix(1.,.34+.42*max(sky,tail)+.74*glint,optics.y);
    if (resolved>.25 && head>.001) {
      // Resolve the two air/water interfaces of a round drop in its
      // moving camera basis. The internal ray meets a second, curved
      // surface. Its exit direction forms the inverted patch of sky.
      vec3 side = normalize(cross(incident,vec3(screenAxis,.0)));
      vec3 up = cross(side,incident);
      float z = sqrt(max(.0,1.-r2));
      vec3 face = side*q.x+up*q.y-incident*z;
      vec3 inside = refract(incident,face,1./1.333);
      vec3 exitFace = face-2.*inside*dot(face,inside);
      mat3 toWorld = transpose(mat3(viewMatrix));
      vec3 exitRay = refract(inside,-exitFace,1.333);
      vec3 through = toWorld*exitRay;
      vec3 reflected = toWorld*reflect(incident,face);
      float mip = 4.3-2.4*resolved-1.2*inFocus;
      vec3 sea = lightSpray(.65)*vec3(.086,.229,.265);
      vec3 transmitted = mix(sea,textureLod(distantSky,skyUV(through),mip).rgb,
        smoothstep(-.17,.19,through.y));
      if (inFocus>.01 && sprayWindow.z>.0) {
        // Resolve the inverted local quay and foam through the free bead.
        // Outside the live image, fall back to the sky and the open water.
        vec2 size = vec2(textureSize(behindSpray,0));
        vec2 bend = exitRay.xy/max(.16,-exitRay.z)-incident.xy/max(.16,-incident.z);
        vec2 film = (gl_FragCoord.xy-sprayWindow.xy+.32*size.y*bend)/size;
        vec2 edge = abs(film-.5);
        float insideFrame = (1.-smoothstep(.37,.498,max(edge.x,edge.y)))
          * smoothstep(.12,.47,-exitRay.z);
        vec3 scene = textureLod(behindSpray,clamp(film,.001,.999),.0).rgb;
        transmitted = mix(transmitted,scene*vec3(.95,.99,1.),insideFrame*inFocus*sprayWindow.z);
      }
      vec3 mirror = mix(sea,textureLod(distantSky,skyUV(reflected),mip).rgb,
        smoothstep(-.08,.11,reflected.y));
      float fresnel = .0204+.9796*pow(1.-z,5.);
      vec3 glass = mix(transmitted,mirror,2.*fresnel/(1.+fresnel));
      float weight = smoothstep(.25,.94,resolved);
      rgb = mix(rgb,glass,weight*(.74+.23*inFocus));
      rgb += weight*sunColor*spec*(2.7*glint+.72*lens)*(1.-.46*inFocus);
      float rim = smoothstep(.64,.9,r2);
      rgb += weight*inFocus*rim*(mirror+.16*lens)*.64;
      alpha = mix(alpha,optics.x*head*(.61+.32*fresnel+.46*glint+inFocus*(.42+.26*rim)),weight);
    }
    gl_FragColor = vec4(rgb,min(.96,alpha));
  }
`;

// Adjacent pieces share the exact same end stations. A crest can run
// through a joint without a transparent triangle crossing its neighbour.
// The station is arc length at the beacon, axial Z along the outer wall.
const sheetVertex = `
  ${impact}
  ${brim}
  ${waveSurface}
  varying vec3 fromEye;
  varying vec4 flow;
  varying vec4 flux;
  void main() {
    gl_Position = vec4(2.,2.,2.,1.);
    if (distance(origin,cameraPosition)>74.) return;
    float v = position.y;
    float station = mix(launch.z,launch.w,.5+.5*position.x);
    float side = sign(origin.x);
    bool roundhead = launch.y>.5;
    float theta = station/${breakwater.radius.toFixed(1)};
    vec2 outward = roundhead ? vec2(side*sin(theta),cos(theta)) : vec2(side,0.);
    vec2 point = vec2(side*${breakwater.centerX.toFixed(1)},${breakwater.headZ.toFixed(1)});
    point += roundhead ? outward*${breakwater.radius.toFixed(1)} : vec2(side*${breakwater.width / 2},-station);
    float range = distance(cameraPosition,vec3(point.x,0.,point.y));
    float edge = roundhead ? min(station+8.3,16.6-station) : min(station-9.8,92.-station);
    float phase = incoming(point,time);
    float force = packet(point,time-.31);
    float relief = rockLip(point,roundhead);
    float local = station*side + side*9.51;
    float ridges = sin(local*3.14+1.4*sin(local*1.19)+time*.74);
    float needles = sin(local*14.74+.93*ridges-time*3.2);
    float rough = .092*ridges+.043*needles+.013*cos(local*28.73+time*1.7);
    float strike = phase + .28*rough + .13*sin(local*1.54) - .56;
    float wave = smoothstep(.16,.99,cos(strike));
    // Foreshortening at the posts focuses the pressure, with clear water
    // in the slack spans. Groups of waves break in different places.
    float group = sin(local*1.08+.91*sin(local*.57+.63*time)-.54*time);
    float focus = smoothstep(-.61,.79,.65*group+.46*ridges+.15*needles+3.6*(relief-.16));
    float power = smoothstep(.075,.95,force+.24*rough);
    float pulse = wave*(.35+.61*power)*(.32+.68*focus);
    // The lower film rises nearly vertically. Ejected lips turn seaward
    // and disperse as the pressure drops. No lateral folding across cells.
    // Neighbouring fingers leave the lip at different velocities. Sweep
    // the ripples up the sheet and break its edge into narrow tongues.
    float finger = sin(25.7*local+1.7*needles-5.43*time+2.1*v);
    float rim = (.062*finger+.034*cos(41.*local+2.6*time))*v*v;
    float lip = .12 + pulse*(.68+rough+.07*max(.0,needles)+rim);
    float reach = pulse*(.26+.18*rough+.38*smoothstep(-.8,.75,sin(strike)));
    float bend = reach*v*v*(.83+.17*cos(local*6.5+v*4.6)+.73*rim);
    float apron = .21*(1.-v)*(1.-v)*(.72+rough);
    vec2 p = point + outward*(relief+bend+apron+.022*sin(local*5.71+time+v*3.));
    vec3 displacement;
    vec2 slope;
    waveSurface(p,displacement,slope);
    float rise = lip*v-.052*(1.-v);
    float height = displacement.y+rise;
    fromEye = vec3(p.x,height,p.y)-cameraPosition;
    gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*fromEye,1.);
    exposed = smoothstep(-.36,.17,dot(outward,sunDirection.xz));
    float fade = aboveSurface()*smoothstep(.0,.88,edge)*(1.-smoothstep(29.,71.,range));
    float facing = abs(dot(outward,normalize(fromEye).xz));
    flow = vec4(local,rise,v,time);
    flux = vec4(power,fade*wave*(.22+.74*focus),facing,sin(strike));
  }
`;

const sheetFragment = `
  ${colour}
  ${skyCoordinates}
  uniform sampler2D normalSampler, distantSky;
  varying vec3 fromEye;
  varying vec4 flow;
  varying vec4 flux;
  void main() {
    // Use actual metres instead of stretching a texture over each plume.
    // Fine suspended bubbles tear holes in the rising transparent film.
    float v = flow.z;
    float t = flow.w;
    vec2 q = flow.xy + vec2(.073,-.36)*t;
    // The rising sheet loses vertical speed near its rim. On the way
    // down, the fingers separate and stretch with the retreating front.
    q.y += flow.y*(.34*v+.27*flux.w);
    q.x += v*v*(.023*sin(18.7*flow.x+3.1*flux.w)+.016*flux.w);
    vec2 fold = texture2D(normalSampler,q*vec2(.14,.17)).rg-.5;
    vec2 jets = texture2D(normalSampler,q*vec2(.63,.59)+.095*fold).rg-.5;
    vec2 pores = texture2D(normalSampler,q*vec2(3.41,2.92)+.035*jets).rg-.5;
    float beads = texture2D(normalSampler,q*vec2(7.4,5.83)+.064*fold).a;
    float lace = .32*fold.x+.46*jets.r+.39*pores.g+.34*(beads-.44);
    float ragged = v-.89*lace-.35*jets.g;
    float lobe = smoothstep(-.29,.26,.55*fold.g+.31*jets.x+lace);
    float torn = (1.-smoothstep(.44,.88,ragged))*(1.-smoothstep(.59+.19*lobe,.992,v));
    float root = smoothstep(-.04,.152,flow.y+.11*pores.x+.096*fold.x);
    float skin = smoothstep(-.21,.097,lace+.19*(.39-v));
    float aeration = smoothstep(-.19,.22,.38*pores.x+.25*jets.g+.45*(beads-.41));
    float gaps = smoothstep(-.35,.13,beads-.28+.39*jets.x+.21*pores.y);
    float density = skin*(.32+.45*aeration+.19*flux.x)*mix(.41,1.,gaps);
    // A smooth view-angle term avoids exposing the two triangles of a
    // tessellated facet in silhouette. Let free droplets take over there.
    float viewFade = smoothstep(.018,.35,flux.z);
    float opacity = flux.y*root*torn*(.047+density)*viewFade;
    vec3 normal = normalize(cross(dFdx(fromEye),dFdy(fromEye)));
    normal = normalize(normal+vec3(jets.x,fold.g,pores.x)*.92);
    vec3 ray = reflect(normalize(fromEye),normal);
    vec3 reflected = textureLod(distantSky,skyUV(ray),1.61).rgb;
    vec3 water = lightSpray(.85)*mix(vec3(.23,.43,.46),vec3(1.),.31+.69*aeration);
    float gloss = .39*(1.-aeration)*smoothstep(.13,.74,abs(normal.y));
    vec3 film = mix(water,reflected,gloss);
    film *= (.76+.28*lobe+.19*aeration)*(.87+.13*root);
    gl_FragColor = vec4(film,opacity);
  }
`;

export function spray({ time, sunColor, sunDirection, nightLight, keyPower, normalSampler, distantSky }) {
  const group = new THREE.Group();
  const pairs = encounters(group, time);
  group.userData.encounters = pairs;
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
  const behindSpray = { value: null };
  const sprayWindow = { value: new THREE.Vector3() };
  const crop = new THREE.Vector2();
  const beads = new THREE.ShaderMaterial({
    defines: { AIRBORNE_CONTACTS: 1 },
    uniforms: { ...uniforms, imageHeight, distantSky, behindSpray, sprayWindow, ...pairs.uniforms },
    vertexShader: dropVertex,
    fragmentShader: dropFragment,
    transparent: true,
    depthWrite: false,
  });
  function releaseImage() {
    behindSpray.value?.dispose();
    behindSpray.value = null;
  }
  beads.addEventListener('dispose', releaseImage);
  group.userData.releaseImage = releaseImage;
  const screen = new THREE.Vector4();
  // The two impact zones are farther apart than twice the visibility
  // distance. Never submit the opposite shore, even if it is in the frustum.
  for (const side of [-1, 1]) {
    const sites = contacts.filter(({ x }) => x * side > 0);
    const source = sprayGeometry(sites);
    const { position, launch } = source.attributes;
    const { boundingSphere } = source;
    const anchors = new Float32Array(sites.flatMap(({ x, z }) => [x, 0, z]));
    const flows = new Float32Array(sites.flatMap(({ nx, arc, start, end }) => [nx, Number(arc), start, end]));
    const sheet = new THREE.Mesh(instances(grid, anchors, flows, boundingSphere), film);
    // The tail contains no live recurrent emitters. Its active prefix
    // shares the original two draw calls, including the mirror pass.
    const xyz = new Float32Array((position.count + fragmentSlots) * 3);
    const seeds = new Float32Array((position.count + fragmentSlots) * 4);
    xyz.set(position.array);
    seeds.set(launch.array);
    for (let i = 0; i < fragmentSlots; i += 1) {
      const j = position.count + i;
      xyz.set([side * breakwater.centerX, 1, breakwater.headZ], j * 3);
      seeds.set([side, 0, 0, (i + .5) / fragmentSlots], j * 4);
    }
    const drops = new THREE.Mesh(instances(quad, xyz, seeds, boundingSphere), beads);
    drops.geometry.instanceCount = position.count;
    drops.onBeforeRender = (renderer, scene, camera) => {
      imageHeight.value = renderer.getCurrentViewport(screen).w;
      sprayWindow.value.z = 0;
      if (!scene?.userData.isBeautyTarget?.(renderer.getRenderTarget())
        || waterDetail(camera) < 75 || !pairs.uniforms.collisionTable.value) return;
      const { x, y, z } = camera.position;
      const head = Math.hypot(Math.abs(x) - breakwater.centerX, z - breakwater.headZ);
      const edge = Math.min(Math.abs(head - breakwater.radius),
        Math.abs(Math.abs(x) - breakwater.centerX - breakwater.width / 2));
      const weight = 1 - THREE.MathUtils.smoothstep(Math.hypot(edge, y), 2, 4.5);
      if (!weight) return;
      const target = renderer.getRenderTarget();
      // Bound the copy even during a 4K photograph. The reflection camera
      // and shadow passes must never copy or sample the active attachment.
      const width = Math.min(1440, target.width);
      const height = Math.min(960, target.height);
      if (behindSpray.value?.image.width !== width || behindSpray.value.image.height !== height) {
        releaseImage();
        const buffer = new THREE.FramebufferTexture(width, height);
        buffer.type = target.texture.type;
        buffer.minFilter = THREE.LinearFilter;
        buffer.magFilter = THREE.LinearFilter;
        behindSpray.value = buffer;
      }
      crop.set(Math.floor((target.width - width) / 2), Math.floor((target.height - height) / 2));
      renderer.copyFramebufferToTexture(behindSpray.value, crop);
      sprayWindow.value.set(crop.x, crop.y, weight);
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

export function nearSpray(camera, visible) {
  const { x, y, z } = camera.position;
  const { centerX, headZ, fromZ } = breakwater;
  return visible && waterDetail(camera) >= 50 && y > .31 && y < 105
    && Math.abs(Math.abs(x) - centerX) < 117 && z > fromZ - 105 && z < headZ + 117;
}

export function updateSpray(group, camera, visible, quality = waterDetail(camera)) {
  const disabled = quality < 50;
  if (disabled && !group.userData.disabled) {
    for (const bank of group.children) {
      for (const mesh of bank.children) mesh.geometry.dispose();
    }
  }
  group.userData.disabled = disabled;
  group.visible = !disabled && nearSpray(camera, visible);
  group.userData.encounters.update(camera);
  if (quality < 75 || !group.userData.encounters.uniforms.collisionTable.value) {
    group.userData.releaseImage();
  }
  if (!group.visible) return;
  for (const bank of group.children) bank.visible = bank.userData.side * camera.position.x > 0;
}
