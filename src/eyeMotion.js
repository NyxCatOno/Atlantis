import { MathUtils } from 'three';

const { cos, floor, sin } = Math;
const { smoothstep } = MathUtils;

// 每個時間窗放一個閉眼事件。以絕對時間決定偏移，倒帶或切回近景時
// 不必重播先前的眨眼。快速闔眼、短暫閉合，再慢慢張眼。
export function blinkAngle(seconds, phase) {
  const interval = 3.43 + .63 * cos(phase * 2.53);
  const clock = seconds + phase;
  const index = floor(clock / interval);
  const start = interval * (.41 + .31 * sin(phase * 6.37 + index * 2.41));
  const elapsed = clock - index * interval - start;
  if (elapsed < 0 || elapsed > .65) return 0;
  const duration = 1 + .16 * cos(index * 1.58 + phase);
  const t = elapsed / duration;
  if (t > .23) {
    if (sin(index * 5.39 + phase) < .87) return 0;
    return .285 * smoothstep(t, .281, .34) * (1 - smoothstep(t, .355, .49));
  }
  return .355 * smoothstep(t, 0, .061) * (1 - smoothstep(t, .086, .218));
}

// 同一個眼瞼骨節在六種眼窩上的覆蓋範圍不同。用各自覆蓋最後一點角膜的
// 角度作為閉合位置，平常保留少許上瞼覆蓋，微笑時隨下瞼一起收緊。
const closed = [.498, .482, .544, .485, .523, .474];
const resting = [.027, .052, .009, .044, .025, .034];

const restAngle = (type, tension) => (resting[type] ?? .025) + .052 * tension;

export function eyelidAngle(seconds, phase, type, tension = 0) {
  return MathUtils.lerp(restAngle(type, tension), closed[type] ?? .52, blinkAngle(seconds, phase) / .355);
}

// 上瞼隨瞳孔向下、抬眉時略為張開。句首的短暫半眨只利用剩餘的
// 開口量，若恰好與完整眨眼相遇，仍沿用各頭型原有的閉合角。
export function followGaze(angle, type, tension, vertical, brow, flutter) {
  const limit = closed[type] ?? .52;
  const available = (limit - angle) / (limit - restAngle(type, tension));
  const lower = MathUtils.clamp(-.45 * vertical - .033 * brow, -.038, .074);
  const tracked = Math.max(0, angle + available * lower);
  return MathUtils.lerp(tracked, limit, flutter);
}

// 每段固定一個注視點，眼跳開始時間和長度各自變動。上一拍的終點
// 就是下一拍的起點，跳幀與時間倒轉都不需要平滑器的歷史狀態。
export const gazeCounterturn = .31;
export function fixate(target, clock, phase, extent, yaw, down) {
  const index = floor(clock);
  const x = phase + index * 2.48;
  const y = phase + index * 1.93;
  const begin = .453 + .31 * sin(x * .731) + .095 * cos(y * 1.93);
  const sweep = smoothstep(clock - index, begin, begin + .083 + .017 * cos(x - y));
  const nextX = sin(x + .59 * cos(y)) * (1 - sweep) + sin(x + 2.48 + .59 * cos(y + 1.93)) * sweep;
  const nextY = cos(y + .53 * sin(x)) * (1 - sweep) + cos(y + 1.93 + .53 * sin(x + 2.48)) * sweep;
  target.set(extent * nextX + .003 * sin(12.8 * clock + phase) - gazeCounterturn * yaw,
    .28 * extent * nextY + .002 * cos(17.3 * clock) - down);
}
