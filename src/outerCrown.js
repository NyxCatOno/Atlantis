import { releaseStaticPixels } from './textureBudget.js';
import * as THREE from 'three';
import { airPerspective } from './countryside.js';
import { ridgeLight } from './ridgeLight.js';
import { leafIrradiance } from './botany.js';
import { treeBlend, stipple, trunks, leafMap } from './outerBranches.js';
import { foliageAtlas } from './texturePixels.js';
import { takeTexture } from './textureBake.js';

// 樹枝和葉片還要供中距離樹冠使用，僅複製必要的輸入，不能移交原始緩衝區。
export function crownInputs() {
  const trees = trunks.map(({ attributes, index }) => ({
    posArr: attributes.position.array,
    normArr: attributes.normal.array,
    lightArr: attributes.light.array,
    uvArr: attributes.uv.array,
    faces: index.array,
  }));
  return { trees, leaves: leafMap.image };
}

function crownTexture() {
  const { data, width, height } = takeTexture('foliage') ?? foliageAtlas(crownInputs());
  const map = new THREE.DataTexture(data, width, height);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  releaseStaticPixels(map);
  map.needsUpdate = true;
  return map;
}

const varying = `
  varying vec4 vProfile;
  varying vec4 vCrown;
  varying vec3 vBough;
  varying vec4 vApex;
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
    vec3 eye = isOrthographic ? vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z)
      : normalize(cameraPosition-centre);
    vec3 right = normalize(cross(axis,eye)+vec3(.00001,0.,0.));
    vec3 apex = cross(eye,right);
    float lift = abs(eye.y);
    float rv = length(vec2(.39*h*apex.y,w*lift));
    vec3 offset = right * (uv.x-.5)*2.*w + apex * ((uv.y-.61)*rv/.39) + axis*h*.61;
    vHill = centre + vec3(offset.x,0.,offset.z);
    // 近側枝葉向視點方向凸出，讓相鄰樹冠及屋簷有實際交疊的深度。
    offset += eye * position.z * (.6*w + .12*h*lift);
    vec3 treeX = instanceMatrix[0].xyz/w;
    vec3 treeZ = instanceMatrix[2].xyz/w;
    vec3 transformed = vec3(dot(treeX,offset)/w,offset.y/h,dot(treeZ,offset)/w);
    // Preserve the same prevailing bend after the branch mesh recedes.
    // The offset is in the original tree axes, independent of camera yaw.
    vec2 drift = fract(centre.xz * vec2(.231,.1387) + centre.zx * .0657) - .5;
    #ifdef USE_INSTANCING_COLOR
      ${shadow ? '' : 'vColor.rgb *= groveTint(centre.xz,drift,vColor.g);'}
    #endif
    transformed.xz += .136 * smoothstep(.12,.84,transformed.y) * drift;
    // Let the exposed side fan out. The lower trunk stays planted and
    // the matching depth pass sees the same asymmetrical crown.
    float crown = smoothstep(.15,.78,transformed.y);
    float tilt = dot(transformed.xz,drift);
    transformed.xz *= 1.+.13*crown*tilt;
    transformed.y += .079*crown*tilt;
    transformed = crownHabit(transformed,centre.xz);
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
    float branches = groveRange < 0. ? 0. : max(nearTree(centre,h),groveTree(centre,h));
    vBlend = vec4(fract(sector),smoothstep(.4,.94,lift),branches,fading);
    vMapUv = vec2((kind+.5)/8.,.9);
    vBough = right;
    vApex = vec4(apex,h);
  `);
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <map_fragment>', `
    ${shadow ? '' : stipple + 'if (fleck < max(vBlend.z,vBlend.w)) discard;'}
    // Nearby branches pass in front of the trunk as the observer orbits.
    // Transport both neighbouring profiles in opposite directions, with
    // zero travel at the rim and stem, also in the shadow projection.
    float depth = max(0.,1.-4.26*dot(vCrown.xy,vCrown.xy));
    // 同棵樹共用一個俯角。純俯視只需樹頂，平視只需側面，
    // 斜視維持原三視圖與透明度相依的混合，日影亦同。
    vec4 twig = vec4(0.);
    vec4 topLeaf = vec4(0.);
    if (vBlend.y < 1.) {
      vec2 travel = vec2(.0092*depth*(1.-.62*vBlend.y),0.);
      vec4 side0 = texture2D(map,vProfile.xy+vBlend.x*travel,-.86);
      vec4 side1 = texture2D(map,vProfile.xz-(1.-vBlend.x)*travel,-.86);
      // Favour the better covered sprig only where two directions overlap.
      // This retains small forks through a camera turn without switching
      // views abruptly, and leaves both ends of the blend unchanged.
      float phase = smoothstep(.08,.92,vBlend.x);
      float side = phase + .62*phase*(1.-phase)*(side1.a-side0.a);
      twig = mix(side0,side1,side);
    }
    if (vBlend.y > 0.) {
      vec2 topUV = vMapUv + clamp(vCrown.xy,vec2(-.493),vec2(.493))/vec2(8.,5.);
      topLeaf = texture2D(map,topUV,-.86);
      topLeaf *= 1.-smoothstep(.45,.50,length(vCrown.xy));
      vec2 localNormal = topLeaf.rg - vec2(.5*topLeaf.a);
      topLeaf.rg = mat2(vCrown.z,-vCrown.w,vCrown.w,vCrown.z)*localNormal + vec2(.5*topLeaf.a);
    }
    float heightMix = vBlend.y + .62*vBlend.y*(1.-vBlend.y)*(topLeaf.a-twig.a);
    vec4 sampleLeaf = mix(twig,topLeaf,heightMix);
    diffuseColor.a *= sampleLeaf.a;
  `);
}

export default function canopy(streets) {
  const map = crownTexture();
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
        vec2 xy = (tuft.rg-.5)*2.31;
        vec3 leafNormal = xy.x*vBough + xy.y*vApex.xyz + cross(vBough,vApex.xyz)
          * sqrt(max(.018,1.-dot(xy,xy)));
        // A coarse atlas mip retains few normal variations. Tilt its
        // outer lobes away from the local growth axis in the overhead view.
        vec2 radial = mat2(vCrown.z,-vCrown.w,vCrown.w,vCrown.z)*vCrown.xy;
        vec3 rim = vBough*radial.x + vApex.xyz*radial.y;
        normal = normalize(mat3(viewMatrix)*(leafNormal + vec3(.0,.31,.0) + rim*.83*vBlend.y));
        float limb = 1.-smoothstep(.07,.159,tuft.b);
        float sky = 1.-.92*dot(radial,radial);
        float topLight = .761 + .363*mix(vProfile.w,sky,vBlend.y);
        vec3 tint = mix(vec3(.80,.89,1.08),vec3(1.15,1.06,.83),smoothstep(.16,.72,tuft.b));
        diffuseColor.rgb = mix(diffuseColor.rgb*tint*(.235 + 1.38*tuft.b)*topLight,
          vec3(.096,.058,.031),limb);
      `)
      .replace('#include <opaque_fragment>', `
        #if NUM_DIR_LIGHTS > 0 && defined(RE_Direct)
          vec3 sunlight = directLight.direction;
          vec3 beam = inverseTransformDirection(sunlight,viewMatrix);
          float shelter = 0.;
          // 街道的上游屋簷會在樹冠上投影。逆光時薄葉間保留一圈較暖的透光。
          if (length(vHill.xz)<6345.) {
            // 遮蔽圖記的是離地高度，丘陵上的樹也要以自身根部為原點。
            // 樹梢比內膛先越過鄰屋的投影，不把整棵樹同時壓暗。
            float crownTop = .58 + .39*sqrt(max(0.,depth));
            float lift = vApex.w * mix(vProfile.w,crownTop,vBlend.y);
            vec2 probe = vHill.xz + beam.xz*15.;
            float roof = textureLod(shelterMap,.5+probe/12800.,0.).a*51.;
            shelter = smoothstep(-1.,6.,roof-lift-beam.y*15.);
          }
          ${shade}
          outgoingLight *= 1.-.48*shelter;
          vec3 observer = normalize(vViewPosition);
          float halo = max(0.,-dot(observer,sunlight));
          float facing = dot(normal,observer);
          float back = max(0.,-dot(normal,sunlight)*sign(facing));
          // A broad lobe survives the atlas mips without brightening
          // front-facing patches or sampling the tree a second time.
          float edge = 1.-abs(facing);
          float transmitted = back * (.25 + (.61 + .81*edge) * halo * halo);
          outgoingLight += diffuseColor.rgb * directLight.color * RECIPROCAL_PI
            * vec3(1.22,1.10,.55) * transmitted * tuft.b * (1.-shelter) * (1.-limb);
        #endif
        ${leafIrradiance}
        outgoingLight += diffuseColor.rgb*vec3(.195,.234,.154)*(.51 + .71*tuft.b)*leafLight;
        vec3 crown = mix(diffuseColor.rgb,vec3(.102,.135,.056),.47);
        outgoingLight += crown*leafSky*(.18+.34*tuft.b)*(1.-limb);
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
