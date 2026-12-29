import * as THREE from 'three';
import fountainJet, { impactRadius } from './fountainJet.js';
import splash from './splash.js';
import { tesserae, foam } from './poolFloor.js';
import { shafts } from './caustics.js';
import basin from './springBasin.js';
import { reflectionGLSL } from './reflection.js';
import { springLight } from './springLight.js';

const vary = 'varying vec3 vSpring;\nvarying vec2 lip;\n';
const waves = `
uniform float nightLight;
${springLight}
${shafts}
uniform sampler2D capillaries;
uniform float tidalClock;
vec2 ripples(vec2 p) { return texture2D(capillaries,p).xy-.5; }
float chips(vec2 tile) {
  vec3 h = fract(tile.xyx*vec3(.1031,.103,.0973));
  h += dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
`;

// Angle-dependent refraction onto a submerged tiled floor. Ring waves
// originate exactly underneath the eight lips of each bronze bowl.
const current = `
  vec2 p = vSpring.xz;
  vec3 delta = cameraPosition-vSpring;
  float dist = length(delta);
  vec3 V = delta/dist;
  float t = tidalClock;
  vec2 d = vec2(abs(p.x)-135.5, mod(p.y-39.,20.)-10.);
  float spring = float(abs(d.x)<7.6 && p.y>40. && p.y<118.);
  float flow = spring*float(abs(vSpring.y-21.65)<.07);
  float bowl = spring*float(abs(vSpring.y-24.21)<.06);
  float a = floor(atan(d.y,d.x)/.78539816+.5)*.78539816;
  vec2 r = d - ${impactRadius}*vec2(cos(a),sin(a));
  float l = max(.001,length(r));
  float strength = flow*exp(-l*1.25);
  vec2 baseWave = ripples(p/7.84+vec2(.0062,-.012)*t);
  vec2 cap = ripples(p.yx/3.2+vec2(-.018,.024)*t+.028*baseWave).yx;
  vec2 small = ripples(p/1.72+cap*.012-t*.024);
  vec2 slope = .102*baseWave+.056*cap+.039*small;
  slope += strength*(r/l*.145*sin(l*19.-t*7.15+baseWave.y)+.5*cap);
  float edge = mix(min(lip.x,lip.y),1.6-length(d),bowl);
  float dip = mix(.81-.43*exp(-max(.0,edge)*1.7),.052,bowl);
  float spread = 1.-smoothstep(11.,32.,dist);
  vec2 echo = ripples((p+vec2(.52,.23))/5.12-t*.016);
  slope += (.097*baseWave+.058*echo)*spread*(1.-bowl);
  slope += strength*spread*(r/l*.124*cos(39.*l-8.1*t)+small*.18);
  slope *= 1.-.49*bowl;
  vec3 N = normalize(vec3(slope.x,1.,slope.y));
  vec3 transmitted = refract(-V,N,.75);
  vec2 floorP = p + transmitted.xz*dip/max(.56,-transmitted.y);
  vec2 local = d+(floorP-p)*vec2(sign(p.x),1.);
  float foot = max(length(dFdx(floorP)),length(dFdy(floorP)));
  vec3 materialColor = stones(floorP,local,bowl,flow,foot);
  float f = .023 + .917*pow(1.-clamp(dot(V,N),0.,1.),4.64);
  vec3 poolDay = reflectedLight.directDiffuse;
  float concentration = 1.;
  if (flow>.5 && lightPower>.001) {
    vec3 solar = refractedSun();
    vec2 spot = (floorP+dip*solar.xz/solar.y)*.185+.23*slope;
    float lod = clamp(1.+log2(1.+.43*foot*64.),1.,4.6);
    float field = textureLod(lightSheet,spot,lod).r;
    concentration = mix(1.,clamp(field*6.897,.35,3.8),.48*lightPower*spread);
  }
  if (bowl>.5) {
    vec2 ripple = ripples(local*.43-.042*t);
    concentration += .21*ripple.x+.086*sin(length(local)*21.-3.52*t+ripple.y);
  }
  vec3 incoming = .588*concentration*poolDay+.34*reflectedLight.indirectDiffuse;
  vec3 floorColor = materialColor * incoming;
  floorColor *= 1.-.64*exp(-max(0.,edge-.4)*2.);
  if(flow>.5) floorColor *= .56+.44*smoothstep(1.64,2.54,length(local));
  vec3 spec = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  vec3 liquid = floorColor + spec*.52;
  if(abs(polishedY-vSpring.y)<.055){
    vec4 clip = polishedMatrix * vec4(vSpring,1.);
    vec2 dir = (viewMatrix*vec4(slope.x,0.,slope.y,0.)).xy;
    dir.y -= dot(slope,V.xz);
    vec2 ref = clip.xy/clip.w + vec2(.26,.54)*dir;
    float valid = 1.-smoothstep(.458,.508,max(abs(ref.x-.5),abs(ref.y-.5)));
    vec3 reflected = textureLod(polishedMap,clamp(ref,.002,.998),.42+.94*strength).rgb;
    liquid = mix(liquid, mix(floorColor,min(reflected,vec3(4.)),f)+spec*.12,valid);
  }
  ${foam}
  if (spring>.5 && nightLight>.001 && dist<64.) {
    float scatter = strength*(.31+.62*small.y+.34*baseWave.y);
    outgoingLight += wickLight(vSpring,N,V,.087+.042*strength,scatter)
      *(1.-smoothstep(44.,64.,dist));
  }
`;

export default function springWater(cover) {
  const water = new THREE.MeshStandardMaterial({ roughness: .133, envMapIntensity: 1.15 });
  water.name = 'spring';
  water.userData.springFire = {};
  water.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, cover, water.userData.springFire);
    shader.vertexShader = vary + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vSpring = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;
      lip = vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz)) * (.5-abs(position.xz));
    `);
    shader.fragmentShader = vary + reflectionGLSL + waves + tesserae + shader.fragmentShader.replace(
      '#include <opaque_fragment>', current + '\n#include <opaque_fragment>',
    );
  };
  water.userData.tidalClock = cover.tidalClock;
  water.userData.nightLight = cover.nightLight;
  return water;
}

export function spouts(b) {
  const { tidalClock, nightLight, springFire } = b.mats.pool.userData;
  const { stream, water } = fountainJet({ tidalClock, nightLight, springFire });
  const fountain = basin(b.mats.marble);
  const drops = splash(tidalClock, nightLight, springFire);
  for (const x of [-135.5, 135.5]) {
    for (const z of [49, 69, 89, 109]) {
      fountain(b,x,z);
      for (let i = 0; i < 8; i += 1) {
        const angle = i * Math.PI / 4;
        b.group(x, 21.65, z, angle, () => {
          b.add(water, stream);
          b.add(drops.material, drops.geometry);
        });
      }
    }
  }
}
