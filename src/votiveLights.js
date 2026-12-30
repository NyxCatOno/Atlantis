import * as THREE from 'three';
import { shadowStarts } from './fireShadows.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const centerZ = -21;
// 前後門、長廊、殿內燈列皆沿實際柱距排列。直列沿 Z，橫列沿 X，
// offset 是距殿心的垂直距離。銅盞的支架位置與照明共用這份座標。
const rows = {
  gate: { offset: 48.55, start: -22.75, pitch: 6.5, count: 8, y: 53.72, holder: 1.18, size: 1.01, power: 20 },
  flank: { side: true, offset: 24.25, start: -6.5 * 94 / 15, pitch: 188 / 15,
    count: 7, y: 53.72, holder: 1.06, size: .86, power: 17 },
  lintel: { offset: 43, start: -19.5, pitch: 13, count: 4, y: 61.8, size: 1.06, power: 24 },
  walk: { side: true, offset: 19.05, start: -37.6, pitch: 188 / 15,
    count: 7, y: 61.8, size: 1.06, power: 20 },
  hall: { side: true, offset: 6.85, start: -27, pitch: 13.5, count: 5, y: 61.8, size: 1.06, power: 13 },
  gable: { offset: 51.84, start: -18.6, pitch: 12.4, count: 4, y: 73.21, size: .92, power: 26, radius: 3.6 },
};

export function votiveLamps() {
  const result = [];
  for (const [row, bank] of Object.entries(rows)) {
    const { side, offset, start, pitch, count, y, size, power, holder = 0 } = bank;
    for (const s of [-1, 1]) {
      for (let i = 0; i < count; i += 1) {
        const along = start + i * pitch;
        const x = side ? s * offset : along;
        const z = centerZ + (side ? along : s * offset);
        result.push({ x, y, z, size, strength: power, holder, row });
      }
    }
  }
  return result;
}

// 每側每列至多八盞燈，三位可放下六個槽號及「沒有候選」。只傳四組 ivec4，
// 各片段仍依原門檻比對實際燈心。首兩列為低燈，其餘沿用 votiveLamps 的順序。
export const cupDepths = [-1, -12, -24.15, -49.4];
export function templeShadows() {
  const cups = [-5.53, 5.53].flatMap((x) => cupDepths.map((z) => ({ x, y: 53.286, z })));
  const centers = cups.concat(votiveLamps().map(({ x, y, z, holder, size }) => ({
    x, y: y + holder * .449 + size * .39, z,
  })));
  const lengths = [cupDepths.length, ...Object.values(rows).map(({ count }) => count)];
  const starts = new Int32Array(centers.length);
  const slots = new Int32Array(16);
  function update(lights) {
    shadowStarts(centers, centers.length, lights, starts);
    let lamp = 0;
    for (let bank = 0; bank < lengths.length * 2; bank += 1) {
      const count = lengths[bank >> 1];
      let packed = 0;
      for (let i = 0; i < count; i += 1) packed |= starts[lamp + i] << (3 * i);
      slots[bank] = packed;
      lamp += count;
    }
  }
  return { slots, update };
}

// 淺盤由三根斜桿吊在橫樑上。外牆的油盞則裝在簷下伸出的三角銅架。
function fixture(hanging) {
  const profile = [[0, -.42], [.09, -.42], [.15, -.36], [.134, -.315],
    [.22, -.302], [.39, -.21], [.48, -.09], [.52, -.075], [.52, .023],
    [.465, .023], [.45, -.034], [0, -.034]];
  const shapes = [new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 28)];
  const up = new THREE.Vector3(0, 1, 0);
  function rod(r, start, end) {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const d = b.clone().sub(a);
    const shape = new THREE.CylinderGeometry(r, r, d.length(), 7);
    shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize()));
    shapes.push(shape.translate(...a.lerp(b, .5).toArray()));
  }
  if (hanging) {
    for (let i = 0; i < 3; i += 1) {
      const a = i * Math.PI * 2 / 3;
      const x = .492 * Math.cos(a);
      const z = .492 * Math.sin(a);
      rod(.021, [x, -.04, z], [.105 * x, 1.72, .105 * z]);
      shapes.push(new THREE.SphereGeometry(.067, 8, 5).translate(x, -.029, z));
    }
    rod(.034, [0, 1.7, 0], [0, 7.2, 0]);
    for (const h of [1.73, 1.925, 5.98, 6.317]) {
      shapes.push(new THREE.SphereGeometry(.1, 10, 7).scale(1, .76, 1).translate(0, h, 0));
    }
  } else {
    shapes.push(new THREE.BoxGeometry(.44, .17, 3.17).translate(0, -.51, -1.41));
    rod(.081, [0, -.53, 0], [0, -2.48, -3.06]);
    rod(.054, [0, -.45, -1.34], [0, -1.41, -1.34]);
  }
  return mergeGeometries(shapes);
}

export function votiveFixtures(scene, lamps, mats) {
  const group = new THREE.Group();
  group.name = '主殿銅燈';
  scene.add(group);
  function arrange(geometry, mat, positions) {
    const batch = new THREE.InstancedMesh(geometry, mat, positions.length);
    const matrix = new THREE.Matrix4();
    positions.forEach(({ x, y, z }, i) => {
      matrix.makeRotationY(z < centerZ ? Math.PI : 0).setPosition(x, y, z);
      batch.setMatrixAt(i, matrix);
    });
    batch.castShadow = true;
    batch.receiveShadow = true;
    group.add(batch);
  }
  const extra = lamps.filter(({ row, holder }) => row && !holder);
  arrange(fixture(true), mats.bronze, extra.filter((lamp) => lamp.row !== 'gable'));
  arrange(fixture(false), mats.bronze, extra.filter((lamp) => lamp.row === 'gable'));
  const rim = new THREE.TorusGeometry(.518, .017, 6, 28).rotateX(Math.PI / 2).translate(0, -.047, 0);
  arrange(rim, mats.gold, extra);
}

