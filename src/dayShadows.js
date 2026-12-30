import * as THREE from 'three';
import movingDepth from './movingDepth.js';
import { solarFilter, solarPenumbra } from './solarPenumbra.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3();
const rise = new THREE.Vector3();
const axis = new THREE.Vector3();

// 舊版把同一張圖的範圍一次放大四倍，飛過屋頂時整座城的細節會跳動。
// 依高度連續擴張，並把像素中心對齊光源的右軸、上軸，平移鏡頭不挪動陰影。
export function solarRadius(y) {
  return Math.min(2070, 78 + 1.85 * Math.max(0, y - 56) + 2.6 * Math.max(0, y - 92));
}

export function alignShadow(center, light, pitch) {
  right.crossVectors(up, light).normalize();
  rise.crossVectors(light, right);
  const dx = center.dot(right);
  const dy = center.dot(rise);
  return center.addScaledVector(right, Math.round(dx / pitch) * pitch - dx)
    .addScaledVector(rise, Math.round(dy / pitch) * pitch - dy);
}

function viewCenter(target, camera, radius) {
  const { position } = camera;
  const { y } = position;
  const air = smoothstep(y, 60, 140);
  camera.getWorldDirection(axis);
  const ground = lerp(clamp(y - 1.6, 1, 53), 16, air);
  const lookAhead = Math.min((y - ground) / Math.max(.39, -axis.y), radius * 1.43);
  target.copy(position).addScaledVector(axis, lerp(9, lookAhead, air));
  target.y = ground;
  // 升至全城上空時固定於王島。飛往外城仍然跟隨相機。
  const city = smoothstep(y, 362, 650) * (1 - smoothstep(target.length(), 360, 1290));
  target.x *= 1 - city;
  target.z *= 1 - city;
  return target;
}

function frame(camera, radius, focus, direction, reach) {
  Object.assign(camera, {
    left: -radius, right: radius, top: radius, bottom: -radius, near: .1, far: 2 * reach,
  });
  camera.position.copy(focus).addScaledVector(direction, reach);
  camera.lookAt(focus);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// 街屋、城牆與屋頂的簡化遠層獨立於相機所見的批次。
// 在 visibility 裁去街坊前複製實例，保留上游投下長影的建物。
function horizon(source, material) {
  const shadow = new THREE.Scene();
  const model = new THREE.Matrix4();
  for (const obj of source.children) {
    if (!obj.castShadow || !obj.isInstancedMesh || obj.material.alphaTest
      || obj.customDepthMaterial || obj.geometry.userData.detailDistance) continue;
    const geometry = obj.geometry.userData.distant || obj.geometry;
    if (geometry.attributes.position.count > 110) continue;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const scale = geometry.boundingSphere.radius;
    const instances = [];
    for (let i = 0; i < obj.count; i += 1) {
      obj.getMatrixAt(i, model);
      const m = model.elements;
      if (Math.hypot(m[4], m[5], m[6]) * scale < .48) continue;
      const width = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[8], m[9], m[10]));
      if (width * scale > .78) instances.push(i);
    }
    if (instances.length) {
      const batch = new THREE.InstancedMesh(geometry, material, instances.length);
      instances.forEach((index, i) => {
        obj.getMatrixAt(index, model);
        batch.setMatrixAt(i, model);
      });
      batch.computeBoundingSphere();
      shadow.add(batch);
    }
  }
  return shadow;
}

const varyings = `
  varying vec3 vMovingSun;
  varying vec3 vDistantSun;
  #ifdef SUBMERGED_RECEIVER
    varying float vSeaPath;
  #endif
  uniform vec4 sunPitch;
  #ifdef HARBOR_SURFACE
    varying vec3 vHarborSun;
    uniform vec2 harborBlend;
  #endif
`;

const project = `
  #include <shadowmap_vertex>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    #ifdef SUBMERGED_RECEIVER
      // 對水下受光面沿折射後的日光回推到水面，與穿過海水的光束相接。
      // 船身和帆都在波面附近或以上，無須讓水下的部分再向海床投一次影。
      vec3 beam = -refract(-lightSource,vec3(0.,1.,0.),.7502);
      vSeaPath = max(0.,-worldPosition.y)/max(.65,beam.y);
      vec4 waterEntry = worldPosition + vec4(vSeaPath*beam,0.);
      vMovingSun = (movingSun * waterEntry).xyz;
    #else
      vMovingSun = (movingSun * (worldPosition + vec4(shadowWorldNormal * sunPitch.x, 0.))).xyz;
    #endif
    vDistantSun = (distantSun * (worldPosition + vec4(shadowWorldNormal * sunPitch.y, 0.))).xyz;
    #ifdef HARBOR_SURFACE
      vHarborSun = (harborSun * worldPosition).xyz;
    #endif
  #endif
`;

