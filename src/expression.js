import { MathUtils, Quaternion, Vector3 } from 'three';
import dialogue from './dialogue.js';
import { blinkAngle, followGaze, gazeCounterturn } from './eyeMotion.js';

const { atan2, cos, hypot, max, sin } = Math;
const { clamp, smoothstep } = MathUtils;

// 表情三軸控制嘴角、眉與圓唇。另四軸控制左右嘴角差、眉差、眼輪匝肌與下顎。
export function expressionAt(actor, now, other) {
  const { phase, talk, looks } = actor;
  const { expression, articulation, profile, shape, diction } = looks;
  const t = phase * 1.7 + now * (.85 + .3 * shape.z);
  const breathClock = phase + now * (.923 + .164 * shape.z);
  const inhale = .5 + .5 * sin(breathClock * (1.79 + .52 * shape.z) + .22);
  const bias = sin(phase * 4.1);
  const rest = .13 * profile.x + .064 * sin(t * .64 + cos(t * .82));
  const focus = .063 * cos(t * .92) - .064 * profile.y;
  if (!talk || actor.spectator) {
    // 街上短促的側目有時伴隨眉梢抬起，隨後才牽動一側嘴角。
    const turn = actor.journey?.attention ?? 0;
    const glance = sin(t * .73 + phase) + .78 * cos(t * 1.24);
    const notice = smoothstep(glance, 1.08, 1.76);
    const reaction = smoothstep(sin(t * .73 + phase - .27) + .78 * cos(t * 1.24 - .46), 1.08, 1.76);
    diction.set(0, 0, 0, .24 * inhale);
    const brow = focus + .15 * notice + .09 * smoothstep(Math.abs(turn), .04, .38);
    expression.set(rest + reaction * (.08 + .14 * shape.z), brow, 0);
    articulation.set(
      (.046 + reaction * .092) * bias, .063 * cos(t) + .1 * bias * notice + .12 * turn,
      .09 + .088 * sin(t * 1.31) + .11 * reaction, 0,
    );
    return undefined;
  }
  const cue = dialogue(actor, other, now);
  const { speech, jaw, round, smile, brow, asymmetry, breath } = cue;
  // 兩套基礎唇形的嘴角起始高度不同，讓各自保留細小的左右差。
  const lift = rest + (actor.outfit?.female ? 1.29 : .96) * smile
    + .159 * cue.interest - .119 * round - .037 * breath + .059 * cue.release;
  // 雙唇壓合、下唇靠齒、上唇提拉、鼻翼換氣。鼻翼保留安靜呼吸，
  // 發聲前隨胸腔吸氣擴張，說話收尾時再放鬆。
  const flare = .17 * inhale + .59 * breath + .12 * cue.cheek + .11 * jaw;
  diction.set(cue.press, cue.bite, cue.raise, flare);
  const cheek = (actor.outfit?.female ? .32 : .145) * cue.cheek + .093 * cue.release;
  // 上眼皮合上時下瞼也略微上抬。眼下肌肉稍後才放鬆，眉頭和顴部
  // 只帶動少量行程，避免把每次眨眼變成微笑。
  const blink = blinkAngle(now - .024, phase) / .355;
  const gather = blink + (1 - blink) * cue.flutter;
  expression.set(lift, focus + brow + .089 * cue.interest - .15 * cheek - .052 * gather, round);
  articulation.set(
    .05 * bias + asymmetry * (.165 * smile + .084 * jaw) + cue.corner,
    .054 * cos(t) + asymmetry * (.42 * brow + .17 * smile) + .022 * bias * gather,
    .078 + cheek + .17 * max(0, lift) + .091 * max(0, -brow) + .117 * gather,
    jaw,
  );
  return speech;
}

const target = new Vector3();
const inverse = new Quaternion();

// 交談時視線停在對方一側眼睛或說話的嘴。頭轉動和軀幹起伏時，將目標
// 逐節反算回頭骨座標，避免眼神跟著點頭往地面掃過。
export function facePartner(bones, actor, other, speech) {
  const { position, yaw, scale, looks, dialogue: cue } = actor;
  const { gaze, profile, articulation } = looks;
  const dx = other.position.x - position.x + .1 * sin(other.yaw) * other.scale;
  const dz = other.position.z - position.z + .1 * cos(other.yaw) * other.scale;
  const distance = hypot(dx, dz);
  const dy = other.position.y - position.y + 1.61 * (other.scale - scale);
  const angle = atan2(dx, dz) - yaw;
  const azimuth = atan2(sin(angle), cos(angle));
  // 行人剛停下、尚未面向對方或即將離開時，平滑交還給移動姿勢。
  const engaged = (1 - smoothstep(Math.abs(azimuth), .56, 1.38)) * cue.engaged;
  if (!engaged) return;
  const elevation = clamp(atan2(dy, distance), -.24, .24);
  const head = bones[2].rotation;
  const sweep = gaze.x + gazeCounterturn * head.y;
  const turn = clamp(azimuth, -.52, .52) - bones[0].rotation.y - bones[1].rotation.y;
  const attention = .806 + .108 * cue.settle - .071 * speech;
  head.y += engaged * ((turn - head.y) * attention + cue.yaw);
  head.x += engaged * ((-elevation - head.x - bones[1].rotation.x) * attention + cue.pitch);
  head.z += engaged * cue.roll;
  const x = sin(azimuth) * distance;
  const z = cos(azimuth) * distance;
  // 目標放在對方臉上，朝下看嘴時收回中線。避免讀到對方上一幀的
  // 姿勢，讓兩人更新順序倒轉、重新進入近景時的視線也一致。
  const mouth = cue.observe * (1 - cue.attend);
  const ratio = other.scale / scale;
  const half = other.outfit?.female ? .02914 : .02961;
  const eye = half * cue.eye * (1 - mouth) + .042 * sweep;
  const height = .005 * gaze.y / .04 - .064 * mouth + .004 * cue.attend;
  target.set(x / scale + ratio * eye * cos(azimuth),
    dy / scale + 1.61 + height * ratio, z / scale - ratio * eye * sin(azimuth));
  for (let i = 0; i <= 2; i += 1) {
    target.sub(bones[i].position).applyQuaternion(inverse.copy(bones[i].quaternion).invert());
  }
  target.y -= .1085 + .0058 * profile.w + .0015 * profile.z;
  target.z -= .0897 - .002 * profile.w;
  const socket = actor.outfit?.female ? .042 : .093;
  const horizontal = atan2(target.x, target.z);
  const vertical = atan2(target.y, hypot(target.x, target.z));
  const u = clamp(2.06 * horizontal + .113 * cue.away, -.263, .263);
  const v = clamp(1.53 * vertical - socket - .051 * Math.abs(cue.away), -.237, .135);
  // 眼瞼跟隨的是相對頭骨的視線，即使注視目標未動，點頭時也有補償。
  const lid = bones[13].rotation;
  const follow = followGaze(lid.x, actor.outfit?.type, articulation.z,
    (v + socket) / 1.53, cue.brow, cue.flutter);
  lid.x += engaged * (follow - lid.x);
  gaze.x += engaged * (u - gaze.x);
  gaze.y += engaged * (v - gaze.y);
}
