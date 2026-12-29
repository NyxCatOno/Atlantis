import { landscapeHeight } from './flight.js';
import { shafts } from './caustics.js';
import draught from './draught.js';
import waterDetail from './waterDetail.js';
import * as THREE from 'three';

// 以折射率 1.333 計算光線穿過平水面的位置。求出水上水平距離後，
// 將同一個魚身或石樁頂點投影到視線上。只改相機投影，光照和陰影仍用真實位置。
const projection = `
  #include <project_vertex>
  if (fromAbove) {
    vec3 world = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
    submergedPoint = world;
    float height = max(.10,cameraPosition.y);
    float depth = max(.001,-world.y);
    float span = length(world.xz-cameraPosition.xz);
    float eta = .7502;
    float k = 1.-eta*eta;
    float x = span*height/(height+eta*depth);
    for (int j=0;j<4;j++) {
      float invD = inversesqrt(height*height+k*x*x);
      float slope = 1.+eta*depth*height*height*invD*invD*invD;
      x -= (x+depth*x*eta*invD-span)/slope;
    }
    float ratio = eta*inversesqrt(height*height+k*x*x);
    opticalPath = depth*sqrt(1.+x*x*ratio*ratio);
    // 鏡頭穿過水線時，讓水下物體的視深連續回到實際深度。
    float lens = smoothstep(.16,.83,height);
    world.y += max(0.,-world.y)*(1.-height*ratio)*lens;
    opticalPath = mix(distance(cameraPosition,submergedPoint),opticalPath,lens);
    gl_Position = projectionMatrix * (viewMatrix*vec4(world,1.));
  } else {
    submergedPoint = vec3(0.);
    opticalPath = 0.;
  }
`;

function bend(material, fromAbove, light, hull = false) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.defines = { ...material.defines, SUBMERGED_RECEIVER: 1 };
  material.customProgramCacheKey = () => `${key}/subsurface/${hull}`;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.fromAbove = fromAbove;
    Object.assign(shader.uniforms,light);
    const uniforms = 'uniform bool fromAbove; varying float opticalPath; varying vec3 submergedPoint;\n';
    shader.vertexShader = uniforms + shader.vertexShader.replace('#include <project_vertex>', projection);
    shader.fragmentShader = uniforms + shafts + shader.fragmentShader.replace('#include <opaque_fragment>', `
      ${hull ? `
        if (submergedPoint.y > .21) discard;
        // 水線以下是浸濕的木料。遮去天空直射的環境高光，保留偏藍的水下散射。
        float soak = smoothstep(-.02,.69,-submergedPoint.y);
        outgoingLight *= mix(vec3(.126,.174,.218),vec3(.029,.082,.124),soak);
        outgoingLight += vec3(.0006,.041,.059)*soak;
      ` : ''}
      if (fromAbove) outgoingLight *= focusedLight(submergedPoint);
      #include <opaque_fragment>
      if (fromAbove) gl_FragColor.a = clamp(opticalPath/24.,.012,1.);
    `);
  };
}

// 在水面附近才繪製海床。這個圖層只含淹沒的物件和同一組日月光，無須再畫整座城市。
export function transmission({ x, y, z }, night, terrain) {
  if (y < .061 || y >= 23 || night >= .97) return 0;
  const r = Math.hypot(x, z);
  // 出海後沿實際岸線淡出。運河兩邊的山坡不觸發海床繪製。
  const coast = z > 5900 && terrain ? 13 + terrain(x, z) * 1.8 : Infinity;
  const margin = Math.min(coast, Math.max(250 - r, r - 350), Math.max(550 - r, r - 750),
    Math.max(1050 - r, r - 1350), Math.max(Math.abs(x) - 25, 1350 - z, z - 6350));
  const { smoothstep } = THREE.MathUtils;
  return smoothstep(y, .061, .154) * (1 - smoothstep(y, 13, 23))
    * (1 - smoothstep(margin, 13, 23)) * (1 - smoothstep(night, .63, .97));
}

