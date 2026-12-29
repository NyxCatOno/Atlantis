import * as THREE from 'three';
import { characterMaterial, identity, streetDye } from './identity.js';
import closeFaces from './faceSurface.js';
import eyeFocus from './eyeFocus.js';
import streetView from './streetView.js';
import { costume } from './chiton.js';
import { citizenBody, portraits } from './people.js';
import { distantBody, passenger, passengerPortraits, plainMaterial } from './passenger.js';
import { rig } from './peopleMesh.js';
import gait from './gait.js';
import { fixate } from './eyeMotion.js';
import { expressionAt, facePartner } from './expression.js';
import footfall from './footfall.js';
import { plant } from './footContact.js';
import { activityDensity, dissolve, releasePose } from './activity.js';

const limit = 112;
let wardrobe;

// Three.js 即使在群組隱藏時，仍會遞迴更新每一根骨骼的世界矩陣。
// 無人時讓整組休眠，恢復顯示時由同一幀的投影與繪製更新姿態。
export class CrowdGroup extends THREE.Group {
  updateMatrixWorld(force) {
    if (this.visible) super.updateMatrixWorld(force);
  }
}

function pedestrianMaterial(source, looks, scene) {
  const material = characterMaterial(source, looks);
  const { onBeforeCompile, customProgramCacheKey } = material;
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphatest_fragment>', 'float attendance = opacity;\n' + dissolve,
    );
  };
  material.customProgramCacheKey = () => customProgramCacheKey() + '-street';
  scene.userData.lightPedestrian?.(material);
  return material;
}

export async function citizens(scene, actors, walk) {
  const { forms, material, facialDetail } = await portraits();
  passengerPortraits(forms, material);
  const group = new CrowdGroup();
  group.name = '行人';
  group.userData.dynamic = true;
  scene.add(group);
  const crowd = streetView(actors, limit, walk);
  const catalog = Array.from({ length: 48 }, (_, seed) => ({ outfit: costume(seed) }));
  wardrobe = { scene, material, forms, catalog, audience: new Map() };
  actors.forEach((actor, index) => {
    const variant = Math.imul(index + 113, 0x9e3779b1) >>> 30;
    const model = catalog[actor.seed % 12 + 12 * variant];
    actor.outfit = model.outfit;
    actor.serial = Math.imul(index + 1, 103) + actor.seed;
    actor.tint = streetDye(actor.serial, actor.outfit);
  });
  const shadows = footfall(group, scene, limit);
  const people = [];
  const focalPoint = eyeFocus();
  const closeFace = closeFaces();
  const faceCenter = new THREE.Vector3();
  let suspended = false;
  const advance = (camera, seconds, cycle) => {
    facialDetail.value = !cycle?.performance && camera.userData.quality?.percent >= 50;
    camera.userData.portrait = 0;
    focalPoint.begin(camera);
    crowd.update(camera, seconds, cycle);
    const density = activityDensity('street', cycle) ?? camera.userData.population ?? 1;
    if (density <= 0) {
      if (!suspended) {
        group.visible = false;
        shadows.release();
        for (const person of people) {
          person.visible = false;
          releasePose(person);
        }
        suspended = true;
      }
      return;
    }
    suspended = false;
    if (!crowd.near.length && !group.visible) return;
    const eye = camera.position;
    shadows.begin(camera.userData.quality?.shadow);
    group.visible = crowd.near.length > 0;
    let visible = 0;
    const perspective = THREE.MathUtils.clamp(54 / camera.fov, 0.81, 2.6);
    const near = (11.8 * perspective) ** 2;
    for (const actor of crowd.near) {
      const { x, y, z } = actor.position;
      const d = actor.distance;
      let attention = 0;
      if (d < 7 && eye.y > y + actor.scale * 0.86) {
        faceCenter.set(x, y + 1.57 * actor.scale, z).applyMatrix4(camera.matrixWorldInverse);
        const radius = Math.hypot(faceCenter.x, faceCenter.y);
        const forward = -faceCenter.z;
        if (forward > 0.18 && forward < 2.32) {
          attention = actor.coverage * (1 - THREE.MathUtils.smoothstep(radius, 0.14, 0.37))
            * (1 - THREE.MathUtils.smoothstep(forward, 0.95, 2.32));
          camera.userData.portrait = Math.max(camera.userData.portrait, attention);
        }
      }
      const model = catalog[actor.outfit.seed];
      model.far ??= distantBody(model.outfit);
      if (d < near) model.near ??= citizenBody(model.outfit, forms);
      if (!people[visible]) {
        const mesh = rig(model.far, plainMaterial);
        group.add(mesh);
        people.push(mesh);
      }
      const person = people[visible];
      person.visible = true;
      const close = d < near;
      person.geometry = close ? model.near : model.far;
      if (close && attention > .04 && facialDetail.value) {
        person.geometry = closeFace(model.near, forms[model.outfit.type].face.order.length);
      }
      // 材質與骨架一起重用，走完整座城也只保留畫面上限所需的著色器。
      const slot = person.userData;
      // 近處連同髮絲和五官投影。超過六公尺時，影圖已分不出這些細節。
      slot.silhouette = close && d > 36 ? model.far : null;
      if (!slot.looks) slot.looks = identity(actor.serial, actor.outfit);
      if (slot.serial !== actor.serial) {
        actor.looks ??= identity(actor.serial, actor.outfit);
        for (const key of Object.keys(slot.looks)) slot.looks[key].copy(actor.looks[key]);
        slot.serial = actor.serial;
      }
      if (close) slot.high ??= pedestrianMaterial(material, slot.looks, scene);
      else slot.low ??= pedestrianMaterial(plainMaterial, slot.looks, scene);
      person.material = close ? slot.high : slot.low;
      person.material.opacity = actor.coverage;
      person.position.set(x, y, z);
      person.scale.setScalar(actor.scale);
      person.rotation.y = actor.yaw;
      let partner;
      if (actor.talk) {
        const neighbor = actor.companion ?? actors[actor.arrival + 1];
        partner = actor.journey?.gaze
          ?? (neighbor?.arrival === actor.arrival && neighbor?.talk ? neighbor : null);
      }
      animate(person, actor, seconds, partner);
      if (attention > 0 && close) focalPoint.consider(camera, person, slot.looks, attention);
      slot.looks.gaze.copy(actor.looks.gaze);
      slot.looks.expression.copy(actor.looks.expression);
      slot.looks.articulation.copy(actor.looks.articulation);
      slot.looks.diction.copy(actor.looks.diction);
      slot.looks.fold.copy(actor.looks.fold);
      shadows.stamp(person, d < 42 * 42);
      visible += 1;
    }
    for (let i = visible; i < people.length; i += 1) people[i].visible = false;
    shadows.end();
  };
  advance.crowd = crowd;
  return advance;
}

