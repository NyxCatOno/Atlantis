import * as THREE from 'three';
import { characterMaterial, identity } from './identity.js';
import { costume } from './chiton.js';
import { citizenBody } from './people.js';
import { rig, sides } from './peopleMesh.js';
import gait from './gait.js';
import { fixate } from './eyeMotion.js';
import { rest, settleHands, stance } from './deckPose.js';
import { takeHelm } from './steeringLine.js';
import streetSandals from './streetSandals.js';

const { sin, cos } = Math;
const wardrobe = new WeakMap();

// 海風曝曬的臉頰和小臂較深，衣緣保留潮濕色差和乾去的鹽痕。
// 只改船員的材質實例，沿用人物原有的膚色圖集與衣料座標。
function weathered(source, looks) {
  const material = characterMaterial(source, looks);
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '/deck';
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      if (skinArea > .5) {
        float exposed = max(smoothstep(1.46,1.58,p.y),1.-smoothstep(1.03,1.35,p.y));
        float speck = grain(st*422.);
        float weather = grain(st*45.)-.5;
        float freckle = smoothstep(.72,.954,speck+weather*.23);
        float fine = 1.-smoothstep(.0012,.0043,texel);
        float shadow = 1.-smoothstep(.044,.104,abs(p.y-1.481));
        float knuckle = 1.-smoothstep(.016,.078,abs(p.y-.767));
        diffuseColor.rgb *= mix(vec3(1.),vec3(.849,.739,.661),exposed*(.76+.33*blush));
        diffuseColor.rgb *= 1. + weather*.119 - fine*(.25*freckle-.086*(speck-.5))
          - shadow*.157 - knuckle*.082;
        roughnessFactor = clamp(roughnessFactor+.056*weather+.04,.315,.89);
      } else if (vMask.x > 1.5) {
        vec2 weft = vec2(fract(vMask.x),vMask.y);
        float splash = grain(weft*vec2(19.,35.));
        float worn = grain(weft*vec2(71.,111.));
        float salt = weft.y - splash*.038 - worn*.013;
        float damp = 1.-smoothstep(.0,.076,salt);
        float fringe = 1.-smoothstep(.001,.008,abs(salt-.051));
        float cuff = step(3.,vMask.x);
        float fold = (1.-smoothstep(.036,.184,abs(p.y-1.06)))*.18;
        diffuseColor.rgb *= .96+.12*(worn-.5)+.094*(splash-.5)-fold
          - damp*(.23-.092*cuff)+.131*fringe;
        roughnessFactor -= .084*damp;
      }
      #include <lights_physical_fragment>
    `);
  };
  return material;
}

// 坐姿只取人物庫的前臂、手、膝下與腳趾，大腿由橫過兩膝的衣料遮住。
export function seatedLimbs(g, style, forms) {
  const shape = forms[style.type];
  sides.forEach((s, side) => {
    for (const part of [shape.arm, shape.leg]) {
      const { points, order } = part;
      const first = g.positions.length / 3;
      const start = g.indices.length;
      const shift = side * 5;
      for (let j = 0; j < points.length; j += 10) {
        const x = points[j] / 25000 - .5;
        const y = points[j + 1] / 25000 - .5;
        const depth = points[j + 2] / 25000 - .5;
        const spread = 1 - THREE.MathUtils.smoothstep(y, .701, .749);
        const fingertip = depth > .022 ? 1 : depth < -.011 ? -1 : 0;
        const z = part === shape.arm
          ? depth * (.847 + .153 * THREE.MathUtils.smoothstep(y, .741, .809)) - .009 * spread * fingertip
          : depth;
        // 手掌沿前臂自然旋前，指尖隨腕轉向膝面，而非雙掌相對。
        const twist = part === shape.arm ? 1.34 * (1 - THREE.MathUtils.smoothstep(y, .828, 1.083)) : 0;
        const dx = x - .192;
        const px = .192 + dx * cos(twist) - z * sin(twist);
        const pz = dx * sin(twist) + z * cos(twist);
        const wrist = part === shape.arm ? -.463 * (1 - THREE.MathUtils.smoothstep(y, .819, .884)) : 0;
        const py = .848 + (y - .848) * cos(wrist) - pz * sin(wrist);
        const bent = pz * cos(wrist) + (y - .848) * sin(wrist);
        const bone = [points[j + 3] + shift, points[j + 4] + shift, points[j + 5] / 65535];
        g.vertex(s * px, py, bent, style.skin, bone, points[j + 6] / 40000);
      }
      for (let i = 0; i < order.length; i += 3) {
        const a = order[i];
        const b = order[i + 1];
        const c = order[i + 2];
        if (Math.min(points[a * 10], points[b * 10], points[c * 10]) < 12500) continue;
        if (part === shape.leg && Math.min(points[a * 10 + 1], points[b * 10 + 1], points[c * 10 + 1]) > 26750) continue;
        g.indices.push(first + a, first + (s > 0 ? b : c), first + (s > 0 ? c : b));
      }
      if (part === shape.leg) streetSandals(g, style, s, 5 + shift, first * 3, start);
    }
  });
}

function attire(id, seated, library, makeBody) {
  if (!wardrobe.has(library)) wardrobe.set(library, new Map());
  const cache = wardrobe.get(library);
  const key = id + (seated ? 18 : 0);
  if (!cache.has(key)) {
    const style = costume(id, true);
    const role = seated ? 'bench' : 'deck';
    const near = seated ? makeBody(style, role, true) : citizenBody({ ...style, deck: true }, library.forms);
    const far = makeBody(style, role, false);
    if (seated) {
      for (const geometry of [near, far]) {
        const p = geometry.attributes.position;
        // 膝上衣料跟隨骨盆，烘焙時先回到直立的綁定高度。
        for (let i = geometry.userData.fixed; i < p.count; i += 1) {
          const y = p.getY(i);
          const pressed = p.getZ(i) < .238 ? Math.max(.414, y) : y;
          p.setY(i, pressed + .4);
        }
      }
    }
    cache.set(key, { near, far, style });
  }
  return cache.get(key);
}

function balance(person, actor, time) {
  const { seed, phase, looks, seated } = actor;
  const { bones } = person.skeleton;
  gait(person, actor, time);
  actor.stance?.apply();
  const shift = phase + time * (.53 + .19 * looks.shape.w);
  const breeze = sin(shift * 1.81) * cos(shift * .51);
  const glance = .19 * sin(shift) + .31 * sin(phase);
  bones[1].rotation.z += .024 * breeze;
  // 舵手大部分時間望向航道，偶爾才偏頭檢查舷側。
  if (actor.steer) {
    bones[2].rotation.y = -.18 + .59 * glance + .048 * sin(shift * 2.7);
    bones[1].rotation.x += .025;
  } else bones[2].rotation.y += glance;
  bones[2].rotation.x += seated ? .097 + .052 * breeze : .016 * breeze;
  fixate(looks.gaze, shift * 1.44, phase, actor.steer ? .113 : .184,
    bones[2].rotation.y, seated ? .082 : 0);
  looks.expression.set(.23 * cos(shift), -.28 + .164 * sin(shift), .012 * breeze);
  looks.fold.set(shift, seated ? 0 : .243 + .081 * breeze);
  if (seated) {
    rest(bones, actor.outfit.seed, breeze);
    return;
  }
  // 船上沒有持物或扶腰的陸地姿勢。保留肩膀晃動，手指在衣襬之外放鬆。
  sides.forEach((s, i) => {
    const arm = 6 + i * 5;
    if (actor.steer && i === 1) return;
    const wave = sin(shift * .93 + i * 2.6);
    const side = seed % 2 ? -1 : 1;
    if (s === side && seed % 4 < 2 && !actor.outfit.mantle) {
      bones[arm].rotation.set(.138 + .007 * breeze, -s * .083, s * .54);
      bones[arm + 1].rotation.set(-1.277, -s * .53, -s * .134, 'YXZ');
    } else {
      const hold = side === s ? .134 : 0;
      bones[arm].rotation.set(.092 + .046 * wave, -.051 * s, s * (.247 + .016 * breeze));
      bones[arm + 1].rotation.set(-.313 - hold - .052 * wave, -.127 * s, .038 * s, 'YXZ');
    }
  });
  actor.steer?.();
}

export default function deckCrew(group, seed, seated, library, plain, makeBody) {
  // 船上相鄰乘員的編號相差三。把三種基礎臉型和六組外觀交錯分配。
  const index = Math.abs(Math.floor(seed)) % 18;
  const id = (index % 3) * 6 + Math.floor(index / 3);
  const outfit = attire(id, seated, library, makeBody);
  const { style, near, far } = outfit;
  const looks = identity(seed * 71 + 109, style);
  if (seated) {
    looks.shape.x = 0;
    looks.body.x *= .18;
  }
  const actor = {
    seed, looks, seated, outfit: style, speed: 0, scale: 1,
    talk: false, look: false, phase: 1.37 + looks.shape.z * 6.7,
  };
  const high = rig(near, weathered(library.material, looks));
  if (seated) settleHands(high, style.seed);
  const low = new THREE.SkinnedMesh(far, characterMaterial(plain, looks));
  low.bind(high.skeleton, high.bindMatrix);
  high.frustumCulled = true;
  high.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, seated ? .67 : .876, .12), 1.19);
  low.boundingSphere = high.boundingSphere;
  low.receiveShadow = true;
  group.addLevel(high, 0);
  group.addLevel(low, 17.5, .1);
  let previous;
  let clock;
  function board() {
    group.removeEventListener('added', board);
    clock = group.parent.children.find((mesh) => mesh.material?.userData.sailClock)?.material.userData.sailClock;
    const hull = group.parent.children.find((mesh) => mesh.geometry?.attributes.boatFinish)?.geometry;
    if (!hull) return;
    actor.stance = stance(group, hull, seated, high.skeleton.bones, seed);
    high.position.y = actor.stance.height;
    low.position.y = actor.stance.height;
    if (!seated && group.position.z < -4 && group.parent.userData.steering) {
      // 舵手和一般乘員可能同款。另存握索姿勢，避免把空手的水手一起改成握拳。
      outfit.pilot ??= citizenBody({
        ...style, deck: true, grippingArm: library.forms[style.type].arm,
      }, library.forms);
      high.geometry = outfit.pilot;
      actor.steer = takeHelm(group, high);
    }
  }
  if (group.parent) board();
  else group.addEventListener('added', board);
  const update = group.update;
  group.update = (camera) => {
    update.call(group, camera);
    const seconds = clock?.value ?? 0;
    if (seconds === previous) return;
    previous = seconds;
    balance(high, actor, seconds);
    high.updateMatrixWorld(true);
  };
  return group;
}
