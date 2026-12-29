import * as THREE from 'three';
import { porticos, probeHours } from '../src/portico.js';

// 直接從城內線性光照緩衝區產生紋理，不含後製、移動人物、火星或相機曝光。
// 先濾掉遠方單一過亮電光點，將 0～4 的線性強度以平方根壓進無色彩轉換的 8 位元 PNG。
export default async function silverPanorama(view) {
  const { camera, scene, renderer, clock } = view;
  const width = 256;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width * porticos.length;
  canvas.height = height * probeHours.length;
  const context = canvas.getContext('2d');
  const cubemap = new THREE.WebGLCubeRenderTarget(128, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  const cube = new THREE.CubeCamera(.15, 780, cubemap);
  const target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false });
  const camera2D = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const panorama = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { radiance: { value: cubemap.texture } },
    vertexShader: `
      varying vec2 plane;
      void main() {
        plane = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader: `
      uniform samplerCube radiance;
      varying vec2 plane;
      void main() {
        float theta = 6.283185307*(plane.x-.5);
        float latitude = 3.14159265*(plane.y-.5);
        vec3 dir = vec3(sin(theta)*cos(latitude),sin(latitude),cos(theta)*cos(latitude));
        vec3 energy = textureLod(radiance,dir,1.43).rgb;
        gl_FragColor = vec4(.5*sqrt(max(energy,vec3(0.))),1.);
      }`,
  }));
  const pixels = new Uint8Array(width * height * 4);
  const patch = context.createImageData(width, height);
  camera.userData.population = 0;
  camera.position.set(0, 58, 24);
  camera.lookAt(0, 56, 3);
  view.sea.time.value = 0;
  for (const [row, hour] of probeHours.entries()) {
    clock.set(hour);
    view.render(0, 0);
    const omit = scene.children.filter((o) => o.visible && (o.material?.uniforms?.belowFrame || o.material?.name === 'argent'
      || (o.userData.dynamic && !['Οὐρανός', '夜間燈火', '主殿銅燈'].includes(o.name))));
    const old = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    omit.forEach((o) => { o.visible = false; });
    try {
      for (const [side, location] of porticos.entries()) {
        cube.position.fromArray(location);
        cube.update(renderer, scene);
        renderer.setRenderTarget(target);
        renderer.render(panorama, camera2D);
        renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
        renderer.setRenderTarget(null);
        patch.data.set(pixels);
        context.putImageData(patch, width * side, height * row);
      }
      if (renderer.getContext().getError()) throw Error('WebGL error at ' + hour);
      console.info('Captured', hour);
    } finally {
      omit.forEach((o) => { o.visible = true; });
      renderer.shadowMap.needsUpdate = old;
      renderer.setRenderTarget(null);
    }
    await new Promise(requestAnimationFrame);
  }
  cubemap.dispose();
  target.dispose();
  panorama.material.dispose();
  panorama.geometry.dispose();
  return canvas.toDataURL('image/png').split(',')[1];
}