// 頭部轉動前先短促移動視線，兩眼共用同一注視方向。
function animate(person, actor, seconds, partner) {
  const { looks, phase } = actor;
  const t = (seconds + phase) * (0.62 + looks.shape.z * 0.53);
  const speech = expressionAt(actor, seconds, partner);
  gait(person, actor, seconds, plant, speech);
  fixate(looks.gaze, t, phase, actor.talk ? .14 : .21, person.skeleton.bones[2].rotation.y,
    actor.look ? .12 : 0);
  if (partner) facePartner(person.skeleton.bones, actor, partner, speech);
  else looks.gaze.x += .47 * (actor.journey?.attention ?? 0);
}

// 靠近看台的角色由同一份人物庫製作，腳底為原點，朝 +Z。
export function resident(seed, pose = 'standing') {
  if (!wardrobe) return passenger(seed, pose);
  const id = Math.abs(Math.floor(seed)) % 48;
  const seated = pose === 'seated';
  const key = id + pose;
  const { audience, catalog, forms, material } = wardrobe;
  if (!audience.has(key)) {
    const { outfit } = catalog[id];
    const style = { ...outfit, vase: false, basket: false };
    let detail;
    if (seated) {
      detail = distantBody(style, 'seated', true);
      const points = detail.attributes.position;
      for (let i = detail.userData.fixed; i < points.count; i += 1) {
        points.setY(i, points.getY(i) + 0.4);
      }
    } else if (outfit.vase || outfit.basket) detail = citizenBody(style, forms);
    else {
      catalog[id].near ??= citizenBody(style, forms);
      detail = catalog[id].near;
    }
    audience.set(key, { style, detail });
  }
  const { style, detail } = audience.get(key);
  const looks = identity(seed * 59 + 17, style);
  if (seated) looks.shape.x = 0;
  const person = rig(detail, pedestrianMaterial(material, looks, wardrobe.scene));
  const group = new THREE.LOD();
  group.addLevel(person, 0);
  const actor = {
    seed, phase: 1 + 6.7 * looks.shape.w, speed: 0, scale: 1,
    seated, talk: true, look: false, looks, outfit: style, spectator: true,
  };
  group.userData.assign = (serial) => {
    if (serial === actor.seed) return;
    const next = identity(serial * 59 + 17, style);
    Object.keys(next).forEach((keyName) => looks[keyName].copy(next[keyName]));
    if (seated) looks.shape.x = 0;
    actor.seed = serial;
    actor.phase = 1 + 6.7 * looks.shape.w;
  };
  group.userData.animate = (seconds, coverage = 1) => {
    person.material.opacity = coverage;
    animate(person, actor, seconds);
  };
  group.userData.animate(0);
  return group;
}
