import * as THREE from 'three';

// Test a continuous plane above the tallest wave against the *static* depth
// buffer. If even that plane fails at every pixel, the sea behind it cannot
// contribute. Do not wait for a result or carry it to a different viewpoint.
export default function waterVisibility(renderer) {
  const gl = renderer.getContext();
  const pose = new THREE.Matrix4();
  const goal = gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
  let probe;
  let pending;
  let hidden = false;
  let fov;
  let aspect;
  let zoom;
  let size;
  function reset() {
    if (pending) gl.deleteQuery(pending);
    pending = null;
    hidden = false;
  }
  function sample(camera, capture) {
    const { position, matrixWorld, userData } = camera;
    if (position.y < 7 || position.y > 100 || userData.clean || !gl.createQuery) {
      reset();
      return false;
    }
    if (size !== gl.drawingBufferHeight || !pose.equals(matrixWorld)
      || fov !== camera.fov || zoom !== camera.zoom || aspect !== camera.aspect) reset();
    if (pending && gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE)) {
      hidden = !gl.getQueryParameter(pending, gl.QUERY_RESULT);
      gl.deleteQuery(pending);
      pending = null;
    }
    if (capture && !pending && !gl.getQuery(goal, gl.CURRENT_QUERY)) {
      hidden = false;
      if (!probe) {
        probe = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000),
          new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
        probe.rotation.x = -Math.PI / 2;
        probe.layers.enable(6);
      }
      pose.copy(matrixWorld);
      size = gl.drawingBufferHeight;
      ({ fov, aspect, zoom } = camera);
      probe.position.set(position.x, 2, position.z);
      const { autoClear } = renderer;
      pending = gl.createQuery();
      if (!pending) return false;
      gl.beginQuery(goal, pending);
      try {
        renderer.autoClear = false;
        renderer.render(probe, camera);
      } finally {
        renderer.autoClear = autoClear;
        gl.endQuery(goal);
      }
    }
    return hidden;
  }
  return { sample, reset };
}
