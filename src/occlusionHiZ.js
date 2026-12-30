import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import forestFrustum from './forestFrustum.js';
import travelFrustum, { currentInstances, trackInstances } from './travelFrustum.js';
import mirrorWalls from './mirrorWalls.js';
import { behindTemple, templeScreens } from './templeScreen.js';

const cellSize = 36;
const captureFrame = 3;
const depthLayer = 6;
const identity = new THREE.Matrix4();
const suburbs = new Set(['外城里坊', '外城露臺', '外城柱廊']);

// 從靜態預通取每一個原始深度，包含非整數縮放時跨在兩格之間的像素。
// 線性距離向上量化為每格 4 m。255 永遠表示未知（天空、超出範圍）。
const vertexShader = `
  in vec3 position;
  void main() { gl_Position = vec4(position.xy, 0., 1.); }
`;
const reduceDepth = `
  precision highp float;
  precision highp int;
  uniform highp sampler2D source;
  uniform vec2 planes;
  out vec4 result;
  void main() {
    ivec2 size = textureSize(source, 0);
    ivec2 grid = ivec2(GRID_X, GRID_Y);
    ivec2 pixel = ivec2(gl_FragCoord.xy);
    ivec2 lo = pixel * size / grid;
    ivec2 hi = ((pixel + 1) * size + grid - 1) / grid;
    float d = 0.;
    for (int y = lo.y; y < hi.y; ++y) {
      for (int x = lo.x; x < hi.x; ++x)
        d = max(d, texelFetch(source, ivec2(x, y), 0).r);
    }
    float z = planes.x * planes.y / (planes.y * (1. - d) + planes.x * d);
    result = vec4(min(255., ceil(z * .25)) / 255., 0., 0., 1.);
  }
`;
// 四個相鄰的最大值打包為一個 RGBA8，WebGL2 可攜的讀回格式，標準 2 KiB，1080p 以上 8 KiB。
const packDepth = `
  precision highp float;
  precision highp int;
  uniform highp sampler2D source;
  out vec4 result;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy) * ivec2(16, 4);
    vec4 depth = vec4(0.);
    for (int j = 0; j < 4; ++j) {
      for (int i = 0; i < 4; ++i) {
        ivec2 q = p + ivec2(i, j);
        depth = max(depth, vec4(
          texelFetch(source, q, 0).r, texelFetch(source, q + ivec2(4, 0), 0).r,
          texelFetch(source, q + ivec2(8, 0), 0).r, texelFetch(source, q + ivec2(12, 0), 0).r));
      }
    }
    result = depth;
  }
`;

function depthReader(renderer, width) {
  const height = width / 2;
  const gl = renderer.getContext();
  if (!gl.fenceSync || !gl.getBufferSubData) return null;
  const buffer = gl.createBuffer();
  if (!buffer) return null;
  const options = {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
  };
  const small = new THREE.WebGLRenderTarget(width * 4, height * 4, options);
  const packed = new THREE.WebGLRenderTarget(width / 4, height, options);
  const planes = new THREE.Vector2();
  function pass(fragmentShader, source) {
    return new FullScreenQuad(new THREE.RawShaderMaterial({
      vertexShader, fragmentShader, glslVersion: THREE.GLSL3,
      uniforms: { source: { value: source }, planes: { value: planes } },
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    }));
  }
  const reduce = pass(reduceDepth.replace('GRID_X', width * 4).replace('GRID_Y', height * 4), null);
  const pack = pass(packDepth, small.texture);
  let fence;
  function cancel() {
    if (fence) gl.deleteSync(fence);
    fence = null;
  }
  return {
    cancel,
    capture(target, camera) {
      planes.set(camera.near, camera.far);
      reduce.material.uniforms.source.value = target.depthTexture;
      try {
        renderer.setRenderTarget(small);
        reduce.render(renderer);
        renderer.setRenderTarget(packed);
        pack.render(renderer);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, width * height, gl.STREAM_READ);
        // 最後參數為 PBO 位移，不會同步把畫面讀回 JS。
        gl.readPixels(0, 0, width / 4, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      } finally {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        renderer.setRenderTarget(target);
      }
      return Boolean(fence);
    },
    poll(depth) {
      if (!fence) return false;
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) return false;
      cancel();
      if (status === gl.WAIT_FAILED) return null;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      try {
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, depth);
      } finally {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      }
      return true;
    },
    dispose() {
      cancel();
      gl.deleteBuffer(buffer);
      small.dispose();
      packed.dispose();
      reduce.material.dispose();
      pack.material.dispose();
    },
  };
}

