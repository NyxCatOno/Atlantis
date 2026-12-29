import collar from './collar.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './builder.js';

// 十件頭像的下頜、鼻尖及眉骨高度。每尊先在自身座標刻出五官，再依頸部轉軸安裝。
const noses = [.098, .1, .1, .109, .105, .112, .09, .115, .105, .111];
const necks = [[-.017, 1.501, .018], [-.017, 1.497, -.024], [-.065, 1.448, .048]];
const { smoothstep } = THREE.MathUtils;
const bell = (t) => Math.exp(-t * t);

export function likeness(i) {
  const rnd = seeded(Math.imul(i + 1417, 27473));
  const roll = () => 2 * rnd() - 1;
  const seat = (i * 7 + Math.floor(i / 5) + Math.floor(i / 13)) % 3;
  const head = (i * 7 + Math.floor(i / 10) * 3) % 10;
  return {
    head, seat, mirror: rnd() < .5 ? -1 : 1,
    temples: .116 * roll(), jaw: .196 * roll(), chin: .018 * roll(), cheek: .012 * roll(),
    bridge: .012 * roll(), eyes: .006 * roll(), brow: .008 * roll(), lips: .008 * roll(),
    smile: .005 * roll(), nose: .2 * roll(), length: .076 * roll(), arch: .007 * roll(),
    lean: .21 * roll(), pitch: .122 * roll() + .041, waist: .61 * roll(),
    height: .948 + .056 * rnd(), shoulders: .92 + .21 * rnd(),
    tilt: roll() * .28, turn: .76 * roll(), nod: .32 * roll() + .11,
    elbow: .04 + .96 * rnd(), hand: roll() * .305,
    ankles: .438 * roll(), knees: roll() * .478, reach: roll() * .068,
  };
}

export function features([x, y, z], p) {
  const a = Math.abs(x);
  const h = y - noses[p.head];
  const front = smoothstep(z, .023, .098);
  const jaw = bell((h + .045) / .049);
  const cheek = bell((a - .062) / .031) * bell(h / .039);
  const eye = bell((a - .041) / .032) * bell((h - .036) / .026);
  const ridge = bell(x / .021) * bell((h - .011) / .046);
  const mouth = bell(x / .05) * bell((h + .028) / .018);
  return [
    x * (1 + p.temples + front * (p.jaw * jaw + p.nose * ridge))
      + front * Math.sign(x) * eye * p.eyes,
    y * (1 + p.length) + front * (p.smile * mouth * (a / .036) ** 2
      + eye * (p.brow + p.arch * ((a - .041) / .03)) - p.chin * jaw * bell(x / .056)),
    z + front * (ridge * p.bridge + mouth * p.lips + cheek * p.cheek - eye * p.cheek * .39),
  ];
}

// 上身扭轉與膝、踝分開，坐骨保持在海豚背上。肘以上的權重由衣袖和身體的空隙界定。
export function pose(x, y, z, p) {
  if (p.seat === 0 && y > 1.15 && z > .126) {
    const arm = y > 1.32 ? Number(z > .141 + Math.max(0, 1.482 - y) * .61)
      : smoothstep(z + (y - 1.23) * .444, .235, .294) * smoothstep(y, 1.15, 1.267);
    const a = arm * p.elbow;
    const dx = x + .12;
    const dy = y - 1.17;
    const dz = z - .358;
    const forearm = dy * Math.cos(p.hand * arm) - dz * Math.sin(p.hand * arm);
    z = .358 + dy * Math.sin(p.hand * arm) + dz * Math.cos(p.hand * arm);
    x = -.12 + dx * Math.cos(a) - forearm * Math.sin(a);
    y = 1.17 + dx * Math.sin(a) + forearm * Math.cos(a);
  }
  if (p.seat === 2) {
    y -= smoothstep(y, 1.229, 1.47) * .065;
    x += .057 * smoothstep(y, 1.11, 1.34) * smoothstep(-x, .126, .24);
  }
  const t = smoothstep(y, .935, 1.407);
  const lower = 1 - smoothstep(y, .48, .94);
  const twist = p.waist * t + p.knees * (1 - t) + lower * p.ankles * .56;
  const height = Math.max(0, y - .9);
  const up = height * p.height;
  const side = x * (1 + t * (p.shoulders - 1)) + lower * .17 * p.ankles;
  const ahead = z + lower * p.reach;
  return [
    p.mirror * (side * Math.cos(twist) + ahead * Math.sin(twist) + up * p.lean),
    Math.min(y, .9) + up - t * (x * p.lean + z * p.pitch),
    ahead * Math.cos(twist) - side * Math.sin(twist) + up * p.pitch,
  ];
}

function sculpt(model, transform, mirror) {
  const geo = model.clone();
  const v = geo.attributes.position;
  for (let i = 0; i < v.count; i += 1) {
    v.setXYZ(i, ...transform(v.getX(i), v.getY(i), v.getZ(i)));
  }
  if (mirror) {
    const ix = geo.index.array;
    for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  }
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i += 1) {
    if (!(Math.abs(n.getY(i)) + Math.abs(n.getX(i)) + Math.abs(n.getZ(i)) > .5)) n.setXYZ(i, 0, 1, 0);
  }
  return geo;
}

export default function portrait(scene, i) {
  const p = likeness(i);
  const pivot = new THREE.Vector3(...pose(...necks[p.seat], p));
  const rotation = new THREE.Euler(p.nod + p.pitch, p.mirror * (.68 * p.waist + p.turn),
    p.tilt - p.lean * p.mirror, 'YXZ');
  const v = new THREE.Vector3();
  function level(k) {
    const master = (key) => scene.getObjectByName(key + '_' + k).geometry;
    const seat = sculpt(master('seat' + p.seat), (x, y, z) => pose(x, y, z, p), p.mirror < 0);
    if (p.seat === 0) {
      // 石膏原件兩指靠在頰上。分離觸點，避免轉腕時把連接面拉成細長的三角形。
      const { position } = master('seat0').attributes;
      const faces = [];
      const indices = seat.index.array;
      for (let j = 0; j < indices.length; j += 3) {
        const a = indices[j];
        const b = indices[j + 1];
        const c = indices[j + 2];
        const z = [a, b, c].map((n) => position.getZ(n) - Math.max(0, 1.482 - position.getY(n)) * .61);
        if (position.getY(a) > 1.306 && Math.min(...z) < .141 && Math.max(...z) > .141) continue;
        faces.push(a, b, c);
      }
      seat.setIndex(faces);
    }
    const head = sculpt(master('mask' + p.head), (x, y, z) => {
      v.fromArray(features([x, y, z], p)).applyEuler(rotation).add(pivot);
      return v.toArray();
    }, false);
    const neck = collar(p, pivot, rotation, k === 0);
    const geo = mergeGeometries([seat, neck, head]);
    geo.userData.number = i + 1;
    geo.userData.faceStart = seat.attributes.position.count + neck.attributes.position.count;
    return geo;
  }
  const proxy = level(1);
  proxy.userData.detailDistance = 95;
  proxy.userData.portrait = true;
  // 首次靠近才精雕，快取由 visibility 管理。
  proxy.refine = () => level(0);
  return proxy;
}
