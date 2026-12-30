import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import seeded from './seeded.js';
import shoots from './shoots.js';
import { registerTips } from './crownDetail.js';
import { leafBackup, leafClock, leafCoverage, leafRange, registerCards, treeSlots } from './nearLeaves.js';
import { leafIrradiance } from './botany.js';
import plantSun from './plantSun.js';

const tau = Math.PI * 2;
const colors = {
  cypress: 0x4d6b3f,
  olive: 0x74875f,
  grove: 0x526c37,
};

// 透明像素也保留當地樹種的底色，縮小或斜視葉緣時不會滲入黑邊。
export function sprayMap(pen, size, species) {
  const { data } = pen.getImageData(0, 0, size, size);
  const rgb = colors[species];
  for (let i = 0; i < data.length; i += 4) {
    if (species !== 'grove' && data[i + 3]) {
      // Taper the outermost twigs before the rectangular texture cut.
      // Leave the central petiole intact where it joins the branch.
      const u = Math.abs((i / 4) % size - size * .5) / size;
      const v = Math.floor(i / 4 / size) / size;
      const edge = Math.min(.5 - u, v, 1 - v + Math.max(0, .075 - u));
      data[i + 3] *= THREE.MathUtils.smoothstep(edge, .005, .038);
    }
    if (data[i + 3]) continue;
    data[i] = rgb >> 16;
    data[i + 1] = (rgb >> 8) & 255;
    data[i + 2] = rgb & 255;
  }
  const map = new THREE.DataTexture(data, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.flipY = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = species === 'grove' ? 8 : 4;
  map.needsUpdate = true;
  return map;
}

// 以同一份冠幅輪廓填入細枝之間的陰影。柏樹沿主幹收尖，橄欖與庭園樹則沿分叉外展。
// 最內層只在葉片已小於像素時顯現，近看可透過葉隙看到實際枝條。
function volume(species, seed) {
  const pencil = species === 'cypress';
  const verts = [];
  const norms = [];
  const tint = [];
  const uv = [];
  const indices = [];
  // The grove's distant silhouette is carried by the exposed forks. Move
  // the hidden core's triangles to those forks instead of drawing flat quads.
  const size = { grove: 3, cypress: 6, olive: 9 }[species];
  const path = pencil
    ? [[0.088, 0.004], [0.229, 0.083], [0.526, 0.084], [0.769, 0.057], [0.994, 0.004]]
    : [[0.344, 0.032], [0.536, 0.329], [0.704, 0.411], [0.894, 0.293], [1.044, 0.061]];
  path.forEach(([y, r], layer) => {
    for (let j = 0; j < size; j += 1) {
      const a = tau * (j + 0.23 * layer) / size;
      const wave = Math.sin(j * 7.7 + seed + layer * 1.62);
      const lobe = Math.sin(a * 3 + seed);
      const width = r * (pencil ? 0.64 : 0.58) * (1 + wave * 0.14 + lobe * 0.084);
      const x = Math.sin(a);
      const z = Math.cos(a);
      const drift = y * y * (pencil ? 0.008 : 0.054);
      const h = pencil ? y * 0.829 + 0.081 : y * 0.551 + 0.289;
      const px = width * x + drift * Math.sin(seed);
      const pz = width * z + drift * Math.cos(seed);
      verts.push(px, h + wave * (pencil ? 0.027 : 0.061), pz);
      const ny = (layer - 1) * (pencil ? 0.19 : 0.52);
      const n = new THREE.Vector3(x + 0.23 * wave, ny, z - 0.18 * wave).normalize();
      norms.push(...n.toArray());
      const k = (0.42 + 0.63 * y) * (0.83 + 0.27 * wave);
      tint.push(k, k, k);
      uv.push(0.51, 0.45);
      if (layer === 0) continue;
      const v = layer * size + j;
      const next = layer * size + (j + 1) % size;
      indices.push(v - size, next - size, v, v, next - size, next);
    }
  });
  for (let i = 1; i < size - 1; i += 1) {
    const offset = (path.length - 1) * size;
    indices.push(0, i + 1, i, offset, offset + i, offset + i + 1);
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setIndex(indices);
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  mesh.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  return mesh;
}

// 樹形只生成一次。在每個頂點向上方取樣附近葉簇，烘入葉隙及分枝間的遮蔽。
function skyExposure(sprays, species) {
  const radius = species === 'cypress' ? .126 : .224;
  // Count the foliage on the shoulders as well as the centre of each
  // cluster. Keep one unit of leaf mass per spray. A curled edge over
  // a lower fork casts a local shadow, even when their roots are apart.
  const samples = sprays.map(({ attributes: { position } }) => {
    const center = new THREE.Vector3().fromBufferAttribute(position, 4);
    const shoulders = [1, 3, 5, 7].map((i) => (
      new THREE.Vector3().fromBufferAttribute(position, i).lerp(center, .39)
    ));
    return [center, ...shoulders];
  });
  const p = new THREE.Vector3();
  const occlusion = new THREE.Vector3();
  const offset = new THREE.Vector3();
  sprays.forEach((spray, k) => {
    const { position, color } = spray.attributes;
    const shelter = new THREE.Int8BufferAttribute(new Int8Array(position.count * 3), 3, true);
    spray.setAttribute('shelter', shelter);
    for (let i = 0; i < position.count; i += 1) {
      p.fromBufferAttribute(position, i);
      let shade = 0;
      occlusion.set(0, 0, 0);
      for (let j = 0; j < samples.length; j += 1) {
        if (j === k) continue;
        const probes = samples[j];
        for (let t = 0; t < probes.length; t += 1) {
          const c = probes[t];
          const height = (c.y - p.y) / radius;
          if (height < -.51 || height > 1) continue;
          const gap = 1 - c.distanceToSquared(p) / (radius * radius);
          if (gap > 0) {
            const mass = gap * gap * (t === 0 ? .36 : .16);
            shade += mass * (.65 + height);
            occlusion.addScaledVector(offset.subVectors(c, p), mass / radius);
          }
        }
      }
      // Retain the first directional moment of nearby foliage. The same
      // fork can be sheltered at dawn and rim-lit from the west at dusk.
      occlusion.multiplyScalar(1 / (.53 + occlusion.length()));
      shelter.setXYZ(i, occlusion.x, occlusion.y, occlusion.z);
      const open = 1 / (1 + shade * .36);
      color.setXYZ(i, color.getX(i) * (.32 + .82 * open), color.getY(i) * (.38 + .72 * open),
        color.getZ(i) * (.54 + .53 * open));
    }
  });
}

// 高空保留每個方位的代表枝葉。低精度枝葉仍使用原來的法線與姿態。
export function canopy(sprays, species) {
  skyExposure(sprays, species);
  const seed = Math.abs(Math.sin(sprays[0].attributes.position.getY(0) * 27)) * tau;
  const body = volume(species, seed);
  const layers = [...sprays, body];
  if (species !== 'cypress') layers.push(shoots(sprays, species));
  function complete(layer) {
    const count = layer.attributes.position.count;
    if (!layer.hasAttribute('bladeUV')) {
      layer.setAttribute('bladeUV', new THREE.Int8BufferAttribute(new Int8Array(count * 2), 2, true));
    }
    if (!layer.hasAttribute('shelter')) {
      layer.setAttribute('shelter', new THREE.Int8BufferAttribute(new Int8Array(count * 3), 3, true));
    }
  }
  layers.forEach(complete);
  const near = mergeGeometries(layers);
  const distant = [];
  const isGrove = species === 'grove';
  const skip = 2;
  for (let i = 0; i < sprays.length; i += skip) {
    const spray = sprays[i + (isGrove && i % 4 === 0 ? 1 : 0)];
    const { position, normal, color } = spray.attributes;
    const card = new THREE.BufferGeometry();
    const center = 4;
    const corners = isGrove ? [0, 2, 6, 8, center] : [0, 2, 6, 8];
    ['position', 'normal', 'uv', 'color', 'shelter'].forEach((attribute) => {
      const { itemSize, array, normalized } = spray.attributes[attribute];
      const values = new THREE.BufferAttribute(new array.constructor(corners.length * itemSize), itemSize, normalized);
      card.setAttribute(attribute, values);
    });
    complete(card);
    card.setIndex(isGrove ? [0, 2, 4, 2, 3, 4, 3, 1, 4, 1, 0, 4] : [0, 2, 1, 2, 3, 1]);
    corners.forEach((index, j) => {
      const scale = isGrove ? 1.26 : 1.15;
      const p = new THREE.Vector3().fromBufferAttribute(position, index);
      const mid = new THREE.Vector3().fromBufferAttribute(position, center);
      p.sub(mid).multiplyScalar(scale).add(mid);
      if (isGrove) {
        const n = new THREE.Vector3().fromBufferAttribute(normal, center);
        p.addScaledVector(n, index === center ? .076 : .034);
      }
      card.attributes.position.setXYZ(j, p.x, p.y, p.z);
      card.attributes.normal.copyAt(j, normal, index);
      card.attributes.shelter.copyAt(j, spray.attributes.shelter, index);
      card.attributes.uv.copyAt(j, spray.attributes.uv, index);
    });
    const col = card.attributes.color;
    corners.forEach((index, j) => {
      const a = .74;
      col.setXYZ(j, a * color.getX(index) + (1 - a) * color.getX(center),
        a * color.getY(index) + (1 - a) * color.getY(center),
        a * color.getZ(index) + (1 - a) * color.getZ(center));
    });
    distant.push(card);
  }
  near.userData.distant = mergeGeometries([...distant, body]);
  // 遠層只有固定的枝葉和核心。近層另有風動、展葉與枝梢位移，不能沿用此界限。
  near.userData.distant.userData.farCanopy = true;
  near.userData.canopy = true;
  registerTips(near, sprays, species);
  registerCards(near, sprays);
  return near;
}

// Pack the fine vein network into the spare channel. Each 8×8 cell has
// one jittered centre. Wrap site lookups but keep distances local so
// the Voronoi boundaries join across both seams, including the corners.
function veinNetwork(data, size) {
  const step = 8;
  const grid = size / step;
  const random = seeded(2173);
  const sites = Float32Array.from({ length: grid * grid * 2 }, () => .5 + random() * (step - 1));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let first = Infinity;
      let second = Infinity;
      const left = x - x % step - step;
      const top = y - y % step - step;
      for (let j = top; j <= top + 2 * step; j += step) {
        for (let i = left; i <= left + 2 * step; i += step) {
          const site = ((j + size) % size * grid + (i + size) % size) * 2 / step;
          const dx = i - x + sites[site];
          const dy = j - y + sites[site + 1];
          const d = dx * dx + dy * dy;
          second = Math.min(second, Math.max(first, d));
          first = Math.min(first, d);
        }
      }
      const gap = Math.sqrt(second) - Math.sqrt(first);
      data[(y * size + x) * 4 + 3] = 255 * (1 - THREE.MathUtils.smoothstep(gap, 0, 1.28));
    }
  }
}

