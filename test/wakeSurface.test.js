import assert from 'node:assert/strict';
import test from 'node:test';
import { routes, sailing } from '../src/fleet.js';
import { vesselSize } from '../src/shipyard.js';
import { lagoon } from '../src/tide.js';
import { wake, wakeSurface } from '../src/wake.js';

test('近船只掃描一次，浪坡先改變水面法線，接觸遮蔽與泡沫再參與光照', () => {
  const start = lagoon.indexOf(wakeSurface);
  const normal = lagoon.indexOf('vec3 N = normalize');
  const reflection = lagoon.indexOf('reflect(-v,N)');
  const glint = lagoon.indexOf('vec3 glint =');
  const contact = lagoon.indexOf(wake);
  const light = lagoon.indexOf('vec3 diffuseFoam =');
  assert.ok(start >= 0 && start < normal && normal < reflection && reflection < glint);
  assert.ok(glint < contact && contact < light);
  assert.equal(lagoon.match(/vessels\[i\]/g)?.length, 1);
  assert.match(wakeSurface, /slope \+= [^;]*cos\(phase\)\*transverse/);
  assert.ok(wakeSurface.includes('float wakeOcclusion = 1.'));
  assert.ok(wakeSurface.includes('float wakeFoam = 0.'));
  assert.ok(wakeSurface.includes('float wakeBubbles = 0.'));
});

test('兩個航向的尾浪彎度都貼近四秒前的船艉位置', () => {
  assert.ok(wakeSurface.includes('lateral = across-.5*hull.w*stern*(stern+2.*reach)'));
  assert.ok(wakeSurface.includes('bend = lateral/(1.2+stern)'));
  const ships = routes().filter((track) => track.speed && !track.passage);
  for (const direction of [-1, 1]) {
    let straightError = 0;
    let curvedError = 0;
    for (const track of ships) {
      if (Math.sign(track.speed) !== direction) continue;
      const reach = vesselSize(track.type).long * .94 * (track.channel?.scale ?? 1);
      for (const time of [4, 93, 530]) {
        const [x, z, yaw, , curvature] = sailing(track, time);
        const [oldX, oldZ, oldYaw] = sailing(track, time - 4);
        // 以新船身為原點，量出四秒前船尾的橫向偏移及縱向距離。
        const dx = oldX - x - Math.sin(oldYaw) * reach;
        const dz = oldZ - z - Math.cos(oldYaw) * reach;
        const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        const stern = -dx * Math.sin(yaw) - dz * Math.cos(yaw) - reach;
        straightError += Math.abs(across);
        curvedError += Math.abs(across - .5 * curvature * stern * (stern + 2 * reach));
      }
    }
    assert.ok(curvedError < .25 * straightError);
  }
});