// 使用產生深度圖那一幀的完整投影（含 TAA 偏移）。w 是沿視線的正深度。
export function occluded(box, eye, projection, depth, reach = 45) {
  const width = depth.length === 8192 ? 128 : 64;
  const height = width / 2;
  const dx = Math.max(0, box.min.x - eye.x, eye.x - box.max.x);
  const dz = Math.max(0, box.min.z - eye.z, eye.z - box.max.z);
  if (dx * dx + dz * dz < Math.max(45, reach) ** 2) return false;
  let left = width;
  let bottom = height;
  let right = 0;
  let top = 0;
  let nearest = Infinity;
  const m = projection.elements;
  for (let i = 0; i < 8; i += 1) {
    const x = i & 1 ? box.max.x : box.min.x;
    const y = i & 2 ? box.max.y : box.min.y;
    const z = i & 4 ? box.max.z : box.min.z;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w < 1) return false;
    nearest = Math.min(nearest, w);
    const u = (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * width * .5;
    const v = (1 + (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * height * .5;
    if (!(u >= 2 && u < width - 2 && v >= 2 && v < height - 2)) return false;
    left = Math.min(left, Math.floor(u) - 2);
    right = Math.max(right, Math.floor(u) + 2);
    bottom = Math.min(bottom, Math.floor(v) - 2);
    top = Math.max(top, Math.floor(v) + 2);
  }
  for (let y = bottom; y <= top; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const farthest = depth[y * width + x];
      if (!farthest || farthest === 255 || nearest <= farthest * 4 + 4) return false;
    }
  }
  return true;
}

// 不改變順序。同一街廓中連續的實例共用外接盒，略過跨越視野邊界的整段。
function hiddenRuns(mesh, eye, projection, depth, stats, frustum, walls, reflectedWall) {
  const { geometry, instanceMatrix, count } = mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  const half = geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(.5);
  if (geometry.userData.farCanopy) {
    // innerCanopy 的 lean 至多為 y²，habit 的兩個分量至多為 .5。
    // 先在物件空間包住所有樹齡、迎風面和相機方向的變形，再套用實例縮放。
    const x = Math.abs(center.x) + half.x;
    const z = Math.abs(center.z) + half.z;
    const lean = (Math.abs(center.y) + half.y) ** 2;
    const sweep = .5 * (x + z);
    const stretch = lean * (.41 * sweep + .09);
    half.x += x * stretch + lean * .063 + .001;
    half.z += z * stretch + lean * .031 + .001;
    half.y += lean * (.044 + .116 * sweep) + .001;
  }
  const corners = new THREE.Box3();
  const position = new THREE.Vector3();
  const extent = new THREE.Vector3();
  const { array: m } = instanceMatrix;
  // 遠郊宅地按街廓測試。城內同批跨越多座建築，單件測試才不會讓
  // 柱廊另一側的雕像或牆後綴飾撐開包圍盒，拖累整個街區。
  const grouped = mesh.userData.suburb && count > 128;
  const ranges = [];
  const reach = mesh.castShadow ? Math.min(280, 116 + 4.45 * Math.max(0, eye.y - 56)) : 45;
  let removed = 0;
  let start = 0;
  while (start < count) {
    const x = grouped && Math.floor(m[start * 16 + 12] / cellSize);
    const z = grouped && Math.floor(m[start * 16 + 14] / cellSize);
    let end = start;
    corners.makeEmpty();
    do {
      const k = end * 16;
      position.set(
        m[k] * center.x + m[k + 4] * center.y + m[k + 8] * center.z + m[k + 12],
        m[k + 1] * center.x + m[k + 5] * center.y + m[k + 9] * center.z + m[k + 13],
        m[k + 2] * center.x + m[k + 6] * center.y + m[k + 10] * center.z + m[k + 14],
      );
      extent.set(
        Math.abs(m[k]) * half.x + Math.abs(m[k + 4]) * half.y + Math.abs(m[k + 8]) * half.z,
        Math.abs(m[k + 1]) * half.x + Math.abs(m[k + 5]) * half.y + Math.abs(m[k + 9]) * half.z,
        Math.abs(m[k + 2]) * half.x + Math.abs(m[k + 6]) * half.y + Math.abs(m[k + 10]) * half.z,
      );
      corners.min.min(position.sub(extent));
      corners.max.max(position.addScaledVector(extent, 2));
      end += 1;
    } while (grouped && end < count && Math.floor(m[end * 16 + 12] / cellSize) === x
      && Math.floor(m[end * 16 + 14] / cellSize) === z);
    stats.tested += 1;
    // 畫面外與實牆後方可證明不可見的物體僅在主鏡頭隱藏。
    // 深度網格則始終保留近景和投影區，邊緣及高度不確定時放行。
    if (!frustum.intersectsBox(corners) || (walls.length && behindTemple(corners, walls))
      || (reflectedWall && reflectedWall(corners))
      || (depth && occluded(corners, eye, projection, depth, reach))) {
      stats.hidden += 1;
      removed += end - start;
      if (ranges[ranges.length - 1] === start) ranges[ranges.length - 1] = end;
      else ranges.push(start, end);
    }
    start = end;
  }
  return { ranges, removed };
}

function compact(source, target, ranges, count) {
  const { itemSize } = source;
  let offset = 0;
  let from = 0;
  for (let i = 0; i <= ranges.length; i += 2) {
    const to = itemSize * (ranges[i] ?? count);
    if (to > from) {
      target.array.set(source.array.subarray(from, to), offset);
      offset += to - from;
    }
    if (i < ranges.length) from = itemSize * ranges[i + 1];
  }
  target.clearUpdateRanges();
  target.addUpdateRange(0, offset);
  target.needsUpdate = true;
}

function eligible(mesh, hall = false) {
  if (!mesh.visible || !mesh.isInstancedMesh || !mesh.count || !mesh.instanceColor
    || mesh.morphTexture || mesh.customDepthMaterial || mesh.userData.dynamic
    || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender
    || !mesh.matrixWorld.equals(identity)) return false;
  const { material, userData } = mesh;
  // 只把遠層樹葉當成被遮蔽物。不得加入深度預通，也不變更它的陰影。
  if (mesh.geometry.userData.farCanopy && userData.staticBatch && !userData.suburb) {
    return material.isMeshLambertMaterial && !material.transparent && material.depthTest
      && material.depthWrite && !material.displacementMap && !material.polygonOffset
      && material.depthFunc === THREE.LessEqualDepth && !material.defines?.SUBMERGED_RECEIVER
      && material.onBeforeRender === THREE.Material.prototype.onBeforeRender;
  }
  // 雙面金屬衣褶與海豚眼鑲石只讀取頂點和實例矩陣，不移動頂點。
  // 僅限殿內固定機位或地板，沿用原本的日影圖層與預通資格。
  const sculpture = hall && userData.staticBatch && material.isMeshStandardMaterial
    && ((mesh.geometry.userData.statuary && material.userData.zPrepass
      && material.side === THREE.DoubleSide) || material.userData.fixedInlay);
  return (sculpture || (userData.staticBatch && (material.userData?.zPrepass
      || material.name === 'tree_bark_03' || material.name === 'palm_tree_bark'))
      || (userData.suburb && suburbs.has(mesh.name)))
    && !material.transparent && !material.alphaTest && !material.alphaHash && !material.displacementMap
    && !material.polygonOffset && !material.defines?.SUBMERGED_RECEIVER
    && material.depthTest && material.depthWrite && material.depthFunc === THREE.LessEqualDepth
    && (sculpture || material.side === THREE.FrontSide)
    && material.onBeforeRender === THREE.Material.prototype.onBeforeRender;
}

function select(scene, eye, projection, depth, buffers, stats, options = {}) {
  const { mirror, corridor, floor, sealed } = options;
  const plan = [];
  // 略放寬四周視錐以容納 TAA 亞像素偏移與原地微幅轉頭。
  const guard = new THREE.Matrix4().makeScale(.97, .97, 1).multiply(projection);
  const frustum = corridor || new THREE.Frustum().setFromProjectionMatrix(guard);
  if (mirror) {
    // 水鏡的斜裁切面會一起改寫遠裁面，只能共用主視圖的四個側面。
    frustum.planes[4].setComponents(0, 0, 0, 1);
    frustum.planes[5].setComponents(0, 0, 0, 1);
  }
  // 地板反射的近裁切面在 y=51，斜裁切的遠平面無法沿用主鏡頭。
  if (floor) {
    frustum.planes[4].setComponents(0, 1, 0, -50.8);
    frustum.planes[5].setComponents(0, 0, 0, 1);
  }
  // 鏡像射線可能在地板下進入牆體，而可見的正面已被斜裁切。
  // 牆中面只供主鏡頭使用，保留倒影中的牆腳和門檻。
  const screens = mirror || corridor || floor ? [] : templeScreens(eye);
  const reflectedWall = mirror && !corridor ? mirrorWalls(eye) : null;
  for (const mesh of scene.children) {
    // 移動中的護邊快取不能重用某一特定光心的樹冠淡出距離。
    const foliage = !floor && !corridor && mesh.userData.outerCrown && mesh.visible && mesh.count
      && mesh.instanceColor && mesh.material.userData.groveRange;
    if ((!foliage && !eligible(mesh, floor || sealed)) || !frustum.intersectsObject(mesh)) continue;
    const { count, instanceMatrix, instanceColor, geometry } = mesh;
    const { ranges, removed } = foliage
      ? forestFrustum(mesh, eye, frustum, mirror)
      : hiddenRuns(mesh, eye, projection, depth, stats, frustum, screens, reflectedWall);
    if (!removed) continue;
    const remaining = count - removed;
    let reduced;
    if (remaining) {
      reduced = buffers.get(mesh);
      if (!reduced || reduced.matrix.count < remaining) {
        const capacity = THREE.MathUtils.ceilPowerOfTwo(remaining);
        reduced = {
          matrix: new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16),
          color: new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
        };
        buffers.set(mesh, reduced);
      }
      compact(instanceMatrix, reduced.matrix, ranges, count);
      compact(instanceColor, reduced.color, ranges, count);
    } else stats.batches += 1;
    stats.instances += removed;
    stats.triangles += removed * (geometry.index ?? geometry.attributes.position).count / 3;
    plan.push({ mesh, count, instanceMatrix, instanceColor, remaining, reduced });
  }
  return plan;
}

