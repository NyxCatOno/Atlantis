import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import fountainJet, { impactRadius, jet } from '../src/fountainJet.js';
import splash from '../src/splash.js';
import springWater from '../src/springs.js';

test('建好泉池後才掛上的火光會同步反映在池面、水柱與水滴上', () => {
  const pool = springWater({ tidalClock: { value: 0 }, nightLight: { value: 1 } });
  const { tidalClock, nightLight, springFire } = pool.userData;
  const { water } = fountainJet({ tidalClock, nightLight, springFire });
  const { material } = splash(tidalClock, nightLight, springFire);
  springFire.harborCount = { value: 2 };
  springFire.harborSources = { value: [new THREE.Vector4(), new THREE.Vector4()] };
  for (const mat of [pool, water, material]) {
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    mat.onBeforeCompile(shader);
    assert.equal(shader.uniforms.harborCount, springFire.harborCount);
    assert.equal(shader.uniforms.harborSources, springFire.harborSources);
  }
});

test('泉水從銅口出發，兩級網格的流量、落水點、法線方向及水花中心吻合', () => {
  const { stream } = fountainJet({});
  const first = jet(0);
  const last = jet(1);
  assert.equal(last.y,0);
  assert.ok(Math.abs(last.x-impactRadius)<1e-8);
  assert.ok(first.radius > last.radius);
  for (let i = 0; i <= 30; i += 1) {
    const { y,radius } = jet(i/30);
    const flow = radius**2*Math.sqrt(1+2*9.81*(first.y-y)/1.36**2);
    assert.ok(Math.abs(flow-first.radius**2)<1e-7);
  }
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const body of [stream,stream.userData.distant]) {
    const { position,normal,uv } = body.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const { x,y,radius } = jet(uv.getX(i));
      p.fromBufferAttribute(position,i).sub(new THREE.Vector3(x,y,0));
      n.fromBufferAttribute(normal,i);
      assert.ok(Math.abs(p.dot(n)-radius)<.00001);
    }
    const [a,b,c] = body.index.array;
    const point = (i) => new THREE.Vector3().fromBufferAttribute(position,i);
    const face = point(b).sub(point(a)).cross(point(c).sub(point(a)));
    assert.ok(face.dot(n.fromBufferAttribute(normal,a))>0);
  }
  const drops = splash({value:0},{value:0}).geometry.attributes.position;
  for (let i = 0; i < drops.count; i += 1) {
    assert.ok(Math.hypot(drops.getX(i)-impactRadius,drops.getZ(i)) < .077);
  }
});

test('泉口近拍時只複製主畫面，略過鏡面與遠景，拍攝直橫切換會釋出原緩衝', () => {
  const { water } = fountainJet({});
  const camera = new THREE.PerspectiveCamera();
  const target = new THREE.WebGLRenderTarget(831,410,{type:THREE.HalfFloatType});
  const scene = { userData: { isBeautyTarget: (frame) => frame === target } };
  const copies = [];
  let live = null;
  const renderer = { getRenderTarget: () => live, copyFramebufferToTexture: (t) => copies.push(t) };
  const draw = () => water.onBeforeRender(renderer,scene,camera);
  camera.position.set(132,22.7,89);
  draw();
  assert.equal(copies.length,0);
  live = target;
  draw(); draw();
  assert.equal(copies[0],copies[1]);
  assert.equal(copies[0].type,THREE.HalfFloatType);
  let disposed = false;
  copies[0].addEventListener('dispose',() => { disposed = true; });
  target.setSize(1080,1920);
  draw();
  assert.ok(disposed);
  assert.deepEqual(copies[2].image,{width:1080,height:1920});
  camera.position.set(0,23,143);
  draw();
  assert.equal(copies.length,3);
  water.dispose();
});
