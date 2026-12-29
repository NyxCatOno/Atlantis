import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { citizenBody, outlines } from '../src/people.js';
import { rig } from '../src/peopleMesh.js';
import { identity } from '../src/identity.js';
import { costume } from '../src/chiton.js';
import { plant, tread } from '../src/footContact.js';
import gait from '../src/gait.js';
import footfall from '../src/footfall.js';

const data = readFileSync(new URL('../src/people.bin', import.meta.url));
const forms = outlines(Uint8Array.from(data).buffer);
const material = new THREE.MeshStandardMaterial();

function citizen(seed) {
  const outfit = costume(seed);
  const body = citizenBody(outfit, forms);
  const person = rig(body, material);
  const scale = seed % 2 ? .914 : 1.054;
  const actor = {
    seed, outfit, scale, phase: 3.511, speed: 0, looks: identity(seed * 11 + 12, outfit),
  };
  person.scale.setScalar(scale);
  person.position.set(83.68, 12.004, 436.43);
  person.rotation.y = -1.402;
  return { actor, person };
}

test('六種腳型的鞋帶只包覆到踝部，前掌及腳跟貼合鞋墊，船員保留原有鞋型', () => {
  const lengths = new Set();
  for (let seed = 0; seed < 6; seed += 1) {
    const { geometry } = citizen(seed).person;
    const { position, surface, skinIndex } = geometry.attributes;
    const { toe, heel } = geometry.userData.sole;
    assert.ok(toe - heel > .21 && toe - heel < .282);
    lengths.add(Math.round(1000 * (toe - heel)));
    for (const joint of [5, 10]) {
      let rear = Infinity;
      let front = Infinity;
      let pins = 0;
      for (let i = 0; i < position.count; i += 1) {
        if (![joint - 1, joint].includes(skinIndex.getX(i))) continue;
        const y = position.getY(i);
        const z = position.getZ(i);
        const tag = surface.getX(i);
        if (tag === 3 || tag === 4) {
          if (z < .013) rear = Math.min(rear, y);
          if (z > .067) front = Math.min(front, y);
        } else if (tag === 14 || tag === 9) {
          assert.ok(y >= 0 && y < .13);
          if (tag === 9) pins += 1;
        }
      }
      assert.ok(pins > 80);
      assert.ok(front >= .016 && front < .019 && rear >= .016 && rear < .019);
    }
  }
  assert.ok(lengths.size >= 4);
  assert.equal(citizenBody(costume(2, true), forms).userData.sole, undefined);
});

test('支撐相離地不超過一毫米，擺動相腳跟抬起，兩節腿等長而不伸縮', () => {
  const point = new THREE.Vector3();
  for (let seed = 0; seed < 6; seed += 1) {
    const { person, actor } = citizen(seed);
    const { position, skinIndex } = person.geometry.attributes;
    const samples = [5, 10].map((joint) => {
      const sole = [];
      for (let i = 0; i < position.count; i += 1) {
        if (position.getY(i) < .01 && skinIndex.getX(i) === joint) sole.push(i);
      }
      return sole;
    });
    let peak = 0;
    for (let frame = 0; frame < 150; frame += 1) {
      actor.speed = frame < 24 ? 0 : 1.4;
      gait(person, actor, frame / 73, plant);
      person.updateMatrixWorld(true);
      const clearances = samples.map((indices) => indices.reduce((h, i) => {
        point.fromBufferAttribute(position, i);
        person.applyBoneTransform(i, point);
        person.localToWorld(point);
        return Math.min(h, point.y - 12);
      }, Infinity));
      const lowest = Math.min(...clearances);
      assert.ok(lowest > -.0001 && lowest < .001);
      if (!actor.speed) assert.ok(Math.max(...clearances) < .0001);
      peak = Math.max(peak, ...clearances);
      for (const id of [5, 10]) {
        assert.equal(person.skeleton.bones[id].position.length(), .42);
        assert.equal(person.skeleton.bones[id - 1].position.length(), .425);
      }
    }
    assert.ok(peak > .058 && peak < .125);
  }
});

test('足跟與前掌貼影在地面上方兩毫米內，非整層保留原踏面', () => {
  const scene = new THREE.Scene();
  const shadow = footfall(scene, scene, 1);
  const { actor, person } = citizen(0);
  gait(person, actor, 0, plant);
  shadow.begin();
  shadow.stamp(person, true);
  shadow.end();
  const { attributes, drawRange } = scene.children[0].geometry;
  assert.equal(drawRange.count, 13 * 6);
  for (let i = 4; i < 20; i += 1) {
    assert.ok(attributes.strength.getX(i) < -.7);
    const y = attributes.position.getY(i);
    assert.ok(y > 12 && y < 12.002);
  }
  assert.equal(tread(12.106), 12.106);
  assert.equal(tread(1.799), 1.799);
});