// 每列只需計算受光點兩側的燈。以燈間距漸隱相鄰區段的貢獻，跨過柱線仍連續。
// 由表面位置選燈，故地面、俯瞰與反射探針會得到相同的直接照明。
export const votiveFunctions = `
  uniform highp ivec4 templeSlots[4];
  int templeStart(int bank, int lamp) {
    return (templeSlots[bank/4][bank%4] >> (lamp*3)) & 7;
  }
  vec3 oilRow(vec3 p, vec3 n, vec3 ray, vec3 albedo, vec3 shine,
      vec3 origin, vec3 stepBy, float last, float power, float softening, float spread, float time, vec2 visibility, int bank) {
    float segment = dot(p-origin,stepBy) / dot(stepBy,stepBy);
    float index = clamp(floor(segment),0.,last-1.);
    float portion = clamp(segment-index,0.,1.);
    vec3 result = vec3(0.);
    for (int i=0; i<2; i++) {
      float fade = smoothstep(.29,1.,abs(float(i)-portion));
      if (fade >= 1.) continue;
      vec3 lamp = origin + (index+float(i))*stepBy;
      vec3 delta = lamp-p;
      float d2 = dot(delta,delta);
      if (d2 >= 400.) continue;
      // 火焰與牆面同時逐盞亮起，火焰著色器的相位採用世界座標。
      float phase = dot(lamp.xz-vec2(0.,21.),vec2(73.14,19.77));
      float seed = fract(phase*.19317);
      float lit = smoothstep(seed*.29,.66+seed*.28,lampPhase);
      if (lit <= .001) continue;
      vec3 L = delta*inversesqrt(.001+d2);
      float incidence = max(0.,dot(n,L));
      float spec = pow(max(0.,dot(ray,L)),spread);
      float pulse = time*9.42+phase;
      float flux = .96+.067*sin(pulse)+.043*sin(pulse*1.724);
      float reach = mix(visibility.x,visibility.y,mod(index+float(i),2.));
      reach = flameReachFrom(lamp-vec3(0.,0.,21.),p-vec3(0.,0.,21.),n,reach,
        templeStart(bank,int(index)+i));
      float energy = (.066+.934*reach)*lit*power*flux*(1.-fade)*(1.-smoothstep(144.,400.,d2))/(softening+d2);
      result += energy*(albedo*(.075+.72*incidence)+shine*(.09+1.53*spec)*incidence);
    }
    return result;
  }
`;

const number = (value) => value.toFixed(6);
function sample(key, sign, access = 'vec2(1.)') {
  const { side, offset, start, pitch, count, y, power, size, holder = 0, radius = 1.08 } = rows[key];
  const bank = 2 + 2 * Object.keys(rows).indexOf(key);
  const cross = number(offset) + '*' + sign;
  const x = side ? cross : number(start);
  const z = side ? number(start) : cross;
  const level = number(y + holder * .449 + .39 * size);
  const step = side ? '0.,0.,' + number(pitch) : number(pitch) + ',0.,0.';
  return `oilRow(localPos,facet,reflected,diffuseColor.rgb,material.specularColor,
    vec3(${x},${level},${z}),vec3(${step}),${number(count - 1)},${number(power)},${number(radius ** 2)},spread,tidalClock,${access},
    ${bank}+int(${sign}>0.))`;
}

export const votiveLighting = `
  if (lampPhase>.001 && vStone.y>43. && vStone.y<87. &&
      abs(vStone.x)<39. && abs(vStone.z+21.)<67.) {
    vec3 localPos = vStone + vec3(0.,0.,21.);
    vec3 facet = inverseTransformDirection(normal,viewMatrix);
    vec3 reflected = reflect(-normalize(toEye),facet);
    float spread = mix(56.,10.,roughnessFactor);
    vec3 light = vec3(0.);
    vec3 extent = abs(localPos);
    float side = smoothstep(12.5,16.5,extent.x);
    float end = smoothstep(25.,38.,extent.z);
    if (end>0.) {
      float facing = sign(localPos.z);
      light += end*(${sample('gate', 'facing')}+${sample('lintel', 'facing')});
      if (vStone.y>56.) light += smoothstep(56.,62.,vStone.y)*${sample('gable', 'facing')};
    }
    if (side>0. && extent.z<53.) {
      float facing = sign(localPos.x);
      light += side*(1.-smoothstep(40.,53.,extent.z))
        *(${sample('flank', 'facing')}+${sample('walk', 'facing')});
    }
    if (end<1. && side<1.) {
      light += (1.-side)*(1.-end)*(${sample('hall', '1.', 'pendantReach.zw')}+${sample('hall', '-1.', 'pendantReach.xy')});
    }
    float fade = smoothstep(43.,48.,vStone.y)*(1.-smoothstep(80.,87.,vStone.y))
      *(1.-smoothstep(28.,39.,extent.x))*(1.-smoothstep(57.,67.,extent.z));
    float plate = inHall*(1.-smoothstep(51.05,51.12,vStone.y))*smoothstep(.76,1.,facet.y);
    reflectedLight.directDiffuse += light*vec3(1.,.407,.112)*fade*(1.-.36*plate);
  }
`;
