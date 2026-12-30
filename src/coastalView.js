import * as THREE from 'three';

// 地表是單一高度網格。每段保留連續的原始三角形，不拆分共享頂點，
// 也不重排同深度的岸線。山坡在水鏡中的位置是以水線翻轉的同一組點。
const span = 3 * 96;

function terrainBins(geometry) {
  const data = geometry.index.array;
  const positions = geometry.getAttribute('position');
  const bins = [];
  const p = new THREE.Vector3();
  for (let start = 0; start < data.length; start += span) {
    const end = Math.min(data.length, start + span);
    const box = new THREE.Box3();
    for (let j = start; j < end; j += 1) {
      box.expandByPoint(p.fromBufferAttribute(positions, data[j]));
    }
    const y = Math.max(Math.abs(box.min.y), Math.abs(box.max.y));
    box.min.y = -y;
    box.max.y = y;
    bins.push({ box: box.expandByScalar(1), start, end, visible: false });
  }
  return bins;
}

export default function coastalView(mesh) {
  if (!mesh?.geometry.index) return (camera, render) => render();
  const original = mesh.geometry;
  const full = original.index.array;
  const bins = terrainBins(original);
  const view = new THREE.BufferGeometry();
  view.attributes = { ...original.attributes };
  if (!original.boundingSphere) original.computeBoundingSphere();
  view.boundingSphere = original.boundingSphere;
  const active = new THREE.BufferAttribute(new full.constructor(full.length), 1);
  view.setIndex(active.setUsage(THREE.DynamicDrawUsage));
  const frustum = new THREE.Frustum();
  const matrix = new THREE.Matrix4();
  const pose = new THREE.Matrix4();
  let fov;
  let zoom;
  let aspect;
  let selection = original;

  function select(camera) {
    if (pose.equals(camera.matrixWorld) && fov === camera.fov
      && zoom === camera.zoom && aspect === camera.aspect) return;
    pose.copy(camera.matrixWorld);
    ({ fov, zoom, aspect } = camera);
    // 預留亞像素抖動。水鏡改寫近遠裁切面，只看左右上下四平面。
    matrix.makeScale(.97, .97, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    frustum.planes[4].setComponents(0, 0, 0, 1);
    frustum.planes[5].setComponents(0, 0, 0, 1);
    let changed = selection === original;
    for (const bin of bins) {
      const keep = frustum.intersectsBox(bin.box);
      if (keep !== bin.visible) changed = true;
      bin.visible = keep;
    }
    if (!changed) return;
    let n = 0;
    let start = -1;
    for (const bin of bins) {
      if (bin.visible) {
        if (start < 0) start = bin.start;
      } else if (start >= 0) {
        active.array.set(full.subarray(start, bin.start), n);
        n += bin.start - start;
        start = -1;
      }
    }
    if (start >= 0) {
      active.array.set(full.subarray(start), n);
      n += full.length - start;
    }
    selection = view;
    view.setDrawRange(0, n);
    if (n) {
      active.clearUpdateRanges();
      active.addUpdateRange(0, n);
      active.needsUpdate = true;
    }
  }

  return (camera, render) => {
    if (!mesh.visible || mesh.geometry !== original || camera.userData.rasterWidth >= 3200
      || camera.userData.rasterHeight >= 1800) return render();
    select(camera);
    try {
      mesh.geometry = selection;
      return render();
    } finally {
      mesh.geometry = original;
    }
  };
}
