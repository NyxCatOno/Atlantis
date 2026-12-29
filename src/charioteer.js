import * as THREE from 'three';
import { characterMaterial, identity } from './identity.js';
import { costume, garment } from './chiton.js';
import { Figure, rig, sides } from './peopleMesh.js';
import { portrait, skin } from './people.js';
import { gripOrigin, reins } from './reinHands.js';
import streetSandals from './streetSandals.js';
import { eyelidAngle } from './eyeMotion.js';

const { cos, sin, acos, atan2, hypot, PI } = Math;
const wardrobe = new WeakMap();
const soles = [.09, .0915];
const bodyHeight = [.5855, .912];

// 駕者使用居民的臉、手與腿。坐姿大腿由膝上的衣料包覆，腳趾與鞋面貼合。
function build(style, forms, lap) {
  const g = new Figure(true);
  portrait(g, style, forms);
  const shape = forms[style.type];
  sides.forEach((s, i) => {
    const wrist = g.positions.length;
    skin(g, style, shape.arm, s);
    reins(g, wrist, s, 7 + i * 5, style.seed);
    const leg = g.positions.length;
    const start = g.indices.length;
    skin(g, style, shape.leg, s);
    if (style.seated) {
      let end = start;
      for (let j = start; j < g.indices.length; j += 3) {
        const a = g.indices[j];
        const b = g.indices[j + 1];
        const c = g.indices[j + 2];
        if (Math.min(g.positions[a * 3 + 1], g.positions[b * 3 + 1], g.positions[c * 3 + 1]) > .57) continue;
        g.indices[end] = a;
        g.indices[end + 1] = b;
        g.indices[end + 2] = c;
        end += 3;
      }
      g.indices.length = end;
    }
    streetSandals(g, style, s, 5 + i * 5, leg, start);
  });
  garment(g, style, style.seated);
  if (style.seated) {
    const first = lap(g, style);
    for (let j = first * 3; j < g.positions.length; j += 3) {
      const y = g.positions[j + 1];
      const z = g.positions[j + 2];
      // 膝上褶邊在腰帶下收口，避免抬高坐姿時頂穿扣環。
      const tuck = THREE.MathUtils.smoothstep(y, .544, .644)
        * (1 - THREE.MathUtils.smoothstep(z, .178, .407));
      g.positions[j + 1] = .4 + (z < .238 ? Math.max(.414, y) : y) - .041 * tuck;
      for (let k = 0; k < 3; k += 1) g.colors[j + k] *= 1 - .32 * tuck;
    }
  }
  return g.finish();
}

// 以車底板為原點。坐墊上表面離踏板 464.5 毫米，競車另鋪 1.5 毫米皮面。
function brace(bones, trot) {
  const hip = bodyHeight[Number(trot)];
  bones[0].position.y = hip;
  sides.forEach((s, i) => {
    const leg = 3 + i * 5;
    const a = -bones[leg + 1].position.y;
    const b = -bones[leg + 2].position.y;
    const y = hip - soles[Number(trot)];
    const z = trot ? .118 * s : .416 + .014 * s;
    const dx = trot ? .049 * s : .022 * s;
    const d = hypot(dx, y, z);
    const bend = acos((d * d + a * a - b * b) / (2 * d * a));
    bones[leg].rotation.set(-atan2(z, hypot(dx, y)) - bend, 0, atan2(dx, y), 'ZXY');
    bones[leg + 1].rotation.x = PI - acos((a * a + b * b - d * d) / (2 * a * b));
    const level = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, .112 * s, 0));
    bones[leg + 2].quaternion.copy(bones[leg].quaternion)
      .multiply(bones[leg + 1].quaternion).invert().multiply(level);
  });
}

