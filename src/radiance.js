import { releaseStaticPixels } from './textureBudget.js';
import * as THREE from 'three';
import { templeAtlas } from './templeOcclusion.js';

// Day and dusk occupy adjacent slices. Keep the half-texel margin on both
// sides so that hardware trilinear interpolation never blends the two skies.
const volumes = [
  ['hall', 38, 20, 80],
  ['island', 108, 15, 108],
  ['rings', 184, 6, 184],
];

async function loadField(name) {
  const response = await fetch('./light/' + name + '.bin');
  if (!response.ok) throw new Error('Light volume ' + name);
  return new Uint8Array(await response.arrayBuffer());
}

// 兩層城區共用同一張紋理，保留原始探針精度，也給即時投影騰出一個取樣器。
export function cityAtlas(island, rings) {
  const atlas = new Uint8Array(184 * 21 * 368 * 4);
  for (const [name, x, y, z] of volumes.slice(1)) {
    const offset = name === 'island' ? 6 : 0;
    const data = offset ? island : rings;
    for (let k = 0; k < z * 2; k += 1) {
      for (let row = 0; row < y; row += 1) {
        const from = (k * y + row) * x * 4;
        atlas.set(data.subarray(from, from + x * 4), (k * 21 + offset + row) * 184 * 4);
      }
    }
  }
  return atlas;
}

function fieldTexture(...args) {
  const field = new THREE.Data3DTexture(...args);
  field.minFilter = THREE.LinearFilter;
  field.magFilter = THREE.LinearFilter;
  releaseStaticPixels(field);
  field.needsUpdate = true;
  return { value: field };
}

export async function radiance(uniforms) {
  uniforms.duskLayer = { value: 0 };
  const fields = volumes.map(async ([name, x, y, z]) => {
    const data = await loadField(name);
    if (data.length !== x * y * z * 8) throw new Error('Light volume ' + name);
    return data;
  });
  const [hall, island, rings, occlusion] = await Promise.all([...fields, loadField('temple')]);
  uniforms.hallLight = fieldTexture(templeAtlas(hall, occlusion), 76, 40, 240);
  uniforms.cityLight = fieldTexture(cityAtlas(island, rings), 184, 21, 368);
}

export const volumeGLSL = `
uniform highp sampler3D cityLight;
uniform highp sampler3D hallLight;
uniform float duskLayer, nightLight, lampPhase;

vec4 volumeAt(float row, vec3 pos, vec3 cellCount) {
  vec3 coord = clamp(pos,vec3(0.),cellCount-1.) + vec3(.5,row+.5,.5);
  vec3 grid = vec3(184.,21.,368.);
  vec4 raw = texture(cityLight,coord/grid);
  if (duskLayer > .001) raw = mix(raw,texture(cityLight,(coord+vec3(0.,0.,cellCount.z))/grid),duskLayer);
  return vec4(raw.rgb*raw.rgb*.625*(1.-.974*nightLight),raw.a);
}

vec4 incomingLight(vec3 p, vec3 n) {
  float r = length(p.xz);
  float inner = 1.-smoothstep(243.,267.,r);
  float ceiling = max(abs(p.x)/18.,abs(p.z+21.)/39.);
  float hall = (1.-smoothstep(.86,1.,ceiling))*smoothstep(49.8,51.,p.y)*(1.-smoothstep(67.5,69.4,p.y));
  vec4 sampledField = vec4(0.);
  if (inner<1.) {
    vec3 cell = (p + n*vec3(5.4,1.85,5.4) - vec3(-1738.5,13.07,-1738.5))/vec3(19.,6.5,19.);
    vec4 farField = volumeAt(0.,cell,vec3(184.,6.,184.));
    sampledField += farField*(1.-inner)*(1.-smoothstep(1690.,1745.,r));
  }
  if (inner>0. && hall<1.) {
    vec3 cell = (p + n*1.62 - vec3(-267.5,12.65,-267.5))/vec3(5.,4.5,5.);
    sampledField += volumeAt(6.,cell,vec3(108.,15.,108.)) * inner*(1.-hall);
  }
  if (hall>0.) {
    vec3 cell = p + n*.49 - vec3(-18.5,50.54,-60.5);
    vec3 coord = clamp(cell,vec3(0.),vec3(37.,19.,79.)) + vec3(.5,.5,160.5);
    coord /= vec3(76.,40.,240.);
    vec4 raw = texture(hallLight,coord);
    if (duskLayer>.001) raw = mix(raw,texture(hallLight,coord+vec3(.5,0.,0.)),duskLayer);
    sampledField += vec4(raw.rgb*raw.rgb*.625*(1.-.974*nightLight),raw.a)*hall;
  }
  return sampledField;
}
`;

