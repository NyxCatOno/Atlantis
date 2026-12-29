import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { carriages } from '../src/carriages.js';
import { driver, passengerPortraits } from '../src/passenger.js';
import { outlines } from '../src/people.js';
import { gripOrigin } from '../src/reinHands.js';

const data = readFileSync(new URL('../src/people.bin', import.meta.url));
passengerPortraits(outlines(Uint8Array.from(data).buffer), new THREE.MeshStandardMaterial());
const point = new THREE.Vector3();

test('車夫共三十六副身形皆穿鞋踏穩前板，座姿不碰前擋，重用網格且不增加批次', () => {
  for (const race of [true, false]) {
    for (let seed = 0; seed < 18; seed += 1) {
      const { group, drive } = driver(seed, race);
      group.position.set(0, race ? .702 : .795, race ? 0 : .252);
      const [high, low] = group.levels.map((level) => level.object);
      assert.equal(group.children.length, 2);
      assert.ok(high.isSkinnedMesh && !low.isSkinnedMesh);
      assert.equal(high.geometry, driver(seed + 18, race).group.children[0].geometry);
      assert.ok(high.geometry.index.array instanceof Uint16Array);
      const { position, surface } = high.geometry.attributes;
      const sole = [];
      for (let j = 0; j < position.count; j += 1) {
        if (position.getY(j) < .001 && surface.getX(j) === 14) sole.push(j);
      }
      assert.ok(sole.length > 60);
      for (const t of [0, .39, 5.6]) {
        drive(t, 4);
        group.updateMatrixWorld(true);
        for (const j of sole) {
          high.applyBoneTransform(j, point.fromBufferAttribute(position, j));
          high.localToWorld(point);
          assert.ok(Math.abs(point.y - (race ? .7035 : .795)) < .0001);
          assert.ok(point.z < (race ? .47 : .928));
        }
      }
    }
  }
});

test('單馬貨車、雙馬競車在行進時，每條皮韁末端跟隨左右手握點', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.8, .19, 14500);
  const scene = new THREE.Scene();
  const animate = carriages(scene);
  for (const race of [false, true]) {
    camera.position.set(...(race ? [24, 14, 858] : [2.55, 13.61, 249.5]));
    camera.lookAt(...(race ? [20.5, 14, 858] : [-1.48, 13.2, 243.4]));
    const count = race ? 4 : 2;
    let previous;
    const frames = [0, .1, .37, .6];
    if (!race) frames.push(385, 386, 387, 388, 389, 390, 391, 392, 393, 394);
    for (const t of frames) {
      if (t === 385) {
        camera.position.set(0, 12.9, 828);
        camera.lookAt(1, 12.9, 821);
      }
      animate(camera, t);
      scene.updateMatrixWorld(true);
      const car = scene.getObjectByName(race ? '雙馬競車' : '運貨馬車');
      const rider = car.children.find((child) => child.isLOD).levels[0].object;
      const ties = car.children.find((child) => child.children[0]?.geometry?.type === 'TubeGeometry');
      const horses = car.children.filter((child) => child.children[0]?.isSkinnedMesh && !child.isLOD);
      assert.equal(ties.children.length, count);
      const { bones, boneInverses } = rider.skeleton;
      const grips = [-1, 1].map((s, i) => {
        const index = 7 + 5 * i;
        return car.worldToLocal(gripOrigin(s).applyMatrix4(boneInverses[index])
          .applyMatrix4(bones[index].matrixWorld));
      });
      if (previous) assert.ok(previous.distanceTo(grips[0]) > .001);
      previous = grips[0];
      ties.children.forEach(({ geometry }, i) => {
        const end = new THREE.Vector3();
        const n = geometry.parameters.radialSegments;
        for (let j = 0; j < n; j += 1) {
          end.add(point.fromBufferAttribute(geometry.attributes.position, j));
        }
        assert.ok(end.divideScalar(n).distanceTo(grips[i < count / 2 ? 0 : 1]) < .00001);
        const horse = horses[Math.floor(i / 2)];
        const jaw = horse.children[0].skeleton.bones[1];
        const ring = car.worldToLocal(new THREE.Vector3(i % 2 ? .095 : -.095, 1.615, 1.225)
          .applyMatrix4(jaw.matrixWorld));
        end.setScalar(0);
        const last = geometry.attributes.position.count - n - 1;
        for (let j = 0; j < n; j += 1) {
          end.add(point.fromBufferAttribute(geometry.attributes.position, last + j));
        }
        assert.ok(end.divideScalar(n).distanceTo(ring) < .00001);
      });
    }
  }
});
