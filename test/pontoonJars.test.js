import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { pontoon } from '../src/dockwork.js';
import { loadMaterials } from '../src/materials.js';
import { jarGlaze } from '../src/pontoonJars.js';

test('浮台三種陶甕各自合併泥條和提耳，不跨出原本貨位，內壁與外圈保持接合', () => {
  const vessels = new Set();
  pontoon({
    box() {}, cyl() {}, detailBox() {},
    add(name, shape) {
      if (name === 'ochreJar' || name === 'wineJar') vessels.add(shape);
    },
  },94);
  assert.equal(vessels.size,3);
  for (const jar of vessels) {
    const maxRadius = Math.max(...jar.parameters.points.map(({ x }) => x));
    assert.ok([.503,.473,.498].includes(maxRadius));
    assert.ok(jar.index.count/3 < 6700);
    assert.ok(jar.userData.distant.index.count/3 <= 416);
    for (const piece of [jar,jar.userData.distant]) {
      const { uv, position, normal } = piece.attributes;
      const { points, segments } = piece.parameters;
      let ears = 0;
      let foot = Infinity;
      for (let i = 0; i < position.count; i += 1) {
        const r = Math.hypot(position.getX(i),position.getZ(i));
        assert.ok(r < maxRadius+.005);
        foot = Math.min(foot,position.getY(i));
        if (uv.getY(i) > 1) ears += 1;
      }
      assert.equal(foot,0);
      assert.equal(ears>0, piece === jar);
      for (let i = 0; i < points.length; i += 1) {
        const a = new THREE.Vector3().fromBufferAttribute(normal,i);
        const b = new THREE.Vector3().fromBufferAttribute(normal,i+points.length*segments);
        assert.ok(a.distanceTo(b) < 1e-6);
      }
    }
  }
});

test('碼頭赤陶只改自己的水波反射，與原有材質共用貼圖而保留別處的日夜照明', async (t) => {
  t.mock.method(THREE.TextureLoader.prototype,'loadAsync',async () => new THREE.Texture());
  const mats = await loadMaterials({},() => {});
  function compile(material) {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader);
    return shader;
  }
  for (const name of ['ochreJar','wineJar']) {
    const source = mats[name];
    const finish = jarGlaze(mats,name);
    assert.equal(jarGlaze(mats,name),finish);
    assert.notEqual(finish,source);
    assert.equal(finish.map,source.map);
    assert.equal(finish.normalMap,source.normalMap);
    const local = compile(finish);
    const shared = compile(source);
    assert.equal(local.uniforms.displacement.value,shared.uniforms.displacement.value);
    assert.equal(local.uniforms.craft.value,0);
    assert.equal(shared.uniforms.craft.value,12);
    assert.match(local.fragmentShader,/beam\*mix\([^;]+nightLight\)/);
    assert.doesNotMatch(shared.fragmentShader,/beam\*mix\([^;]+nightLight\)/);
  }
});
