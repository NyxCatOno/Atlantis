import { releaseStaticPixels } from './textureBudget.js';
import { fireVisibility } from './fireShadows.js';
import caustics from './caustics.js';
import refraction from './refraction.js';
import * as THREE from 'three';
import { surfaceGrid, shoreMap, seaEdge, swell, littoral, lagoon } from './tide.js';
import { Water } from 'three/addons/objects/Water.js';
import { wind, windSize } from './texturePixels.js';
import { takeTexture } from './textureBake.js';
import { spray, updateSpray } from './surf.js';
import impactField from './impactField.js';
import breakerVolume from './breakerVolume.js';
import waterDetail from './waterDetail.js';
import performanceWater from './performanceWater.js';

function mirrorSize(uniforms, quality, mobile) {
  const mirror = uniforms.mirrorSampler.value.renderTarget;
  const scale = quality?.mirror ?? 1;
  const max = mobile ? 640 : 1280;
  const width = Math.min(max, (quality?.planar == null ? 1280 : max) * scale) || 1;
  uniforms.mirrorsEnabled.value = scale > 0;
  if (mirror.width === width) return false;
  mirror.setSize(width, Math.max(1, width * .6));
  return true;
}

function windTexture() {
  const tex = new THREE.DataTexture(null, windSize, windSize);
  const pending = takeTexture('wind');
  if (pending) tex.image = pending;
  else tex.image.data = wind();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipMapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  releaseStaticPixels(tex);
  tex.needsUpdate = true;
  return tex;
}

