import * as THREE from 'three';

// 同一批陶土供城內四坡頂和遠郊的簡化屋頂使用。R 是明暗、G 是窯色、BA 是切線方向的起伏。
const sheets = new WeakMap();

export function ceramicMap(mats, random) {
  if (!random) return sheets.get(mats) ?? null;
  const size = 512;
  const data = new Uint8Array(size * size * 4);
  // 保留原先每瓦與每像素各一次的亂數消耗，避免改變後續街屋樣式。
  const tones = Array.from({ length: 64 }, () => random(0, 1));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const base = (x + y * size) * 4;
      const tone = tones[(y >> 6) * 8 + (x >> 6)];
      const grit = random(-1, 1);
      const u = ((x % 64) + .5) / 64 - .5;
      const v = ((y % 64) + .5) / 64;
      const arc = u / (.139 - .019 * v + .004 * grit);
      const cap = Math.sqrt(Math.max(0, 1 - arc * arc));
      const seam = Math.max(0, 1 - Math.abs(Math.abs(arc) - 1) * 3);
      const lip = THREE.MathUtils.smoothstep(v + grit * .009, .86, 1);
      const toneScale = (.852 + .275 * tone) * (1 + .07 * grit);
      data[base] = Math.min(255, 169 * toneScale * (1 + .16 * cap - .57 * seam) * (1 - .56 * lip));
      data[base + 1] = 140 + 90 * (tone - .5) + 20 * grit - 25 * seam;
      data[base + 2] = 128 + (cap ? arc * 106 : -22 * u) + 6 * grit;
      data[base + 3] = 128 + 7 * grit + (v < .054 ? -73 : 6 - 30 * lip);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  Object.assign(texture, {
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4,
    generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    needsUpdate: true,
  });
  sheets.set(mats, texture);
  return texture;
}

// 由屋面實長與高差算坡長，板瓦寬 42 公分、外露長度 47 公分。高低細節共用同一尺度。
export function tileShader(shader, mats, eave) {
  const varyings = 'varying vec2 vTileUv; varying vec3 vTileAxis; varying vec3 vRidge;\n';
  shader.uniforms.claySheet = { value: ceramicMap(mats) };
  shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    bool broad = abs(normal.z) > abs(normal.x);
    vec3 across = broad ? vec3(sign(normal.z),0.,0.) : vec3(0.,0.,normal.x < 0. ? 1. : -1.);
    vec3 flank = mat3(instanceMatrix) * across;
    float span = length(flank);
    float run = broad ? length(instanceMatrix[2].xyz) : length(instanceMatrix[0].xyz);
    float drop = 1. - ${eave.toFixed(2)};
    float pitch = (position.y - ${eave.toFixed(2)}) / drop;
    float slope = drop * length(vec2(run*normal.y/max(.001,length(normal.xz)),length(instanceMatrix[1].xyz)));
    float along = dot(position,across);
    float taper = pitch * (.5 - (broad ? abs(position.x) : 0.));
    vTileAxis = normalize(mat3(modelViewMatrix) * flank);
    vRidge = vec3((vec2(.5+along,.5-along)-taper)*span,broad ? (1.-pitch)*slope : 100.);
    vec2 origin = floor(fract(instanceMatrix[3].xz * vec2(.716,.325)) * 8.);
    vTileUv = (vec2((.5+along)*span/.42,pitch*slope/.47)+origin)*.125;
  `);
  shader.fragmentShader = varyings + `
    uniform sampler2D claySheet;
    vec3 firedClay(vec4 clay) {
      float d = min(vRidge.x,min(vRidge.y,vRidge.z));
      float pixel = fwidth(d);
      float border = (1.-smoothstep(.082,.121+pixel,d))*(1.-smoothstep(.09,.44,pixel));
      float cap = 1.25-.69*smoothstep(.018,.12,d);
      vec3 hue = vec3(1.,.77+.43*clay.g,.67+.61*clay.g);
      vec2 footprint = fwidth(vTileUv)*8.;
      float nearTile = 1.-smoothstep(.26,.95,max(footprint.x,footprint.y));
      vec3 batch = fract(floor(vTileUv.xyx*8.) * vec3(.1047,.1371,.1189));
      batch += dot(batch,batch.yzx + 31.32);
      float firing = fract((batch.x+batch.y)*batch.z);
      return hue * mix(clay.r*1.56,cap,border) * (1.+(firing-.5)*.29*nearTile);
    }
  ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
    #include <normal_fragment_maps>
    normal = normalize(normal + surfaceSlope.x*vTileAxis + surfaceSlope.y*cross(normal,vTileAxis));
  `);
}
