import { fireVisibility } from './fireShadows.js';
import caustics from './caustics.js';
import refraction from './refraction.js';
import * as THREE from 'three';
import { surfaceGrid, shoreMap, seaEdge, swell, littoral, lagoon } from './tide.js';
import { Water } from 'three/addons/objects/Water.js';
import { seeded } from './builder.js';
import spindrift from './spindrift.js';
import { spray, updateSpray } from './surf.js';
import impactField from './impactField.js';
import breakerVolume from './breakerVolume.js';

// Periodic wind spectrum. Each wave is an integer number of cycles across the tile.
function wind() {
  const size = 512;
  const data = new Uint8Array(size * size * 4);
  const dx = new Float32Array(size * size);
  const dz = new Float32Array(size * size);
  const rnd = seeded(386);
  const sin = Array.from({ length: size }, (_, i) => Math.sin(2 * Math.PI * i / size));
  for (let wave = 0; wave < 82; wave += 1) {
    const waveNumber = Math.round(3 + Math.pow(rnd(), 2) * 93);
    const phase = Math.floor(rnd() * size);
    const direction = rnd() * 2.3 - 1.45;
    const x = Math.round(Math.cos(direction) * waveNumber);
    const z = Math.round(Math.sin(direction) * waveNumber);
    const amp = (.25 + (rnd() * .75)) / Math.pow(waveNumber, .19);
    for (let j = 0; j < size; j += 1) {
      let s = phase + (z * j);
      for (let i = 0; i < size; i += 1) {
        const k = j * size + i;
        const v = sin[s & (size - 1)] * amp;
        dx[k] += v * x / waveNumber;
        dz[k] += v * z / waveNumber;
        s += x;
      }
    }
  }
  for (let i = 0; i < dx.length; i += 1) {
    const n = 126 / Math.hypot(dx[i], dz[i], 5);
    data[4 * i] = 128 + dx[i] * n;
    data[4 * i + 1] = 128 + dz[i] * n;
    data[4 * i + 2] = 128 + 5 * n;
  }
  spindrift(data, size, seeded(712));
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipMapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export default function ocean(scene, sunDirection, mobile, nightLight, sky, sun) {
  const water = new Water(surfaceGrid(mobile), {
    textureWidth: mobile ? 640 : 1280, textureHeight: mobile ? 384 : 768,
    waterNormals: wind(), sunDirection, fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.receiveShadow = true;
  const mat = water.material;
  const shore = shoreMap(scene, mobile);
  const wake = Array.from({ length: 8 }, () => new THREE.Vector4(9e4, 9e4, 0, 1));
  const vesselForms = wake.map(() => new THREE.Vector4());
  const oars = Array.from({ length: 2 * wake.length }, () => new THREE.Vector4());
  const berth = new THREE.Vector4(9e4, 9e4, 0, 1);
  const wakeLimit = { value: 390 };
  const keyPower = { value: 0 };
  Object.assign(mat.uniforms, {
    nightLight, mirrorsEnabled: { value: true }, sprayActive: { value: false },
    distantSky: { value: sky.texture },
    sunColor: { value: sun.color }, keyPower,
    shoreOrigin: { value: shore.center },
    vessels: { value: wake },
    vesselForms: { value: vesselForms },
    oarLines: { value: oars },
    berth: { value: berth },
    wakeLimit,
    shoreTex: { value: shore.tex },
    seaEdge: { value: null },
  });
  mat.vertexShader = mat.vertexShader.replace(/void main\(\) {[\s\S]*?(?=gl_Position)/, swell);
  mat.fragmentShader = fireVisibility + littoral + mat.fragmentShader.replace(
    /vec4 noise = getNoise[\s\S]*?gl_FragColor = vec4\( outgoingLight, alpha \);/, lagoon,
  );
  const light = caustics(mobile, { value: sunDirection }, nightLight);
  const pool = refraction(scene, mobile, mat.uniforms, light.uniforms);
  const renderMirror = water.onBeforeRender.bind(water);
  const direction = new THREE.Vector3();
  let previous = '';
  // 船、行人與車馬會經過鏡面，固定視角也要更新。
  water.onBeforeRender = (renderer, root, camera) => {
    shore.update(camera.position);
    const scale = camera.userData.quality?.mirror ?? 1;
    mat.uniforms.mirrorsEnabled.value = scale > 0;
    const mirror = mat.uniforms.mirrorSampler.value.renderTarget;
    const width = Math.min(mobile ? 640 : 1280, 1280 * scale);
    mirror.setSize(width || 1, width * .6 || 1);
    if (!scale || camera.position.y >= 260) {
      mat.uniforms.eye.value.copy(camera.position);
      previous = '';
      return;
    }
    const pose = [width, camera.userData.quality?.percent, camera.matrixWorld.elements.join(), camera.aspect, camera.fov, sunDirection.x,
      camera.userData.population, Math.floor(15 * mat.uniforms.time.value)].join('/');
    if (pose !== previous) {
      root.userData.withSilhouettes(() => renderMirror(renderer, root, camera), 'sea');
      previous = pose;
    }
  };
  const droplets = mobile ? null : spray(mat.uniforms);
  const contacts = impactField(droplets, mat.uniforms);
  const surge = mobile ? null : breakerVolume(scene, mat.uniforms);
  if (droplets) {
    droplets.visible = false;
    scene.add(droplets);
  }
  scene.add(water);
  return {
    wake, vesselForms, wakeLimit, oars, berth, time: mat.uniforms.time,
    capillaries: mat.uniforms.normalSampler,
    light: { ...light.uniforms, keyPower },
    transmit(renderer, camera, seconds) {
      contacts(renderer, camera);
      surge?.(renderer, camera, water.visible);
      if (water.visible) sky.draw(renderer, camera.userData.quality.percent);
      keyPower.value = Math.min(1, sun.intensity / 4.25);
      const { x,y,z } = camera.position;
      const atSpring = Math.abs(Math.abs(x)-135.5)<23 && y<42 && z>25 && z<133;
      light.update(renderer,seconds,atSpring || mat.uniforms.clarity.value > 0 || y < .31);
      pool.draw(renderer,camera,seconds);
    },
    prepare() {
      shore.prepare();
      pool.prepare();
      const { cityGlow, harborFire } = scene.userData;
      if (cityGlow && harborFire) Object.assign(mat.uniforms, cityGlow.uniforms, harborFire);
      mat.uniforms.seaEdge.value = seaEdge(scene.getObjectByName('coastal plain')?.geometry);
    },
    update(camera) {
      const { position } = camera;
      const { x, y, z } = position;
      const r = Math.hypot(x, z);
      // 低處由港岸擋住水面時避免渲染不可見的第二座城。
      const inland = r < 201 || (r > 402 && r < 498) || (r > 802 && r < 998);
      const hall = Math.abs(x) < 19 && z > -62 && z < 22 && y < 68;
      // 進城方向由城門石基和路面遮擋。轉向水道時恢復鏡面。
      camera.getWorldDirection(direction);
      const towardPalace = z > 196 && z < 262 && y > 12 && y < 14.8
        && Math.abs(x) < 7 && direction.z < -.88 && camera.fov <= 66 && (z < 249 || Math.abs(x) < 4.5);
      const above = y > .3 && direction.y > Math.sin(THREE.MathUtils.degToRad(camera.fov) * .5 + .035);
      water.visible = y > .025 && !above && !towardPalace && !hall
        && (!(inland && y > 12 && y < 15.5) || Math.abs(x) < 9);
      mat.transparent = y < .31;
      mat.depthWrite = !mat.transparent;
      if (droplets) updateSpray(droplets, camera, water.visible);
      mat.uniforms.sprayActive.value = Boolean(droplets?.visible);
      pool.update(camera, water.visible);
    },
  };
}
