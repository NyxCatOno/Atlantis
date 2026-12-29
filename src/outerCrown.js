import * as THREE from 'three';
import { airPerspective } from './countryside.js';
import { ridgeLight } from './ridgeLight.js';
import { leafIrradiance } from './botany.js';
import { treeBlend, stipple, trunks, leafMap } from './outerBranches.js';

// 用實際枝葉網格從四個方位及上方烘焙，輸出樹冠法線、葉片受光與覆蓋率。
// 相鄰方向可以混合，旋轉視角時，露出的枝條跟隨樹木本身的朝向。
function foliageAtlas() {
  const side = 128;
  const width = side * 8;
  const image = new Uint8Array(width * side * 5 * 4);
  const zBuffer = new Float32Array(side * side);
  const { width: n, data: leaf } = leafMap.image;
  // Estimate how much of the sky around each visible leaf is blocked by
  // neighbouring branches. Keep these short- and long-range gradients in
  // the atlas itself so distant hills need no additional sampler or draw.
  function shelter(base, overhead, narrow) {
    const reach = overhead ? 13 : 6;
    const lift = narrow && !overhead ? 2 : 1;
    for (let y = 1; y < side - 1; y += 1) {
      for (let x = 1; x < side - 1; x += 1) {
        const q = (base + y * width + x) * 4;
        if (image[q + 2] <= 12) continue;
        const k = y * side + x;
        const depth = zBuffer[k];
        let occlusion = 0;
        let dx = 0;
        let dy = 0;
        for (let step = 3; step <= 9; step += 6) {
          const scale = reach * (step === 3 ? 1 : .51);
          const left = x < step ? 0 : THREE.MathUtils.clamp((zBuffer[k - step] - depth) * scale, 0, 1);
          const right = x + step >= side ? 0 : THREE.MathUtils.clamp((zBuffer[k + step] - depth) * scale, 0, 1);
          const row = step * side;
          const down = y < step ? 0 : THREE.MathUtils.clamp((zBuffer[k - row] - depth) * scale / lift, 0, 1);
          const up = y + step >= side ? 0 : THREE.MathUtils.clamp((zBuffer[k + row] - depth) * scale / lift, 0, 1);
          dx += left - right;
          dy += down - up;
          occlusion += left + right + down + up;
        }
        image[q] = THREE.MathUtils.clamp(image[q] + dx * 21, 2, 253);
        image[q + 1] = THREE.MathUtils.clamp(image[q + 1] + dy * 21, 2, 253);
        image[q + 2] = THREE.MathUtils.clamp(image[q + 2] * (1.13 - .079 * occlusion), 42, 255);
      }
    }
  }

  function project(geometry, kind, view) {
    const { position, normal, light, uv } = geometry.attributes;
    const { array: faces } = geometry.index;
    const overhead = view === 4;
    const angle = view * Math.PI / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const narrow = kind >= 5;
    const base = kind * side + view * width * side;
    zBuffer.fill(-Infinity);
    const vertex = (i) => {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const nx = normal.getX(i);
      const ny = normal.getY(i) * (narrow ? .15 : .44);
      const nz = normal.getZ(i);
      const len = 1 / Math.hypot(nx, ny, nz);
      return {
        u: uv.getX(i), v: uv.getY(i),
        x: (x * c - z * s + 1) * side / 2,
        y: (overhead ? .5 - z * .5 : y) * side,
        depth: overhead ? y : x * s + z * c,
        nx: (nx * c - nz * s) * len,
        ny: (overhead ? -nz : ny) * len,
        light: light.getX(i),
      };
    };
    const vertices = Array.from({ length: position.count }, (_, i) => vertex(i));
    for (let k = 0; k < faces.length; k += 3) {
      const a = vertices[faces[k]];
      const b = vertices[faces[k + 1]];
      const d = vertices[faces[k + 2]];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const fx = d.x - a.x;
      const fy = d.y - a.y;
      const area = ex * fy - ey * fx;
      if (Math.abs(area) < .01) continue;
      const x0 = Math.max(1, Math.floor(Math.min(a.x, b.x, d.x)));
      const x1 = Math.min(side - 2, Math.ceil(Math.max(a.x, b.x, d.x)));
      const y0 = Math.max(1, Math.floor(Math.min(a.y, b.y, d.y)));
      const y1 = Math.min(side - 2, Math.ceil(Math.max(a.y, b.y, d.y)));
      for (let j = y0; j <= y1; j += 1) {
        const y = j + .5 - a.y;
        for (let i = x0; i <= x1; i += 1) {
          const x = i + .5 - a.x;
          const u = (x * fy - y * fx) / area;
          const v = (ex * y - ey * x) / area;
          const w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const z = a.depth * w + b.depth * u + d.depth * v;
          const k0 = j * side + i;
          if (z <= zBuffer[k0]) continue;
          const px = Math.floor((w * a.u + u * b.u + v * d.u) * n);
          const py = Math.floor((w * a.v + u * b.v + v * d.v) * n);
          const r = 4 * (py * n + px);
          const wood = a.light < 0;
          if (!wood && !leaf[r + 3]) continue;
          zBuffer[k0] = z;
          const q = (base + j * width + i) * 4;
          const occ = overhead ? .54 + z * .61 : .713 + .313 * z + .071 * (j / side);
          const nx = a.nx * w + b.nx * u + d.nx * v;
          const ny = a.ny * w + b.ny * u + d.ny * v;
          image[q] = THREE.MathUtils.clamp(128 + nx * 105 + (leaf[r] - 128) * .36, 2, 253);
          image[q + 1] = THREE.MathUtils.clamp(128 + ny * 105 + (leaf[r + 1] - 128) * .36, 2, 253);
          const lightAtLeaf = a.light * w + b.light * u + d.light * v;
          image[q + 2] = wood ? 12 : THREE.MathUtils.clamp(leaf[r + 2] * occ * lightAtLeaf, 43, 255);
          image[q + 3] = 255;
        }
      }
    }
    shelter(base, overhead, narrow);
  }
  trunks.forEach((geometry, kind) => {
    for (let j = 0; j < 5; j += 1) project(geometry, kind, j);
  });
  const map = new THREE.DataTexture(image, width, 5 * side);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const varying = `
  varying vec4 vProfile;
  varying vec4 vCrown;
  varying vec3 vBough;
  varying vec3 vApex;
  varying vec3 vHill;
  varying vec4 vBlend;
`;

function project(shader, shadow = false) {
  shader.vertexShader = varying + treeBlend + shader.vertexShader.replace('#include <begin_vertex>', `
    vec3 trunk = instanceMatrix[3].xyz;
    float h = length(instanceMatrix[1].xyz);
    float w = length(instanceMatrix[0].xyz);
    vec3 axis = vec3(0.,1.,0.);
    vec3 centre = trunk + axis*h*.61;
    vHill = centre;
    vec3 eye = isOrthographic ? vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z)
      : normalize(cameraPosition-centre);
    vec3 right = normalize(cross(axis,eye)+vec3(.00001,0.,0.));
    vec3 apex = cross(eye,right);
    float lift = abs(eye.y);
    float rv = length(vec2(.39*h*apex.y,w*lift));
    vec3 offset = right * (uv.x-.5)*2.*w + apex * ((uv.y-.61)*rv/.39) + axis*h*.61;
    // 近側枝葉向視點方向凸出，讓相鄰樹冠及屋簷有實際交疊的深度。
    offset += eye * position.z * (.6*w + .12*h*lift);
    vec3 treeX = instanceMatrix[0].xyz/w;
    vec3 treeZ = instanceMatrix[2].xyz/w;
    vec3 transformed = vec3(dot(treeX,offset)/w,offset.y/h,dot(treeZ,offset)/w);
    // Preserve the same prevailing bend after the branch mesh recedes.
    // The offset is in the original tree axes, independent of camera yaw.
    vec2 drift = fract(centre.xz * vec2(.231,.1387) + centre.zx * .0657) - .5;
    transformed.xz += .136 * smoothstep(.12,.84,transformed.y) * drift;
    float seed = fract(dot(trunk.xz,vec2(.0139,.1361)));
    float kind = w/h < .265 ? 5.+floor(seed*3.) : floor(seed*5.);
    vec2 dir = vec2(dot(right,treeX),-dot(right,treeZ));
    float sector = atan(dir.y,dir.x)*.63661977 + 4.;
    vec2 profile = uv * .99 + .005;
    vProfile = vec4((kind+profile.x)/8.,(mod(floor(sector),4.)+profile.y)/5.,
      (mod(floor(sector)+1.,4.)+profile.y)/5.,uv.y);
    vec2 local = vec2(uv.x-.5,(uv.y-.61)/.78);
    vCrown = vec4(mat2(dir.x,dir.y,-dir.y,dir.x)*local,dir);
    float fading = cityFade(centre);
    vBlend = vec4(smoothstep(.08,.92,fract(sector)),smoothstep(.4,.94,lift),max(nearTree(centre,h),groveTree(centre,h)),fading);
    vMapUv = vec2((kind+.5)/8.,.9);
    vBough = right;
    vApex = apex;
  `);
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <map_fragment>', `
    ${shadow ? '' : stipple + 'if (fleck < max(vBlend.z,vBlend.w)) discard;'}
    vec4 side0 = texture2D(map,vProfile.xy,-.69);
    vec4 side1 = texture2D(map,vProfile.xz,-.69);
    vec2 topUV = vMapUv + clamp(vCrown.xy,vec2(-.493),vec2(.493))/vec2(8.,5.);
    vec4 topLeaf = texture2D(map,topUV,-.69);
    topLeaf *= 1.-smoothstep(.45,.50,length(vCrown.xy));
    vec2 localNormal = topLeaf.rg - vec2(.5*topLeaf.a);
    topLeaf.rg = mat2(vCrown.z,-vCrown.w,vCrown.w,vCrown.z)*localNormal + vec2(.5*topLeaf.a);
    vec4 twig = mix(side0,side1,vBlend.x);
    vec4 sampleLeaf = mix(twig,topLeaf,vBlend.y);
    diffuseColor.a *= sampleLeaf.a;
  `);
}

export default function canopy(streets) {
  const map = foliageAtlas();
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: .385 });
  const depth = new THREE.MeshDepthMaterial({ map, alphaTest: .42, depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.groveRange = { value: 0 };
    project(shader, true);
  };
  material.userData.groveRange = { value: 0 };
  material.shadowSide = THREE.FrontSide;
  material.onBeforeCompile = (shader) => {
    project(shader);
    shader.uniforms.groveRange = material.userData.groveRange;
    shader.uniforms.shelterMap = { value: streets };
    const mountains = streets.userData.elevation;
    if (mountains) Object.assign(shader.uniforms, mountains);
    const shade = mountains ? 'else { shelter = ridgeShade(vHill,beam); }' : '';
    shader.fragmentShader = (mountains ? ridgeLight : '') + 'uniform sampler2D shelterMap;\n' + shader.fragmentShader
      .replace('#include <fog_fragment>', airPerspective)
      .replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        vec3 tuft = sampleLeaf.rgb / max(.01,sampleLeaf.a);
        vec2 xy = tuft.rg*2.-1.;
        vec3 leafNormal = xy.x*vBough + xy.y*vApex + cross(vBough,vApex)
          * sqrt(max(.018,1.-dot(xy,xy)));
        normal = normalize(mat3(viewMatrix)*(leafNormal + vec3(.0,.39,.0)));
        float limb = 1.-smoothstep(.07,.159,tuft.b);
        float topLight = .816 + .322*mix(vProfile.w,1.,vBlend.y);
        diffuseColor.rgb = mix(diffuseColor.rgb*(.245 + 1.44*tuft.b)*topLight,vec3(.096,.058,.031),limb);
      `)
      .replace('#include <opaque_fragment>', `
        #if NUM_DIR_LIGHTS > 0 && defined(RE_Direct)
          vec3 sunlight = directLight.direction;
          vec3 beam = inverseTransformDirection(sunlight,viewMatrix);
          float shelter = 0.;
          // 街道的上游屋簷會在樹冠上投影。逆光時薄葉間保留一圈較暖的透光。
          if (length(vHill.xz)<6345.) {
            float roof = texture2D(shelterMap,.5+(vHill.xz+beam.xz*15.)/12800.).a*51.;
            shelter = smoothstep(-1.,6.,roof - (vHill.y-12.) - beam.y*15.);
          }
          ${shade}
          outgoingLight *= 1.-.48*shelter;
          float halo = max(0.,-dot(normalize(vViewPosition),sunlight));
          float back = max(0.,-dot(normal,sunlight));
          float transmitted = .29 * halo * halo * halo + back * (.22 + .48 * halo * halo);
          outgoingLight += diffuseColor.rgb * directLight.color * RECIPROCAL_PI
            * vec3(1.22,1.10,.55) * transmitted * tuft.b * (1.-shelter) * (1.-limb);
        #endif
        ${leafIrradiance}
        outgoingLight += diffuseColor.rgb*vec3(.195,.234,.154)*(.51 + .71*tuft.b)*leafLight;
        #include <opaque_fragment>
      `);
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0, 0, .61, 1,
  ], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([
    -1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0, 0, 1, 0,
  ], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, .5, .61], 2));
  geometry.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  return { geometry, material, depth };
}
