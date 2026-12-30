import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { loadMaterials } from '../src/materials.js';
import treasury from '../src/treasury.js';

function compile(material) {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test('金屬專用分支與材質庫一致，地坪反光只排除不會接收的表面', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const mats = await loadMaterials({}, () => {});
  for (const name of ['bronze', 'copper', 'gold', 'tin', 'silver', 'argent']) {
    const material = mats[name];
    const { fragmentShader, uniforms } = compile(material);
    const { craft, substrate, surface } = uniforms;
    assert.deepEqual(substrate.value.toArray(), [0, 1, 0]);
    assert.equal(surface.value.w, 0);
    assert.ok(surface.value.z >= -.5 && surface.value.x <= 0);
    if (material.defines.PORTICO_SILVER) {
      assert.equal(craft.value, 14);
      assert.equal(surface.value.y, 0);
      assert.equal(surface.value.z, 0);
      assert.match(fragmentShader, /#ifndef PORTICO_SILVER\s+if\(surface.y>\.5\)/);
      assert.match(fragmentShader, /textureLod\(cavities,at,mip\)/);
    } else {
      assert.ok(material.defines.METAL_CRAFT);
      assert.ok([5, 6].includes(craft.value));
    }
    assert.doesNotMatch(fragmentShader, /#define TREASURY_FINISH/);
  }
  for (const name of ['paving', 'marble']) {
    const { fragmentShader, uniforms } = compile(mats[name]);
    const { x, z } = uniforms.surface.value;
    assert.ok(z < -.5 || x > 0);
    assert.match(fragmentShader, /textureLod\(polishedMap,/);
  }
});

test('金像、海仙女、海豚與祭器保留鏨痕、探針與各材質原本的蝕痕底層', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype, 'loadAsync', async () => new THREE.Texture());
  const mats = await loadMaterials({}, () => {});
  for (const [name, shape] of [
    ['gold', 'colossus'], ['gold', 'nereid'], ['gold', 'dolphin'],
    ['gold', 'vessel'], ['silver', 'vessel'], ['bronze', 'vessel'],
  ]) {
    const material = treasury(mats[name], shape);
    const { vertexShader, fragmentShader, uniforms } = compile(material);
    assert.deepEqual(uniforms.substrate.value.toArray(), [0, .32, 0]);
    assert.ok([5, 6].includes(uniforms.craft.value));
    assert.equal(uniforms.surface.value.w, 0);
    assert.ok(uniforms.surface.value.z >= -.5 && uniforms.surface.value.x <= 0);
    assert.equal(material.defines.METAL_CRAFT, undefined);
    assert.match(vertexShader, /#define TREASURY_FINISH/);
    assert.match(fragmentShader, /#define TREASURY_FINISH/);
    assert.match(fragmentShader, /#ifndef TREASURY_FINISH\s+if \(craft == 3\.[\s\S]+?#endif\s+\{\s+\/\/ 粉刷層[\s\S]+?float hole/);
    assert.match(fragmentShader, /texture2D\(displacement,uvIron\)/);
    assert.match(fragmentShader, /textureLod\(vault,hit/);
  }
});
