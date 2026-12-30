import * as THREE from 'three';
import { onAxis } from './processionLight.js';
import movingDepth from './movingDepth.js';

const capacity = 6;
const near = .17;
const far = 20.5;
const focal = .928;
const faces = [
  [1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0],
  [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1],
  [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0],
];

// 六面各向外多拍一圈。模糊邊緣時取樣不會跨進隔壁那盞燈。
export function fireCameras() {
  return faces.map(([x, y, z, a, b, c]) => {
    const camera = new THREE.PerspectiveCamera(360 * Math.atan(1 / focal) / Math.PI, 1, near, far);
    camera.up.set(a, b, c);
    camera.lookAt(x, y, z);
    return camera;
  });
}

export function lampCenter(p) {
  const axis = onAxis(p);
  const offset = axis && p.holder ? Math.sign(p.z % 100 - 50) * -.62 : 0;
  return new THREE.Vector3(p.x, p.y + (axis ? .43 : .39) * p.size, p.z + offset);
}

// 與火舌的陣風共用兩組相位。以火焰下半截的亮度重心當作移動光源。
export function flameDrift(lamp, t, target) {
  const phase = lamp.x * 73.14 + lamp.z * 19.77;
  const pulse = 9.42 * t + phase;
  const draft = .083 * Math.sin(pulse) + .051 * Math.sin(1.724 * pulse);
  const seed = phase * .19317 - Math.floor(phase * .19317);
  const speed = t * (.95 + seed * .29);
  return target.set(.29 * draft, .019 * Math.sin(pulse * .71),
    .014 * Math.cos(6 * speed + phase)).multiplyScalar(lamp.size);
}

// 相機移動時保留原有圖格。第七盞與第六盞接近等距時先把兩者都淡回遠景。
export function nearestFires(points, eye, limit) {
  const samples = [];
  for (const point of points) {
    const distance = eye.distanceToSquared(point);
    if (distance < 48 ** 2) samples.push({ point, distance });
  }
  samples.sort((a, b) => a.distance - b.distance);
  const edge = samples[limit]?.distance ?? 48 ** 2;
  samples.length = Math.min(samples.length, limit);
  for (const entry of samples) {
    entry.gain = 1 - THREE.MathUtils.smoothstep(entry.distance, edge * .78, edge);
  }
  return samples;
}

// 只在更換燈時收集一次靜物。建築批次橫跨整座城，需在個別實例層級裁剪，
// 否則兩側街屋、千根柱子與所有屋瓦都會被每一盞燈重畫六遍。
function architecture(batches, origin, material) {
  const casters = [];
  const matrix = new THREE.Matrix4();
  const bounds = new THREE.Sphere();
  for (const batch of batches) {
    if (!batch.visible || !batch.castShadow || !batch.count
      || batch.boundingSphere.distanceToPoint(origin) > far) continue;
    const geometry = batch.geometry.userData.distant || batch.geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const hits = [];
    for (let i = 0; i < batch.count; i += 1) {
      batch.getMatrixAt(i, matrix);
      bounds.copy(geometry.boundingSphere).applyMatrix4(matrix);
      if (bounds.radius < .102 || bounds.distanceToPoint(origin) > far) continue;
      // 盆沿只擋住部分燃料。改用下方的柔和遮光錐處理，避免單點投出一個死黑圓盤。
      if (bounds.radius < 1.4 && bounds.center.distanceToSquared(origin) < 1.55 ** 2) continue;
      hits.push(i);
    }
    if (!hits.length) continue;
    const mesh = new THREE.InstancedMesh(geometry, material, hits.length);
    hits.forEach((i, j) => {
      batch.getMatrixAt(i, matrix);
      mesh.setMatrixAt(j, matrix);
    });
    mesh.computeBoundingSphere();
    casters.push(mesh);
  }
  return casters;
}

// 近燈中心沿用原始世界座標。GLSL 以 p+(lamp-p) 重建位置，候選多保留
// 4 公分，涵蓋全城公尺座標的 float32 誤差。門檻 .008 仍由原著色器逐像素判定。
export function shadowStarts(sources, count, lights, starts) {
  for (let i = 0; i < count; i += 1) {
    const p = sources[i];
    let slot = 0;
    while (slot < lights.length) {
      const s = lights[slot];
      if (s.w && Math.abs(p.x - s.x) < .13 && Math.abs(p.y - s.y) < .13
        && Math.abs(p.z - s.z) < .13) break;
      slot += 1;
    }
    starts[i] = slot;
  }
}

