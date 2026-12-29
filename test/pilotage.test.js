import { places } from '../src/places.js';
import { followVessel, mooredView } from '../src/pilotage.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { routes, sailing } from '../src/fleet.js';
import { swimRoom } from '../src/navigation.js';

const fleet = routes().filter((track) => track.speed && !track.anchor);

test('重新進城後特寫保留帆、篷、漁網與魚簍所在的船型，其餘船型仍隨機', () => {
  const others = new Set();
  for (const seed of [6317, 2, 4389, 165, 21, 88, 193552, 999999999]) {
    const ships = routes(seed);
    for (const [name, type] of [
      ['Foresail', 1], ['Ship’s Awning', 3], ['Fishing Tackle', 2],
      ['Fish Trap', 2], ['Fishing Net', 2],
    ]) {
      const { vessel } = places.find((place) => place.english === name);
      assert.equal(ships[vessel].type, type, name);
      assert.equal(ships[vessel].channel.scale, 1);
    }
    others.add(ships[3].type);
  }
  assert.ok(others.size > 1);
});

test('沿每條航跡以差分核對船首、實速和尾流曲率', () => {
  // 運河的十五公尺迴轉比原來的環線急，縮短差分距離以量測當下切線。
  const step = .0001;
  let drifted = 0;
  for (const ship of fleet) {
    for (const t of [0,11.49,23.71,107,184.37]) {
      const [x,z,yaw,speed,k] = sailing(ship,t);
      const [x2,z2,yaw2] = sailing(ship,t+step);
      const length = Math.hypot(x2-x,z2-z);
      assert.ok(Math.abs(Math.sin(yaw)-(x2-x)/length) < .00002);
      assert.ok(Math.abs(Math.cos(yaw)-(z2-z)/length) < .00002);
      assert.ok(Math.abs(speed-length/step) < .0001);
      assert.ok(Math.abs(k-(yaw2-yaw)/length) < .00001);
      if (Math.abs(Math.hypot(x,z)-ship.r) > 1) drifted += 1;
    }
  }
  assert.ok(drifted > 2*fleet.length);
});

test('航道保留最小淨距，跨日不追撞。每艘由兩側入橋的實際航跡都穿過原拱孔', () => {
  const lanes = new Map();
  for (const ship of fleet) {
    if (ship.passage) continue; // 運河的閘口及迴轉淨距由 canal.test.js 檢查。
    if (!lanes.has(ship.r)) lanes.set(ship.r,[]);
    lanes.get(ship.r).push(ship);
    const closest = -ship.a*ship.r/ship.speed;
    for (let i = -9; i <= 9; i += 1) {
      const [x,z,yaw] = sailing(ship,closest+i/ship.speed);
      assert.ok(Math.abs(Math.hypot(x,z)-ship.r) < .00001);
      for (const offset of [-4.35,0,4.35]) {
        assert.ok(swimRoom(x+Math.cos(yaw)*offset,z-Math.sin(yaw)*offset));
      }
    }
  }
  for (const ships of lanes.values()) {
    const space = ships.map((v,i) => v.r*(ships[(i+1)%ships.length].a-v.a+(i===ships.length-1 ? 2*Math.PI : 0)));
    assert.ok(Math.min(...space) >= 27.51);
    assert.ok(Math.max(...space) > 2*Math.min(...space));
    // 兩船恰好同時往彼此靠近的最壞情況。相位有界，這個值不依賴航行圈數。
    const shifts = ships.map(({ channel }) => {
      if (!channel) return 0;
      return channel.fixed ? 2 * channel.drift / channel.rate : channel.slippage;
    });
    space.forEach((gap, i) => {
      const closest = gap - shifts[i] - shifts[(i + 1) % ships.length];
      assert.ok(closest > 22, `第 ${ships[i].r} 公尺航道最小弧長 ${closest}`);
    });
    for (const time of [0,58,110,121,901,7680,86120]) {
      const pos = ships.map((v) => sailing(v,time));
      pos.forEach(([x,z,yaw],i) => {
        const [a,b] = pos[(i+1)%pos.length];
        assert.ok(Math.hypot(x-a,z-b) > 18);
        for (const s of [-2.1,2.1]) assert.ok(swimRoom(x+Math.cos(yaw)*s,z-Math.sin(yaw)*s));
      });
    }
  }
});

test('巡航攝影機逐幀與一次轉移相同，停航可對準同型船的同一個甲板點', () => {
  const all = routes();
  for (const { vessel, eye, aim } of places) {
    if (vessel == null) continue;
    const track = all[vessel];
    const berth = all.find((ship) => ship.outfitted && ship.type === track.type);
    assert.ok(berth?.shed && !berth.speed);
    const point = (v) => ({ x: v[0], y: v[1], z: v[2] });
    const relative = (p, route, time) => {
      const [x, z, yaw] = sailing(route, time);
      return [(p.x - x) * Math.cos(yaw) - (p.z - z) * Math.sin(yaw),
        p.y, (p.x - x) * Math.sin(yaw) + (p.z - z) * Math.cos(yaw)];
    };
    const deckEye = point(eye);
    const deckAim = point(aim);
    mooredView(deckEye, deckAim, track, berth);
    for (const [v, docked] of [[eye, deckEye], [aim, deckAim]]) {
      const p = point(v);
      const expected = relative(p, track, 0);
      const check = (a) => a.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-8));
      check(relative(docked, berth, 0));
      for (let i = 0; i < 576; i += 1) followVessel(p, track, i / 24, 1 / 24);
      check(relative(p, track, 24));
      const single = point(v);
      followVessel(single, track, 0, 24);
      check(relative(single, track, 24));
    }
  }
});

test('商船停航時從船塢外對準泊船，龍骨鏡頭也落在同一艘船旁的水下', () => {
  const merchant = places[46];
  const keel = places[51];
  const all = routes();
  const track = all[merchant.vessel];
  const berth = all.find((r) => r.outfitted && r.type === track.type);
  const [x, z] = sailing(berth, 0);
  const { angle, length } = berth.shed;
  const { eye, aim } = merchant.berth;
  assert.equal(keel.vessel, merchant.vessel);
  assert.equal(merchant.followSeconds, 24);
  assert.equal(keel.followSeconds, 24);
  assert.ok(eye[0] * Math.sin(angle) + eye[2] * Math.cos(angle) > 1049.5 + length);
  assert.ok(Math.hypot(aim[0] - x, aim[2] - z) < .1);
  const point = ([px, py, pz]) => ({ x: px, y: py, z: pz });
  const below = point(keel.eye);
  const focus = point(keel.aim);
  mooredView(below, focus, track, berth);
  assert.ok(below.y < -1 && focus.y > below.y);
  assert.ok(swimRoom(below.x, below.z));
  assert.ok(Math.hypot(focus.x - x, focus.z - z) < .5);
});
