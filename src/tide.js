import waterOptics from './waterOptics.js';
import { releaseStaticPixels } from './textureBudget.js';
import { meniscus } from './meniscus.js';
import { skyCoordinates } from './skyField.js';
import * as THREE from 'three';
import { breakwater, channelBed, landings } from './breakwater.js';
import { wake, wakeSurface } from './wake.js';
import { swellPhase, waveSurface } from './surf.js';

// The central 30 metres have closely spaced vertices for the camera at water level.
// Logarithmic spacing farther out keeps the horizon continuous without LOD seams.
export function surfaceGrid(mobile) {
  const half = mobile ? 68 : 122;
  const coords = [];
  const faces = [];
  const step = (i) => 3.8 * Math.sinh((i - half) * 5.7 / half)
    + 17000 * ((i - half) / half) ** 21;
  for (let j = 0; j <= half * 2; j += 1) {
    for (let i = 0; i <= half * 2; i += 1) {
      const a = coords.length / 3;
      coords.push(step(i), step(j), 0);
      const c = a + half * 2 + 1;
      if (i < half * 2 && j < half * 2) faces.push(a, a + 1, c, c, a + 1, c + 1);
    }
  }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
  grid.setIndex(faces);
  grid.computeVertexNormals();
  // 這張規則網格只由頂點著色器變形，與碰撞、海床高度、飛沫資料各自獨立。
  grid.computeBoundingSphere();
  grid.computeBoundingBox();
  function uploaded() {
    this.array = null;
  }
  grid.attributes.position.onUpload(uploaded);
  grid.attributes.normal.onUpload(uploaded);
  grid.index.onUpload(uploaded);
  return grid;
}

// Collect only solids that actually cross the waterline. Each pier, buttress
// and mooring post contributes to a local, filtered shoreline mask.
function intersections(scene) {
  const shapes = [];
  const matrix = new THREE.Matrix4();
  scene.children.forEach((mesh) => {
    if (!mesh.isInstancedMesh || mesh.userData.suburb) return;
    const { type } = mesh.geometry;
    const round = type === 'CylinderGeometry';
    if (!round && type !== 'BoxGeometry') return;
    const m = matrix.elements;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, matrix);
      if (Math.abs(m[13]) > Math.abs(m[5]) * .5 + .15 || Math.abs(m[5]) < .22) continue;
      const radius = Math.max(Math.hypot(m[0], m[2]), Math.hypot(m[8], m[10]));
      if (radius > 410 || radius < .06) continue;
      shapes.push({ m: m.slice(), radius, round });
    }
  });
  return shapes;
}

// 岬角旁同一條經線可能穿過岸線三次。以三角面和海平面的交線求最近距離，
// 讓淺灘和碎浪沿著回彎的海灣繞行。只需記錄影響水色的近岸範圍。
const coastRows = 192;
const coastOrigin = 5952;
const coastStep = 8;
const coastRange = 184;

function shoal(bank, a, b, size, seaSide) {
  const dx = (b.u - a.u) * 4;
  const dz = b.z - a.z;
  const f = 1 / Math.max(.00001, dx * dx + dz * dz);
  const left = Math.max(0, Math.ceil(Math.min(a.u, b.u) - coastRange * .25));
  const right = Math.min(size - 1, Math.max(a.u, b.u) + coastRange * .25);
  const first = Math.max(0, Math.ceil((Math.min(a.z, b.z) - coastOrigin - coastRange) / coastStep));
  const last = Math.min(coastRows - 1, (Math.max(a.z, b.z) - coastOrigin + coastRange) / coastStep);
  for (let j = first; j <= last; j += 1) {
    const z = coastOrigin + j * coastStep - a.z;
    for (let i = left; i <= right; i += 1) {
      const x = 4 * (i - a.u);
      const t = Math.max(0, Math.min(1, (x * dx + z * dz) * f));
      const d = (x - t * dx) ** 2 + (z - t * dz) ** 2;
      const k = j * size + i;
      if (d < Math.abs(bank[k])) bank[k] = (dx * z - dz * x) * seaSide < 0 ? -d : d;
    }
  }
}