export const transport = `
  float density = (1.-smoothstep(1680.,1745.,length(vStone.xz)))*(1.-smoothstep(70.,84.,vStone.y));
  vec4 field = density > 0. ? incomingLight(vStone,f) : vec4(0.);
  // A wall sees the lit pavement below, while horizontal surfaces receive
  // more of their illumination from the sky. Avoid counting the old fill twice.
  float bounceWeight = 1. - max(f.y,0.)*.71;
  float skyAccess = mix(.57,1.,field.a);
  float ambient = mix(1.,skyAccess,density*(.78-.55*inHall));
  reflectedLight.indirectDiffuse *= ambient;
  reflectedLight.indirectSpecular *= mix(1.,ambient,.36);
  vec3 sampledField = field.rgb * (1.4+1.4*inHall)*density;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * sampledField * bounceWeight;
  reflectedLight.indirectSpecular += material.specularColor * sampledField * (.18+.55*metalnessFactor);
`;

// Broad highlights from the sanctuary and the lit aisle. Use the surface
// normal and view direction to show the sculpted ridges on each gilt casting.
export const galleryLight = `
  #ifdef METAL_CRAFT
  // The bronze sun is set into the dark screen behind the team. Its recessed
  // field receives less reflected light than the projecting gilt rays.
  if (craft==5. && abs(vStone.z+43.11)<.09 && length(vStone.xy-vec2(0.,61.8))<5.38) {
    vec3 oxide = mix(vec3(.23,.29,.34),vec3(.53,.5,.46),smoothstep(.14,.51,salt));
    reflectedLight.indirectSpecular *= oxide;
    reflectedLight.indirectDiffuse *= oxide;
  }
  if ((craft==6. || craft==5.) && abs(vStone.x)<6.65 &&
      abs(vStone.z+33.5)<8.5 && vStone.y>53.995 && vStone.y<68.2) {
    vec3 facet = inverseTransformDirection(normal,viewMatrix);
    vec3 ray = reflect(-normalize(toEye),facet);
    // Shape the diffuse vault return around the shoulders, brows, and muzzles.
    // The open end of the hall lies along +Z. Its tall, narrow reflection
    // spreads with the roughness of each casting and dies away after dusk.
    float sky = smoothstep(-.53,.74,dot(facet,vec3(-.48,.71,.51)));
    float access = .27+.73*alcoveAccess;
    float returnLight = (.34+.59*sky)*(.69+.31*access);
    reflectedLight.indirectSpecular *= returnLight;
    reflectedLight.indirectDiffuse *= returnLight;
    vec3 opening = normalize(-doorVec);
    vec2 slit = (ray.xy-opening.xy)*vec2(1.,.55);
    float width = .056+.37*roughnessFactor;
    float portico = max(ray.z,0.)*exp(-dot(slit,slit)/(width*width));
    vec3 glints = vec3(1.16,1.29,1.48)*portico*(1.-nightLight);
    // Second pair of hanging lamps. The warm oblique reflections use the
    // same odd-index lamp visibility as the hanging cups themselves.
    if (lampPhase>.001) {
      vec3 left = normalize(vec3(-6.85,62.2134,-34.5)-vStone);
      vec3 right = normalize(vec3(6.85,62.2134,-34.5)-vStone);
      float spread = mix(98.,12.,roughnessFactor);
      float lamps = pow(max(0.,dot(ray,left)),spread)*pendantReach.y
        + pow(max(0.,dot(ray,right)),spread)*pendantReach.w;
      glints += vec3(2.53,1.58,.81)*lamps*lampPhase;
    }
    reflectedLight.indirectSpecular += glints*material.specularColor*access;
  }
  #endif
  #ifndef HIPPODROME_SAND
  if (inHall>.01 && vStone.y < 60. && vStone.z < -2.) {
    float side = sign(vStone.x);
    float inside = 1. - smoothstep(.61,1.25,abs(abs(vStone.x)-7.59));
    float rear = (1.-smoothstep(.4,.94,abs(vStone.z+45.4)))*(1.-smoothstep(6.15,7.1,abs(vStone.x)));
    float alcove = max(inside,rear)*smoothstep(51.1,51.87,vStone.y)
      *(1.-smoothstep(58.64,59.1,vStone.y));
    if (alcove > .001) {
      vec3 facet = inverseTransformDirection(normal,viewMatrix);
      vec3 ray = reflect(-normalize(toEye),facet);
      vec3 key = normalize(mix(vec3(-side,.94,1.),vec3(.56,1.,-1.),rear));
      vec3 rim = normalize(mix(vec3(-.12*side,.32,-1.),vec3(-1.,.6,.13),rear));
      float lobe = pow(max(0.,dot(key,ray)),24.) + .56*pow(max(0.,dot(rim,ray)),17.);
      float nl = max(0.,dot(key,facet));
      vec3 warmth = mix(vec3(1.,.88,.66),vec3(1.,.68,.41),max(duskLayer,nightLight*.73));
      float carving = abs(fract((vStone.y-51.9)/2.471)-.5);
      alcove *= (.48+.68*alcoveAccess)*(1.-.29*smoothstep(.26,.5,carving));
      reflectedLight.indirectDiffuse += diffuseColor.rgb*warmth*alcove*(.018+.137*nl);
      reflectedLight.indirectSpecular *= 1.-.29*alcove*(1.-nl);
      reflectedLight.indirectSpecular += material.specularColor*alcove*warmth*(.014+.177*nl+1.84*lobe);
    }
  }
  #endif
`;
