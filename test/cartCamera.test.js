import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { hitch } from '../src/coachwork.js';
import { deliveryRoutes } from '../src/freight.js';
import { places } from '../src/places.js';

const view = places[47];
const carts = deliveryRoutes();
const horse = hitch(false);

for (const aspect of [16 / 9, 390 / 844]) {
  test(`#187 迴車時車輪、車夫和馬匹都留在畫面內，寬高比 ${aspect.toFixed(2)}`, () => {
    const turn = places[186];
    const { eye, aim, fov, span } = aspect < 1 ? { ...turn, ...turn.portrait } : turn;
    const fit = span ? 360 / Math.PI * Math.atan(span / aspect) : fov;
    const camera = new PerspectiveCamera(fit, aspect);
    camera.position.fromArray(eye);
    camera.lookAt(...aim);
    camera.updateMatrixWorld();
    const cart = carts[turn.featured.freight];
    const point = new Vector3();
    let arc = 0;
    for (let frame = 0; frame <= 156; frame += 1) {
      cart.at(turn.startTime + frame / 24, (x, z, yaw) => {
        if (!frame) arc = -yaw;
        if (frame === 156) arc += yaw;
        for (const [right, y, lead] of [
          [-.95, 12.62, -.73], [.95, 12.62, -.73], [0, 14.27, .25],
          [0, 14.12, horse + 1.36], [-.26, 12, horse + 1.25], [.26, 12, horse + 1.25],
        ]) {
          point.set(x + right * Math.cos(yaw) + lead * Math.sin(yaw), y,
            z - right * Math.sin(yaw) + lead * Math.cos(yaw)).project(camera);
          assert.ok(Math.max(Math.abs(point.x), Math.abs(point.y)) < .98 && Math.abs(point.z) < 1,
            `${frame} 幀超出畫面 ${point.toArray()}`);
        }
      });
    }
    assert.ok(arc > 2.4, '包括入彎、側向行走及出彎');
  });
}

for (const aspect of [16 / 9, 390 / 844]) {
  const portrait = aspect < 1;
  test(`#48 ${portrait ? '直' : '橫'}向跟拍 24 秒，避開對向車且馬車保持在畫面中央`, () => {
    const { eye, aim } = portrait ? { ...view, ...view.portrait } : view;
    let fov = view.fov;
    if (portrait) {
      const fit = 360 / Math.PI * Math.atan(view.portrait.span / aspect);
      fov = Math.max(view.portrait.fov ?? fov + 14, fit);
    }
    const camera = new PerspectiveCamera(fov, aspect);
    camera.position.fromArray(eye);
    camera.lookAt(...aim);

    let passed = false;
    for (let t = 0; t <= 24; t += .25) {
      camera.position.z = eye[2] + view.speed * t;
      camera.updateMatrixWorld();
      for (const cart of carts) {
        cart.at(t, (x, z, yaw) => {
          // 直路上，車軸前後五公尺涵蓋車尾至馬鼻，車寬另留一公尺餘裕。
          if (Math.abs(camera.position.z - z) < 5) {
            if (Math.cos(yaw) < 0) passed = true;
            assert.ok(Math.abs(camera.position.x - x) > 2, `${t}s 車號 ${cart.seed} 過近`);
          }
          if (cart !== carts[0]) return;
          const project = (side, y, ahead) => new Vector3(
            x + side * Math.cos(yaw) + ahead * Math.sin(yaw), y,
            z - side * Math.sin(yaw) + ahead * Math.cos(yaw),
          ).project(camera);
          const center = project(0, 13, 2);
          assert.ok(Math.hypot(center.x, center.y) < .15, `${t}s 跟拍偏移`);
          // 車輪、車夫頭頂、馬鼻及前蹄。
          const bounds = [
            project(-.95, 12.62, -.65), project(0, 14.2, .25),
            project(0, 13.65, horse + 1.46), project(-.22, 12, horse + 1.21),
          ];
          for (const p of bounds) {
            assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < .96 && Math.abs(p.z) < 1, `${t}s 馬車出框`);
          }
        });
      }
    }
    assert.ok(passed, '跟拍期間應有對向車經過');
  });
}
