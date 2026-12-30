import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sceneTexture } from './sceneTextures.js';
import plantSun from './plantSun.js';

const tau = 2 * Math.PI;
const up = new THREE.Vector3(0, 1, 0);

// 樹皮的 V 軸沿枝條弧長展開，讓縱向裂紋隨主幹彎曲。兩種掃描共用於各尺度。
function scan(id, channel) {
  if (typeof Image === 'undefined') return null;
  const map = sceneTexture(`./textures/${id}_${channel}.jpg`);
  if (channel === 'diff') map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

function wood(id, color) {
  return new THREE.MeshStandardMaterial({
    name: id,
    color,
    roughness: 0.9,
    map: scan(id, 'diff'),
    normalMap: scan(id, 'nor_gl'),
    normalScale: new THREE.Vector2(0.86, 0.86),
  });
}

export const bark = wood('tree_bark_03', 0x998977);
export const husk = wood('palm_tree_bark', 0xdbc6a8);

// 第二層斑駁依照實際公尺分布，不隨幹徑一起拉伸。樹皮的深溝仍保有原色。
bark.onBeforeCompile = (shader) => {
  const varying = 'varying vec4 vBark; varying float vCollar;\n';
  shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
    float trunkHeight = length(instanceMatrix[1].xyz);
    // 庭園樹的座標原點在碰撞圓柱中點，橄欖與柏樹的原點在土面。
    bool garden = length(instanceMatrix[0].xyz) < .25 * trunkHeight;
    float base = position.y + (garden ? .493 : 0.);
    float height = base * (garden ? .58 : 1.);
    vec2 axis = position.xz * (garden ? .038 : 1.);
    if (!garden) axis.x -= .024 * smoothstep(.08,.23,height);
    vBark = vec4((instanceMatrix * vec4(position,1.)).xyz, base * trunkHeight);
    // 枝領的紋路與法線沿母幹過渡，減輕分岔處接縫。
    vCollar = (1. - smoothstep(.047,.119,length(axis))) * smoothstep(.11,.18,height)
      * (1. - smoothstep(.27,.39,height));
    #ifndef FLAT_SHADED
      vec3 radial = normalMatrix * mat3(instanceMatrix) * vec3(axis.x, .0001, axis.y);
      vNormal = normalize(mix(vNormal, normalize(radial), vCollar * .47));
    #endif
    #include <project_vertex>
  `);
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <map_fragment>', `
    #include <map_fragment>
    vec2 patchUV = vec2(vBark.x + .51*vBark.z, vBark.y - .73*vBark.z);
    vec2 fineUV = vMapUv * vec2(3., 3.8) + vec2(.15,.39);
    vec3 mottling = texture2D(map,patchUV*.47).rgb;
    float stain = mottling.g;
    diffuseColor.rgb = mix(diffuseColor.rgb,mottling*diffuse,vCollar*.59);
    float crust = texture2D(map,fineUV).g;
    float fissure = smoothstep(.008,.18,diffuseColor.g);
    float root = 1. - smoothstep(.04,1.12,vBark.w + .39 * stain);
    float lichen = smoothstep(.205,.38,stain + .75*crust);
    float grey = dot(diffuseColor.rgb,vec3(.27,.63,.1));
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(grey),.19 + .29 * lichen);
    diffuseColor.rgb *= (.69 + .49*fissure) * (.74 + min(.62,stain + 1.76*crust));
    // Split the bark into islands of pale lichen. Keep the dark, moist
    // channels between them, even on the shaded side of a fork.
    float film = smoothstep(.143,.298,stain+.59*crust+.19*mottling.r);
    vec3 bloom = mix(vec3(.069,.081,.058),vec3(.034,.051,.022),root);
    // Lichen colonises the raised plates first, leaving the crevices
    // darker and warmer than the exposed upper bark.
    float plate = (.43*lichen + .57*film) * (.09 + .91*fissure);
    float split = (1.-fissure) * (1.-smoothstep(.05,.18,crust));
    diffuseColor.rgb *= mix(vec3(1.),vec3(.81,.62,.5),split);
    diffuseColor.rgb += bloom * plate;
    // 樹穴、碎屑與主幹共用一個批次。整數 UV 偏移只標示表層材質，不影響重複採樣。
    float humus = step(30.,vMapUv.x);
    float litter = smoothstep(.19,.27,crust) * smoothstep(.12,.24,stain);
    float earth = .032 + stain * .13 + crust * .18;
    vec3 loam = mix(vec3(1.,.64,.35),vec3(.66,.82,.42),lichen) * earth;
    diffuseColor.rgb = mix(diffuseColor.rgb,loam * (1. + litter * .72),humus);
  `).replace('#include <normal_fragment_maps>', `
    #include <normal_fragment_maps>
    #ifdef USE_NORMALMAP_TANGENTSPACE
      vec2 chips = texture2D(normalMap,fineUV).xy * 2. - 1.;
      normal = normalize(normal + tbn * vec3(chips * (.39 + .22 * lichen),0.));
    #endif
  `).replace('#include <opaque_fragment>', `
    // 讓嵌在根縫的陰影連續過渡到土面，削弱根部來自環境貼圖的亮白反光。
    float occlusion = 1. - smoothstep(.01,.43,vBark.w + .29 * crust);
    outgoingLight *= (1. - .39 * root - .32 * occlusion + .18 * humus);
    outgoingLight += reflectedLight.indirectDiffuse * (1.-humus)
      * (.37 + .19 * vCollar + .4 * plate) * (1.-.63*root);
    #include <opaque_fragment>
  `);
};

// 短枝脫落後留在幹上的節疤。環狀癒合組織依原表面的切線生長，
// 外緣與凹陷中心埋入樹皮，避免貼上平面圓片。
function knot(trunk, row, side, radius) {
  const { radialSegments: count } = trunk.parameters;
  const { position, normal, uv } = trunk.attributes;
  const k = row * (count + 1) + side;
  const center = new THREE.Vector3().fromBufferAttribute(position, k);
  const face = new THREE.Vector3().fromBufferAttribute(normal, k);
  const right = new THREE.Vector3().crossVectors(up, face).normalize();
  const rise = new THREE.Vector3().crossVectors(face, right).normalize();
  const profile = [[1.8, -0.63], [1.36, .16], [.86, .52], [.52, .51], [.34, .13], [.19, -.23]];
  const segments = 8;
  const geo = new THREE.PlaneGeometry(1, 1, segments, profile.length - 1);
  const offset = new THREE.Vector3();
  profile.forEach(([r, h], j) => {
    for (let i = 0; i <= segments; i += 1) {
      const a = tau * i / segments;
      const wobble = 1 + 0.083 * Math.sin(a * 3 + k) + 0.056 * Math.cos(a * 5);
      const x = Math.cos(a) * r * radius * wobble;
      const y = Math.sin(a) * r * radius * 1.42;
      offset.copy(center).addScaledVector(right, x).addScaledVector(rise, y)
        .addScaledVector(face, h * radius * (1.11 + 0.43 * Math.sin(a)));
      const id = (profile.length - 1 - j) * (segments + 1) + i;
      geo.attributes.position.setXYZ(id, offset.x, offset.y, offset.z);
      geo.attributes.uv.setXY(id, uv.getX(k) + x * 4, uv.getY(k) + y * 4);
    }
  });
  geo.computeVertexNormals();
  return geo;
}

// 相鄰截面作平行移動。根部有深溝、隆脊，向上逐漸收束為較平整的分枝。
export function limb(points, radii, sides = 6, roughness = 0.1) {
  const anchors = points.map((p) => new THREE.Vector3(...p));
  const trunk = sides > 12;
  // 向心曲線避免短枝在急彎折返。只細分走近能看清的枝幹。
  const cuts = trunk ? 4 : 2;
  const smooth = sides >= 7 && roughness > 0.02;
  // Transfer the trunk scar's extra rings to the two long spans on each
  // main bough. Keep the original nodes where the smaller branches meet.
  const scaffold = smooth && sides === 8 && points.length === 5 && radii[0] > .012;
  const stations = scaffold ? [0, .5, 1, 4 / 3, 5 / 3, 2, 7 / 3, 8 / 3, 3, 3.5, 4] : null;
  const curve = smooth ? new THREE.CatmullRomCurve3(anchors) : null;
  let path = anchors;
  if (stations) path = stations.map((f) => curve.getPoint(f / 4));
  else if (smooth) path = curve.getPoints(cuts * (points.length - 1));
  const last = path.length - 1;
  const radial = scaffold ? 7 : sides;
  const geo = new THREE.CylinderGeometry(1, 1, 1, radial, last, true);
  const { position, uv, normal } = geo.attributes;
  const tangent = up.clone();
  const delta = new THREE.Quaternion();
  const ring = new THREE.Quaternion();
  const n = new THREE.Vector3();
  const perimeter = tau * radii[0];
  const repeat = Math.max(1, Math.round(perimeter * 4));
  const phase = points[1][0] * 23 + points.at(-1)[2] * 68 + radii[0] * 85;
  // Let each internode bow across the chord in a different direction.
  // Save the original control rings to constrain the bends at forks.
  if (smooth && radii[0] >= .008) {
    for (let j = 1; j < last; j += 1) {
      const f = stations ? stations[j] : j / cuts;
      if (Number.isInteger(f)) continue;
      const segment = Math.floor(f);
      const angle = phase + segment * 2.17;
      const bow = Math.sin(Math.PI * (f - segment)) * radii[segment];
      const shift = Math.min(bow * .37, anchors[segment].distanceTo(anchors[segment + 1]) * .084);
      path[j].x += Math.sin(angle) * shift;
      path[j].z += Math.cos(angle) * shift;
    }
  }
  if (smooth && !trunk && radii[0] > .006) {
    // Round a turn in proportion to its two chord lengths. Pulling a
    // short fork towards the midpoint of a long shoot can detach it.
    // A child attachment must stay inside the wood after smoothing.
    const deltaPoint = new THREE.Vector3();
    for (let j = 1; j < last; j += 1) {
      const a = path[j - 1];
      const b = path[j + 1];
      const left = a.distanceTo(path[j]);
      const right = b.distanceTo(path[j]);
      const weight = left / Math.max(1e-8, left + right);
      const f = stations ? stations[j] : j / cuts;
      deltaPoint.lerpVectors(a, b, weight).sub(path[j]).multiplyScalar(Number.isInteger(f) ? .58 : .21);
      const radius = radii[Math.floor(f)];
      path[j].add(deltaPoint.clampLength(0, .47 * radius));
    }
  }
  let length = 0;
  path.forEach((point, j) => {
    const next = path[Math.min(last, j + 1)];
    const prev = path[Math.max(0, j - 1)];
    const dir = new THREE.Vector3().subVectors(next, prev).normalize();
    delta.setFromUnitVectors(tangent, dir);
    ring.premultiply(delta);
    tangent.copy(dir);
    length += point.distanceTo(prev);
    const u = j / last;
    const f = stations ? stations[j] : u * (radii.length - 1);
    const low = Math.min(Math.floor(f), radii.length - 2);
    const girth = THREE.MathUtils.lerp(radii[low], radii[low + 1], f - low);
    // Twist the grain around compression wood. Quantise only the
    // rotation so the duplicated seam retains an exact integer wrap.
    const turn = .087 * Math.sin(f * 1.82 + phase) + .037 * Math.sin(f * 3.37 + phase * .57);
    const grain = Math.round((Math.sin(phase) * .41 + turn) * 1024) / 1024;
    for (let i = 0; i <= radial; i += 1) {
      const k = (last - j) * (radial + 1) + i;
      const a = tau * i / radial + 0.16 * Math.sin(f + phase);
      const furrow = 0.65 * Math.cos(5 * a + f * 0.41)
        + 0.82 * Math.sin(3 * a - f * 0.48 + phase) + 0.35 * Math.cos(9 * a - f);
      let r = girth * (1 + roughness * furrow * (1 - 0.51 * u));
      if (trunk) {
        const rib = Math.sin(7 * a - f * 1.44) + Math.sin(13 * a + 0.87 * f);
        const bulge = Math.cos(2 * a + phase - f * 0.87) * 0.5 + 0.5;
        r *= 1 + 0.042 * rib + 0.13 * bulge * bulge;
      } else if (smooth && radii[0] >= .008) {
        const collar = .5 + .5 * Math.cos(tau * f);
        r *= 1 + .21 * collar * (.55 + .45 * Math.sin(2 * a + phase + f));
      }
      n.set(Math.sin(a), 0, Math.cos(a)).applyQuaternion(ring).multiplyScalar(r).add(point);
      position.setXYZ(k, n.x, n.y, n.z);
      const ripple = .024 * Math.sin(a * 3 + f + phase);
      uv.setXY(k, repeat * i / radial + grain, length * Math.min(repeat / perimeter, 9) + ripple);
    }
  });
  geo.computeVertexNormals();
  for (let j = 0; j <= last; j += 1) {
    const k = j * (radial + 1);
    n.fromBufferAttribute(normal, k).add(new THREE.Vector3().fromBufferAttribute(normal, k + radial));
    n.normalize();
    normal.setXYZ(k, n.x, n.y, n.z);
    normal.setXYZ(k + radial, n.x, n.y, n.z);
  }
  if (!trunk || last < 12) return geo;
  return mergeGeometries([
    geo,
    knot(geo, last - 7, Math.floor(sides * .28), radii[0] * .16),
    knot(geo, last - 10, Math.floor(sides * .72), radii[0] * .21),
  ]);
}

// 根間微隆的土層向外逐漸埋入路面；邊界隨主根伸展，避免裸幹直接穿入鋪石。
function soil(radius, phase) {
  const segments = 21;
  const bank = new THREE.RingGeometry(.4, 2.72, segments, 2).rotateX(-Math.PI / 2);
  const { position, uv } = bank.attributes;
  for (let i = 0; i < position.count; i += 1) {
    const ring = Math.floor(i / (segments + 1));
    const angle = tau * (i % (segments + 1)) / segments;
    const rough = Math.sin(angle * 7 + phase) + .63 * Math.sin(angle * 3);
    const r = radius * (.38 + ring * (1.05 + .16 * rough));
    const x = Math.cos(angle) * r;
    const z = -Math.sin(angle) * r;
    const y = [.26, .118 + .044 * Math.sin(angle * 4 + phase), -.043][ring];
    position.setXYZ(i, x, radius * y, z);
    uv.setXY(i, 40 + 7 * x, 7 * z);
  }
  bank.computeVertexNormals();
  return bank;
}

export function rootFlare(radius, stemHeight, count) {
  const roots = [soil(radius, count)];
  for (let i = 0; i < count; i += 1) {
    const a = i * 2.4 + .24 * Math.sin(i * 7.3);
    const spread = radius * (.97 + .16 * Math.cos(a * 2.53));
    const x = Math.sin(a) * spread;
    const z = Math.cos(a) * spread;
    const flare = .83 + .14 * Math.sin(5 * a);
    roots.push(limb([
      [x * .28, stemHeight * flare, z * .28],
      [x * .81 + .09 * z, stemHeight * .23, z * .81 - .09 * x],
      [x * 1.43 - .32 * z, radius * .072, z * 1.43 + .32 * x],
      [x * 2.24, -radius * .12, z * 2.24],
    ], [.17, .46, .26, .06].map((v) => v * radius * flare), 7));
  }
  return roots;
}

// Short, dormant spurs survive on the inner bend of the older boughs.
// The base starts inside the supporting ring, the tip tapers into a scar.
export function dormantSpur(origin, angle, radius, lean) {
  const [x, y, z] = origin;
  const dx = Math.sin(angle) * radius;
  const dz = Math.cos(angle) * radius;
  const heel = [x + 1.14 * dx, y + .47 * radius, z + 1.14 * dz];
  const end = [x + 1.76 * dx - lean * dz, y + radius * (1.26 + lean),
    z + 1.76 * dz + lean * dx];
  return limb([origin, heel, end], [.62 * radius, .39 * radius, .076 * radius], 4, .17);
}

// 遠處用同一樹形的簡化版，以免極細枝條在高空形成閃點。
export function branchingTree(seed) {
  const woodwork = rootFlare(0.045, 0.144, 6);
  const tips = [];
  const bend = seed * .028;
  const fork = [bend, .243, -.012];
  const crook = [-bend * .61, .391, .033];
  const center = [[0, -.013, 0], [0, .026, 0], [.011, .129, .009],
    fork, crook, [0.025, 0.548, 0], [-0.02, 0.794, 0]];
  const radii = [0.058, 0.044, 0.034, 0.035, 0.026, 0.017, 0.003];
  woodwork.push(limb(center, radii, 23, 0.14));
  const profile = [0, 2, 3, 5, 6];
  const far = [limb(profile.map((i) => center[i]), profile.map((i) => radii[i]), 5, .02)];
  for (let j = 0; j < 9; j += 1) {
    const a = j * 2.39996 + seed;
    const x = Math.sin(a);
    const z = Math.cos(a);
    const warp = Math.cos(a * 4.1);
    const gap = Math.cos(a * 2 + seed * 1.81);
    const y = .486 + j * .031 + .049 * warp + .043 * gap;
    const start = j < 4 ? fork : crook;
    const joint = [x * .159 + z * .04 * warp, y - .056, z * .159 - x * .041 * warp];
    const span = 0.294 + 0.062 * Math.sin(a * 15) - .049 * gap;
    const reach = .088 + .033 * Math.sin(a * 2.12);
    const elbow = [x * reach - z * .022, y - .133 - .032 * warp, z * reach + x * .029];
    // 枝領在主幹內開始，分叉高度錯開，避免一圈完全相同的切口。
    const foot = [start[0], start[1] - .031 + (j % 4) * .012, start[2]];
    const shoulder = [start[0] + x * .027, foot[1] + .041, start[2] + z * .025];
    const taper = .81 + Math.sin(3.7 * a) * .24;
    if (j < 3) far.push(limb([start, elbow, joint, [x * span * .82, y + .156, z * span * .82]],
      [.021, .014, .009, .002], 3, .02));
    const end = [x * span, y, z * span];
    tips.push(end);
    woodwork.push(limb([foot, shoulder, elbow, joint, end],
      [0.021, 0.022, 0.013, 0.007, 0.001].map((r) => r * taper), 8));
    if (j % 3 === 0) woodwork.push(dormantSpur(elbow, a + 1.15, .014 * taper, warp * .72));
    for (let s = -1; s <= 1; s += 2) {
      const lean = s * (.086 + .034 * warp);
      const knee = [x * .206 + z * lean, y + .053 * warp * s, z * .206 - x * lean];
      const forkTip = [x * .237 + s * z * .14, y + .112, z * .237 - s * x * .14];
      tips.push(forkTip);
      woodwork.push(limb([joint, knee, forkTip], [.007, .0043, .001], 4));
    }
  }
  // Fill the top with a few upward forks, leaving gaps between scaffold limbs.
  for (let j = 0; j < 5; j += 1) {
    const a = j * 2.4 + seed;
    const reach = .178 - .025 * j;
    const end = [Math.sin(a) * reach, .805 + j * .039, Math.cos(a) * reach];
    const joint = [end[0] * .66, .709 + .037 * j, end[2] * .59];
    tips.push(end);
    woodwork.push(limb([center[j < 3 ? 5 : 6], joint, end], [.008, .005, .001], 3));
  }
  // 把樹幹中心及尺寸轉回原本圓柱碰撞範圍，保留沿街步道。
  const shape = mergeGeometries(woodwork);
  shape.translate(0, -0.286, 0);
  shape.scale(1 / 0.038, 1 / 0.58, 1 / 0.038);
  const trunk = new THREE.CylinderGeometry();
  trunk.userData.tips = tips;
  trunk.clearGroups();
  trunk.setIndex(shape.index);
  Object.entries(shape.attributes).forEach(([key, attr]) => trunk.setAttribute(key, attr));
  trunk.userData.distant = mergeGeometries(far).translate(0, -.286, 0)
    .scale(1 / .038, 1 / .58, 1 / .038);
  return trunk;
}

// 日光、晚霞和月光共用同一盞方向光。透射亮度與入射能量一同變化。
export const leafIrradiance = `
  vec3 leafLight = vec3(0.);
  vec3 leafSky = vec3(0.);
  #if NUM_HEMI_LIGHTS > 0
    // The open sky remains cool even when the solar disk is occluded.
    leafSky = hemisphereLights[0].skyColor;
  #endif
  #if NUM_DIR_LIGHTS > 0 && defined(RE_Direct)
    leafLight = min(vec3(1.),directLight.color * vec3(.213,.267,.397) + .32*leafSky);
  #endif
`;

// 以透射光柔化迎光葉緣，避免枝梢背面整片變黑。
export function foliage(mat, strength = 0.22) {
  const grass = mat.name === 'orchard floor';
  mat.customProgramCacheKey = () => (grass ? 'orchard-blades' : 'terrace-sprays');
  mat.onBeforeCompile = (shader) => {
    const normal = '#include <normal_fragment_begin>';
    const output = '#include <opaque_fragment>';
    shader.uniforms.leafTint = { value: strength };
    const glow = `
      float facingSky = max(0., inverseTransformDirection(normal, viewMatrix).y);
      float transmission = .22 + .45 * facingSky;
      #if NUM_DIR_LIGHTS > 0 && defined(RE_Direct)
        vec3 leafEye = normalize(vViewPosition);
        float halo = max(0., -dot(directLight.direction, leafEye));
        float face = dot(normal,leafEye);
        float back = max(0.,-dot(normal,directLight.direction)*sign(face));
        float rim = plantRim(face,back,halo,directLight.color);
        float through = (.38 + .47*halo*halo) * back + .87*rim;
        outgoingLight += diffuseColor.rgb * leafTint * directLight.color * RECIPROCAL_PI
          * vec3(1.19,1.09,.51) * through ${grass ? '* bladeFilm' : ''};
      #endif
      ${grass ? 'transmission *= bladeFilm;' : ''}
      ${leafIrradiance}
      outgoingLight += diffuseColor.rgb * leafTint * vec3(1.14, 1.04, .61) * transmission * leafLight;
    `;
    if (grass) {
      shader.vertexShader = 'varying vec2 vBlade; attribute vec2 bladeUV;\n'
        + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vBlade = bladeUV;
          // Exposed tufts lose chlorophyll and the long blades fold
          // down first. Fallen leaves, stones and root positions stay put.
          float site = fract(dot(instanceMatrix[3].xz,vec2(.367,.591)));
          float tip = max(0.,bladeUV.y);
          float dry = smoothstep(.42,.96,site) * tip;
          transformed.y -= dry * tip * max(0.,position.y-.038) * .64;
          transformed.xz *= 1.-.134*tip*site;
          vColor.rgb *= vec3(1.) + dry * vec3(.34,-.17,-.26);
        `);
      shader.fragmentShader = 'varying vec2 vBlade;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          float detail = 1. - smoothstep(.27,1.45,fwidth(vBlade.x));
          float tissue = step(0.,vBlade.y);
          float rib = (1. - smoothstep(.02,.22,abs(vBlade.x))) * detail * tissue;
          float wear = smoothstep(.58,.99,vBlade.y);
          diffuseColor.rgb *= vec3(1.) + vec3(.39,.25,.12) * rib + vec3(.31,-.04,-.09) * wear;
          float bladeFilm = tissue * (.55 + .86 * vBlade.y) * (1. - .56 * rib);
        `);
    }
    shader.fragmentShader = plantSun + 'uniform float leafTint;\n' + shader.fragmentShader
      .replace(normal, `${normal}\nnormal *= faceDirection;`)
      .replace(output, glow + output);
  };
  return mat;
}

// 柏樹鱗葉貼著枝條，只有新梢較亮。橄欖葉有翻捲的銀灰色葉背，闊葉有分叉側脈。
function treeBlade(pen, w, h, turn, species) {
  const curl = Math.sin(h * .96 + turn) * w;
  const tip = .79 * curl;
  if (species === 'cypress') {
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.quadraticCurveTo(-1.36 * w, .25 * h, tip, h);
    pen.quadraticCurveTo(1.55 * w, .37 * h, 0, 0);
    pen.fill();
    pen.strokeStyle = '#dbe8af50';
    pen.lineWidth = .34;
    pen.beginPath();
    pen.moveTo(.2 * w, .43 * h);
    pen.quadraticCurveTo(.44 * w, .68 * h, tip, h);
    pen.stroke();
    return;
  }
  const silver = species === 'olive';
  const fold = Math.sin(4.1 * w + turn) * .47 * w;
  const tint = pen.fillStyle;
  const lamina = pen.createLinearGradient(-w, 0, w, 0);
  lamina.addColorStop(0, silver ? '#a1ab8b' : '#6d8141');
  lamina.addColorStop(.26, tint);
  lamina.addColorStop(.72, tint);
  lamina.addColorStop(1, silver ? '#ccd2ab' : '#b6c976');
  pen.fillStyle = lamina;
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.bezierCurveTo(-w, .24 * h, -1.2 * w + fold, .62 * h, tip, h);
  pen.bezierCurveTo(1.31 * w + fold, .75 * h, w, .24 * h, 0, 0);
  pen.fill();
  pen.fillStyle = '#1028195e';
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.bezierCurveTo(-w, .24 * h, -1.2 * w + fold, .62 * h, tip, h);
  pen.quadraticCurveTo(fold, .48 * h, 0, 0);
  pen.fill();
  pen.strokeStyle = silver ? '#d5e5b57b' : '#cfda848b';
  pen.lineWidth = .31;
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.quadraticCurveTo(fold, .48 * h, tip, h);
  pen.stroke();
  if (!silver) {
    pen.strokeStyle = '#ddec9a68';
    pen.lineWidth = .24;
    pen.beginPath();
    for (let i = 0; i < 7; i += 1) {
      const t = .16 + i * .086;
      const x = t * (tip * t + 2 * (1 - t) * fold);
      const side = (i % 2 ? -.69 : .72) * w;
      pen.moveTo(x, h * t);
      pen.quadraticCurveTo(x + side * .62, h * (t + .06), x + side, h * (t + .19));
    }
    pen.stroke();
  }
}

// 尖形葉的左右兩半有不同明度，主脈從葉柄延伸到葉尖。
export function blade(pen, width, length, angle, species) {
  pen.save();
  pen.rotate(angle);
  if (species) {
    treeBlade(pen, width, length, angle, species);
    pen.restore();
    return;
  }
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.bezierCurveTo(-width, 0.26 * length, -1.2 * width, 0.64 * length,
    0.2 * width, length);
  pen.bezierCurveTo(1.41 * width, 0.73 * length, width, 0.31 * length, 0, 0);
  pen.fill();
  pen.fillStyle = '#13231e40';
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.bezierCurveTo(-width, 0.26 * length, -1.2 * width, 0.64 * length,
    0.2 * width, length);
  pen.fill();
  pen.strokeStyle = '#ffd78c75';
  pen.lineWidth = Math.max(0.35, width * 0.116);
  pen.beginPath();
  pen.moveTo(0, 0);
  pen.lineTo(0.12 * width, length * 0.84);
  pen.stroke();
  if (width > 2.9) {
    pen.strokeStyle = '#f0e4845c';
    pen.lineWidth = 0.29;
    pen.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const t = 0.21 + i * 0.093;
      pen.moveTo(0.12 * width * t, length * t);
      pen.lineTo((i % 2 === 0 ? 0.76 : -0.63) * width, (t + 0.13) * length);
    }
    pen.stroke();
  }
  pen.restore();
}
