import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { gather, interreflection } from '../src/bounce.js';
import { leafLight } from '../src/innerCanopy.js';
import outerCrown from '../src/outerCrown.js';
import { craft } from '../src/workshop.js';
import { vary } from '../src/surfaces.js';

function fragment(material, kind = 'lambert') {
  const shader = { ...THREE.ShaderLib[kind], uniforms: {} };
  material.onBeforeCompile(shader);
  return shader.fragmentShader;
}

test('近葉先核對範圍再取樣，保留每一種樹的交界雜訊和視差', () => {
  for (const name of ['grove', 'olive', 'cypress']) {
    const glsl = fragment(leafLight(new THREE.MeshLambertMaterial({ name })));
    assert.match(glsl, /farLeaf < \.006\) discard;[\s\S]+textureGrad\(grain,groveUV/);
    assert.match(glsl, /vShell.z\*shellEdge[\s\S]+textureGrad\(map,clamp/);
    assert.match(glsl, /else if \(forkFan\)[\s\S]+texture2D\(forkMap/);
    if (name !== 'cypress') assert.match(glsl, /else if \(flatFan\)/);
  }
});

test('遠樹與日影只在斜視混合三向投影，端點恰好退回頂視或側視', () => {
  const { material, depth } = outerCrown(new THREE.Texture());
  for (const glsl of [fragment(material), fragment(depth, 'depth')]) {
    assert.match(glsl, /if \(vBlend.y < 1\.\)[\s\S]+vec4 side0/);
    assert.match(glsl, /if \(vBlend.y > 0\.\)[\s\S]+topLeaf = texture2D/);
  }
  for (const t of [0, 1]) {
    for (const a of [0, .35, .75, 1]) {
      for (const b of [0, .35, .75, 1]) {
        const h = t + .62 * t * (1 - t) * (b - a);
        assert.equal(a * (1 - h) + b * h, t ? b : a);
      }
    }
  }
});

test('無貢獻的間接光仍輸出原深度，兩層積分保留全部樣本', () => {
  assert.match(gather, /confidence <= 0\.[\s\S]+vec4\(0\.,0\.,0\.,depth\)[\s\S]+i<20/);
  assert.match(interreflection, /i<12[\s\S]+clear <= 0\.\) continue;[\s\S]+texture2D\(image/);
});

test('專用石材著色器的固定工藝編碼與材質清單一致', () => {
  for (const [flag, names] of [
    ['BONDED_ASHLAR', ['ashlar']], ['PORTICO_SILVER', ['argent']],
    ['STREET_PAVING', ['paving', 'flagstone']], ['HIPPODROME_SAND', ['sand']],
  ]) {
    const code = vary.split(`defined(${flag})`)[1].match(/const float craft = (\d+)\.;/)[1];
    for (const name of names) assert.equal(craft[name] ?? 0, Number(code));
  }
});
