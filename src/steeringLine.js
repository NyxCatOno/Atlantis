import * as THREE from 'three';
import { steeringAxis } from './steeringOar.js';
import { finish } from './marineFinish.js';

const { cos, sin, sqrt, hypot, atan2, PI } = Math;
const palm = new THREE.Vector3(.157, .741, 0);
const handle = new THREE.Vector3(.315, 1.862, -4.021);
const down = new THREE.Vector3(0, -1, 0);
const fibre = 0xb98b59;

// 兩支舵槳間的橫索。中段平直，兩端的束結各繞過原來的握把，不改槳葉水線。
export function steeringLine({ half, long, support, rope }) {
  const { x, y, z } = handle;
  for (const side of [-1, 1]) {
    const { at, axis } = steeringAxis(side, half, long, support(side));
    const u = new THREE.Vector3(1, 0, 0).cross(axis).normalize();
    const v = axis.clone().cross(u);
    const coil = Array.from({ length: 31 }, (_, j) => {
      const t = (j / 30) * PI * 6;
      return at(-.882 + j * .0024)
        .addScaledVector(u, .061 * cos(t)).addScaledVector(v, .061 * sin(t)).toArray();
    });
    rope(coil, .012, fibre, 39, 6, finish.rope);
    const end = at(-.851);
    const mid = (end.x + x) * .5;
    const drop = side === -1 ? .088 : .032;
    // 客船的槳柄較靠後，橫索先向前繞，為放鬆的另一隻前臂留位置。
    const reach = Math.max(-.093, (end.z - z) * .32);
    rope([[x + side * .092, y, z], [x + side * .169, y, z],
      [mid, (end.y + y) * .5 - drop, z + reach],
      end.toArray()], .011, fibre, 16, 6, finish.rope);
    const stop = Array.from({ length: 21 }, (_, j) => {
      const a = j * PI * .2;
      return [x + side * (.082 + .0013 * j), y + .016 * cos(a), z + .016 * sin(a)];
    });
    rope(stop, .0067, 0x694125, 23, 5, finish.rope);
  }
  rope([[x - .096, y, z], [x + .096, y, z]], .011, 0x916843, 2, 9, finish.rope);
}

// 握籃和握舵共用同一側手掌的彎指掃描件。每幀只解舵手的一側肩肘，
// 讓胸背仍隨船身保持平衡，指節繞住同一段船體座標中的水平繩索。
export function takeHelm(group, person) {
  const { bones, boneInverses } = person.skeleton;
  const upper = bones[11];
  const fore = bones[12];
  const offset = palm.clone().applyMatrix4(boneInverses[12]);
  const reach = offset.length();
  const align = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(0, -PI / 2, atan2(-offset.x, -offset.y), 'YXZ'),
  );
  const root = group.position.clone();
  root.y += person.position.y;
  const shoulder = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const torso = new THREE.Quaternion();
  const arm = new THREE.Quaternion();
  const turn = new THREE.Quaternion().setFromAxisAngle(down, .31);
  const lateral = new THREE.Vector3(1, 0, 0);
  return () => {
    torso.copy(group.quaternion).multiply(bones[0].quaternion).multiply(bones[1].quaternion);
    shoulder.copy(upper.position).applyQuaternion(bones[1].quaternion)
      .add(bones[1].position).applyQuaternion(bones[0].quaternion)
      .add(bones[0].position).applyQuaternion(group.quaternion).add(root);
    const dx = handle.x - shoulder.x;
    const dy = shoulder.y - handle.y;
    const dz = handle.z - shoulder.z;
    // 肘與掌心保持在同一縱剖面，前臂旋前後掌軸便能平行橫索。
    const span = hypot(dy, dz);
    const length = sqrt(fore.position.y ** 2 - dx ** 2);
    const along = (length ** 2 + span ** 2 - reach ** 2) / (2 * span);
    const back = sqrt(Math.max(0, length ** 2 - along ** 2));
    const drop = (dy * along + dz * back) / span;
    const forward = (dz * along - dy * back) / span;
    arm.setFromUnitVectors(down, direction.set(dx, -drop, forward).normalize()).multiply(turn);
    upper.quaternion.copy(torso.invert()).multiply(arm);
    fore.quaternion.setFromAxisAngle(lateral, -atan2(dz - forward, dy - drop))
      .multiply(align).premultiply(arm.invert());
  };
}