// 首列記錄運河口所需的精確岸線。其餘各列沿南北方向記錄離岸距離。
export function seaEdge(terrain) {
  const size = 4096;
  const samples = new Float32Array(size);
  const bank = new Float32Array(size * coastRows).fill(coastRange ** 2);
  if (terrain) {
    const { position } = terrain.attributes;
    const ix = terrain.index.array;
    const crossing = (i, j) => {
      const y = position.getY(i);
      const t = y / (y - position.getY(j));
      const x = THREE.MathUtils.lerp(position.getX(i), position.getX(j), t);
      const z = THREE.MathUtils.lerp(position.getZ(i), position.getZ(j), t);
      return { u: x / 4 + (size - 1) / 2, z };
    };
    // 海口端塔的石臺比土坡伸得更遠。取樣前調整交線，防止水色在石臺外緣跳變。
    const apron = (p) => {
      const x = Math.abs((p.u - (size - 1) / 2) * 4);
      if (x >= 340) return p;
      const base = Math.sqrt(6350 ** 2 - x * x) + 9;
      const z = THREE.MathUtils.lerp(Math.max(base, p.z), p.z, THREE.MathUtils.smoothstep(x, 300, 340));
      return { u: p.u, z };
    };
    for (let i = 0; i < ix.length; i += 3) {
      if (position.getZ(ix[i]) < 5600) continue;
      let first;
      for (let j = 0; j < 3; j += 1) {
        const a = ix[i + j];
        const b = ix[i + (j + 1) % 3];
        if ((position.getY(a) > 0) === (position.getY(b) > 0)) continue;
        const p = crossing(a, b);
        if (!first) {
          first = p;
          continue;
        }
        // Use the dry vertex to orient each segment. Linear filtering
        // through zero preserves a narrow swash line even between atlas rows.
        const test = position.getY(a) > 0 ? a : b;
        const dx = position.getX(test) - 4 * (first.u - (size - 1) / 2);
        const dz = position.getZ(test) - first.z;
        const seaSide = (p.z - first.z) * dx - 4 * (p.u - first.u) * dz;
        shoal(bank, apron(first), apron(p), size, seaSide || 1);
        if (p.u === first.u) break;
        const lo = Math.max(0, Math.ceil(Math.min(first.u, p.u)));
        const hi = Math.min(size - 1, Math.max(first.u, p.u));
        for (let k = lo; k <= hi; k += 1) {
          const z = THREE.MathUtils.lerp(first.z, p.z, (k - first.u) / (p.u - first.u));
          samples[k] = Math.max(samples[k], z);
        }
        break;
      }
    }
  }
  const pixels = new Uint8Array(size * (1 + coastRows) * 2);
  samples.forEach((value, i) => {
    const z = Math.round(4 * (value || 6350));
    pixels[i * 2] = z >> 8;
    pixels[i * 2 + 1] = z & 255;
  });
  for (let i = 0; i < bank.length; i += 1) {
    const value = 32768 + Math.round(128 * Math.sign(bank[i]) * Math.sqrt(Math.abs(bank[i])));
    pixels[2 * (size + i)] = value >> 8;
    pixels[2 * (size + i) + 1] = value & 255;
  }
  const edge = new THREE.DataTexture(pixels, size, 1 + coastRows, THREE.RGFormat);
  edge.magFilter = THREE.LinearFilter;
  edge.minFilter = THREE.LinearFilter;
  releaseStaticPixels(edge);
  edge.needsUpdate = true;
  return edge;
}