// 鼻梁與手背日曬較深，掌側、護腕與指節保留不同的粗糙度和細紋。
function exposed(source, looks) {
  const material = characterMaterial(source, looks);
  const key = material.customProgramCacheKey();
  const prepare = material.onBeforeCompile;
  material.customProgramCacheKey = () => key + '/rein';
  material.onBeforeCompile = (shader, renderer) => {
    prepare(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      if (skinArea > .5) {
        float sun = max((1.-smoothstep(1.02,1.34,p.y)), smoothstep(1.47,1.56,p.y));
        float hand = smoothstep(.106,.122,p.x)*(1.-smoothstep(.82,.88,p.y));
        float knuckle = hand*(1.-smoothstep(.012,.061,abs(p.y-.777)));
        float seed = grain(st*166.)-.5;
        float salt = grain(st*48.)-.5;
        float wrinkle = sin(276.*vCloth.z-97.*p.y+seed*.75);
        diffuseColor.rgb *= mix(vec3(1.),vec3(.882,.756,.696),sun*(.67+.42*blush));
        diffuseColor.rgb *= 1.+.105*seed + .141*salt - knuckle*(.111-.084*wrinkle);
        diffuseColor.rgb *= 1.-.23*(1.-smoothstep(.012,.034,abs(.866-p.y)))*hand;
        roughnessFactor = clamp(roughnessFactor+.076*hand+.081*seed, .293, .89);
      } else if (fibre>.5) {
        diffuseColor.rgb *= 1.07 + .28*(grain(st*311.)-.5);
        roughnessFactor -= .033;
      }
      #include <lights_physical_fragment>
    `);
  };
  return material;
}

export default function charioteer(seed, trot, library, lap, group, far) {
  if (!wardrobe.has(library)) wardrobe.set(library, new Map());
  const cache = wardrobe.get(library);
  const key = seed % 18 + (trot ? 18 : 0);
  const style = { ...costume(seed % 18, true), seated: !trot, driver: true, race: trot };
  if (!cache.has(key)) cache.set(key, build(style, library.forms, lap));
  const looks = identity(seed * 71 + 109, style);
  if (!trot) looks.shape.x = 0;
  looks.body.x *= .39;
  const high = rig(cache.get(key), exposed(library.material, looks));
  high.frustumCulled = true;
  high.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, trot ? .89 : .69, .106), 1.1);
  group.addLevel(high, 0);
  group.addLevel(far, 17.5, .1);
  const { bones } = high.skeleton;
  brace(bones, trot);
  const hands = sides.map(() => new THREE.Vector3());
  const rest = sides.map((s, i) => gripOrigin(s).applyMatrix4(high.skeleton.boneInverses[7 + i * 5]));
  function drive(distance, range, team, detail = 0, steer = 0) {
    const sway = sin(distance * 4.4 + seed);
    const shock = sin(distance * 8.39 - .6);
    far.rotation.set(.021 * shock, .13 * steer, .018 * sway - .06 * steer);
    if (range > 25) return;
    const t = distance * (trot ? .37 : .77) + seed;
    const tilt = .016 * sway - .062 * steer;
    const glance = sin(t * .84);
    bones[1].rotation.set((trot ? .137 : .073) + .018 * shock, .021 * glance + .146 * steer, tilt);
    bones[2].rotation.set((trot ? -.093 : -.047) - .021 * shock,
      .12 * glance + .33 * steer, -.58 * tilt);
    bones[13].rotation.x = eyelidAngle(t, seed, style.type);
    looks.fold.set(t, .16);
    looks.gaze.set(.088 * cos(t * .67), -.057 + .047 * sin(t));
    looks.expression.set(-.21, -.34, .005 * glance);
    sides.forEach((s, i) => {
      const id = 6 + 5 * i;
      // 雙馬競車分手控馬，貨車的雙手各跟隨同一匹馬的一側銜鐵。
      const ring = team?.[trot ? i : 0].rings[i];
      const give = ring ? detail * ((ring.z - 1.225) * .67 - (ring.y - 1.615) * .35) : 0;
      const pull = .039 * sin(t * 1.8 + i * 3.14) - give + s * .112 * steer;
      bones[id].rotation.set(-.168 + pull, -.039 * s, .143 * s);
      bones[id + 1].rotation.set(-1.916 - pull - .034 * shock, .026 * s, -.101 * s, 'YXZ');
      const hand = hands[i].copy(rest[i]);
      for (let joint = bones[id + 1]; joint.isBone; joint = joint.parent) {
        hand.applyQuaternion(joint.quaternion).add(joint.position);
      }
      hand.add(group.position);
    });
  }
  return { group, drive, hands };
}
