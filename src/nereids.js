import nacre from './nacre.js';
import portrait from './portraits.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import dolphin from './dolphin.js';
import garments from './mantle.js';
import treasury from './treasury.js';
import joints from './castJoints.js';

// 柏拉圖只記載數量及騎乘海豚。階梯式回廊與排列是為此殿另作的設計。
// 兩側各 20 座，靠主像的 10 座再升一層，兩側各 50 組。
export const niches = [];
for (const side of [-1, 1]) {
  for (let bay = 5; bay < 25; bay += 1) {
    const end = bay >= 23;
    niches.push({
      bay, side, end, levels: bay >= 13 && bay < 23 ? 3 : 2,
      x: side * (end ? 5.64 - (bay - 23) * 2.29 : 7.59),
      z: end ? -45.4 : 7.56 - bay * 2.29,
      yaw: end ? Math.PI : -side * Math.PI / 2,
    });
  }
}

export function galleries(b) {
  const shells = nacre(b);
  for (const { x, z, yaw, bay, levels } of niches) {
    b.group(x, 51, z, yaw, () => {
      b.detailBox('dark', 0, .093, 0, 2.286, .186, 1.442);
      b.detailBox('marble', 0, .21, 0, 2.286, .102, 1.31);
      b.detailBox('copper', 0, .434, 0, 2.255, .37, 1.21);
      for (let tier = 0; tier < levels; tier += 1) {
        const y = tier * 2.471;
        shells(y);
        b.detailBox('teal', 0, 1.81 + y, -.569, 2.289, 2.48, .163);
        if (tier > 0) b.detailBox('bronze', 0, y + .456, 0, 2.28, .31, 1.2);
        b.detailBox('bronze', 0, y + .672, 0, 2.288, .154, 1.362);
        b.detailBox('gold', 0, y + .766, 0, 2.286, .052, 1.395);
        b.detailBox('teal', 0, y + .843, 0, 2.24, .104, 1.268);
        for (const s of [-1, 1]) {
          b.box('gold', s * 1.077, y + 1.998, -.463, .042, 2.24, .046);
          b.box('gold', 0, y + .421, s * .609, 2.244, .026, .044);
        }
        b.cyl('bronze', 0, y + .43, .632, .159, .174, .088, 24, 0, Math.PI / 2);
        b.cyl('gold', 0, y + .43, .688, .115, .139, .04, 10, 0, Math.PI / 2);
        b.cyl('teal', 0, y + .43, .718, .058, .078, .028, 12, 0, Math.PI / 2);
        const support = (dx) => {
          b.cyl('bronze', dx, y + 1.985, .362, .044, .064, 2.179, 12);
          for (const h of [.941, 2.897]) b.cyl('gold', dx, h + y, .362, .091, .102, .104, 14);
        };
        support(-1.134);
        if (bay === 5 || bay === 22 || bay >= 23 || bay === 13) support(1.134);
      }
      const top = (levels - 2) * 2.471;
      b.detailBox('gold', 0, top + 5.53, -.25, 2.29, .084, .966);
      b.detailBox('bronze', 0, top + 5.648, -.25, 2.29, .159, .973);
    });
  }
}

export function riders(scene) {
  const castJoints = joints(scene);
  return Array.from({ length: 100 }, (_, i) => castJoints(portrait(scene, i), i));
}

export async function drapery() {
  const model = await new GLTFLoader().loadAsync('./sculpture/sea.glb');
  return riders(model.scene);
}

export function procession(b, figures) {
  const drape = treasury(b.mats.gold, 'nereid');
  const hem = garments({ add: b.add, mats: { gold: drape } });
  const cast = treasury(b.mats.gold, 'nereid');
  cast.name = 'nereid';
  cast.vertexColors = true;
  cast.color.setHex(0xf6c371);
  cast.roughness = .346;
  const mount = treasury(b.mats.gold, 'dolphin');
  mount.color.setHex(0xde9f5a);
  mount.roughness = .277;
  let id = 0;
  for (const { x, z, yaw, bay, side, levels } of niches) {
    for (let tier = 0; tier < levels; tier += 1) {
      const variant = (bay * 3 + tier * 7 + side + 1 + Math.floor(bay / 5)) % 5;
      const heading = yaw + .042 * Math.sin(bay * 3.43 + side + tier);
      b.group(x, 51.895 + 2.471 * tier, z, heading, () => {
        dolphin(b, (bay + tier + side + 1) % 3, mount);
        const angle = Math.sin(bay * 1.487 + side) * .133;
        if (id % 4 !== 0) hem((id * 13 + variant) % 15, id, angle);
        b.add(cast, figures[id], -.038, -.004, .035, angle);
        id += 1;
      });
    }
  }
}

// 同一份龕位表供逐尊取景及導覽使用。視角由走道向內，避開中柱與壁燈。
export function sculptureView(number) {
  let i = number - 1;
  for (const { x, z, yaw, levels } of niches) {
    if (i < levels) {
      const y = 53.174 + 2.471 * i;
      const distance = 1.46;
      return {
        eye: [x + Math.sin(yaw) * distance, y, z + Math.cos(yaw) * distance],
        aim: [x, y, z], fov: 55,
      };
    }
    i -= levels;
  }
  throw new RangeError('Unknown statue');
}