export default function refraction(scene, mobile, uniforms, light) {
  const layer = 5;
  const camera = new THREE.PerspectiveCamera();
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  target.texture.name = 'Διάθλασις';
  const fromAbove = { value: false };
  const lens = { value: 0 };
  // 額外保留四邊的取樣範圍，讓螢幕邊緣的波紋也能折射畫面以外的物件。
  const overscan = .87;
  uniforms.belowFrame = { value: overscan };
  uniforms.below = { value: target.texture };
  uniforms.clarity = lens;
  const originals = new Map();
  const membranes = [];
  let pool;
  let terrain;
  let showHulls;
  function prepare() {
    pool = scene.getObjectByName('水下世界');
    const coast = scene.getObjectByName('coastal plain');
    if (coast) terrain = landscapeHeight(coast.geometry);
    const configured = new Set();
    scene.children.forEach((o) => { if (o.isLight) o.layers.enable(layer); });
    pool.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (!materials.every((m) => m.isMeshStandardMaterial)) return;
      mesh.layers.enable(layer);
      originals.set(mesh, mesh.frustumCulled);
      for (const material of materials) {
        if (configured.has(material)) continue;
        bend(material, fromAbove, light);
        if (material.transparent) membranes.push({ material });
        configured.add(material);
      }
    });
    const fleet = scene.getObjectByName('環港船隊');
    if (fleet) {
      const timber = new THREE.MeshStandardMaterial({
        vertexColors: true, side: THREE.DoubleSide, roughness: .71,
      });
      bend(timber, fromAbove, light, true);
      showHulls = draught(fleet, pool, layer, timber);
    }
  }
  function update(eye, visible) {
    const budget = eye.userData?.quality;
    // 效能模式只有貼近水面時才畫低解析度的魚群與海床。切換回一般水面
    // 時仍依照原先的手動設定，包含關閉折射。
    const fast = budget?.performance;
    const off = (!fast && budget?.water === 0) || budget?.refraction === 0;
    if (off && (target.width > 1 || target.height > 1)) target.setSize(1, 1);
    lens.value = visible && !off ? transmission(eye.position, uniforms.nightLight.value, terrain) : 0;
    if (fast) lens.value *= 1 - THREE.MathUtils.smoothstep(eye.position.y, 4, 7);
    if (lens.value <= .001) lens.value = 0;
    pool.userData.throughSurface = lens.value > 0;
  }
  const color = new THREE.Color();
  const prevMatrix = new Float32Array(16);
  let hasPrev = false;
  let prevAspect = 0;
  let prevFov = 0;
  let prevPop = -1;
  let prevQuality = -1;
  let prevRevision;
  let prevSunX = NaN;
  let prevTick = -1;
  function draw(renderer, eye, time) {
    if (!lens.value) {
      if (hasPrev) showHulls?.(null);
      hasPrev = false;
      return;
    }
    const tick = Math.floor(30 * time);
    const pop = eye.userData.population;
    const pct = waterDetail(eye);
    const revision = eye.userData.settingsRevision;
    const sunX = uniforms.sunDirection.value.x;
    const m = eye.matrixWorld.elements;
    let same = hasPrev && revision === prevRevision && eye.aspect === prevAspect && eye.fov === prevFov
      && pop === prevPop && pct === prevQuality && sunX === prevSunX && tick === prevTick;
    if (same) {
      for (let i = 0; i < 16; i += 1) {
        if (m[i] !== prevMatrix[i]) { same = false; break; }
      }
    }
    if (same) return;
    const size = eye.userData.quality?.refraction ?? (mobile ? 608 : 1152);
    target.setSize(Math.round(size * Math.min(1, eye.aspect)),
      Math.round(size / Math.max(1, eye.aspect)));
    camera.position.copy(eye.position);
    camera.quaternion.copy(eye.quaternion);
    camera.projectionMatrix.copy(eye.projectionMatrix);
    camera.projectionMatrix.elements[0] *= overscan;
    camera.projectionMatrix.elements[5] *= overscan;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.layers.set(layer);
    const saved = renderer.getRenderTarget();
    const pending = renderer.shadowMap.needsUpdate;
    const { background } = scene;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(color);
    const { visible } = pool;
    try {
      scene.background = null;
      renderer.shadowMap.needsUpdate = false;
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(target);
      renderer.clear();
      pool.visible = true;
      fromAbove.value = true;
      showHulls?.(eye.position);
      // 折射緩衝的 alpha 是光程。不能讓透明魚鰭把遠方海床的距離混入前景。
      for (const state of membranes) {
        const { material } = state;
        state.blending = material.blending;
        state.depthWrite = material.depthWrite;
        material.blending = THREE.NoBlending;
        material.depthWrite = true;
      }
      // 水下的物體會比原來看起來淺，因此未折射的包圍球不足以剔除視域之外的魚群。
      originals.forEach((_, mesh) => { mesh.frustumCulled = false; });
      renderer.render(scene, camera);
      prevMatrix.set(m);
      prevAspect = eye.aspect;
      prevFov = eye.fov;
      prevPop = pop;
      prevQuality = pct;
      prevRevision = revision;
      prevSunX = sunX;
      prevTick = tick;
      hasPrev = true;
    } finally {
      for (const { material, blending, depthWrite } of membranes) {
        material.blending = blending;
        material.depthWrite = depthWrite;
      }
      originals.forEach((culled, mesh) => { mesh.frustumCulled = culled; });
      fromAbove.value = false;
      pool.visible = visible;
      renderer.setRenderTarget(saved);
      renderer.setClearColor(color, alpha);
      renderer.shadowMap.needsUpdate = pending;
      scene.background = background;
    }
  }
  return { update, prepare, draw };
}