export function shoreMap(scene, mobile) {
  const map = document.createElement('canvas');
  const px = mobile ? 512 : 1024;
  const scale = px / 160;
  map.width = px;
  map.height = px;
  const ctx = map.getContext('2d', { alpha: false });
  const tex = new THREE.CanvasTexture(map);
  tex.flipY = false;
  const center = new THREE.Vector2(1e5, 1e5);
  let shapes;
  function update({ x, y, z }) {
    if (y > 70 || (Math.abs(x - center.x) < 26 && Math.abs(z - center.y) < 26)) return;
    center.set(x, z);
    ctx.resetTransform();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#fff';
    // 卸貨臺使用切角石材，不在方柱或圓柱實例內。用同一份基腳尺寸補進岸線遮罩。
    if (Math.abs(x) < 109 && z > 1290) {
      for (const { side, edge, z: centerZ, length } of landings) {
        if (Math.abs(centerZ - z) > 80 + length / 2) continue;
        ctx.fillRect((side * edge - x + 80) * scale, (centerZ - length / 2 - z + 80) * scale,
          side * (25 - edge) * scale, length * scale);
      }
    }
    shapes.forEach(({ m, radius, round }) => {
      if (Math.max(Math.abs(m[12] - x), Math.abs(m[14] - z)) > 81 + radius) return;
      ctx.setTransform(m[0] * scale, m[2] * scale, m[8] * scale, m[10] * scale,
        (m[12] - x + 80) * scale, (m[14] - z + 80) * scale);
      if (round) {
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(-.5, -.5, 1, 1);
    });
    tex.needsUpdate = true;
  }
  function prepare() {
    shapes = intersections(scene);
  }
  return { update, center, tex, prepare };
}

export const swell = `
${swellPhase}
varying vec3 waveFront;
varying vec4 seaScreen;
${waveSurface}
void main() {
  vec2 p = vec2(position.x,-position.y) + floor(cameraPosition.xz*4.)*.25;
  vec3 offset;
  vec2 gradient;
  waveSurface(p,offset,gradient);
  waveFront = vec3(gradient,offset.y);
  worldPosition = vec4(vec3(p.x,0.,p.y) + offset,1.);
  mirrorCoord = textureMatrix * vec4(worldPosition.x,0.,worldPosition.z,1.);
  vec4 mvPosition = viewMatrix * worldPosition;
  seaScreen = projectionMatrix * mvPosition;
`;

export const littoral = `
${meniscus}
${swellPhase}
uniform bool sprayActive;
uniform bool fieldActive;
uniform sampler2D dropField;
uniform vec4 field;
uniform vec4 vessels[8];
uniform vec4 vesselForms[8];
uniform vec4 oarLines[16];
uniform vec4 berth;
uniform sampler2D below;
uniform float belowFrame;
uniform float clarity;
varying vec4 seaScreen;
uniform float wakeLimit;
uniform sampler2D distantSky;
uniform sampler2D shoreTex;
uniform sampler2D seaEdge;
uniform vec2 shoreOrigin;
uniform float nightLight;
uniform float afterDark;
uniform vec4 harborSources[16];
uniform int harborCount;
uniform float keyPower;
uniform bool mirrorsEnabled;
varying vec3 waveFront;
float frothCell(vec2 v) {
  vec3 p = fract(v.xyx * vec3(.1031,.1030,.0973));
  p += dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float foamField(vec2 p) {
  vec2 v = floor(p);
  vec2 f = fract(p);
  f = f*f*(3.-2.*f);
  vec2 h = vec2(1.,0.);
  return mix(mix(frothCell(v),frothCell(v+h),f.x),
    mix(frothCell(v+h.yx),frothCell(v+1.),f.x),f.y);
}
${skyCoordinates}
${waterOptics}
`;

export const lagoon = `
  vec2 p = worldPosition.xz;
  vec3 view = eye-worldPosition.xyz;
  float d = length(view);
  vec3 v = view / d;
  float r = length(p);
  float shore = min(min(abs(r-250.),abs(r-350.)),min(min(abs(r-550.),abs(r-750.)),min(abs(r-1050.),abs(r-1350.))));
  float width = abs(p.x);
  // 港牆在這裡有開口。岸距沿兩個轉角連續，水色與接觸白沫不再橫切航道。
  if (p.y > 1240. && width < 25.) {
    float end = max(0.,max(1350.-p.y,p.y-6363.7));
    shore = length(vec2(25.-width,end));
  }
  float beach = 1000.;
  float masonry = .0;
  float sheltering = .0;
  if(p.y > 5700. && abs(p.x)<8192.){
    bool mouth = abs(p.x) < 110.;
    float row = mouth ? .5 : 1.5 + clamp((p.y-${coastOrigin}.)/${coastStep}.,.0,${coastRows - 1}.);
    vec2 encoded = texture2D(seaEdge,vec2(p.x/16384.+.5,row/${coastRows + 1}.)).rg;
    float code = dot(encoded,vec2(256.,1.))*255.;
    beach = abs(code-32768.)/128.;
    if (mouth) {
      // 出海口石臺延伸至水線，兩座端塔之間保留深色的航道。
      float apron = sqrt(max(0.,6350.*6350.-p.x*p.x))+9.;
      beach = length(vec2(max(25.-width,0.),p.y-max(code*.25,apron)));
      vec2 tower = max(abs(vec2(width-38.6,p.y-6349.7))-vec2(13.5,14.),vec2(0.));
      if (p.y > 6335.) beach = min(beach,length(tower));
    }
    if (p.y > 6260. && p.y < 6610. && width < 290.) {
      vec2 delta = vec2(width-${breakwater.centerX.toFixed(2)},p.y-${breakwater.headZ.toFixed(2)});
      vec2 edge = vec2(abs(delta.x)-${breakwater.width / 2},
        max(${breakwater.fromZ.toFixed(2)}-p.y,p.y-${breakwater.toZ.toFixed(2)}));
      float jetty = min(length(max(vec2(0.),edge)),max(0.,length(delta)-${breakwater.radius.toFixed(2)}));
      masonry = 1.-smoothstep(-7.,12.,jetty-beach);
      beach = min(beach,jetty);
      sheltering = (1.-smoothstep(-15.,18.,delta.x))*(1.-smoothstep(-14.,69.,delta.y))
        * smoothstep(6260.,6360.,p.y);
    }
    float exposed = max(smoothstep(6363.7,6430.,p.y),smoothstep(25.,36.,width));
    shore = min(shore,beach*mix(1.,.55,exposed));
  }
  float channel = smoothstep(1292.,1395.,p.y)*(1.-smoothstep(6350.,6410.,p.y))
    * (1.-smoothstep(22.,26.,width));
  // 港外長流和岸邊淺灘使用同一組水紋。扭曲量由世界座標和離岸距離決定，
  // 鏡頭從高空降至水線時，深色水帶不會跟著鏡頭滑移。
  float current = smoothstep(6350.,6720.,p.y);
  float ocean = smoothstep(5970.,6350.,p.y)*smoothstep(17.,95.,shore);
  vec2 drift = vec2(0.);
  float mixing = .5;
  if (current > .0 || ocean > .0) {
    vec2 rotated = mat2(.918,.397,-.397,.918)*p;
    vec2 stream = vec2(foamField(rotated*.00098),
      foamField(rotated.yx*.00163+vec2(16.3,9.5)))-.5;
    vec2 curl = sin(rotated.yx*vec2(.00291,.00363)+stream*4.8);
    drift = current*(stream*421.+curl*113.);
    mixing = clamp(.51+.57*stream.x-.49*stream.y+.13*curl.x-.073*curl.y,.0,1.);
  }
  // Bend long crests across the fetch. Keep the wind field tied to the
  // coast, so a high-resolution photograph cannot reveal the repeating
  // square of the wave spectrum. The three bands cross at different angles.
  vec2 gustPhase = mat2(.0131,-.0097,.0211,.0184)*p + vec2(.021,-.037)*time;
  vec2 bankWind = 9.6*sin(gustPhase) + 4.8*sin(gustPhase.yx*1.63+p*.007);
  vec2 gust = texture2D(normalSampler,(p+bankWind+.38*drift)/108.+vec2(-.00092,.00121)*time).rg-.5;
  // 城內的狹長風帶受岸牆遮蔽。接近外海時，波紋從堤口逐漸展開。
  vec2 flow = p + gust*.082;
  flow.y -= channel*.36*sin(time*.27+p.y*.008);
  vec2 chop = texture2D(normalSampler,flow/4.6 + vec2(-.021,.014)*time).xy-.5;
  vec2 n = texture2D(normalSampler,flow.yx/vec2(12.,8.)+vec2(.019,-.01)*time).yx-.5;
  vec2 crossSea = mat2(.968,-.251,.251,.968)*(p-.24*drift.yx-.61*bankWind.yx);
  vec2 rollers = mat2(.823,.568,-.568,.823)*(p.yx+.32*drift+.87*bankWind);
  n += (texture2D(normalSampler, crossSea/39. + vec2(-.007,.004)*time).xy-.5)*.85;
  n += (texture2D(normalSampler, rollers/83. + vec2(.004,-.002)*time).yx-.5)*.67;
  n += .57*chop + .49*gust;
  // 水紋小於像素的部分轉為較寬的反光，避免逆光處在高空形成規則亮點。
  float pixel = max(length(dFdx(p)),length(dFdy(p)));
  float unresolved = smoothstep(.37,6.,pixel);
  // Broaden the highlight when a pixel covers many overlapping wavelets.
  // Retain wind streaks instead of sampling the wave grid from the air.
  float fetchVariation = .0;
  if (unresolved > .001) {
    vec2 wind = mat2(.82,.572,-.572,.82)*(p + .12*drift);
    float windPatch = mirrorsEnabled ? foamField(wind*vec2(.0028,.0071) - time*vec2(.0011,.0024)) : .5;
    n *= 1. - unresolved*(.65-.34*windPatch);
    // Once individual crests are subpixel, wind still changes the spread
    // of reflected skylight. Fade each band before its footprint aliases.
    fetchVariation = ocean*unresolved*((windPatch-.5)*(1.-smoothstep(32.,135.,pixel))
      + .61*(mixing-.5)*(1.-smoothstep(195.,580.,pixel)));
  }
  vec2 slope = n*(.183 + .071*gust.x)*(1.-.24*unresolved) + waveFront.xy;
  // 近處由頂點帶動湧浪。網格不再解析浪峰時，接續同一波相和振幅的法線，
  // 再依像素覆蓋範圍漸隱，避免出海後一段距離外的浪突然變成平鏡。
  if (p.y > 6060. && pixel < 7.) {
    float farWave = smoothstep(29.,92.,length(p-eye.xz))*(1.-smoothstep(1.2,7.,pixel));
    float lee = smoothstep(6060.,6300.,p.y)
      * max(smoothstep(6420.,6505.,p.y),smoothstep(140.,166.,abs(p.x)));
    float phase = incoming(p,time);
    float amp = farWave*lee*(.087+.192*packet(p,time));
    slope += vec2(.116,.359)*amp*sin(phase)*(1.+.64*cos(phase));
  }
  slope *= 1.-.17*sheltering;
  slope.x *= 1.-channel*(.24+.29*gust.y);
  // 貼近水面時才分得清細小風紋。讓風面和背風處的倒影有不同的清晰度。
  if (pixel < .026 && d < 22.) {
    vec2 ripple = (p+gust*.029)*.82+vec2(-.084,.065)*time;
    vec2 film = textureLod(normalSampler,ripple,max(0.,log2(pixel*420.+.001))).rg-.5;
    float calm = smoothstep(-.28,.32,gust.y+.28*waveFront.x+.18*n.x);
    slope += film*mix(.014,.047,calm)*(1.-smoothstep(.005,.026,pixel))*(1.-smoothstep(12.,22.,d));
  }
  vec4 landing = vec4(0.);
  float closeSpray = .0;
  if (sprayActive && masonry>.0 && beach<3. && d<12. && pixel<.015) {
    closeSpray = masonry*(1.-smoothstep(1.6,3.,beach))*(1.-smoothstep(5.,12.,d))
      *(1.-smoothstep(.004,.015,pixel))*smoothstep(.31,.70,eye.y);
    if (fieldActive) {
      // This is the displaced position on the water, in the same space
      // as the solved intersections. Keep the contact point fixed while
      // letting the current bend ripples as they leave the cavity.
      vec2 local = p-field.xy;
      float weight = (1.-smoothstep(3.18,3.72,max(abs(local.x),abs(local.y))))
        * (1.-smoothstep(5.,9.,eye.y)) * closeSpray;
      vec4 ripple = textureLod(dropField,.5+local*field.z,0.);
      vec2 drift = (.011*n+.005*gust+.003*chop)*(1.-smoothstep(.0,.2,ripple.w));
      vec2 displaced = textureLod(dropField,.5+(local+drift)*field.z,0.).xy;
      landing = weight*vec4(displaced,ripple.zw);
      slope += landing.xy*inversesqrt(1.+5.*dot(landing.xy,landing.xy));
    }
  }
  ${wakeSurface}
  vec3 N = normalize(vec3(slope.x,1.,slope.y));
  vec3 ray = reflect(-v,N);
  float facing = clamp(dot(v,N),0.,1.);
  float fresnel = .022 + .968*pow(1.-facing,5.);
  float seaRoughness = mix(.045,.117,ocean)+.034*unresolved+.032*gust.y+.089*fetchVariation;
  fresnel *= mix(1.,waveVisibility(v.y,seaRoughness),smoothstep(5.,49.,d));
  fresnel *= 1.-.21*fetchVariation*smoothstep(.41,.86,1.-facing);
  vec3 reflected = textureLod(distantSky,skyUV(ray),.38+1.56*unresolved).rgb;
  if (!mirrorsEnabled && eye.y < 260. && (r < 1350. || channel > .0)) {
    reflected = shelter(reflected,p,r,ray,sunDirection,nightLight);
  }
  if(mirrorsEnabled && eye.y < 260.){
    vec2 uv = mirrorCoord.xy / mirrorCoord.w;
    vec2 distortion = (viewMatrix*vec4(slope.x,0.,slope.y,0.)).xy;
    distortion.y -= dot(slope, v.xz)*.87;
    uv += distortion * vec2(.178,.395) * (.69 + .46/(1.+.034*d));
    float edge = max(abs(uv.x-.5), abs(uv.y-.5));
    float valid = (1.-smoothstep(.489,.537,edge))*(1.-smoothstep(127.,260.,eye.y));
    reflected = mix(reflected,texture2D(mirrorSampler,clamp(uv,.001,.999)).rgb,valid);
  }

  // 將天然沙灘與開鑿的深港分開。環壕與航道的垂直石岸之下仍有九公尺水深，
  // 不能沿整圈岸牆都套用淺灘。港口石臺以外再逐漸回到自然陸棚。
  vec3 path = refract(-v,N,.7502);
  // 流速會在岸邊下降，但水深必須保留到兩邊的石牆。
  float cut = smoothstep(1300.,1350.,p.y)*(1.-smoothstep(6364.,6410.,p.y))
    *(1.-smoothstep(25.,29.,width));
  float enclosed = max(1.-smoothstep(1350.,1375.,r),cut);
  float apron = (1.-smoothstep(255.,340.,width))*smoothstep(6240.,6340.,p.y)
    *(1.-smoothstep(6364.,6420.,p.y));
  float quay = max(enclosed,apron);
  float bank = max(.0,1.-shore/${channelBed.bankWidth.toFixed(1)});
  float trough = max(.0,1.-abs(p.x-${channelBed.bend}*sin(p.y*${channelBed.frequency}))/${channelBed.halfRun.toFixed(1)});
  float dredged = ${channelBed.depth} + ${channelBed.scour}*trough*trough*cut - ${channelBed.bankRise}*bank*bank;
  float vertical = max(.51,-path.y);
  vec2 bed = p + path.xz*mix(min(6.,1.7+.17*shore),dredged,quay)/vertical;
  // 沙洲固定在海床。遠望環港時，風浪法線中的規則交叉波不應變成海床的棋盤格。
  // 用兩層沿不同方向沉積的細砂取代低頻波紋，並讓較大的沙洲控制細砂的流向。
  vec2 curlUV = mat2(.915,.403,-.403,.915) * bed * .0068;
  vec2 banks = vec2(0.);
  if (mirrorsEnabled) {
    banks = vec2(foamField(curlUV),foamField(curlUV.yx*.57+vec2(1.82,16.9)))-.5;
  }
  bed += banks * vec2(51.,42.) * (1.-channel*.71);
  vec2 eddy = texture2D(normalSampler,(bed+drift)/1780.+.00013*time*(1.-quay)).rg-.5;
  float lagoonView = smoothstep(100.,490.,d)*(1.-smoothstep(1350.,1490.,r));
  vec2 sediment = vec2(0.);
  if (lagoonView > .0) {
    vec2 bend = sin(mat2(.027,-.019,.016,.033)*bed + 3.1*banks.yx);
    vec2 tidal = bed + 13.*bend + 32.*banks.yx;
    sediment.x = foamField(mat2(.0083,.0131,-.0149,.0074)*tidal)-.5;
    sediment.y = foamField(mat2(.023,-.012,.014,.031)*tidal + sediment.x*1.7)-.5;
    sediment *= .7;
    eddy = mix(eddy,.46*sediment+.13*sediment.yx,.91*lagoonView);
    banks *= 1.-.23*lagoonView;
  }
  vec2 silt = texture2D(normalSampler,(bed+vec2(drift.y,-drift.x)*.48)/489.+eddy*.038).rg;
  silt = mix(silt,.5+.53*sediment.yx-.21*sediment,.61*lagoonView);
  float shelf = texture2D(normalSampler,(bed+eddy*23.-.23*drift)/159.+silt*.037).r;
  float sand = clamp(.51*silt.x+.28*shelf+.25*silt.y+.34*eddy.y,0.,1.);
  float bar = smoothstep(-.16,.32,banks.x+ .45*banks.y+.28*eddy.x+.14*(silt.x-.5));
  bar = mix(bar,.29,.30*lagoonView);
  float rim = (1.-smoothstep(33.,137.,shore))*(1.-channel);
  float deposit = .46*bar*rim*smoothstep(2.,22.,shore);
  float shelfDepth = (1.-deposit)*(1.65+min(15.,shore*.161))*(1.27-.59*sand-.37*eddy.x);
  shelfDepth *= 1.+ocean*(.67-.43*mixing);
  float depth = mix(shelfDepth,dredged+.86*(.5-sand),quay)/vertical;
  // 裸露砂帶與深色海草斑順著沙洲交錯。讓沙色來自底層透光而非岸距色帶。
  float clearSand = smoothstep(.19,.79,.41*bar+.54*sand+.24*silt.y-.17*trough*channel);
  vec3 extinction = mix(vec3(.53,.17,.14),vec3(.36,.116,.121),quay*clearSand);
  vec3 transmit = exp(-depth*extinction);
  float caustic = texture2D(normalSampler,bed/8.+n*.021+time*.0042).g;
  float caustic2 = texture2D(normalSampler,bed.yx/12.+n.yx*.035-time*.006).g;
  float lace = pow(max(0.,1.-abs(caustic-caustic2)),10.);
  vec3 bottom = mix(vec3(.033,.127,.096),vec3(.327,.438,.287),sand);
  bottom *= .51 + .39*shelf + .29*silt.y + .4*lace*exp(-depth*.2);
  vec3 volume = mix(vec3(.001,.019,.046),vec3(.003,.075,.096),clamp(.55+silt.x*.62+eddy.y-.43,0.,1.));
  vec3 swellTint = mix(vec3(.001,.024,.052),vec3(.002,.069,.095),mixing);
  volume = mix(volume,swellTint,.59*ocean);
  volume *= mix(vec3(.75,.87,1.01),vec3(1.03,1.13,1.02),bar);
  bottom = mix(bottom,vec3(.084,.366,.294)*(.71+.5*sand),deposit);
  bottom *= mix(vec3(1.),mix(vec3(.25,.41,.29),vec3(1.12,1.13,1.),clearSand),quay);
  // 岸牆截掉水下半球的一部分漫射天光。直射光則依折射後的方向，
  // 向背陽岸外延伸柔和的水底陰影。已折射的真實物體另有自身的陰影。
  float skyAccess = 1.-.52*quay*(1.-shore*inversesqrt(shore*shore+dredged*dredged));
  bottom *= skyAccess;
  #ifdef USE_SHADOWMAP
    if (enclosed>.0 && shore<32.) {
      float middle = r < 350. ? 300. : (r < 750. ? 650. : 1200.);
      vec2 radial = p*sign(r-middle)/max(1.,r);
      vec2 wall = mix(radial,vec2(sign(p.x),0.),cut);
      float solarSlope = .7502*dot(wall,sunDirection.xz)*inversesqrt(.4372+.5628*sunDirection.y*sunDirection.y);
      float inset = dredged*dot(path.xz,wall)/vertical;
      float margin = shore-inset-dredged*max(.0,solarSlope);
      float footprint = 2.+min(2.,pixel);
      float blocked = (1.-smoothstep(-footprint,footprint,margin))*(1.-smoothstep(24.,32.,shore));
      bottom *= 1.-.71*blocked*enclosed*keyPower;
    }
  #endif
  vec3 base = mix(volume,bottom,transmit);
  float bent = 0.;
  // 同一組魚群、浮動的海草和岸下石腳透過水面可見。細波只折射最後一小段光路。
  if (clarity > .001 && d < 34.) {
    vec2 image = seaScreen.xy / seaScreen.w * (.5*belowFrame) + .5;
    vec2 bend = (viewMatrix*vec4(slope.x,0.,slope.y,0.)).xy;
    bend.y -= dot(slope,v.xz)*.72;
    // 貼水的槳葉與船殼在交界處幾乎沒有光程，扭曲量要比海床小。
    float pathScale = mix(.52,1.,smoothstep(.011,.058,texture2D(below,image).a));
    bend += .048*chop*(1.-smoothstep(2.,11.,d));
    image -= bend*mix(.077,.028,smoothstep(1.,18.,d))*smoothstep(.12,.63,eye.y)*pathScale;
    vec4 seabed = texture2D(below,clamp(image,.001,.999));
    float travel = 24.*seabed.a;
    float windowEdge = max(abs(image.x-.5),abs(image.y-.5));
    float reach = mirrorsEnabled ? 34. : 22.;
    float weight = clarity*(1.-smoothstep(.46,.50,windowEdge))*(1.-smoothstep(reach*.53,reach,d));
    weight *= smoothstep(0.,.09,travel)*smoothstep(.068,.35,v.y);
    vec3 attenuation = exp(-travel*mix(vec3(.22,.106,.089),vec3(.35,.135,.126),smoothstep(.15,.83,eye.y)));
    vec3 underside = mix(volume*1.2,seabed.rgb*1.17,attenuation);
    bent = weight*.93;
    base = mix(base,underside,bent);
  }
  float shade = getShadowMask();
  // Low-frequency hemispherical light reaches the shelf even in shade.
  // Use the same sky as the reflected horizon to avoid luminous turquoise
  // sand after sunset. Actual refracted geometry already receives lights.
  vec3 dome = textureLod(distantSky,vec2(.5,.6),7.).rgb;
  vec3 skyFill = min(vec3(1.),sqrt(max(dome,vec3(.0))*vec3(1.97,1.74,1.35)));
  vec3 seaLight = vec3(.14,.17,.21)+.44*skyFill+keyPower*sunColor*.49;
  base *= mix(seaLight,vec3(1.),bent*.83);
  base *= (.74 + .58*max(0.,dot(N,sunDirection))) * (1.+.47*waveFront.z+(.42-.21*ocean)*eddy.y);
  base += vec3(.001,.026,.029)*max(0.,waveFront.z*5. + .27*n.y);
  float shoreAO = 1.-.46*exp(-shore*.39);
  // 水底繪製時已依魚群、海草與海床的深度套用船影。只讓水面散射部分
  // 接收波峰的陰影，避免同一片帆在海床與鏡頭前各留下一道黑帶。
  float irradiance = mix(.23+.77*shade, .96+.04*shade, bent);
  vec3 rgb = mix(base*irradiance*shoreAO, reflected, fresnel);
  float halfDot = max(0.,dot(normalize(sunDirection+v),N));
  float rough = .041 + .057*smoothstep(9.,260.,d)+.032*unresolved+.032*wakeBubbles+.057*fetchVariation;
  float alpha2 = rough*rough;
  float denom = 1. - (1.-alpha2)*halfDot*halfDot;
  float sheen = alpha2/(3.14159*denom*denom);
  float sun = min(16.,sheen*(.027+.21*pow(1.-facing,4.)));
  float transmissionSun = textureLod(distantSky,skyUV(sunDirection),1.).a;
  float disk = mix(sqrt(keyPower),keyPower,nightLight);
  vec3 glint = sunColor*(1.36*disk*sun*shade*(.37+.63*transmissionSun));

  // Breaking water sticks to real solids. Broad wakes and the thin meniscus
  // sample different mip levels, with wave fronts revealing intermittent foam.
  float closeUp = (1.-smoothstep(36.,66.,d))*(1.-smoothstep(69.,79.,max(abs(p.x-shoreOrigin.x),abs(p.y-shoreOrigin.y))));
  float white = 0.;
  if (beach < 58.) {
    float wash = foamField(p*.067+vec2(-.031,.062)*time);
    float exposed = smoothstep(23.,39.,abs(p.x))*(1.-.78*sheltering);
    float reach = (1.-smoothstep(2.,48.,beach))*exposed;
    float fringe = .57*chop.y+.33*n.y+.29*gust.x;
    float phase = incoming(p,time);
    float energy = packet(p,time);
    // Shore-following waves slow on the shallows. At a vertical wall the
    // impact travels obliquely, then the reflected front moves back out.
    float run = beach*.35+time*1.43+2.73*wash+1.11*eddy.y+.12*sin(p.x*.22);
    // 海門兩旁的石臺直接接深水，沿用防波堤的迎浪及反彈。
    // 到石牆盡頭才過渡為沙灘上的長捲浪，避免沿深港畫出平行白帶。
    float seaWall = max(masonry,apron);
    float front = mix(cos(run),cos(phase),seaWall);
    float backwash = cos(phase-.88*beach-.66+1.46*(wash-.5)+1.4*gust.x);
    float bounce = smoothstep(.37,1.06,backwash+fringe)*exp(-.34*beach);
    // 破波隨沙脊曲折，斜向的浪組會將整條捲浪分成幾段再向兩側展開。
    // 用已過濾的坡度與浪組包絡，避免在遠處形成白色等距線。
    float launch = smoothstep(.23,.79,energy+.24*n.y-.37*gust.x+.13*chop.x);
    float shoal = smoothstep(.41,1.08,front+fringe)*mix(.13+1.12*launch,1.,seaWall);
    float collision = (1.-smoothstep(.17,2.1+2.6*energy,beach))
      * (.11+.89*smoothstep(-.28,.91,cos(phase-.57)+fringe));
    float surge = mix(.06+.84*shoal+.84*exp(-.41*beach),
      collision+.73*bounce+.41*shoal*(1.-smoothstep(.0,17.,beach)),seaWall);
    float foam = smoothstep(.12,.72,wash+.33*gust.y+.26*n.x);
    float froth = reach*surge*(.28+.72*foam)*(.61+.57*energy);
    if (mirrorsEnabled && pixel < .65 && froth > .004) {
      // Porous sheets open into detached streaks. Only evaluate the two
      // finer fields where a pixel resolves them, including at grazing views.
      vec2 sheet = p+vec2(-.081,.22)*time+.37*n+.53*gust;
      vec2 arc = mat2(.86,.51,-.51,.86)*sheet;
      float fold = foamField(arc*vec2(.43,.94));
      float weave = foamField(arc.yx*vec2(2.31,1.46)-.082*time);
      float holes = abs(.58*fold+.42*weave-.51+.11*chop.x);
      float skin = 1.-smoothstep(.017,.098+.052*froth,holes);
      float porous = .085+1.03*skin+.38*weave;
      if (pixel<.22) {
        float grain = textureLod(normalSampler,sheet*.31,max(.0,log2(159.*pixel+.001))).a;
        porous *= mix(.43+1.36*grain,1.,smoothstep(.045,.22,pixel));
      }
      froth *= mix(porous,1.,smoothstep(.10,.65,pixel));
    }
    white = froth/(.87+.87*froth);
    // Suspended air under the broken front softens the transition to clear water.
    rgb = mix(rgb,vec3(.091,.298,.278)*seaLight*(.39+.61*shade),
      reach*.35*clamp(surge+.41*bounce,.0,1.));
  }
  if (mirrorsEnabled && current>.01 && pixel<4.) {
    // Wind tears just the tallest peaks, never painting a continuous line.
    float front = cos(incoming(p,time));
    float cap = smoothstep(1.49,1.86,front+packet(p,time)+.41*n.x+.31*gust.x);
    float spray = smoothstep(.017,.33,.37*chop.x+.51*gust.y+.52*n.y);
    white = max(white,.67*cap*spray*current*(1.-sheltering)*(1.-smoothstep(.87,4.,pixel)));
  }
  if (closeUp > .001) {
    vec2 qu = (p-shoreOrigin)/160.+.5;
    vec2 dv = (.19*chop + .37*gust + .14*n)/160.;
    float rim = max(textureLod(shoreTex,qu+dv,1.4).r, textureLod(shoreTex,qu,.5).r);
    float crest = textureLod(shoreTex,qu+dv,2.79).r;
    float wake = textureLod(shoreTex,qu,3.92).r;
    float contact = max(exp(-shore*2.3),rim*2.47);
    float energy = contact + .89*wake + .67*crest + .39*exp(-shore*.72);
    float froth = texture2D(normalSampler,p/2.71+time*.014+n*.053).x;
    float bubbles = texture2D(normalSampler,p/1.45-time*.016+n*.08).g;
    float rimFoam = smoothstep(.47,1.01,energy*(.58+.75*froth+1.57*waveFront.z)+.44*chop.y+.21*bubbles);
    // Water slaps the pilings in short uneven sets, leaving clear gaps.
    float impact = 1.57*waveFront.z+.26*gust.y+.17*n.x+.24*(bubbles-.5);
    float surge = sin(dot(p,vec2(.83,-1.31))+time*1.21+1.85*gust.x+.62*n.y);
    float slap = smoothstep(-.13,.28,impact+.14*surge+.37*(froth-.5));
    rimFoam *= (.047+.89*slap)*(.68+.50*froth);
    white = max(white,rimFoam*clamp(.16+froth*.59+bubbles*.48,.1,.97)*closeUp);
    rgb *= 1.-.55*wake*closeUp;
    // 繫泊時沒有尾跡。用船型在水線的水平剖面估計陰影、被打斷的波光和細碎的泡沫。
    vec2 fromHull = p-berth.xy;
    if (dot(fromHull,fromHull)<145.) {
      float station = abs(dot(fromHull,berth.zw)) / 7.92;
      float beam = 1.05 * pow(max(.001,1.-station*station),.665);
      float across = abs(dot(fromHull,vec2(berth.w,-berth.z)));
      float gap = length(max(vec2(across-beam,7.92*(station-1.)),vec2(0.)));
      float swell = .055*chop.x+.069*n.y+.33*waveFront.z;
      float ring = 1.-smoothstep(.015,.127,gap+swell);
      float drift = 1.-smoothstep(.12,.49,gap+swell-.07*froth);
      float tips = smoothstep(.43,.68,.56*froth+.44*bubbles+.16*n.x+.7*waveFront.z);
      rgb *= 1.-.57*exp(-gap*1.35)*closeUp;
      white = max(white,(.47*ring+.32*drift*tips)*(.08+.81*tips)*closeUp);
    }
  }
  ${wake}
  // 沿岸和船尾的白沫由一層破開的厚泡和散在邊緣的小氣泡組成。
  // 顯式取樣細節等級，分支邊界不依賴相鄰像素是否也有白沫。
  float frothLight = 1.;
  if (white > .012 && pixel < .016 && d < 22.) {
    float detail = (1.-smoothstep(.003,.016,pixel))*(1.-smoothstep(12.,22.,d));
    vec2 drift = p + .026*gust + .014*n + vec2(-.078,.054)*time;
    float lod = max(0.,log2(pixel*478.+.001));
    float skin = textureLod(normalSampler,drift*.93,lod).a;
    vec2 swash = mat2(.80,.60,-.60,.80)*drift;
    float fine = textureLod(normalSampler,swash*2.09-.068*time,lod+1.17).a;
    float bubbles = .67*skin+.33*fine;
    float sheet = smoothstep(.21,.86,white);
    float tint = mix(-.45,.32,sheet)+1.58*bubbles;
    // Surface bubbles collect on stretched filaments. As a sheet thins,
    // leave open patches of clear water instead of a uniform bubble film.
    float thin = 1.-smoothstep(.17,.61,white);
    float film = 1.;
    if (mirrorsEnabled && thin>.001 && masonry>.0) {
      vec2 spiral = mat2(.57,-.82,.82,.57)*(drift+.19*gust+.042*n);
      float gap = abs(foamField(spiral*vec2(2.1,3.7))-.5+.13*chop.y);
      float ribbon = 1.-smoothstep(.039,.142+.13*white,gap);
      float cells = textureLod(normalSampler,spiral*.43,max(.0,lod-1.1)).a;
      film = mix(1.,smoothstep(.27,.78,.45*ribbon+.57*cells+.22*bubbles),thin*masonry);
    }
    white = mix(white,min(1.,white*clamp(tint,.068,1.59)*film),detail);
    if (closeSpray>.001) {
      // Stretched rafts break into aerated edges. Keep reflections in the
      // thinner centres and shade the raised, sun-facing rim of the foam.
      vec2 curl = drift-vec2(sign(p.x)*.23,.11)*sin(incoming(p,time)-1.28*beach);
      vec4 foamSkin = textureLod(normalSampler,(curl+.08*gust)*.38,max(0.,lod-1.3));
      float edge = smoothstep(.23,.61,.54*foamSkin.a+.33*skin+.23*fine);
      float rim = 1.-abs(2.*edge-1.);
      float holes = 1.-smoothstep(.03,.5,edge+.34*fine);
      white *= 1.-closeSpray*(.67*holes+.17*(1.-edge));
      frothLight += closeSpray*(.13*rim-.17*(1.-edge)
        +.34*dot(foamSkin.rg-.5,sunDirection.xz));
    }
  }
  // Air entrainment and a broken rim of short-lived spray are lit
  // with the water, even where many droplets land in the same trough.
  white = mix(white,1.,1.-exp(-.58*landing.z-.24*landing.w));
  vec3 diffuseFoam = vec3(.84,.935,.918)*(.053+.28*skyFill
    + .77*shade*keyPower*sunColor*(.62+.38*max(.0,dot(N,sunDirection))));
  rgb = mix(rgb,diffuseFoam*frothLight,white);
  // 鏡面已經渲染了當晚的天色、月光和窗火，只需壓低水下漫射與日光。
  // 漫射部分已有當晚的天空與月光，避免再次把月下波紋壓成一片黑。
  float silver = smoothstep(.008,.093,keyPower)*max(0.,dot(N,sunDirection));
  vec3 moonTint = vec3(.086,.158,.216) + silver*vec3(.047,.12,.161);
  vec3 moonWater = rgb * moonTint;
  moonWater += reflected * fresnel * (1.-moonTint) * (1.-white);
  // 遠處鏡面停用後，月光在未解析的小波面散射。掠射角交給天空反射，
  // 港岸和背光處以既有的遮蔽與水深衰減，保留深槽的暗部。
  float spreadSilver = silver*unresolved*shoreAO*irradiance*(1.-white)*(1.-fresnel);
  moonWater += vec3(.012,.026,.041)*spreadSilver*(.61+.47*sand+.15*gust.y);
  // 火盆在波峰的反光沿視線拉長。近岸檢查燈到水面的遮蔽，避免穿過船體和碼頭。
  vec3 surfaceLight = mix(rgb,moonWater,nightLight);
  if (afterDark > .003 && d < 98. && harborCount > 0) {
    float distanceFade = (1.-smoothstep(66.,98.,d)) * (1.-.68*white);
    vec3 wick = vec3(0.);
    for (int i=0; i<16; ++i) {
      if (i >= harborCount) break;
      vec4 source = harborSources[i];
      vec3 delta = source.xyz - worldPosition.xyz;
      float d2 = dot(delta,delta);
      if (d2 > 324. || source.w < .005) continue;
      vec3 L = delta * inversesqrt(d2+.001);
      float incidence = max(0.,dot(N,L));
      vec3 H = normalize(v+L);
      float nh = max(dot(H,N),0.);
      float m = .055 + .18*inversesqrt(d2+.25) + .025*smoothstep(15.,45.,d);
      float a2 = m*m;
      float denom = 1. - (1.-a2)*nh*nh;
      float microfacet = a2 / (3.141593*denom*denom);
      float grazing = .023 + .977*pow(1.-max(dot(v,H),0.),5.);
      float scale = source.w*(1.-smoothstep(144.,324.,d2))/(1.+d2);
      float reflection = microfacet*grazing*incidence/max(.14,4.*facing*incidence);
      float spill = (.033+.048*lace)*incidence;
      float energy = min(5.,(reflection+spill)*scale);
      if (energy < .0003) continue;
      float light = flameReach(source.xyz,worldPosition.xyz,N,.46);
      wick += vec3(1.,.376,.096) * energy * light;
    }
    surfaceLight += distanceFade * wick;
  }
  // 鏡頭向下的一側先進入水中，水線最後沿地平線滑過，海床由潛水相機接續繪製。
  float surfaceAlpha = smoothstep(-.011,.011,lensHeight(eye,-v,time));
  gl_FragColor = vec4(surfaceLight+glint*(1.-white),surfaceAlpha);
`;