// 左格是每幀重繪的行人、車馬與帆船，中格是街廓，右格補足水面船影。以同一盞日月光合併
// 遮蔽，火光和天空散射仍保留。平面影僅在走出骨架投影區後逐漸交接。
const farEdge = '.986';
const compare = `
  uniform highp sampler2DShadow solarAtlas;
  uniform vec3 sunBlend;
  float edgeDistance(vec2 p) {
    return max(abs(p.x), abs(p.y));
  }
  float cityShadow(vec3 uv, float light) {
    float edge = smoothstep(.74,${farEdge},edgeDistance(uv.xy*2.-1.));
    if (edge>0.) {
      float weight = 1. - smoothstep(.77,.99,edgeDistance(vDistantSun.xy));
      float farLight = 1.;
      if (weight>0. && abs(vDistantSun.z)<.99) {
        vec3 tile = vDistantSun * vec3(.1875,.5,.5) + vec3(.5625,.5,.5-sunPitch.w);
        farLight = mix(1.,texture(solarAtlas,tile),weight);
      }
      light = mix(light,farLight,edge);
    }
    float limit = max(edgeDistance(vMovingSun.xy),abs(vMovingSun.z));
    float weight = sunBlend.x * (1. - smoothstep(.65,.974,limit));
    #ifdef PAVEMENT_SHADOW
      #ifdef FOOTSTEP_SHADOW
        return light * (1. - weight) * sunBlend.z;
      #else
        return light * (1. - weight * sunBlend.y) * sunBlend.z;
      #endif
    #else
      float harbor = 1.;
      #ifdef HARBOR_SURFACE
        float fill = harborBlend.x * (1.-smoothstep(.75,.983,edgeDistance(vHarborSun.xy)));
        if (fill>.001 && weight<.999 && light>.001 && abs(vHarborSun.z)<.99) {
          vec3 q = vHarborSun * vec3(.125,1./3.,.5) + vec3(.875,1./3.,.5-harborBlend.y);
          vec3 du = vec3(.29,.22,0.) / float(SUN_TILE);
          vec3 dv = vec3(-.08,.78,0.) / float(SUN_TILE);
          float seaLight = .28*texture(solarAtlas,q)
            + .18*(texture(solarAtlas,q+du) + texture(solarAtlas,q-du)
              + texture(solarAtlas,q+dv) + texture(solarAtlas,q-dv));
          harbor = mix(1.,seaLight,fill);
        }
      #endif
      float litFraction = 1.;
      if (weight>.001 && light>.001) {
        vec3 p = vMovingSun * vec3(.1875,.5,.5) + vec3(.1875,.5,.5-sunPitch.z);
        vec2 dx = vec2(.2475,0.)/float(SUN_TILE);
        vec2 dy = vec2(0.,.66)/float(SUN_TILE);
        #ifdef SUBMERGED_RECEIVER
          // 越深的水層越難辨認細索的影子，依光程放寬取樣孔徑。
          float blur = min(.21,.0155*vSeaPath)/max(.001,sunPitch.x);
          dx *= 1.+blur;
          dy *= 1.+blur;
        #endif
        litFraction = .32*texture(solarAtlas,p)
          + .17*(texture(solarAtlas,p+vec3(dx,0.))+texture(solarAtlas,p-vec3(dx,0.))
            +texture(solarAtlas,p+vec3(dy,0.))+texture(solarAtlas,p-vec3(dy,0.)));
        #ifdef SUBMERGED_RECEIVER
          vec3 a = vec3((dx+dy)*.447,0.);
          vec3 b = vec3((dy-dx)*.447,0.);
          float ring = texture(solarAtlas,p+a)+texture(solarAtlas,p-a)
            + texture(solarAtlas,p+b)+texture(solarAtlas,p-b);
          litFraction = mix(litFraction,ring*.25,.51);
          litFraction = mix(litFraction,1.,.27*smoothstep(.25,12.,vSeaPath));
        #endif
      }
      return min(light, mix(harbor, litFraction, weight));
    #endif
  }
`;

