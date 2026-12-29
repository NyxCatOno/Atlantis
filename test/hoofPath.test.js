import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Matrix3, Vector2, Vector3 } from 'three';
import { hitch } from '../src/coachwork.js';
import distantTeams from '../src/distantTeams.js';
import { deliveryRoutes } from '../src/freight.js';
import { turnSteps, steering } from '../src/hoofPath.js';
import steed from '../src/steed.js';

const carts = deliveryRoutes();

// 實際貨車順向迴轉，另將原路徑沿道路中線鏡射，測試反方向轉彎。
function mirrored(route) {
  return {
    ...route,
    direction: -1,
    anchor(distance, target) {
      route.anchor(distance, target);
      target.x *= -1;
      target.yaw *= -1;
    },
    at(t, show) {
      route.at(t, (x, z, yaw, d) => show(-x, z, -yaw, d));
    },
  };
}

function carriage(route) {
  const axle = new Group();
  const marks = [];
  const model = steed(route.seed, false, () => {
    const mark = {};
    marks.push(mark);
    return mark;
  }, () => new Group(), route);
  axle.add(model.group);
  model.group.position.z = hitch(false);
  const { bones } = model.group.children[0].skeleton;
  function update(seconds, high = true) {
    route.at(seconds, (x, z, yaw, d) => {
      axle.position.set(x, 12.003, z);
      axle.rotation.y = yaw;
      model.animate(d, high, high, Number(high), x, z, yaw);
      axle.updateMatrixWorld(true);
    });
  }
  return { bones, marks, update };
}

test('左右急彎與變速會車期間，腿骨的實際長度維持在綁定姿勢的 0.5% 以內', () => {
  // 從綁定姿勢的肩、肘、腕、球節與蹄冠取樣。後腿從髖、膝與飛節開始。
  const lines = [
    [[1.271, .585], [.958, .49], [.555, .584], [.16, .571], [.069, .631]],
    [[1.334, -.585], [.894, -.356], [.557, -.748], [.16, -.704], [.069, -.644]],
  ].map((points) => points.slice(1).map(([y, z], i) => (
    new Vector3(0, y - points[i][0], z - points[i][1]).normalize()
  )));
  const axis = new Vector3();
  const linear = new Matrix3();
  for (const [cart, start] of [[carts[0], 385], [mirrored(carts[0]), 385], [carts[49], 40]]) {
    const { bones, update } = carriage(cart);
    let peak = 0;
    for (let i = 0; i < 900; i += 1) {
      update(start + i / 90, i % 2 === 0);
      for (let leg = 0; leg < 4; leg += 1) {
        const line = lines[Number(leg >= 2)];
        for (let j = 0; j < line.length; j += 1) {
          const matrix = bones[3 + leg * 4 + j].matrix;
          // 去掉平移，但保留比例。transformDirection 會將長度歸一化。
          axis.copy(line[j]).applyMatrix3(linear.setFromMatrix4(matrix));
          peak = Math.max(peak, Math.abs(axis.length() - 1));
        }
      }
    }
    assert.ok(peak < .005, `最大骨長偏差 ${peak * 100}%`);
  }
});

for (const [title, route, start, end] of [
  ['直道', carts[0], 0, 24],
  ['入彎到出彎', carts[0], 385, 394],
  ['反向迴轉', mirrored(carts[0]), 385, 394],
  ['速度脈動和會車', carts[49], 40, 47],
]) {
  test(`${title}時，支撐期蹄底中心、前緣與角度固定，蹄印跟隨落點`, () => {
    const { bones, marks, update } = carriage(route);
    const contact = Array(4).fill(null);
    const foot = new Vector3();
    const tip = new Vector3();
    let planted = 0;
    let maxSlip = 0;
    const fps = 90;
    for (let i = 0; i < (end - start) * fps; i += 1) {
      update(start + i / fps, i % 2 === 0);
      for (let j = 0; j < 4; j += 1) {
        const bone = bones[19 + j];
        const x = (j < 2 ? .145 : .156) * (j % 2 ? 1 : -1);
        const z = j < 2 ? .631 : -.644;
        foot.set(x, .069, z).applyMatrix4(bone.matrix);
        assert.ok(Math.abs(foot.x - marks[j].x) < 1e-8);
        assert.ok(Math.abs(foot.z - marks[j].z) < 1e-8);
        // 由蹄本身的姿態判斷著地，與步相函式獨立。
        if (Math.abs(foot.y - .069) > 1e-10 || Math.abs(bone.matrix.elements[9]) > 1e-10) {
          contact[j] = null;
          continue;
        }
        foot.set(x, 0, z).applyMatrix4(bone.matrixWorld);
        tip.set(x, 0, z + .09).applyMatrix4(bone.matrixWorld);
        if (!contact[j]) contact[j] = { center: foot.clone(), tip: tip.clone() };
        const lock = contact[j];
        maxSlip = Math.max(maxSlip, foot.distanceTo(lock.center), tip.distanceTo(lock.tip));
        planted += 1;
      }
    }
    assert.ok(planted > (end - start) * fps * 2);
    assert.ok(maxSlip < .000001, `最大滑移 ${maxSlip * 1000} mm`);
  });
}

test('暫停、遠近交接、快轉與倒帶不改變四蹄或頭部姿態', () => {
  const { bones, update } = carriage(carts[0]);
  const pose = () => bones.map((bone) => bone.matrixWorld.toArray());
  update(387.581);
  const expected = pose();
  for (const t of [387.581, 387.08, 1137, 0, 388.172]) {
    update(t, false);
    update(387.581);
    assert.deepEqual(pose(), expected);
  }
});

test('依里程求支撐點可重建原軌跡，包括變速與讓路，且不改寫車隊快取', () => {
  const anchor = {};
  for (const time of [0, 22.37, 144.2, 385.7, 388, 393.3, 428.3]) {
    for (const route of carts) {
      route.at(time, (x, z, yaw, distance) => {
        route.anchor(distance, anchor);
        assert.ok(Math.hypot(anchor.x - x, anchor.z - z, anchor.yaw - yaw) < 1e-6);
        route.anchor(distance + .432, anchor);
        route.at(time, (ax, az, rotation) => {
          assert.deepEqual([ax, az, rotation], [x, z, yaw]);
        });
      });
    }
  }
});

test('迴轉收步時，中遠景、馬蹄斜影採用近景步相，車輪維持原行程', () => {
  const scene = new Group();
  const teams = distantTeams(scene, 1, 1, new Vector2(1, 1));
  const route = carts[0];
  route.at(388, (x, z, yaw, d, turn) => {
    teams.clear(388);
    teams.place(route, x, z, yaw, d, turn, { medium: 1, far: .5, shade: 1 });
    teams.flush();
    const drawn = scene.children.filter((mesh) => mesh.visible);
    assert.equal(drawn.length, 3);
    const progress = turnSteps(d, route) % 1;
    assert.ok(progress > 0 && progress < 1);
    for (const mesh of drawn) {
      const { corner, gait } = mesh.geometry.attributes;
      assert.ok(Math.abs(corner.getX(0) - progress) < 1e-6);
      assert.ok(Math.abs(corner.getY(0) - steering(d, route)) < 1e-6);
      if (gait) assert.ok(Math.abs(gait.getY(0) - d) < 1e-4);
    }
  });
});
