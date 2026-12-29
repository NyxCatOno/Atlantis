import { releaseStaticPixels, setTextureBudget } from './textureBudget.js';
import { initialQuality, qualityBudget } from './quality.js';
import { shedShade } from './seafront.js';
import { probeFrame } from './portico.js';
import { photoSize } from './photograph.js';
import Afterglow from './afterglow.js';
import dayClock from './day.js';
import dayShadows from './dayShadows.js';
import celestial from './celestial.js';
import sanctuary from './sanctuary.js';
import immersion from './immersion.js';
import { radiance } from './radiance.js';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import airColumn from './airColumn.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from 'n8ao';
import { grade, airUniforms, cloudAtlas } from './atmosphere.js';
import visibility from './visibility.js';
import inspection from './focus.js';
import { frameHistory } from './temporal.js';
import createHiZ from './occlusionHiZ.js';
import Haze from './haze.js';
import reflection from './reflection.js';
import skylight from './skylight.js';
import ocean from './sea.js';


// 固定機位時以八個亞像素位置取樣，移動時另行檢驗上一幀深度。
const offsets = [[1, -3], [-1, 3], [5, 1], [-3, -5], [-5, 5], [-7, -1], [3, 7], [7, -7]];

export default function createView(canvas, context) {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const budget = qualityBudget(initialQuality(window), mobile);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    powerPreference: 'high-performance',
    alpha: false,
    antialias: false,
    stencil: false,
  });
  renderer.setClearColor(0x172626);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  const camera = new THREE.PerspectiveCamera(55, 1, .19, 14500);
  camera.userData.quality = budget;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x95b6d5, .000164);
  const sun = new THREE.DirectionalLight(0xffe3bd, 3.65);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(budget.shadow);
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 5200;
  sun.shadow.bias = -.000007;
  sun.shadow.normalBias = .055;
  const skyLight = new THREE.HemisphereLight(0xd1e6ff, 0xffdab1, .79);
  scene.add(sun, sun.target, skyLight);
  const clock = dayClock();
  const clouds = cloudAtlas();
  const skyObjects = celestial(scene, clouds);
  const sunDirection = clock.cycle.sun.clone();
  const nightLight = { value: 0 };
  const cover = skylight(renderer, scene, mobile);
  const floorMirror = reflection(renderer, scene, mobile);
  Object.assign(cover.uniforms, floorMirror.uniforms, { nightLight, silverTime: { value: 0 } });
  const sea = ocean(scene, sunDirection, mobile, nightLight, skyObjects.field, sun);
  Object.assign(cover.uniforms, sea.light, { tidalClock: sea.time, capillaries: sea.capillaries });
  const captureHall = sanctuary(scene, renderer, cover, sea.time, mobile);
  const environment = new HDRLoader().loadAsync('./textures/sky.hdr').then((texture) => {
    releaseStaticPixels(texture);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = texture;
    scene.environment = texture;
  });

  const sky = Promise.all([environment, radiance(cover.uniforms)]);
  const composer = new EffectComposer(renderer);
  const hiZ = createHiZ(renderer, scene, camera);
  const ao = new N8AOPass(scene, camera, innerWidth, innerHeight);
  scene.userData.isBeautyTarget = (target) => target === ao.beautyRenderTarget;
  ao.autoDetectTransparency = false;
  ao.configuration.autoRenderBeauty = false;
  ao.configuration.transparencyAware = false;
  ao.configuration.halfRes = true;
  ao.configuration.gammaCorrection = false;
  ao.configuration.aoSamples = budget.ao;
  ao.configuration.denoiseSamples = 6;
  ao.configuration.intensity = 3.9;
  ao.configuration.distanceFalloff = 1.25;
  ao.configuration.color = new THREE.Color(0x24170f);
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 256), .185, .75, .92);
  const fxaa = new ShaderPass({
    ...FXAAShader,
    uniforms: {
      ...FXAAShader.uniforms,
      history: { value: null },
      retention: { value: 0 },
      shutter: { value: 0 },
      nightLight: { value: 0 },
      viewDepth: { value: null },
      eyeToWorld: { value: null },
      inverseProjection: { value: null },
    },
    fragmentShader: airUniforms + FXAAShader.fragmentShader.replace(
      'gl_FragColor = ApplyFXAA( tDiffuse, resolution.xy, vUv );', grade,
    ),
  });
  const temporal = frameHistory();
  Object.assign(fxaa.uniforms, temporal.uniforms);
  fxaa.uniforms.nightLight = nightLight;
  fxaa.uniforms.eyeToWorld.value = camera.matrixWorld;
  fxaa.uniforms.inverseProjection.value = camera.projectionMatrixInverse;
  composer.addPass(ao);
  composer.addPass(new Afterglow(scene, camera, ao));
  const haze = new Haze(ao, sun, sunDirection, camera, mobile, nightLight, skyObjects.field);
  haze.setHistory(temporal.uniforms);
  composer.addPass(haze);
  const dive = immersion(scene, camera, sunDirection, sea, ao, nightLight, mobile);
  composer.addPass(dive.pass);
  const motion = [];
  const focus = inspection(camera, ao);
  composer.addPass(focus);
  bloom.enabled = budget.percent > 0;
  composer.addPass(bloom);
  composer.addPass(airColumn(fxaa.uniforms, clouds, skyObjects.field, clock.cycle.sun));
  // 雙歷史緩衝交替承接 FXAA/TAA 輸出並以硬體 blit 呈現，省去 SavePass 與 CopyShader 兩次全螢幕繪製。
  const history = [
    new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }),
    new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }),
  ];
  let historySlot = 0;
  const renderFxaa = fxaa.render.bind(fxaa);
  fxaa.needsSwap = false;
  fxaa.render = (r, writeBuffer, readBuffer) => {
    const srcHistory = history[historySlot];
    const dstHistory = history[1 - historySlot];
    fxaa.uniforms.history.value = srcHistory.texture;
    const toScreen = fxaa.renderToScreen;
    fxaa.renderToScreen = false;
    renderFxaa(r, dstHistory, readBuffer);
    fxaa.renderToScreen = toScreen;
    const gl = r.getContext();
    const fbo = r.properties.get(dstHistory)?.__webglFramebuffer;
    if (toScreen && fbo && gl.blitFramebuffer) {
      const w = dstHistory.width;
      const h = dstHistory.height;
      r.setScissorTest(false);
      r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
      r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      r.state.bindFramebuffer(gl.FRAMEBUFFER, null);
      r.setRenderTarget(null);
    }
    historySlot = 1 - historySlot;
  };
  composer.addPass(fxaa);

  function setQuality(percent) {
    if (percent === budget.percent) return;
    Object.assign(budget, qualityBudget(percent, mobile));
    setTextureBudget(budget);
    if (sun.shadow.mapSize.x !== budget.shadow) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.setScalar(budget.shadow);
      renderer.shadowMap.needsUpdate = true;
    }
    ao.configuration.aoSamples = budget.ao;
    bloom.enabled = budget.percent > 0;
    resize();
  }

  let previousView = '';
  let samples = 0;
  let scale = 1;
  function resize(multiplier = scale) {
    scale = multiplier;
    const w = innerWidth;
    const h = innerHeight;
    const ratio = Math.min(devicePixelRatio * budget.scale, Math.sqrt(budget.pixels / (w * h))) * scale;
    const px = Math.max(2, Math.round(w * ratio / 2) * 2);
    const py = Math.max(2, Math.round(h * ratio / 2) * 2);
    setResolution(px, py);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function setResolution(px, py) {
    temporal.reset();
    renderer.setSize(px, py, false);
    composer.setSize(px, py);
    history[0].setSize(px, py);
    history[1].setSize(px, py);
    bloom.setSize(Math.ceil(px / 2), Math.ceil(py / 2));
    previousView = '';
    fxaa.uniforms.resolution.value.set(1 / px, 1 / py);
  }
  resize();
  addEventListener('resize', () => resize());
  // 外海上空的日照與漫射天光分開處理。太陽壓低時天光偏暖，
  // 升高後陰面仍接到蔚藍天頂，背光石階不會與正面同樣泛黃。
  const highSun = new THREE.Color(0xfff5e8);
  const clearSky = new THREE.Color(0xadceff);
  const dryEarth = new THREE.Color(0xe7d3be);
  const amber = new THREE.Color(0xff9e50);
  const twilight = new THREE.Color(0xc5988d);
  const moonlight = new THREE.Color(0xb1cbf4);
  const shade = new THREE.Color(0x88a5ce);
  const dark = new THREE.Color(0x22354b);
  const warmFog = new THREE.Color(0x776b70);
  const groundNight = new THREE.Color(0x53647b);
  function illuminate(cycle) {
    const { night, daylight: day, dusk, sun: solar, moon } = cycle;
    const strength = THREE.MathUtils.smoothstep(solar.y, -.027, .197);
    nightLight.value = night;
    cover.uniforms.duskLayer.value = dusk;
    cover.uniforms.silverTime.value = probeFrame(cycle.hour);
    sunDirection.copy(solar.y > -.027 ? solar : moon);
    sunDirection.y = Math.max(.036, sunDirection.y);
    sunDirection.normalize();
    scene.backgroundRotation.y = .626 - Math.atan2(sunDirection.z, sunDirection.x);
    scene.environmentRotation.copy(scene.backgroundRotation);
    const clarity = THREE.MathUtils.smoothstep(solar.y, .14, .62);
    sun.color.setHex(0xffebd1).lerp(highSun, clarity).lerp(amber, dusk).lerp(moonlight, night);
    const moonHigh = THREE.MathUtils.smoothstep(moon.y, -.02, .49);
    sun.intensity = (3.88 + .45 * dusk + .43 * clarity) * strength
      + night * (.226 + .18 * moonHigh) * THREE.MathUtils.smoothstep(moon.y, -.02, .26);
    skyLight.color.setHex(0xc0dfff).lerp(clearSky, clarity).lerp(twilight, dusk * .68).lerp(shade, night);
    skyLight.groundColor.setHex(0xffdfbd).lerp(dryEarth, clarity).lerp(groundNight, night);
    skyLight.intensity = .247 + .542 * day + .12 * dusk + .093 * night - .069 * clarity;
    scene.environmentIntensity = .022 + .363 * day + .016 * night - .068 * clarity;
    scene.backgroundIntensity = .033 + 1.387 * day;
    scene.fog.color.setHex(0x95b6d5).lerp(warmFog, dusk).lerp(dark, night);
    bloom.strength = .135 + .034 * dusk + .089 * night - .049 * clarity;
    bloom.threshold = .92 - .08 * night;
    haze.lightStrength = strength * (1 - .79 * THREE.MathUtils.smoothstep(dusk, 0, .74));
    skyObjects.update(sea.time.value, cycle);
  }

  let update;
  let solar;
  let exteriorObjects;
  const exteriorSaved = [];
  // 只接收固定的實例網格。深度和主材質沿用相同的矩陣乘法順序，
  // 無須按頂點色、霧、陰影及貼圖等不影響深度的選項分別編譯。
  const depthPassMat = new THREE.RawShaderMaterial({
    colorWrite: false,
    vertexShader: `precision highp float;
      attribute vec3 position;
      attribute mat4 instanceMatrix;
      uniform mat4 modelViewMatrix, projectionMatrix;
      void main() {
        vec4 mvPosition = instanceMatrix * vec4(position, 1.);
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: 'precision highp float; void main() { gl_FragColor = vec4(0.); }',
  });
  depthPassMat.customProgramCacheKey = () => 'static-instance-depth';
  const depthLayer = 6;
  const defaultObjBeforeRender = THREE.Object3D.prototype.onBeforeRender;
  const defaultMatBeforeRender = THREE.Material.prototype.onBeforeRender;
  function isZPrepassMesh(o) {
    if (!o.isInstancedMesh || !o.userData.staticBatch || o.parent !== scene
      || o.isSkinnedMesh || o.customDepthMaterial || o.userData.dynamic || o.morphTexture) return false;
    const { detailDistance } = o.geometry.userData;
    if (o.userData.smallDetail || (detailDistance > 0 && detailDistance <= 95)) return false;
    const radius = o.boundingSphere?.radius;
    if (radius >= 0 && radius < .45) return false;
    const m = o.material;
    return Boolean(
      m && !Array.isArray(m) && m.userData.zPrepass === true
      && !m.transparent && !m.alphaHash && !m.displacementMap && !(m.alphaTest > 0) && !m.polygonOffset
      && m.side === THREE.FrontSide && m.depthTest && m.depthWrite && m.depthFunc === THREE.LessEqualDepth
      && !m.defines?.SUBMERGED_RECEIVER
      && o.onBeforeRender === defaultObjBeforeRender
      && m.onBeforeRender === defaultMatBeforeRender,
    );
  }
  function renderBeauty() {
    renderer.setRenderTarget(ao.beautyRenderTarget);
    // 高空過繪很少，直接輸出同一份色彩與深度。水下仍由折射通道處理。
    if (camera.position.y < .16 || camera.position.y > 100) {
      renderer.render(scene, camera);
      return;
    }
    const background = scene.background;
    const { autoClear } = renderer;
    const { needsUpdate } = renderer.shadowMap;
    const { mask } = camera.layers;
    try {
      camera.layers.set(depthLayer);
      scene.background = null;
      renderer.autoClear = true;
      renderer.shadowMap.needsUpdate = false;
      scene.overrideMaterial = depthPassMat;
      renderer.render(scene, camera);
      hiZ.capture(ao.beautyRenderTarget);
    } finally {
      camera.layers.mask = mask;
      scene.overrideMaterial = null;
      scene.background = background;
      renderer.autoClear = autoClear;
      renderer.shadowMap.needsUpdate = needsUpdate;
    }
    try {
      renderer.autoClear = false;
      renderer.render(scene, camera);
    } finally {
      renderer.autoClear = autoClear;
    }
  }
  function render(delta, elapsed = delta, exposure = -1) {
    if (!update) {
      floorMirror.prepare();
      sea.prepare();
      solar = dayShadows(renderer, scene, sun, mobile);
      update = visibility(scene, sea.time);
      const exteriorNames = new Set([
        'coastal plain', '環港船隊', 'Θεαταί', 'carriages', '窗後油燈', '門樓與神殿銅盞',
      ]);
      exteriorObjects = [];
      scene.traverse((obj) => {
        // 第 6 層只供深度預通使用。保留原有主視圖與折射層，後續新建動態物件不加入。
        if (obj.layers.isEnabled(0) && isZPrepassMesh(obj)) obj.layers.enable(depthLayer);
        if (exteriorNames.has(obj.name)) exteriorObjects.push(obj);
      });
    }
    const cycle = clock.advance(elapsed);
    cycle.population = camera.userData.population ?? 1;
    sea.time.value += delta;
    illuminate(cycle);
    // The near canopy tests the current view frustum before the first draw.
    // A jump down from the aerial view can change the near plane by 12 m.
    const { x, y, z } = camera.position;
    camera.near = Math.max(y < .68 ? .045 : .16, Math.min(12, (y - 85) * .04));
    camera.updateProjectionMatrix();
    solar.advance(camera, sunDirection);
    if (scene.userData.lampTime) scene.userData.lampTime.value = sea.time.value;
    update(camera.position, camera.fov, budget.percent, camera, sunDirection, !renderer.shadowMap.needsUpdate);
    const sealed = Boolean(scene.userData.templeSealed);
    sea.update(camera);
    dive.refresh(sun, solar.uniforms);
    for (const advance of motion) advance(camera, sea.time.value, cycle);
    // 自外廊走入殿內會跨越幾級亮度，沿入口緩慢調整曝光。
    const underRoof = (1 - THREE.MathUtils.smoothstep(Math.abs(x), 13, 23))
      * (1 - THREE.MathUtils.smoothstep(Math.abs(z + 21), 32, 48))
      * THREE.MathUtils.smoothstep(y, 49, 51)
      * (1 - THREE.MathUtils.smoothstep(y, 67, 72));
    const outdoor = (1 - underRoof) * THREE.MathUtils.smoothstep(y, 0, 8);
    renderer.toneMappingExposure = 1.008 + .417 * underRoof
      + outdoor * (.18 * cycle.night - .086 * cycle.dusk)
      + shedShade(camera.position) * (.22 + 1.18 * cycle.night);
    scene.userData.updateCity(camera.position, budget.percent, camera, sealed);
    cover.refresh(camera.position);
    scene.fog.density = (.000151 - .000109 * THREE.MathUtils.smoothstep(y, 34, 425))
      * (1 - .127 * cycle.dusk + .35 * cycle.night);
    // 視錐完全在殿內且背離門廊時，暫時略過殿外平原、船隊、車馬與街燈，轉向門廊立即恢復。
    exteriorSaved.length = 0;
    const sealedNight = sealed && cycle.night > .92;
    const savedSunIntensity = sun.intensity;
    if (sealedNight) {
      // 深夜封閉神殿內部無月光直射，關掉直射光源強度以跳過日影繪製與陰影取樣，同時共用原著色器。
      sun.intensity = 0;
    }
    if (sealed) {
      for (let i = 0; i < exteriorObjects.length; i += 1) {
        const obj = exteriorObjects[i];
        if (obj.visible) {
          exteriorSaved.push(obj);
          obj.visible = false;
        }
      }
    }
    try {
      scene.userData.withSilhouettes(() => {
        if (!sealedNight) solar.draw(camera, sunDirection);
        scene.userData.fireShadows?.(camera, cycle);
      });
      sea.transmit(renderer, camera, sea.time.value);
      const keyView = `${x},${y},${z},${camera.rotation.x},${camera.rotation.y},${camera.fov},${cycle.population},${budget.percent}`;
      floorMirror.refresh(camera, `${keyView},${sunDirection.x},${camera.aspect}`);
      const moving = previousView !== keyView;
      temporal.begin(camera, ao, sunDirection, moving, exposure < 0 && !mobile && y > 1.1
        && y < 114 && budget.percent >= 50 && !camera.userData.portrait && !camera.userData.clean);
      if (moving) samples = 0;
      previousView = keyView;
      const still = exposure >= 0;
      if (still || samples > 0) {
        const [dx, dy] = offsets[still ? exposure : (samples - 1) % offsets.length];
        camera.projectionMatrix.elements[8] += dx / (canvas.width * 8);
        camera.projectionMatrix.elements[9] += dy / (canvas.height * 8);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
      // 在人臉距離縮小遮蔽取樣半徑。城市尺度的半徑會把身後牆面投到頸部。
      const close = camera.userData.portrait ?? 0;
      fxaa.uniforms.shutter.value = Number(still);
      fxaa.uniforms.retention.value = still ? exposure / (exposure + 1)
        : Math.min(.875 - .54 * close, samples / (samples + 1));
      samples += 1;
      const radiusAO = THREE.MathUtils.clamp((y - 48) * .067, 1.36, 22);
      ao.configuration.aoRadius = THREE.MathUtils.lerp(radiusAO, .056, close);
      const openAir = THREE.MathUtils.smoothstep(y, 70, 1270);
      ao.configuration.intensity = THREE.MathUtils.lerp(3.12 - .84 * openAir, 1.46, close);
      // The same pass handles short-range contact and reflected light after sunset.
      haze.enabled = budget.percent >= 50 && y >= .16 && y < 119 && !mobile;
      if (haze.enabled || y > 34) skyObjects.field.draw(renderer, budget.percent);
      const aperture = Math.max(camera.userData.zoom || 0, close);
      const framing = still || camera.userData.clean;
      focus.enabled = (still || budget.percent > 0) && (aperture > .02 || (framing && y < 100));
      focus.uniforms.photographic.value = Number(framing);
      focus.uniforms.aperture.value = aperture;
      const phase = Math.max(0, exposure);
      focus.uniforms.iris.value.set(phase * Math.PI * .75, phase * .625, still ? 25 : 15);
      focus.uniforms.aspect.value = camera.aspect;
      focus.uniforms.projectionInv.value = camera.projectionMatrixInverse;
      focus.uniforms.surfaceDepth.value = ao.beautyRenderTarget.depthTexture;
      fxaa.uniforms.viewDepth.value = ao.beautyRenderTarget.depthTexture;
      hiZ.render(ao.beautyRenderTarget, exposure, sunDirection, renderBeauty);
      composer.render(delta);
      temporal.finish(camera);
    } finally {
      if (sealedNight) {
        sun.intensity = savedSunIntensity;
      }
      for (let i = 0; i < exteriorSaved.length; i += 1) exteriorSaved[i].visible = true;
    }
    // 首次取得殿內反射時，下一幀不再疊入尚無反光的畫面。
    if (captureHall(camera.position)) previousView = '';
  }
  // 以相同姿態、日照、波相和骨架，覆蓋一個像素內八個位置。輸出只取 WebGL 畫布。
  async function photograph() {
    const gl = renderer.getContext();
    const limit = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const small = budget.percent < 50 || mobile || navigator.deviceMemory <= 4;
    const [width, height] = photoSize(innerWidth, innerHeight, small, limit);
    let interrupted = false;
    const interrupt = () => { interrupted = true; };
    window.addEventListener('resize', interrupt);
    try {
      setResolution(width, height);
      for (let i = 0; i < offsets.length; i += 1) {
        await new Promise(requestAnimationFrame);
        if (interrupted || gl.isContextLost()) throw new Error('Exposure interrupted');
        render(0, 0, i);
      }
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Frame capture failed');
      return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    } finally {
      window.removeEventListener('resize', interrupt);
      resize();
      if (!gl.isContextLost()) render(0);
    }
  }
  return { renderer, scene, camera, setQuality, sky, motion, sea, clock, underwater: dive.root, render, resize, cover, photograph };
}
