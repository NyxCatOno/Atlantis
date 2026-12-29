import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector2 } from 'three';
import { blinkAngle, eyelidAngle, fixate, followGaze } from '../src/eyeMotion.js';

test('眨眼時距因人而異，閉合幅度有界，倒帶後不依賴前一幀', () => {
  const events = (phase) => {
    const starts = [];
    let previous = blinkAngle(-1 / 120, phase);
    for (let frame = 0; frame < 120 * 60; frame += 1) {
      const angle = blinkAngle(frame / 120, phase);
      assert.ok(angle >= 0 && angle <= .355);
      assert.ok(Math.abs(angle - previous) < .09);
      if (angle >= .32 && previous < .32) starts.push(frame);
      previous = angle;
    }
    assert.ok(starts.length >= 14 && starts.length <= 23);
    const gaps = starts.slice(1).map((frame, i) => frame - starts[i]);
    assert.ok(Math.max(...gaps) - Math.min(...gaps) > 120);
    for (const frame of starts.toReversed()) assert.ok(blinkAngle(frame / 120, phase) >= .32);
    return starts;
  };
  assert.notDeepEqual(events(.91), events(1.7));
});

test('視線短暫移動後停留，轉頭時反向補償，重播不累積偏移', () => {
  const gaze = new Vector2();
  const sample = (t, turn = 0) => {
    fixate(gaze, t, .76, .21, turn, .1);
    return gaze.clone();
  };
  const initial = sample(0);
  let previous = initial;
  let resting = 0;
  let moving = 0;
  for (let frame = 1; frame <= 1200; frame += 1) {
    const next = sample(frame / 120);
    const step = previous.distanceTo(next);
    assert.ok(step < .08);
    if (step < .002) resting += 1;
    if (step > .015) moving += 1;
    previous = next;
  }
  assert.ok(resting > 1000 && moving > 20);
  assert.ok(sample(0, .4).x < initial.x);
  assert.deepEqual(sample(0), initial);
});

test('俯視時上瞼跟隨視線，半眨與眨眼相遇時不超過六種頭型各自的閉合角', () => {
  const phase = .91;
  const times = Array.from({ length: 720 }, (_, i) => i / 120);
  const open = times.find((t) => blinkAngle(t, phase) === 0);
  const closed = times.find((t) => blinkAngle(t, phase) === .355);
  for (let type = 0; type < 6; type += 1) {
    const limit = eyelidAngle(closed, phase, type);
    for (const tension of [0, .23, .79]) {
      const rest = eyelidAngle(open, phase, type, tension);
      assert.ok(followGaze(rest, type, tension, -.08, 0, 0) > rest);
      assert.ok(followGaze(rest, type, tension, .08, 0, 0) < rest);
      for (const t of times) {
        const angle = eyelidAngle(t, phase, type, tension);
        const down = followGaze(angle, type, tension, -.14, -.28, .63);
        const up = followGaze(angle, type, tension, .14, .5, 0);
        assert.ok(0 <= up && up <= down && down <= limit);
        if (angle === limit) assert.equal(up, limit);
      }
    }
  }
});
