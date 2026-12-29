import test from 'node:test';
import assert from 'node:assert/strict';
import footpaths from '../src/footpaths.js';
import { presence } from '../src/activity.js';
import { shipSheds, waterfront } from '../src/seafront.js';

const { abs, sin, cos, hypot, min } = Math;

// 以起點配對一次，後續採樣必須一直留在同一座碼頭。
function crews() {
  const docks = waterfront.filter((dock) => dock.reach);
  const sheds = shipSheds.map(({ angle, length }) => ({
    yaw: angle, length,
    x: sin(angle) * (1049.5 + length), z: cos(angle) * (1049.5 + length),
  }));
  const teams = new Map([...docks, ...sheds].map((site) => [site, []]));
  for (const actor of footpaths()) {
    const { x, y, z } = actor.position;
    if (z > 1380 || y >= 12 || hypot(x, z) < 249) continue;
    const sites = y > 1 && y < 2 ? docks : sheds;
    const distance = (site) => (site.x - x) ** 2 + (site.z - z) ** 2;
    const berth = sites.reduce((a, b) => (distance(a) < distance(b) ? a : b));
    teams.get(berth).push(actor);
  }
  return teams;
}

function checkQuay({ near, w, reach, main, piers }, u, y, v) {
  const end = near + reach;
  if (y < 1.7) {
    const side = u > 0 ? 1 : 0;
    const offset = abs(abs(u) - (.5 * w + .62));
    assert.ok(main || !side);
    assert.ok(abs(y - 1.57) < .01);
    assert.ok(offset + .48 < 1.28 - .24);
    assert.ok(v > end + .5 && v < end + piers[side] - .5);
    return;
  }
  assert.ok(abs(y - 1.795) < .01);
  assert.ok(abs(u) + .5 < .5 * w + 1.585 && v < end - .5);
  assert.ok(v > 5.955 + .5);
  assert.ok(abs(u) > .37 * w + .34 + .5 || v > 3.88 + min(23, reach) + 1);
}

function checkShed({ length }, u, y, v) {
  if (y > 11) {
    assert.ok(abs(y - 11.97) < .01);
    assert.ok(abs(u) < 16.5 && v > 1.5 - length && v < -.55);
  } else if (y > .8) {
    assert.ok(abs(y - .81) < .01);
    assert.ok(abs(u) > 1.955 + .4 && abs(u) < 1.96 + .77 - .25);
    assert.ok(v > -length / 3 + .8 && v < -.7);
  } else {
    assert.equal(length, 26);
    assert.ok(abs(y - .73) < .01);
    assert.ok(abs(u) < 1.88 - .26 - .5 && v > 1.93 && v < 15.33);
    for (const [a, b] of [[-.6, 2.8], [.76, 6], [.38, 7.4], [-.74, 11.09]]) {
      assert.ok(hypot(u - a, v - 1.43 - b) > .53 + .5);
    }
  }
}

test('各碼頭、船塢都有作業者，所有木棧橋都有人候船，深夜收工', () => {
  for (const [site, team] of crews()) {
    assert.ok(team.some((p) => p.speed > 0));
    for (const { activity, arrival } of team) {
      assert.equal(presence(activity, arrival, { hour: 12 }), 1);
      assert.equal(presence(activity, arrival, { hour: 0 }), 0);
    }
    const waiting = team.filter((p) => p.speed === 0);
    if (site.reach) {
      const piers = new Set(waiting.filter((p) => p.position.y < 1.7).map(({ position }) => (
        Math.sign((position.x - site.x) * cos(site.yaw) - (position.z - site.z) * sin(site.yaw))
      )));
      assert.equal(piers.size, site.main ? 2 : 1);
    } else {
      assert.ok(waiting.some((p) => p.position.y > 11 && p.talk));
      assert.ok(waiting.some((p) => p.position.y < 1 && p.look));
      assert.equal(waiting.some((p) => p.position.y < .8), site.length === 26);
    }
  }
});

test('取樣兩分鐘，行人留在各自的石台或木板上，錯開階梯、陶甕、木樁和彼此', () => {
  for (const [site, team] of crews()) {
    const c = cos(site.yaw);
    const s = sin(site.yaw);
    const check = site.reach ? checkQuay : checkShed;
    for (let t = 0; t < 120; t += .75) {
      team.forEach((p, i) => {
        if (p.sample) p.sample(p, t);
        const { x, y, z } = p.position;
        const dx = x - site.x;
        const dz = z - site.z;
        check(site, dx * c - dz * s, y, dx * s + dz * c);
        for (let j = 0; j < i; j += 1) {
          const q = team[j].position;
          assert.ok((q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2 > 1);
        }
      });
    }
  }
});
