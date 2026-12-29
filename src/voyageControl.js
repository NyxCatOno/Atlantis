import { passageEnd, seaMouth } from './canal.js';

const rates = [1, 8, 32];
// Pull clear of the rig before letting the ship sail away from the camera.
function lift(time) {
  const t = Math.max(0, 1 - (passageEnd - time) / 60);
  return t * t * (3 - 2 * t);
}

function cameraTime(time) {
  const seconds = Math.max(0, 20 - (passageEnd - time));
  return time - seconds ** 2 / 40;
}

export default function voyageControl(sea, reduced, invalidate) {
  const panel = document.getElementById('voyage');
  const slider = document.getElementById('passage');
  const button = document.getElementById('sail');
  const speed = document.getElementById('rate');
  const destination = document.getElementById('seaward');
  const { passage } = sea;
  let progress = 0;
  let rate = 0;
  let running = false;
  let seek = null;
  let replay = false;
  slider.max = passageEnd;

  function display() {
    const action = running ? 'Pause voyage' : (progress >= passageEnd ? 'Start a new voyage' : 'Play voyage');
    button.setAttribute('aria-label', action);
    button.title = action;
    button.querySelector('use').setAttribute('href', running ? '#pause' : '#play');
    speed.textContent = `${rates[rate]}×`;
    speed.setAttribute('aria-label', `Voyage speed ${rates[rate]}×. Change speed`);
  }

  function attach(place) {
    passage.aboard = place.voyage ? place.vessel : null;
    panel.hidden = !place.voyage;
    if (panel.hidden) return;
    passage.board();
    passage.offset = 0;
    replay = false;
    rate = 0;
    progress = 0;
    seek = null;
    slider.value = 0;
    running = !reduced.matches;
    display();
  }

  function leave() {
    panel.hidden = true;
    passage.aboard = null;
    running = false;
  }

  function jump(to) {
    seek = to;
    invalidate();
  }
  slider.oninput = () => jump(slider.valueAsNumber);
  destination.onclick = () => jump(seaMouth - 15);
  speed.onclick = () => {
    rate = (rate + 1) % rates.length;
    display();
    invalidate();
  };
  button.onclick = () => {
    if (!running && progress >= passageEnd) {
      replay = true;
      jump(0);
    }
    running = !running;
    display();
    invalidate();
  };
  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    running = false;
    display();
  });

  function advance(position, dt, delta) {
    if (progress === passageEnd && seek === null) return { yaw: 0, pitch: 0 };
    const next = replay ? 0 : (seek ?? Math.min(passageEnd, progress + (running ? dt * rates[rate] : 0)));
    const start = cameraTime(progress);
    const turn = sea.follow(position, passage.aboard, start, cameraTime(next) - start);
    const rise = lift(next) - lift(progress);
    position.y += 10 * rise;
    if (replay) passage.board();
    replay = false;
    const endChanged = (progress >= passageEnd) !== (next >= passageEnd);
    progress = next;
    seek = null;
    // 本幀稍後才會累加海面時間。倒帶和縮時只改變航船相對海面的相位。
    passage.offset = progress - (sea.time.value + delta);
    slider.value = progress;
    const percentage = Math.round(100 * progress / passageEnd);
    slider.setAttribute('aria-valuetext', `${percentage}%`);
    if (progress >= passageEnd) running = false;
    if (endChanged) display();
    return { yaw: turn, pitch: -.205 * rise };
  }
  return {
    attach, leave, advance, panel,
    get aboard() { return !panel.hidden; },
    get playing() { return running && !panel.hidden; },
  };
}
