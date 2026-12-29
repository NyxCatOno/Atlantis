import * as THREE from 'three';
import { tread } from './footContact.js';

// 在行人踩踏的平面畫柔邊陰影。投影跟隨太陽方向並由建築陰影遮斷，
// 陰處仍保留腳掌與衣襬的接觸暗部。所有可見行人共用一次繪製。
export default function footfall(group, scene, limit) {
  const geo = new THREE.BufferGeometry();
  const size = limit * 16;
  const position = new THREE.BufferAttribute(new Float32Array(size * 12), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(size * 8), 2);
  const normal = new THREE.BufferAttribute(new Float32Array(size * 12), 3);
  const opacity = new THREE.BufferAttribute(new Float32Array(size * 4), 1);
  const index = [];
  for (let i = 0; i < size; i += 1) {
    const k = i * 4;
    for (let j = 0; j < 4; j += 1) {
      normal.setXYZ(k + j, 0, 1, 0);
      uv.setXY(k + j, j % 2 ? 1 : -1, j > 1 ? 1 : -1);
    }
    index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  geo.setIndex(index);
  geo.setAttribute('position', position);
  geo.setAttribute('normal', normal);
  geo.setAttribute('uv', uv);
  geo.setAttribute('strength', opacity);
  position.setUsage(THREE.DynamicDrawUsage);
  opacity.setUsage(THREE.DynamicDrawUsage);
  const material = new THREE.ShadowMaterial({
    color: 0x140f0c, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetUnits: -2, polygonOffsetFactor: -1,
  });
  material.forceSinglePass = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float strength; varying vec3 vShade;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vShade = vec3(uv, strength);
      `);
    shader.fragmentShader = 'varying vec3 vShade;\n' + shader.fragmentShader.replace(
      'opacity * ( 1.0 - getShadowMask() )', `abs(vShade.z)
      * (1. - smoothstep(vShade.z > 0. ? .42 : .12, 1., length(vShade.xy)))
      * (vShade.z > 0. ? getShadowMask() : 1.)`,
    );
  };
  const batch = new THREE.Mesh(geo, material);
  batch.receiveShadow = true;
  batch.frustumCulled = false;
  group.add(batch);
  const light = scene.children.find((o) => o.isDirectionalLight);
  const sun = new THREE.Vector3(0.51, 0.65, 0.31);
  const pose = Array.from({ length: 16 }, () => new THREE.Vector3());
  let count = 0;
  let cast = true;
  const begin = (resolution) => {
    count = 0;
    cast = resolution !== 0;
    if (!cast) return;
    if (light) sun.subVectors(light.position, light.target.position);
    sun.multiplyScalar(1 / Math.max(0.001, sun.y));
    sun.x = THREE.MathUtils.clamp(sun.x, -3.1, 3.1);
    sun.z = THREE.MathUtils.clamp(sun.z, -3.1, 3.1);
  };
  const stamp = (person, close) => {
    const { x, y, z } = person.position;
    const ground = tread(y) + .0014;
    const k = person.scale.y;
    function shape(cx, cz, dx, dz, radius, alpha) {
      const h = Math.hypot(dx, dz) || 1;
      const ax = -dz * radius * k / h;
      const az = dx * radius * k / h;
      const start = count * 4;
      position.setXYZ(start, cx - ax - dx, ground, cz - az - dz);
      position.setXYZ(start + 1, cx + ax - dx, ground, cz + az - dz);
      position.setXYZ(start + 2, cx - ax + dx, ground, cz - az + dz);
      position.setXYZ(start + 3, cx + ax + dx, ground, cz + az + dz);
      opacity.array.fill(alpha * person.material.opacity, start, start + 4);
      count += 1;
    }
    shape(x, z, 0, 0.44, 0.446, -0.45);
    if (!close) {
      if (cast) shape(x - 0.85 * sun.x, z - 0.85 * sun.z, sun.x, sun.z, 0.32, 0.46);
      return;
    }
    person.updateMatrixWorld(true);
    person.skeleton.bones.forEach((bone, i) => {
      if (!cast && i !== 5 && i !== 10) return;
      const p = pose[i].setFromMatrixPosition(bone.matrixWorld);
      if (i === 5 || i === 10) {
        // 腳跟與前掌分開貼影，隨實際腳掌的朝向和離地高度改變。
        const m = bone.matrixWorld.elements;
        const length = person.geometry.userData.sole?.toe ?? .197;
        const patch = (offset, radius, reach) => {
          const clearance = p.y - .09 * m[5] + offset * m[9] - ground;
          const alpha = .79 - .69 * THREE.MathUtils.smoothstep(clearance, .001, .077);
          shape(p.x - .09 * m[4] + offset * m[8], p.z - .09 * m[6] + offset * m[10],
            reach * m[8], reach * m[10], radius, -alpha);
        };
        patch(.002, .082, .117);
        patch(length * .62, .092, length * .68);
      }
      if (!cast) return;
      const h = p.y - y + (i === 2 ? 0.173 * k : 0);
      p.x -= sun.x * h;
      p.z -= sun.z * h;
    });
    if (!cast) return;
    function span(a, b, width, darkness, extend = 0) {
      const p = pose[a];
      const q = pose[b];
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const len = Math.hypot(dx, dz) || 0.001;
      const scale = 0.5 + 0.76 * width / len;
      shape(p.x + dx * (0.5 + extend), p.z + dz * (0.5 + extend),
        dx * (scale + extend), dz * (scale + extend), width, darkness);
    }
    span(0, 2, 0.301, 0.72);
    span(6, 11, 0.184, 0.27);
    [3, 8].forEach((id) => {
      span(id, id + 1, 0.165, 0.51);
      span(id + 1, id + 2, 0.111, 0.62);
      span(id + 3, id + 4, 0.099, 0.34, 0.46);
    });
  };
  const end = () => {
    batch.visible = count > 0;
    geo.setDrawRange(0, count * 6);
    position.clearUpdateRanges();
    opacity.clearUpdateRanges();
    position.addUpdateRange(0, count * 12);
    opacity.addUpdateRange(0, count * 4);
    position.needsUpdate = true;
    opacity.needsUpdate = true;
  };
  function release() {
    count = 0;
    batch.visible = false;
    geo.setDrawRange(0, 0);
    geo.dispose();
  }
  return { begin, stamp, end, release };
}
