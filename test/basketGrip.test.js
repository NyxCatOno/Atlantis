import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { handleAt } from '../src/basketGrip.js';
import { costume } from '../src/chiton.js';
import gait from '../src/gait.js';
import { citizenBody, outlines, skin } from '../src/people.js';
import { Figure, rig } from '../src/peopleMesh.js';

const data = readFileSync(new URL('../src/people.bin', import.meta.url));
const forms = outlines(Uint8Array.from(data).buffer);

test('走動時五指握在提把兩側，指腹不穿過把手中心', () => {
  const outfit = costume(7);
  const { arm } = forms[outfit.type];
  const hand = new Figure(true);
  skin(hand, { ...outfit, grippingArm: arm }, arm, 1);
  const geometry = hand.finish();
  const person = rig(geometry, new THREE.MeshStandardMaterial());
  const { bones, boneInverses } = person.skeleton;
  const actor = { seed: 7, outfit, scale: .94, phase: 0, speed: 1.2 };
  const fingers = [[], [], [], [], []];
  // 在原始張手掃描上區分各指，再用實際動畫後的位置量距。
  for (let i = 0; i < arm.points.length; i += 10) {
    const y = arm.points[i + 1] / 25000 - .5;
    const z = arm.points[i + 2] / 25000 - .5;
    if (y < .723) {
      const finger = [-.027, 0, .025].filter((cut) => z >= cut).length;
      fingers[finger].push(i / 10);
    } else if (z > .055 && y < .777) fingers[4].push(i / 10);
  }
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (let frame = 0; frame < 12; frame += 1) {
    gait(person, actor, frame / 12);
    person.updateMatrixWorld(true);
    const transform = bones[15].matrixWorld.clone().multiply(boneInverses[15]);
    const path = Array.from({ length: 21 }, (_, j) => (
      new THREE.Vector3(...handleAt(Math.PI * (j + 9) / 38)).applyMatrix4(transform)
    ));
    const arc = path.slice(1).map((end, j) => new THREE.Line3(path[j], end));
    fingers.forEach((indices) => {
      let closest = Infinity;
      for (const i of indices) {
        p.fromBufferAttribute(geometry.attributes.position, i);
        person.applyBoneTransform(i, p);
        for (const edge of arc) {
          edge.closestPointToPoint(p, true, q);
          closest = Math.min(closest, p.distanceTo(q));
        }
      }
      // 握把半徑約 10 mm，擺到極端時允許幾毫米壓入或離開。
      assert.ok(closest > .006 && closest < .015, String(closest));
    });
  }
});

test('所有持籃造型與果實共用原網格、腕下骨架和 16 位元索引', () => {
  for (const seed of [1, 7, 13, 19, 25, 31, 37, 43]) {
    const body = citizenBody(costume(seed), forms);
    const { position, surface, skinIndex, skinWeight } = body.attributes;
    assert.ok(body.index.array instanceof Uint16Array);
    assert.ok(position.count < 65535);
    let rind = 0;
    for (let i = 0; i < position.count; i += 1) {
      const id = surface.getX(i);
      if (id !== 12 && id !== 13) continue;
      assert.equal(skinIndex.getX(i), 15);
      assert.equal(skinWeight.getX(i), 1);
      if (id === 13) rind += 1;
    }
    assert.ok(rind > 0);
    body.dispose();
  }
});