export default function ocean(scene, sunDirection, mobile, nightLight, sky, sun) {
  const water = new Water(surfaceGrid(mobile), {
    textureWidth: mobile ? 640 : 1280, textureHeight: mobile ? 384 : 768,
    waterNormals: windTexture(), sunDirection, fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.receiveShadow = true;
  const mat = water.material;
  const grid = water.geometry;
  let simpleGrid;
  let simple;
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
  const direction = new THREE.Vector3();
  let droplets;
  let contacts;
  let surge;
  function createBreakers() {
    droplets = spray(mat.uniforms);
    contacts = impactField(droplets, mat.uniforms);
    surge = breakerVolume(scene, mat.uniforms);
    droplets.visible = false;
    scene.add(droplets);
  }
  // Mobile presets omit spray. Only allocate the simulation on an
  // explicit request, then let Reset release its GPU resources again.
  if (mobile) contacts = impactField(null, mat.uniforms);
  else createBreakers();
  const breakers = (camera) => (mobile && camera.userData.quality?.water == null
    ? 0 : waterDetail(camera));
  scene.add(water);
  const sea = {
    wake, vesselForms, wakeLimit, oars, berth, time: mat.uniforms.time,
    capillaries: mat.uniforms.normalSampler,
    light: { ...light.uniforms, keyPower },
    transmit(renderer, camera, seconds) {
      const detail = breakers(camera);
      contacts(renderer, camera, detail);
      surge?.(renderer, camera, water.visible, detail);
      if (water.visible) sky.draw(renderer, camera.userData.quality.percent);
      keyPower.value = Math.min(1, sun.intensity / 4.25);
      const { x,y,z } = camera.position;
      const atSpring = Math.abs(Math.abs(x)-135.5)<23 && y<42 && z>25 && z<133;
      light.update(renderer, seconds, atSpring || mat.uniforms.clarity.value > 0 || y < .31,
        camera.userData.quality.water);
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
      if (camera.userData.quality.performance) {
        simple ??= performanceWater(mat);
        simpleGrid ??= mobile ? grid : surfaceGrid(true);
        water.material = simple;
        water.geometry = simpleGrid;
      } else {
        water.material = mat;
        water.geometry = grid;
      }
      const { position } = camera;
      const { x, y, z } = position;
      const r = Math.hypot(x, z);
      // 低處由港岸與外城街區擋住水面時避免渲染不可見的第二座城。
      const outerInland = r > 1395 && r < 6310 && (z < 1310 || Math.abs(x) > 58);
      const inland = r < 201 || (r > 402 && r < 498) || (r > 802 && r < 998) || outerInland;
      const hall = Math.abs(x) < 19 && z > -62 && z < 22 && y < 68;
      // 進城方向由城門石基和路面遮擋。轉向水道時恢復鏡面。
      camera.getWorldDirection(direction);
      const towardPalace = z > 196 && z < 262 && y > 12 && y < 14.8
        && Math.abs(x) < 7 && direction.z < -.88 && camera.fov <= 66 && (z < 249 || Math.abs(x) < 4.5);
      const above = y > .3 && direction.y > Math.sin(THREE.MathUtils.degToRad(camera.fov) * .5 + .035);
      water.visible = y > .025 && !above && !towardPalace && !hall
        && (!(inland && y > 12 && y < 15.5) || Math.abs(x) < 9);
      water.material.transparent = y < .31;
      water.material.depthWrite = !water.material.transparent;
      // The mirror callback is skipped when the water is culled.
      if (camera.userData.quality?.mirror === 0) mirrorSize(mat.uniforms, camera.userData.quality, mobile);
      const detail = breakers(camera);
      if (!droplets && detail >= 50) createBreakers();
      if (droplets) updateSpray(droplets, camera, water.visible, detail);
      mat.uniforms.sprayActive.value = Boolean(droplets?.visible);
      pool.update(camera, water.visible);
    },
  };
  water.onBeforeRender = waterMirror(water, shore, mobile, sea);
  return sea;
}

export function waterMirror(water, shore, mobile, sea) {
  const renderMirror = water.onBeforeRender.bind(water);
  const { uniforms } = water.material;
  // 與 Three.js 相機保留相同精度，否則 Float32 捨入就會讓靜止鏡位每幀失效。
  const pose = new THREE.Matrix4();
  const projection = new THREE.Matrix4();
  const light = new THREE.Vector3();
  let lastTime = NaN;
  let lastFrame = NaN;
  let lastOffset;
  let lastVessel;
  let lastQuality;
  let lastPopulation;
  let lastRevision;
  let lastFov;
  let lastAspect;
  let lastZoom;
  return (renderer, root, camera) => {
    if (!camera.userData.quality?.performance) shore.update(camera.position);
    const { quality, population, settingsRevision } = camera.userData;
    if (mirrorSize(uniforms, quality, mobile)) lastTime = NaN;
    if (sea.occluded || !uniforms.mirrorsEnabled.value || camera.position.y >= 260) {
      uniforms.eye.value.copy(camera.position);
      lastTime = NaN;
      return;
    }
    // 靜止取樣與 4K 快門保留每個 TAA 相位。動畫前進時沿用同一組倒影投影與貼圖，
    // 仍以 15 Hz 更新船與燈影。日照跳時、回放或跟船快轉需立即更新。
    const time = uniforms.time.value;
    const sun = uniforms.sunDirection.value;
    const { passage } = sea;
    const sameSample = time === lastTime && projection.equals(camera.projectionMatrix);
    // 狹窄航道的兩岸和拱門在水中形成高對比邊線，每個取樣都需要當下的投影。
    const { x, z } = camera.position;
    const canal = z > 1300 && z < 6391 && Math.abs(x) < 52;
    const advancing = !canal && time > lastFrame
      && Math.floor(15 * time) === Math.floor(15 * lastTime);
    lastFrame = time;
    if ((sameSample || advancing)
      && lastOffset === passage?.offset && lastVessel === passage?.aboard
      && lastQuality === quality?.percent && lastPopulation === population
      && lastRevision === settingsRevision
      && lastFov === camera.fov && lastAspect === camera.aspect && lastZoom === camera.zoom
      && pose.equals(camera.matrixWorld)
      && light.distanceToSquared(sun) <= (advancing ? .0018 ** 2 : 0)) return;
    lastTime = NaN;
    const draw = () => renderMirror(renderer, root, camera);
    const { hiZ } = root.userData;
    root.userData.withSilhouettes(hiZ?.reflectedDraw ? () => hiZ.reflectedDraw(draw) : draw, 'sea');
    lastTime = time;
    lastOffset = passage?.offset;
    lastVessel = passage?.aboard;
    lastQuality = quality?.percent;
    lastPopulation = population;
    lastRevision = settingsRevision;
    lastFov = camera.fov;
    lastAspect = camera.aspect;
    lastZoom = camera.zoom;
    pose.copy(camera.matrixWorld);
    projection.copy(camera.projectionMatrix);
    light.copy(sun);
  };
}
