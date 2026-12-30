import voyageControl from './voyageControl.js';
import viewSearch from './viewSearch.js';
import { active } from './activity.js';
import { landscapeHeight, flightFloor } from './flight.js';
import { savePhoto } from './photograph.js';
import populationControl from './populationControl.js';
import { frameRateFor, nextFrameTime } from './renderMode.js';
import { resolvePopulation } from './advancedSettings.js';
import { sculptureView } from './nereids.js';
import { basin, quayLimits, swimFloor, swimRoom, swimStep } from './navigation.js';
import * as THREE from 'three';
import { places, landing, walkStep } from './places.js';

const get = (id) => document.getElementById(id);
const { clamp, damp } = THREE.MathUtils;
const label = (n) => String(n + 1).padStart(2, '0');
const movement = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'KeyZ', 'ShiftLeft', 'ShiftRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

export default function prepareControls(view, walk) {
  const { camera, render, clock } = view;
  const canvas = get('world');
  const hud = get('hud');
  const fps = get('fps');
  let intervalStart = 0;
  let frameCount = 0;
  let frameRate = 0;
  // 只計算真正提交的畫面。靜止且偏好減少動態時，不為顯示數字而重新畫城。
  function meter(now, rendered = false) {
    const hidden = !camera.userData.settings?.fps || hud.hidden || takingPhoto;
    if (hidden) {
      if (!fps.hidden) fps.hidden = true;
      intervalStart = 0;
      return;
    }
    if (!intervalStart) {
      intervalStart = now;
      frameCount = 0;
      frameRate = 0;
      fps.hidden = false;
    }
    if (rendered) frameCount += 1;
    const duration = now - intervalStart;
    if (duration >= 600) {
      frameRate = Math.round(frameCount * 1000 / duration);
      intervalStart = now;
      frameCount = 0;
    }
    const value = `${frameRate} FPS · ${canvas.width} × ${canvas.height}`;
    if (fps.textContent !== value) fps.textContent = value;
  }
  const menu = get('menu');
  const dialog = document.querySelector('dialog');
  const still = get('still');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const position = camera.position;
  const terrain = landscapeHeight(view.scene.getObjectByName('coastal plain').geometry);
  const velocity = new THREE.Vector3();
  const target = new THREE.Vector3();
  const keys = new Set();
  const stick = new THREE.Vector2();
  let index = 0;
  let statue = 1;
  let walking = false;
  let diving = false;
  const clockDisplay = get('hour');
  const clockButton = get('clock');
  const timeIcon = get('light').querySelector('use');
  let yaw = 0;
  let neutralLens = camera.fov;
  let zoom = 0;
  let stride = 0;
  let gait = 0;
  let pitch = 0;
  let drag = null;
  let lift = 0;
  let scroll = 0;
  let stickPointer = null;
  let toastTimer;
  let changed = true;
  let takingPhoto = false;
  let selected = true;
  let inDock = false;

  const journey = voyageControl(view.sea, reduced, () => { changed = true; });

  function moored(place) {
    if (place.voyage || place.vessel == null) return false;
    const { population, settings, quality, featured } = camera.userData;
    const { ships } = resolvePopulation(population, settings, quality.performance);
    return !active('fleet', place.vessel, { hour: clock.cycle.hour, ships, featured });
  }

  function notify(message) {
    const toast = get('toast');
    window.clearTimeout(toastTimer);
    toast.hidden = false;
    toast.textContent = message;
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, 1850);
  }

  function toggleMenu(open) {
    finder.toggle(open, index);
    get('current').setAttribute('aria-expanded', String(open));
    if (open) {
      resetInput();
      population.close();
    }
  }

  function resetInput() {
    keys.clear();
    drag = null;
    lift = 0;
    gait = 0;
    scroll = 0;
    velocity.setScalar(0);
    stick.set(0, 0);
    stickPointer = null;
    get('stick').firstElementChild.style.transform = '';
  }

  let performanceMode = Boolean(camera.userData.quality.performance);
  let due = 0;
  let previousRate = 0;
  const population = populationControl(camera, () => {
    resetInput();
    toggleMenu(false);
  }, () => {
    changed = true;
    if (performanceMode !== Boolean(camera.userData.quality.performance)) {
      performanceMode = Boolean(camera.userData.quality.performance);
      due = 0;
      intervalStart = 0;
      // 兩個模式都有同一艘船就繼續跟拍。若船被抽樣略過則留在當前位置。
      if (!journey.aboard && inDock !== moored(places[index])) selected = false;
    }
    meter(performance.now());
  }, view.setQuality);

  function switchHUD() {
    population.close();
    toggleMenu(false);
    hud.hidden = !hud.hidden;
    camera.userData.clean = hud.hidden;
    meter(performance.now());
    changed = true;
    get('toast').hidden = true;
    canvas.focus();
  }

  function setWalking(active) {
    walking = active;
    diving = false;
    document.body.classList.toggle('walking', walking);
    get('mode').querySelector('span').textContent = active ? 'Walk' : 'Fly';
    get('mode').querySelector('use').setAttribute('href', active ? '#feet' : '#wing');
    get('mode').setAttribute('aria-label', active ? 'Walking. Switch to flight' : 'Flying. Switch to walking');
    resetInput();
  }

  // 保存上一幀做短暫交疊，避免遠距離轉場穿越建築。
  function dissolve() {
    if (reduced.matches) return;
    still.width = canvas.width;
    still.height = canvas.height;
    render(0);
    still.getContext('2d').drawImage(canvas, 0, 0);
    still.getAnimations().forEach((effect) => effect.cancel());
    still.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 370, easing: 'ease-in-out' });
  }

  function usePortrait(place) {
    return camera.aspect < (place.portrait?.below ?? .96);
  }

  function setLens() {
    const aspect = camera.aspect;
    const place = places[index];
    const portrait = usePortrait(place);
    const { survey } = place;
    let fov = place.fov;
    if (portrait) fov = place.portrait?.fov ?? fov + 14;
    const halfWidth = survey ? .65 : portrait && place.portrait?.span;
    if (halfWidth) {
      const widthFit = 2 * Math.atan(halfWidth / aspect) * 180 / Math.PI;
      fov = clamp(Math.max(fov, widthFit), 55, 110);
    }
    neutralLens = fov;
    zoom = 0;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    changed = true;
  }

  function visit(n, initial = false) {
    if (!initial) dissolve();
    index = (n + places.length) % places.length;
    const place = places[index];
    if (place.statue) Object.assign(place, sculptureView(statue));
    // 這一機位的主車或主船不被人口抽樣漏掉。手動停駛、收航時段仍照常生效。
    camera.userData.featured = place.vessel == null ? place.featured : { fleet: place.vessel };
    // 在路線中途開始特寫。日照時鐘保持原時刻，離開機位後動作照常延續。
    if (place.orbit || place.speed || place.restart || place.dive || place.vessel != null) {
      view.sea.time.value = place.startTime ?? 0;
    }
    if (place.restart || place.vessel != null) view.sea.passage.offset = 0;
    journey.attach(place);
    setWalking(!!place.walk);
    position.fromArray(place.eye);
    const focus = new THREE.Vector3(...place.aim);
    if (usePortrait(place) && place.portrait) {
      if (place.portrait.eye) position.fromArray(place.portrait.eye);
      if (place.portrait.aim) focus.fromArray(place.portrait.aim);
    }
    if (camera.aspect < .96 && place.survey) {
      position.set(0, 2980, 1150);
      focus.set(0, 0, 0);
    }
    inDock = moored(place);
    if (inDock) {
      // 商船全景退到船塢拱門前，避免沿用外海的側向距離而落在隔壁石牆裡。
      if (place.berth) {
        position.fromArray(place.berth.eye);
        focus.fromArray(place.berth.aim);
      } else {
        view.sea.atBerth(position, focus, place.vessel);
      }
    }
    camera.rotation.order = 'YXZ';
    camera.lookAt(focus);
    yaw = camera.rotation.y;
    pitch = camera.rotation.x;
    selected = true;
    setLens();
    const serial = place.statue ? ' · ' + String(statue).padStart(3, '0') : '';
    get('location').textContent = place.name + serial;
    get('english').textContent = place.english + serial;
    get('number').textContent = label(index) + '  /  ' + label(places.length - 1);
    Array.from(menu.children).forEach((item, i) => {
      item.setAttribute('aria-current', String(index === i));
      item.querySelector('svg').style.visibility = i === index ? 'visible' : 'hidden';
    });
    toggleMenu(false);
    get('toast').hidden = true;
    if (!initial) canvas.focus({ preventScroll: true });
  }

  function mode() {
    journey.leave();
    toggleMenu(false);
    if (!walking) {
      const dest = landing(position, walk);
      if (position.distanceTo(new THREE.Vector3(...dest)) > 4) dissolve();
      if (dest === places[1].eye) {
        visit(1);
        notify('Returned to the island bridge');
        return;
      }
      position.fromArray(dest);
      pitch = clamp(pitch, -.3, .32);
    }
    setWalking(!walking);
    selected = false;
    changed = true;
    notify(walking ? 'Walking' : 'Free flight');
  }

  function updateClock() {
    const { hour, night, dusk } = clock.cycle;
    const minutes = Math.floor(hour * 60 + 0.000001) % 1440;
    const display = String(Math.floor(minutes / 60)).padStart(2, '0')
      + ':' + String(minutes % 60).padStart(2, '0');
    if (clockDisplay.textContent !== display) clockDisplay.textContent = display;
    const icon = night > 0.5 ? '#moon' : dusk > 0.3 ? '#sunset' : '#sun';
    if (timeIcon.getAttribute('href') !== icon) timeIcon.setAttribute('href', icon);
  }

  function pauseTime(paused) {
    clock.paused = paused;
    const labelText = (paused ? 'Resume' : 'Pause') + ' time of day';
    clockButton.querySelector('use').setAttribute('href', paused ? '#play' : '#pause');
    clockButton.setAttribute('aria-label', labelText);
    clockButton.title = labelText + ' (P)';
    changed = true;
  }

  function light() {
    toggleMenu(false);
    const next = [5.95, 9, 12, 17.4, 20, 23.99].find((h) => h > clock.cycle.hour + .06);
    clock.set(next ?? 5.95);
    updateClock();
    changed = true;
  }

  async function takePhoto() {
    if (takingPhoto || canvas.inert) return;
    population.flushQuality();
    takingPhoto = true;
    meter(performance.now());
    resetInput();
    population.close();
    toggleMenu(false);
    if (dialog.open) dialog.close();
    canvas.inert = true;
    hud.inert = true;
    const toast = get('toast');
    window.clearTimeout(toastTimer);
    toast.textContent = 'Taking photo…';
    toast.hidden = false;
    try {
      const blob = await view.photograph();
      savePhoto(blob, clock.cycle.hour);
      toast.hidden = true;
    } catch (error) {
      console.error(error);
      notify('Could not take photo. Try again.');
    } finally {
      hud.inert = false;
      canvas.inert = !get('status').hidden;
      last = performance.now();
      takingPhoto = false;
      meter(last);
      changed = true;
    }
  }

  function guide() {
    resetInput();
    toggleMenu(false);
    dialog.showModal();
  }

  places.forEach(({ name, english }, i) => {
    const button = document.createElement('button');
    button.innerHTML = '<span>' + label(i) + '</span><b lang="grc">' + name
      + '<small lang="en">' + english + '</small></b><svg><use href="#pin"/></svg>';
    button.onclick = () => visit(i);
    menu.appendChild(button);
  });
  const finder = viewSearch(places, menu);
  get('current').onclick = () => toggleMenu(menu.hidden);
  get('board').onclick = () => visit(places.findIndex((place) => place.voyage));
  get('prev').onclick = () => visit(index - 1);
  get('next').onclick = () => visit(index + 1);
  get('mode').onclick = mode;
  get('light').onclick = light;
  clockButton.onclick = () => pauseTime(!clock.paused);
  get('clean').onclick = switchHUD;
  get('guide').onclick = guide;
  get('photo').onclick = takePhoto;
  get('close').onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog && !dialog.matches(':hover')) dialog.close();
  };
  const full = get('full');
  full.hidden = !document.fullscreenEnabled;
  full.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      notify('Full screen is unavailable');
    }
  };
  document.addEventListener('fullscreenchange', () => {
    const enabled = !!document.fullscreenElement;
    full.title = enabled ? 'Exit full screen' : 'Full screen';
    full.setAttribute('aria-label', full.title);
    full.querySelector('use').setAttribute('href', enabled ? '#reduce' : '#expand');
  });

  window.addEventListener('keydown', (e) => {
    if (canvas.inert || dialog.open || e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.code === 'Escape') {
      population.close(true);
      if (hud.hidden) switchHUD();
      if (!menu.hidden) {
        toggleMenu(false);
        get('current').focus();
      }
      return;
    }
    if (!menu.hidden && finder.handle(e)) return;
    if (population.panel.contains(e.target) && movement.has(e.code)) return;
    if (e.target === get('passage') && e.code.startsWith('Arrow')) return;
    if (movement.has(e.code)) {
      e.preventDefault();
      keys.add(e.code);
    } else if (!e.repeat) {
      if (/^Digit[0-9]$/.test(e.code)) visit((Number(e.code.slice(-1)) || 10) - 1);
      if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        statue = 1 + (statue + (e.code === 'BracketLeft' ? 98 : 100)) % 100;
        visit(places.findIndex((place) => place.statue));
      }
      if (e.code === 'KeyF') mode();
      if (e.code === 'KeyM' && !e.target.closest?.('select, textarea, [contenteditable], input:not([type=range])')) {
        const current = population.toggleMode();
        notify(current === 'performance' ? 'Performance' : 'Cinematic');
      }
      if (e.code === 'KeyB') get('board').click();
      if (e.code === 'KeyV') visit(places.findIndex((place) => place.dive));
      if (e.code === 'KeyL') light();
      if (e.code === 'KeyP') pauseTime(!clock.paused);
      if (e.code === 'KeyH') switchHUD();
      if (e.code === 'KeyC') takePhoto();
      if (e.key === '?') guide();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', resetInput);
  window.addEventListener('resize', () => {
    if (selected && (places[index].survey || places[index].portrait)) visit(index, true);
    else setLens();
  });

  canvas.onpointerdown = (e) => {
    toggleMenu(false);
    if (drag || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.distance += Math.hypot(dx, dy);
    const sensitivity = Math.min(.005, 2.5 / innerHeight) * (1 - zoom * .58);
    yaw -= dx * sensitivity;
    pitch -= dy * sensitivity;
    if (!journey.aboard) selected = false;
    changed = true;
  };
  canvas.onpointerup = (e) => {
    if (e.pointerId !== drag?.id) return;
    if (hud.hidden && drag.distance < 5) switchHUD();
    drag = null;
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onwheel = (e) => {
    e.preventDefault();
    scroll = clamp(scroll - e.deltaY * (e.deltaMode ? .09 : .006), -2.8, 2.8);
  };

  const pad = get('stick');
  pad.onpointerdown = (e) => {
    stickPointer = e.pointerId;
    pad.setPointerCapture(e.pointerId);
    pad.onpointermove(e);
  };
  pad.onpointermove = (e) => {
    if (e.pointerId !== stickPointer) return;
    const bounds = pad.getBoundingClientRect();
    stick.set(e.clientX - bounds.x - bounds.width / 2, e.clientY - bounds.y - bounds.height / 2);
    stick.divideScalar(36).clampLength(0, 1);
    pad.firstElementChild.style.transform = 'translate(' + stick.x * 36 + 'px,' + stick.y * 36 + 'px)';
  };
  pad.onlostpointercapture = () => {
    stick.set(0, 0);
    stickPointer = null;
    pad.firstElementChild.style.transform = '';
  };
  ['rise', 'fall'].forEach((id, i) => {
    const button = get(id);
    button.onpointerdown = (e) => {
      button.setPointerCapture(e.pointerId);
      lift = i === 0 ? 1 : -1;
    };
    button.onlostpointercapture = () => { lift = 0; };
  });

  const axis = (a, b) => Number(keys.has(a)) - Number(keys.has(b));
  function move(dt) {
    yaw += axis('ArrowLeft', 'ArrowRight') * dt * 1.45;
    pitch = clamp(pitch + axis('ArrowUp', 'ArrowDown') * dt * 1.1, -1.558, 1.558);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    get('needle').style.transform = 'rotate(' + yaw + 'rad)';
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const focus = Number(keys.has('KeyZ'));
    zoom = reduced.matches ? focus : damp(zoom, focus, 14, dt);
    if (Math.abs(zoom - focus) < .001) zoom = focus;
    camera.userData.zoom = zoom;
    camera.fov = neutralLens * (1 - .54 * zoom);
    const walkSpeed = fast ? 10.5 : 2.55;
    const flightSpeed = (fast ? 4 : 1) * (position.y < 1.1 ? 2.82 : 11 + position.y * .34);
    const speed = (walking ? walkSpeed : flightSpeed) * (1 - .62 * zoom);
    if (journey.aboard) {
      // 船上可轉頭和拉近。只有平移、升降或滾輪才離開，切勿把鏡頭吸到橋面。
      if (!(lift || scroll || stick.lengthSq()
        || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].some((code) => keys.has(code)))) return;
      journey.leave();
      selected = false;
    }
    const x = axis('KeyD', 'KeyA') + stick.x;
    const z = axis('KeyS', 'KeyW') + stick.y;
    const y = walking ? 0 : axis('KeyE', 'KeyQ') + lift;
    target.set(x, 0, z).clampLength(0, 1);
    if (!walking) {
      target.y = -Math.sin(pitch) * target.z;
      target.z *= Math.cos(pitch);
    }
    target.y += y;
    target.z -= scroll * (walking ? 1 : Math.cos(pitch));
    if (!walking) target.y += scroll * Math.sin(pitch);
    target.applyAxisAngle(camera.up, yaw).multiplyScalar(speed);
    scroll = damp(scroll, 0, 9, dt);
    if (Math.abs(scroll) < .001) scroll = 0;
    velocity.lerp(target, 1 - Math.exp(-14 * dt));
    if (velocity.lengthSq() < 1e-5) velocity.setScalar(0);
    if (walking) {
      const lastX = position.x;
      const lastZ = position.z;
      walkStep(position, velocity.x * dt, velocity.z * dt, walk);
      // 只按實際步程給出輕微的垂直起伏。撞牆、停步或減少動態效果時恢復水平。
      const distance = Math.hypot(position.x - lastX, position.z - lastZ);
      const pace = dt > 0 && !reduced.matches ? clamp(distance / dt / 2.2, 0, 1) : 0;
      gait = damp(gait, pace, 11, dt);
      stride += Math.min(distance * 6.38, dt * 16);
      const height = walk.floor(position.x, position.z) + Math.sin(stride) * gait * .026;
      position.y = damp(position.y, height, 18, dt);
      if (Math.abs(height - position.y) < .0001 && gait < .001) position.y = walk.floor(position.x, position.z);
    } else {
      const previousY = position.y;
      if (previousY < .84 && swimRoom(position.x, position.z, terrain)) {
        swimStep(position, velocity.x * dt, velocity.z * dt, terrain);
      } else {
        position.x += velocity.x * dt;
        position.z += velocity.z * dt;
      }
      position.y += velocity.y * dt;
      let ground = flightFloor(position, walk, terrain);
      const port = basin(position.x, position.z, terrain) && (position.y < 9.6 || Math.abs(position.x) > 8.5 || position.z < 0);
      if (port && swimRoom(position.x, position.z, terrain)) ground = swimFloor(position.x, position.z, terrain);
      const [deck, ceiling] = quayLimits(position.x, position.z, previousY);
      position.y = clamp(position.y, Math.max(ground, deck), Math.min(ceiling, 4150));
      if (diving !== (position.y < 0)) {
        diving = !diving;
        get('mode').querySelector('span').textContent = diving ? 'Dive' : 'Fly';
        get('mode').setAttribute('aria-label', diving ? 'Diving. Return to shore' : 'Flying. Switch to walking');
      }
    }
    if (keys.size || velocity.lengthSq() || lift || stick.lengthSq()) selected = false;
  }

  let last = performance.now();
  function frame(now) {
    if (canvas.inert && !takingPhoto) return;
    requestAnimationFrame(frame);
    if (takingPhoto) return;
    if (document.hidden || dialog.open) {
      last = now;
      intervalStart = 0;
      return;
    }
    const elapsed = Math.max(0, now - last) / 1000;
    const moving = journey.playing || zoom || gait > .001 || keys.size || changed || drag || velocity.lengthSq() || stick.lengthSq()
      || lift || scroll || (walking && Math.abs(position.y - walk.floor(position.x, position.z)) > .001);
    const rate = frameRateFor(camera.userData.quality, moving, reduced.matches, clock.paused);
    if (!rate) {
      // A still frame can last minutes. Never charge that time on resume.
      last = now;
      previousRate = 0;
      if (!fps.hidden && (frameCount || frameRate)) meter(now);
      return;
    }
    if (!changed && rate === previousRate && now + .5 < due) return;
    if (!previousRate) intervalStart = 0;
    due = nextFrameTime(now, rate === previousRate ? due : now, rate);
    previousRate = rate;
    const dt = Math.min(elapsed, .068);
    last = now;
    const route = places[index];
    // 先取得這一幀的時刻，切換停泊鏡頭與船隊收航在同一幀發生。
    clock.advance(elapsed);
    const tracking = selected && !drag && !keys.size && !lift && !stick.lengthSq() && !scroll;
    if (tracking && inDock !== moored(route)) {
      // 此時舊船已經收航，重畫舊位置做淡出會短暫看見空水面。
      still.getAnimations().forEach((effect) => effect.cancel());
      visit(index, true);
    }
    const delta = reduced.matches ? 0 : dt;
    if (journey.aboard) {
      const turn = journey.advance(position, Math.min(elapsed, .15), delta);
      yaw += turn.yaw;
      pitch += turn.pitch;
    } else if (tracking && !reduced.matches) {
      const limit = route.followSeconds ?? (route.vessel == null ? 24 : Infinity);
      const step = Math.min(dt, Math.max(0, limit - view.sea.time.value));
      // 船上特寫一旦停止跟船就會穿過桅杆或船尾。只有遠觀和陸上鏡頭限制跟拍秒數。
      if (!inDock && route.vessel != null && step > 0) {
        yaw += view.sea.follow(position, route.vessel, view.sea.time.value, step);
      }
      if (route.orbit) {
        position.applyAxisAngle(camera.up, route.orbit * step);
        yaw += route.orbit * step;
      }
      if (route.speed) position.z += step * route.speed;
    }
    move(dt);
    render(delta, 0);
    meter(now, true);
    updateClock();
    changed = false;
  }

  const options = new URLSearchParams(window.location.search);
  const preset = { dawn: 6, day: 9, dusk: 17.4, night: 21 };
  const hour = options.has('hour') ? Number(options.get('hour')) : preset[options.get('light')];
  clock.set(Number.isFinite(hour) ? hour : 9);
  pauseTime(options.has('hold') ? options.get('hold') === '1' : reduced.matches);
  updateClock();
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    intervalStart = 0;
  });
  const requested = Number(options.get('statue'));
  const visiting = Number.isInteger(requested) && requested >= 1 && requested <= 100;
  if (visiting) statue = requested;
  const entry = visiting ? places.findIndex((p) => p.statue) + 1 : Number(options.get('view'));
  visit(Number.isInteger(entry) && places[entry - 1] ? entry - 1 : 0, true);
  move(0);
  return () => {
    last = performance.now();
    changed = false;
    canvas.inert = false;
    hud.hidden = false;
    meter(last);
    requestAnimationFrame(frame);
  };
}
