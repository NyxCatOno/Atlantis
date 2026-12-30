import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, MeshBasicMaterial, Vector3 } from 'three';
import { costume } from '../src/chiton.js';
import { expressionAt, facePartner } from '../src/expression.js';
import { fixate } from '../src/eyeMotion.js';
import footpaths from '../src/footpaths.js';
import gait from '../src/gait.js';
import { characterMaterial, identity } from '../src/identity.js';
import movingDepth from '../src/movingDepth.js';
import { rig } from '../src/peopleMesh.js';
import { articulate, syllable } from '../src/visemes.js';

function market(stall) {
  const actors = footpaths();
  return actors.filter((p) => p.stall === stall).map((p) => {
    const index = actors.indexOf(p);
    const variant = Math.imul(index + 113, 0x9e3779b1) >>> 30;
    const outfit = costume(p.seed % 12 + 12 * variant);
    const looks = identity(Math.imul(index + 1, 103) + p.seed, outfit);
    return { ...p, outfit, looks };
  });
}

test('市集可連說兩句、留白與回應，句長和停頓不固定，跳時不受前次快取影響', () => {
  for (const stall of ['textiles', 'baskets']) {
    const pair = market(stall);
    const sample = (t) => pair.map((p, i) => expressionAt(p, t, pair[1 - i]));
    const snapshot = (t) => [
      ...sample(t),
      ...pair.flatMap(({ looks }) => [...looks.articulation, ...looks.expression, ...looks.diction]),
    ];
    const times = [0, 2.05, 4.93, 5.075, 9.383, 27.5, 44.31];
    const saved = times.map(snapshot);
    const gaps = [];
    const lengths = [];
    let speaker = -1;
    let previous = -1;
    let change = 0;
    let continued = 0;
    let response = 0;
    for (let frame = 0; frame < 60 * 120; frame += 1) {
      const t = frame / 120;
      const levels = sample(t);
      assert.ok(!levels[0] || !levels[1]);
      const active = levels.findIndex((value) => value > 0);
      if (active !== speaker) {
        if (active < 0) {
          previous = speaker;
          if (change) lengths.push(t - change);
        } else if (change) {
          gaps.push(t - change);
          if (active === previous) continued += 1;
        }
        change = t;
        speaker = active;
      }
      if (active >= 0 && pair[1 - active].dialogue.smile > .26) response += 1;
    }
    assert.ok(continued >= 2 && response > 120);
    assert.ok(Math.max(...lengths) - Math.min(...lengths) > 1.5);
    assert.ok(Math.min(...gaps) > .1 && Math.max(...gaps) - Math.min(...gaps) > .36);
    assert.deepEqual(times.toReversed().map(snapshot), saved.toReversed());
  }
});

test('發音包含雙唇壓合、下唇靠齒、展唇、圓唇與開口，停下時沒有殘留', () => {
  for (const stall of ['textiles', 'baskets']) {
    const pair = market(stall);
    pair.forEach((speaker, i) => {
      const { looks } = speaker;
      const frames = [0, 0, 0, 0, 0];
      let previous;
      for (let frame = 0; frame < 60 * 120; frame += 1) {
        expressionAt(speaker, frame / 120, pair[1 - i]);
        const { x: press, y: bite, z: raise } = looks.diction;
        const { w: open } = looks.articulation;
        const round = looks.expression.z;
        const next = [...looks.diction, open];
        assert.ok(next.every((v) => v >= 0 && v <= 1));
        next.push(round);
        if (previous) assert.ok(next.every((v, k) => Math.abs(v - previous[k]) < .19));
        previous = next;
        if (press === 1) assert.equal(open, 0);
        if (press > .95 && open < .05) frames[0] += 1;
        if (bite > .9 && raise > .44) frames[1] += 1;
        if (raise > .69 && round < -.44) frames[2] += 1;
        if (round > .59 && open > .28) frames[3] += 1;
        if (open > .52 && raise < .26 && Math.abs(round) < .28) frames[4] += 1;
      }
      assert.ok(frames.every((count) => count > 10));
      speaker.talk = false;
      expressionAt(speaker, 60);
      assert.deepEqual(looks.diction.toArray().slice(0, 3), [0, 0, 0]);
      assert.equal(looks.articulation.w, 0);
    });
  }
});

test('相連母音之間保留下顎高度，遇壓唇、咬唇及停頓時讓位給各自的口形', () => {
  function transition(onset, gap) {
    const first = { time: 0, rise: .11, fall: .096 };
    const second = { time: gap, rise: .106, fall: .14 };
    syllable(first, .56, .9, .72, .2);
    syllable(second, .63, onset, .71, gap);
    const cue = { beats: [first, second], count: 2, accent: 0 };
    articulate(cue, gap / 2, 1);
    return cue;
  }
  const vowels = transition(.9, .252);
  const sealed = transition(.1, .252);
  const contact = transition(.24, .252);
  assert.ok(vowels.jaw > .2 && !vowels.press && !vowels.bite);
  assert.ok(sealed.press > .99 && sealed.jaw < .01);
  assert.ok(contact.bite > .99 && contact.jaw > .1 && contact.jaw < .15);
  assert.equal(transition(.9, .5).jaw, 0);
});