function receivers(uniforms, size, mobile) {
  const patched = new WeakSet();
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const fragment = (mobile ? chunk : solarPenumbra(chunk))
    // 在過渡帶外側，cityShadow 會完全以遠層取代近層。
    // 梯度已在條件之前計算，保留邊線內側的全部 PCF 樣本。
    .replace('bool frustumTest = inFrustum &&',
      `bool frustumTest = inFrustum && edgeDistance(shadowCoord.xy*2.-1.) < ${farEdge} &&`)
    .replace('float shadow = 1.0;', 'if ( shadowIntensity <= 0.0 ) return 1.0;\n\t\tfloat shadow = 1.0;')
    .replace(
      'return mix( 1.0, shadow, shadowIntensity );',
      'return mix(1.,cityShadow(shadowCoord.xyz,shadow),shadowIntensity);',
    );
  function install(material, mesh) {
    if (!material?.isMaterial || patched.has(material)) return;
    patched.add(material);
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    const flags = (material.isShadowMaterial ? '#define PAVEMENT_SHADOW\n' : '')
      + (mesh.geometry.attributes.strength ? '#define FOOTSTEP_SHADOW\n' : '')
      + (mesh.isWater ? '#define HARBOR_SURFACE\n' : '');
    material.customProgramCacheKey = () => key + '/solar/' + size + (mobile ? '/fixed' : '/disc') + flags;
    material.onBeforeCompile = function compile(shader, renderer) {
      before.call(this, shader, renderer);
      if (shader.vertexShader.includes('varying vec3 vMovingSun;')
        || !shader.vertexShader.includes('#include <shadowmap_vertex>')) return;
      Object.assign(shader.uniforms, uniforms);
      const light = material.defines?.SUBMERGED_RECEIVER ? 'uniform vec3 lightSource;\n' : '';
      shader.vertexShader = flags + varyings + light + 'uniform mat4 movingSun, distantSun, harborSun;\n'
        + shader.vertexShader.replace('#include <shadowmap_vertex>', project);
      shader.fragmentShader = '#define SUN_TILE ' + size + '\n' + flags + varyings + compare
        + shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', fragment);
    };
  }
  return (mesh) => {
    if (!mesh.receiveShadow || !mesh.isMesh) return;
    const { material } = mesh;
    if (Array.isArray(material)) material.forEach((part) => install(part, mesh));
    else install(material, mesh);
  };
}

// 依主相機切換乘客細節，取可見姿勢的世界矩陣供日光和火盆共用。
// 不帶進舊的地面貼影，也不在深度繪製中依燈具距離另選一次 LOD。
export function collectCasters(groups, camera, collections, receive) {
  const { live, fleet, boats, crowds } = collections;
  live.length = 0;
  fleet.length = 0;
  boats.length = 0;
  crowds.length = 0;
  for (const root of groups) {
    if (!root.visible) continue;
    root.updateMatrixWorld();
    root.traverseVisible((mesh) => {
      if (mesh.isLOD) mesh.update(camera);
      if (!mesh.isMesh || !mesh.material.visible) return;
      receive(mesh);
      if (mesh.material.transparent || mesh.material.isShadowMaterial) return;
      if (!mesh.isInstancedMesh) live.push(mesh);
      else if (root.name === '環港船隊') fleet.push(mesh);
      else if (mesh.material.userData.crowdClock) crowds.push(mesh);
      if (root.name === '環港船隊' && (mesh.isInstancedMesh || mesh.parent.parent === root)) {
        boats.push(mesh);
      }
    });
  }
}

