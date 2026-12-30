import * as THREE from 'three';

// 擴寬四個側面，將平移餘量加到平面常數。任一角射線離開或光心越界
// 即放行。無限延伸側面足夠，避免近裁切、斜裁切和遠平面影響此判斷。
function corridor(camera) {
  const projection = new THREE.Matrix4().makeScale(.84, .84, 1)
    .multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(projection);
  const reserve = Math.max(7, camera.position.y * .18);
  frustum.planes.forEach((plane, index) => {
    if (index < 4) plane.constant += reserve;
    else plane.setComponents(0, 0, 0, 1);
  });
  return frustum;
}

const direction = new THREE.Vector3();
function contains(frustum, camera) {
  const { planes } = frustum;
  for (let i = 0; i < 4; i += 1) {
    if (planes[i].distanceToPoint(camera.position) < .001) return false;
  }
  for (let j = 0; j < 4; j += 1) {
    direction.set(j & 1 ? 1 : -1, j & 2 ? 1 : -1, .5)
      .applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
    for (let i = 0; i < 4; i += 1) {
      if (!(planes[i].normal.dot(direction) >= .0001)) return false;
    }
  }
  return true;
}

function matches(item) {
  const { mesh, count, instanceMatrix, instanceColor } = item;
  return mesh.visible && mesh.geometry === item.geometry && mesh.count === count
    && mesh.instanceMatrix === instanceMatrix && mesh.instanceColor === instanceColor
    && instanceMatrix.version === item.version && instanceColor.version === item.tint;
}

// 移動視錐及殿內地板皆可能跨越幾何切換或可見性重排。來源變更時
// 暫時提交原件，不沿用先前擷取的實例順序。
export function trackInstances(batch) {
  for (const item of batch) {
    item.geometry = item.mesh.geometry;
    item.version = item.instanceMatrix.version;
    item.tint = item.instanceColor.version;
  }
}

export function currentInstances(out, list) {
  out.length = 0;
  for (const item of list) if (matches(item)) out.push(item);
  return out;
}

// 主鏡與水鏡各自保留純視錐陣列。平移時不借用任何舊深度、牆體或入口判定。
export default function travelFrustum(camera, select, buffers = new WeakMap(), mirrorBuffers = new WeakMap()) {
  let main;
  let mirror;
  let cooldown = 0;
  const active = [];
  const reflection = [];
  function record(frustum, storage) {
    const batch = select(frustum, storage);
    trackInstances(batch);
    return { frustum, batch };
  }
  return {
    update() {
      if (cooldown > 0) cooldown -= 1;
      if (!main || !contains(main.frustum, camera)) {
        if (cooldown > 0) return null;
        main = record(corridor(camera), buffers);
        mirror = null;
        cooldown = 10;
      }
      return currentInstances(active, main.batch);
    },
    reflected() {
      // 反射矩陣只是對同一組射線做 Y 軸對稱，主視錐驗證已涵蓋它。
      if (!mirror) {
        const reflected = main.frustum.clone();
        for (const plane of reflected.planes) plane.normal.y *= -1;
        mirror = record(reflected, mirrorBuffers);
      }
      return currentInstances(reflection, mirror.batch);
    },
    reset() {
      main = null;
      mirror = null;
      active.length = 0;
      reflection.length = 0;
      cooldown = 0;
    },
  };
}
