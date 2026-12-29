import nightFires from './nightFires.js';
import footings from './footings.js';
import secondaryView from './secondaryView.js';
import templeFloor from './templeFloor.js';
import templeCeiling from './templeCeiling.js';
import audience from './spectators.js';
import { citizens } from './citizens.js';
import { shoals } from './shoals.js';
import fleet from './fleet.js';
import { carriages } from './carriages.js';
import { drapery, procession } from './nereids.js';
import createView from './render.js';
import royalGardens from './royalGardens.js';
import { loadMaterials } from './materials.js';
import createBuilder from './builder.js';
import { buildLand, buildLandscape } from './land.js';
import { buildPalace } from './palace.js';
import { buildCity } from './city.js';
import { buildBridges } from './bridges.js';
import { poseidon, sculpture } from './poseidon.js';
import { createWalk } from './walking.js';
import footpaths from './footpaths.js';
import prepareControls from './controls.js';
import firstFrame from './firstFrame.js';
import { texturesReady } from './sceneTextures.js';
import staticCache from './staticCache.js';
import { prepareTextures } from './textureBake.js';
import { crownInputs } from './outerCrown.js';
import { paintSlip } from './marketCraft.js';

const canvas = document.querySelector('#world');
const loading = document.querySelector('#status');
const bar = loading.querySelector('.track div');
const caption = loading.querySelector('span');
const retry = loading.querySelector('button');
const track = bar.parentElement;

function progress(percent, message) {
  if (!retry.hidden) return;
  if (message) caption.textContent = message;
  bar.style.width = `${percent}%`;
  track.setAttribute('aria-valuenow', Math.round(percent));
}

function fail(message) {
  if (!retry.hidden) return;
  canvas.inert = true;
  canvas.setAttribute('aria-busy', 'false');
  document.getElementById('hud').hidden = true;
  loading.hidden = false;
  track.hidden = true;
  caption.textContent = message;
  retry.hidden = false;
  retry.onclick = () => window.location.reload();
}

async function boot() {
  const gl = canvas.getContext('webgl2', {
    powerPreference: 'high-performance',
    alpha: false,
    antialias: false,
    stencil: false,
  });
  if (!gl) {
    fail('WebGL 2 is unavailable. Enable hardware acceleration in your browser.');
    return;
  }
  canvas.addEventListener('webglcontextlost', () => fail('Graphics interrupted. Reload the scene.'));
  const cache = typeof Worker === 'undefined' ? null : staticCache();
  const baking = prepareTextures(crownInputs, paintSlip, cache);
  const view = createView(canvas, gl);
  const { scene, sky } = view;
  let loaded = 0;
  progress(5, 'Loading materials and sky');
  const [mats, statue, figures] = await Promise.all([
    loadMaterials(view.cover.uniforms, (total) => {
      loaded += 1;
      progress(5 + loaded * 58 / total);
    }, view.renderer),
    sculpture(),
    drapery(),
    sky,
    baking,
  ]);
  progress(67, 'Building the city');
  await new Promise(requestAnimationFrame);
  const b = createBuilder(scene, mats);
  buildLand(b);
  buildPalace(b);
  buildCity(b);
  buildBridges(b);
  buildLandscape(b, cache);
  if (cache) cache.saved = null;
  const flowers = royalGardens(b);
  if (flowers) view.motion.push(flowers);
  poseidon(b, statue);
  templeFloor(b);
  templeCeiling(b);
  procession(b, figures);
  b.flush();
  scene.add(footings(b.batches));
  view.motion.push(nightFires(scene, b, view.renderer, view.cover.uniforms));
  progress(78, 'Preparing people and vessels');
  await new Promise(requestAnimationFrame);
  const walk = createWalk(b.batches, scene);
  const actors = footpaths(walk, Math.floor(Math.random() * 1e9));
  const pedestrians = await citizens(scene, actors, walk);
  view.motion.push(pedestrians, audience(scene, pedestrians.crowd), fleet(scene, view.sea),
    carriages(scene), shoals(view.underwater));
  secondaryView(scene);
  progress(87, 'Finishing scene textures');
  await texturesReady();
  if (gl.isContextLost() || !retry.hidden) return;
  const enter = prepareControls(view, walk);
  await firstFrame(view, progress);
  if (gl.isContextLost() || !retry.hidden) return;
  canvas.setAttribute('aria-busy', 'false');
  enter();
  loading.hidden = true;
  // 初次進場和失敗重試不等待序列化或磁碟寫入。
  if (cache?.draft) {
    const save = () => cache.save();
    if (window.requestIdleCallback) window.requestIdleCallback(save, { timeout: 500 });
    else setTimeout(save, 0);
  }
}

boot().catch((error) => {
  console.error(error);
  fail('Could not load the scene. Open the local preview and reload.');
});