// 世界座標枝葉疏密圖。三個頻段分別對應枝簇、葉片及較大範圍的色澤起伏。
function leafNoise() {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  const noise = new ImprovedNoise();
  for (let i = 0; i < n * n; i += 1) {
    const x = (i % n) / n;
    const y = Math.floor(i / n) / n;
    [13, 44, 5].forEach((s, j) => {
      const sample = (a, b) => noise.noise(a * s, b * s, 3.48 + j * 11);
      const top = sample(x, y) * (1 - x) + sample(x - 1, y) * x;
      const bottom = sample(x, y - 1) * (1 - x) + sample(x - 1, y - 1) * x;
      data[i * 4 + j] = THREE.MathUtils.clamp(128 + 204 * (top * (1 - y) + bottom * y), 0, 255);
    });
  }
  veinNetwork(data, n);
  const map = new THREE.DataTexture(data, n, n);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const noise = leafNoise();
const varyings = `
varying vec4 vCrown;
varying vec3 vLeaf;
varying vec3 vShelter;
varying vec2 vBlade;
varying vec3 vShell;
`;

export function leafLight(mat) {
  const species = mat.name;
  const cypress = species === 'cypress';
  mat.customProgramCacheKey = () => species;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: noise };
    shader.uniforms.leafRange = leafRange(mat);
    shader.uniforms.leafBackup = leafBackup(mat);
    shader.uniforms.leafClock = leafClock(mat);
    const { trees, masks, range, count, outer, atlas } = leafCoverage(mat);
    shader.uniforms.crownRange = outer;
    shader.uniforms.forkMap = atlas;
    shader.uniforms.leafOwners = trees;
    shader.uniforms.leafCount = count;
    shader.uniforms.leafMasks = masks;
    shader.uniforms.midRange = range;
    shader.uniforms.leafBase = { value: new THREE.Color(colors[species]) };
    const vertex = `
      vec3 origin = instanceMatrix[3].xyz;
      float age = fract(sin(dot(origin.xz, vec2(.427, .655))) * 512.7);
      float size = length(instanceMatrix[1].xyz);
      float distanceScale = (length(cameraPosition - origin) / max(1.,size));
      float core = float(all(lessThan(abs(uv - vec2(.51,.45)),vec2(.0001))));
      float sprout = float(uv.x>1.5 || abs(uv.x - .501) < .0001) * (uv.y > .502 ? 2. : 1.);
      float tag = abs(uv.y-.5);
      bool midFan = sprout>.5 && abs(tag-.08)<.001;
      bool branch = sprout>.5 && abs(tag-.11)<.001;
      vShell = vec3(0.);
      if (leafCount>0 && (branch || midFan || (core+sprout<.5 && leafFan>.5))
        && length(cameraPosition-origin)<max(crownRange,max(midRange,leafRange))+size*2.7) {
        int fan = int(leafFan)-1;
        uint bit = 1u << uint(fan & 31);
        for (int j=0; j<leafCount; ++j) {
          if (leafOwners[j].w!=0. && all(equal(origin,leafOwners[j].xyz))) {
            vShell.z = max(0.,leafOwners[j].w);
            if ((leafMasks[j*2][fan>>5] & bit)!=0u) vShell.x = leafRange;
            if ((leafMasks[j*2+1][fan>>5] & bit)!=0u) vShell.y = midRange;
            break;
          }
        }
      }
      if (sprout>.5 && (branch || midFan || abs(tag-.06)<.001)) {
        // Open each fan in depth while approaching. Stems and their
        // leaves use the same origin and settle back before the LOD swap.
        float d = distance((instanceMatrix*vec4(transformed,1.)).xyz,cameraPosition);
        vec3 offset = mat3(instanceMatrix)*twigOffset;
        float shell = max(.01,max(leafRange,midRange));
        float spread = 1.-smoothstep(.25*shell,.79*shell,d);
        if (branch) {
          float reach = max(.01,vShell.z);
          spread = 1.-smoothstep(.33*reach,.88*reach,d);
          vec3 here = (instanceMatrix*vec4(transformed,1.)).xyz;
          float gust = sin(dot(here,vec3(.64,.29,.51))-leafClock*1.34);
          transformed.xz += vec2(.021,-.013)*gust*spread*smoothstep(2.,6.,d)/max(1.,size);
        } else if (midFan && vShell.z>.5) {
          spread = max(spread,.81*smoothstep(.48*shell,.86*shell,d));
        }
        transformed += twigOffset*spread*min(1.,.19/max(.001,length(offset)));
        // The petiole stays attached. Flex increases along the blade, and
        // neighbouring leaves share a gust without oscillating in lockstep.
        if (sprout<1.5 && !branch) {
          vec3 here = (instanceMatrix*vec4(transformed,1.)).xyz;
          float phase = dot(here,vec3(1.9,.61,-1.03))-leafClock*2.1;
          float flutter = sin(phase*2.76+6.8*color.g)+.39*sin(phase*4.39+age*8.);
          float exposure = .92-.64*length(shelter);
          // Adjacent blades vary in torsion and stiffness. Scale with the
          // fan in local space, keep the petiole fixed and settle before
          // handing back to the distant atlas. All rows share one phase.
          float key = fract(uv.x+age);
          float flex = sin(6.283185*key+1.6*age);
          float t = bladeUV.y;
          float bow = flex*t*(1.-t);
          float ripple = bladeUV.x*(key-.5)*t;
          float motion = (.0025*flutter+.005*sin(phase))*(.84+.43*key)*t*t;
          float curl = (bow+.47*ripple)*${cypress ? '.0009' : '.0025'};
          transformed += normal*spread*(curl+motion*exposure/max(1.,size));
        }
      }
      // 遠處樹梢受風面不同，分枝處保留原位。近處與投影共用同一輪廓。
      float lean = smoothstep(2.7,10.,distanceScale) * position.y * position.y;
      vec2 habit = fract(origin.xz*vec2(.717,.513)-origin.zx*.371)-.5;
      float sweep = dot(position.xz,habit);
      float stretch = 1.+lean*(.41*sweep+.18*habit.x);
      transformed.xz *= stretch;
      transformed.xz += lean * (age - .5) * ${cypress ? 'vec2(.083,-.049)' : 'vec2(.126,-.061)'};
      transformed.y += lean * (.044 * sin(position.x * 11. + position.z * 17. + age * 6.) + .116*sweep);
      vCrown = vec4(age, position.y, distanceScale, core - sprout);
      vLeaf = (instanceMatrix * vec4(transformed, 1.)).xyz;
      vBlade = bladeUV;
      vShelter = mat3(modelViewMatrix) * mat3(instanceMatrix) * shelter / max(.1,size);
    `;
    const fragment = `
      float farLeaf = smoothstep(2.8, 16., vCrown.z);
      vec2 groveUV = (vLeaf.xz + vLeaf.yy * vec2(.451,.698)) * .112;
      // 遠處讓同一張雜訊圖取到整叢枝葉的尺度，避免縮小到末級後只剩平均色。
      // 只在過渡帶混合兩種尺度，紋理固定在樹上，移動視角也不滑動。
      vec2 gx = dFdx(groveUV), gy = dFdy(groveUV);
      bool branch = vCrown.w<-.5 && abs(abs(vMapUv.y-.5)-.11)<.001;
      vec3 dx = dFdx(vLeaf);
      vec3 dy = dFdy(vLeaf);
      vec2 du = dFdx(vMapUv);
      vec2 dv = dFdy(vMapUv);
      vec2 bx = dFdx(vBlade);
      vec2 by = dFdy(vBlade);
      vec2 pixel = abs(bx) + abs(by);
      float footprint = max(pixel.x, 1.8 * pixel.y);
      float distanceToLeaf = distance(vLeaf,cameraPosition);
      // shellEdge 的範圍為 .73 至 .95。保留邊界的隨機交錯，只在
      // 整層必定被新葉遮住時免取兩級雜訊。導數仍在分歧之前取得。
      bool flatFan = abs(vCrown.w)<.5;
      if (vCrown.w > .5 && farLeaf < .006) discard;
      if (flatFan && distanceToLeaf < max(vShell.z,max(vShell.x,vShell.y))*.729-.053) discard;
      if (branch && (distanceToLeaf > vShell.z*.951+.09 ||
        distanceToLeaf < max(vShell.x,vShell.y)*.729-.064)) discard;
      if (vCrown.w<-.5 && !branch && abs(vMapUv.y-.5)>.09) {
        float fade = smoothstep(7.,13.,distanceToLeaf);
        if (fade > .0 && fade > fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))) discard;
      }
      vec3 fleck = vec3(0.);
      if (farLeaf < 1.) fleck = textureGrad(grain,groveUV,gx,gy).rgb - .5;
      if (farLeaf > .0) {
        vec3 limbTone = textureGrad(grain,groveUV*.264,gx*.264,gy*.264).rgb - .5;
        fleck = mix(fleck,limbTone*.87,farLeaf);
      }
      // 先以各層樹冠半徑剔除已由近層實葉取代的卡片，省下後續視差與紋理取樣。
      float shellEdge = .85+clamp(.25*fleck.r+.21*fleck.b,-.12,.10);
      if (branch) {
        if (distanceToLeaf > vShell.z*shellEdge+.09) discard;
        if (distanceToLeaf < max(vShell.x,vShell.y)*shellEdge-.064) discard;
      } else if (vCrown.w<-.5) {
        float tag = abs(vMapUv.y-.5);
        if (abs(tag-.06)<.001 && distanceToLeaf > leafRange*shellEdge+.045) discard;
        if (abs(tag-.08)<.001) {
          if (distanceToLeaf > midRange*shellEdge+.061) discard;
          if (distanceToLeaf < vShell.x*shellEdge-.043) discard;
        }
      } else if (abs(vCrown.w)<.5 && distanceToLeaf < max(vShell.z,max(vShell.x,vShell.y))*shellEdge-.053) {
        discard;
      }
      // Once a shoot shrinks to a few pixels, prefer a filtered group
      // of leaves to isolated bright dots. Keep the macro level sharp.
      float mini = smoothstep(5.,23.,distanceToLeaf);
      vec4 needles = vec4(0.);
      bool forkFan = branch && vCrown.w>-1.5;
      float nearLeaf = 1.-smoothstep(1.15,4.8,distanceToLeaf);
      vec3 filmNormal = cross(dx,dy);
      filmNormal *= inversesqrt(max(1.e-26,dot(filmNormal,filmNormal)));
      bool leafFan = flatFan || forkFan;
      float nearFan = 1.-smoothstep(4.3,13.1,distanceToLeaf);
      float bunch = flatFan ? 1.-smoothstep(6.,19.,vCrown.z) : 0.;
      float edgeCoverage = 1.;
      vec3 view = vec3(0.);
      float facing = 1.;
      if (leafFan && nearFan+bunch>.001) {
        // A foreshortened spray should reveal the next fork. Attenuate
        // both the large cards and the smaller atlas sprigs edge-on,
        // staggering the cutoff across clusters as the eye turns.
        view = normalize(cameraPosition-vLeaf);
        facing = abs(dot(filmNormal,view));
        float projected = facing+.19*fleck.g+.27*fleck.r;
        float edge = mix(.46,.96,nearFan);
        edgeCoverage = mix(1.,smoothstep(.079,.46,projected),edge*max(nearFan,bunch));
      }
      if (flatFan && nearLeaf>.001) {
        // For the supporting fans beyond the true leaves, project the
        // line of sight onto the local u/v basis. Shift small clusters
        // separately instead of sliding the whole silhouette as one sheet.
        float det = dot(dx,cross(dy,filmNormal));
        vec2 tangent = (du*dot(view,cross(dy,filmNormal)) + dv*dot(view,cross(filmNormal,dx)))
          / max(det,1.e-15);
        float curve = dot(fleck,vec3(.116,.078,.061));
        vec2 shift = tangent*curve*nearLeaf/max(.42,facing);
        shift *= min(1.,.017/max(.00001,length(shift)));
        needles = textureGrad(map,clamp(vMapUv+shift,vec2(.001),vec2(.999)),du*.75,dv*.75);
      } else if (forkFan) {
        needles = texture2D(forkMap,vBlade,-.35);
      } else ${cypress ? '' : 'if (flatFan)'} {
        // 柏樹的透光還需針葉遮罩。其他樹種的實體葉片、樹芯和木枝不讀葉扇。
        needles = texture2D(map, vMapUv, -.42+(.41+.30*farLeaf)*mini);
      }
      needles.a *= edgeCoverage;
      if (abs(vCrown.w)<.5 && farLeaf<.01 && needles.a<.025) discard;
      if (branch && vCrown.w>-1.5 && needles.a<.09) discard;
      float density = fleck.r * .94 + fleck.g * .72 + fleck.b * .48;
      ${cypress ? `
        // 讓靠近樹梢的嫩枝與枝叢內部在逆光時有不同的透射率。
        vec3 tips = texture2D(grain,groveUV*4.71).rgb - .5;
        density += dot(tips, vec3(.68,.53,.51));
        needles.a *= .89 + dot(tips, vec3(.79,.74,.84));
        needles.rgb *= vec3(.88, .94, .89) + (.24 + tips.r) * vec3(.71,.47,.36);
      ` : ''}
      vec3 shade = mix(vec3(.70,.81,1.05),vec3(1.14,1.05,.84),vCrown.x);
      if (vCrown.w < -.5) {
        if (branch && vCrown.w>-1.5) {
          float coverage = smoothstep(.23,.78,needles.a);
          diffuseColor.rgb *= mix(leafBase,needles.rgb,coverage*.86);
          diffuseColor.a *= needles.a * (1.15+.26*density+.45*farLeaf);
        }
        if (vCrown.w < -1.5 && nearLeaf>.001) {
          // Streaks in the thin bark. Explicit gradients keep the grain
          // filtered on steeply foreshortened twigs.
          vec2 scale = vec2(3.1,.87);
          vec2 barkUv = (vLeaf.xz + vLeaf.yy * vec2(.07,.63)) * scale;
          vec3 bark = textureGrad(grain,barkUv,(dx.xz+dx.yy*vec2(.07,.63))*scale,
            (dy.xz+dy.yy*vec2(.07,.63))*scale).rgb - .5;
          float pores = smoothstep(.19,.36,bark.g+.32*bark.r);
          diffuseColor.rgb *= .78 + nearLeaf*(.21+.69*bark.r+.47*bark.b+.74*pores);
          if (abs(vMapUv.y-.56)<.001) {
            // Along the live twig, streaks of new bark run lengthwise
            // while the short pale lenticels cross the grain.
            vec2 axisUV = vBlade*vec2(.74,.49)+vec2(vCrown.x,.052*vCrown.y);
            vec3 fibres = textureGrad(grain,axisUV,bx*vec2(.74,.49),by*vec2(.74,.49)).rgb;
            float ageLine = smoothstep(.54,.92,vBlade.x);
            float scar = smoothstep(.57,.81,fibres.g+.26*bark.r);
            diffuseColor.rgb *= mix(vec3(1.06,.95,.94),vec3(1.24,1.42,.91),ageLine)
              * (.54+.72*fibres.r+.43*fibres.b+.92*scar);
            diffuseColor.rgb += vec3(.052,.048,.037)*scar;
          }
        } else diffuseColor.rgb *= vCrown.w < -1.5 ? .78 : 1.04;
      } else if (vCrown.w > .5) {
        float grainAlpha = farLeaf * .84 + density * .94;
        if (grainAlpha < .298) discard;
        diffuseColor.rgb *= leafBase * (.59 + density * .45);
      } else {
        float covered = smoothstep(.05,.49,needles.a);
        diffuseColor.rgb *= mix(leafBase, needles.rgb, covered * .86);
        // Gaps under the curled shoulders reveal the neighbouring forks.
        // Use the existing filtered windward and leeward noise bands.
        float pocket = smoothstep(-.22,.16,fleck.r*.77-fleck.g+.34*fleck.b);
        float overlap = bunch * smoothstep(6.,18.,distanceToLeaf);
        float coverage = needles.a * (.97 + .23*density + .052*mini);
        coverage *= 1.+overlap*(.072-.34*pocket);
        // 粗略層的透明度被平均後，四角本來也能通過測試，空拍就會看到矩形。
        vec2 tuft = 2.*vMapUv-1.;
        tuft.x *= 1.+.17*tuft.y;
        // Cut through the outer silhouette at irregular intervals. The
        // world-space gaps stay on the same tree during a camera orbit.
        float scallop = dot(fleck.gb,vec2(.71,.47)) + .37*tuft.x*tuft.y;
        float tip = dot(tuft,tuft)*(1.+scallop)-.36*density;
        float outline = 1.-farLeaf*smoothstep(.46,1.07,tip);
        diffuseColor.a *= (coverage + farLeaf * (.145 + density * .24))*outline;
        diffuseColor.rgb *= (.74+.39*covered+.23*fleck.g)*(1.+overlap*(.04-.23*pocket));
        diffuseColor.rgb *= 1.-.21*mini*smoothstep(.15,.41,diffuseColor.g);
      }
      diffuseColor.rgb *= shade * max(.49, 1. + density * .61);
      float rib = 0.;
      float margin = 0.;
      vec3 tissue = vec3(0.);
      vec3 bladeCurl = vec3(0.);
      float wholeBlade = float(!branch && abs(vCrown.w + 1.) < .5);
      float across = vBlade.x;
      float leafKey = fract(vMapUv.x+vCrown.x);
      float leafAge = fract(leafKey*17.39+.36*vCrown.x);
      float wear = 0.;
      if (wholeBlade>.5 && footprint<.37 && (vMapUv.y>.49 || vMapUv.y<.38)) {
        // The exposed fringe and the pendant shoots have their own UV
        // tags. Cut a curved margin inside their straight shoulder rows.
        float t = vBlade.y;
        float span = t*(1.-t)*${cypress ? '2.52' : '3.84'};
        float bend = .054*fleck.r + .031*sin(18.*t+groveUV.y*3.);
        float folded = span*(.98+sign(across)*bend);
        across /= mix(max(.008,folded),1.,smoothstep(.16,.37,footprint));
        if (abs(across)>1.) discard;
      }
      ${cypress ? `
        if (wholeBlade>.5 && abs(vMapUv.y-.43)<.015) {
          // Cypress has overlapping scales on a continuous rib. The tip
          // tapers to the same point at both levels of detail. Resolve
          // paired scallops only on sprays that span several pixels.
          float t = vBlade.y;
          bool spray = vMapUv.y < .43;
          float span = t*(1.-t)*(spray ? 2.95 : 2.47)*(1.12-.33*t);
          float s = across/max(.008,span);
          float curl = .16*fleck.g+.08*fleck.b;
          float row = t*(6.6+1.48*fleck.b)-.64*abs(s)+.23*sign(s)+curl;
          float overlap = 1.-smoothstep(.016,.24,abs(fract(row)-.5));
          float scales = spray ? 1.-smoothstep(.14,.41,footprint) : 0.;
          float width = 1.+.052*fleck.r-.29*scales*overlap;
          // Retain the thin stem even when the paired teeth are resolved.
          across = s/max(.46,width);
          if (abs(across)>1.) discard;
          float joint = scales*overlap*smoothstep(.13,.67,abs(s));
          diffuseColor.rgb *= 1.-.36*joint+.12*scales*fract(row);
        }
      ` : `
        if (wholeBlade>.5 && abs(abs(vMapUv.y-.5)-.08)<.001 && footprint<.38) {
          // Round the folded wing at its widest point. Ease off as its
          // outline becomes smaller than a pixel to avoid sparkling tips.
          float t = vBlade.y;
          float span = 2.61*t*(1.-t)*(1.07-.14*t+.043*fleck.b);
          across /= mix(max(.008,span),1.,smoothstep(.21,.38,footprint));
          if (abs(across)>1.+.047*fleck.g) discard;
        }
      `}
      ${!cypress ? `
        if (wholeBlade>.5 && abs(abs(vMapUv.y-.5)-.06)<.001) {
          float t = vBlade.y;
          float span = 3.*t*(1.-t)*(1.+.255*t);
          across /= max(.008,span);
          // A narrow, irregular edge around a bend, with a few small nicks.
          float nick = smoothstep(.21,.38,fleck.g+.39*fleck.r);
          float edge = .98+.011*sin(82.*t+groveUV.x*6.)-${species === 'olive' ? '.036' : '.09'}*nick;
          if (abs(across)>edge) discard;
        }
      ` : ''}
      if (wholeBlade > .5 && footprint < .39) {
        float s = abs(across);
        float t = vBlade.y;
        // Filter the cuticle at its projected scale. Arc the secondary
        // veins towards the tip and let them taper out before the margin.
        float detail = 1.-smoothstep(.03,.21,footprint);
        // Carry variation in the leaf's own coordinates. World noise
        // alone would give every overlapping pair the same blemishes.
        vec2 offset = vec2(leafKey,leafAge);
        vec2 surface = vec2(across*.22,t)+groveUV+offset;
        float mip = max(.0,log2(footprint*53.+.001));
        tissue = (textureLod(grain,surface*.83,mip).rgb-.5)*detail;
        vec2 webUV = vec2(across*${species === 'olive' ? '.21' : '.36'},1.29*t-.081*s)
          + .025*tissue.rb + groveUV+offset.yx;
        vec4 cells = textureLod(grain,webUV,mip);
        vec3 cuticle = (cells.rgb-.5)*detail;
        float mid = 1. - smoothstep(.007,.083-.043*t + footprint * .66,s);
        float secondary = t*(7.1+2.1*leafKey+2.37*fleck.b)-1.21*s+.45*s*s+.78*t*t
          + .17*across+.16*tissue.b+.042*sin(42.*t)+leafAge;
        float veins = 1. - smoothstep(.015,.127+footprint,abs(fract(secondary)-.5));
        float capillary = cells.a*detail*smoothstep(.02,.12,s);
        float taper = 1.-smoothstep(.18,.96,s);
        rib = (.91*mid*(1.-.69*t) + (.49*veins*taper+.23*capillary)*detail)
          * (1.-smoothstep(.04,.39,footprint));
        margin = smoothstep(.72,1.,s) * (1.-smoothstep(.16,.39,footprint));
        float dry = smoothstep(.91,1.16,t + .21*fleck.g + .21*tissue.g + margin*.13)
          * smoothstep(.12,.91,leafAge);
        float freckle = smoothstep(.24,.38,.72*tissue.g+.46*tissue.r+.38*cuticle.g);
        ${cypress ? '' : `
          // A few worn leaves lose part of one edge. The desiccated
          // border survives farther out than the cut into the silhouette.
          float old = smoothstep(.66,.94,leafAge)*detail;
          float edgeSide = leafKey>.5 ? across : -across;
          float centre = .27+.51*fract(leafKey*8.4);
          float crease = length(vec2(1.08-edgeSide, (centre-t)*3.38))-.13*tissue.g;
          float cut = old*(.17+.17*leafKey);
          if (crease<cut) discard;
          wear = old*(1.-smoothstep(cut,cut+.081+footprint,crease));
          vec3 hue = mix(vec3(.81,.97,1.17),vec3(1.25,1.045,.76),leafAge);
          diffuseColor.rgb *= mix(vec3(1.),hue,detail);
        `}
        diffuseColor.rgb *= 1. + rib * vec3(.99,.79,.39) + margin * vec3(.34,.39,.23);
        diffuseColor.rgb *= 1. + dot(tissue,vec3(.37,.32,.21))+.33*cuticle.g-.52*freckle;
        diffuseColor.rgb *= mix(vec3(1.),vec3(1.68,.69,.37),max(wear,max(dry,freckle)));
        // Recover the tangent crossing the midrib even on mirrored leaves.
        // Roll both margins and lift the two sides of the vein.
        vec3 crossBlade = (dx*by.y - dy*bx.y)*sign(bx.x*by.y - by.x*bx.y);
        crossBlade *= inversesqrt(max(1.e-26,dot(crossBlade,crossBlade)));
        float slope = across*(.22+.21*leafKey) + sign(across)*(.32*mid-.085*veins);
        bladeCurl = crossBlade*slope*detail;
        tissue += cuticle*.61;
      }
    `;
    const normals = `
      normal *= faceDirection;
      // 葉面兩側折射方向隨中脈改變，逆光時每片葉子各自發亮。
      vec3 dye = needles.rgb - leafBase;
      float width = (1. - farLeaf) * max(0.,1.-abs(vCrown.w));
      if (branch && vCrown.w>-1.5) width = .78*(1.-farLeaf);
      vec3 veins = vec3(dye.g - dye.r, dye.b, dye.r - dye.b) * vec3(3.1,1.6,-2.8);
      normal = normalize(normal + mat3(viewMatrix) * (fleck * (.81 + .26 * farLeaf)
        + clamp(veins,vec3(-.47),vec3(.47)) * width));
      if (wholeBlade > .5) {
        // Include the normal of the bent leaf, not just the rest pose.
        vec3 face = mat3(viewMatrix) * filmNormal;
        normal = normalize(mix(normal*faceDirection,face,.24*nearLeaf)
          + mat3(viewMatrix) * (tissue*.19+bladeCurl*faceDirection));
        if (!gl_FrontFacing) diffuseColor.rgb *= vec3(1.11,1.19,1.47);
      }
    `;
    const light = `
      float openSky = smoothstep(.24, .94, vCrown.y);
      ${cypress ? `
        float gap = smoothstep(.032,.74,needles.a);
        vec3 tint = mix(vec3(1.23,1.18,.81),vec3(.88,.97,1.04),gap);
        outgoingLight *= tint;
      ` : ''}
      outgoingLight *= .89 + openSky * .10;
      #if NUM_DIR_LIGHTS > 0 && defined(RE_Direct)
        ${leafIrradiance}
        vec3 incidence = directLight.direction;
        float blocked = smoothstep(-.1,.77,dot(vShelter,incidence));
        float openness = 1. - .48 * blocked;
        outgoingLight -= reflectedLight.directDiffuse * (1. - openness);
        vec3 sunBeam = directLight.color * (.89 * RECIPROCAL_PI) * openness;
        vec3 eye = normalize(vViewPosition);
        float halo = max(0., -dot(incidence,eye));
        float side = dot(normal,incidence);
        // 逆光只穿過薄葉；木枝和樹芯不透光。葉表蠟質反射隨太陽強度與遮蔽衰減。
        float membrane = float(abs(vCrown.w + .5) < 1.);
        float eyeSide = dot(normal,eye);
        float behind = max(0.,-side*sign(eyeSide));
        float transmit = (.23 + .61 * halo * halo) * behind;
        // Isolated leaves at the edge scatter more sunlight than overlapping
        // foliage. Keep this term continuous as the textured tips recede.
        float fringe = mix(clamp(1. - needles.a + .43 * fleck.g, 0., 1.), .31 + margin * .54, wholeBlade)
          * (1. - farLeaf);
        float scatter = transmit * (.84 + .72 * fringe) * membrane;
        ${cypress ? `
          float edge = (.28 + .72 * (1. - gap)) * (.72 + density * .47);
          scatter += edge * (.24 + .48 * halo * halo) * behind * membrane;
        ` : ''}
        float membraneDepth = (1. - .67 * min(1.,rib)) * (1. - .31 * farLeaf) * (1.-.59*wear);
        // A filtered patch of leaves is optically thicker than one blade.
        // Preserve small windows to the sky as folds overlap toward the rib.
        float thickness = leafFan ? smoothstep(.32,.93,needles.a) : 0.;
        thickness *= clamp(.65+.22*fleck.g+.28*blocked,0.,1.);
        membraneDepth *= 1.-.66*thickness;
        outgoingLight -= reflectedLight.directDiffuse * (.31*thickness*openness);
        outgoingLight += diffuseColor.rgb * vec3(1.21,1.13,.59) * scatter * membraneDepth * sunBeam;
        // 下層枝葉亦接收冠內多次散射的日光；依葉隙與高度調整，避免平塗綠色。
        vec3 interior = mix(leafBase, diffuseColor.rgb, .63) * vec3(1.04,1.07,.86);
        float bounce = (.154 - .118 * openSky) * (.97 + density * .41);
        // Diffuse skylight still reaches the underside of a canopy when a
        // single twig blocks the solar disc. Scale with the ambient term
        // so moonlit trees retain their cool hue and never self-illuminate.
        vec3 skyFill = reflectedLight.indirectDiffuse * (.31 + .43 * openSky + .29 * halo);
        vec3 filteredSky = leafSky*interior*vec3(.72,.81,.87);
        float gapLight = (1.-.71*thickness)*(.13+.08*halo+.16*blocked);
        outgoingLight += (interior * bounce * leafLight + skyFill + filteredSky*gapLight) * membrane;
        if (nearLeaf>.001 && wholeBlade>.5) {
          float gap = 1.-clamp(length(vShelter),.0,1.);
          float pore = smoothstep(-.25,.32,.58*fleck.b+.84*fleck.r+.26*tissue.g);
          // Broad sky bounced off neighbouring leaves reaches the lower
          // side even when the directional shadow covers the whole blade.
          float diffuse = (.21+.23*gap+.16*pore)*(.65+.35*abs(side));
          float scatterEdge = .082*(.39+.61*margin);
          vec3 fill = mix(interior,diffuseColor.rgb,.81)*vec3(1.31,1.19,.88);
          vec3 filtered = mix(leafLight,leafSky,.19+.24*gap);
          outgoingLight += fill*filtered*nearLeaf*(diffuse+scatterEdge)*membraneDepth;
          // Thick veins interrupt the golden transmitted light. The
          // cool sky above still reaches both sides of the midrib.
          float rim = plantRim(eyeSide,behind,halo,directLight.color);
          float clear = (1.-.87*min(1.,rib)) * (1.-.71*wear);
          float thinEdge = (.52+.89*margin+.33*pore) * (.65+.35*gap);
          vec3 pigment = mix(diffuseColor.rgb,sqrt(max(vec3(0.),diffuseColor.rgb)),.21);
          outgoingLight += pigment*vec3(1.38,1.17,.46)*sunBeam*rim*thinEdge*clear*nearLeaf;
        } else if (vCrown.w < -1.5) {
          // Broad sky light wraps around the thin branches, even when
          // the sun is eclipsed by the next tier of leaves.
          float roundness = 1.-clamp(abs(dot(normal,eye)),.0,1.);
          outgoingLight += nearLeaf*(.87*reflectedLight.indirectDiffuse +
            (.36+.43*roundness)*diffuseColor.rgb*leafLight + .21*leafSky*diffuseColor.rgb);
        }
        vec3 halfRay = normalize(incidence + eye);
        float wax = pow(max(0.,dot(normal,halfRay)), 29.) * (.26 + .17 * halo);
        outgoingLight += reflectedLight.directDiffuse * wax * membrane * (1. - farLeaf) * openness;
        float glancing = 1.-clamp(abs(eyeSide),.0,1.);
        float sheen = pow(max(.0,dot(normal,halfRay)),68.)*(.035+.13*glancing*glancing);
        outgoingLight += sunBeam*sheen*wholeBlade*max(.0,side)*(1.-rib*.76);
      #endif
    `;
    const attributes = `
      attribute vec2 bladeUV;
      attribute vec3 shelter, twigOffset;
      attribute float leafFan;
      uniform float leafRange, midRange, leafClock, crownRange;
      uniform int leafCount;
      uniform vec4 leafOwners[${treeSlots}];
      uniform highp uvec4 leafMasks[${treeSlots * 2}];
    `;
    shader.vertexShader = varyings + attributes + shader.vertexShader.replace(
      '#include <project_vertex>', vertex + '\n#include <project_vertex>',
    );
    shader.fragmentShader = plantSun + varyings + 'uniform sampler2D grain, forkMap; uniform vec3 leafBase; uniform float leafRange, midRange;\n'
      + shader.fragmentShader.replace('#include <map_fragment>', fragment)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + normals)
        .replace('#include <opaque_fragment>', light + '\n#include <opaque_fragment>');
  };
  return mat;
}
