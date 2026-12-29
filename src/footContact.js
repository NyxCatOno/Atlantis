import * as THREE from 'three';

const { acos, atan2, cos, max, sin, sqrt } = Math;
const legs = [3, 8].map((id) => ({
  id,
  axis: new THREE.Vector3(),
  target: new THREE.Vector3(),
  foot: new THREE.Quaternion(),
}));
const turn = new THREE.Quaternion();
const inverse = new THREE.Quaternion();
const point = new THREE.Vector3();
const level = new THREE.Euler(0, 0, 0, 'YXZ');

// 平地的導航點比鋪面高 3–9 毫米，不能把這段餘量也算在鞋底。
// 非整層的碼頭、臺階、鑲嵌地面仍以實際通行高度為基準。
export function tread(y) {
  const h = Math.floor(y);
  return y - h < .01 ? h : y;
}

// 兩腳共同決定骨盆可達高度。先把腿轉向修正後的踝點，再用餘弦定理
// 沿原膝關節的平面屈伸，保留上下腿長度和腳掌的水平位置。
function fit(bones) {
  const root = bones[0];
  const a = -bones[4].position.y;
  const b = -bones[5].position.y;
  const reach = (a + b - .001) ** 2;
  let drop = 0;
  for (const { target } of legs) {
    drop = max(drop, -target.y - sqrt(reach - target.x ** 2 - target.z ** 2));
  }
  root.position.y -= drop;
  for (const { id, axis, target, foot } of legs) {
    const leg = bones[id];
    const shin = bones[id + 1];
    target.y += drop;
    const d = target.length();
    const old = axis.length();
    const angle = acos((old * old + a * a - b * b) / (2 * a * old));
    const bend = acos((d * d + a * a - b * b) / (2 * a * d));
    turn.setFromUnitVectors(axis.normalize(), target.normalize());
    inverse.copy(root.quaternion).invert();
    leg.quaternion.premultiply(root.quaternion).premultiply(turn).premultiply(inverse);
    leg.rotateX(angle - bend);
    shin.rotation.x = Math.PI - acos((a * a + b * b - d * d) / (2 * a * b));
    inverse.multiplyQuaternions(root.quaternion, leg.quaternion).multiply(shin.quaternion).invert();
    bones[id + 2].quaternion.multiplyQuaternions(inverse, foot);
  }
}

// 腳踝原點離鞋底 90 mm。支撐期抵銷骨盆側傾，擺盪期保留步態的抬腳量。
// gait 依序提交雙腳，兩組暫存向量只在同一個姿勢內使用。
export function plant(person, hip, pitch, lift) {
  const { sole } = person.geometry.userData;
  if (!sole) return;
  const { bones } = person.skeleton;
  const root = bones[0];
  const leg = bones[hip];
  const shin = bones[hip + 1];
  const ankle = bones[hip + 2];
  const { axis, target, foot } = legs[hip === 3 ? 0 : 1];
  const height = root.position.y + point.copy(leg.position).applyQuaternion(root.quaternion).y;
  turn.multiplyQuaternions(root.quaternion, leg.quaternion);
  axis.copy(shin.position).applyQuaternion(turn);
  axis.add(point.copy(ankle.position).applyQuaternion(turn.multiply(shin.quaternion)));
  point.set(0, 0, 1).applyQuaternion(ankle.quaternion).applyQuaternion(turn);
  foot.setFromEuler(level.set(pitch, atan2(point.x, point.z), 0, 'YXZ'));

  const pivot = pitch > 0 ? sole.toe : sole.heel;
  const base = (tread(person.position.y) - person.position.y) / person.scale.y;
  target.copy(axis);
  target.y = base + lift + .09 * cos(pitch) + pivot * sin(pitch) - height;
  if (hip === 8) fit(bones);
}
