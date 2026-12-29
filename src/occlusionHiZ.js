import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const width = 64;
const height = 32;
const cellSize = 48;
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
    ivec2 grid = ivec2(256, 128);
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
// 四個相鄰的最大值打包為一個 RGBA8，WebGL2 可攜的讀回格式，合計 2 KiB。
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

function depthReader(renderer) {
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
  const reduce = pass(reduceDepth, null);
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
function hiddenRuns(mesh, eye, projection, depth, stats) {
  const { geometry, instanceMatrix, count } = mesh;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  const half = geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(.5);
  const corners = new THREE.Box3();
  const position = new THREE.Vector3();
  const extent = new THREE.Vector3();
  const transform = new THREE.Matrix4();
  const m = transform.elements;
  const { array } = instanceMatrix;
  const ranges = [];
  let removed = 0;
  let start = 0;
  while (start < count) {
    const x = Math.floor(array[start * 16 + 12] / cellSize);
    const z = Math.floor(array[start * 16 + 14] / cellSize);
    let end = start;
    corners.makeEmpty();
    do {
      transform.fromArray(array, end * 16);
      position.copy(center).applyMatrix4(transform);
      extent.set(
        Math.abs(m[0]) * half.x + Math.abs(m[4]) * half.y + Math.abs(m[8]) * half.z,
        Math.abs(m[1]) * half.x + Math.abs(m[5]) * half.y + Math.abs(m[9]) * half.z,
        Math.abs(m[2]) * half.x + Math.abs(m[6]) * half.y + Math.abs(m[10]) * half.z,
      );
      corners.min.min(position.sub(extent));
      corners.max.max(position.addScaledVector(extent, 2));
      end += 1;
    } while (end < count && Math.floor(array[end * 16 + 12] / cellSize) === x
      && Math.floor(array[end * 16 + 14] / cellSize) === z);
    stats.tested += 1;
    // 街面高度下 visibility 的 sunReach 為 116 m。保留整圈投影區，包含太陽上游。
    if (occluded(corners, eye, projection, depth, mesh.castShadow ? 116 : 45)) {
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

function eligible(mesh) {
  if (!mesh.visible || !mesh.isInstancedMesh || !mesh.count || !mesh.instanceColor
    || mesh.morphTexture || mesh.customDepthMaterial || mesh.userData.dynamic
    || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender
    || !mesh.matrixWorld.equals(identity)) return false;
  const { material, userData } = mesh;
  return ((userData.staticBatch && material.userData?.zPrepass)
      || (userData.suburb && suburbs.has(mesh.name)))
    && !material.transparent && !material.alphaTest && !material.alphaHash && !material.displacementMap
    && !material.polygonOffset && !material.defines?.SUBMERGED_RECEIVER
    && material.depthTest && material.depthWrite && material.depthFunc === THREE.LessEqualDepth
    && material.side === THREE.FrontSide && material.onBeforeRender === THREE.Material.prototype.onBeforeRender;
}

function select(scene, eye, projection, depth, buffers, stats) {
  const plan = [];
  const frustum = new THREE.Frustum().setFromProjectionMatrix(projection);
  for (const mesh of scene.children) {
    if (!eligible(mesh) || !frustum.intersectsObject(mesh)) continue;
    const { count, instanceMatrix, instanceColor, geometry } = mesh;
    const { ranges, removed } = hiddenRuns(mesh, eye, projection, depth, stats);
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
  const depth = new Uint8Array(width * height);
  const eye = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const projection = new THREE.Matrix4();
  let reader;
  let plan;
  let pending = false;
  let frames = 0;
  let fov;
  let zoom;
  let aspect;
  let w;
  let h;
  let quality;
  function invalidate() {
    reader?.cancel();
    pending = false;
    plan = null;
    frames = 0;
    Object.assign(stats, { active: false, tested: 0, hidden: 0, instances: 0, batches: 0, triangles: 0 });
  }
  function capture(target) {
    // 略過首屏與切鏡的兩幀，只在第三幀的固定建築預通完成後送出一次讀回。
    if (frames < captureFrame || pending || plan) return;
    reader ??= depthReader(renderer);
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
      || position.y < 4 || position.y > 32 || camera.userData.templeSealed) {
      if (frames) invalidate();
      return draw();
    }
    if (!eye.equals(position) || !orientation.equals(quaternion) || fov !== camera.fov
      || zoom !== camera.zoom || aspect !== camera.aspect || w !== target.width || h !== target.height
      || quality !== camera.userData.quality?.percent) {
      invalidate();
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
        plan = select(scene, eye, projection, depth, buffers, stats);
      }
    }
    if (!plan?.length || renderer.shadowMap.needsUpdate || renderer.shadowMap.autoUpdate) return draw();
    const { withSilhouettes } = scene.userData;
    // 水鏡由 Water.onBeforeRender 在主通道內巢狀繪製，必須先切回原始實例。
    scene.userData.withSilhouettes = (pass, mirror) => {
      apply(plan, false);
      try {
        return withSilhouettes(pass, mirror);
      } finally {
        apply(plan, true);
      }
    };
    try {
      apply(plan, true);
      stats.active = true;
      return draw();
    } finally {
      apply(plan, false);
      scene.userData.withSilhouettes = withSilhouettes;
    }
  }
  const control = {
    enabled: true, stats, capture, render, invalidate,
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
