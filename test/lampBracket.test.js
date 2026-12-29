import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { corbel, supportMatrix } from '../src/lampBracket.js';
import { hearths } from '../src/nightFires.js';

test('殿外三十座銅燈的承盤接住燈底，前後及兩側背板一律朝向柱身', () => {
  const lamps = hearths({ batches: [] }).filter((p) => p.holder && p.y > 50);
  assert.equal(lamps.length, 30);
  const [body] = corbel();
  // 垂直量測燈底的承盤，不取柱背板高出盤面的一小段。
  const surface = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const probe = new THREE.Raycaster(new THREE.Vector3(0,1,.146),new THREE.Vector3(0,-1,0));
  const [hit] = probe.intersectObject(surface);
  assert.ok(hit && hit.point.y >= 0 && hit.point.y < .01);
  const matrix = new THREE.Matrix4();
  for (const lamp of lamps) {
    const m = supportMatrix(matrix,lamp);
    const origin = new THREE.Vector3().applyMatrix4(m);
    assert.deepEqual(origin.toArray(), [lamp.x,lamp.y,lamp.z]);
    const back = new THREE.Vector3(0,-.26,-.26).applyMatrix4(m);
    assert.ok(Math.hypot(back.x,back.z+21) < Math.hypot(origin.x,origin.z+21));
  }
});