test('展唇時顴部稍後跟上、稍後放鬆，靜默時清除殘留', () => {
  const beat = { time: 0, rise: .11, fall: .096 };
  syllable(beat, .95, .9, 1, .2);
  const cue = { beats: [beat], count: 1, accent: 0 };
  articulate(cue, -.041, 1);
  assert.ok(cue.raise > cue.release);
  articulate(cue, .116, 1);
  assert.ok(cue.release > .3 && cue.raise === 0);
  articulate(cue, .116, 0);
  assert.equal(cue.release, 0);
});

test('行人側目時眉梢依視線方向左右變化，保持閉口', () => {
  const [walker] = market('textiles');
  walker.talk = false;
  const glance = (attention) => {
    walker.journey = { attention };
    expressionAt(walker, 2.4);
    const { articulation, expression } = walker.looks;
    assert.equal(articulation.w, 0);
    return [expression.y, articulation.y];
  };
  const front = glance(0);
  const left = glance(-.4);
  const right = glance(.4);
  assert.ok(left[0] > front[0] && right[0] > front[0]);
  assert.ok(left[1] < front[1] && front[1] < right[1]);
  assert.deepEqual(glance(0), front);
});

test('角色與影圖共用當幀口形，換人時更新材質綁定', () => {
  const source = new MeshBasicMaterial();
  const depth = movingDepth();
  for (const person of market('textiles')) {
    const material = characterMaterial(source, person.looks);
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>' };
    material.onBeforeCompile(shader);
    depth.onBeforeRender(null, null, null, null, { material });
    assert.equal(shader.uniforms.diction.value, person.looks.diction);
    assert.equal(depth.uniforms.diction.value, person.looks.diction);
    material.dispose();
  }
  depth.dispose();
  source.dispose();
});

test('頷首時的眼球方向經骨架轉回世界座標後仍對準對話者，換句時姿勢不跳動', () => {
  const person = rig(new BufferGeometry(), new MeshBasicMaterial());
  const { bones } = person.skeleton;
  const ray = new Vector3();
  for (const stall of ['textiles', 'baskets']) {
    const pair = market(stall);
    pair.forEach((p, i) => {
      const other = pair[1 - i];
      const { phase, looks, yaw } = p;
      const { gaze } = looks;
      const dx = other.position.x - p.position.x;
      const dz = other.position.z - p.position.z;
      const azimuth = Math.atan2(dx, dz) - yaw;
      const elevation = Math.atan2(1.61 * (other.scale - p.scale), Math.hypot(dx, dz));
      let last;
      let steady = 0;
      let left = 0;
      let right = 0;
      let atMouth = 0;
      let halfBlink = 0;
      const priorGaze = gaze.clone();
      for (let frame = 0; frame < 120 * 60; frame += 1) {
        const t = frame / 120;
        const speech = expressionAt(p, t, other);
        gait(person, p, t, null, speech);
        const head = bones[2].rotation;
        fixate(gaze, (t + phase) * (.62 + .53 * looks.shape.z), phase, .14, head.y, 0);
        facePartner(bones, p, other, speech);
        const cue = p.dialogue;
        if (cue.eye === -1) left += 1;
        if (cue.eye === 1) right += 1;
        if (cue.observe > .6) {
          assert.equal(cue.speaking, false);
          atMouth += 1;
        }
        if (cue.flutter > .2) {
          assert.ok(cue.speaking && Math.abs(cue.away) > 0);
          halfBlink += 1;
        }
        const pose = [head.x, head.y, head.z, bones[14].rotation.x];
        if (last) {
          assert.ok(pose.every((v, j) => Math.abs(v - last[j]) < .014));
          assert.ok(Math.abs(looks.expression.x - last[4]) < .05);
          assert.ok(priorGaze.distanceTo(gaze) < .04);
        }
        priorGaze.copy(gaze);
        last = [...pose, looks.expression.x];
        // 將瞳孔位移還原為視線，計入頭、胸、骨盆轉動。短暫轉移注意力時可以望開。
        const x = gaze.x / 2.06;
        const y = (gaze.y + (p.outfit.female ? .042 : .093)) / 1.53;
        ray.set(Math.sin(x) * Math.cos(y), Math.sin(y), Math.cos(x) * Math.cos(y));
        for (let k = 2; k >= 0; k -= 1) ray.applyQuaternion(bones[k].quaternion);
        const delta = Math.atan2(ray.x, ray.z) - azimuth;
        if (Math.cos(delta) > Math.cos(.06) && Math.abs(Math.asin(ray.y) - elevation) < .09) {
          steady += 1;
        }
      }
      assert.ok(steady / (120 * 60) > .94);
      assert.ok(Math.min(left, right) > 1200);
      assert.ok(atMouth > 120 && halfBlink > 12);
    });
  }
  person.geometry.dispose();
  person.material.dispose();
});
