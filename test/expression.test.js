import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { costume } from '../src/chiton.js';
import { expressionAt, facePartner } from '../src/expression.js';
import { blinkAngle, eyelidAngle, fixate } from '../src/eyeMotion.js';
import footpaths from '../src/footpaths.js';
import gait from '../src/gait.js';
import { identity } from '../src/identity.js';
import { outlines, portrait } from '../src/people.js';
import { Figure, rig } from '../src/peopleMesh.js';

const bytes = (name) => Uint8Array.from(readFileSync(new URL('../src/' + name, import.meta.url))).buffer;
const forms = outlines(bytes('people.bin'), bytes('visages.bin'));

test('市集的兩人交替說話、停頓、聆聽與微笑，轉向及倒帶不累積偏差', () => {
  const actors = footpaths();
  const body = rig(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  const { bones } = body.skeleton;
  for (const stall of ['textiles', 'baskets']) {
    const pair = actors.filter((actor) => actor.stall === stall);
    assert.equal(pair.length, 2);
    const frames = pair.map((actor, i) => {
      const outfit = costume(actor.seed);
      const looks = identity(actor.seed, outfit);
      const person = { ...actor, looks, outfit };
      const peer = pair[1 - i];
      let last = 0;
      let speaking = 0;
      let smiling = 0;
      let rest = 0;
      const pose = (now) => {
        const speech = expressionAt(person, now, peer);
        gait(body, person, now, null, speech);
        fixate(looks.gaze, now, person.phase, .14, bones[2].rotation.y, 0);
        facePartner(bones, person, peer, speech);
        return [...looks.expression, ...looks.articulation, ...looks.gaze, bones[14].rotation.x];
      };
      const initial = pose(0);
      const turns = [];
      for (let n = 0; n < 24 * 120; n += 1) {
        const values = pose(n / 120);
        assert.ok(values.every(Number.isFinite));
        const jaw = bones[14].rotation.x;
        assert.ok(jaw >= 0 && jaw <= .081);
        if (n) assert.ok(Math.abs(jaw - last) < .023);
        if (jaw > .024) speaking += 1;
        if (jaw === 0 && looks.expression.x > .21 && looks.articulation.z > .2) smiling += 1;
        if (last > 0 && jaw === 0) rest += 1;
        turns.push(jaw);
        last = jaw;
        assert.ok(Math.abs(looks.gaze.x) <= .263 && Math.abs(looks.gaze.y) <= .237);
      }
      assert.deepEqual(pose(0), initial);
      assert.ok(speaking > 160 && smiling > 30 && rest > 8);
      return turns;
    });
    assert.ok(frames[0].every((jaw, i) => !jaw || !frames[1][i]));
  }
});

test('六個基礎頭型實際閉眼不露角膜，張口時上下唇分離且口腔有底', () => {
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, 0, -1);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const frame = Array.from({ length: 720 }, (_, i) => i / 120)
    .find((t) => blinkAngle(t, .91) === .355);
  for (const seed of [0, 1, 2, 3, 4, 5, 7, 20, 42]) {
    const style = costume(seed);
    const { eye } = forms[style.type];
    const g = new Figure(true);
    portrait(g, style, forms);
    const mesh = rig(g.finish(), material);
    const { bones } = mesh.skeleton;
    const { surface } = mesh.geometry.attributes;
    const sample = (x, y) => {
      ray.ray.origin.set(x, y, .17);
      const [hit] = ray.intersectObject(mesh, false);
      assert.ok(hit && hit.point.z > .07);
      return surface.getX(hit.face.a);
    };
    const point = new THREE.Vector3();
    const separation = () => mesh.getVertexPosition(520, point).y - mesh.getVertexPosition(523, point).y;
    mesh.updateMatrixWorld(true);
    const relaxed = separation();
    assert.equal(sample(eye, 1.626), 7);
    bones[13].rotation.x = eyelidAngle(frame, .91, style.type);
    bones[14].rotation.x = .081;
    mesh.updateMatrixWorld(true);
    const gap = separation() - relaxed;
    assert.ok(gap > .0048 && gap < .0078);
    for (const dx of [-.013, -.008, -.004, 0, .004, .008, .013]) {
      for (const dy of [-.003, -.001, .002]) {
        assert.notEqual(sample(eye + dx, 1.6265 + dy), 7);
      }
    }
    const bite = g.positions[520 * 3 + 1];
    for (const x of [-.003, .003]) assert.equal(sample(x, bite - .0012), 0);
    mesh.geometry.dispose();
  }
  material.dispose();
});