export default function fireShadows(renderer, scene, batches, lamps, mobile) {
  const limit = mobile ? 3 : capacity;
  const size = mobile ? 160 : 288;
  const points = lamps.map(lampCenter);
  const emitters = new Map(points.map((point, i) => [point, lamps[i]]));
  const slots = Array.from({ length: limit }, () => ({}));
  const lights = Array.from({ length: capacity }, () => new THREE.Vector4(0, 0, 0, 0));
  const drift = lights.map(() => new THREE.Vector3());
  const actorTop = new Float32Array(capacity);
  const cameras = fireCameras();
  const w = size * 6;
  const h = size * limit * 2;
  const depth = new THREE.DepthTexture(w, h);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.magFilter = THREE.LinearFilter;
  depth.minFilter = THREE.LinearFilter;
  const atlas = new THREE.WebGLRenderTarget(w, h, {
    format: THREE.RedFormat, depthTexture: depth,
  });
  atlas.scissorTest = true;
  const layer = new THREE.Scene();
  layer.matrixWorldAutoUpdate = false;
  const masonry = new THREE.MeshDepthMaterial({
    side: THREE.BackSide, colorWrite: false,
  });
  const mobileObjects = movingDepth();
  const frustum = new THREE.Frustum();
  const clip = new THREE.Matrix4();
  const region = new THREE.Box3();
  const silhouettes = [];
  const nearby = [];
  const moving = [];
  const faceCasters = [];
  const movingOrigin = new THREE.Vector3();
  // 晴天或高空沒有近燈時也要綁定有效的深度比較紋理。WebGL 會在執行
  // 著色器分支前驗證 sampler2DShadow，此時夜間圖集還沒分配。
  const unlit = new THREE.DepthTexture(1, 1);
  unlit.compareFunction = THREE.LessEqualCompare;
  unlit.needsUpdate = true;
  const uniforms = {
    flameAtlas: { value: unlit },
    flameLayout: { value: new THREE.Vector2(1 / size, .5 / limit) },
    flameSources: { value: lights },
    flameDrift: { value: drift },
    flameActorTop: { value: actorTop },
    activeFires: { value: 0 },
  };

  function drawRow(row, point, meshes) {
    layer.overrideMaterial = row < limit ? masonry : mobileObjects;
    atlas.scissor.set(0, row * size, w, size);
    renderer.setRenderTarget(atlas);
    renderer.clearDepth();
    cameras.forEach((camera, face) => {
      camera.position.copy(point);
      if (row < limit) {
        layer.children = meshes;
      } else {
        // 近景骨架在一般相機中關閉了裁剪。以保留擺臂空間的包圍球分派到各個
        // 面，免得每盞燈都把完整人物重畫六次。跨過面接縫時兩面都要畫。
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(clip.multiplyMatrices(
          camera.projectionMatrix, camera.matrixWorldInverse,
        ));
        faceCasters.length = 0;
        for (let j = 0; j < moving.length; j += 1) {
          const index = moving[j];
          if (frustum.intersectsSphere(silhouettes[index])) faceCasters.push(meshes[index]);
        }
        if (!faceCasters.length) return;
        layer.children = faceCasters;
      }
      atlas.viewport.set(face * size, row * size, size, size);
      renderer.setRenderTarget(atlas);
      renderer.render(layer, camera);
    });
    faceCasters.length = 0;
    layer.children = faceCasters;
  }

  function update(camera, cycle, seconds) {
    uniforms.activeFires.value = 0;
    if ((cycle.lamplight ?? cycle.night) < .001 || camera.position.y < 0 || camera.position.y > 122) return;
    const selected = nearestFires(points, camera.position, limit);
    if (!selected.length) return;
    const actors = scene.userData.movingCasters ?? [];
    // 共用這一幀的角色索引和包圍球。先用涵蓋所有近燈的方盒排除遠景，
    // 邊界多留一公尺，入盒後仍按每盞燈原有的距離和逐面視錐判定。
    region.makeEmpty();
    for (const { point } of selected) region.expandByPoint(point);
    region.expandByScalar(far + 1);
    nearby.length = 0;
    for (let i = 0; i < actors.length; i += 1) {
      const mesh = actors[i];
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      if (!silhouettes[i]) silhouettes[i] = new THREE.Sphere();
      const bounds = silhouettes[i];
      bounds.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
      bounds.radius += mesh.isSkinnedMesh ? .46 : .21;
      if (region.intersectsSphere(bounds)) nearby.push(i);
    }
    const previous = renderer.getRenderTarget();
    const clear = renderer.autoClear;
    const refresh = renderer.shadowMap.needsUpdate;
    renderer.autoClear = false;
    renderer.shadowMap.needsUpdate = false;
    try {
      // 上半部只保留固定結構，下半部按當下骨架重繪。動態層空白時不讀舊影。
      for (const slot of slots) {
        if (!selected.some(({ point }) => point === slot.point)) slot.point = null;
      }
      lights.forEach((light) => { light.w = 0; });
      for (const { point, gain } of selected) {
        if (gain < .001) continue;
        let i = slots.findIndex((slot) => slot.point === point);
        if (i === -1) {
          i = slots.findIndex((slot) => !slot.point);
          const walls = architecture(batches, point, masonry);
          drawRow(i, point, walls);
          walls.forEach((mesh) => mesh.dispose());
          slots[i].point = point;
        }
        moving.length = 0;
        let maxY = -1e4;
        for (let j = 0; j < nearby.length; j += 1) {
          const index = nearby[j];
          const s = silhouettes[index];
          if (s.distanceToPoint(point) < far) {
            moving.push(index);
            const top = s.center.y + s.radius;
            if (top > maxY) maxY = top;
          }
        }
        if (moving.length) {
          flameDrift(emitters.get(point), seconds, drift[i]);
          drawRow(i + limit, movingOrigin.addVectors(point, drift[i]), actors);
        }
        actorTop[i] = maxY;
        lights[i].set(point.x, point.y, point.z, moving.length ? gain : -gain);
      }
      uniforms.flameAtlas.value = depth;
      uniforms.activeFires.value = limit;
    } finally {
      renderer.setRenderTarget(previous);
      renderer.shadowMap.needsUpdate = refresh;
      renderer.autoClear = clear;
    }
  }
  function release() {
    if (uniforms.flameAtlas.value === unlit) return;
    uniforms.activeFires.value = 0;
    uniforms.flameAtlas.value = unlit;
    for (const slot of slots) slot.point = null;
    atlas.dispose();
  }
  return { uniforms, update, release };
}

