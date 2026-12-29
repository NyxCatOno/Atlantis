import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { likeness, pose } from './portraits.js';

// 第一種坐姿的石膏原件在手腕和頸根分模。兩個接縫都在姿勢套用前對準切面，
// 再跟著抬肘和轉身一起成形，鏡像時同步反轉三角形繞序。
function join(p, centre, profile, ratio, detail) {
  const [x, y, z] = centre;
  const points = profile.map(([r, h]) => new THREE.Vector2(r, h));
  const ring = new THREE.LatheGeometry(points, detail ? 40 : 14);
  ring.deleteAttribute('uv');
  const vertices = ring.attributes.position;
  const tint = new Uint8Array(vertices.count * 4);
  for (let i = 0; i < vertices.count; i += 1) {
    const [, h, value] = profile[i % profile.length];
    const pt = pose(x + vertices.getX(i), y + h, z + ratio * vertices.getZ(i), p);
    vertices.setXYZ(i, ...pt);
    tint.set([value, value * .933, value * .856, 255], i * 4);
  }
  if (p.mirror < 0) {
    const ids = ring.index.array;
    for (let i = 0; i < ids.length; i += 3) [ids[i], ids[i + 1]] = [ids[i + 1], ids[i]];
  }
  ring.setAttribute('color', new THREE.Uint8BufferAttribute(tint, 4, true));
  ring.computeVertexNormals();
  return ring;
}

// 指尖離開下頜後，原有接觸處會剩幾個孤立三角面。從原來的座像辨認它們，
// 不按投影大小或轉身後的位置刪面。兩種解析度各掃描一次。
function remnants(seat, model) {
  const { position } = seat.attributes;
  const parent = Int32Array.from({ length: position.count }, (_, i) => i);
  function root(v) {
    let n = v;
    while (parent[n] !== n) n = parent[n];
    return n;
  }
  const ids = model.index.array;
  for (let i = 0; i < ids.length && ids[i] < position.count; i += 3) {
    parent[root(ids[i + 1])] = root(ids[i]);
    parent[root(ids[i + 2])] = root(ids[i]);
  }
  const count = new Uint16Array(position.count);
  const outside = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i += 1) {
    const key = root(i);
    count[key] += 1;
    if (position.getY(i) < 1.425 || position.getZ(i) > .202) outside[key] = 1;
  }
  return Uint8Array.from(parent, (v) => Number(!outside[root(v)] && count[root(v)] < 20));
}

function castJoints(model, id, scraps, scene) {
  const p = likeness(id);
  if (p.seat !== 0) return model;
  const weld = (base, detail) => {
    const cuff = join(p, [-.078, 1.435, .245], [
      [.02, -.022, 147], [.038, -.015, 185], [.041, -.012, 239], [.042, -.01, 233],
      [.04, -.006, 173], [.04, .006, 181], [.041, .01, 236], [.04, .013, 225],
      [.032, .017, 180], [.012, .023, 138],
    ], 1.18, detail);
    const band = join(p, [-.017, 1.495, .009], [
      [.052, -.034, 152], [.072, -.028, 207], [.079, -.019, 222],
      [.077, -.012, 183], [.08, .001, 193], [.079, .006, 242],
      [.075, .01, 222], [.063, .015, 183], [.048, .019, 153],
    ], 1.045, detail);
    const resolution = detail ? 0 : 1;
    if (!scraps[resolution]) {
      scraps[resolution] = remnants(scene.getObjectByName('seat0_' + resolution).geometry, base);
    }
    const cuts = scraps[resolution];
    base.setIndex(new THREE.BufferAttribute(base.index.array.filter((v) => !cuts[v]), 1));
    const repaired = mergeGeometries([band, cuff, base]);
    const faceStart = base.userData.faceStart + band.attributes.position.count + cuff.attributes.position.count;
    repaired.userData = { ...base.userData, faceStart };
    return repaired;
  };
  const result = weld(model, false);
  const { refine } = model;
  result.refine = () => weld(refine(), true);
  return result;
}

export default function joints(scene) {
  const scraps = [];
  return (model, id) => castJoints(model, id, scraps, scene);
}
