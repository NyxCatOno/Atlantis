import * as THREE from 'three';
import { finish } from './marineFinish.js';

const toPoint = (v) => new THREE.Vector3(...v);
const { cos, sin, PI } = Math;
const bronze = 0xb7834a;
const elm = 0x915f38;
const cord = 0xaa8661;

// 兩舷各一支。支點平行船緣，槳自手柄至末端共用一條軸線。
// 依船寬調整橫向伸出量，避免較窄的客船上握柄穿入船夫的身體。
export function steeringAxis(s, half, long, rest) {
  const seat = toPoint(rest);
  const pivot = seat.clone().add(new THREE.Vector3(.171*s, .166, 0));
  const tip = new THREE.Vector3(s*(half+.42), -1.004, -long*1.054);
  const axis = tip.clone().sub(pivot).normalize();
  const at = (t) => pivot.clone().addScaledVector(axis, t);
  const start = at(-1.02);
  const length = pivot.distanceTo(tip);
  return { start, tip, at, pivot, axis, length };
}

// 以船心為水平原點，記下槳軸切過平均水面的座標及水位每升一公尺的位移。
// 波高由水面片元著色器取得，船的橫搖、縱搖與升沉皆沿用當幀姿態。
const direction = new THREE.Vector3();
const fulcrum = new THREE.Vector3();
export function oarWaterline(out, ship, line) {
  direction.copy(line.axis).applyQuaternion(ship.quaternion);
  fulcrum.copy(line.pivot).multiplyScalar(ship.scale?.x ?? 1).applyQuaternion(ship.quaternion);
  const x = direction.x / direction.y;
  const z = direction.z / direction.y;
  const h = fulcrum.y + ship.position.y;
  return out.set(fulcrum.x - h * x, fulcrum.z - h * z, x, z);
}

export default function steeringOar(s, half, long, rest, detailed, tools) {
  const { add, rod, rope, skin, plank } = tools;
  const { start, at, pivot, axis, length } = steeringAxis(s, half, long, rest);
  const along = (t) => at(t).toArray();
  const atBlade = (t) => along(length - t);
  const edge = new THREE.Vector3(1,0,0).cross(axis).normalize();
  // 木葉橫截面由中肋向薄刃逐漸收尖。末端留短平口，避免使用整顆橢球。
  const face = axis.clone().cross(edge).normalize();
  const profile = [
    [0, .001, .001], [.014, .094, .015], [.043, .15, .023], [.087, .185, .029],
    [.17, .198, .034], [.39, .202, .04], [.72, .181, .043], [1.01, .148, .05],
    [1.21, .124, .054], [1.38, .089, .055], [1.52, .058, .053], [1.55, .052, .049],
  ];
  const shape = detailed ? profile : [0,2,4,6,8,11].map((i) => profile[i]);
  const sides = detailed ? 18 : 6;
  const blade = skin(sides, shape.length-1, (u, v) => {
    const [t, w, h] = shape[Math.round(v * (shape.length - 1))];
    const angle = u*PI*2;
    const keel = .49+.51*cos(angle)**6;
    return at(length - t).addScaledVector(edge,w*sin(angle))
      .addScaledVector(face,h*cos(angle)*keel).toArray();
  });
  const { uv, normal } = blade.attributes;
  for (let row = 0; row < shape.length; row += 1) {
    const j = row * (sides+1);
    const n = new THREE.Vector3().fromBufferAttribute(normal,j)
      .add(new THREE.Vector3().fromBufferAttribute(normal,j+sides)).normalize();
    for (const k of [j,j+sides]) normal.setXYZ(k,n.x,n.y,n.z);
    for (let i = j; i <= j+sides; i += 1) uv.setY(i, shape[row][0]);
  }
  add(blade, elm, 1, finish.blade);
  rod(start.toArray(), atBlade(1.44), .048, elm, 1.11);
  if (!detailed) return;
  // 舷外短托與舵栓固定槳身，纏繩從托板下方繞過，兩端各一個銅箍。
  const [x, y, z] = rest;
  add(plank(.422,.108,.38).translate(x+.099*s,y+.053,z),0x563220);
  for (const side of [-1,1]) {
    const pin = [pivot.x+side*.096,y+.085,z];
    rod(pin,[pin[0],y+.291,z],.039,0x583a22);
    rod([pin[0],y+.245,z],[pin[0],y+.273,z],.041,bronze,1,finish.bronze);
  }
  for (const [a,b,r] of [[-.97,-.93,.05],[-.69,-.65,.051],[-.13,-.11,.052],
    [.114,.143,.052],[length-1.61,length-1.56,.057]]) {
    rod(along(a),along(b),r,bronze,1,finish.bronze);
  }
  rod(along(-.928),along(-.688),.052,0x513025,1);
  for (const turn of [-1,1]) {
    const shift = .086*turn;
    const nodes = [[.092,-.019,-.043],[.148,.018,-.024],[.125,.161,0],
      [.072,.225,.035],[0,.244,.018],[-.093,.197,-.01],[-.119,.048,-.039],
      [-.07,-.019,-.043],[.092,-.019,-.043]];
    rope(nodes.map(([dx,dy,dz]) => [pivot.x+s*dx,y+dy-shift*.50,z+dz+shift]),
      .014,cord,24,6,finish.rope);
  }
}