// 換入主視圖專用緩衝。保留完整原件供日影、火影、地板反射、水鏡和可見性重排使用。
function apply(plan, enable) {
  for (const item of plan) {
    const { mesh, reduced } = item;
    mesh.visible = !enable || Boolean(item.remaining);
    if (reduced) {
      mesh.count = enable ? item.remaining : item.count;
      mesh.instanceMatrix = enable ? reduced.matrix : item.instanceMatrix;
      mesh.instanceColor = enable ? reduced.color : item.instanceColor;
    }
  }
}

export default function createHiZ(renderer, scene, camera) {
  const stats = { active: false, captures: 0 };
  const buffers = new WeakMap();
  let depth;
  const eye = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const projection = new THREE.Matrix4();
  let reader;
  let plan;
  let reflected;
  const mirrorBuffers = new WeakMap();
  const flip = new THREE.Matrix4().makeScale(1, -1, 1);
  const reflectedProjection = new THREE.Matrix4();
  // 靜止與移動不會同幀生效，共用兩個緩衝池。重新寫入深度計畫前先清除移動索引。
  const travel = travelFrustum(camera, (frustum, storage) => select(
    scene, camera.position, projection, null, storage,
    { tested: 0, hidden: 0, instances: 0, batches: 0, triangles: 0 }, { corridor: frustum },
  ), buffers, mirrorBuffers);
  let travelling = false;
  let movingFrames = 0;
  // Water uses the same aperture, reflecting the eye and target across y=0.
  // No main-view depth, portal or wall decisions are valid here.
  function reflectedDraw(pass) {
    if (travelling) {
      const list = travel.reflected();
      try {
        apply(list, true);
        return pass();
      } finally {
        apply(list, false);
      }
    }
    if (!stats.active) return pass();
    if (!reflected) {
      reflectedProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(flip);
      const counts = { tested: 0, hidden: 0, instances: 0, batches: 0, triangles: 0 };
      reflected = select(scene, eye, reflectedProjection, null, mirrorBuffers, counts, { mirror: true });
    }
    try {
      apply(reflected, true);
      return pass();
    } finally {
      apply(reflected, false);
    }
  }
  // 殿內地板的 Reflector 在主視圖之前繪製，且使用簡化後的幾何。
  // 固定機位才建立計畫，不能借用主視圖或水面的深度與實例陣列。
  const polished = new WeakMap();
  const floorEye = new THREE.Vector3();
  const floorPose = new THREE.Matrix4();
  const floorLens = new THREE.Matrix4();
  const floorProjection = new THREE.Matrix4();
  const floorFlip = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 102, 0);
  const active = [];
  let floorPlan;
  function floorDraw(pass) {
    const { rasterWidth, rasterHeight } = camera.userData;
    if (!control.enabled || renderer.shadowMap.needsUpdate || renderer.shadowMap.autoUpdate
      || rasterWidth >= 3200 || rasterHeight >= 1800) return pass();
    if (!floorPose.equals(camera.matrixWorld) || !floorLens.equals(camera.projectionMatrix)) {
      floorPlan = null;
      floorPose.copy(camera.matrixWorld);
      floorLens.copy(camera.projectionMatrix);
      return pass();
    }
    if (!floorPlan) {
      floorEye.copy(camera.position);
      floorEye.y = 102 - floorEye.y;
      floorProjection.multiplyMatrices(floorLens, camera.matrixWorldInverse).multiply(floorFlip);
      const counts = { tested: 0, hidden: 0, instances: 0, batches: 0, triangles: 0 };
      floorPlan = select(scene, floorEye, floorProjection, null, polished, counts, { floor: true });
      trackInstances(floorPlan);
    }
    currentInstances(active, floorPlan);
    try {
      apply(active, true);
      return pass();
    } finally {
      apply(active, false);
    }
  }
  let pending = false;
  let frames = 0;
  let fov;
  let zoom;
  let aspect;
  let w;
  let h;
  let quality;
  const interior = [];
  let sealed;
  function invalidate() {
    reader?.cancel();
    pending = false;
    plan = null;
    reflected = null;
    floorPlan = null;
    active.length = 0;
    interior.length = 0;
    frames = 0;
    Object.assign(stats, { active: false, tested: 0, hidden: 0, instances: 0, batches: 0, triangles: 0 });
  }
  function capture(target) {
    // 略過首屏與切鏡的兩幀，只在第三幀的固定建築預通完成後送出一次讀回。
    if (frames < captureFrame || pending || plan) return;
    const size = target.width >= 1800 && target.height >= 960 ? 128 : 64;
    if (depth?.length !== size * size / 2) {
      reader?.dispose();
      reader = depthReader(renderer, size);
      depth = new Uint8Array(size * size / 2);
    }
    if (!reader || !reader.capture(target, camera)) {
      control.enabled = false;
      return;
    }
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    pending = true;
    stats.captures += 1;
  }
  function render(target, exposure, sunDirection, draw) {
    stats.active = false;
    const { position, quaternion } = camera;
    if (!control.enabled || !target.depthTexture || exposure >= 0
      || position.y < 4) {
      travel.reset();
      movingFrames = 0;
      if (frames) invalidate();
      return draw();
    }
    // 唯有光心不動才可重用舊投影。轉頭時遮擋關係與平面錐不變，
    // 超出視錐護邊、平移、換鏡或移動可見批次均須重新判定。
    const turn = Math.min(.002, camera.fov * Math.min(1, camera.aspect) * .00006 / camera.zoom);
    const inside = Boolean(camera.userData.templeSealed);
    const moved = !eye.equals(position) || orientation.angleTo(quaternion) > turn;
    movingFrames = moved && fov === camera.fov && zoom === camera.zoom && aspect === camera.aspect
      && w === target.width && h === target.height && quality === camera.userData.quality?.percent
      ? movingFrames + 1 : 0;
    if (moved || inside !== sealed || fov !== camera.fov
      || zoom !== camera.zoom || aspect !== camera.aspect || w !== target.width || h !== target.height
      || quality !== camera.userData.quality?.percent) {
      invalidate();
      sealed = inside;
      eye.copy(position);
      orientation.copy(quaternion);
      fov = camera.fov;
      zoom = camera.zoom;
      aspect = camera.aspect;
      w = target.width;
      h = target.height;
      quality = camera.userData.quality?.percent;
    }
    frames += 1;
    // 高空超出深度圖編碼範圍，殿內則落在近景保護範圍。兩者只需
    // 視錐和實牆，不必讀回深度。殿內各批次仍可剔除位於身後的實例。
    if ((position.y > 210 || sealed) && frames === captureFrame) {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      travel.reset();
      plan = select(scene, eye, projection, null, buffers, stats, { sealed });
      if (sealed) trackInstances(plan);
    }
    // 外城住宅平時不經 Z 預通，只有擷取遮擋圖那一幀加入固定且不變形的里坊與露臺。
    if (frames === captureFrame && !pending && !plan && Math.hypot(eye.x, eye.z) > 1100) {
      const added = [];
      for (const mesh of scene.children) {
        if (mesh.userData.suburb && !mesh.layers.isEnabled(depthLayer)
          && mesh.material?.isMeshLambertMaterial && eligible(mesh)) {
          mesh.layers.enable(depthLayer);
          added.push(mesh);
        }
      }
      try {
        return draw();
      } finally {
        for (const mesh of added) mesh.layers.disable(depthLayer);
      }
    }
    if (pending) {
      const ready = reader.poll(depth);
      if (ready === null) {
        control.enabled = false;
        invalidate();
      } else if (ready) {
        pending = false;
        travel.reset();
        plan = select(scene, eye, projection, depth, buffers, stats);
      }
    }
    if (renderer.shadowMap.needsUpdate || renderer.shadowMap.autoUpdate) return draw();
    const still = sealed && plan ? currentInstances(interior, plan) : plan;
    const drawing = still || (movingFrames >= 2 && frames === 1 && travel.update());
    if (!drawing?.length) return draw();
    const { withSilhouettes } = scene.userData;
    // 水鏡由 Water.onBeforeRender 在主通道內巢狀繪製，必須先切回原始實例。
    scene.userData.withSilhouettes = (pass, mirror) => {
      apply(drawing, false);
      try {
        return withSilhouettes(pass, mirror);
      } finally {
        apply(drawing, true);
      }
    };
    try {
      apply(drawing, true);
      travelling = !plan;
      stats.active = Boolean(plan);
      return draw();
    } finally {
      travelling = false;
      apply(drawing, false);
      scene.userData.withSilhouettes = withSilhouettes;
    }
  }
  const control = {
    enabled: true, stats, capture, render, invalidate, reflectedDraw, floorDraw,
    get capturing() { return frames === captureFrame && !pending && !plan; },
    dispose() {
      invalidate();
      reader?.dispose();
      reader = null;
    },
  };
  invalidate();
  scene.userData.hiZ = control;
  return control;
}
