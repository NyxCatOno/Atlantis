import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import offerings from '../src/offerings.js';
import treasury from '../src/treasury.js';

test('內殿金工沿用現有紋理單元，保留日夜照明和原材質', () => {
  const stock = new THREE.MeshStandardMaterial({ roughness: .3 });
  const clock = { value: .47 };
  stock.onBeforeCompile = (shader) => {
    shader.uniforms.finish = { value: new THREE.Vector4(1, 1, .31, .27) };
    shader.uniforms.substrate = { value: new THREE.Vector3(0, 1, 0) };
    shader.uniforms.nightLight = clock;
  };
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const samplers = (s) => s.match(/uniform\s+sampler[^;]+;/g);
  const shapes = new Set();
  for (const name of ['colossus', 'nereid', 'dolphin', 'vessel']) {
    const m = treasury(stock, name);
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    m.onBeforeCompile(shader);
    assert.equal(shader.uniforms.nightLight, clock);
    assert.ok(Number.isFinite(shader.uniforms.metalShape.value));
    shapes.add(shader.uniforms.metalShape.value);
    assert.match(shader.fragmentShader, /texture2D\(displacement,/);
    assert.deepEqual(samplers(shader.fragmentShader), samplers(fragmentShader));
    assert.ok(shader.fragmentShader.includes('totalSpecular -= reflectedLight.indirectSpecular'));
    assert.equal(stock.roughness, .3);
  }
  assert.equal(shapes.size, 4);
});

test('兩座祭案的果盤共用單批幾何，葡萄、石榴和枝梗保留各自表皮', () => {
  const stock = new THREE.MeshStandardMaterial();
  const trays = [];
  offerings({
    mats: { silver: stock, bronze: stock, gold: stock },
    add(material, geometry, x) {
      if (geometry.attributes.rind) trays.push({ geometry, x });
    },
  });
  assert.equal(trays.length, 2);
  assert.equal(trays[0].geometry, trays[1].geometry);
  assert.ok(trays[0].x < 0 && trays[1].x > 0);
  const { attributes: { color, position, rind }, index } = trays[0].geometry;
  assert.equal(position.count, rind.count);
  assert.deepEqual(new Set(rind.array), new Set([0, .5, 1]));
  assert.ok(color.array.every(Number.isFinite));
  assert.ok(position.array.every(Number.isFinite));
  assert.ok(index.array.every((i) => i < position.count));
});
