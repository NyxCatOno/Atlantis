import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, sin, cos } = Math;
const tau = 2*PI;

// 鬆開盤心的短尾。靠近內圈受束縛，外層則沿棧板長向鬆放。
// 成對控制點共用位移，避免各圈獨立偏移造成互穿。
function settle(points) {
  return points.map((point, i) => {
    const { x, y, z } = point;
    const r = Math.hypot(x, z);
    const reach = THREE.MathUtils.smoothstep(r, .103, .274);
    const end = Math.exp(-.052 * i * i);
    const offset = .011 * sin(11 * x + 3 * z) + .004 * sin(15 * z);
    return new THREE.Vector3(
      x - .028 * end + .05 * z * reach + .003 * sin(15 * z),
      y + .004 * end + .00068 * sin(16 * r + 8 * z),
      z * 1.05 + offset * reach + .006 * end,
    );
  });
}

// 只在初次建立兩種共用網格時取樣。緊鄰的纜圈會互相擠扁，
// 依各節中點到另一圈弦線的最短距離，為兩股凸紋各留一半淨空。
function clearances(curve, count, radius) {
  const centres = curve.getSpacedPoints(count);
  const scratch = new THREE.Vector3();
  const segment = new THREE.Line3();
  return centres.map((point, i) => {
    let gap = radius * 2.16;
    for (let j = 1; j <= count; j += 1) {
      if (Math.abs(j - i) < 10 || point.distanceToSquared(centres[j]) > .04) continue;
      segment.set(centres[j - 1], centres[j]);
      segment.closestPointToPoint(point, true, scratch);
      gap = Math.min(gap, point.distanceTo(scratch));
    }
    return gap * .496;
  });
}

// 收繩中心的每圈都很短，等弧長取樣會把內圈削成多邊形。
// 按原來的繞行角度分段，再依折線累積長度還原連續的纜繩座標。
function lay(points, radius, count, coil, coarse = false) {
  const curve = new THREE.CatmullRomCurve3(points);
  if (coil) {
    curve.getPointAt = curve.getPoint;
    curve.getTangentAt = curve.getTangent;
  }
  const around = coarse ? 6 : 10;
  const tube = new THREE.TubeGeometry(curve,count,radius,around);
  const { position, normal, uv } = tube.attributes;
  const distance = coil ? curve.getLengths(count) : null;
  const length = curve.getLength();
  const width = coarse ? null : clearances(curve, count, radius);
  for (let i = 0; i < position.count; i += 1) {
    const ring = Math.floor(i / (around + 1));
    const u = coil ? distance[ring] : length * uv.getX(i);
    uv.setX(i,u);
    if (coarse) continue;
    // 三股絞合，凹槽與原有麻線著色器同相位。
    const phase = tau*(3*uv.getY(i)-u*16.45);
    const swelling = radius * (-.059 * cos(phase) + .017 * sin(u * 22.3) + .01 * cos(11.5 * u));
    const amount = Math.min(swelling, width[ring] - radius);
    const x = position.getX(i)+amount*normal.getX(i);
    const z = position.getZ(i)+amount*normal.getZ(i);
    // 繫緊的一側受圓木擠壓而扁平，底部散股不可穿過木板。
    const scale = coil ? 1 : Math.max(1, .239 / Math.hypot(x, z));
    const y = position.getY(i) + amount * normal.getY(i);
    position.setXYZ(i, x * scale, coil ? Math.max(.00012, y) : y, z * scale);
  }
  return tube;
}

function end(tube, radius, last) {
  const { path, tubularSegments } = tube.parameters;
  const index = last ? tubularSegments : 0;
  const point = path.getPointAt(Number(last));
  const along = tube.tangents[index].clone().multiplyScalar(last ? 1 : -1);
  const u = tube.normals[index];
  const v = tube.binormals[index];
  const polar = (angle,r,z) => point.clone().addScaledVector(along,radius*z)
    .addScaledVector(u,radius*r*cos(angle)).addScaledVector(v,radius*r*sin(angle));
  // 一段緊密的細繩束住三股麻纜，末梢露出未修剪齊的短股。
  const whipping = Array.from({ length: 61 }, (_, i) => (
    polar(tau * i / 10, 1.014 + .032 * sin(.53 * i), -1.22 + i * .018 + .039 * cos(.61 * i))
  ));
  const shaped = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(whipping),60,radius*.104,4)];
  for (let i = 0; i < 9; i += 1) {
    const angle = i*2.4;
    const root = i ? .615 : .011;
    const far = .66 + .38*sin(i*3.73 + (last ? 1 : 4));
    const path = new THREE.CatmullRomCurve3([
      polar(angle-.4,root,-.46),polar(angle,root,.05),
      polar(angle+.27,1.16*root,far),polar(angle+.38,1.36*root,far+.12),
    ]);
    const tassel = new THREE.TubeGeometry(path,4,radius*(i ? .359 : .461),6);
    const { position } = tassel.attributes;
    const tip = path.getPoint(1);
    for (let j = position.count-7; j < position.count; j += 1) {
      position.setXYZ(j,tip.x,tip.y,tip.z);
    }
    shaped.push(tassel);
  }
  // 細繩和散開的小股各自保有實際弧長，和主纜的公尺制座標連續。
  shaped.forEach(({ attributes, parameters }) => {
    const { uv } = attributes;
    const length = parameters.path.getLength();
    for (let j = 0; j < uv.count; j += 1) uv.setX(j, uv.getX(j) * length);
  });
  return shaped;
}

export default function pontoonRope(points, radius, coil = false) {
  const path = coil ? settle(points) : points;
  const tube = lay(path,radius,coil ? 318 : 284,coil);
  const line = mergeGeometries([tube, ...end(tube,radius,false), ...end(tube,radius,true)]);
  // 用環向座標的整數部分識別盤繩或繫樁，不另增緩衝或繪製批次。
  const { uv, position } = line.attributes;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setY(i, uv.getY(i) + (coil ? 2 : 4));
    if (coil && position.getY(i) < 0) position.setY(i, .00012);
  }
  line.userData.detailDistance = 48;
  line.userData.distant = lay(path,radius,coil ? 158 : 105,coil,true);
  return line;
}