export default function dayShadows(renderer, scene, sun, mobile) {
  const size = Math.min(mobile ? 888 : 1536, 3 * Math.floor(renderer.capabilities.maxTextureSize / 8));
  const harborSize = size * 2 / 3;
  const texture = new THREE.DepthTexture(size * 2 + harborSize, size);
  texture.compareFunction = THREE.LessEqualCompare;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const atlas = new THREE.WebGLRenderTarget(size * 2 + harborSize, size, {
    format: THREE.RedFormat, depthTexture: texture,
  });
  atlas.scissorTest = true;
  const local = new THREE.Scene();
  local.matrixWorldAutoUpdate = false;
  local.overrideMaterial = movingDepth();
  const distant = horizon(scene, new THREE.MeshDepthMaterial({
    side: THREE.BackSide, colorWrite: false,
  }));
  const nearCamera = new THREE.OrthographicCamera();
  const farCamera = new THREE.OrthographicCamera();
  const water = scene.children.find((item) => item.isWater);
  const harbor = new THREE.Scene();
  harbor.matrixWorldAutoUpdate = false;
  harbor.overrideMaterial = local.overrideMaterial;
  const harborCamera = new THREE.OrthographicCamera();
  const harborSun = new THREE.Matrix4();
  const harborView = new THREE.Frustum();
  const vessel = new THREE.Matrix4();
  const hull = new THREE.Sphere();
  const harborBlend = new THREE.Vector2();
  const movingSun = new THREE.Matrix4();
  const distantSun = new THREE.Matrix4();
  const pitch = new THREE.Vector4();
  const disc = new THREE.Vector3();
  const blend = new THREE.Vector3();
  const uniforms = {
    movingSun: { value: movingSun },
    distantSun: { value: distantSun },
    harborSun: { value: harborSun },
    harborBlend: { value: harborBlend },
    solarAtlas: { value: texture },
    sunPitch: { value: pitch },
    solarFilter: { value: disc },
    sunBlend: { value: blend },
  };
  const receive = receivers(uniforms, size, mobile);
  scene.traverse(receive);
  const roots = scene.children.filter(({ name }) => ['行人', 'carriages', '環港船隊', 'Θεαταί'].includes(name));
  const live = [];
  const fleet = [];
  const crowds = [];
  const casters = { live, fleet, crowds, boats: harbor.children };
  scene.userData.movingCasters = live;
  const center = new THREE.Vector3();
  const target = new THREE.Vector3();
  const last = new THREE.Vector3();
  const farTarget = new THREE.Vector3();
  const lastFar = new THREE.Vector3();
  const location = new THREE.Vector3();
  let lastResolution = 0;
  let lastRadius = 0;
  let lastWidth = 0;

  function expose(column, layer, camera, width = size) {
    atlas.scissor.set(column * size, 0, width, width);
    atlas.viewport.copy(atlas.scissor);
    renderer.setRenderTarget(atlas);
    renderer.clearDepth();
    renderer.render(layer, camera);
  }

  // 船隊依主鏡位重排，整批關閉了 Three.js 視錐剔除。僅投影區內有船時才提交該批。
  // 以船心為圓心，保留 fleet.js 的 14 m 桅頂範圍，另留 6 m 給帆桁與船身擺動。
  function castsOnWater(mesh) {
    if (!mesh.isInstancedMesh || mesh.frustumCulled) return true;
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, vessel);
      vessel.premultiply(mesh.matrixWorld);
      hull.center.setFromMatrixPosition(vessel);
      hull.radius = 20 * vessel.getMaxScaleOnAxis();
      if (harborView.intersectsSphere(hull)) return true;
    }
    return false;
  }

  // 更新光線方向在人物動作之前，讓遠景輪廓和本幀姿勢用相同的光。
  function advance(camera, direction) {
    const radius = solarRadius(camera.position.y);
    viewCenter(center, camera, radius);
    const texel = radius * 2 / sun.shadow.mapSize.x;
    const turn = (mobile ? .0036 : .0018) * (1 + smoothstep(radius, 260, 1560));
    const changed = lastResolution !== sun.shadow.mapSize.x
      || last.distanceToSquared(direction) > turn ** 2
      || center.distanceToSquared(target) > (.044 * radius) ** 2
      || Math.abs(lastRadius - radius) > .004 * radius;
    if (changed) {
      last.copy(direction);
      lastResolution = sun.shadow.mapSize.x;
      lastRadius = radius;
      alignShadow(target.copy(center), direction, texel);
      const c = sun.shadow.camera;
      Object.assign(c, { left: -radius, right: radius, top: radius, bottom: -radius });
      c.updateProjectionMatrix();
      const filter = solarFilter(lastResolution, texel, c.far - c.near, mobile);
      disc.set(filter.contact, filter.radius, filter.maxSlope);
      sun.shadow.normalBias = filter.normalBias;
      sun.shadow.bias = filter.bias;
      renderer.shadowMap.needsUpdate = true;
    }
    sun.target.position.copy(target);
    sun.position.copy(target).addScaledVector(direction, 2500);
  }

  // 水下也會綁定比較取樣器。停用後只保留一格合法的深度紋理，
  // 將動態權重歸零，重啟時強制刷新兩層靜態投影。
  let fallback;
  function suspend() {
    if (fallback && uniforms.solarAtlas.value === fallback) return;
    if (!fallback) {
      fallback = new THREE.DepthTexture(1, 1);
      fallback.compareFunction = THREE.LessEqualCompare;
      fallback.needsUpdate = true;
    }
    uniforms.solarAtlas.value = fallback;
    atlas.dispose();
    live.length = 0;
    blend.set(0, 0, 0);
    disc.set(0, 0, 0);
    harborBlend.x = 0;
    lastResolution = 0;
    lastWidth = 0;
  }

  function draw(camera, direction) {
    uniforms.solarAtlas.value = texture;
    collectCasters(roots, camera, casters, receive);
    const { y } = camera.position;
    const air = smoothstep(y, 64, 108);
    const width = Math.min(2860, 438 + lastRadius * 2.3);
    const background = lastFar.distanceToSquared(direction) > (mobile ? .012 : .006) ** 2
      || farTarget.distanceToSquared(center) > (.052 * width) ** 2
      || Math.abs(lastWidth - width) > .037 * width;
    const radius = 26 + air * Math.min(1650, lastRadius * .86);
    const reach = radius * 1.62;
    local.children.length = 0;
    if (sun.intensity > .001) {
      const coverage = 1 - smoothstep(2 * radius / size, .46, .82);
      if (coverage > .001) {
        for (const mesh of live) {
          location.setFromMatrixPosition(mesh.matrixWorld);
          if (location.distanceToSquared(center) < (radius * 2.1 + 13) ** 2) local.children.push(mesh);
        }
      }
      if (radius >= 78) local.children.push(...fleet);
      // 低空能看見場邊的密集短影。影圖一格大於人身寬度時漸退，避免遠處閃爍。
      local.overrideMaterial.uniforms.crowdWeight.value = coverage;
      if (coverage > .001) {
        for (const mesh of crowds) {
          if (radius > 67 || mesh.geometry.attributes.position.count > 100) local.children.push(mesh);
        }
      }
    }
    blend.set(Number(local.children.length > 0), 1 - air, smoothstep(sun.intensity, .015, 1.46));
    const afloat = water?.visible && harbor.children.length && sun.intensity > .001;
    harborBlend.x = afloat ? 1 - smoothstep(y, 119, 184) : 0;
    if (!background && !local.children.length && !harborBlend.x) return;
    const previous = renderer.getRenderTarget();
    const auto = renderer.autoClear;
    const pending = renderer.shadowMap.needsUpdate;
    renderer.autoClear = false;
    renderer.shadowMap.needsUpdate = false;
    try {
      if (background) {
        lastFar.copy(direction);
        lastWidth = width;
        const spacing = width * 2 / size;
        alignShadow(farTarget.copy(center), direction, spacing);
        frame(farCamera, width, farTarget, direction, 3620);
        distantSun.multiplyMatrices(farCamera.projectionMatrix, farCamera.matrixWorldInverse);
        pitch.y = .63 * spacing;
        pitch.w = .26 * spacing / (farCamera.far - farCamera.near);
        expose(1, distant, farCamera);
      }
      if (local.children.length) {
        const spacing = radius * 2 / size;
        alignShadow(location.copy(center), direction, spacing);
        frame(nearCamera, radius, location, direction, reach);
        movingSun.multiplyMatrices(nearCamera.projectionMatrix, nearCamera.matrixWorldInverse);
        pitch.x = .87 * spacing;
        pitch.z = .38 * spacing / (nearCamera.far - nearCamera.near);
        expose(0, local, nearCamera);
      }
      // 橋面和觀景塔的近景投影以相機高度為基準，無法覆蓋腳下整片海面。
      // 額外沿視線投至水位，固定日照時也使用當幀船姿及帆布受風量。
      if (harborBlend.x) {
        camera.getWorldDirection(axis);
        const extent = 86 + .93 * Math.max(0, y - 47) + 75 * smoothstep(axis.y, -.6, -.09);
        const spacing = 2 * extent / harborSize;
        const lead = Math.min(.55 * extent, (y + 7) / Math.max(.12, -axis.y));
        location.copy(camera.position).addScaledVector(axis, lead);
        location.y = 1;
        alignShadow(location, direction, spacing);
        frame(harborCamera, extent, location, direction, 412);
        harborSun.multiplyMatrices(harborCamera.projectionMatrix, harborCamera.matrixWorldInverse);
        harborBlend.y = .13 * spacing / (harborCamera.far - harborCamera.near);
        harborView.setFromProjectionMatrix(harborSun);
        let count = 0;
        for (const mesh of harbor.children) {
          if (castsOnWater(mesh)) {
            harbor.children[count] = mesh;
            count += 1;
          }
        }
        harbor.children.length = count;
        if (count) expose(2, harbor, harborCamera, harborSize);
        else harborBlend.x = 0;
      }
    } finally {
      renderer.setRenderTarget(previous);
      renderer.autoClear = auto;
      renderer.shadowMap.needsUpdate = pending;
    }
  }
  return { advance, draw, suspend, uniforms };
}