// 只衰減該盞火焰的直射光。月光、另一側的火焰和間接反照仍可照到陰影區。
export const fireVisibility = `
  #ifndef LOCAL_FIRE_SHADOWS
  #define LOCAL_FIRE_SHADOWS
  uniform highp sampler2DShadow flameAtlas;
  uniform vec4 flameSources[${capacity}];
  uniform vec3 flameDrift[${capacity}];
  uniform float flameActorTop[${capacity}];
  uniform int activeFires;
  uniform vec2 flameLayout;
  float lampRange(float d) {
    return (${far}/(${far}-${near}))*(1.-${near}/d);
  }
  float fireDepth(vec3 ray, float row) {
    vec3 a = abs(ray);
    float d = max(max(a.x,a.y),a.z);
    if (d<.21 || d>20.) return 1.;
    float face;
    vec2 span;
    if (d==a.x) {
      face = ray.x>0. ? 0. : 1.;
      span = vec2(ray.z*sign(ray.x),ray.y);
    } else if (d==a.y) {
      face = ray.y>0. ? 2. : 3.;
      span = vec2(ray.x,ray.z*sign(ray.y));
    } else {
      face = ray.z>0. ? 4. : 5.;
      span = vec2(-ray.x*sign(ray.z),ray.y);
    }
    vec2 grid = vec2(1./6.,flameLayout.y);
    vec2 uv = (vec2(face,0.)+.5+span*(${focal}*.5/d))*grid + vec2(0.,row);
    float compare = lampRange(d-.006-d*.0014);
    // 搭配硬體 2×2 雙線性深度比較，5 次旋轉樣本即可重現柔和半影並減半紋理頻寬。
    float spread = min(.026,.94*flameLayout.x + .0085*smoothstep(.55,4.1,d));
    vec2 width = grid*spread;
    vec2 a1 = width*vec2(.84,.36);
    vec2 a2 = width*vec2(-.36,.84);
    return .28*texture(flameAtlas,vec3(uv,compare))
      + .18*(texture(flameAtlas,vec3(uv+a1,compare))+texture(flameAtlas,vec3(uv-a1,compare))
        + texture(flameAtlas,vec3(uv+a2,compare))+texture(flameAtlas,vec3(uv-a2,compare)));
  }
  float flameReachFrom(vec3 lamp, vec3 p, vec3 n, float fallback, int first) {
    if (activeFires==0) return fallback;
    for (int i=first; i<${capacity}; ++i) {
      if (i>=activeFires) break;
      vec4 selected = flameSources[i];
      vec3 diff = lamp-selected.xyz;
      if (selected.w==0. || dot(diff,diff)>.008) continue;
      vec3 ray = p-selected.xyz;
      float r2 = dot(ray,ray);
      if (r2>=400.) return fallback;
      ray += n*(.009+.83*flameLayout.x*sqrt(r2));
      float row = float(i)*flameLayout.y;
      float access = fireDepth(ray,row);
      // 當光源與受光點皆高於該燈附近所有活動角色頂部時，動態角色不可能遮擋此光線。
      if (selected.w>0. && access>.001 && (selected.y<=flameActorTop[i] || p.y<=flameActorTop[i])) {
        access = min(access,fireDepth(ray-flameDrift[i],row+.5));
      }
      return mix(fallback,access,abs(selected.w));
    }
    return fallback;
  }
  float flameReach(vec3 lamp, vec3 p, vec3 n, float fallback) {
    return flameReachFrom(lamp,p,n,fallback,0);
  }
  #endif
`;
